//! SFTP 文件传输：复用 SSH 连接打开 sftp 子系统，提供服务端文件浏览 / 上传 / 下载 / 增删。

use crate::db::Db;
use crate::ssh::{self, SshManager};
use russh_sftp::client::SftpSession;
use russh_sftp::protocol::OpenFlags;
use serde::Serialize;
use tokio::io::AsyncWriteExt;
use std::collections::HashMap;
use std::sync::Arc;
use tauri::{AppHandle, State};
use tokio::sync::Mutex;

/// SFTP 会话池：device_id → 会话
#[derive(Default)]
pub struct SftpManager(pub Mutex<HashMap<String, Arc<SftpSession>>>);

/// 远端文件条目
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    /// 修改时间（Unix 秒）
    pub modified: Option<u64>,
}

/// 取得（必要时建立）指定设备的 SFTP 会话
async fn ensure_sftp(
    app: &AppHandle,
    db: &State<'_, Db>,
    ssh: &State<'_, SshManager>,
    mgr: &State<'_, SftpManager>,
    device_id: &str,
) -> Result<Arc<SftpSession>, String> {
    let session_id = format!("ssh-{device_id}");

    // 命中缓存：但要确认底层 SSH 会话仍然存活，否则丢弃重建
    if let Some(cached) = mgr.0.lock().await.get(device_id).cloned() {
        let alive = ssh.0.lock().await.contains_key(&session_id);
        if alive {
            return Ok(cached);
        }
        mgr.0.lock().await.remove(device_id);
    }

    // 复用已有 SSH 会话；没有则自动连接
    ssh::connect_session(app, ssh, db, device_id).await?;

    // Handle 不实现 Clone，这里在会话锁内直接开通道（锁短暂持有）
    let channel = {
        let sessions = ssh.0.lock().await;
        let session = sessions
            .get(&session_id)
            .ok_or("SSH 会话不可用，请重新连接设备")?;
        session
            .handle
            .channel_open_session()
            .await
            .map_err(|e| format!("打开 SFTP 通道失败：{e}"))?
    };
    channel
        .request_subsystem(true, "sftp")
        .await
        .map_err(|e| format!("服务器不支持 SFTP 子系统：{e}"))?;

    let sftp = SftpSession::new(channel.into_stream())
        .await
        .map_err(|e| format!("SFTP 握手失败：{e}"))?;

    let arc = Arc::new(sftp);
    mgr.0.lock().await.insert(device_id.to_string(), arc.clone());
    Ok(arc)
}

/// 浏览目录
#[tauri::command]
pub async fn sftp_list(
    app: AppHandle,
    db: State<'_, Db>,
    ssh: State<'_, SshManager>,
    mgr: State<'_, SftpManager>,
    device_id: String,
    path: String,
) -> Result<Vec<RemoteEntry>, String> {
    let sftp = ensure_sftp(&app, &db, &ssh, &mgr, &device_id).await?;
    let dir = sftp
        .read_dir(path.clone())
        .await
        .map_err(|e| format!("读取目录失败：{e}"))?;

    let mut items: Vec<RemoteEntry> = Vec::new();
    for entry in dir {
        let name = entry.file_name();
        if name == "." || name == ".." {
            continue;
        }
        let meta = entry.metadata();
        items.push(RemoteEntry {
            path: entry.path(),
            name,
            is_dir: meta.is_dir(),
            size: meta.size.unwrap_or(0),
            modified: meta.mtime.map(|v| v as u64),
        });
    }
    // 目录优先，其次按名称排序
    items.sort_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });
    Ok(items)
}

/// 解析登录用户的家目录（FinalShell 风格：连接后默认进入 home）
#[tauri::command]
pub async fn sftp_home(
    app: AppHandle,
    db: State<'_, Db>,
    ssh: State<'_, SshManager>,
    mgr: State<'_, SftpManager>,
    device_id: String,
) -> Result<String, String> {
    let sftp = ensure_sftp(&app, &db, &ssh, &mgr, &device_id).await?;
    sftp.canonicalize(".")
        .await
        .map_err(|e| format!("获取家目录失败：{e}"))
}

/// 新建目录
#[tauri::command]
pub async fn sftp_mkdir(
    app: AppHandle,
    db: State<'_, Db>,
    ssh: State<'_, SshManager>,
    mgr: State<'_, SftpManager>,
    device_id: String,
    path: String,
) -> Result<(), String> {
    let sftp = ensure_sftp(&app, &db, &ssh, &mgr, &device_id).await?;
    sftp.create_dir(path)
        .await
        .map_err(|e| format!("创建目录失败：{e}"))
}

/// 删除文件或空目录
#[tauri::command]
pub async fn sftp_remove(
    app: AppHandle,
    db: State<'_, Db>,
    ssh: State<'_, SshManager>,
    mgr: State<'_, SftpManager>,
    device_id: String,
    path: String,
    is_dir: bool,
) -> Result<(), String> {
    let sftp = ensure_sftp(&app, &db, &ssh, &mgr, &device_id).await?;
    let target = path.clone();
    let res = if is_dir {
        sftp.remove_dir(path).await
    } else {
        sftp.remove_file(path).await
    };
    res.map_err(|e| format!("删除失败：{e}"))?;

    {
        let conn = db.0.lock().unwrap();
        let _ = crate::db::append_audit(
            &conn,
            &device_id,
            "delete",
            &format!("删除{} {}", if is_dir { "目录" } else { "文件" }, target),
        );
    }
    Ok(())
}

/// 重命名 / 移动
#[tauri::command]
pub async fn sftp_rename(
    app: AppHandle,
    db: State<'_, Db>,
    ssh: State<'_, SshManager>,
    mgr: State<'_, SftpManager>,
    device_id: String,
    from: String,
    to: String,
) -> Result<(), String> {
    let sftp = ensure_sftp(&app, &db, &ssh, &mgr, &device_id).await?;
    sftp.rename(from, to)
        .await
        .map_err(|e| format!("重命名失败：{e}"))
}

/// 下载文件（返回字节，前端负责保存）
#[tauri::command]
pub async fn sftp_read(
    app: AppHandle,
    db: State<'_, Db>,
    ssh: State<'_, SshManager>,
    mgr: State<'_, SftpManager>,
    device_id: String,
    path: String,
) -> Result<Vec<u8>, String> {
    let sftp = ensure_sftp(&app, &db, &ssh, &mgr, &device_id).await?;
    sftp.read(path)
        .await
        .map_err(|e| format!("下载失败：{e}"))
}

/// 上传文件（一次性，适合小文件）
#[tauri::command]
pub async fn sftp_write(
    app: AppHandle,
    db: State<'_, Db>,
    ssh: State<'_, SshManager>,
    mgr: State<'_, SftpManager>,
    device_id: String,
    path: String,
    data: Vec<u8>,
) -> Result<usize, String> {
    let sftp = ensure_sftp(&app, &db, &ssh, &mgr, &device_id).await?;
    let len = data.len();
    sftp.write(path.clone(), &data)
        .await
        .map_err(|e| format!("上传失败：{e}"))?;

    // 审计：记录上传动作（不记录文件内容，避免库膨胀）
    {
        let conn = db.0.lock().unwrap();
        let _ = crate::db::append_audit(
            &conn,
            &device_id,
            "upload",
            &format!("上传 {}（{} 字节）", path, len),
        );
    }
    Ok(len)
}

/// 分片上传（大文件）：first=true 时截断建文件，后续分片追加写入
#[tauri::command]
pub async fn sftp_upload_chunk(
    app: AppHandle,
    db: State<'_, Db>,
    ssh: State<'_, SshManager>,
    mgr: State<'_, SftpManager>,
    device_id: String,
    path: String,
    data: Vec<u8>,
    first: bool,
) -> Result<usize, String> {
    let sftp = ensure_sftp(&app, &db, &ssh, &mgr, &device_id).await?;

    let mut flags = OpenFlags::WRITE | OpenFlags::CREATE;
    flags |= if first {
        OpenFlags::TRUNCATE
    } else {
        OpenFlags::APPEND
    };

    let mut file = sftp
        .open_with_flags(path.clone(), flags)
        .await
        .map_err(|e| format!("打开远端文件失败：{e}"))?;
    file.write_all(&data)
        .await
        .map_err(|e| format!("写入远端文件失败：{e}"))?;
    file.shutdown()
        .await
        .map_err(|e| format!("关闭远端文件失败：{e}"))?;

    Ok(data.len())
}

/// 关闭并清理某设备的 SFTP 会话
#[tauri::command]
pub async fn sftp_close(mgr: State<'_, SftpManager>, device_id: String) -> Result<(), String> {
    let session = mgr.0.lock().await.remove(&device_id);
    if let Some(s) = session {
        let _ = s.close().await;
    }
    Ok(())
}
