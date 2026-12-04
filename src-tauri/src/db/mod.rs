//! 本地存储：SQLite（rusqlite，bundled 编译）。
//! 存储：资产设备库、登录凭证、会话历史、AI 对话记录。
//! 数据库文件位于应用数据目录。
//!
//! 安全说明：框架阶段密码明文入库便于联调；生产环境应改为 OS Keychain 或加密存储。

use crate::error::AppResult;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;
use tauri::State;

pub struct Db(pub Mutex<Connection>);

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS devices (
  id     TEXT PRIMARY KEY,
  name   TEXT NOT NULL,
  ip     TEXT NOT NULL,
  port   INTEGER NOT NULL DEFAULT 22,
  kind   TEXT NOT NULL CHECK (kind IN ('switch','server')),
  grp    TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok'
);
CREATE TABLE IF NOT EXISTS credentials (
  device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  username  TEXT NOT NULL,
  password  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  device_id  TEXT,
  kind       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id  TEXT,
  role       TEXT NOT NULL CHECK (role IN ('user','ai')),
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id        TEXT PRIMARY KEY,
  ts        INTEGER NOT NULL,
  device    TEXT NOT NULL,
  kind      TEXT NOT NULL,
  content   TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  hash      TEXT NOT NULL
);
"#;

/// 初始化数据库：建表 + 旧库迁移（不写入任何静态/种子数据）
pub fn init(dir: &Path) -> AppResult<Db> {
    std::fs::create_dir_all(dir)?;
    let conn = Connection::open(dir.join("shellbuddy.db"))?;
    conn.execute_batch(SCHEMA)?;
    migrate(&conn);
    Ok(Db(Mutex::new(conn)))
}

/// 旧库迁移：为已存在的 devices 表补充 port 列（列已存在时忽略报错）
fn migrate(conn: &Connection) {
    let _ = conn.execute("ALTER TABLE devices ADD COLUMN port INTEGER NOT NULL DEFAULT 22", []);
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    pub ip: String,
    pub port: u16,
    pub kind: String,
    pub group: String,
    pub status: String,
    /// 是否已配置登录凭证（有凭证才走 SSH 远程会话）
    pub has_auth: bool,
}

/// 新增设备载荷（来自「添加服务器」对话框）
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewDevice {
    pub name: String,
    pub ip: String,
    pub port: u16,
    pub username: String,
    pub password: String,
    pub kind: String,
    pub group: String,
}

// ===== 内部复用函数（tauri 命令层与 AI 工具层共用） =====

/// 查询资产设备列表
pub fn list_devices(conn: &Connection) -> Result<Vec<Device>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT d.id, d.name, d.ip, d.port, d.kind, d.grp, d.status, \
                    EXISTS(SELECT 1 FROM credentials c WHERE c.device_id = d.id) \
             FROM devices d ORDER BY d.id",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(Device {
                id: r.get(0)?,
                name: r.get(1)?,
                ip: r.get(2)?,
                port: r.get(3)?,
                kind: r.get(4)?,
                group: r.get(5)?,
                status: r.get(6)?,
                has_auth: r.get::<_, i64>(7)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

/// 按名称查找设备
pub fn find_device_by_name(conn: &Connection, name: &str) -> Result<Option<Device>, String> {
    let devices = list_devices(conn)?;
    Ok(devices.into_iter().find(|d| d.name == name))
}

/// 创建设备（含凭证），同名冲突则报错
pub fn create_device(
    conn: &Connection,
    name: &str,
    ip: &str,
    port: u16,
    username: &str,
    password: &str,
    kind: &str,
    group: &str,
) -> Result<Device, String> {
    if name.trim().is_empty() || ip.trim().is_empty() {
        return Err("名称与 IP 不能为空".to_string());
    }
    if kind != "switch" && kind != "server" {
        return Err("设备类型不合法（server / switch）".to_string());
    }

    let exists: i64 = conn
        .query_row("SELECT COUNT(*) FROM devices WHERE name = ?1", [name], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if exists > 0 {
        return Err(format!("同名设备「{name}」已存在"));
    }

    let id = uuid::Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO devices (id, name, ip, port, kind, grp, status) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'ok')",
        params![id, name.trim(), ip.trim(), port, kind, group.trim()],
    )
    .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO credentials (device_id, username, password) VALUES (?1, ?2, ?3)",
        params![id, username, password],
    )
    .map_err(|e| e.to_string())?;

    Ok(Device {
        id,
        name: name.trim().to_string(),
        ip: ip.trim().to_string(),
        port,
        kind: kind.to_string(),
        group: group.trim().to_string(),
        status: "ok".to_string(),
        has_auth: true,
    })
}

/// 删除设备（连同凭证），不存在则报错
pub fn delete_device_by_id(conn: &Connection, device_id: &str) -> Result<(), String> {
    conn.execute("DELETE FROM credentials WHERE device_id = ?1", [device_id])
        .map_err(|e| e.to_string())?;
    let affected = conn
        .execute("DELETE FROM devices WHERE id = ?1", [device_id])
        .map_err(|e| e.to_string())?;
    if affected == 0 {
        return Err("设备不存在".to_string());
    }
    Ok(())
}

// ===== Tauri 命令 =====

/// 查询资产设备列表
#[tauri::command]
pub fn device_list(db: State<'_, Db>) -> Result<Vec<Device>, String> {
    let conn = db.0.lock().unwrap();
    list_devices(&conn)
}

/// 新增设备（含账号密码），成功后返回新设备
#[tauri::command]
pub fn device_add(db: State<'_, Db>, device: NewDevice) -> Result<Device, String> {
    let conn = db.0.lock().unwrap();
    create_device(
        &conn,
        &device.name,
        &device.ip,
        device.port,
        &device.username,
        &device.password,
        &device.kind,
        &device.group,
    )
}

/// 编辑设备载荷（密码留空表示保持原密码）
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceUpdate {
    pub id: String,
    pub name: String,
    pub ip: String,
    pub port: u16,
    pub username: String,
    pub password: Option<String>,
    pub kind: String,
    pub group: String,
}

/// 编辑设备（名称/IP/端口/类型/分组/凭证），成功后返回更新后的设备
#[tauri::command]
pub fn device_update(db: State<'_, Db>, device: DeviceUpdate) -> Result<Device, String> {
    if device.name.trim().is_empty() || device.ip.trim().is_empty() {
        return Err("名称与 IP 不能为空".to_string());
    }
    if device.kind != "switch" && device.kind != "server" {
        return Err("设备类型不合法".to_string());
    }

    let conn = db.0.lock().unwrap();

    // 同名冲突检查（排除自身）
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM devices WHERE name = ?1 AND id != ?2",
            params![device.name.trim(), device.id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if exists > 0 {
        return Err(format!("同名设备「{}」已存在", device.name.trim()));
    }

    let affected = conn
        .execute(
            "UPDATE devices SET name = ?1, ip = ?2, port = ?3, kind = ?4, grp = ?5 WHERE id = ?6",
            params![
                device.name.trim(),
                device.ip.trim(),
                device.port,
                device.kind,
                device.group.trim(),
                device.id
            ],
        )
        .map_err(|e| e.to_string())?;
    if affected == 0 {
        return Err("设备不存在".to_string());
    }

    match device.password.as_deref() {
        // 密码有输入：更新用户名和密码
        Some(p) if !p.is_empty() => {
            conn.execute(
                "INSERT INTO credentials (device_id, username, password) VALUES (?1, ?2, ?3) \
                 ON CONFLICT(device_id) DO UPDATE SET username = excluded.username, password = excluded.password",
                params![device.id, device.username, p],
            )
            .map_err(|e| e.to_string())?;
        }
        // 密码留空：仅更新用户名
        _ => {
            conn.execute(
                "UPDATE credentials SET username = ?2 WHERE device_id = ?1",
                params![device.id, device.username],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    Ok(Device {
        id: device.id,
        name: device.name.trim().to_string(),
        ip: device.ip.trim().to_string(),
        port: device.port,
        kind: device.kind,
        group: device.group.trim().to_string(),
        status: "ok".to_string(),
        has_auth: true,
    })
}

/// 查询设备凭证的用户名（编辑对话框回显用，不返回密码）
#[tauri::command]
pub fn credential_username(db: State<'_, Db>, device_id: String) -> Result<String, String> {
    let conn = db.0.lock().unwrap();
    conn.query_row(
        "SELECT username FROM credentials WHERE device_id = ?1",
        [&device_id],
        |r| r.get(0),
    )
    .map_err(|_| "该设备未配置登录凭证".to_string())
}

/// 删除设备（连同其登录凭证）
#[tauri::command]
pub fn device_delete(db: State<'_, Db>, device_id: String) -> Result<(), String> {
    let conn = db.0.lock().unwrap();
    delete_device_by_id(&conn, &device_id)
}

/// 分组重命名（同步更新该分组下所有设备）
#[tauri::command]
pub fn group_rename(db: State<'_, Db>, old: String, new_name: String) -> Result<(), String> {
    if new_name.trim().is_empty() {
        return Err("分组名称不能为空".to_string());
    }
    let conn = db.0.lock().unwrap();
    conn.execute(
        "UPDATE devices SET grp = ?2 WHERE grp = ?1",
        params![old, new_name.trim()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

/// 删除分组（该分组下设备移入「未分组」）
#[tauri::command]
pub fn group_delete(db: State<'_, Db>, name: String) -> Result<(), String> {
    let conn = db.0.lock().unwrap();
    conn.execute("UPDATE devices SET grp = '未分组' WHERE grp = ?1", [name])
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// 查询设备的连接凭证（供 SSH 模块使用）
pub fn device_credentials(
    conn: &Connection,
    device_id: &str,
) -> Result<(String, u16, String, String), String> {
    conn.query_row(
        "SELECT d.ip, d.port, c.username, c.password \
         FROM devices d JOIN credentials c ON c.device_id = d.id WHERE d.id = ?1",
        [device_id],
        |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, u16>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
            ))
        },
    )
    .map_err(|_| "设备不存在或未配置登录凭证".to_string())
}

/// 读取设置项
#[tauri::command]
pub fn setting_get(db: State<'_, Db>, key: String) -> Result<Option<String>, String> {
    use rusqlite::OptionalExtension;
    let conn = db.0.lock().unwrap();
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        [key],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

/// 写入设置项（存在则更新）
#[tauri::command]
pub fn setting_set(db: State<'_, Db>, key: String, value: String) -> Result<(), String> {
    let conn = db.0.lock().unwrap();
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) \
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

// ===== 操作记录（哈希链审计，可导出 JSONL 交给 git 做版本管理） =====

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditRecord {
    pub id: String,
    pub ts: i64,
    pub device: String,
    pub kind: String,
    pub content: String,
    pub prev_hash: String,
    pub hash: String,
}

fn now_ts() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// 追加一条操作记录：`hash = sha256(prev_hash + 设备 + 类型 + 内容 + 时间)`，形成防篡改链。
/// 任何历史记录被改动，后续所有 hash 都会失配，可据此校验完整性。
pub fn append_audit(conn: &Connection, device: &str, kind: &str, content: &str) -> Result<(), String> {
    use sha2::{Digest, Sha256};

    let prev_hash: String = conn
        .query_row(
            "SELECT hash FROM audit_log ORDER BY rowid DESC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?
        .unwrap_or_default();

    let ts = now_ts();
    let id = uuid::Uuid::new_v4().to_string();

    let mut hasher = Sha256::new();
    hasher.update(prev_hash.as_bytes());
    hasher.update(device.as_bytes());
    hasher.update(kind.as_bytes());
    hasher.update(content.as_bytes());
    hasher.update(ts.to_string().as_bytes());
    let hash = format!("{:x}", hasher.finalize());

    conn.execute(
        "INSERT INTO audit_log (id, ts, device, kind, content, prev_hash, hash) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![id, ts, device, kind, content, prev_hash, hash],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

/// 最近的操作记录（倒序）
#[tauri::command]
pub fn audit_list(db: State<'_, Db>, limit: u32) -> Result<Vec<AuditRecord>, String> {
    let conn = db.0.lock().unwrap();
    let mut stmt = conn
        .prepare(
            "SELECT id, ts, device, kind, content, prev_hash, hash \
             FROM audit_log ORDER BY rowid DESC LIMIT ?1",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([limit], |r| {
            Ok(AuditRecord {
                id: r.get(0)?,
                ts: r.get(1)?,
                device: r.get(2)?,
                kind: r.get(3)?,
                content: r.get(4)?,
                prev_hash: r.get(5)?,
                hash: r.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

/// 导出全部记录为 JSONL（每行一条，含前后哈希），可直接放进 git 仓库逐行 diff
#[tauri::command]
pub fn audit_export(db: State<'_, Db>) -> Result<String, String> {
    let conn = db.0.lock().unwrap();
    let mut stmt = conn
        .prepare(
            "SELECT id, ts, device, kind, content, prev_hash, hash \
             FROM audit_log ORDER BY rowid ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "ts": r.get::<_, i64>(1)?,
                "device": r.get::<_, String>(2)?,
                "kind": r.get::<_, String>(3)?,
                "content": r.get::<_, String>(4)?,
                "prevHash": r.get::<_, String>(5)?,
                "hash": r.get::<_, String>(6)?,
            }))
        })
        .map_err(|e| e.to_string())?;

    let mut out = String::new();
    for row in rows {
        let v = row.map_err(|e| e.to_string())?;
        out.push_str(&v.to_string());
        out.push('\n');
    }
    Ok(out)
}
