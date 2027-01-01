//! Kairo's on-device model: downloads llama.cpp and the model, then runs llama-server.

use std::{
    fs::{self, File},
    io::{Read, Write},
    net::TcpListener,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        Arc, Mutex, MutexGuard,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

use serde::Serialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::{logger, vault::Vault};

/// A download pinned to one exact file, so every user gets the same bytes.
struct Remote {
    url: &'static str,
    size: u64,
    sha256: &'static str,
}

const MODEL_FILE: &str = "Qwen3.5-4B-Q4_K_M.gguf";
const MODEL: Remote = Remote {
    url: "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf",
    size: 2_740_937_888,
    sha256: "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4",
};

macro_rules! llama {
    ($file:literal) => {
        concat!("https://github.com/ggml-org/llama.cpp/releases/download/b13865/", $file)
    };
}

const CPU: &[Remote] = &[Remote {
    url: llama!("llama-b13865-bin-win-cpu-x64.zip"),
    size: 27_842_406,
    sha256: "0cb0d604dac80efab250e732999db5bae76eb84c82a18565495156c93eb76949",
}];
const VULKAN: &[Remote] = &[Remote {
    url: llama!("llama-b13865-bin-win-vulkan-x64.zip"),
    size: 31_264_196,
    sha256: "de6308c8e95f087e4cd9189b1e26eb731738677f6e312f9fbd008eed10121305",
}];
const CUDA: &[Remote] = &[
    Remote {
        url: llama!("llama-b13865-bin-win-cuda-12.4-x64.zip"),
        size: 393_864_472,
        sha256: "3aafce6a54b226d1d18394cd64364290f9bfc57cc403dfb3ba39723dd3e45630",
    },
    Remote {
        url: llama!("cudart-llama-bin-win-cuda-12.4-x64.zip"),
        size: 391_443_627,
        sha256: "8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6",
    },
];

const SERVER: &str = "llama-server.exe";
const PORT: u16 = 8178;
/// The name the gateway and the extension use for this model.
pub const MODEL_ID: &str = "kairo-local";

pub fn chat_url() -> String {
    format!("http://127.0.0.1:{PORT}/v1/chat/completions")
}

/// True once the download is complete, whether or not the model is running.
pub fn is_downloaded(store: &Vault, default_folder: &Path) -> bool {
    store.read().is_ok_and(|data| match data.local_model_folder.as_str() {
        "" => installed(default_folder),
        folder => installed(Path::new(folder)),
    })
}
const SPARE_BYTES: u64 = 300 * 1024 * 1024;

#[derive(Default)]
pub struct Local {
    job: Mutex<Job>,
    cancel: AtomicBool,
    starting: AtomicBool,
    server: Mutex<Option<Server>>,
}

#[derive(Default)]
struct Job {
    downloading: bool,
    stage: &'static str,
    done: u64,
    total: u64,
    error: String,
}

struct Server {
    child: Child,
    build: &'static str,
    ready: bool,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl Local {
    /// Ends llama-server, if it runs. Called when Kairo quits.
    pub fn stop(&self) {
        if let Some(mut server) = lock(&self.server).take() {
            let _ = server.child.kill();
            let _ = server.child.wait();
        }
    }
}

/// Which llama.cpp builds to try, best first, from the graphics cards' PCI IDs.
/// CUDA only runs on NVIDIA; Vulkan covers AMD and Intel, integrated or dedicated.
fn builds_for(device_ids: &str) -> Vec<&'static str> {
    let ids = device_ids.to_ascii_uppercase();
    let mut builds = Vec::new();
    if ids.contains("VEN_10DE") {
        builds.push("cuda");
    }
    if ["VEN_10DE", "VEN_1002", "VEN_8086"].iter().any(|vendor| ids.contains(vendor)) {
        builds.push("vulkan");
    }
    builds.push("cpu");
    builds
}

fn files(build: &str) -> &'static [Remote] {
    match build {
        "cuda" => CUDA,
        "vulkan" => VULKAN,
        _ => CPU,
    }
}

/// A command that opens no console window.
fn quiet(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut command = Command::new(program);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000); // CREATE_NO_WINDOW
    command
}

fn detect_builds() -> Vec<&'static str> {
    let ids = quiet("powershell")
        .args(["-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).PNPDeviceID"])
        .output()
        .map(|out| String::from_utf8_lossy(&out.stdout).into_owned())
        .unwrap_or_default();
    builds_for(&ids)
}

fn engine_dir(folder: &Path, build: &str) -> PathBuf {
    folder.join("engine").join(format!("b13865-{build}"))
}

fn has_engine(folder: &Path, build: &str) -> bool {
    engine_dir(folder, build).join(SERVER).is_file()
}

/// The CPU engine is fetched after any GPU one and the model last, so these two mean all is there.
fn installed(folder: &Path) -> bool {
    has_engine(folder, "cpu") && fs::metadata(folder.join(MODEL_FILE)).is_ok_and(|m| m.len() == MODEL.size)
}

pub fn default_folder(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("models"))
}

fn chosen_folder(app: &AppHandle, store: &Vault) -> Result<PathBuf, String> {
    match store.read()?.local_model_folder {
        folder if folder.is_empty() => default_folder(app),
        folder => Ok(folder.into()),
    }
}

/// Free bytes on the drive of the folder, which need not exist yet.
fn free_space(folder: &Path) -> Result<u64, String> {
    let existing = folder.ancestors().find(|path| path.exists()).ok_or("That drive does not exist")?;
    fs4::available_space(existing).map_err(|e| e.to_string())
}

fn sha256_of(path: &Path) -> std::io::Result<Sha256> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; 1 << 20];
    loop {
        match file.read(&mut buffer)? {
            0 => return Ok(hasher),
            read => hasher.update(&buffer[..read]),
        }
    }
}

fn matches(hasher: Sha256, expected: &str) -> bool {
    hasher.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>() == expected
}

async fn hash_file(path: PathBuf) -> Result<Sha256, String> {
    tauri::async_runtime::spawn_blocking(move || sha256_of(&path))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

/// Downloads one file, continuing a partial one, and keeps it only if the checksum is right.
async fn fetch(local: &Local, client: &reqwest::Client, remote: &Remote, target: &Path) -> Result<(), String> {
    let io = |e: std::io::Error| e.to_string();
    if fs::metadata(target).is_ok_and(|m| m.len() == remote.size) && matches(hash_file(target.into()).await?, remote.sha256) {
        lock(&local.job).done += remote.size;
        return Ok(());
    }

    let mut part = target.as_os_str().to_owned();
    part.push(".part");
    let part = PathBuf::from(part);
    let mut have = fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    if have > remote.size {
        have = 0;
    }
    let mut hasher = if have > 0 { hash_file(part.clone()).await? } else { Sha256::new() };

    if have < remote.size {
        let mut request = client.get(remote.url);
        if have > 0 {
            request = request.header("Range", format!("bytes={have}-"));
        }
        let mut response = request
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(|e| format!("Download failed: {e}"))?;
        // A server that ignores the range sends the whole file again.
        if have > 0 && response.status().as_u16() != 206 {
            have = 0;
            hasher = Sha256::new();
        }
        let mut file = fs::OpenOptions::new()
            .create(true)
            .write(true)
            .append(have > 0)
            .truncate(have == 0)
            .open(&part)
            .map_err(io)?;
        lock(&local.job).done += have;
        while let Some(chunk) = response.chunk().await.map_err(|e| format!("Download interrupted: {e}"))? {
            if local.cancel.load(Ordering::SeqCst) {
                return Err("Download paused".into());
            }
            file.write_all(&chunk).map_err(io)?;
            hasher.update(&chunk);
            lock(&local.job).done += chunk.len() as u64;
        }
    } else {
        lock(&local.job).done += have;
    }

    if !matches(hasher, remote.sha256) {
        // A short file can be continued later; a full-length wrong one cannot.
        if fs::metadata(&part).is_ok_and(|m| m.len() >= remote.size) {
            let _ = fs::remove_file(&part);
        }
        return Err("The downloaded file did not pass its check. Try again.".into());
    }
    fs::rename(&part, target).map_err(io)
}

fn unzip(zip: &Path, into: &Path) -> Result<(), String> {
    let mut archive = zip::ZipArchive::new(File::open(zip).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(|e| e.to_string())?;
        // Only the file name is used, so nothing can be written outside the folder.
        let Some(name) = entry.enclosed_name().and_then(|p| p.file_name().map(|n| n.to_owned())) else {
            continue;
        };
        if entry.is_file() {
            let mut out = File::create(into.join(name)).map_err(|e| e.to_string())?;
            std::io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

async fn install_engine(local: &Local, client: &reqwest::Client, folder: &Path, build: &str) -> Result<(), String> {
    let ready = engine_dir(folder, build);
    let staging = ready.with_extension("tmp");
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).map_err(|e| e.to_string())?;

    let mut zips = Vec::new();
    for remote in files(build) {
        let zip = folder.join("engine").join(remote.url.rsplit('/').next().unwrap_or("engine.zip"));
        fetch(local, client, remote, &zip).await?;
        let (from, into) = (zip.clone(), staging.clone());
        tauri::async_runtime::spawn_blocking(move || unzip(&from, &into)).await.map_err(|e| e.to_string())??;
        zips.push(zip);
    }

    let _ = fs::remove_dir_all(&ready);
    fs::rename(&staging, &ready).map_err(|e| e.to_string())?;
    for zip in zips {
        let _ = fs::remove_file(zip);
    }
    Ok(())
}

async fn download_all(local: &Local, folder: &Path, builds: Vec<&'static str>) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(30))
        .read_timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;
    for build in builds {
        if !has_engine(folder, build) {
            lock(&local.job).stage = "Downloading the engine";
            install_engine(local, &client, folder, build).await?;
        }
    }
    lock(&local.job).stage = "Downloading the model";
    fetch(local, &client, &MODEL, &folder.join(MODEL_FILE)).await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    folder: String,
    installed: bool,
    downloading: bool,
    stage: &'static str,
    done: u64,
    total: u64,
    error: String,
    model_size: u64,
    starting: bool,
    /// The llama.cpp build serving the model: "cuda", "vulkan" or "cpu".
    running: Option<&'static str>,
    url: String,
}

#[tauri::command]
pub fn local_status(app: AppHandle, store: State<'_, Arc<Vault>>, local: State<'_, Local>) -> Result<Status, String> {
    let folder = chosen_folder(&app, &store)?;
    let running = {
        let mut server = lock(&local.server);
        if server.as_mut().is_some_and(|s| !matches!(s.child.try_wait(), Ok(None))) {
            *server = None;
        }
        server.as_ref().filter(|s| s.ready).map(|s| s.build)
    };
    let job = lock(&local.job);
    Ok(Status {
        installed: installed(&folder),
        folder: folder.to_string_lossy().into_owned(),
        downloading: job.downloading,
        stage: job.stage,
        done: job.done,
        total: job.total,
        error: job.error.clone(),
        model_size: MODEL.size,
        starting: local.starting.load(Ordering::SeqCst),
        running,
        url: format!("http://127.0.0.1:{PORT}"),
    })
}

#[tauri::command]
pub fn local_free_space(folder: String) -> Result<u64, String> {
    free_space(Path::new(&folder))
}

#[tauri::command]
pub async fn local_pick_folder(app: AppHandle, current: String) -> Option<String> {
    let mut dialog = app.dialog().file().set_title("Choose where to keep the model");
    if let Some(start) = Path::new(&current).ancestors().find(|path| path.is_dir()) {
        dialog = dialog.set_directory(start);
    }
    dialog.blocking_pick_folder().and_then(|path| path.into_path().ok()).map(|path| path.to_string_lossy().into_owned())
}

/// Remembers the folder, then downloads in the background. Progress is read with local_status.
#[tauri::command]
pub async fn local_download(app: AppHandle, store: State<'_, Arc<Vault>>, folder: String) -> Result<(), String> {
    if !cfg!(all(windows, target_arch = "x86_64")) {
        return Err("The on-device model is only available on 64-bit Windows for now".into());
    }
    let path = PathBuf::from(folder.trim());
    if !path.is_absolute() {
        return Err("Choose a full folder path".into());
    }
    let builds = tauri::async_runtime::spawn_blocking(detect_builds).await.map_err(|e| e.to_string())?;

    let missing: u64 = builds.iter().filter(|b| !has_engine(&path, b)).flat_map(|b| files(b)).map(|f| f.size).sum();
    let total = missing + MODEL.size;
    let have = if path.join(MODEL_FILE).is_file() {
        MODEL.size
    } else {
        fs::metadata(path.join(format!("{MODEL_FILE}.part"))).map(|m| m.len()).unwrap_or(0)
    };
    // Engines take about twice their size while being unpacked.
    let needed = (total + missing).saturating_sub(have) + SPARE_BYTES;
    if free_space(&path)? < needed {
        return Err(format!("Not enough space there. About {:.1} GB is needed.", needed as f64 / 1e9));
    }

    fs::create_dir_all(path.join("engine")).map_err(|e| format!("Cannot use that folder: {e}"))?;
    let saved = path.to_string_lossy().into_owned();
    store.update(|data| data.local_model_folder = saved)?;

    let local = app.state::<Local>();
    {
        let mut job = lock(&local.job);
        if job.downloading {
            return Err("A download is already running".into());
        }
        *job = Job { downloading: true, stage: "Preparing", done: 0, total, error: String::new() };
        local.cancel.store(false, Ordering::SeqCst);
    }
    logger::write("local_model_download_started", json!({ "builds": builds }));

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let local = app.state::<Local>();
        let result = download_all(&local, &path, builds).await;
        let error = result.err().unwrap_or_default();
        logger::write("local_model_download_ended", json!({ "error": error }));
        let mut job = lock(&local.job);
        job.downloading = false;
        job.error = error;
    });
    Ok(())
}

#[tauri::command]
pub fn local_cancel(local: State<'_, Local>) {
    local.cancel.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub async fn local_start(app: AppHandle, store: State<'_, Arc<Vault>>) -> Result<(), String> {
    let folder = chosen_folder(&app, &store)?;
    if !installed(&folder) {
        return Err("Download the model first".into());
    }
    let local = app.state::<Local>();
    if local.starting.swap(true, Ordering::SeqCst) {
        return Err("The model is already starting".into());
    }
    let result = serve(&local, &folder).await;
    local.starting.store(false, Ordering::SeqCst);
    result
}

/// Tries each build in turn until one answers.
async fn serve(local: &Local, folder: &Path) -> Result<(), String> {
    local.stop();
    TcpListener::bind(("127.0.0.1", PORT)).map_err(|_| format!("Port {PORT} is already in use"))?;
    let client = reqwest::Client::builder().no_proxy().timeout(Duration::from_secs(2)).build().map_err(|e| e.to_string())?;
    let builds = tauri::async_runtime::spawn_blocking(detect_builds).await.map_err(|e| e.to_string())?;

    for build in builds {
        if !has_engine(folder, build) {
            continue;
        }
        let exe = engine_dir(folder, build).join(SERVER);
        // A GPU build is only used if it can really see a device (drivers may be missing or old).
        if build != "cpu" {
            let probe = exe.clone();
            let devices = tauri::async_runtime::spawn_blocking(move || quiet(probe).arg("--list-devices").output())
                .await
                .map_err(|e| e.to_string())?;
            let seen = devices.is_ok_and(|out| {
                let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
                text.to_ascii_lowercase().contains(&format!("{build}0"))
            });
            if !seen {
                continue;
            }
        }

        let log = File::create(folder.join("engine.log")).map_err(|e| e.to_string())?;
        let mut command = quiet(&exe);
        command
            .arg("-m")
            .arg(folder.join(MODEL_FILE))
            .args(["-c", "32768", "--host", "127.0.0.1", "--port", &PORT.to_string()])
            .args(["--jinja", "--chat-template-kwargs", r#"{"enable_thinking":false}"#])
            .stdin(Stdio::null())
            .stdout(log.try_clone().map_err(|e| e.to_string())?)
            .stderr(log);
        if build == "cpu" {
            command.args(["--device", "none"]);
        }
        let Ok(child) = command.spawn() else {
            continue;
        };
        *lock(&local.server) = Some(Server { child, build, ready: false });

        let started = Instant::now();
        while started.elapsed() < Duration::from_secs(180) {
            tokio::time::sleep(Duration::from_millis(500)).await;
            match lock(&local.server).as_mut().map(|s| s.child.try_wait()) {
                Some(Ok(None)) => {}
                None => return Ok(()), // stopped by the user
                _ => break,            // it exited; try the next build
            }
            let healthy = client.get(format!("http://127.0.0.1:{PORT}/health")).send().await;
            if healthy.is_ok_and(|r| r.status().is_success()) {
                if let Some(server) = lock(&local.server).as_mut() {
                    server.ready = true;
                }
                logger::write("local_model_started", json!({ "build": build }));
                return Ok(());
            }
        }
        local.stop();
        logger::write("local_model_build_failed", json!({ "build": build }));
    }
    Err(format!("The model could not start. See engine.log in {}", folder.display()))
}

#[tauri::command]
pub fn local_stop(local: State<'_, Local>) {
    local.stop();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_builds_by_graphics_card() {
        assert_eq!(builds_for(r"PCI\VEN_10DE&DEV_2520"), ["cuda", "vulkan", "cpu"]);
        assert_eq!(builds_for(r"PCI\VEN_8086&DEV_46A8"), ["vulkan", "cpu"]);
        assert_eq!(builds_for(r"PCI\VEN_1002&DEV_73BF"), ["vulkan", "cpu"]);
        assert_eq!(builds_for(r"ROOT\BasicDisplay"), ["cpu"]);
        assert_eq!(builds_for(""), ["cpu"]);
    }

    #[test]
    fn checksum_check_rejects_other_bytes() {
        let path = std::env::temp_dir().join("kairo-checksum-test");
        fs::write(&path, b"abc").unwrap();
        let abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        assert!(matches(sha256_of(&path).unwrap(), abc));
        assert!(!matches(Sha256::new(), abc));
        fs::remove_file(path).unwrap();
    }
}
