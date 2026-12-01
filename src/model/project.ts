// Lettura e scrittura del file `.artnetstage` (formato 3), compatibile in entrambe le direzioni con macOS.
//
// - Lettura: il JSON si legge in un oggetto grezzo; le parti che l'app modifica (fixture, libreria, qlab) vengono
//   normalizzate con i valori predefiniti di Swift, tutto il resto (stage, objects, camera, nodeName, ambientLevel,
//   beamMaster, spotLevel, chiavi sconosciute) resta nell'oggetto e viene riscritto tale e quale.
// - Scrittura: stessa struttura di `JSONEncoder` Swift (chiavi ordinate, UUID maiuscoli, data ISO 8601 senza frazioni).

import type { FixtureProfile, MountOrientation, PatchedFixture, ProjectDoc, QLabData } from './types';
import { MOUNTS } from './types';
import { cloneProfile, normalizeProfile } from './profile';
import { defaultQLab, normalizeQLab } from './qlab';
import { swiftJson } from './swiftJson';
import { idOrNew } from './uuid';

export const CURRENT_FORMAT = 3;
export const APP_VERSION = '4.11.0';

export class ProjectFileError extends Error {}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown, def: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

function int(v: unknown, def: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : def;
}

/** Configurazione del palco predefinita di Swift (`StageConfig`): serve solo per un progetto nuovo. */
export function defaultStage(): Record<string, unknown> {
  return {
    width: 12,
    depth: 8,
    baseHeight: 0,
    trussHeight: 5,
    showTruss: true,
    trussColorHex: '#A8ACB1',
    beamShadows: true,
    deckColorHex: '#333333',
    deckBrightness: 0.35,
    environment: 'open',
    roomWidth: 14,
    roomDepth: 10,
    ceilingHeight: 6,
    roomColorHex: '#4A4A52',
    roomBrightness: 0.6,
  };
}

export function newProject(): ProjectDoc {
  return {
    format: CURRENT_FORMAT,
    appVersion: APP_VERSION,
    savedAt: new Date().toISOString(),
    net: 0,
    subNet: 0,
    stage: defaultStage(),
    fixtures: [],
    objects: [],
    library: [],
    qlab: defaultQLab(),
  };
}

function normalizeFixture(raw: unknown): PatchedFixture | null {
  if (!isObject(raw)) return null;
  const mount: MountOrientation = MOUNTS.includes(raw.mount as MountOrientation) ? (raw.mount as MountOrientation) : 'A terra';
  const f = {
    ...raw,
    id: idOrNew(raw.id),
    label: typeof raw.label === 'string' ? raw.label : 'Luce',
    profile: normalizeProfile(raw.profile),
    universe: int(raw.universe, 0),
    startAddress: int(raw.startAddress, 1),
    x: num(raw.x, 0),
    y: num(raw.y, 0),
    z: num(raw.z, 0),
    mount,
    yaw: num(raw.yaw, 0),
    staticPan: num(raw.staticPan, 0),
    staticTilt: num(raw.staticTilt, 0),
    invertPan: typeof raw.invertPan === 'boolean' ? raw.invertPan : false,
    invertTilt: typeof raw.invertTilt === 'boolean' ? raw.invertTilt : false,
  } as PatchedFixture & Record<string, unknown>;
  // Opzionali Swift: se non sono del tipo giusto la chiave deve sparire (mai `null`).
  for (const k of ['sizeW', 'sizeH', 'sizeD', 'smokePower']) {
    if (typeof f[k] !== 'number' || !Number.isFinite(f[k] as number)) delete f[k];
  }
  if (typeof f.mountedOn !== 'string') delete f.mountedOn;
  else f.mountedOn = (f.mountedOn as string).toUpperCase();
  if (typeof f.mountSlot !== 'number') delete f.mountSlot;
  else f.mountSlot = Math.trunc(f.mountSlot as number);
  return f;
}

/** Apre il testo di un file `.artnetstage`. Lancia `ProjectFileError` con un messaggio in italiano. */
export function parseProject(text: string): ProjectDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectFileError('Il file non è un progetto ArtNet Stage valido (JSON non leggibile).');
  }
  if (!isObject(raw)) throw new ProjectFileError('Il file non è un progetto ArtNet Stage valido.');
  const format = int(raw.format, 3);
  if (format > CURRENT_FORMAT) {
    throw new ProjectFileError(
      `Il file è stato creato da una versione più recente di ArtNet Stage (formato ${format}). Aggiorna l'app per aprirlo.`,
    );
  }
  if (!Array.isArray(raw.fixtures) && raw.stage === undefined && raw.qlab === undefined) {
    throw new ProjectFileError('Il file non è un progetto ArtNet Stage valido (mancano luci e palco).');
  }

  const fixtures = (Array.isArray(raw.fixtures) ? raw.fixtures : [])
    .map(normalizeFixture)
    .filter((f): f is PatchedFixture => f !== null);

  // Come macOS: la libreria del file si unisce a quella dell'app e le fixture patchate prendono il profilo
  // della libreria con lo stesso id (`syncPatchedProfiles`). Qui la libreria resta nel documento.
  const library = Array.isArray(raw.library) ? raw.library.map((p) => normalizeProfile(p)) : [];
  const byId = new Map<string, FixtureProfile>();
  for (const p of library) byId.set(p.id, p);
  for (const f of fixtures) {
    const lib = byId.get(f.profile.id);
    if (lib) f.profile = cloneProfile(lib);
  }

  const doc: ProjectDoc = {
    ...raw,
    format: CURRENT_FORMAT,
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : APP_VERSION,
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : new Date().toISOString(),
    net: int(raw.net, 0),
    subNet: int(raw.subNet, 0),
    stage: isObject(raw.stage) ? raw.stage : defaultStage(),
    fixtures,
    objects: Array.isArray(raw.objects) ? raw.objects : [],
    library,
    qlab: raw.qlab === undefined ? defaultQLab() : normalizeQLab(raw.qlab),
  };
  return doc;
}

/** Data ISO 8601 senza frazioni di secondo (come `.iso8601` di Swift): `2026-12-01T10:20:30Z`. */
export function iso8601(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** Testo da scrivere su disco. Aggiorna `appVersion`, `savedAt` e allinea la libreria con i profili delle luci. */
export function serializeProject(doc: ProjectDoc, now: Date = new Date()): string {
  // Ogni profilo in uso deve stare nella libreria (altrimenti macOS lo ricostruisce dal patch, ma è meglio esplicito).
  const library = new Map<string, FixtureProfile>();
  for (const p of doc.library ?? []) library.set(p.id, p);
  for (const f of doc.fixtures) library.set(f.profile.id, f.profile);

  const out: Record<string, unknown> = {
    ...doc,
    format: CURRENT_FORMAT,
    appVersion: APP_VERSION,
    savedAt: iso8601(now),
    library: [...library.values()],
  };
  if (doc.qlab === undefined) delete out.qlab;
  return swiftJson(out) + '\n';
}

export function qlabOf(doc: ProjectDoc): QLabData {
  return doc.qlab ?? defaultQLab();
}
