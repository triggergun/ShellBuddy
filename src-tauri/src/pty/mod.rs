//! 本地 PTY 会话管理。
//! 基于 portable-pty 提供跨平台真实终端（Windows ConPTY / Unix PTY），
//! 输出通过 Tauri 事件 `pty-output:{session_id}` 流式推送到前端 xterm.js。

use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

pub struct PtySession {
    pub master: Box<dyn MasterPty + Send>,
    pub writer: Box<dyn Write + Send>,
    pub child: Box<dyn portable_pty::Child + Send + Sync>,
}

#[derive(Default)]
pub struct PtyManager(pub Mutex<HashMap<String, PtySession>>);

fn default_shell() -> String {
    if cfg!(windows) {
        "powershell.exe".to_string()
    } else {
        std::env::var("SHELL").unwrap_or_else(|_| "/bin/bash".to_string())
    }
}

/// 创建 PTY 会话并启动读取线程
#[tauri::command]
pub fn pty_spawn(
    app: AppHandle,
    state: State<'_, PtyManager>,
    session_id: String,
    shell: Option<String>,
) -> Result<(), String> {
    // 幂等：会话已存在则直接返回
    if state.0.lock().unwrap().contains_key(&session_id) {
        return Ok(());
    }

    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize { rows: 30, cols: 100, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())?;

    let mut cmd = CommandBuilder::new(shell.unwrap_or_else(default_shell));
    if cfg!(windows) {
        cmd.cwd(std::env::var("USERPROFILE").unwrap_or_else(|_| "C:\\".into()));
    }

    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let master = pair.master;
    drop(pair.slave);

    // 后台线程持续读取 PTY 输出并推送到前端
    let sid = session_id.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let _ = app.emit(&format!("pty-output:{sid}"), &buf[..n]);
                }
            }
        }
        let _ = app.emit(&format!("pty-exit:{sid}"), ());
    });

    state
        .0
        .lock()
        .unwrap()
        .insert(session_id, PtySession { master, writer, child });
    Ok(())
}

/// 向会话写入用户输入
#[tauri::command]
pub fn pty_write(
    state: State<'_, PtyManager>,
    session_id: String,
    data: String,
) -> Result<(), String> {
    let mut sessions = state.0.lock().unwrap();
    let session = sessions.get_mut(&session_id).ok_or("PTY 会话不存在")?;
    session.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())
}

/// 调整会话尺寸（终端 fit）
#[tauri::command]
pub fn pty_resize(
    state: State<'_, PtyManager>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let mut sessions = state.0.lock().unwrap();
    let session = sessions.get_mut(&session_id).ok_or("PTY 会话不存在")?;
    session
        .master
        .resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())
}

/// 关闭会话
#[tauri::command]
pub fn pty_kill(state: State<'_, PtyManager>, session_id: String) -> Result<(), String> {
    if let Some(mut session) = state.0.lock().unwrap().remove(&session_id) {
        let _ = session.child.kill();
    }
    Ok(())
}
