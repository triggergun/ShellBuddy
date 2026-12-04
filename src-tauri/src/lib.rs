mod ai;
mod db;
mod error;
mod pty;
mod ssh;

use db::Db;
use pty::PtyManager;
use tauri::Manager;

/// Tauri 应用入口：注册状态与命令
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // 初始化本地 SQLite（设备库 / 会话历史 / AI 对话记录）
            let dir = app
                .path()
                .app_data_dir()
                .expect("无法获取应用数据目录");
            let db = db::init(&dir).expect("数据库初始化失败");
            app.manage(db);
            Ok(())
        })
        .manage(PtyManager::default())
        .invoke_handler(tauri::generate_handler![
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            ssh::ssh_connect,
            ai::ai_generate,
            db::device_list,
        ])
        .run(tauri::generate_context!())
        .expect("ShellBuddy 启动失败");
}
