//! Lettura e scrittura di file dal disco per l'interfaccia: progetti `.artnetstage` (testo JSON UTF-8),
//! esportazione di script e byte grezzi dei file audio.
//!
//! Il contenuto dei progetti non viene interpretato qui: validazione, migrazioni e serializzazione fedele a Swift
//! stanno nel lato TypeScript. La scrittura è sempre atomica (file temporaneo + rinomina).
//! Modulo scritto solo con la libreria standard (più `store::atomic_write`).

use std::path::Path;

use crate::store;

/// Dimensione massima accettata per un file di testo (progetto, script).
pub const MAX_TEXT_BYTES: u64 = 256 * 1024 * 1024;
/// Dimensione massima accettata per un file audio letto dal disco.
pub const MAX_AUDIO_BYTES: u64 = 1024 * 1024 * 1024;

fn checked_file_len(path: &str, max: u64, what: &str) -> Result<u64, String> {
    if path.trim().is_empty() {
        return Err("Percorso del file mancante.".to_string());
    }
    let meta = std::fs::metadata(path).map_err(|e| format!("Impossibile leggere il file: {}", e))?;
    if !meta.is_file() {
        return Err("Il percorso indicato non è un file.".to_string());
    }
    if meta.len() > max {
        return Err(format!("Il file è troppo grande per essere {}.", what));
    }
    Ok(meta.len())
}

/// Legge un file di testo UTF-8 (il BOM, se presente, viene tolto).
pub fn read_text_file(path: &str) -> Result<String, String> {
    checked_file_len(path, MAX_TEXT_BYTES, "un progetto ArtNet Stage")?;
    let bytes = std::fs::read(path).map_err(|e| format!("Impossibile leggere il file: {}", e))?;
    let text = String::from_utf8(bytes).map_err(|_| "Il file non è un testo UTF-8 valido.".to_string())?;
    Ok(text.trim_start_matches('\u{feff}').to_string())
}

/// Scrive un file di testo in modo atomico.
pub fn write_text_file(path: &str, contents: &str) -> Result<(), String> {
    if path.trim().is_empty() {
        return Err("Percorso del file mancante.".to_string());
    }
    store::atomic_write(Path::new(path), contents.as_bytes()).map_err(|e| format!("Impossibile salvare il file: {}", e))
}

/// Legge i byte di un file audio.
pub fn read_audio_bytes(path: &str) -> Result<Vec<u8>, String> {
    checked_file_len(path, MAX_AUDIO_BYTES, "un file audio")?;
    std::fs::read(path).map_err(|e| format!("Impossibile leggere il file: {}", e))
}

/// Vero se il percorso è un file esistente (per ritrovare l'audio di un progetto creato su un altro computer).
pub fn file_exists(path: &str) -> bool {
    !path.trim().is_empty() && Path::new(path).is_file()
}

/// Primo argomento della riga di comando che è un progetto `.artnetstage` esistente (apertura con doppio clic).
pub fn startup_file_from_args<I: IntoIterator<Item = String>>(args: I) -> Option<String> {
    args.into_iter().find(|a| a.to_lowercase().ends_with(".artnetstage") && Path::new(a).is_file())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(tag: &str) -> std::path::PathBuf {
        let n = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("artnetstage-{}-{}", tag, n));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn text_roundtrip_strips_bom() {
        let dir = temp_dir("files");
        let file = dir.join("prova.artnetstage");
        let path = file.to_string_lossy().to_string();
        write_text_file(&path, "{\"format\":3}").unwrap();
        assert_eq!(read_text_file(&path).unwrap(), "{\"format\":3}");

        std::fs::write(&file, b"\xEF\xBB\xBF{\"format\":3}").unwrap();
        assert_eq!(read_text_file(&path).unwrap(), "{\"format\":3}");

        std::fs::write(&file, [0xFFu8, 0xFE, 0x00]).unwrap();
        assert!(read_text_file(&path).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn errors_are_readable() {
        assert!(read_text_file("").is_err());
        assert!(read_text_file("Z:\\non\\esiste.artnetstage").is_err());
        assert!(write_text_file("  ", "x").is_err());
        assert!(!file_exists(""));
        assert!(!file_exists("Z:\\non\\esiste.mp3"));
    }

    #[test]
    fn bytes_and_exists() {
        let dir = temp_dir("audio");
        let file = dir.join("brano.wav");
        std::fs::write(&file, [1u8, 2, 3, 4]).unwrap();
        let path = file.to_string_lossy().to_string();
        assert!(file_exists(&path));
        assert_eq!(read_audio_bytes(&path).unwrap(), vec![1, 2, 3, 4]);
        assert!(read_audio_bytes(&dir.to_string_lossy()).is_err()); // una cartella non è un file
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn startup_file_picks_existing_artnetstage() {
        let dir = temp_dir("startup");
        let good = dir.join("Show.ARTNETSTAGE");
        std::fs::write(&good, b"{}").unwrap();
        let args = vec![
            "artnetstage.exe".to_string(),
            "--flag".to_string(),
            "C:\\manca.artnetstage".to_string(),
            good.to_string_lossy().to_string(),
        ];
        assert_eq!(startup_file_from_args(args), Some(good.to_string_lossy().to_string()));
        assert_eq!(startup_file_from_args(vec!["a.txt".to_string()]), None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
