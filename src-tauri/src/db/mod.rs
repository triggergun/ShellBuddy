//! 本地存储：SQLite（rusqlite，bundled 编译）。
//! 存储：资产设备库、会话历史、AI 对话记录。数据库文件位于应用数据目录。

use crate::error::AppResult;
use rusqlite::Connection;
use serde::Serialize;
use std::path::Path;
use std::sync::Mutex;
use tauri::State;

pub struct Db(pub Mutex<Connection>);

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS devices (
  id     TEXT PRIMARY KEY,
  name   TEXT NOT NULL,
  ip     TEXT NOT NULL,
  kind   TEXT NOT NULL CHECK (kind IN ('switch','server')),
  grp    TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok'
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
"#;

/// 初始化数据库并写入种子设备数据
pub fn init(dir: &Path) -> AppResult<Db> {
    std::fs::create_dir_all(dir)?;
    let conn = Connection::open(dir.join("shellbuddy.db"))?;
    conn.execute_batch(SCHEMA)?;
    seed(&conn)?;
    Ok(Db(Mutex::new(conn)))
}

fn seed(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        r#"
INSERT OR IGNORE INTO devices (id, name, ip, kind, grp, status) VALUES
  ('core-sw-01',   'core-sw-01',    '10.0.1.1',   'switch', '数据中心 · 核心', 'ok'),
  ('core-sw-02',   'core-sw-02',    '10.0.1.2',   'switch', '数据中心 · 核心', 'ok'),
  ('border-fw-01', 'border-fw-01',  '10.0.1.254', 'switch', '数据中心 · 核心', 'warn'),
  ('prod-app-01',  'prod-app-01',   '10.0.20.11', 'server', '生产 · 服务器',   'ok'),
  ('prod-db-01',   'prod-db-01',    '10.0.20.21', 'server', '生产 · 服务器',   'warn'),
  ('prod-cache-01','prod-cache-01', '10.0.20.31', 'server', '生产 · 服务器',   'ok');
"#,
    )?;
    Ok(())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    pub ip: String,
    pub kind: String,
    pub group: String,
    pub status: String,
}

/// 查询资产设备列表
#[tauri::command]
pub fn device_list(db: State<'_, Db>) -> Result<Vec<Device>, String> {
    let conn = db.0.lock().unwrap();
    let mut stmt = conn
        .prepare("SELECT id, name, ip, kind, grp, status FROM devices ORDER BY id")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(Device {
                id: r.get(0)?,
                name: r.get(1)?,
                ip: r.get(2)?,
                kind: r.get(3)?,
                group: r.get(4)?,
                status: r.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}
