//! Keeps Kairo running in the system tray, so the gateway works without an open window.

use tauri::{
    App, AppHandle, Manager,
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_autostart::ManagerExt;

/// Passed by the sign-in entry, so that start opens no window.
pub const HIDDEN_ARG: &str = "--background";

pub fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

pub fn setup(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    // Start with Windows is switched on on the first run of an installed build, and turning it
    // off later sticks. While it is on, each run writes it again, so that it follows the app when
    // a reinstall moves it. Development builds are never registered.
    let marker = app.path().app_data_dir()?.join("autostart-set");
    if !cfg!(debug_assertions) && (!marker.exists() || app.autolaunch().is_enabled().unwrap_or(false)) {
        match app.autolaunch().enable() {
            Ok(()) => std::fs::write(&marker, "")?,
            Err(e) => eprintln!("autostart: {e}"),
        }
    }

    let enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let open = MenuItem::with_id(app, "open", "Open Kairo", true, None::<&str>)?;
    let startup = CheckMenuItem::with_id(app, "startup", "Start with Windows", !cfg!(debug_assertions), enabled, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Kairo", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &startup, &quit])?;

    let mut tray = TrayIconBuilder::new()
        .tooltip("Kairo")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "open" => show(app),
            "quit" => app.exit(0),
            "startup" => {
                let manager = app.autolaunch();
                let result = if manager.is_enabled().unwrap_or(false) { manager.disable() } else { manager.enable() };
                if let Err(e) = result {
                    eprintln!("autostart: {e}");
                }
                let _ = startup.set_checked(manager.is_enabled().unwrap_or(false));
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;

    if !std::env::args().any(|arg| arg == HIDDEN_ARG) {
        show(app.handle());
    }
    Ok(())
}
