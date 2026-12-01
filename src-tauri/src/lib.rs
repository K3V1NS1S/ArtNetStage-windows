//! ArtNet Stage 4.11.0 per Windows — backend Tauri 2.
//!
//! Versione semplificata: un'unica finestra con le schede Luci e QLab per preparare i progetti QLab 5 da PC Windows.
//! Il backend si occupa solo di ciò che il browser non può fare: file su disco (progetti `.artnetstage`, audio,
//! script esportati), progetti recenti, archivio chiave/valore e istanza unica con apertura dei file associati.
//!
//! Moduli:
//! - `store`    scrittura atomica, archivio chiave/valore e progetti recenti
//! - `files`    lettura/scrittura di testo e byte, file passato dalla riga di comando
//! - `commands` comandi invocabili dall'interfaccia

mod commands;
mod files;
mod store;

use std::sync::Mutex;

use tauri::{Emitter, Manager};

/// Porta in primo piano la finestra principale (secondo avvio dell'app o apertura di un file).
fn focus_main(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Deve essere il primo plugin: un secondo avvio passa il file da aprire alla copia già in esecuzione.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(file) = files::startup_file_from_args(args.into_iter().skip(1)) {
                let _ = app.emit("open-file", file);
            }
            focus_main(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
            let _ = std::fs::create_dir_all(&dir);
            app.manage(commands::AppState {
                store: store::Store::new(dir),
                startup_file: Mutex::new(files::startup_file_from_args(std::env::args().skip(1))),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::startup_file,
            commands::app_quit,
            commands::file_read_text,
            commands::file_write_text,
            commands::file_read_audio,
            commands::file_exists,
            commands::recent_list,
            commands::recent_register,
            commands::recent_remove,
            commands::recent_clear,
            commands::kv_get,
            commands::kv_set,
            commands::kv_remove,
        ])
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio di ArtNet Stage");
}
