//! Persistenza su disco nella cartella dati dell'app: scrittura atomica, archivio chiave/valore
//! (libreria fixture, impostazioni) ed elenco dei progetti recenti.
//!
//! Equivalente di `UserDefaults` della versione macOS. Ogni lettura è a prova di errore: file assenti o
//! corrotti restituiscono valori vuoti, mai un crash.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

/// Scrive `data` in un file temporaneo accanto alla destinazione e poi lo rinomina: il file finale è sempre intero.
pub fn atomic_write(path: &Path, data: &[u8]) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)?;
        }
    }
    let mut tmp_name = path
        .file_name()
        .map(|n| n.to_os_string())
        .unwrap_or_else(|| std::ffi::OsString::from("file"));
    tmp_name.push(".tmp");
    let tmp = path.with_file_name(tmp_name);
    fs::write(&tmp, data)?;
    match fs::rename(&tmp, path) {
        Ok(()) => Ok(()),
        Err(e) => {
            let _ = fs::remove_file(&tmp);
            Err(e)
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn system_time_ms(t: SystemTime) -> Option<u64> {
    t.duration_since(UNIX_EPOCH).ok().map(|d| d.as_millis() as u64)
}

/// Chiave ammessa: lettere, cifre, `_`, `-`, `.` (max 80 caratteri). Impedisce percorsi come `../x`.
pub fn is_valid_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 80
        && !key.starts_with('.')
        && key.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
}

/// Progetto recente (come `RecentProject` della versione macOS, senza segnalibro).
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentProject {
    pub id: String,
    pub path: String,
    pub name: String,
    /// Millisecondi dall'epoca Unix dell'ultimo salvataggio / apertura registrata.
    pub modified: u64,
    pub light_count: u32,
}

/// Voce già controllata sul disco, pronta per la schermata di avvio.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub id: String,
    pub path: String,
    pub name: String,
    pub modified: u64,
    pub light_count: u32,
    pub exists: bool,
}

pub const RECENT_LIMIT: usize = 12;

/// Confronto tra percorsi Windows: non distingue maiuscole/minuscole né `/` da `\`.
pub fn same_path(a: &str, b: &str) -> bool {
    a.replace('/', "\\").to_lowercase() == b.replace('/', "\\").to_lowercase()
}

fn path_id(path: &str) -> String {
    // FNV-1a a 64 bit sul percorso normalizzato: identificatore stabile della voce.
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in path.replace('/', "\\").to_lowercase().bytes() {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}", hash)
}

pub struct Store {
    dir: PathBuf,
}

impl Store {
    pub fn new(dir: PathBuf) -> Store {
        let _ = fs::create_dir_all(dir.join("kv"));
        Store { dir }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    // ───────────── Chiave / valore ─────────────

    fn kv_path(&self, key: &str) -> Option<PathBuf> {
        if is_valid_key(key) {
            Some(self.dir.join("kv").join(format!("{}.json", key)))
        } else {
            None
        }
    }

    pub fn kv_get(&self, key: &str) -> Option<String> {
        let path = self.kv_path(key)?;
        fs::read_to_string(path).ok()
    }

    pub fn kv_set(&self, key: &str, value: &str) -> Result<(), String> {
        let path = self.kv_path(key).ok_or_else(|| format!("Chiave non valida: {}", key))?;
        atomic_write(&path, value.as_bytes()).map_err(|e| format!("Scrittura non riuscita: {}", e))
    }

    pub fn kv_remove(&self, key: &str) {
        if let Some(path) = self.kv_path(key) {
            let _ = fs::remove_file(path);
        }
    }

    // ───────────── Recenti ─────────────

    fn recent_path(&self) -> PathBuf {
        self.dir.join("recent.json")
    }

    fn read_recent(&self) -> Vec<RecentProject> {
        let text = match fs::read_to_string(self.recent_path()) {
            Ok(t) => t,
            Err(_) => return Vec::new(),
        };
        match serde_json::from_str::<Vec<RecentProject>>(&text) {
            Ok(list) => list.into_iter().filter(|r| !r.path.is_empty()).take(RECENT_LIMIT).collect(),
            Err(_) => {
                // Elenco corrotto: si riparte da zero, in silenzio.
                let _ = fs::remove_file(self.recent_path());
                Vec::new()
            }
        }
    }

    fn write_recent(&self, list: &[RecentProject]) {
        if let Ok(text) = serde_json::to_string_pretty(list) {
            let _ = atomic_write(&self.recent_path(), text.as_bytes());
        }
    }

    /// Elenco controllato sul disco (esistenza e data di modifica reale del file).
    pub fn recent_list(&self) -> Vec<RecentEntry> {
        self.read_recent()
            .into_iter()
            .map(|r| {
                let meta = fs::metadata(&r.path).ok();
                let exists = meta.as_ref().map(|m| m.is_file()).unwrap_or(false);
                let modified = meta
                    .and_then(|m| m.modified().ok())
                    .and_then(system_time_ms)
                    .unwrap_or(r.modified);
                RecentEntry {
                    id: r.id,
                    path: r.path,
                    name: r.name,
                    modified,
                    light_count: r.light_count,
                    exists,
                }
            })
            .collect()
    }

    /// Registra (o riporta in cima) un file aperto o salvato.
    pub fn recent_register(&self, path: &str, light_count: u32) {
        if path.is_empty() {
            return;
        }
        let name = Path::new(path)
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| path.to_string());
        let mut list = self.read_recent();
        list.retain(|r| !same_path(&r.path, path));
        list.insert(
            0,
            RecentProject {
                id: path_id(path),
                path: path.to_string(),
                name,
                modified: now_ms(),
                light_count,
            },
        );
        list.truncate(RECENT_LIMIT);
        self.write_recent(&list);
    }

    /// Toglie dall'elenco le voci indicate (il file non viene toccato).
    pub fn recent_remove(&self, ids: &[String]) {
        let mut list = self.read_recent();
        list.retain(|r| !ids.contains(&r.id));
        self.write_recent(&list);
    }

    pub fn recent_clear(&self) {
        let _ = fs::remove_file(self.recent_path());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn key_validation() {
        assert!(is_valid_key("library"));
        assert!(is_valid_key("settings.v1"));
        assert!(!is_valid_key(""));
        assert!(!is_valid_key("../etc"));
        assert!(!is_valid_key("a/b"));
        assert!(!is_valid_key(".hidden"));
        assert!(!is_valid_key("spazio x"));
    }

    #[test]
    fn same_path_windows_rules() {
        assert!(same_path("C:\\Show\\Prova.artnetstage", "c:/show/prova.ARTNETSTAGE"));
        assert!(!same_path("C:\\a.artnetstage", "C:\\b.artnetstage"));
    }

    #[test]
    fn path_id_is_stable_and_case_insensitive() {
        assert_eq!(path_id("C:\\A\\b.artnetstage"), path_id("c:/a/B.artnetstage"));
        assert_ne!(path_id("C:\\A\\b.artnetstage"), path_id("C:\\A\\c.artnetstage"));
        assert_eq!(path_id("x").len(), 16);
    }

    #[test]
    fn atomic_write_replaces_file() {
        let dir = std::env::temp_dir().join(format!("artnetstage-test-{}", now_ms()));
        let file = dir.join("sub").join("a.txt");
        atomic_write(&file, b"uno").unwrap();
        atomic_write(&file, b"due").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "due");
        assert!(!dir.join("sub").join("a.txt.tmp").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
