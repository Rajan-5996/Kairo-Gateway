use std::{fs, io::ErrorKind, path::PathBuf, sync::Mutex};

use aes_gcm::{
    Aes256Gcm, Key, Nonce,
    aead::{Aead, AeadCore, KeyInit, OsRng},
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

const SERVICE: &str = "kairo-app";
const ACCOUNT: &str = "kairo-json-key";
const NONCE_LEN: usize = 12;

#[derive(Default, Serialize, Deserialize)]
pub struct Data {
    #[serde(rename = "domo-keys", default)]
    pub domo_keys: Vec<DomoKey>,
    #[serde(rename = "kairo-api-keys", default)]
    pub kairo_api_keys: Vec<KairoKey>,
    #[serde(rename = "selected-domo-key", default)]
    pub selected_domo_key: Option<String>,
    #[serde(rename = "domo-instance", default)]
    pub domo_instance: String,
    #[serde(rename = "domo-connection", default)]
    pub domo_connection: Option<Connection>,
    #[serde(rename = "selected-model", default)]
    pub selected_model: String,
    #[serde(rename = "selected-embedding-model", default)]
    pub selected_embedding_model: String,
    #[serde(rename = "auto-update", default)]
    pub auto_update: Option<bool>,
    /// Where the on-device model is kept. Empty means the default folder.
    #[serde(rename = "local-model-folder", default)]
    pub local_model_folder: String,
}

const DEFAULT_MODEL: &str = "DomoGPT - Large v2.2";

impl Data {
    /// On until the user turns it off.
    pub fn auto_update(&self) -> bool {
        self.auto_update.unwrap_or(true)
    }

    pub fn embedding_model(&self) -> &str {
        match self.selected_embedding_model.as_str() {
            "" => "Domo Embed - v2",
            model => model,
        }
    }

    pub fn model(&self) -> &str {
        match self.selected_model.as_str() {
            // Names that are no longer offered fall back to the default.
            "" | "DomoGPT Large" | "DomoGPT Medium" | "DomoGPT Small" => DEFAULT_MODEL,
            "DomoGPT - Medium v2.1" | "GPT-4o" | "GPT-4o mini" => DEFAULT_MODEL,
            model => model,
        }
    }
}

/// The result of the last connection test.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    pub key_id: String,
    pub instance: String,
    pub ok: bool,
    pub at: String,
}

#[derive(Serialize, Deserialize)]
pub struct DomoKey {
    pub id: String,
    pub name: String,
    pub token: String,
    pub model: String,
    pub description: String,
    pub environment: String,
    pub added: String,
    pub expires: String,
}

#[derive(Serialize, Deserialize)]
pub struct KairoKey {
    pub id: String,
    pub name: String,
    pub hash: String,
    pub last4: String,
    pub created: String,
    pub revoked: bool,
}

pub struct Vault {
    path: PathBuf,
    lock: Mutex<()>,
}

impl Vault {
    pub fn new(path: PathBuf) -> Self {
        Self { path, lock: Mutex::new(()) }
    }

    pub fn read(&self) -> Result<Data, String> {
        let _guard = self.lock.lock().map_err(|e| e.to_string())?;
        self.load()
    }

    pub fn update<T>(&self, change: impl FnOnce(&mut Data) -> T) -> Result<T, String> {
        let _guard = self.lock.lock().map_err(|e| e.to_string())?;
        let mut data = self.load()?;
        let result = change(&mut data);
        self.save(&data)?;
        Ok(result)
    }

    /// The id and name of the active API key matching this secret.
    pub fn find_key(&self, secret: &str) -> Option<(String, String)> {
        let hash = hash(secret);
        let data = self.read().ok()?;
        data.kairo_api_keys.into_iter().find(|k| !k.revoked && k.hash == hash).map(|k| (k.id, k.name))
    }

    fn load(&self) -> Result<Data, String> {
        let bytes = match fs::read(&self.path) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Data::default()),
            Err(e) => return Err(e.to_string()),
        };
        let (nonce, encrypted) = bytes.split_at_checked(NONCE_LEN).ok_or("kairo.json is damaged")?;
        let plain = cipher(false)?
            .decrypt(Nonce::from_slice(nonce), encrypted)
            .map_err(|_| "kairo.json could not be decrypted")?;
        serde_json::from_slice(&plain).map_err(|e| e.to_string())
    }

    fn save(&self, data: &Data) -> Result<(), String> {
        let plain = serde_json::to_vec(data).map_err(|e| e.to_string())?;
        let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
        let encrypted = cipher(!self.path.exists())?
            .encrypt(&nonce, plain.as_slice())
            .map_err(|_| "kairo.json could not be encrypted")?;

        if let Some(folder) = self.path.parent() {
            fs::create_dir_all(folder).map_err(|e| e.to_string())?;
        }
        let temp = self.path.with_extension("tmp");
        fs::write(&temp, [nonce.as_slice(), &encrypted].concat()).map_err(|e| e.to_string())?;
        fs::rename(&temp, &self.path).map_err(|e| e.to_string())
    }
}

fn cipher(may_create: bool) -> Result<Aes256Gcm, String> {
    let entry = keyring::Entry::new(SERVICE, ACCOUNT).map_err(|e| e.to_string())?;
    let secret = match entry.get_secret() {
        Ok(secret) => secret,
        Err(keyring::Error::NoEntry) if may_create => {
            let secret = Aes256Gcm::generate_key(OsRng).to_vec();
            entry.set_secret(&secret).map_err(|e| e.to_string())?;
            secret
        }
        Err(e) => return Err(e.to_string()),
    };
    if secret.len() != 32 {
        return Err("The stored encryption key has the wrong length".into());
    }
    Ok(Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(&secret)))
}

pub fn hash(secret: &str) -> String {
    hex(&Sha256::digest(secret.as_bytes()))
}

pub fn random_hex() -> String {
    hex(&Aes256Gcm::generate_key(OsRng))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
