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
pub struct ClientHandler;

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
    /// 交互式 Shell 最近输出缓存（环形）：供 AI 在终端执行命令后抓取输出
    pub outbuf: Arc<std::sync::Mutex<String>>,
}

/// 输出缓存上限（保留尾部）
const OUTBUF_MAX: usize = 64 * 1024;

fn push_outbuf(buf: &Arc<std::sync::Mutex<String>>, text: &str) {
    let mut b = buf.lock().unwrap();
    b.push_str(text);
    if b.len() > OUTBUF_MAX {
        let mut cut = b.len() - OUTBUF_MAX / 2;
        while cut > 0 && !b.is_char_boundary(cut) {
            cut -= 1;
        }
        b.drain(..cut);
    }
}

/// SSH 会话管理器。用 tokio Mutex：写命令需要跨 await 持有写半部
#[derive(Default)]
pub struct SshManager(pub Mutex<HashMap<String, SshSession>>);

/// 建立 SSH 连接核心逻辑（幂等）：已连接直接返回；否则读取凭证、认证、开 PTY Shell、启动输出转发。
/// 供 `ssh_connect` 命令与 AI 工具自动连接共用。
pub async fn connect_session(
    app: &AppHandle,
    ssh: &State<'_, SshManager>,
    db: &State<'_, Db>,
    device_id: &str,
) -> Result<String, String> {
    let session_id = format!("ssh-{device_id}");

    // 幂等：会话已存在则直接返回
    if ssh.0.lock().await.contains_key(&session_id) {
        return Ok(session_id);
    }

    // 读取设备与凭证（std 锁不跨 await 持有）
    let (host, port, username, password) = {
        let conn = db.0.lock().unwrap();
        crate::db::device_credentials(&conn, device_id)?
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

    // 输出缓存：AI 在终端执行命令时按增量抓取
    let outbuf = Arc::new(std::sync::Mutex::new(String::new()));

    // 后台任务持续读取通道输出并推送到前端
    let sid = session_id.clone();
    let app2 = app.clone();
    let ob = outbuf.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            let text = match read.wait().await {
                Some(ChannelMsg::Data { ref data }) => String::from_utf8_lossy(data).to_string(),
                Some(ChannelMsg::ExtendedData { ref data, .. }) => {
                    String::from_utf8_lossy(data).to_string()
                }
                Some(ChannelMsg::ExitStatus { .. }) | Some(ChannelMsg::Close) | None => break,
                _ => continue,
            };
            push_outbuf(&ob, &text);
            let _ = app2.emit(&format!("ssh-output:{sid}"), text);
        }
        let _ = app2.emit(&format!("ssh-exit:{sid}"), ());
    });

    ssh.0
        .lock()
        .await
        .insert(session_id.clone(), SshSession { handle, write, outbuf });
    Ok(session_id)
}

/// 建立 SSH 连接并启动交互式 Shell（按设备 ID 从数据库读取凭证）
#[tauri::command]
pub async fn ssh_connect(
    app: AppHandle,
    ssh: State<'_, SshManager>,
    db: State<'_, Db>,
    session_id: String,
    device_id: String,
) -> Result<(), String> {
    let _ = session_id;
    connect_session(&app, &ssh, &db, &device_id).await.map(|_| ())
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

/// 在已连接的 SSH 会话上执行单条命令并收集输出。
/// 供 `ssh_exec` 命令与 AI 工具 `run_ssh` 共用；复用已有连接，新开 exec 通道，不影响交互式 Shell。
pub async fn exec_on_session(
    sessions: &mut HashMap<String, SshSession>,
    session_id: &str,
    command: &str,
) -> Result<String, String> {
    let session = sessions
        .get_mut(session_id)
        .ok_or("SSH 会话不存在，请先连接设备")?;

    let mut channel = session
        .handle
        .channel_open_session()
        .await
        .map_err(|e| format!("打开执行通道失败：{e}"))?;
    channel
        .exec(false, command)
        .await
        .map_err(|e| format!("命令执行请求失败：{e}"))?;

    let mut out = String::new();
    while let Some(msg) = channel.wait().await {
        match msg {
            ChannelMsg::Data { ref data } => out.push_str(&String::from_utf8_lossy(data)),
            ChannelMsg::ExtendedData { ref data, .. } => out.push_str(&String::from_utf8_lossy(data)),
            ChannelMsg::Eof | ChannelMsg::Close | ChannelMsg::ExitStatus { .. } => break,
            _ => {}
        }
    }
    Ok(out)
}

/// 高危命令黑名单：命中则拒绝自动执行（执行边界策略）
const DANGEROUS_PATTERNS: &[&str] = &[
    "rm -rf", "mkfs", "dd if=", "reboot", "shutdown", "poweroff", "halt",
    "reload", "erase", "format ", "del /f", "rm -fr", ":(){", "chmod -R 777 /",
];

pub fn is_dangerous_command(cmd: &str) -> bool {
    let lower = cmd.to_lowercase();
    DANGEROUS_PATTERNS.iter().any(|p| lower.contains(p))
}

/// 清理 ANSI 转义序列 / 回车 / 退格，得到纯文本输出
pub fn strip_ansi(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\u{1b}' => match chars.peek() {
                // CSI: ESC [ ... 终止字母
                Some('[') => {
                    chars.next();
                    while let Some(&n) = chars.peek() {
                        chars.next();
                        if n.is_ascii_alphabetic() || n == '@' || n == '~' {
                            break;
                        }
                    }
                }
                // OSC: ESC ] ... BEL
                Some(']') => {
                    chars.next();
                    while let Some(&n) = chars.peek() {
                        chars.next();
                        if n == '\u{7}' {
                            break;
                        }
                    }
                }
                _ => {
                    chars.next();
                }
            },
            '\r' => {}
            '\u{8}' => {
                out.pop();
            }
            _ => out.push(c),
        }
    }
    out
}

/// 在**用户可见的交互式终端**中执行命令：
/// 写入 Shell 输入 → 轮询输出缓存直到静止 → 返回该命令产生的输出（已清理控制字符）。
/// AI 用它执行命令时，用户能直接在终端看到命令与结果，聊天框只展示摘要。
pub async fn exec_in_shell(
    sessions: &mut HashMap<String, SshSession>,
    session_id: &str,
    command: &str,
) -> Result<String, String> {
    use std::time::Duration;

    let session = sessions
        .get_mut(session_id)
        .ok_or("SSH 会话不存在，请先连接设备")?;

    // 记录当前输出尾部作为增量基准
    let marker: String = {
        let buf = session.outbuf.lock().unwrap();
        let tail: String = buf.chars().rev().take(200).collect();
        tail.chars().rev().collect()
    };

    session
        .write
        .data_bytes(format!("{command}\n").into_bytes())
        .await
        .map_err(|e| format!("写入终端失败：{e}"))?;

    // 轮询等待输出静止（最长 20s，连续 750ms 无新增即视为完成）
    let mut last_len = 0usize;
    let mut quiet = 0;
    for _ in 0..80 {
        tokio::time::sleep(Duration::from_millis(250)).await;
        let len = session.outbuf.lock().unwrap().len();
        if len == last_len {
            quiet += 1;
            if quiet >= 3 {
                break;
            }
        } else {
            last_len = len;
            quiet = 0;
        }
    }

    // 提取命令执行期间的增量输出
    let full = session.outbuf.lock().unwrap().clone();
    let raw = if marker.is_empty() {
        full
    } else if let Some(pos) = full.rfind(&marker) {
        full[pos + marker.len()..].to_string()
    } else {
        full[full.len().saturating_sub(8192)..].to_string()
    };
    Ok(strip_ansi(&raw))
}

/// 执行 SSH 命令（在当前已连接设备上）
#[tauri::command]
pub async fn ssh_exec(
    ssh: State<'_, SshManager>,
    session_id: String,
    command: String,
) -> Result<String, String> {
    if is_dangerous_command(&command) {
        return Err(format!("「{command}」命中高危命令黑名单，已拒绝自动执行。请在终端中人工执行。"));
    }
    let mut sessions = ssh.0.lock().await;
    exec_on_session(&mut sessions, &session_id, &command).await
}
