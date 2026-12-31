use std::{sync::Arc, time::Duration};

use reqwest::{Client, StatusCode, redirect::Policy};
use tauri::State;

use crate::logger;
use crate::vault::{Connection, Vault};

/// Only a Domo host is accepted, so the token cannot be sent anywhere else.
pub fn host(instance: &str) -> Result<String, String> {
    let host = instance.trim().to_ascii_lowercase();
    let host = host.strip_prefix("https://").unwrap_or(&host).trim_end_matches('/');
    let valid = host.strip_suffix(".domo.com").is_some_and(|name| {
        !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    });
    if valid {
        Ok(host.to_string())
    } else {
        Err("Enter your Domo address, such as yourcompany.domo.com".into())
    }
}

#[tauri::command]
pub async fn test_domo_connection(store: State<'_, Arc<Vault>>, instance: String, at: String) -> Result<(), String> {
    let host = host(&instance)?;
    let selected = store.update(|data| {
        data.domo_instance = host.clone();
        data.selected_domo_key
            .as_ref()
            .and_then(|id| data.domo_keys.iter().find(|k| &k.id == id))
            .map(|k| (k.id.clone(), k.token.clone()))
    })?;
    let (key_id, token) = selected.ok_or("Select a Domo key first")?;

    logger::write("domo_test_started", serde_json::json!({ "host": host }));
    let result = request(&host, token).await;
    let ok = result.is_ok();
    logger::write("domo_test_finished", serde_json::json!({ "host": host, "ok": ok, "error": result.as_ref().err() }));
    store.update(|data| data.domo_connection = Some(Connection { key_id, instance: host, ok, at }))?;
    result
}

async fn request(host: &str, token: String) -> Result<(), String> {

    let client = Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(Policy::none())
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .get(format!("https://{host}/api/content/v2/users/me"))
        .header("X-DOMO-Developer-Token", token)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Could not reach {host}: {e}"))?;

    let status = response.status();
    println!("domo: connection test to {host} returned HTTP {status}");
    let is_json = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.contains("json"));
    match status {
        StatusCode::OK if is_json => Ok(()),
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => Err(format!("Domo rejected the token (HTTP {status})")),
        _ => Err(format!("Unexpected answer from Domo (HTTP {status}). Check the address.")),
    }
}
