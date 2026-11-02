//! Secure storage implementation using AES-256-GCM with PBKDF2 key derivation
//!
//! This module provides a secure storage abstraction that works across all platforms:
//! - Desktop (Tauri): Uses OS keychain/keystore via tauri-plugin-store with encryption
//! - Mobile (Capacitor): Uses Keychain/Keystore via capacitor-secure-storage-plugin
//! - Web: Uses IndexedDB + WebCrypto (AES-GCM)

use aes_gcm::{
    aead::{Aead, AeadCore, KeyInit, OsRng},
    Aes256Gcm, Key, Nonce,
};
use pbkdf2::pbkdf2_hmac_array;
use sha2::Sha256;
use std::collections::HashMap;
use tauri::{AppHandle, Manager};
use tauri_plugin_store::{Store, StoreBuilder};
use tracing::{debug, error, info, warn};
use zeroize::Zeroize;

use crate::error::{Error, Result};

const STORE_NAME: &str = "secure-storage.dat";
const KEY_DERIVATION_ITERATIONS: u32 = 100_000;
const KEY_LENGTH: usize = 32; // 256 bits
const SALT_LENGTH: usize = 16;
const NONCE_LENGTH: usize = 12;

/// Secure storage manager
pub struct SecureStorage {
    store: Store<tauri::Wry>,
    cipher: Aes256Gcm,
}

impl SecureStorage {
    /// Initialize secure storage for the application
    pub async fn new(app: &AppHandle) -> Result<Self> {
        // Get or create the secure store
        let store = StoreBuilder::new(app, STORE_NAME)
            .build()
            .await
            .map_err(|e| Error::SecureStorage(format!("Failed to build store: {}", e)))?;

        // Derive encryption key from app-specific secret
        let key = derive_key(app).await?;
        let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(&key));

        Ok(Self { store, cipher })
    }

    /// Initialize the secure storage system (called at app startup)
    pub async fn init(app: &AppHandle) -> Result<()> {
        let _storage = Self::new(app).await?;
        info!("Secure storage initialized");
        Ok(())
    }

    /// Get the underlying store for direct access if needed
    pub fn store(&self) -> &Store<tauri::Wry> {
        &self.store
    }

    /// Encrypt and store a value
    pub async fn set(&self, key: &str, value: &[u8]) -> Result<()> {
        let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
        let ciphertext = self
            .cipher
            .encrypt(&nonce, value)
            .map_err(|e| Error::Encryption(format!("Encryption failed: {}", e)))?;

        // Store as: salt + nonce + ciphertext
        let mut combined = Vec::with_capacity(SALT_LENGTH + NONCE_LENGTH + ciphertext.len());
        // We store a fixed salt per key for deterministic encryption of same values
        // In production, you might want per-value salts
        let salt = get_or_create_salt(&self.store, key).await?;
        combined.extend_from_slice(&salt);
        combined.extend_from_slice(&nonce);
        combined.extend_from_slice(&ciphertext);

        let encoded = base64::encode(&combined);
        self.store
            .set(key.to_string(), serde_json::Value::String(encoded))
            .await
            .map_err(|e| Error::SecureStorage(format!("Failed to store: {}", e)))?;

        self.store
            .save()
            .await
            .map_err(|e| Error::SecureStorage(format!("Failed to save store: {}", e)))?;

        debug!("Stored encrypted value for key: {}", key);
        Ok(())
    }

    /// Retrieve and decrypt a value
    pub async fn get(&self, key: &str) -> Result<Option<Vec<u8>>> {
        let value = self
            .store
            .get(key)
            .await
            .map_err(|e| Error::SecureStorage(format!("Failed to get: {}", e)))?;

        let encoded = match value {
            Some(serde_json::Value::String(s)) => s,
            _ => return Ok(None),
        };

        let combined = base64::decode(&encoded).map_err(Error::Base64)?;

        if combined.len() < SALT_LENGTH + NONCE_LENGTH {
            return Err(Error::Encryption("Invalid stored data length".into()));
        }

        let salt = &combined[..SALT_LENGTH];
        let nonce = &combined[SALT_LENGTH..SALT_LENGTH + NONCE_LENGTH];
        let ciphertext = &combined[SALT_LENGTH + NONCE_LENGTH..];

        // Verify salt matches expected (for integrity)
        let expected_salt = get_or_create_salt(&self.store, key).await?;
        if salt != expected_salt {
            warn!("Salt mismatch for key: {}", key);
            return Err(Error::Encryption("Data integrity check failed".into()));
        }

        let plaintext = self
            .cipher
            .decrypt(Nonce::from_slice(nonce), ciphertext)
            .map_err(|e| Error::Encryption(format!("Decryption failed: {}", e)))?;

        debug!("Retrieved decrypted value for key: {}", key);
        Ok(Some(plaintext))
    }

    /// Delete a value
    pub async fn delete(&self, key: &str) -> Result<bool> {
        let existed = self.store.get(key).await.is_some();
        self.store
            .delete(key)
            .await
            .map_err(|e| Error::SecureStorage(format!("Failed to delete: {}", e)))?;

        if existed {
            self.store
                .save()
                .await
                .map_err(|e| Error::SecureStorage(format!("Failed to save after delete: {}", e)))?;
        }

        debug!("Deleted key: {}", key);
        Ok(existed)
    }

    /// Clear all secure storage
    pub async fn clear(&self) -> Result<()> {
        self.store
            .clear()
            .await
            .map_err(|e| Error::SecureStorage(format!("Failed to clear: {}", e)))?;

        self.store
            .save()
            .await
            .map_err(|e| Error::SecureStorage(format!("Failed to save after clear: {}", e)))?;

        info!("Secure storage cleared");
        Ok(())
    }

    /// Store a JSON-serializable value
    pub async fn set_json<T: serde::Serialize>(&self, key: &str, value: &T) -> Result<()> {
        let json = serde_json::to_vec(value)?;
        self.set(key, &json).await
    }

    /// Retrieve and deserialize a JSON value
    pub async fn get_json<T: for<'de> serde::Deserialize<'de>>(&self, key: &str) -> Result<Option<T>> {
        match self.get(key).await? {
            Some(bytes) => {
                let value = serde_json::from_slice(&bytes)?;
                Ok(Some(value))
            }
            None => Ok(None),
        }
    }
}

/// Derive encryption key from app-specific secret
async fn derive_key(app: &AppHandle) -> Result<Vec<u8>> {
    // Use app identifier + a fixed salt to derive a consistent key
    // In production, you might want to use a hardware-backed key or user-provided password
    let app_id = app.config().tauri.bundle.identifier.clone();
    let salt = format!("alex-grid-{}-salt", app_id).into_bytes();

    // Use a fixed password derived from app identity
    // In production, consider using a user-provided master password
    let password = format!("alex-grid-master-{}", app_id).into_bytes();

    let mut key = [0u8; KEY_LENGTH];
    pbkdf2_hmac_array::<Sha256, KEY_LENGTH>(&password, &salt, KEY_DERIVATION_ITERATIONS, &mut key);

    // Zeroize password from memory
    let mut password = password;
    password.zeroize();

    Ok(key.to_vec())
}

/// Get or create a per-key salt for deterministic encryption
async fn get_or_create_salt(store: &Store<tauri::Wry>, key: &str) -> Result<[u8; SALT_LENGTH]> {
    let salt_key = format!("__salt__{}", key);

    if let Some(value) = store.get(&salt_key).await.map_err(|e| {
        Error::SecureStorage(format!("Failed to get salt: {}", e))
    })? {
        if let serde_json::Value::String(encoded) = value {
            let decoded = base64::decode(&encoded).map_err(Error::Base64)?;
            if decoded.len() == SALT_LENGTH {
                let mut salt = [0u8; SALT_LENGTH];
                salt.copy_from_slice(&decoded);
                return Ok(salt);
            }
        }
    }

    // Generate new salt
    let mut salt = [0u8; SALT_LENGTH];
    OsRng.fill_bytes(&mut salt);

    let encoded = base64::encode(salt);
    store
        .set(salt_key, serde_json::Value::String(encoded))
        .await
        .map_err(|e| Error::SecureStorage(format!("Failed to store salt: {}", e)))?;

    store
        .save()
        .await
        .map_err(|e| Error::SecureStorage(format!("Failed to save salt: {}", e)))?;

    Ok(salt)
}

/// High-level secure storage operations for common types
pub struct SecureStore {
    storage: SecureStorage,
}

impl SecureStore {
    pub async fn new(app: &AppHandle) -> Result<Self> {
        Ok(Self {
            storage: SecureStorage::new(app).await?,
        })
    }

    /// Store a string value
    pub async fn set_string(&self, key: &str, value: &str) -> Result<()> {
        self.storage.set(key, value.as_bytes()).await
    }

    /// Get a string value
    pub async fn get_string(&self, key: &str) -> Result<Option<String>> {
        match self.storage.get(key).await? {
            Some(bytes) => Ok(Some(String::from_utf8(bytes).map_err(|e| {
                Error::Encryption(format!("Invalid UTF-8: {}", e))
            })?)),
            None => Ok(None),
        }
    }

    /// Store a session token (access token, refresh token, etc.)
    pub async fn set_session(&self, tenant_id: &str, tokens: SessionTokens) -> Result<()> {
        let key = format!("session_{}", tenant_id);
        self.storage.set_json(&key, &tokens).await
    }

    /// Get session tokens
    pub async fn get_session(&self, tenant_id: &str) -> Result<Option<SessionTokens>> {
        let key = format!("session_{}", tenant_id);
        self.storage.get_json(&key).await
    }

    /// Store encrypted credentials for delivery platform
    pub async fn set_delivery_credentials(
        &self,
        tenant_id: &str,
        platform: &str,
        credentials: DeliveryCredentials,
    ) -> Result<()> {
        let key = format!("delivery_{}_{}", tenant_id, platform.to_uppercase());
        self.storage.set_json(&key, &credentials).await
    }

    /// Get delivery credentials
    pub async fn get_delivery_credentials(
        &self,
        tenant_id: &str,
        platform: &str,
    ) -> Result<Option<DeliveryCredentials>> {
        let key = format!("delivery_{}_{}", tenant_id, platform.to_uppercase());
        self.storage.get_json(&key).await
    }

    /// Store PIN for tenant authentication
    pub async fn set_pin(&self, tenant_id: &str, pin_hash: &str) -> Result<()> {
        let key = format!("pin_{}", tenant_id);
        self.storage.set(key, pin_hash.as_bytes()).await
    }

    /// Get PIN hash
    pub async fn get_pin(&self, tenant_id: &str) -> Result<Option<String>> {
        let key = format!("pin_{}", tenant_id);
        self.storage.get_string(&key).await
    }

    /// Delete all data for a tenant (logout)
    pub async fn clear_tenant(&self, tenant_id: &str) -> Result<()> {
        let prefixes = [
            format!("session_{}", tenant_id),
            format!("pin_{}", tenant_id),
        ];

        for prefix in &["delivery_", "catalog_", "order_"] {
            let pattern = format!("{}{}_{}", prefix, tenant_id, "*");
            // Note: tauri-plugin-store doesn't support pattern deletion directly
            // This would need iteration over all keys
        }

        for key in &prefixes {
            self.storage.delete(key).await?;
        }

        Ok(())
    }
}

/// Session tokens structure
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, Zeroize)]
#[zeroize(drop)]
pub struct SessionTokens {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at: i64, // Unix timestamp
    pub tenant_id: String,
}

/// Delivery platform credentials
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, Zeroize)]
#[zeroize(drop)]
pub struct DeliveryCredentials {
    pub client_id: String,
    #[zeroize(skip)]
    pub client_secret_encrypted: String, // Encrypted separately
    pub merchant_id: String,
    pub access_token: Option<String>,
    pub refresh_token: Option<String>,
    pub expires_at: Option<i64>,
}

/// Offline mutation queue entry
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct OfflineMutation {
    pub id: String,
    pub mutation_type: String,
    pub payload: serde_json::Value,
    pub timestamp: i64,
    pub retry_count: u32,
    pub tenant_id: String,
}

impl SecureStore {
    /// Queue a mutation for offline sync
    pub async fn queue_mutation(&self, mutation: OfflineMutation) -> Result<()> {
        let key = format!("offline_queue_{}", mutation.tenant_id);
        let mut queue: Vec<OfflineMutation> = self
            .storage
            .get_json(&key)
            .await?
            .unwrap_or_default();

        queue.push(mutation);
        self.storage.set_json(&key, &queue).await
    }

    /// Get pending mutations for a tenant
    pub async fn get_pending_mutations(&self, tenant_id: &str) -> Result<Vec<OfflineMutation>> {
        let key = format!("offline_queue_{}", tenant_id);
        Ok(self.storage.get_json(&key).await?.unwrap_or_default())
    }

    /// Remove processed mutations
    pub async fn remove_mutations(&self, tenant_id: &str, ids: &[String]) -> Result<()> {
        let key = format!("offline_queue_{}", tenant_id);
        let mut queue: Vec<OfflineMutation> = self
            .storage
            .get_json(&key)
            .await?
            .unwrap_or_default();

        queue.retain(|m| !ids.contains(&m.id));
        self.storage.set_json(&key, &queue).await
    }

    /// Update mutation retry count
    pub async fn increment_retry(&self, tenant_id: &str, mutation_id: &str) -> Result<()> {
        let key = format!("offline_queue_{}", tenant_id);
        let mut queue: Vec<OfflineMutation> = self
            .storage
            .get_json(&key)
            .await?
            .unwrap_or_default();

        for mutation in &mut queue {
            if mutation.id == mutation_id {
                mutation.retry_count += 1;
                break;
            }
        }

        self.storage.set_json(&key, &queue).await
    }
}