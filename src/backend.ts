// Ponte tipizzato verso il backend Rust (Tauri 2): comandi `invoke` ed eventi.
// Le forme dei dati coincidono con le strutture serializzate in `src-tauri/src` (camelCase).
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

export const APP_VERSION = '4.11.0';

// ───────────────────────── Tipi ─────────────────────────

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  /** Cartella dei dati dell'app (recenti, archivio). */
  dataDir: string;
}

export interface RecentEntry {
  id: string;
  path: string;
  name: string;
  /** Millisecondi dall'epoca Unix. */
  modified: number;
  lightCount: number;
  /** Falso se il file è stato spostato o cancellato. */
  exists: boolean;
}

// ───────────────────────── Utilità ─────────────────────────

/** Messaggio leggibile da qualunque errore restituito da `invoke`. */
export function errorText(e: unknown): string {
  if (typeof e === 'string') return e;
  if (e instanceof Error) return e.message;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

// ───────────────────────── Comandi ─────────────────────────

export const backend = {
  appInfo: () => invoke<AppInfo>('app_info'),
  /** Progetto passato dalla riga di comando (doppio clic su un `.artnetstage`): si legge una sola volta. */
  startupFile: () => invoke<string | null>('startup_file'),
  appQuit: () => invoke<void>('app_quit'),

  // File
  readText: (path: string) => invoke<string>('file_read_text', { path }),
  /** Scrittura atomica (file temporaneo + rinomina). */
  writeText: (path: string, contents: string) => invoke<void>('file_write_text', { path, contents }),
  /** Byte di un file audio, come ArrayBuffer (nessun passaggio da JSON). */
  readAudio: (path: string) => invoke<ArrayBuffer>('file_read_audio', { path }),
  fileExists: (path: string) => invoke<boolean>('file_exists', { path }),

  // Recenti e archivio chiave/valore
  recentList: () => invoke<RecentEntry[]>('recent_list'),
  recentRegister: (path: string, lightCount: number) => invoke<void>('recent_register', { path, lightCount }),
  recentRemove: (ids: string[]) => invoke<void>('recent_remove', { ids }),
  recentClear: () => invoke<void>('recent_clear'),
  kvGet: (key: string) => invoke<string | null>('kv_get', { key }),
  kvSet: (key: string, value: string) => invoke<void>('kv_set', { key, value }),
  kvRemove: (key: string) => invoke<void>('kv_remove', { key }),
};

// ───────────────────────── Eventi ─────────────────────────

/** Un file `.artnetstage` da aprire (doppio clic mentre l'app è già in esecuzione). */
export function onOpenFile(cb: (path: string) => void): Promise<UnlistenFn> {
  return listen<string>('open-file', (e) => cb(e.payload));
}
