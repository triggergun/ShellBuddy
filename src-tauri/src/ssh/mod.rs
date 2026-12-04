//! SSH 远程会话：基于 russh 实现密码认证 + 交互式 PTY Shell。
//!
//! 数据流：
//! - 输出：读取线程 `ChannelReadHalf::wait()` 循环，经 `ssh-output:{session_id}` 事件推送到前端 xterm.js
//! - 输入：前端 `ssh_write` 命令 → `ChannelWriteHalf::data_bytes`
//! - 尺寸：前端 `ssh_resize` 命令 → `window_change`

use crate::db::Db;
use russh::client::{self, AuthResult, Handle};
use russh::{ChannelMsg, Disconnect};
use std::collections::HashMap;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::Mutex;

/// 主机密钥校验器
/// TODO：生产环境应校验主机指纹（known_hosts 机制），拒绝未知主机
struct ClientHandler;

impl client::Handler for ClientHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        _key: &russh::keys::PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        Ok(true)
    }
}

pub struct SshSession {
    /// 会话句柄：保持连接存活，用于断开
    pub handle: Handle<ClientHandler>,
    /// 通道写半部：输入、窗口尺寸、关闭
    pub write: russh::ChannelWriteHalf<client::Msg>,
}

/// SSH 会话管理器。用 tokio Mutex：写命令需要跨 await 持有写半部
#[derive(Default)]
pub struct SshManager(pub Mutex<HashMap<String, SshSession>>);

/// 建立 SSH 连接并启动交互式 Shell（按设备 ID 从数据库读取凭证）
#[tauri::command]
pub async fn ssh_connect(
    app: AppHandle,
    ssh: State<'_, SshManager>,
    db: State<'_, Db>,
    session_id: String,
    device_id: String,
) -> Result<(), String> {
    // 幂等：会话已存在则直接返回
    if ssh.0.lock().await.contains_key(&session_id) {
        return Ok(());
    }

    // 读取设备与凭证（std 锁不跨 await 持有）
    let (host, port, username, password) = {
        let conn = db.0.lock().unwrap();
        crate::db::device_credentials(&conn, &device_id)?
    };

    let config = Arc::new(client::Config::default());
    let mut handle = client::connect(config, (host.as_str(), port), ClientHandler)
        .await
        .map_err(|e| format!("SSH 连接失败：{host}:{port} · {e}"))?;

    let auth: AuthResult = handle
        .authenticate_password(&username, &password)
        .await
        .map_err(|e| format!("SSH 认证失败：{e}"))?;
    if !auth.success() {
        return Err("SSH 认证失败：用户名或密码错误".to_string());
    }

    let channel = handle
        .channel_open_session()
        .await
        .map_err(|e| format!("打开会话通道失败：{e}"))?;
    channel
        .request_pty(false, "xterm-256color", 100, 30, 0, 0, &[])
        .await
        .map_err(|e| format!("请求 PTY 失败：{e}"))?;
    channel
        .request_shell(true)
        .await
        .map_err(|e| format!("请求 Shell 失败：{e}"))?;

    let (mut read, write) = channel.split();

    // 后台任务持续读取通道输出并推送到前端
    let sid = session_id.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            match read.wait().await {
                Some(ChannelMsg::Data { ref data }) => {
                    let _ = app.emit(
                        &format!("ssh-output:{sid}"),
                        String::from_utf8_lossy(data).to_string(),
                    );
                }
                Some(ChannelMsg::ExtendedData { ref data, .. }) => {
                    let _ = app.emit(
                        &format!("ssh-output:{sid}"),
                        String::from_utf8_lossy(data).to_string(),
                    );
                }
                Some(ChannelMsg::ExitStatus { .. }) | Some(ChannelMsg::Close) | None => break,
                _ => {}
            }
        }
        let _ = app.emit(&format!("ssh-exit:{sid}"), ());
    });

    ssh.0.lock().await.insert(session_id, SshSession { handle, write });
    Ok(())
}

/// 向 SSH 会话写入用户输入
#[tauri::command]
pub async fn ssh_write(
    ssh: State<'_, SshManager>,
    session_id: String,
    data: String,
) -> Result<(), String> {
    let mut sessions = ssh.0.lock().await;
    let session = sessions.get_mut(&session_id).ok_or("SSH 会话不存在")?;
    session
        .write
        .data_bytes(data.into_bytes())
        .await
        .map_err(|e| e.to_string())
}

/// 通知服务器终端尺寸变化
#[tauri::command]
pub async fn ssh_resize(
    ssh: State<'_, SshManager>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let mut sessions = ssh.0.lock().await;
    let session = sessions.get_mut(&session_id).ok_or("SSH 会话不存在")?;
    session
        .write
        .window_change(cols as u32, rows as u32, 0, 0)
        .await
        .map_err(|e| e.to_string())
}

/// 关闭 SSH 会话
#[tauri::command]
pub async fn ssh_kill(ssh: State<'_, SshManager>, session_id: String) -> Result<(), String> {
    let mut sessions = ssh.0.lock().await;
    if let Some(session) = sessions.remove(&session_id) {
        let _ = session.write.close().await;
        let _ = session
            .handle
            .disconnect(Disconnect::ByApplication, "", "English")
            .await;
    }
    Ok(())
}
