//! AlEx Grid - Enterprise Multi-tenant Delivery Platform
//! Tauri Desktop Application Entry Point

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;
use tauri::{AppHandle, Manager, Runtime, State};
use tauri_plugin_store::{StoreBuilder, StoreCollection};
use tracing::{error, info, warn};

mod secure_storage;
mod commands;
mod error;

use error::Result;

/// Application state for secure storage
struct AppState {
    store_collection: Mutex<StoreCollection<tauri::Wry>>,
}

/// Initialize the application
fn main() -> Result<()> {
    // Initialize tracing
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,tauri=warn".into()),
        )
        .init();

    info!("Starting AlEx Grid Desktop Application v{}", env!("CARGO_PKG_VERSION"));

    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_global_shortcut::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // Show and focus the main window when another instance is launched
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState {
            store_collection: Mutex::new(StoreCollection::new()),
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_secure_item,
            commands::set_secure_item,
            commands::delete_secure_item,
            commands::clear_secure_storage,
            commands::get_app_info,
            commands::check_updates,
            commands::install_update,
            commands::show_notification,
            commands::open_external_url,
        ])
        .setup(|app| {
            // Initialize secure storage
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = secure_storage::init(&handle).await {
                    error!("Failed to initialize secure storage: {}", e);
                }
            });

            // Set up auto-updater
            #[cfg(not(debug_assertions))]
            {
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    update_loop(handle).await;
                });
            }

            info!("AlEx Grid Desktop Application initialized successfully");
            Ok(())
        })
        .run(tauri::generate_context!())
        .map_err(|e| error::Error::Tauri(e.to_string()))?;

    Ok(())
}

/// Background update check loop
async fn update_loop<R: Runtime>(app: AppHandle<R>) {
    use std::time::Duration;
    use tokio::time::sleep;

    loop {
        sleep(Duration::from_secs(60 * 60 * 4)).await; // Check every 4 hours

        if let Err(e) = check_for_updates_internal(&app).await {
            warn!("Update check failed: {}", e);
        }
    }
}

async fn check_for_updates_internal<R: Runtime>(app: &AppHandle<R>) -> Result<()> {
    let updater = app.updater();
    match updater.check().await {
        Ok(update) => {
            if update.is_update_available() {
                info!("Update available: {}", update.version());
                // Notify frontend about available update
                let _ = app.emit_all("update-available", update.version());
            }
        }
        Err(e) => {
            warn!("Failed to check for updates: {}", e);
        }
    }
    Ok(())
}