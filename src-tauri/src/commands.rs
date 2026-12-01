//! Comandi Tauri invocati dall'interfaccia (`invoke`) e stato condiviso dell'app.
//!
//! Tutti i comandi sono `async` (non bloccano il thread della finestra) e restituiscono `Result<_, String>`.
//! I nomi dei parametri arrivano dal lato JavaScript in camelCase (`lightCount`, ...).

use std::sync::{Mutex, MutexGuard};

use serde::Serialize;
use tauri::ipc::Response;
use tauri::{AppHandle, State};

use crate::files;
use crate::store::{RecentEntry, Store};

pub struct AppState {
    pub store: Store,
    /// File passato dalla riga di comando (doppio clic su un `.artnetstage`): letto una sola volta.
    pub startup_file: Mutex<Option<String>>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

// ───────────────────────── App ─────────────────────────

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub platform: String,
    /// Cartella dei dati dell'app (recenti, archivio).
    pub data_dir: String,
}

#[tauri::command]
pub async fn app_info(state: State<'_, AppState>) -> Result<AppInfo, String> {
    Ok(AppInfo {
        name: "ArtNet Stage".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: "windows".to_string(),
        data_dir: state.store.dir().to_string_lossy().to_string(),
    })
}

/// Progetto passato dalla riga di comando all'avvio (una sola volta).
#[tauri::command]
pub async fn startup_file(state: State<'_, AppState>) -> Result<Option<String>, String> {
    Ok(lock(&state.startup_file).take())
}

/// Chiude l'app (dopo che la UI ha già gestito le modifiche non salvate).
#[tauri::command]
pub async fn app_quit(app: AppHandle) -> Result<(), String> {
    app.exit(0);
    Ok(())
}

// ───────────────────────── File ─────────────────────────

/// Legge un file di testo UTF-8 (progetti `.artnetstage`, script).
#[tauri::command]
pub async fn file_read_text(path: String) -> Result<String, String> {
    files::read_text_file(&path)
}

/// Scrive un file di testo in modo atomico (file temporaneo + rinomina).
#[tauri::command]
pub async fn file_write_text(path: String, contents: String) -> Result<(), String> {
    files::write_text_file(&path, &contents)
}

/// Legge i byte di un file audio. Arrivano alla UI come `ArrayBuffer`, senza passare da JSON.
#[tauri::command]
pub async fn file_read_audio(path: String) -> Result<Response, String> {
    let bytes = files::read_audio_bytes(&path)?;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub async fn file_exists(path: String) -> Result<bool, String> {
    Ok(files::file_exists(&path))
}

// ───────────────────────── Recenti e archivio ─────────────────────────

#[tauri::command]
pub async fn recent_list(state: State<'_, AppState>) -> Result<Vec<RecentEntry>, String> {
    Ok(state.store.recent_list())
}

#[tauri::command]
pub async fn recent_register(state: State<'_, AppState>, path: String, light_count: u32) -> Result<(), String> {
    state.store.recent_register(&path, light_count);
    Ok(())
}

#[tauri::command]
pub async fn recent_remove(state: State<'_, AppState>, ids: Vec<String>) -> Result<(), String> {
    state.store.recent_remove(&ids);
    Ok(())
}

#[tauri::command]
pub async fn recent_clear(state: State<'_, AppState>) -> Result<(), String> {
    state.store.recent_clear();
    Ok(())
}

#[tauri::command]
pub async fn kv_get(state: State<'_, AppState>, key: String) -> Result<Option<String>, String> {
    Ok(state.store.kv_get(&key))
}

#[tauri::command]
pub async fn kv_set(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    state.store.kv_set(&key, &value)
}

#[tauri::command]
pub async fn kv_remove(state: State<'_, AppState>, key: String) -> Result<(), String> {
    state.store.kv_remove(&key);
    Ok(())
}
