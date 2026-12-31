//! Calls to Domo's AI services, using the selected developer token.

use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::Duration,
};

use reqwest::{Client, redirect::Policy};
use serde_json::{Value, json};

use crate::{connection, models, vault::Vault};

#[derive(Clone)]
pub struct DomoClient {
    store: Arc<Vault>,
    http: Client,
    /// Gemini wants these back with later requests, and the OpenAI shape has no field for them.
    signatures: Arc<Mutex<HashMap<String, Value>>>,
}

pub struct Reply {
    pub text: String,
    /// In the OpenAI `tool_calls` shape.
    pub tool_calls: Vec<Value>,
    pub finish_reason: &'static str,
    pub input_tokens: u64,
    pub output_tokens: u64,
}

impl DomoClient {
    pub const CHAT_MODEL: &str = "domo-chat-model";
    pub const EMBEDDING_MODEL: &str = "domo-embedding-model";

    pub fn new(store: Arc<Vault>) -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(180))
            .redirect(Policy::none())
            .build()
            .unwrap_or_default();
        Self { store, http, signatures: Arc::default() }
    }

    pub async fn embeddings(&self, model: &str, texts: &[String]) -> Result<Vec<Vec<f32>>, String> {
        let id = models::embedding_id(model).ok_or_else(|| format!("No Domo model ID for {model}"))?;
        let mut answer = self.post("/api/ai/v1/embedding/text", json!({ "model": id, "input": texts })).await?;
        let vectors: Vec<Vec<f32>> = serde_json::from_value(answer["embeddings"].take())
            .map_err(|_| "Domo sent no embeddings")?;
        if vectors.len() != texts.len() {
            return Err("Domo sent the wrong number of embeddings".into());
        }
        Ok(vectors)
    }

    /// Domo's details for its models, from the given service's model list.
    pub async fn model_list(&self, service: &str) -> Result<Vec<Value>, String> {
        let mut answer = self.send(&format!("/api/ai/v1/settings/services/{service}/models"), None).await?;
        match answer["domoProvidedServiceModels"].take() {
            Value::Array(entries) => Ok(entries.into_iter().map(|mut e| e["model"].take()).collect()),
            _ => Err("Domo sent no model list".into()),
        }
    }

    /// `messages`, `tools` and `tool_choice` are in the OpenAI shape that Continue.dev sends.
    pub async fn chat(
        &self,
        model: &str,
        messages: &[Value],
        tools: &[Value],
        tool_choice: Option<&Value>,
    ) -> Result<Reply, String> {
        let id = models::domo_id(model).ok_or_else(|| format!("No Domo model ID for {model}"))?;
        let signatures = self.signatures.lock().map(|s| s.clone()).unwrap_or_default();
        let (system, input) = convert(messages, &signatures);
        if input.is_empty() {
            return Err("There is nothing to send".into());
        }
        // Requests that involve tools, now or earlier in the conversation, use the tools endpoint.
        let used_tools = input.iter().any(|turn| {
            turn["content"].as_array().is_some_and(|parts| parts.iter().any(|p| p["type"] != "TEXT"))
        });
        let mut body = json!({ "model": id, "input": input });
        if !system.is_empty() {
            body["system"] = json!([{ "type": "TEXT", "text": system }]);
        }
        let choice = match tool_choice {
            Some(Value::String(c)) if c == "none" => None,
            Some(Value::String(c)) if c == "required" => Some(json!({ "type": "ANY" })),
            Some(c) if c["function"]["name"].is_string() => Some(json!({ "type": "TOOL", "name": c["function"]["name"] })),
            _ => Some(json!({ "type": "AUTO" })),
        };
        let offered = match choice {
            Some(choice) if !tools.is_empty() => {
                body["tools"] = tools.iter().map(|t| blueprint(&t["function"])).collect();
                body["toolChoice"] = choice;
                true
            }
            _ => false,
        };

        let endpoint = if offered || used_tools { "tools" } else { "chat" };
        let answer = self.post(&format!("/api/ai/v1/messages/{endpoint}"), body).await?;

        let mut text = String::new();
        let mut tool_calls = Vec::new();
        for part in answer["content"].as_array().into_iter().flatten() {
            match part["type"].as_str() {
                Some("TEXT") => text.push_str(part["text"].as_str().unwrap_or_default()),
                Some("TOOL_USE_REQUEST") => {
                    let call_id = part["toolCallId"].as_str().unwrap_or_default();
                    if let (false, Ok(mut saved)) = (part["thoughtSignature"].is_null(), self.signatures.lock()) {
                        saved.insert(call_id.to_string(), part["thoughtSignature"].clone());
                    }
                    tool_calls.push(json!({
                        "id": call_id,
                        "type": "function",
                        "function": { "name": part["name"], "arguments": part["toolInput"].to_string() },
                    }));
                }
                _ => {}
            }
        }
        if text.is_empty() && tool_calls.is_empty() {
            return Err("Domo sent an empty reply".into());
        }
        let finish_reason = match answer["stopReason"].as_str() {
            _ if !tool_calls.is_empty() => "tool_calls",
            Some("MAX_TOKENS") => "length",
            _ => "stop",
        };
        let usage = &answer["modelProviderUsage"];
        Ok(Reply {
            text,
            tool_calls,
            finish_reason,
            input_tokens: usage["inputTokens"].as_u64().unwrap_or_default(),
            output_tokens: usage["outputTokens"].as_u64().unwrap_or_default(),
        })
    }

    /// The code that belongs between `prefix` and `suffix`, for autocomplete.
    pub async fn complete(&self, model: &str, prefix: &str, suffix: &str, max_tokens: u64) -> Result<Reply, String> {
        let id = models::domo_id(model).ok_or_else(|| format!("No Domo model ID for {model}"))?;
        let system = "You are a code completion engine. Reply with only the text to insert at <CURSOR>. \
                      No explanation, no markdown fences, and do not repeat the code around the cursor. \
                      Keep it short: finish the current statement or block.";
        let body = json!({
            "model": id,
            "system": [{ "type": "TEXT", "text": system }],
            "input": [{ "role": "USER", "content": [{ "type": "TEXT", "text": format!("{prefix}<CURSOR>{suffix}") }] }],
            "maxTokens": max_tokens,
        });
        let answer = self.post("/api/ai/v1/messages/chat", body).await?;
        let text: String = answer["content"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|part| part["type"] == "TEXT")
            .filter_map(|part| part["text"].as_str())
            .collect();
        let usage = &answer["modelProviderUsage"];
        Ok(Reply {
            text: unfenced(&text).to_string(),
            tool_calls: Vec::new(),
            finish_reason: if answer["stopReason"] == "MAX_TOKENS" { "length" } else { "stop" },
            input_tokens: usage["inputTokens"].as_u64().unwrap_or_default(),
            output_tokens: usage["outputTokens"].as_u64().unwrap_or_default(),
        })
    }

    async fn post(&self, path: &str, body: Value) -> Result<Value, String> {
        self.send(path, Some(body)).await
    }

    /// A POST when there is a body, otherwise a GET.
    async fn send(&self, path: &str, body: Option<Value>) -> Result<Value, String> {
        let data = self.store.read()?;
        let token = data
            .domo_keys
            .iter()
            .find(|k| Some(&k.id) == data.selected_domo_key.as_ref())
            .map(|k| k.token.clone())
            .ok_or("Select a Domo key in Kairo first")?;
        let host = connection::host(&data.domo_instance)?;

        let url = format!("https://{host}{path}");
        let request = match body {
            Some(body) => self.http.post(url).header("Content-Type", "application/json").body(body.to_string()),
            None => self.http.get(url),
        };
        let response = request
            .header("X-DOMO-Developer-Token", token)
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|e| format!("Could not reach {host}: {e}"))?;
        let status = response.status();
        let text = response.text().await.map_err(|e| e.to_string())?;
        let answer: Value = serde_json::from_str(&text).unwrap_or_default();
        if !status.is_success() {
            let message: String = answer["message"].as_str().unwrap_or("no details").chars().take(300).collect();
            return Err(format!("Domo returned HTTP {status}: {message}"));
        }
        Ok(answer)
    }
}

/// The text of a message: either a plain string or a list of typed parts.
fn text_of(content: &Value) -> String {
    match content {
        Value::String(text) => text.clone(),
        Value::Array(parts) => parts.iter().filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    }
}

/// Removes a markdown code fence, if the model added one anyway.
fn unfenced(text: &str) -> &str {
    let Some(rest) = text.trim().strip_prefix("```") else {
        return text;
    };
    let code = rest.split_once('\n').map_or("", |(_language, code)| code);
    code.strip_suffix("```").unwrap_or(code).trim_end()
}

/// An OpenAI function definition in Domo's shape.
fn blueprint(function: &Value) -> Value {
    let mut parameters = function["parameters"].clone();
    if !parameters.is_object() {
        parameters = json!({});
    }
    parameters["type"] = json!("object");
    if !parameters["properties"].is_object() {
        parameters["properties"] = json!({});
    }
    describe(&mut parameters);
    json!({
        "name": function["name"],
        "description": function["description"].as_str().unwrap_or_default(),
        "parameters": parameters,
    })
}

/// Domo's schema asks for a description on every parameter, which OpenAI tools may leave out.
fn describe(schema: &mut Value) {
    if let Some(properties) = schema["properties"].as_object_mut() {
        for property in properties.values_mut().filter(|p| p.is_object()) {
            if property["description"].is_null() {
                property["description"] = json!("");
            }
            describe(property);
        }
    }
    if schema.get("items").is_some_and(Value::is_object) {
        let items = &mut schema["items"];
        if items["description"].is_null() {
            items["description"] = json!("");
        }
        describe(items);
    }
}

/// Splits OpenAI messages into Domo's system text and alternating USER / ASSISTANT turns.
fn convert(messages: &[Value], signatures: &HashMap<String, Value>) -> (String, Vec<Value>) {
    let mut system = Vec::new();
    let mut turns: Vec<(&str, Vec<Value>)> = Vec::new();
    for message in messages {
        let text = text_of(&message["content"]);
        let mut parts = Vec::new();
        let role = match message["role"].as_str() {
            Some("system" | "developer") => {
                system.push(text);
                continue;
            }
            Some("tool") => {
                parts.push(json!({
                    "type": "TOOL_USE_RESULT",
                    "toolCallId": message["tool_call_id"],
                    "content": [{ "type": "TEXT", "text": text }],
                }));
                "USER"
            }
            role => {
                if !text.is_empty() {
                    parts.push(json!({ "type": "TEXT", "text": text }));
                }
                if role == Some("assistant") { "ASSISTANT" } else { "USER" }
            }
        };
        for call in message["tool_calls"].as_array().into_iter().flatten() {
            let arguments = call["function"]["arguments"].as_str().unwrap_or_default();
            let mut part = json!({
                "type": "TOOL_USE_REQUEST",
                "toolCallId": call["id"],
                "name": call["function"]["name"],
                "toolInput": serde_json::from_str::<Value>(arguments).unwrap_or_else(|_| json!({})),
            });
            if let Some(signature) = call["id"].as_str().and_then(|id| signatures.get(id)) {
                part["thoughtSignature"] = signature.clone();
            }
            parts.push(part);
        }
        if parts.is_empty() {
            continue;
        }
        match turns.last_mut() {
            Some((last, joined)) if *last == role => joined.append(&mut parts),
            _ => turns.push((role, parts)),
        }
    }
    let input = turns.into_iter().map(|(role, content)| json!({ "role": role, "content": content })).collect();
    (system.join("\n\n"), input)
}
