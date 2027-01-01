mod background;
mod commands;
mod connection;
mod domo;
mod gateway;
mod local;
mod logger;
mod models;
mod stats;
mod updater;
mod vault;

use std::sync::Arc;

use tauri::Manager;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must be first: opening Kairo again only brings up the running one.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _folder| background::show(app)))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![background::HIDDEN_ARG]),
        ))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(local::Local::default())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let folder = app.path().app_data_dir()?;
            std::fs::create_dir_all(&folder)?;
            logger::init(folder.join("kairo-log.json"));
            logger::write("app_started", serde_json::json!({}));
            let path = folder.join("kairo.json");
            let store = Arc::new(vault::Vault::new(path));
            if let Err(e) = store.update(|_| ()) {
                eprintln!("vault: {e}");
            }
            app.manage(store.clone());
            app.manage(stats::Started(chrono::Local::now()));
            updater::watch(app.handle().clone(), store.clone());
            let models = local::default_folder(app.handle())?;
            tauri::async_runtime::spawn(gateway::serve(store, models));
            background::setup(app)?;
            Ok(())
        })
        // Closing the window hides it; "Quit Kairo" in the tray stops the app.
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            greet,
            commands::list_keys,
            commands::add_domo_key,
            commands::select_domo_key,
            commands::remove_domo_key,
            commands::create_kairo_key,
            commands::revoke_kairo_key,
            commands::selected_model,
            commands::select_model,
            commands::selected_embedding_model,
            commands::select_embedding_model,
            connection::test_domo_connection,
            stats::gateway_stats,
            stats::gateway_info,
            models::list_models,
            models::model_details,
            updater::update_settings,
            updater::set_auto_update,
            updater::check_for_update,
            updater::install_update,
            local::local_status,
            local::local_free_space,
            local::local_pick_folder,
            local::local_download,
            local::local_cancel,
            local::local_start,
            local::local_stop
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            // llama-server is a separate process and would outlive Kairo.
            if let tauri::RunEvent::Exit = event {
                app.state::<local::Local>().stop();
            }
        });
}
