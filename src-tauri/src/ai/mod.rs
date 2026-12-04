//! AI Agent Loop：Provider 抽象 + DeepSeek 接入 + 工具调用（Function Calling）。
//!
//! 架构（后续扩展点）：
//! 1. **Provider 层**：`ChatProvider` trait + OpenAI 兼容实现。DeepSeek 默认；
//!    换 base_url/model 即接入 Kimi / 通义 / OpenAI / 本地 Ollama；非兼容协议实现 trait 即可。
//! 2. **工具层**：`tool_schemas()` 注册工具描述，`execute_tool()` 实现执行。
//!    新增能力只需两步：加 schema + 加执行分支（如未来接 NETCONF、RAG 检索）。
//! 3. **Agent Loop**：LLM 返回 tool_calls → 执行 → 结果回传 → 继续生成，最多 4 轮。
//! 4. **执行边界**：高危命令黑名单拒绝自动执行；AI 必须先给出风险提示再操作。

use crate::db::Db;
use crate::ssh;
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::{oneshot, Mutex};

use crate::ssh::SshManager;

/// 命令执行确认管理器：AI 想在终端执行命令时挂起，等待前端用户批准/拒绝
#[derive(Default)]
pub struct ConfirmManager(pub Mutex<HashMap<String, oneshot::Sender<bool>>>);

/// 前端确认结果回传
#[tauri::command]
pub async fn ai_confirm_reply(
    confirm: State<'_, ConfirmManager>,
    id: String,
    approved: bool,
) -> Result<(), String> {
    let mut map = confirm.0.lock().await;
    match map.remove(&id) {
        Some(tx) => {
            let _ = tx.send(approved);
            Ok(())
        }
        None => Err("确认请求已失效".to_string()),
    }
}

/// 读取布尔型设置：缺省按 default 处理，"0"/"false" 视为关闭
fn bool_setting(db: &State<'_, Db>, key: &str, default: bool) -> bool {
    let conn = db.0.lock().unwrap();
    let v: Option<String> = conn
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0))
        .optional()
        .unwrap_or(None);
    match v.as_deref().map(str::trim) {
        Some("0") | Some("false") => false,
        Some(_) => true,
        None => default,
    }
}

const DEFAULT_BASE_URL: &str = "https://api.deepseek.com";
const DEFAULT_MODEL: &str = "deepseek-chat";
const MAX_CONTEXT_CHARS: usize = 12_000;
const MAX_TOOL_ROUNDS: usize = 4;

/// 对话消息（前端历史）
#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

/// Provider 抽象：接入新厂商只需实现此 trait（非 OpenAI 兼容协议时的扩展点）
#[allow(dead_code)]
pub trait ChatProvider {
    async fn chat(&self, messages: Vec<ChatMessage>) -> Result<String, String>;
}

/// OpenAI 兼容 Provider（DeepSeek 默认；换 base_url/model 即可接入其它厂商）
pub struct OpenAiCompatProvider {
    base_url: String,
    api_key: String,
    model: String,
    client: reqwest::Client,
    /// 备用链路：代理协议猜错（http/socks）或代理不可用时依次回退，最后一条总是直连
    fallbacks: Vec<reqwest::Client>,
}

/// 发送一次 POST（供代理 / 直连两条链路复用）
async fn post_json(
    client: &reqwest::Client,
    url: &str,
    api_key: &str,
    body: &Value,
) -> Result<reqwest::Response, reqwest::Error> {
    client
        .post(url)
        .header("Authorization", format!("Bearer {api_key}"))
        .header("Content-Type", "application/json")
        .json(body)
        .send()
        .await
}

/// 把 reqwest 错误链展开成可读诊断（DNS / 连接 / TLS / 超时分别给建议）
fn describe_network_error(e: &reqwest::Error, url: &str) -> String {
    let mut chain: Vec<String> = Vec::new();
    let mut src: Option<&(dyn std::error::Error + 'static)> = Some(e);
    while let Some(s) = src {
        let msg = s.to_string();
        if !chain.contains(&msg) {
            chain.push(msg);
        }
        src = s.source();
    }
    let hint = if e.is_timeout() {
        "请求超时：检查网络是否可达、是否需要代理，或稍后重试。"
    } else if e.is_connect() {
        "无法建立连接：常见原因是 DNS 解析失败、网络不通、公司防火墙/代理拦截、或 Base URL 写错。"
    } else if e.is_request() {
        "请求发送失败：可能是 TLS 握手失败（系统证书/代理）或代理配置问题。"
    } else if e.is_body() || e.is_decode() {
        "响应解析失败：返回内容不是合法 JSON，可能被代理网关拦截。"
    } else {
        "网络层错误：请检查网络、代理与 Base URL。"
    };
    format!(
        "请求 AI 服务失败（{url}）\n原因链：{}\n建议：{}",
        chain.join(" ← "),
        hint
    )
}

/// Windows 系统代理（Clash / V2Ray 等开启「系统代理」后写入注册表，浏览器能用、原生客户端默认不用）
#[cfg(windows)]
fn windows_system_proxy() -> Option<String> {
    use std::process::Command;
    let out = Command::new("reg")
        .args([
            "query",
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings",
        ])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout).to_string();

    let enabled = text
        .lines()
        .any(|l| l.contains("ProxyEnable") && l.contains("0x1"));
    if !enabled {
        return None;
    }

    // ProxyServer 可能是 "127.0.0.1:7890" 或 "http=...;https=..."
    let server = text.lines().find(|l| l.contains("ProxyServer")).and_then(|l| {
        l.find("REG_SZ").map(|p| l[p + 6..].trim().to_string())
    })?;

    if server.contains('=') {
        let mut https = None;
        let mut http = None;
        for seg in server.split(';') {
            let seg = seg.trim();
            if let Some(v) = seg.strip_prefix("https=") {
                https = Some(format!("http://{v}"));
            } else if let Some(v) = seg.strip_prefix("http=") {
                http = Some(format!("http://{v}"));
            }
        }
        https.or(http)
    } else {
        Some(format!("http://{server}"))
    }
}

#[cfg(not(windows))]
fn windows_system_proxy() -> Option<String> {
    None
}

/// 解析出站代理：设置项 ai_proxy > 环境变量 > Windows 系统代理
fn detect_proxy(db: &Db) -> Option<String> {
    let non_empty = |v: &str| {
        let t = v.trim();
        if t.is_empty() {
            None
        } else {
            Some(t.to_string())
        }
    };

    // 1) 应用内设置（优先级最高，填 "none" 可强制直连）
    let setting = {
        let conn = db.0.lock().unwrap();
        conn.query_row(
            "SELECT value FROM settings WHERE key = 'ai_proxy'",
            [],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .unwrap_or(None)
    };
    if let Some(v) = setting.as_deref().and_then(non_empty) {
        return if v.eq_ignore_ascii_case("none") || v.eq_ignore_ascii_case("direct") {
            None
        } else {
            Some(v)
        };
    }

    // 2) 环境变量
    for key in [
        "HTTPS_PROXY",
        "https_proxy",
        "ALL_PROXY",
        "all_proxy",
        "HTTP_PROXY",
        "http_proxy",
    ] {
        if let Ok(v) = std::env::var(key) {
            if let Some(p) = non_empty(&v) {
                return Some(p);
            }
        }
    }

    // 3) Windows 系统代理
    windows_system_proxy()
}

/// 按指定代理构建 HTTP 客户端（None = 直连）
fn build_client(proxy: Option<&str>) -> reqwest::Client {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(180))
        .user_agent("ShellBuddy/0.1");
    if let Some(p) = proxy {
        if let Ok(px) = reqwest::Proxy::all(p) {
            builder = builder.proxy(px);
        }
    }
    builder.build().unwrap_or_else(|_| reqwest::Client::new())
}

impl OpenAiCompatProvider {
    pub fn new(base_url: String, api_key: String, model: String, proxy: Option<String>) -> Self {
        // 主链路：按配置（可能是代理）；代理软件开系统代理时浏览器可用、原生客户端必须显式设置
        let client = build_client(proxy.as_deref());

        let mut fallbacks: Vec<reqwest::Client> = Vec::new();
        if let Some(p) = proxy.as_deref() {
            // 注册表里的端口既可能是 HTTP 也可能是 SOCKS，猜错就换另一种协议再试
            let alt = if p.starts_with("socks") {
                p.replacen("socks5h://", "http://", 1)
                    .replacen("socks5://", "http://", 1)
                    .replacen("socks4://", "http://", 1)
            } else {
                format!(
                    "socks5h://{}",
                    p.trim_start_matches("http://").trim_start_matches("https://")
                )
            };
            fallbacks.push(build_client(Some(&alt)));
        }
        // 最后兜底：直连（代理关闭但系统代理残留时不至于全挂）
        fallbacks.push(build_client(None));

        Self {
            base_url,
            api_key,
            model,
            client,
            fallbacks,
        }
    }

    /// 单轮对话：返回 assistant 消息原文（含 content 与 tool_calls）
    async fn raw_turn(&self, messages: &[Value], tools: Option<&[Value]>) -> Result<Value, String> {
        let url = format!("{}/chat/completions", self.base_url.trim_end_matches('/'));
        let mut body = json!({
            "model": self.model,
            "messages": messages,
            "stream": false,
            "temperature": 0.2,
        });
        if let Some(t) = tools {
            body["tools"] = Value::Array(t.to_vec());
        }

        // 依次尝试：配置链路 → 备用代理协议 → 直连，任一成功即用
        let resp = match post_json(&self.client, &url, &self.api_key, &body).await {
            Ok(r) => r,
            Err(first_err) => {
                let mut last = describe_network_error(&first_err, &url);
                let mut ok = None;
                for (i, c) in self.fallbacks.iter().enumerate() {
                    match post_json(c, &url, &self.api_key, &body).await {
                        Ok(r) => {
                            ok = Some(r);
                            break;
                        }
                        Err(e) => {
                            last = format!(
                                "{last}\n备用链路 {} 失败：{}",
                                i + 1,
                                describe_network_error(&e, &url)
                            );
                        }
                    }
                }
                match ok {
                    Some(r) => r,
                    None => {
                        return Err(format!(
                            "{last}\n\n（已自动尝试备用代理协议与直连，均失败）"
                        ))
                    }
                }
            }
        };

        let status = resp.status();
        let payload: Value = resp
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
        Ok(payload["choices"][0]["message"].clone())
    }
}

impl ChatProvider for OpenAiCompatProvider {
    async fn chat(&self, messages: Vec<ChatMessage>) -> Result<String, String> {
        let msgs: Vec<Value> = messages
            .iter()
            .map(|m| json!({"role": m.role, "content": m.content}))
            .collect();
        let raw = self.raw_turn(&msgs, None).await?;
        raw["content"]
            .as_str()
            .map(|s| s.to_string())
            .ok_or_else(|| format!("AI 响应格式异常：{raw}"))
    }
}

// ===== 工具定义与执行 =====

/// 工具 schema 注册表：新增 AI 能力在这里加一条描述即可
fn tool_schemas() -> Vec<Value> {
    vec![
        json!({
            "type": "function",
            "function": {
                "name": "list_devices",
                "description": "列出所有已添加的设备（名称、IP、端口、类型、分组、是否配置凭证）",
                "parameters": {"type": "object", "properties": {}}
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "add_device",
                "description": "添加一台设备到资产库（含账号密码）。用户说「帮我添加设备 root/123456@10.0.0.5」这类需求时调用",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string", "description": "设备名称，未提供时可按 ip-port 生成，如 10.0.0.5-22"},
                        "ip": {"type": "string", "description": "IP 或主机名"},
                        "port": {"type": "integer", "description": "SSH 端口，默认 22"},
                        "username": {"type": "string", "description": "登录用户名"},
                        "password": {"type": "string", "description": "登录密码"},
                        "kind": {"type": "string", "enum": ["server", "switch"], "description": "设备类型，默认 server"},
                        "group": {"type": "string", "description": "分组名，默认「未分组」"}
                    },
                    "required": ["ip", "username", "password"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "delete_device",
                "description": "按名称删除设备（连同凭证）。删除属于破坏性操作，必须在用户明确确认后调用",
                "parameters": {
                    "type": "object",
                    "properties": {"name": {"type": "string", "description": "设备名称"}},
                    "required": ["name"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "run_ssh",
                "description": "在设备上执行单条命令并返回输出。默认在当前选中设备执行；也可用 device 参数按名称指定资产库中任意设备（未连接会自动建立 SSH 连接）。查询类命令可直接执行，变更类命令必须先向用户说明风险并确认",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "command": {"type": "string", "description": "要执行的单条命令"},
                        "device": {"type": "string", "description": "可选：设备名称。不传则在当前选中设备执行"}
                    },
                    "required": ["command"]
                }
            }
        }),
    ]
}

/// 工具执行入口
async fn execute_tool(
    name: &str,
    arguments: &str,
    app: &AppHandle,
    db: &State<'_, Db>,
    ssh: &State<'_, SshManager>,
    confirm: &State<'_, ConfirmManager>,
    device_id: Option<&str>,
    explanation: &str,
) -> Result<String, String> {
    let args: Value = serde_json::from_str(arguments).unwrap_or(json!({}));

    match name {
        "list_devices" => {
            let conn = db.0.lock().unwrap();
            let devices = crate::db::list_devices(&conn)?;
            Ok(serde_json::to_string(&devices).unwrap_or_default())
        }
        "add_device" => {
            let ip = args["ip"].as_str().ok_or("缺少 ip 参数")?.to_string();
            let username = args["username"].as_str().ok_or("缺少 username 参数")?.to_string();
            let password = args["password"].as_str().ok_or("缺少 password 参数")?.to_string();
            let port = args["port"].as_u64().unwrap_or(22) as u16;
            let kind = args["kind"].as_str().unwrap_or("server").to_string();
            let group = args["group"].as_str().unwrap_or("未分组").to_string();
            let name = args["name"]
                .as_str()
                .map(|s| s.to_string())
                .unwrap_or_else(|| format!("{ip}-{port}"));

            let conn = db.0.lock().unwrap();
            let device = crate::db::create_device(
                &conn, &name, &ip, port, &username, &password, &kind, &group,
            )?;
            Ok(format!(
                "设备已添加：{}（{}:{}，{}，分组 {}）。用户可在资产树中点击该设备建立 SSH 连接。",
                device.name, device.ip, device.port, device.kind, device.group
            ))
        }
        "delete_device" => {
            let name = args["name"].as_str().ok_or("缺少 name 参数")?.to_string();
            let conn = db.0.lock().unwrap();
            let device = crate::db::find_device_by_name(&conn, &name)?
                .ok_or_else(|| format!("设备「{name}」不存在"))?;
            crate::db::delete_device_by_id(&conn, &device.id)?;
            Ok(format!("设备「{name}」及其凭证已删除。"))
        }
        "run_ssh" => {
            let command = args["command"].as_str().ok_or("缺少 command 参数")?.to_string();
            if ssh::is_dangerous_command(&command) {
                return Err(format!(
                    "「{command}」命中高危命令黑名单，已拒绝自动执行。请提示用户在终端中人工执行。"
                ));
            }

            // 设备解析：显式指定名称 > 当前选中设备
            let (device_id, device_label) = if let Some(name) = args["device"].as_str() {
                let conn = db.0.lock().unwrap();
                let d = crate::db::find_device_by_name(&conn, name)?
                    .ok_or_else(|| format!("设备「{name}」不存在，可先用 list_devices 查询"))?;
                (d.id.clone(), format!("{}（{}）", d.name, d.ip))
            } else {
                let did = device_id
                    .ok_or("当前没有选中设备。可让用户在资产树中选中设备，或用 device 参数指定设备名")?
                    .to_string();
                // 取真实设备名用于确认卡片与审计记录
                let label = {
                    let conn = db.0.lock().unwrap();
                    crate::db::list_devices(&conn)
                        .ok()
                        .and_then(|v| {
                            v.into_iter()
                                .find(|d| d.id == did)
                                .map(|d| format!("{}（{}）", d.name, d.ip))
                        })
                        .unwrap_or_else(|| "当前选中设备".to_string())
                };
                (did, label)
            };

            // 执行前确认（默认开启，可在 AI 设置中关闭）
            if bool_setting(db, "ai_confirm_exec", true) {
                let id = uuid::Uuid::new_v4().to_string();
                let (tx, rx) = oneshot::channel::<bool>();
                confirm.0.lock().await.insert(id.clone(), tx);

                let _ = app.emit(
                    "ai-confirm",
                    json!({
                        "id": id,
                        "command": command,
                        "device": device_label,
                        "explanation": explanation,
                    }),
                );

                match tokio::time::timeout(Duration::from_secs(180), rx).await {
                    Ok(Ok(true)) => {}
                    Ok(Ok(false)) => return Err("用户取消执行该命令。".to_string()),
                    Ok(Err(_)) => return Err("确认通道中断，命令未执行。".to_string()),
                    Err(_) => return Err("等待用户确认超时（180 秒），命令未执行。".to_string()),
                }
            }

            // 未连接则自动建立 SSH 连接（幂等）
            ssh::connect_session(app, ssh, db, &device_id).await?;

            // 在用户可见的交互式终端中执行：终端会显示命令与输出，用户全程可见
            let session_id = format!("ssh-{device_id}");
            let mut sessions = ssh.0.lock().await;
            let output = ssh::exec_in_shell(&mut sessions, &session_id, &command).await?;
            drop(sessions);

            // 审计：AI 执行的每条命令都进入哈希链记录（可导出 JSONL 交给 git 管理）
            {
                let conn = db.0.lock().unwrap();
                let _ = crate::db::append_audit(
                    &conn,
                    &device_label,
                    "ssh",
                    &format!("$ {command}\n{output}"),
                );
            }
            if output.trim().is_empty() {
                Ok(format!("[设备 {device_label}] 命令「{command}」执行完成，无输出（退出正常）。"))
            } else {
                Ok(format!("[设备 {device_label}] 命令「{command}」输出：\n{output}"))
            }
        }
        _ => Err(format!("未知工具：{name}")),
    }
}

// ===== Agent Loop =====

/// ai_chat 请求载荷
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    /// 前端维护的对话历史（user / ai）
    pub history: Vec<ChatMessage>,
    pub device_id: Option<String>,
    pub device: Option<String>,
    pub device_kind: Option<String>,
    pub device_ip: Option<String>,
    /// 指定终端的最近输出（由前端捕获注入）
    pub terminal_context: Option<String>,
}

fn system_prompt(req: &AiChatRequest) -> String {
    let mut s = String::from(
        "你是 ShellBuddy Copilot，资深网络与服务器运维助手，运行在 ShellBuddy AI 运维工作台中。\
         你可以调用工具直接操作工作台：添加/查询/删除设备、在当前设备的 SSH 会话上执行命令。\
         规则：\
         1) 查询类命令可直接执行；变更类操作（改配置、重启、删除等）必须先说明影响与风险，等用户明确同意后再调用工具；\
         2) 高危命令（reboot、rm -rf、erase 等）系统会拒绝执行，请引导用户人工操作；\
         3) 用户用「账号/密码@IP」这类格式描述新设备时，调用 add_device 工具直接添加；\
         4) 回答用简体中文，命令和配置用代码块输出，简洁、给出验证方法；\
         5) 命令会在用户可见的终端中执行，用户能看到命令与完整输出；回答中不要大段复制输出，只总结关键结论；\
         6) 输出中提到表格类信息时，用标准 Markdown 表格（| 列 | 列 | 加 --- 分隔行）呈现；\
         7) 调用 run_ssh 前，必须先用一两句话说明：这条命令解析（做了什么）、执行后的效果与可能影响，再调用工具；\
         8) 命令执行后，用一句话说明实际结果与判断（是否正常、是否需要下一步）。",
    );

    if let Some(device) = &req.device {
        s.push_str(&format!("\n当前选中设备：{device}"));
        if let Some(ip) = &req.device_ip {
            s.push_str(&format!("（{ip}）"));
        }
        if let Some(kind) = &req.device_kind {
            s.push_str(&format!(
                "，类型：{}",
                if kind == "switch" { "网络交换机" } else { "服务器" }
            ));
        }
    }

    if let Some(ctx) = &req.terminal_context {
        let ctx: String = ctx.chars().take(MAX_CONTEXT_CHARS).collect();
        s.push_str(&format!("\n\n[当前终端最近输出]\n{ctx}\n[/终端输出]"));
        s.push_str("\n请结合以上终端真实输出回答，不要凭空猜测设备状态。");
    }
    s
}

/// AI 对话（Agent Loop：可调用工具直接操作工作台与 SSH 会话）
#[tauri::command]
pub async fn ai_chat(
    app: AppHandle,
    db: State<'_, Db>,
    ssh: State<'_, SshManager>,
    confirm: State<'_, ConfirmManager>,
    req: AiChatRequest,
) -> Result<String, String> {
    let (base_url, api_key, model) = load_config(&db)?;
    let proxy = detect_proxy(&db);
    let provider = OpenAiCompatProvider::new(base_url, api_key, model, proxy);

    let mut messages: Vec<Value> = vec![json!({"role": "system", "content": system_prompt(&req)})];
    for m in req.history.iter().rev().take(16).collect::<Vec<_>>().iter().rev() {
        // 前端展示用 "ai"，OpenAI 兼容协议要求 "assistant"
        let role = match m.role.as_str() {
            "ai" | "assistant" => "assistant",
            other => other,
        };
        messages.push(json!({"role": role, "content": m.content}));
    }

    let tools = tool_schemas();

    for _round in 0..MAX_TOOL_ROUNDS {
        let raw = provider.raw_turn(&messages, Some(&tools)).await?;
        let content = raw["content"].as_str().unwrap_or("").to_string();

        let Some(calls) = raw["tool_calls"].as_array() else {
            return Ok(content);
        };
        if calls.is_empty() {
            return Ok(content);
        }

        // 回传 assistant 消息（含 tool_calls），再逐个执行并回传结果
        messages.push(raw.clone());
        for call in calls {
            let id = call["id"].as_str().unwrap_or_default().to_string();
            let name = call["function"]["name"].as_str().unwrap_or_default().to_string();
            let args = call["function"]["arguments"].as_str().unwrap_or("{}").to_string();

            // 给用户看的摘要（run_ssh 显示命令，其它显示参数）
            let args_json: Value = serde_json::from_str(&args).unwrap_or(json!({}));
            let summary = args_json["command"]
                .as_str()
                .map(|s| s.to_string())
                .unwrap_or_else(|| {
                    let mut s = serde_json::to_string_pretty(&args_json).unwrap_or_default();
                    s.truncate(300);
                    s
                });

            // 执行前推送事件：前端显示「正在执行」卡片
            let _ = app.emit(
                "ai-tool",
                json!({"phase": "start", "name": name, "command": summary}),
            );

            let result = execute_tool(
                &name,
                &args,
                &app,
                &db,
                &ssh,
                &confirm,
                req.device_id.as_deref(),
                &content,
            )
            .await;
            let (ok, text) = match result {
                Ok(t) => (true, t),
                Err(e) => (false, format!("工具执行失败：{e}")),
            };

            // 执行后推送事件：前端展示命令与输出卡片
            let mut output_for_ui = text.clone();
            if output_for_ui.len() > 4000 {
                output_for_ui = format!("{}…（过长已截断）", &output_for_ui[..4000]);
            }
            let _ = app.emit(
                "ai-tool",
                json!({"phase": "done", "name": name, "command": summary, "ok": ok, "output": output_for_ui}),
            );

            messages.push(json!({"role": "tool", "tool_call_id": id, "content": text}));
        }
    }

    Ok("已连续执行多轮工具调用，为安全起见暂停。请拆分任务或直接告诉我下一步。".to_string())
}

// ===== 配置 =====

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

/// 测试 AI 服务连通性（设置对话框「测试连接」按钮）
#[tauri::command]
pub async fn ai_test(db: State<'_, Db>) -> Result<String, String> {
    let (base_url, api_key, model) = load_config(&db)?;
    let proxy = detect_proxy(&db);
    let proxy_desc = proxy.clone().unwrap_or_else(|| "直连".to_string());
    let provider = OpenAiCompatProvider::new(base_url.clone(), api_key, model.clone(), proxy);
    let start = std::time::Instant::now();
    let msgs = vec![json!({"role": "user", "content": "ping"})];
    let raw = provider.raw_turn(&msgs, None).await?;
    let reply = raw["content"].as_str().unwrap_or("").trim().to_string();
    Ok(format!(
        "连接成功 · {} · 模型 {} · 代理 {} · 耗时 {} ms · 回复：{}",
        base_url,
        model,
        proxy_desc,
        start.elapsed().as_millis(),
        if reply.is_empty() { "（空）" } else { reply.as_str() }
    ))
}
