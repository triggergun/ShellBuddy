mod ai;
mod db;
mod error;
mod pty;
mod sftp;
mod ssh;

use pty::PtyManager;
use ssh::SshManager;
use tauri::Manager;

/// Tauri 应用入口：注册状态与命令
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // 初始化本地 SQLite（设备库 / 凭证 / 会话历史 / AI 对话记录）
            let dir = app
                .path()
                .app_data_dir()
                .expect("无法获取应用数据目录");
            let db = db::init(&dir).expect("数据库初始化失败");
            app.manage(db);
            Ok(())
        })
        .manage(PtyManager::default())
        .manage(SshManager::default())
        .manage(ai::ConfirmManager::default())
        .manage(sftp::SftpManager::default())
        .invoke_handler(tauri::generate_handler![
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            ssh::ssh_connect,
            ssh::ssh_write,
            ssh::ssh_resize,
            ssh::ssh_kill,
            ssh::ssh_exec,
            sftp::sftp_home,
            sftp::sftp_list,
            sftp::sftp_mkdir,
            sftp::sftp_remove,
            sftp::sftp_rename,
            sftp::sftp_read,
            sftp::sftp_write,
            sftp::sftp_upload_chunk,
            sftp::sftp_close,
            db::audit_list,
            db::audit_export,
            ai::ai_chat,
            ai::ai_confirm_reply,
            ai::ai_test,
            db::device_list,
            db::device_add,
            db::device_update,
            db::device_delete,
            db::credential_username,
            db::group_rename,
            db::group_delete,
            db::setting_get,
            db::setting_set,
        ])
        .run(tauri::generate_context!())
        .expect("ShellBuddy 启动失败");
}
