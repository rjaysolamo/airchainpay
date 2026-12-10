//! Storage repository for data access
//!
//! This module handles secure storage operations.

use crate::infrastructure::platform::FileStorage;
use anyhow::Result;
use async_trait::async_trait;

/// Storage repository trait
#[async_trait]
pub trait StorageRepository {
    /// Store encrypted data
    async fn store(&self, key: &str, data: &[u8]) -> Result<()>;

    /// Retrieve encrypted data
    async fn retrieve(&self, key: &str) -> Result<Vec<u8>, WalletError>;

    /// Delete stored data
    async fn delete(&self, key: &str) -> Result<()>;

    /// Check if key exists
    async fn exists(&self, key: &str) -> Result<bool>;
}

#[async_trait]
impl StorageRepository for FileStorage {
    async fn store(&self, key: &str, data: &[u8]) -> Result<()> {
        FileStorage::store(self, key, data).await
    }
    async fn retrieve(&self, key: &str) -> Result<Vec<u8>, WalletError> {
        FileStorage::retrieve(self, key).await
    }
    async fn delete(&self, key: &str) -> Result<()> {
        FileStorage::delete(self, key).await
    }
    async fn exists(&self, key: &str) -> Result<bool> {
        FileStorage::exists(self, key).await
    }
}
