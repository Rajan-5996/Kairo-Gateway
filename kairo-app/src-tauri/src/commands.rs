use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::State;

use serde_json::json;

use crate::logger;
use crate::vault::{self, Connection, DomoKey, KairoKey, Vault};

type Store<'a> = State<'a, Arc<Vault>>;

#[derive(Serialize)]
pub struct DomoKeyView {
    id: String,
    name: String,
    last4: String,
    model: String,
    description: String,
    environment: String,
    added: String,
    expires: String,
}

#[derive(Serialize)]
pub struct KairoKeyView {
    id: String,
    name: String,
    last4: String,
    created: String,
    revoked: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Keys {
    domo_keys: Vec<DomoKeyView>,
    kairo_api_keys: Vec<KairoKeyView>,
    selected_domo_key: Option<String>,
    domo_instance: String,
    domo_connection: Option<Connection>,
}

#[derive(Deserialize)]
pub struct NewDomoKey {
    name: String,
    token: String,
    #[serde(default)]
    model: String,
    description: String,
    environment: String,
    added: String,
    expires: String,
}

fn last4(secret: &str) -> String {
    let mut tail: Vec<char> = secret.chars().rev().take(4).collect();
    tail.reverse();
    tail.into_iter().collect()
}

#[tauri::command]
pub fn list_keys(store: Store) -> Result<Keys, String> {
    let data = store.read()?;
    Ok(Keys {
        domo_keys: data
            .domo_keys
            .into_iter()
            .map(|k| DomoKeyView {
                last4: last4(&k.token),
                id: k.id,
                name: k.name,
                model: k.model,
                description: k.description,
                environment: k.environment,
                added: k.added,
                expires: k.expires,
            })
            .collect(),
        kairo_api_keys: data
            .kairo_api_keys
            .into_iter()
            .map(|k| KairoKeyView { id: k.id, name: k.name, last4: k.last4, created: k.created, revoked: k.revoked })
            .collect(),
        selected_domo_key: data.selected_domo_key,
        domo_instance: data.domo_instance,
        domo_connection: data.domo_connection,
    })
}

#[tauri::command]
pub fn add_domo_key(store: Store, key: NewDomoKey) -> Result<String, String> {
    if key.name.trim().is_empty() || key.token.trim().is_empty() {
        return Err("Name and token are required".into());
    }
    let id = vault::random_hex();
    store.update(|data| {
        data.domo_keys.push(DomoKey {
            id: id.clone(),
            name: key.name,
            token: key.token,
            model: key.model,
            description: key.description,
            environment: key.environment,
            added: key.added,
            expires: key.expires,
        });
        data.selected_domo_key.get_or_insert_with(|| id.clone());
    })?;
    logger::write("domo_key_added", json!({ "domoKeyId": id }));
    Ok(id)
}

#[tauri::command]
pub fn select_domo_key(store: Store, id: Option<String>) -> Result<(), String> {
    logger::write("domo_key_selected", json!({ "domoKeyId": id }));
    store.update(|data| {
        if id.as_ref().is_some_and(|id| !data.domo_keys.iter().any(|k| &k.id == id)) {
            return Err("Unknown Domo key".into());
        }
        data.selected_domo_key = id;
        Ok(())
    })?
}

#[tauri::command]
pub fn remove_domo_key(store: Store, id: String) -> Result<(), String> {
    logger::write("domo_key_removed", json!({ "domoKeyId": id }));
    store.update(|data| {
        data.domo_keys.retain(|k| k.id != id);
        if data.selected_domo_key.as_deref() == Some(id.as_str()) {
            data.selected_domo_key = None;
        }
    })
}

#[tauri::command]
pub fn create_kairo_key(store: Store, name: String, created: String) -> Result<String, String> {
    let secret = format!("kairo_{}", vault::random_hex());
    store.update(|data| {
        data.kairo_api_keys.push(KairoKey {
            id: vault::random_hex(),
            name,
            hash: vault::hash(&secret),
            last4: last4(&secret),
            created,
            revoked: false,
        });
    })?;
    logger::write("api_key_created", json!({ "keyLast4": last4(&secret) }));
    Ok(secret)
}

#[tauri::command]
pub fn revoke_kairo_key(store: Store, id: String) -> Result<(), String> {
    logger::write("api_key_revoked", json!({ "keyId": id }));
    store.update(|data| {
        for key in data.kairo_api_keys.iter_mut().filter(|k| k.id == id) {
            key.revoked = true;
        }
    })
}

#[tauri::command]
pub fn selected_model(store: Store) -> Result<String, String> {
    Ok(store.read()?.model().to_string())
}

#[tauri::command]
pub fn select_model(store: Store, model: String) -> Result<(), String> {
    logger::write("model_selected", json!({ "model": model }));
    store.update(|data| data.selected_model = model)
}

#[tauri::command]
pub fn selected_embedding_model(store: Store) -> Result<String, String> {
    Ok(store.read()?.embedding_model().to_string())
}

#[tauri::command]
pub fn select_embedding_model(store: Store, model: String) -> Result<(), String> {
    logger::write("embedding_model_selected", json!({ "model": model }));
    store.update(|data| data.selected_embedding_model = model)
}
