//! SSH 远程会话（预留模块）。
//! 计划基于 russh 实现：密码 / 密钥认证、会话保活、通道复用。
//! 交换机设备可经由 SSH CLI 会话下发配置；后续再叠加 NETCONF/YANG 结构化通道。

/// 建立 SSH 连接（占位，待实现）
#[tauri::command]
pub fn ssh_connect(host: String, port: u16, username: String) -> Result<String, String> {
    // TODO:
    // 1. russh 客户端握手与认证（支持密码与密钥，凭证引用存 SQLite）
    // 2. 请求 PTY 通道，接入 pty.rs 相同的读写 / 事件流模型
    // 3. 交换机厂商探测（Cisco IOS-XE / Huawei VRP / H3C Comware 等）
    Err(format!("SSH 尚未实现：{username}@{host}:{port}"))
}
