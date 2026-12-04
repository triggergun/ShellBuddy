use thiserror::Error;

/// 统一错误类型
#[derive(Debug, Error)]
pub enum AppError {
    #[error("IO 错误：{0}")]
    Io(#[from] std::io::Error),

    #[error("数据库错误：{0}")]
    Db(#[from] rusqlite::Error),

    #[error("{0}")]
    Custom(String),
}

// 使错误可跨 Tauri IPC 边界序列化为字符串
impl serde::Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
