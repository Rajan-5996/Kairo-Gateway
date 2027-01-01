//! Dashboard figures, counted from the request entries in kairo-log.json.

use std::{
    collections::{HashMap, HashSet},
    sync::Arc,
};

use chrono::{DateTime, Local};
use tauri::Manager;
use serde::Serialize;
use serde_json::Value;
use tauri::State;

use crate::{gateway, logger, vault::Vault};

const RECENT: usize = 5;

#[derive(Serialize)]
pub struct Request {
    id: String,
    time: String,
    client: String,
    method: String,
    endpoint: String,
    /// Empty for requests that use no model.
    model: String,
    status: u64,
    ms: u64,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    running: bool,
    total: u64,
    successful: u64,
    failed: u64,
    clients: usize,
    clients_today: usize,
    /// Hourly [successful, failed] for the last 24 hours, oldest first.
    activity: Vec<[u64; 2]>,
    recent: Vec<Request>,
    /// When each API key was last used.
    last_used: HashMap<String, String>,
}

#[tauri::command]
pub fn gateway_stats(store: State<Arc<Vault>>, key_id: Option<String>, limit: Option<usize>) -> Result<Stats, String> {
    let limit = limit.unwrap_or(RECENT);
    let names: HashMap<String, String> =
        store.read()?.kairo_api_keys.into_iter().map(|k| (k.id, k.name)).collect();
    let entries = logger::entries();
    let text = |entry: &Value, field: &str| entry[field].as_str().unwrap_or_default().to_string();
    let methods: HashMap<String, String> = entries
        .iter()
        .filter(|e| e["event"] == "request_received")
        .map(|e| (text(e, "requestId"), text(e, "method")))
        .collect();

    // Any event of a request may name the model; older logs have it only on chat and completion events.
    let models: HashMap<String, String> = entries
        .iter()
        .filter(|e| e["model"].is_string())
        .map(|e| (text(e, "requestId"), text(e, "model")))
        .collect();

    let now = Local::now();
    let mut stats = Stats { running: gateway::is_running(), activity: vec![[0; 2]; 24], ..Stats::default() };
    let mut clients = HashSet::new();
    let mut today = HashSet::new();

    // Newest first.
    for entry in entries.iter().rev().filter(|e| e["event"] == "response_sent") {
        let Ok(time) = DateTime::parse_from_rfc3339(&text(entry, "time")) else {
            continue;
        };
        let time = time.with_timezone(&Local);
        let age = now - time;
        if age.num_days() >= 30 {
            continue;
        }
        let format = if time.date_naive() == now.date_naive() { "%H:%M:%S" } else { "%d %b %H:%M" };
        let shown = time.format(format).to_string();
        let used_by = entry["keyId"].as_str();
        if let Some(id) = used_by {
            stats.last_used.entry(id.to_string()).or_insert_with(|| shown.clone());
        }
        if key_id.as_deref().is_some_and(|wanted| used_by != Some(wanted)) {
            continue;
        }
        let status = entry["status"].as_u64().unwrap_or_default();
        let failed = status >= 400;
        stats.total += 1;
        if failed {
            stats.failed += 1;
        } else {
            stats.successful += 1;
        }
        let hours = age.num_hours().max(0) as usize;
        if hours < 24 {
            stats.activity[23 - hours][usize::from(failed)] += 1;
        }
        let key_id = entry["keyId"].as_str();
        if let Some(id) = key_id {
            clients.insert(id);
            if time.date_naive() == now.date_naive() {
                today.insert(id);
            }
        }
        if stats.recent.len() < limit {
            let id = text(entry, "requestId");
            stats.recent.push(Request {
                method: methods.get(&id).cloned().unwrap_or_default(),
                time: shown,
                client: key_id.and_then(|k| names.get(k).cloned()).unwrap_or_else(|| "Unknown key".into()),
                endpoint: text(entry, "path"),
                model: models.get(&id).cloned().unwrap_or_default(),
                status,
                ms: entry["ms"].as_u64().unwrap_or_default(),
                id,
            });
        }
    }
    stats.clients = clients.len();
    stats.clients_today = today.len();
    Ok(stats)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    running: bool,
    address: &'static str,
    version: String,
    started: String,
    max_request_mb: usize,
    data_file: String,
    log_file: String,
}

/// When the app was started.
pub struct Started(pub DateTime<Local>);

#[tauri::command]
pub fn gateway_info(app: tauri::AppHandle) -> Result<Info, String> {
    let folder = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(Info {
        running: gateway::is_running(),
        address: gateway::ADDR,
        version: app.package_info().version.to_string(),
        started: app.state::<Started>().0.format("%d %b %Y, %H:%M").to_string(),
        max_request_mb: gateway::MAX_BODY_MB,
        data_file: folder.join("kairo.json").display().to_string(),
        log_file: folder.join("kairo-log.json").display().to_string(),
    })
}
