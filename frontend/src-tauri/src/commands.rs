//! Tauri commands for frontend communication

use crate::secure_storage::{DeliveryCredentials, OfflineMutation, SecureStore, SessionTokens};
use crate::error::Result;
use crate::AppState;
use tauri::{AppHandle, Manager, Runtime, State};
use tracing::{error, info, warn};

/// Get a secure storage item
#[tauri::command]
pub async fn get_secure_item(
    app: AppHandle,
    key: String,
) -> Result<Option<String>> {
    let storage = SecureStore::new(&app).await?;
    storage.get_string(&key).await
}

/// Set a secure storage item
#[tauri::command]
pub async fn set_secure_item(
    app: AppHandle,
    key: String,
    value: String,
) -> Result<()> {
    let storage = SecureStore::new(&app).await?;
    storage.set_string(&key, &value).await
}

/// Delete a secure storage item
#[tauri::command]
pub async fn delete_secure_item(
    app: AppHandle,
    key: String,
) -> Result<bool> {
    let storage = SecureStore::new(&app).await?;
    storage.storage.delete(&key).await
}

/// Clear all secure storage
#[tauri::command]
pub async fn clear_secure_storage(
    app: AppHandle,
) -> Result<()> {
    let storage = SecureStore::new(&app).await?;
    storage.storage.clear().await
}

/// Get application information
#[tauri::command]
pub async fn get_app_info() -> Result<AppInfo> {
    Ok(AppInfo {
        name: env!("CARGO_PKG_NAME").to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        description: env!("CARGO_PKG_DESCRIPTION").to_string(),
    })
}

#[derive(serde::Serialize)]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub description: String,
}

/// Check for updates
#[tauri::command]
pub async fn check_updates(
    app: AppHandle,
) -> Result<Option<UpdateInfo>> {
    let updater = app.updater();
    match updater.check().await {
        Ok(update) => {
            if update.is_update_available() {
                Ok(Some(UpdateInfo {
                    version: update.version(),
                    date: update.date().to_string(),
                    body: update.body().to_string(),
                }))
            } else {
                Ok(None)
            }
        }
        Err(e) => {
            warn!("Update check failed: {}", e);
            Err(crate::error::Error::Updater(e.to_string()))
        }
    }
}

#[derive(serde::Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub date: String,
    pub body: String,
}

/// Install update
#[tauri::command]
pub async fn install_update(
    app: AppHandle,
) -> Result<()> {
    let updater = app.updater();
    match updater.check().await {
        Ok(update) => {
            if update.is_update_available() {
                info!("Downloading and installing update...");
                update.download_and_install(|chunk_length, content_length| {
                    // Progress callback
                    let progress = (chunk_length as f64 / content_length.unwrap_or(1) as f64) * 100.0;
                    let _ = app.emit_all("update-progress", progress);
                }).await
                .map_err(|e| crate::error::Error::Updater(e.to_string()))?;
                info!("Update installed successfully");
                Ok(())
            } else {
                Err(crate::error::Error::Updater("No update available".into()))
            }
        }
        Err(e) => Err(crate::error::Error::Updater(e.to_string())),
    }
}

/// Show system notification
#[tauri::command]
pub async fn show_notification(
    app: AppHandle,
    title: String,
    body: String,
) -> Result<()> {
    use tauri_plugin_notification::NotificationExt;

    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| crate::error::Error::Tauri(e.to_string()))?;

    Ok(())
}

/// Open external URL in default browser
#[tauri::command]
pub async fn open_external_url(
    app: AppHandle,
    url: String,
) -> Result<()> {
    use tauri_plugin_opener::OpenerExt;

    app.opener()
        .open_url(&url, None::<&str>)
        .map_err(|e| crate::error::Error::Tauri(e.to_string()))?;

    Ok(())
}

/// Set session tokens for a tenant
#[tauri::command]
pub async fn set_session_tokens(
    app: AppHandle,
    tenant_id: String,
    access_token: String,
    refresh_token: Option<String>,
    expires_at: i64,
) -> Result<()> {
    let storage = SecureStore::new(&app).await?;
    let tokens = SessionTokens {
        access_token,
        refresh_token,
        expires_at,
        tenant_id: tenant_id.clone(),
    };
    storage.set_session(&tenant_id, tokens).await
}

/// Get session tokens for a tenant
#[tauri::command]
pub async fn get_session_tokens(
    app: AppHandle,
    tenant_id: String,
) -> Result<Option<SessionTokens>> {
    let storage = SecureStore::new(&app).await?;
    storage.get_session(&tenant_id).await
}

/// Set delivery platform credentials
#[tauri::command]
pub async fn set_delivery_credentials(
    app: AppHandle,
    tenant_id: String,
    platform: String,
    client_id: String,
    client_secret_encrypted: String,
    merchant_id: String,
    access_token: Option<String>,
    refresh_token: Option<String>,
    expires_at: Option<i64>,
) -> Result<()> {
    let storage = SecureStore::new(&app).await?;
    let credentials = DeliveryCredentials {
        client_id,
        client_secret_encrypted,
        merchant_id,
        access_token,
        refresh_token,
        expires_at,
    };
    storage.set_delivery_credentials(&tenant_id, &platform, credentials).await
}

/// Get delivery platform credentials
#[tauri::command]
pub async fn get_delivery_credentials(
    app: AppHandle,
    tenant_id: String,
    platform: String,
) -> Result<Option<DeliveryCredentials>> {
    let storage = SecureStore::new(&app).await?;
    storage.get_delivery_credentials(&tenant_id, &platform).await
}

/// Set PIN hash for tenant
#[tauri::command]
pub async fn set_pin_hash(
    app: AppHandle,
    tenant_id: String,
    pin_hash: String,
) -> Result<()> {
    let storage = SecureStore::new(&app).await?;
    storage.set_pin(&tenant_id, &pin_hash).await
}

/// Get PIN hash for tenant
#[tauri::command]
pub async fn get_pin_hash(
    app: AppHandle,
    tenant_id: String,
) -> Result<Option<String>> {
    let storage = SecureStore::new(&app).await?;
    storage.get_pin(&tenant_id).await
}

/// Queue offline mutation
#[tauri::command]
pub async fn queue_offline_mutation(
    app: AppHandle,
    mutation: OfflineMutation,
) -> Result<()> {
    let storage = SecureStore::new(&app).await?;
    storage.queue_mutation(mutation).await
}

/// Get pending offline mutations
#[tauri::command]
pub async fn get_pending_mutations(
    app: AppHandle,
    tenant_id: String,
) -> Result<Vec<OfflineMutation>> {
    let storage = SecureStore::new(&app).await?;
    storage.get_pending_mutations(&tenant_id).await
}

/// Remove processed offline mutations
#[tauri::command]
pub async fn remove_offline_mutations(
    app: AppHandle,
    tenant_id: String,
    ids: Vec<String>,
) -> Result<()> {
    let storage = SecureStore::new(&app).await?;
    storage.remove_mutations(&tenant_id, &ids).await
}

/// Increment mutation retry count
#[tauri::command]
pub async fn increment_mutation_retry(
    app: AppHandle,
    tenant_id: String,
    mutation_id: String,
) -> Result<()> {
    let storage = SecureStore::new(&app).await?;
    storage.increment_retry(&tenant_id, &mutation_id).await
}

/// Clear all tenant data (logout)
#[tauri::command]
pub async fn clear_tenant_data(
    app: AppHandle,
    tenant_id: String,
) -> Result<()> {
    let storage = SecureStore::new(&app).await?;
    storage.clear_tenant(&tenant_id).await
}