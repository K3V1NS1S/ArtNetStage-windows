// Parte QLab del progetto: tempo, generi, calcoli DMX (strobo, prisma), colori, valori predefiniti,
// lettura tollerante dal file e operazioni sui marker. Porting di `QLabModels.swift` e `QLabLightConfig.swift`.

import type {
  FixtureProfile,
  MarkerKind,
  QLabColorStep,
  QLabData,
  QLabGenre,
  QLabGoboStep,
  QLabLightConfig,
  QLabMarker,
  QLabPixelState,
  QLabPrismStep,
  QLabStrobeDivision,
  QLabTransitionStyle,
} from './types';
import { clamp, hasChannel } from './profile';
import { idOrNew, newId } from './uuid';

// ───────────────────────── Tempo (MM:SS.cc) ─────────────────────────

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** `MM:SS.cc` (minuti, secondi, centesimi). Oltre l'ora i minuti continuano a crescere (es. `75:03.20`). */
export function formatTime(t: number): string {
  const cs = Math.round(Math.max(Number.isFinite(t) ? t : 0, 0) * 100);
  return `${pad2(Math.floor(cs / 6000))}:${pad2(Math.floor(cs / 100) % 60)}.${pad2(cs % 100)}`;
}

/** Secondi con due decimali, es. `72.35`. */
export function secondsText(t: number): string {
  return Math.max(Number.isFinite(t) ? t : 0, 0).toFixed(2);
}

/** Legge `12.5`, `12,5`, `12.5s`, `1:02.30` o `1:02:03.5`. Null se non è un tempo. */
export function parseTime(raw: string): number | null {
  let s = raw.trim().replace(/,/g, '.');
  s = s.replace(/^["']+|["']+$/g, '');
  const lower = s.toLowerCase();
  for (const suffix of ['seconds', 'second', 'secs', 'sec', 's']) {
    if (lower.endsWith(suffix)) {
      s = s.slice(0, s.length - suffix.length).trim();
      break;
    }
  }
  if (s === '') return null;
  const parts = s.split(':');
  if (parts.length > 3) return null;
  let total = 0;
  for (const p of parts) {
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(p)) return null;
    total = total * 60 + Number(p);
  }
  return Number.isFinite(total) ? total : null;
}

/** Come `%g` di C per i valori di Hz e giri/min che compaiono nel testo (es. 20 → «20», 0.5 → «0.5»). */
export function fmtG(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return String(parseFloat(n.toPrecision(6)));
}

// ───────────────────────── Generi ─────────────────────────

export const GENRES: Array<{ id: QLabGenre; style: string }> = [
  {
    id: 'Pop / Dance',
    style: 'movimenti fluidi e ampi, cambi colore a ogni sezione e sul beat dei ritornelli, colori saturi e vivaci, strobo breve solo sui drop e sui picchi',
  },
  {
    id: 'Rock / Hard Rock',
    style: 'movimenti rapidi e decisi, colpi secchi sui tempi forti, colori caldi e intensi (rosso, ambra, bianco), strobo frequente e aggressivo su ritornelli e assoli, stacchi netti con blackout',
  },
  {
    id: 'Funk / Nu-Jazz',
    style: 'movimenti ritmici sincopati e morbidi a tempo di groove, cambi colore eleganti e frequenti, palette calde e brillanti, strobo quasi assente, accenti sui colpi di fiati e batteria',
  },
  {
    id: 'Blues / Soul',
    style: 'movimenti lenti e ampi, dissolvenze lunghe, colori caldi e profondi (ambra, blu, magenta tenue), dimmer morbido, nessuno strobo, crescendo graduali sulle parti intense',
  },
  {
    id: 'Elettronica / House / Techno',
    style: 'movimenti precisi e ripetitivi sincronizzati al beat, cambi colore a scatto sui quarti, build-up con dimmer e velocità crescenti, drop con strobo fortissimo, blackout e silenzi netti prima dei drop',
  },
  {
    id: 'Ballad / Acustico',
    style: 'movimenti molto lenti e lunghi, dissolvenze di diversi secondi, colori morbidi e pochi, dimmer basso e intimo, nessuno strobo, un solo crescendo sul climax finale',
  },
  {
    id: 'Reggaeton / Latin',
    style: 'movimenti ritmici e festosi sul dembow/clave, cambi colore frequenti e caldi (magenta, arancio, ciano, giallo), accenti sul beat, strobo breve sui break e sui drop',
  },
  { id: 'Altro / Personalizzato', style: "segui le indicazioni sul genere scritte dall'utente" },
];

export const CUSTOM_GENRE: QLabGenre = 'Altro / Personalizzato';

export function genreStyle(g: QLabGenre): string {
  return GENRES.find((x) => x.id === g)?.style ?? '';
}

export function isGenre(v: unknown): v is QLabGenre {
  return typeof v === 'string' && GENRES.some((g) => g.id === v);
}

// ───────────────────────── Marker ─────────────────────────

export function isAutomaticKind(k: MarkerKind): boolean {
  return k !== 'manual';
}

export function markerKindTitle(k: MarkerKind): string {
  switch (k) {
    case 'manual':
      return 'Marker personalizzato';
    case 'section':
      return 'Cambio sezione (automatico)';
    default:
      return 'Picco energetico (automatico)';
  }
}

export const MARKER_COLORS = { automatic: '#00D9FF', custom: '#FFBF00' } as const;

export function markerColor(k: MarkerKind): string {
  return isAutomaticKind(k) ? MARKER_COLORS.automatic : MARKER_COLORS.custom;
}

export function sortMarkers(markers: QLabMarker[]): QLabMarker[] {
  return [...markers].sort((a, b) => a.time - b.time);
}

// ───────────────────────── Strobo, prisma, colori ─────────────────────────

export const STROBE_DIVISIONS: QLabStrobeDivision[] = ['1/1', '1/2', '1/4', '1/8', '1/16', '1/32', 'Random'];

/** Moltiplicatore riferito al battito (1/4 = un lampo per battito): Hz = BPM / 60 × moltiplicatore. Null per «Random». */
export function divisionMultiplier(d: QLabStrobeDivision): number | null {
  switch (d) {
    case '1/1':
      return 0.25;
    case '1/2':
      return 0.5;
    case '1/4':
      return 1;
    case '1/8':
      return 2;
    case '1/16':
      return 4;
    case '1/32':
      return 8;
    default:
      return null;
  }
}

export const PIXEL_STATES: QLabPixelState[] = ['Sempre Acceso', 'Alternato (Acceso/Spento)', 'Spento'];

export function nextPixelState(s: QLabPixelState): QLabPixelState {
  if (s === 'Sempre Acceso') return 'Alternato (Acceso/Spento)';
  if (s === 'Alternato (Acceso/Spento)') return 'Spento';
  return 'Sempre Acceso';
}

export interface StrobeResult {
  hz: number;
  dmx: number;
  /** Vero se la frequenza richiesta supera il massimo della fixture (valore limitato a fine intervallo). */
  clamped: boolean;
  normalized: number;
}

export const QLabDMX = {
  /** Valore sicuro «Strobo spento (Open)»: il centro dell'intervallo configurato nella scheda Luci. */
  strobeOpen(p: FixtureProfile): number {
    return Math.trunc((p.strobeOffFrom + p.strobeOffTo) / 2);
  },

  /**
   * DMX = strobeActiveFrom + Hz / Hz_max × (strobeActiveTo − strobeActiveFrom), limitato all'intervallo attivo:
   * l'intervallo iniziale «Strobo spento (Open)» è saltato per costruzione.
   */
  strobe(p: FixtureProfile, bpm: number, multiplier: number): StrobeResult {
    const hz = (bpm / 60) * multiplier;
    const lo = p.strobeActiveFrom;
    const hi = p.strobeActiveTo;
    const raw = lo + (hz / Math.max(p.strobeMaxHz, 0.1)) * (hi - lo);
    const dmx = Math.trunc(Math.min(Math.max(Math.round(raw), lo), hi));
    return { hz, dmx, clamped: hz > p.strobeMaxHz, normalized: dmx / 255 };
  },

  mid(from: number, to: number): number {
    return Math.trunc((from + to) / 2);
  },

  /** Prisma: DMX del canale Prisma, DMX del canale rotazione dedicato (se esiste) e giri/min. */
  prism(p: FixtureProfile, step: QLabPrismStep): { prismDMX: number; rotationDMX: number | null; rpm: number | null } {
    const s = clamp(step.speed, 0, 1);
    const dedicated = hasChannel(p, 'prismRotation');
    if (!step.rotating) {
      return { prismDMX: QLabDMX.mid(p.prismStaticFrom, p.prismStaticTo), rotationDMX: dedicated ? 0 : null, rpm: null };
    }
    const rpm = p.prismMinRPM + s * (p.prismMaxRPM - p.prismMinRPM);
    if (dedicated) {
      // Canale dedicato: prisma inserito fisso + velocità 1…255 sul canale di rotazione.
      return {
        prismDMX: QLabDMX.mid(p.prismStaticFrom, p.prismStaticTo),
        rotationDMX: 1 + Math.round(s * 254),
        rpm,
      };
    }
    return { prismDMX: p.prismRotFrom + Math.round(s * (p.prismRotTo - p.prismRotFrom)), rotationDMX: null, rpm };
  },
};

export const QLabColor = {
  parseHex(text: string): { r: number; g: number; b: number } | null {
    let t = text.trim();
    if (t.startsWith('#')) t = t.slice(1);
    if (t.length === 3) t = t.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(t)) return null;
    const v = parseInt(t, 16);
    return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
  },

  /** «R, G, B» con virgole, punti e virgola o spazi. */
  parseRGB(text: string): { r: number; g: number; b: number } | null {
    const parts = text
      .split(/[,; \t]+/)
      .filter((s) => s !== '')
      .map((s) => (/^-?\d+$/.test(s) ? Number(s) : null))
      .filter((n): n is number => n !== null);
    if (parts.length !== 3 || !parts.every((n) => n >= 0 && n <= 255)) return null;
    return { r: parts[0], g: parts[1], b: parts[2] };
  },

  hex(r: number, g: number, b: number): string {
    const h = (n: number) => clamp(Math.round(n), 0, 255).toString(16).toUpperCase().padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
  },

  rgb(hex: string): { r: number; g: number; b: number } {
    return QLabColor.parseHex(hex) ?? { r: 255, g: 255, b: 255 };
  },

  rgbText(hex: string): string {
    const c = QLabColor.rgb(hex);
    return `${c.r}, ${c.g}, ${c.b}`;
  },
};

// ───────────────────────── Valori predefiniti e passi ─────────────────────────

export function defaultLightConfig(): QLabLightConfig {
  return {
    colors: [],
    transition: 'Morbido',
    strobePresent: false,
    strobeDivision: '1/8',
    goboPresent: false,
    goboSteps: [],
    prismPresent: false,
    prismSteps: [],
    pixelStates: [],
  };
}

export function defaultQLab(): QLabData {
  return {
    markers: [],
    selected: [],
    hints: {},
    positions: {},
    customGenre: '',
    autoImported: false,
    lightConfigs: {},
    lyrics: {},
    teleprompterStage: '',
    teleprompterFontSize: 60,
  };
}

export function newColorStep(init: { hex?: string; slotID?: string } = {}): QLabColorStep {
  const s: QLabColorStep = { id: newId(), hex: init.hex ?? '#FF0000' };
  if (init.slotID) s.slotID = init.slotID;
  return s;
}

export function newGoboStep(slotID: string): QLabGoboStep {
  return { id: newId(), slotID };
}

export function newPrismStep(): QLabPrismStep {
  return { id: newId(), rotating: true, speed: 0.5 };
}

export function pixelStateAt(cfg: QLabLightConfig, index: number): QLabPixelState {
  return index < cfg.pixelStates.length ? cfg.pixelStates[index] : 'Sempre Acceso';
}

export function withPixelState(cfg: QLabLightConfig, index: number, state: QLabPixelState, count: number): QLabLightConfig {
  const states = [...cfg.pixelStates];
  while (states.length < count) states.push('Sempre Acceso');
  if (index < states.length) states[index] = state;
  return { ...cfg, pixelStates: states };
}

// ───────────────────────── Lettura tollerante dal file ─────────────────────────

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function optId(v: unknown): string | undefined {
  return typeof v === 'string' && /^[0-9a-fA-F-]{36}$/.test(v) ? v.toUpperCase() : undefined;
}

function stringMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isObject(v)) return out;
  for (const [k, val] of Object.entries(v)) if (typeof val === 'string') out[k.toUpperCase()] = val;
  return out;
}

function normalizeMarker(raw: unknown): QLabMarker | null {
  if (!isObject(raw) || typeof raw.time !== 'number' || !Number.isFinite(raw.time)) return null;
  const kind: MarkerKind = raw.kind === 'section' || raw.kind === 'peak' || raw.kind === 'manual' ? raw.kind : 'manual';
  return { ...raw, id: idOrNew(raw.id), time: raw.time, label: typeof raw.label === 'string' ? raw.label : '', kind } as QLabMarker;
}

function normalizeColorStep(raw: unknown): QLabColorStep | null {
  if (!isObject(raw)) return null;
  const s = { ...raw, id: idOrNew(raw.id), hex: typeof raw.hex === 'string' ? raw.hex : '#FF0000' } as QLabColorStep;
  const slot = optId(raw.slotID);
  const marker = optId(raw.markerID);
  if (slot) s.slotID = slot;
  else delete s.slotID;
  if (marker) s.markerID = marker;
  else delete s.markerID;
  return s;
}

function normalizeGoboStep(raw: unknown): QLabGoboStep | null {
  if (!isObject(raw)) return null;
  const slot = optId(raw.slotID);
  if (!slot) return null;
  const s = { ...raw, id: idOrNew(raw.id), slotID: slot } as QLabGoboStep;
  const marker = optId(raw.markerID);
  if (marker) s.markerID = marker;
  else delete s.markerID;
  return s;
}

function normalizePrismStep(raw: unknown): QLabPrismStep | null {
  if (!isObject(raw)) return null;
  const s = {
    ...raw,
    id: idOrNew(raw.id),
    rotating: typeof raw.rotating === 'boolean' ? raw.rotating : true,
    speed: typeof raw.speed === 'number' && Number.isFinite(raw.speed) ? clamp(raw.speed, 0, 1) : 0.5,
  } as QLabPrismStep;
  const marker = optId(raw.markerID);
  if (marker) s.markerID = marker;
  else delete s.markerID;
  return s;
}

function normalizeLightConfig(raw: unknown): QLabLightConfig {
  const r: Record<string, unknown> = isObject(raw) ? raw : {};
  const list = <T>(v: unknown, fn: (x: unknown) => T | null): T[] =>
    Array.isArray(v) ? v.map(fn).filter((x): x is T => x !== null) : [];
  return {
    ...r,
    colors: list(r.colors, normalizeColorStep),
    transition: r.transition === 'Netto' ? 'Netto' : ('Morbido' as QLabTransitionStyle),
    strobePresent: typeof r.strobePresent === 'boolean' ? r.strobePresent : false,
    strobeDivision: STROBE_DIVISIONS.includes(r.strobeDivision as QLabStrobeDivision) ? (r.strobeDivision as QLabStrobeDivision) : '1/8',
    goboPresent: typeof r.goboPresent === 'boolean' ? r.goboPresent : false,
    goboSteps: list(r.goboSteps, normalizeGoboStep),
    prismPresent: typeof r.prismPresent === 'boolean' ? r.prismPresent : false,
    prismSteps: list(r.prismSteps, normalizePrismStep),
    pixelStates: Array.isArray(r.pixelStates)
      ? r.pixelStates.map((s): QLabPixelState => (PIXEL_STATES.includes(s as QLabPixelState) ? (s as QLabPixelState) : 'Sempre Acceso'))
      : [],
  } as QLabLightConfig;
}

/** Sezione `qlab` del file (assente nei file ≤ 3.1): ogni campo mancante prende il valore predefinito. */
export function normalizeQLab(raw: unknown): QLabData {
  const r: Record<string, unknown> = isObject(raw) ? raw : {};
  const q = {
    ...r,
    markers: Array.isArray(r.markers) ? sortMarkers(r.markers.map(normalizeMarker).filter((m): m is QLabMarker => m !== null)) : [],
    selected: Array.isArray(r.selected) ? r.selected.map(optId).filter((x): x is string => x !== undefined) : [],
    hints: stringMap(r.hints),
    positions: stringMap(r.positions),
    customGenre: typeof r.customGenre === 'string' ? r.customGenre : '',
    autoImported: typeof r.autoImported === 'boolean' ? r.autoImported : false,
    lightConfigs: {} as Record<string, QLabLightConfig>,
    lyrics: stringMap(r.lyrics),
    teleprompterStage: typeof r.teleprompterStage === 'string' ? r.teleprompterStage : '',
    teleprompterFontSize:
      typeof r.teleprompterFontSize === 'number' && Number.isFinite(r.teleprompterFontSize) ? r.teleprompterFontSize : 60,
  } as QLabData & Record<string, unknown>;

  if (isObject(r.lightConfigs)) {
    for (const [k, v] of Object.entries(r.lightConfigs)) q.lightConfigs[k.toUpperCase()] = normalizeLightConfig(v);
  }
  if (typeof r.audioPath === 'string' && r.audioPath !== '') q.audioPath = r.audioPath;
  else delete q.audioPath;
  if (isGenre(r.genre)) q.genre = r.genre;
  else delete q.genre;
  return q;
}

// ───────────────────────── Operazioni sui dati QLab (funzioni pure) ─────────────────────────

export function configFor(q: QLabData, fixtureId: string): QLabLightConfig {
  return q.lightConfigs[fixtureId.toUpperCase()] ?? defaultLightConfig();
}

export function withConfig(q: QLabData, fixtureId: string, cfg: QLabLightConfig): QLabData {
  return { ...q, lightConfigs: { ...q.lightConfigs, [fixtureId.toUpperCase()]: cfg } };
}

export function lyricsFor(q: QLabData, markerId: string): string {
  return q.lyrics[markerId.toUpperCase()] ?? '';
}

/** Imposta il testo del marker. Un box vuoto non lascia traccia nel progetto. */
export function withLyrics(q: QLabData, markerId: string, text: string): QLabData {
  const key = markerId.toUpperCase();
  const lyrics = { ...q.lyrics };
  if (text === '') delete lyrics[key];
  else lyrics[key] = text;
  return { ...q, lyrics };
}

/** Un box è «vuoto» (sezione strumentale) anche se contiene solo spazi o a capo. */
export function hasLyrics(q: QLabData, markerId: string): boolean {
  return lyricsFor(q, markerId).trim() !== '';
}

export function withMarkerAdded(q: QLabData, time: number, label?: string, id?: string): { q: QLabData; id: string } {
  const n = q.markers.filter((m) => m.kind === 'manual').length + 1;
  const marker: QLabMarker = { id: id ?? newId(), time: Math.max(time, 0), label: label ?? `Marker ${n}`, kind: 'manual' };
  return { q: { ...q, markers: sortMarkers([...q.markers, marker]) }, id: marker.id };
}

export function withMarkerRemoved(q: QLabData, id: string): QLabData {
  const lyrics = { ...q.lyrics };
  delete lyrics[id.toUpperCase()];
  return { ...q, markers: q.markers.filter((m) => m.id !== id), lyrics };
}

export function withMarkerTime(q: QLabData, id: string, time: number, duration: number): QLabData {
  const i = q.markers.findIndex((m) => m.id === id);
  if (i < 0) return q;
  const t = Math.min(Math.max(time, 0), duration > 0 ? duration : Number.MAX_VALUE);
  if (q.markers[i].time === t) return q;
  const markers = q.markers.map((m) => (m.id === id ? { ...m, time: t } : m));
  return { ...q, markers: sortMarkers(markers) };
}

export function withMarkerLabel(q: QLabData, id: string, label: string): QLabData {
  const i = q.markers.findIndex((m) => m.id === id);
  if (i < 0 || q.markers[i].label === label) return q;
  return { ...q, markers: q.markers.map((m) => (m.id === id ? { ...m, label } : m)) };
}

export interface AutoMarkerSource {
  sections: Array<{ start: number; label: string }>;
  peaks: Array<{ time: number }>;
}

/**
 * Dalla 4.2 i cambi di sezione e i picchi rilevati diventano marker veri, modificabili come quelli manuali.
 * Si importano una sola volta per progetto: se l'utente li cancella, non tornano.
 */
export function withAutoMarkers(q: QLabData, analysis: AutoMarkerSource): QLabData {
  if (q.autoImported) return q;
  const created: QLabMarker[] = [
    ...analysis.sections.map((s): QLabMarker => ({ id: newId(), time: s.start, label: s.label, kind: 'section' })),
    ...analysis.peaks.map((p, i): QLabMarker => ({ id: newId(), time: p.time, label: `Picco ${i + 1}`, kind: 'peak' })),
  ];
  return { ...q, autoImported: true, markers: sortMarkers([...q.markers, ...created]) };
}

/** «Rileva di nuovo»: toglie i marker automatici attuali e li ricrea dall'analisi. */
export function withAutoMarkersRestored(q: QLabData, analysis: AutoMarkerSource): QLabData {
  const removed = q.markers.filter((m) => isAutomaticKind(m.kind));
  let lyrics = q.lyrics;
  if (removed.length > 0) {
    lyrics = { ...q.lyrics };
    for (const m of removed) delete lyrics[m.id.toUpperCase()];
  }
  return withAutoMarkers(
    { ...q, markers: q.markers.filter((m) => !isAutomaticKind(m.kind)), lyrics, autoImported: false },
    analysis,
  );
}

/** «Rimuovi audio»: toglie i marker automatici (quelli personalizzati restano) e azzera il percorso. */
export function withAudioCleared(q: QLabData): QLabData {
  const removed = q.markers.filter((m) => isAutomaticKind(m.kind));
  const lyrics = { ...q.lyrics };
  for (const m of removed) delete lyrics[m.id.toUpperCase()];
  const out: QLabData = { ...q, markers: q.markers.filter((m) => !isAutomaticKind(m.kind)), lyrics, autoImported: false };
  delete out.audioPath;
  return out;
}
