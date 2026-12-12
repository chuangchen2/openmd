pub mod assets;
pub mod emoji;
pub mod encoding;
pub mod export;
pub mod markdown;
pub mod settings;
pub mod stats;
pub mod themes;
pub mod workspace;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum OpenMdError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Serialization error: {0}")]
    Serde(#[from] serde_json::Error),
    #[error("Regex error: {0}")]
    Regex(#[from] regex::Error),
    #[error("Zip archive error: {0}")]
    Zip(#[from] zip::result::ZipError),
    #[error("Invalid path or argument: {0}")]
    InvalidInput(String),
    #[error("Export error: {0}")]
    Export(String),
}

pub type Result<T> = std::result::Result<T, OpenMdError>;
