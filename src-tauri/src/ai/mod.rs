//! AI Agent Loop（预留模块）。
//!
//! 关键工程点：不让 LLM 直接「裸写 CLI」，遵循「检索 → 生成 → 验证 → 人工确认」链路：
//! 1. 检索层：读取设备 running-config、厂商手册（RAG）
//! 2. 生成层：调用 LLM 生成候选 CLI 配置
//! 3. 验证层：语法 / 模式校验，产出 Diff 与风险提示
//! 4. 前端呈现「应用到终端 / 仅查看 Diff / 解释风险」，用户确认后才执行

/// AI 生成候选配置（占位，待接入 LLM Provider）
#[tauri::command]
pub fn ai_generate(prompt: String, device: String) -> Result<String, String> {
    // TODO:
    // 1. LLM Provider 抽象（OpenAI 兼容接口 / 本地推理），流式输出经 Tauri Channel 推送
    // 2. 上下文组装：设备信息 + running-config + 相关手册片段
    // 3. 输出结构化结果：候选配置 + diff + 风险等级
    Ok(format!(
        "[占位回复] 已收到针对 {device} 的请求：\"{prompt}\"。\n\
         AI Agent Loop（检索 → 生成 → 验证）尚未接入 LLM，\n\
         后续在本模块（src-tauri/src/ai/mod.rs）中实现。"
    ))
}
