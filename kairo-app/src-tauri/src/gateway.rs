use std::{
    convert::Infallible,
    path::PathBuf,
    sync::{
        Arc, OnceLock,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

use crate::{
    domo::DomoClient,
    local,
    logger,
    models,
    vault,
    vault::Vault,
};
use axum::{
    Json, Router,
    body::Body,
    extract::{DefaultBodyLimit, Extension, Request, State},
    http::{HeaderMap, StatusCode, header},
    middleware::{self, Next},
    response::{
        IntoResponse, Response,
        sse::{Event, Sse},
    },
    routing::{get, post},
};
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Clone)]
struct RequestId(String);

/// The model a request ended up using, filled in by its handler for the request log.
#[derive(Clone, Default)]
struct Used(Arc<OnceLock<String>>);

impl Used {
    fn set(&self, model: &str) {
        let _ = self.0.set(model.to_string());
    }
}

/// Continue.dev must send this header (requestOptions.headers in its config).
const CLIENT_HEADER: &str = "x-kairo-client";
const CLIENT_VALUE: &str = "continue";

/// A web page sends Origin, and a rebound domain sends another Host. Continue.dev does neither.
fn from_continue(headers: &HeaderMap) -> bool {
    let is = |name: &str, value: &str| headers.get(name).is_some_and(|v| v.as_bytes() == value.as_bytes());
    !headers.contains_key(header::ORIGIN)
        && (is("host", ADDR) || is("host", "localhost:8000"))
        && is(CLIENT_HEADER, CLIENT_VALUE)
}

static RUNNING: AtomicBool = AtomicBool::new(false);

pub fn is_running() -> bool {
    RUNNING.load(Ordering::Relaxed)
}

pub const ADDR: &str = "127.0.0.1:8000";
pub const MAX_BODY_MB: usize = 10;

/// Where the on-device model is kept unless the user chose another folder.
#[derive(Clone)]
struct ModelFolder(PathBuf);

pub async fn serve(store: Arc<Vault>, models: PathBuf) {
    let listener = match tokio::net::TcpListener::bind(ADDR).await {
        Ok(listener) => listener,
        Err(e) => {
            logger::write("gateway_failed", json!({ "address": ADDR, "error": e.to_string() }));
            return eprintln!("gateway: cannot listen on {ADDR}: {e}");
        }
    };
    RUNNING.store(true, Ordering::Relaxed);
    logger::write("gateway_listening", json!({ "address": ADDR }));
    if let Err(e) = axum::serve(listener, router(store, models)).await {
        eprintln!("gateway: server stopped: {e}");
        logger::write("gateway_stopped", json!({ "error": e.to_string() }));
    }
    RUNNING.store(false, Ordering::Relaxed);
}

fn router(store: Arc<Vault>, models: PathBuf) -> Router {
    Router::new()
        .route("/v1/models", get(list))
        .route("/v1/embeddings", post(embeddings))
        .route("/v1/chat/completions", post(chat_completions))
        .route("/v1/completions", post(completions))
        .with_state(DomoClient::new(store.clone()))
        .layer(Extension(store.clone()))
        .layer(Extension(ModelFolder(models)))
        .layer(DefaultBodyLimit::max(MAX_BODY_MB * 1024 * 1024))
        .layer(middleware::from_fn(move |mut req: Request, next: Next| {
            let store = store.clone();
            async move {
                let started = Instant::now();
                let id = vault::random_hex()[..12].to_string();
                let path = req.uri().path().to_string();
                logger::write("request_received", json!({ "requestId": id, "method": req.method().as_str(), "path": path }));

                let key = req
                    .headers()
                    .get(header::AUTHORIZATION)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|v| v.strip_prefix("Bearer "))
                    .and_then(|secret| store.find_key(secret));
                let (key_id, key_name) = key.clone().unzip();
                let used = Used::default();
                req.extensions_mut().insert(used.clone());
                let response = if !from_continue(req.headers()) {
                    logger::write("client_rejected", json!({ "requestId": id }));
                    error(StatusCode::FORBIDDEN, "client_not_allowed", "Only Continue.dev may use this gateway")
                } else if key.is_some() {
                    logger::write("auth_passed", json!({ "requestId": id, "keyId": key_id, "keyName": key_name }));
                    req.extensions_mut().insert(RequestId(id.clone()));
                    next.run(req).await
                } else {
                    logger::write("auth_failed", json!({ "requestId": id }));
                    error(StatusCode::UNAUTHORIZED, "invalid_api_key", "Invalid API key")
                };

                logger::write("response_sent", json!({
                    "requestId": id,
                    "keyId": key_id,
                    "path": path,
                    "status": response.status().as_u16(),
                    "model": used.0.get(),
                    "ms": started.elapsed().as_millis() as u64,
                }));
                response
            }
        }))
}

fn error(status: StatusCode, code: &str, message: &str) -> Response {
    let body = json!({ "error": { "message": message, "type": "invalid_request_error", "code": code } });
    (status, Json(body)).into_response()
}

fn domo_error(message: String) -> Response {
    error(StatusCode::BAD_GATEWAY, "domo_error", &message)
}

fn unknown_model() -> Response {
    error(StatusCode::NOT_FOUND, "model_not_found", "Unknown model")
}

/// The chat alias follows the Model Garden selection; the other names pick that model.
async fn list(
    Extension(store): Extension<Arc<Vault>>,
    Extension(ModelFolder(folder)): Extension<ModelFolder>,
) -> Response {
    // The alias also says which model it stands for right now.
    let selected = store.read().map(|data| data.model().to_string()).ok();
    let mut data: Vec<Value> = [DomoClient::CHAT_MODEL]
        .into_iter()
        .chain(models::names())
        .chain([DomoClient::EMBEDDING_MODEL])
        .chain(models::embedding_names())
        .map(|id| {
            let mut model = json!({ "id": id, "object": "model", "owned_by": "domo" });
            if id == DomoClient::CHAT_MODEL {
                model["selected"] = json!(selected);
            }
            model
        })
        .collect();
    if local::is_downloaded(&store, &folder) {
        data.push(json!({ "id": local::MODEL_ID, "object": "model", "owned_by": "kairo" }));
    }
    Json(json!({ "object": "list", "data": data })).into_response()
}

#[derive(Deserialize)]
struct EmbeddingRequest {
    model: String,
    input: Input,
    encoding_format: Option<String>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Input {
    One(String),
    Many(Vec<String>),
}

async fn embeddings(
    State(domo): State<DomoClient>,
    Extension(store): Extension<Arc<Vault>>,
    Extension(used): Extension<Used>,
    Json(req): Json<EmbeddingRequest>,
) -> Response {
    // The alias follows the Model Garden selection; a listed name picks that model.
    let model = if req.model == DomoClient::EMBEDDING_MODEL {
        match store.read() {
            Ok(data) => data.embedding_model().to_string(),
            Err(e) => return error(StatusCode::INTERNAL_SERVER_ERROR, "storage_error", &e),
        }
    } else if models::embedding_id(&req.model).is_some() {
        req.model.clone()
    } else {
        return unknown_model();
    };
    used.set(&model);
    if req.encoding_format.is_some_and(|f| f != "float") {
        return error(StatusCode::BAD_REQUEST, "unsupported_value", "Only encoding_format \"float\" is supported");
    }
    let texts = match req.input {
        Input::One(text) => vec![text],
        Input::Many(texts) => texts,
    };
    if texts.is_empty() {
        return error(StatusCode::BAD_REQUEST, "invalid_value", "input must not be empty");
    }
    let vectors = match domo.embeddings(&model, &texts).await {
        Ok(vectors) => vectors,
        Err(e) => return domo_error(e),
    };
    let data: Vec<Value> = vectors
        .into_iter()
        .enumerate()
        .map(|(index, embedding)| json!({ "object": "embedding", "index": index, "embedding": embedding }))
        .collect();
    Json(json!({
        "object": "list",
        "data": data,
        "model": model
    }))
    .into_response()
}

#[derive(Deserialize)]
struct CompletionRequest {
    model: String,
    prompt: String,
    #[serde(default)]
    suffix: Option<String>,
    #[serde(default)]
    max_tokens: Option<u64>,
    #[serde(default)]
    stop: Option<Value>,
    #[serde(default)]
    stream: Option<bool>,
}

/// Splits a fill-in-the-middle prompt, as set in Continue's autocomplete template.
fn split_prompt(prompt: &str, suffix: Option<String>) -> (String, String) {
    let body = prompt.strip_prefix("<|fim_prefix|>").unwrap_or(prompt);
    match body.split_once("<|fim_suffix|>") {
        Some((before, after)) => (before.into(), after.strip_suffix("<|fim_middle|>").unwrap_or(after).into()),
        None => (body.into(), suffix.unwrap_or_default()),
    }
}

/// The text up to the first stop sequence.
fn stopped<'a>(text: &'a str, stop: Option<&Value>) -> &'a str {
    let stops: Vec<&str> = match stop {
        Some(Value::String(one)) => vec![one],
        Some(Value::Array(many)) => many.iter().filter_map(Value::as_str).collect(),
        _ => Vec::new(),
    };
    let end = stops.iter().filter(|s| !s.is_empty()).filter_map(|s| text.find(*s)).min();
    &text[..end.unwrap_or(text.len())]
}

async fn completions(
    State(domo): State<DomoClient>,
    Extension(store): Extension<Arc<Vault>>,
    Extension(RequestId(request_id)): Extension<RequestId>,
    Extension(used): Extension<Used>,
    Json(req): Json<CompletionRequest>,
) -> Response {
    let model = if req.model == DomoClient::CHAT_MODEL {
        match store.read() {
            Ok(data) => data.model().to_string(),
            Err(e) => return error(StatusCode::INTERNAL_SERVER_ERROR, "storage_error", &e),
        }
    } else if models::names().any(|name| name == req.model) {
        req.model.clone()
    } else {
        return unknown_model();
    };
    used.set(&model);
    let (prefix, suffix) = split_prompt(&req.prompt, req.suffix);
    let reply = match domo.complete(&model, &prefix, &suffix, req.max_tokens.unwrap_or(256)).await {
        Ok(reply) => reply,
        Err(e) => {
            logger::write("completion_failed", json!({ "requestId": request_id, "model": model, "error": e }));
            return domo_error(e);
        }
    };
    logger::write("completion_replied", json!({
        "requestId": request_id,
        "model": model,
        "inputTokens": reply.input_tokens,
        "outputTokens": reply.output_tokens,
    }));

    let body = json!({
        "id": "cmpl-kairo",
        "object": "text_completion",
        "model": model,
        "choices": [{ "index": 0, "text": stopped(&reply.text, req.stop.as_ref()), "finish_reason": reply.finish_reason }],
    });
    if req.stream == Some(true) {
        let events = [body.to_string(), "[DONE]".into()];
        let stream = tokio_stream::iter(events.into_iter().map(|data| Ok::<_, Infallible>(Event::default().data(data))));
        return Sse::new(stream).into_response();
    }
    Json(body).into_response()
}

#[derive(Deserialize)]
struct ChatRequest {
    model: String,
    messages: Vec<Value>,
    #[serde(default)]
    stream: Option<bool>,
    #[serde(default)]
    tools: Option<Vec<Value>>,
    #[serde(default)]
    tool_choice: Option<Value>,
}

async fn chat_completions(
    State(domo): State<DomoClient>,
    Extension(store): Extension<Arc<Vault>>,
    Extension(RequestId(request_id)): Extension<RequestId>,
    Extension(used): Extension<Used>,
    Json(body): Json<Value>,
) -> Response {
    if body["model"] == local::MODEL_ID {
        used.set(local::MODEL_ID);
        return on_device(&request_id, &body).await;
    }
    let req = match ChatRequest::deserialize(&body) {
        Ok(req) => req,
        Err(e) => return error(StatusCode::UNPROCESSABLE_ENTITY, "invalid_value", &e.to_string()),
    };
    let follows_selection = req.model == DomoClient::CHAT_MODEL;
    if !follows_selection && !models::names().any(|name| name == req.model) {
        return unknown_model();
    }
    if req.messages.is_empty() {
        return error(StatusCode::BAD_REQUEST, "invalid_value", "messages must not be empty");
    }

    let model = if follows_selection {
        match store.read() {
            Ok(data) => data.model().to_string(),
            Err(e) => return error(StatusCode::INTERNAL_SERVER_ERROR, "storage_error", &e),
        }
    } else {
        req.model.clone()
    };

    used.set(&model);
    logger::write("chat_started", json!({
        "requestId": request_id,
        "model": model,
        "messages": req.messages.len(),
        "stream": req.stream == Some(true),
    }));
    let tools = req.tools.as_deref().unwrap_or_default();
    let reply = match domo.chat(&model, &req.messages, tools, req.tool_choice.as_ref()).await {
        Ok(reply) => reply,
        Err(e) => {
            logger::write("chat_failed", json!({ "requestId": request_id, "error": e }));
            return domo_error(e);
        }
    };
    logger::write("chat_replied", json!({
        "requestId": request_id,
        "model": model,
        "inputTokens": reply.input_tokens,
        "outputTokens": reply.output_tokens,
        "toolCalls": reply.tool_calls.len(),
    }));

    let content = if reply.text.is_empty() { Value::Null } else { json!(reply.text) };

    // Domo answers in one piece, so a streamed response carries the whole text at once.
    if req.stream == Some(true) {
        let events: Vec<String> = deltas(content, reply.tool_calls)
            .into_iter()
            .map(|delta| chunk(&model, delta, None))
            .chain([chunk(&model, json!({}), Some(reply.finish_reason)), "[DONE]".into()])
            .collect();
        let stream = tokio_stream::iter(events.into_iter().map(|data| Ok::<_, Infallible>(Event::default().data(data))));
        return Sse::new(stream).into_response();
    }

    Json(json!({
        "id": "chatcmpl-kairo",
        "object": "chat.completion",
        "model": model,
        "choices": [{ "index": 0, "message": message(content, reply.tool_calls), "finish_reason": reply.finish_reason }],
        "usage": {
            "prompt_tokens": reply.input_tokens,
            "completion_tokens": reply.output_tokens,
            "total_tokens": reply.input_tokens + reply.output_tokens
        }
    }))
    .into_response()
}

/// Passes the request to llama-server on this computer and streams its reply back unchanged.
async fn on_device(request_id: &str, body: &Value) -> Response {
    logger::write("chat_started", json!({ "requestId": request_id, "model": local::MODEL_ID }));
    let client = reqwest::Client::builder().no_proxy().connect_timeout(Duration::from_secs(5)).build();
    let sent = match client {
        Ok(client) => {
            client
                .post(local::chat_url())
                .header("content-type", "application/json")
                .body(body.to_string())
                .send()
                .await
        }
        Err(e) => Err(e),
    };
    let reply = match sent {
        Ok(reply) => reply,
        Err(e) => {
            logger::write("chat_failed", json!({ "requestId": request_id, "error": e.to_string() }));
            return error(
                StatusCode::SERVICE_UNAVAILABLE,
                "local_model_stopped",
                "Kairo Local is not running. Start it in the Kairo app under Model Garden.",
            );
        }
    };
    let status = StatusCode::from_u16(reply.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let kind = reply.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("application/json").to_string();
    (status, [(header::CONTENT_TYPE, kind)], Body::from_stream(reply.bytes_stream())).into_response()
}

fn message(content: Value, tool_calls: Vec<Value>) -> Value {
    let mut message = json!({ "role": "assistant", "content": content });
    if !tool_calls.is_empty() {
        message["tool_calls"] = Value::Array(tool_calls);
    }
    message
}

/// The text and each tool call go in separate chunks, as OpenAI streams them.
/// Continue.dev drops the tool calls of a chunk that also carries text.
fn deltas(content: Value, tool_calls: Vec<Value>) -> Vec<Value> {
    let mut deltas = vec![json!({ "role": "assistant", "content": content })];
    for (index, mut call) in tool_calls.into_iter().enumerate() {
        call["index"] = json!(index);
        deltas.push(json!({ "tool_calls": [call] }));
    }
    deltas
}

fn chunk(model: &str, delta: Value, finish_reason: Option<&str>) -> String {
    json!({
        "id": "chatcmpl-kairo",
        "object": "chat.completion.chunk",
        "model": model,
        "choices": [{ "index": 0, "delta": delta, "finish_reason": finish_reason }]
    })
    .to_string()
}
