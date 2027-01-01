//! In-app updates, read from the latest.json that the release workflow uploads.

use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::{local::Local, logger, vault::Vault};

const CHECK_EVERY: Duration = Duration::from_secs(6 * 60 * 60);

static INSTALLING: AtomicBool = AtomicBool::new(false);

async fn find(app: &AppHandle) -> Result<Option<Update>, String> {
    let handle = app.clone();
    let updater = app
        .updater_builder()
        // The installer ends Kairo at once, so the model server is stopped here.
        .on_before_exit(move || {
            handle.state::<Local>().stop();
            handle.cleanup_before_exit();
        })
        .build()
        .map_err(|e| e.to_string())?;
    updater.check().await.map_err(|e| e.to_string())
}

/// Downloads, verifies and runs the installer. On Windows this closes Kairo, which then restarts.
async fn install(update: Update) -> Result<(), String> {
    if INSTALLING.swap(true, Ordering::SeqCst) {
        return Err("An update is already being installed".into());
    }
    logger::write("update_installing", json!({ "version": update.version }));
    let result = update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string());
    INSTALLING.store(false, Ordering::SeqCst);
    result
}

/// Looks at startup and then every few hours, while auto update is on. Also runs with no window open.
pub fn watch(app: AppHandle, store: Arc<Vault>) {
    if cfg!(debug_assertions) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        loop {
            if store.read().is_ok_and(|data| data.auto_update()) {
                let result = match find(&app).await {
                    Ok(Some(update)) => install(update).await,
                    Ok(None) => Ok(()),
                    Err(e) => Err(e),
                };
                if let Err(e) = result {
                    logger::write("update_failed", json!({ "error": e }));
                }
            }
            tokio::time::sleep(CHECK_EVERY).await;
        }
    });
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSettings {
    auto_update: bool,
    version: String,
}

#[tauri::command]
pub fn update_settings(app: AppHandle, store: State<'_, Arc<Vault>>) -> Result<UpdateSettings, String> {
    Ok(UpdateSettings { auto_update: store.read()?.auto_update(), version: app.package_info().version.to_string() })
}

#[tauri::command]
pub fn set_auto_update(store: State<'_, Arc<Vault>>, enabled: bool) -> Result<(), String> {
    store.update(|data| data.auto_update = Some(enabled))
}

/// The newer version, if there is one.
#[tauri::command]
pub async fn check_for_update(app: AppHandle) -> Result<Option<String>, String> {
    Ok(find(&app).await?.map(|update| update.version))
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    match find(&app).await? {
        Some(update) => install(update).await,
        None => Err("Kairo is already up to date".into()),
    }
}
