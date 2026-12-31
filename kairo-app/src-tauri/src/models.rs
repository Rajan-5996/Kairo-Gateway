//! The one model list, used by both /v1/models and Model Garden.
//! Typed in from this team's Domo AI Playground (Text Generation), without deprecated models.

use std::{collections::HashMap, sync::Arc};

use serde::Serialize;
use serde_json::Value;
use tauri::State;

use crate::{domo::DomoClient, vault::Vault};

/// Name, and whether it is one of our picks for coding.
const MODELS: [(&str, bool); 16] = [
    ("DomoGPT - Large v2.2", true),
    ("DomoGPT - Large v3", true),
    ("DomoGPT - Medium v2.2", false),
    ("DomoGPT - Medium v3", false),
    ("DomoGPT - Small v2.1", false),
    ("Gemini 3.1 Flash-Lite", false),
    ("Gemini 3.5 Flash", true),
    ("Gemini 3.7 Flash", true),
    ("GPT-5 mini", false),
    ("GPT-5.4", true),
    ("GPT-5.4 mini", false),
    ("GPT-5.4 nano", false),
    ("GPT-5.5", true),
    ("GPT-5.6 Luna", true),
    ("GPT-5.6 Sol", true),
    ("GPT-5.6 Terra", true),
];

/// Embedding models and their IDs, as returned by this team's Domo instance.
const EMBEDDING_MODELS: [(&str, &str, u32); 6] = [
    ("Domo Embed - Text v1", "domo.domo_ai.domo-embed-text-multilingual-v1:cohere", 1024),
    ("Domo Embed - v2", "domo.domo_ai.domo-embed-v2:cohere", 1536),
    ("Gemini Embedding 2", "domo.google.gemini-embedding-2", 3072),
    ("Text Embedding 3 Large", "domo.openai.text-embedding-3-large", 3072),
    ("Text Embedding 3 Small", "domo.openai.text-embedding-3-small", 1536),
    ("Text Embedding ADA 002", "domo.openai.text-embedding-ada-002", 1536),
];

pub fn embedding_names() -> impl Iterator<Item = &'static str> {
    EMBEDDING_MODELS.iter().map(|(name, ..)| *name)
}

pub fn embedding_id(name: &str) -> Option<&'static str> {
    EMBEDDING_MODELS.iter().find(|(known, ..)| *known == name).map(|&(_, id, _)| id)
}

#[derive(Serialize)]
pub struct Model {
    /// Passed a tool round trip through Kairo. None for embedding models.
    works: Option<bool>,
    name: &'static str,
    summary: &'static str,
    categories: Vec<&'static str>,
    id: String,
    /// Embedding models only; measured by calling each one.
    #[serde(rename = "vectorSize")]
    vector_size: Option<u32>,
}

pub fn domo_id(name: &str) -> Option<String> {
    let id = name.to_ascii_lowercase();
    if !names().any(|known| known == name) {
        None
    } else if let Some(tier) = id.strip_prefix("domogpt - ") {
        Some(format!("domo.domo_ai.domogpt-{}:anthropic", tier.replace(' ', "-")))
    } else {
        let provider = if id.starts_with("gemini") { "google" } else { "openai" };
        Some(format!("domo.{provider}.{}", id.replace(' ', "-")))
    }
}

pub fn names() -> impl Iterator<Item = &'static str> {
    MODELS.iter().map(|(name, _)| *name)
}

#[tauri::command]
pub fn list_models() -> Vec<Model> {
    MODELS
        .iter()
        .map(|&(name, coding)| Model {
            name,
            summary: match name.split([' ', '-']).next() {
                Some("DomoGPT") => "Domo's own DomoGPT model.",
                Some("Gemini") => "Google Gemini model offered through Domo.",
                _ => "OpenAI GPT model offered through Domo.",
            },
            categories: if coding { vec!["coding", "text"] } else { vec!["text"] },
            id: domo_id(name).unwrap_or_default(),
            vector_size: None,
            // Domo answered HTTP 500 to every GPT-5 mini request when tested.
            works: Some(name != "GPT-5 mini"),
        })
        .chain(EMBEDDING_MODELS.iter().map(|&(name, id, size)| Model {
            name,
            summary: "Turns text into vectors, for search.",
            categories: vec!["embedding"],
            id: id.to_string(),
            vector_size: Some(size),
            works: None,
        }))
        .collect()
}

/// Live details from Domo, keyed by model ID.
#[tauri::command]
pub async fn model_details(store: State<'_, Arc<Vault>>) -> Result<HashMap<String, Value>, String> {
    let domo = DomoClient::new(store.inner().clone());
    let mut details = HashMap::new();
    for service in ["sql", "text_embedding"] {
        for model in domo.model_list(service).await? {
            if let Some(id) = model["id"].as_str() {
                details.insert(id.to_string(), model.clone());
            }
        }
    }
    Ok(details)
}
