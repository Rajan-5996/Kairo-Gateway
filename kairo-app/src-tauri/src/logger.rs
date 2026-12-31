use std::{
    fs,
    path::PathBuf,
    sync::{Mutex, OnceLock},
};

use serde_json::{Value, json};

/// The oldest entries are dropped beyond this, so the file cannot grow forever.
const MAX_ENTRIES: usize = 5000;

static FILE: OnceLock<Mutex<PathBuf>> = OnceLock::new();

pub fn init(path: PathBuf) {
    let _ = FILE.set(Mutex::new(path));
}

/// Adds one entry to the plain-text log. Never pass tokens, API keys or chat text here.
pub fn write(event: &str, details: Value) {
    let Some(Ok(path)) = FILE.get().map(|file| file.lock()) else {
        return;
    };
    let mut entries: Vec<Value> = match fs::read(&*path) {
        Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|_| {
            let _ = fs::rename(&*path, path.with_extension("bad.json"));
            Vec::new()
        }),
        Err(_) => Vec::new(),
    };

    let mut entry = json!({ "time": chrono::Local::now().to_rfc3339(), "event": event });
    if let (Some(entry), Value::Object(details)) = (entry.as_object_mut(), details) {
        entry.extend(details);
    }
    entries.push(entry);
    let extra = entries.len().saturating_sub(MAX_ENTRIES);
    entries.drain(..extra);

    let temp = path.with_extension("tmp-log");
    let saved = serde_json::to_vec_pretty(&entries)
        .map_err(std::io::Error::from)
        .and_then(|bytes| fs::write(&temp, bytes))
        .and_then(|_| fs::rename(&temp, &*path));
    if let Err(e) = saved {
        eprintln!("log: {e}");
    }
}

/// Everything currently in the log, oldest first.
pub fn entries() -> Vec<Value> {
    let Some(Ok(path)) = FILE.get().map(|file| file.lock()) else {
        return Vec::new();
    };
    fs::read(&*path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}
