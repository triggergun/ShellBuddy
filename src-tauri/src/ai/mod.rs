//! AI Agent Loop：Provider 抽象 + DeepSeek 接入（OpenAI 兼容协议）。
//!
//! 扩展方式（二选一）：
//! 1. 任何 OpenAI 兼容服务（DeepSeek / Kimi / 通义千问 / OpenAI / Ollama 本地模型）
//!    只需在设置中修改 base_url 与 model，无需改代码；
//! 2. 非兼容协议：实现 `ChatProvider` trait，注册到 `ai_generate` 的分发逻辑中。
//!
//! 关键工程点（后续迭代）：不让 LLM 直接「裸写 CLI」，遵循「检索 → 生成 → 验证 → 人工确认」：
//! 1. 检索层：读取设备 running-config、厂商手册（RAG）
//! 2. 生成层：LLM 生成候选 CLI 配置
//! 3. 验证层：语法 / 模式校验，产出 Diff 与风险提示
//! 4. 前端呈现「应用到终端 / 仅查看 Diff / 解释风险」，用户确认后才执行

use crate::db::Db;
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use tauri::State;

const DEFAULT_BASE_URL: &str = "https://api.deepseek.com";
const DEFAULT_MODEL: &str = "deepseek-chat";
const MAX_CONTEXT_CHARS: usize = 12_000;

/// 对话消息
#[derive(Debug, Serialize, Clone)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

/// AI Provider 抽象：接入新厂商只需实现此 trait
pub trait ChatProvider {
    async fn chat(&self, messages: Vec<ChatMessage>) -> Result<String, String>;
}

/// OpenAI 兼容 Provider（DeepSeek 默认；换 base_url/model 即可接入其它厂商）
pub struct OpenAiCompatProvider {
    base_url: String,
    api_key: String,
    model: String,
    client: reqwest::Client,
}

impl OpenAiCompatProvider {
    pub fn new(base_url: String, api_key: String, model: String) -> Self {
        Self {
            base_url,
            api_key,
            model,
            client: reqwest::Client::new(),
        }
    }
}

impl ChatProvider for OpenAiCompatProvider {
    async fn chat(&self, messages: Vec<ChatMessage>) -> Result<String, String> {
        let url = format!("{}/chat/completions", self.base_url.trim_end_matches('/'));
        let body = serde_json::json!({
            "model": self.model,
            "messages": messages,
            "stream": false,
            "temperature": 0.2,
        });

        let resp = self
            .client
            .post(&url)
            .header("Authorization", format!("Bearer {}", self.api_key))
            .header("Content-Type", "application/json")
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("请求 AI 服务失败：{e}"))?;

        let status = resp.status();
        let payload: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| format!("解析 AI 响应失败：{e}"))?;

        if !status.is_success() {
            let msg = payload
                .get("error")
                .and_then(|e| e.get("message"))
                .and_then(|m| m.as_str())
                .unwrap_or("（无详细错误信息）");
            return Err(format!("AI 服务返回错误（HTTP {status}）：{msg}"));
        }

        payload["choices"][0]["message"]["content"]
            .as_str()
            .map(|s| s.to_string())
            .ok_or_else(|| format!("AI 响应格式异常：{payload}"))
    }
}

/// ai_generate 请求载荷
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiGenerateRequest {
    pub prompt: String,
    pub device: Option<String>,
    pub device_kind: Option<String>,
    /// 指定终端的最近输出（由前端捕获注入）
    pub terminal_context: Option<String>,
    pub device_ip: Option<String>,
}

/// 从设置读取 Provider 配置
fn load_config(db: &Db) -> Result<(String, String, String), String> {
    let conn = db.0.lock().unwrap();
    let get = |key: &str| -> Result<String, String> {
        conn.query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [key],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .map_err(|e| e.to_string())
        .map(|v| v.unwrap_or_default())
    };

    let api_key = get("ai_api_key")?;
    if api_key.trim().is_empty() {
        return Err("尚未配置 AI 服务：请点击 AI 面板右上角 ⚙，填入 DeepSeek API Key".to_string());
    }
    let base_url = {
        let v = get("ai_base_url")?;
        if v.trim().is_empty() { DEFAULT_BASE_URL.to_string() } else { v.trim().to_string() }
    };
    let model = {
        let v = get("ai_model")?;
        if v.trim().is_empty() { DEFAULT_MODEL.to_string() } else { v.trim().to_string() }
    };
    Ok((base_url, api_key, model))
}

/// 组装消息：系统提示 + 设备上下文 + 终端输出 + 用户意图
fn build_messages(req: &AiGenerateRequest) -> Vec<ChatMessage> {
    let mut system = String::from(
        "你是 ShellBuddy，一名资深的网络与服务器运维助手，运行在 ShellBuddy AI 运维工作台中。\
         你的任务是根据用户意图给出可直接执行的 CLI 命令或配置片段，并附上：\
         1) 操作说明；2) 影响范围与风险提示；3) 验证方法。\
         注意：本工作台的执行边界策略是「确认后执行」，AI 生成的配置必须经人工确认才会下发，\
         请在涉及变更类操作（改配置、重启服务、删除等）时明确提示风险。\
         回答使用简体中文，命令和配置用代码块输出，尽量简洁。",
    );

    if let Some(device) = &req.device {
        system.push_str(&format!("\n当前操作设备：{device}"));
        if let Some(ip) = &req.device_ip {
            system.push_str(&format!("（{ip}）"));
        }
        if let Some(kind) = &req.device_kind {
            system.push_str(&format!("，类型：{}", if kind == "switch" { "网络交换机" } else { "服务器" }));
        }
    }

    if let Some(ctx) = &req.terminal_context {
        let ctx: String = ctx.chars().take(MAX_CONTEXT_CHARS).collect();
        system.push_str(&format!("\n\n[终端最近输出（AI 上下文）]\n{ctx}\n[/终端输出]"));
        system.push_str("\n请结合以上终端真实输出回答，不要凭空猜测设备状态。");
    }

    vec![
        ChatMessage { role: "system".into(), content: system },
        ChatMessage { role: "user".into(), content: req.prompt.clone() },
    ]
}

/// AI 生成（DeepSeek / OpenAI 兼容服务）
#[tauri::command]
pub async fn ai_generate(db: State<'_, Db>, req: AiGenerateRequest) -> Result<String, String> {
    let (base_url, api_key, model) = load_config(&db)?;
    let provider = OpenAiCompatProvider::new(base_url, api_key, model);
    provider.chat(build_messages(&req)).await
}
