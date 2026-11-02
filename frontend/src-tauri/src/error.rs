//! Error types for AlEx Grid Tauri application

use thiserror::Error;

#[derive(Error, Debug)]
pub enum Error {
    #[error("Tauri error: {0}")]
    Tauri(String),

    #[error("Secure storage error: {0}")]
    SecureStorage(String),

    #[error("Encryption error: {0}")]
    Encryption(String),

    #[error("Serialization error: {0}")]
    Serialization(#[from] serde_json::Error),

    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Base64 decode error: {0}")]
    Base64(#[from] base64::DecodeError),

    #[error("Invalid key length: expected {expected}, got {actual}")]
    InvalidKeyLength { expected: usize, actual: usize },

    #[error("Item not found: {0}")]
    NotFound(String),

    #[error("Updater error: {0}")]
    Updater(String),
}

impl serde::Serialize for Error {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(self.to_string().as_str())
    }
}

pub type Result<T> = std::result::Result<T, Error>;