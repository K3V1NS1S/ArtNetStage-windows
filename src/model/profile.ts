// Profilo fixture: porting fedele dei metodi di `FixtureProfile` (Swift) e dei suoi decoder tolleranti.
// Le funzioni `mutating` di Swift diventano funzioni che modificano il profilo passato (una copia di lavoro).

import type {
  BodyShape,
  ChannelDefinition,
  ChannelRole,
  ColorMode,
  ColorWheelSlot,
  FixtureProfile,
  FixtureType,
  GoboSlot,
  PixelComponent,
  PixelConfig,
} from './types';
import { BODY_SHAPES, COLOR_MODES, FIXTURE_TYPES } from './types';
import { idOrNew, newId } from './uuid';

// ───────────────────────── Ruoli dei canali ─────────────────────────

export const ROLE_INFO: Record<ChannelRole, { short: string; label: string }> = {
  dimmer: { short: 'Dimmer', label: 'Dimmer (intensità master)' },
  red: { short: 'Rosso', label: 'Rosso' },
  green: { short: 'Verde', label: 'Verde' },
  blue: { short: 'Blu', label: 'Blu' },
  white: { short: 'Bianco', label: 'Bianco' },
  colorWheel: { short: 'Color Wheel', label: 'Color Wheel' },
  pan: { short: 'Pan', label: 'Pan (8-bit / coarse)' },
  panFine: { short: 'Pan Fine', label: 'Pan Fine (16-bit)' },
  tilt: { short: 'Tilt', label: 'Tilt (8-bit / coarse)' },
  tiltFine: { short: 'Tilt Fine', label: 'Tilt Fine (16-bit)' },
  panTiltSpeed: { short: 'Pan/Tilt Speed', label: 'Pan/Tilt Speed' },
  strobe: { short: 'Strobo', label: 'Strobe / Shutter' },
  gobo: { short: 'Gobo', label: 'Gobo (maschere personalizzate)' },
  prism: { short: 'Prisma', label: 'Prisma radiale' },
  prismRotation: { short: 'Prisma rot.', label: 'Prisma — rotazione' },
  macro: { short: 'Macro', label: 'Macro / Auto' },
  reset: { short: 'Reset', label: 'Reset / Controllo' },
  pixelRed: { short: 'Pixel R', label: 'Pixel Rosso' },
  pixelGreen: { short: 'Pixel G', label: 'Pixel Verde' },
  pixelBlue: { short: 'Pixel B', label: 'Pixel Blu' },
  pixelWhite: { short: 'Pixel W', label: 'Pixel Bianco' },
  pixel: { short: 'Pixel', label: 'Multi-Pixel RGB/RGBW (vecchio)' },
  smoke: { short: 'Fumo', label: 'Fumo (attivazione / intensità)' },
  custom: { short: 'Custom', label: 'Custom / Non usato' },
};

export const ALL_ROLES = Object.keys(ROLE_INFO) as ChannelRole[];

/** Ruoli proposti nel menu (`pixel` esiste solo per aprire i file vecchi). */
export const SELECTABLE_ROLES: ChannelRole[] = ALL_ROLES.filter((r) => r !== 'pixel');

export function isPixelRole(r: ChannelRole): boolean {
  return r === 'pixelRed' || r === 'pixelGreen' || r === 'pixelBlue' || r === 'pixelWhite' || r === 'pixel';
}

export function isMover(t: FixtureType): boolean {
  return t === 'Moving Head Beam' || t === 'Moving Head Spot';
}

export function isWash(t: FixtureType): boolean {
  return t === 'PAR LED' || t === 'Wall Wash';
}

export function emitsLight(t: FixtureType): boolean {
  return t !== 'Macchina del Fumo';
}

// ───────────────────────── Utilità numeriche ─────────────────────────

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

function finiteOr(v: unknown, def: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

function intOr(v: unknown, def: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : def;
}

function strOr(v: unknown, def: string): string {
  return typeof v === 'string' ? v : def;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

// ───────────────────────── Costruzione ─────────────────────────

export function makeChannel(name: string, role: ChannelRole, wheelSlots: ColorWheelSlot[] = []): ChannelDefinition {
  return { id: newId(), name, role, wheelSlots };
}

export function makeWheelSlot(from: number, to: number, name: string, colorHex: string): ColorWheelSlot {
  return { id: newId(), from, to, name, colorHex };
}

export function makeGobo(from: number, to: number, name: string): GoboSlot {
  return { id: newId(), from, to, name, revision: newId() };
}

type ProfileInit = Partial<FixtureProfile> & Pick<FixtureProfile, 'modelName' | 'type' | 'channels'>;

/** Profilo completo con i valori predefiniti di Swift. */
export function makeProfile(init: ProfileInit): FixtureProfile {
  const p: FixtureProfile = {
    id: newId(),
    panRange: 540,
    tiltRange: 270,
    beamAngle: 25,
    colorMode: 'RGB',
    strobeMaxHz: 16,
    strobeOffFrom: 0,
    strobeOffTo: 9,
    strobeActiveFrom: 10,
    strobeActiveTo: 255,
    gobos: [],
    prismFacets: 6,
    prismOffFrom: 0,
    prismOffTo: 9,
    prismStaticFrom: 10,
    prismStaticTo: 127,
    prismRotFrom: 128,
    prismRotTo: 255,
    prismMinRPM: 3,
    prismMaxRPM: 60,
    bodyShape: 'Tondo',
    barMotorized: false,
    ...init,
  };
  if (p.pixelConfig === undefined) delete p.pixelConfig;
  return p;
}

export function cloneProfile(p: FixtureProfile): FixtureProfile {
  return JSON.parse(JSON.stringify(p)) as FixtureProfile;
}

// ───────────────────────── Interrogazioni ─────────────────────────

export function hasChannel(p: FixtureProfile, role: ChannelRole): boolean {
  return p.channels.some((c) => c.role === role);
}

export function channelIndex(p: FixtureProfile, role: ChannelRole): number {
  return p.channels.findIndex((c) => c.role === role);
}

/** Pan/Tilt attivi: teste mobili e barre motorizzate (solo tilt). */
export function hasTilt(p: FixtureProfile): boolean {
  return isMover(p.type) || (p.type === 'Barra LED Multi-Pixel' && p.barMotorized);
}

export interface PixelChannels {
  r?: number;
  g?: number;
  b?: number;
  w?: number;
}

/**
 * LED della barra nell'ordine in cui compaiono i canali. Usa i ruoli Pixel Rosso/Verde/Blu/Bianco; se non ce ne
 * sono, una barra con più canali Rosso/Verde/Blu/Bianco li tratta come pixel in sequenza (da 1 a N).
 */
export function pixelLayout(p: FixtureProfile): PixelChannels[] {
  const indices = (role: ChannelRole): number[] => {
    const out: number[] = [];
    p.channels.forEach((c, i) => {
      if (c.role === role) out.push(i);
    });
    return out;
  };
  let r = indices('pixelRed');
  let g = indices('pixelGreen');
  let b = indices('pixelBlue');
  let w = indices('pixelWhite');
  if (r.length === 0 && g.length === 0 && b.length === 0 && w.length === 0) {
    if (p.type !== 'Barra LED Multi-Pixel') return [];
    r = indices('red');
    g = indices('green');
    b = indices('blue');
    w = indices('white');
    if (Math.max(r.length, g.length, b.length) <= 1) return [];
  }
  const n = Math.max(r.length, g.length, b.length, w.length);
  const out: PixelChannels[] = [];
  for (let i = 0; i < n; i++) {
    const px: PixelChannels = {};
    if (i < r.length) px.r = r[i];
    if (i < g.length) px.g = g[i];
    if (i < b.length) px.b = b[i];
    if (i < w.length) px.w = w[i];
    out.push(px);
  }
  return out;
}

/** Il colore si sceglie sulla ruota colori (altrimenti con miscelazione RGB/RGBW). */
export function qlabUsesColorWheel(p: FixtureProfile): boolean {
  if (!hasChannel(p, 'colorWheel')) return false;
  const mixes = hasChannel(p, 'red') || hasChannel(p, 'green') || hasChannel(p, 'blue') || pixelLayout(p).length > 1;
  return p.colorMode === 'Ruota Colori' || !mixes;
}

export function qlabHasColor(p: FixtureProfile): boolean {
  return (
    qlabUsesColorWheel(p) ||
    hasChannel(p, 'red') ||
    hasChannel(p, 'green') ||
    hasChannel(p, 'blue') ||
    pixelLayout(p).length > 0
  );
}

export function endAddress(startAddress: number, p: FixtureProfile): number {
  return startAddress + p.channels.length - 1;
}

// ───────────────────────── Modifiche (su una copia di lavoro) ─────────────────────────

export function setChannelCount(p: FixtureProfile, newCount: number): void {
  const n = clamp(Math.trunc(newCount), 1, 512);
  if (n > p.channels.length) {
    for (let i = p.channels.length; i < n; i++) p.channels.push(makeChannel(`CH ${i + 1}`, 'custom'));
  } else if (n < p.channels.length) {
    p.channels.length = n;
  }
}

function roleForComponent(c: PixelComponent): ChannelRole {
  switch (c) {
    case 'R':
      return 'pixelRed';
    case 'G':
      return 'pixelGreen';
    case 'B':
      return 'pixelBlue';
    default:
      return 'pixelWhite';
  }
}

/** Assegna i ruoli Pixel R/G/B/W ai canali occupati dai pixel e li rinomina. */
export function regeneratePixelChannels(p: FixtureProfile): void {
  const pc = p.pixelConfig;
  if (!pc) return;
  const stride = pc.components.length;
  const needed = pc.firstChannel + pc.count * stride;
  if (needed > p.channels.length) setChannelCount(p, needed);
  p.channels.forEach((c, i) => {
    if (isPixelRole(c.role)) {
      c.role = 'custom';
      c.name = `CH ${i + 1}`;
    }
  });
  for (let px = 0; px < pc.count; px++) {
    pc.components.forEach((comp, k) => {
      const idx = pc.firstChannel + px * stride + k;
      if (idx >= p.channels.length) return;
      p.channels[idx].role = roleForComponent(comp);
      p.channels[idx].name = `Pixel ${px + 1} ${comp}`;
    });
  }
}

/** Dopo una riduzione dei pixel toglie i canali «vuoti» in coda, riportando i ruoli a Custom. */
export function trimTrailingPixelChannels(p: FixtureProfile): void {
  const pc = p.pixelConfig;
  if (!pc) return;
  const needed = pc.firstChannel + pc.count * pc.components.length;
  while (p.channels.length > needed) {
    const last = p.channels[p.channels.length - 1];
    if (last.role === 'custom' && last.name.startsWith('CH ')) p.channels.pop();
    else break;
  }
}

/** Conta dei pixel con ridimensionamento dei canali (mantiene l'ordine dei componenti). */
export function setPixelCount(p: FixtureProfile, n: number): void {
  const pc = p.pixelConfig;
  if (!pc) return;
  pc.count = clamp(Math.trunc(n), 1, 170);
  regeneratePixelChannels(p);
  trimTrailingPixelChannels(p);
}

/** Passa le barre LED da RGB a RGBW e viceversa. */
export function setPixelWhite(p: FixtureProfile, on: boolean): void {
  const pc = p.pixelConfig;
  if (!pc) return;
  pc.components = on ? ['R', 'G', 'B', 'W'] : ['R', 'G', 'B'];
  p.colorMode = on ? 'RGBW' : 'RGB';
  regeneratePixelChannels(p);
}

export function setPixelOrder(p: FixtureProfile, components: PixelComponent[]): void {
  if (!p.pixelConfig) return;
  p.pixelConfig.components = [...components];
  regeneratePixelChannels(p);
}

export function setPixelFirstChannel(p: FixtureProfile, firstChannel: number): void {
  if (!p.pixelConfig) return;
  p.pixelConfig.firstChannel = Math.max(0, Math.trunc(firstChannel));
  regeneratePixelChannels(p);
}

export function enablePixels(p: FixtureProfile, on: boolean): void {
  if (on) {
    p.pixelConfig = { count: 10, components: ['R', 'G', 'B'], firstChannel: 0 };
    regeneratePixelChannels(p);
  } else {
    delete p.pixelConfig;
  }
}

/** Tiene allineata la descrizione dei pixel (numero di LED, RGB/RGBW, primo canale) ai canali presenti. */
export function syncPixelConfig(p: FixtureProfile): void {
  const pc = p.pixelConfig;
  if (!pc) return;
  const layout = pixelLayout(p);
  if (layout.length > 0) pc.count = clamp(layout.length, 1, 170);
  const hasWhite = layout.some((px) => px.w !== undefined);
  if (layout.length > 0) {
    if (hasWhite && !pc.components.includes('W')) {
      pc.components = ['R', 'G', 'B', 'W'];
      p.colorMode = 'RGBW';
    }
    if (!hasWhite && pc.components.includes('W')) {
      pc.components = ['R', 'G', 'B'];
      p.colorMode = 'RGB';
    }
  }
  const first = p.channels.findIndex((c) => isPixelRole(c.role));
  if (first >= 0) pc.firstChannel = first;
}

/** Attiva o disattiva la motorizzazione della barra: aggiunge/toglie il canale Tilt in testa. */
export function setBarMotorized(p: FixtureProfile, on: boolean): void {
  if (p.type !== 'Barra LED Multi-Pixel') return;
  p.barMotorized = on;
  if (on) {
    if (!hasChannel(p, 'tilt')) {
      p.channels.unshift(makeChannel('Tilt', 'tilt'));
      if (p.pixelConfig) p.pixelConfig.firstChannel += 1;
    }
    if (p.tiltRange < 45 || p.tiltRange > 360) p.tiltRange = 180;
    if (p.tiltRange === 270) p.tiltRange = 180;
  } else {
    let removedBeforePixels = 0;
    const first = p.pixelConfig?.firstChannel ?? 0;
    for (let i = p.channels.length - 1; i >= 0; i--) {
      const r = p.channels[i].role;
      if (r === 'tilt' || r === 'tiltFine') {
        if (i < first) removedBeforePixels += 1;
        p.channels.splice(i, 1);
      }
    }
    if (p.pixelConfig) p.pixelConfig.firstChannel = Math.max(0, p.pixelConfig.firstChannel - removedBeforePixels);
  }
  regeneratePixelChannels(p);
}

/** Aggiunge `count` canali in coda (massimo 512 in tutto). */
export function addChannels(p: FixtureProfile, count = 1, role: ChannelRole = 'custom'): void {
  for (let i = 0; i < Math.max(count, 0) && p.channels.length < 512; i++) {
    p.channels.push(makeChannel(role === 'custom' ? `CH ${p.channels.length + 1}` : ROLE_INFO[role].short, role));
  }
  syncPixelConfig(p);
}

/** Duplica l'ultimo canale (utile per le barre multi-pixel). */
export function duplicateLastChannel(p: FixtureProfile): void {
  const last = p.channels[p.channels.length - 1];
  if (!last || p.channels.length >= 512) return;
  const copy: ChannelDefinition = { ...last, id: newId(), wheelSlots: last.wheelSlots.map((s) => ({ ...s })) };
  delete copy.qlabParam;
  p.channels.push(copy);
  syncPixelConfig(p);
}

/** Aggiunge un LED completo in coda: 3 (RGB) o 4 (RGBW) canali pixel. */
export function addPixelLED(p: FixtureProfile, white: boolean): void {
  addChannels(p, 1, 'pixelRed');
  addChannels(p, 1, 'pixelGreen');
  addChannels(p, 1, 'pixelBlue');
  if (white) addChannels(p, 1, 'pixelWhite');
}

/** Rimuove un canale; gli offset dei successivi scalano da soli. Mai sotto 1 canale. */
export function removeChannel(p: FixtureProfile, id: string): void {
  if (p.channels.length <= 1) return;
  const i = p.channels.findIndex((c) => c.id === id);
  if (i < 0) return;
  p.channels.splice(i, 1);
  syncPixelConfig(p);
}

/** Sposta il canale `id` prima del canale `target` (null = in fondo). */
export function moveChannel(p: FixtureProfile, id: string, target: string | null): void {
  const from = p.channels.findIndex((c) => c.id === id);
  if (from < 0 || id === target) return;
  const [moving] = p.channels.splice(from, 1);
  const to = target === null ? -1 : p.channels.findIndex((c) => c.id === target);
  if (to >= 0) p.channels.splice(to, 0, moving);
  else p.channels.push(moving);
  syncPixelConfig(p);
}

/** Sposta di una posizione (-1 = su, +1 = giù). */
export function nudgeChannel(p: FixtureProfile, id: string, step: number): void {
  const i = p.channels.findIndex((c) => c.id === id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= p.channels.length) return;
  const tmp = p.channels[i];
  p.channels[i] = p.channels[j];
  p.channels[j] = tmp;
  syncPixelConfig(p);
}

export function setRole(p: FixtureProfile, id: string, role: ChannelRole): void {
  const i = p.channels.findIndex((c) => c.id === id);
  if (i < 0 || p.channels[i].role === role) return;
  // Un nome «automatico» (vuoto, «CH n» o il nome breve del vecchio ruolo) segue il nuovo ruolo; uno personalizzato resta.
  const old = p.channels[i];
  const name = old.name.trim();
  const isDefaultName =
    name === '' || name === ROLE_INFO[old.role].short || name.startsWith('CH ') || name.startsWith('Pixel ');
  old.role = role;
  if (isDefaultName) old.name = role === 'custom' ? `CH ${i + 1}` : ROLE_INFO[role].short;
  syncPixelConfig(p);
}

/** File ≤ 3.0: il vecchio ruolo «Multi-Pixel» diventa Pixel Rosso/Verde/Blu/Bianco secondo la posizione nel blocco. */
export function migrateLegacyPixelChannels(p: FixtureProfile): void {
  if (!p.channels.some((c) => c.role === 'pixel')) return;
  const pc = p.pixelConfig;
  if (!pc) {
    for (const c of p.channels) if (c.role === 'pixel') c.role = 'custom';
    return;
  }
  const stride = Math.max(pc.components.length, 1);
  p.channels.forEach((c, i) => {
    if (c.role !== 'pixel') return;
    const k = Math.max(i - pc.firstChannel, 0) % stride;
    c.role = roleForComponent(k < pc.components.length ? pc.components[k] : 'R');
  });
}

/** Riporta i parametri ottici in intervalli sensati (file modificati a mano, valori fuori scala). */
export function sanitizeOptics(p: FixtureProfile): void {
  const dmx = (v: number) => clamp(Math.trunc(v), 0, 255);
  if (!Number.isFinite(p.strobeMaxHz)) p.strobeMaxHz = 16;
  p.strobeMaxHz = clamp(p.strobeMaxHz, 0.5, 60);
  p.strobeOffFrom = dmx(p.strobeOffFrom);
  p.strobeOffTo = clamp(p.strobeOffTo, p.strobeOffFrom, 255);
  p.strobeActiveFrom = dmx(p.strobeActiveFrom);
  p.strobeActiveTo = clamp(p.strobeActiveTo, p.strobeActiveFrom, 255);
  p.prismFacets = clamp(Math.trunc(p.prismFacets), 2, 24);
  p.prismOffFrom = dmx(p.prismOffFrom);
  p.prismOffTo = Math.max(dmx(p.prismOffTo), p.prismOffFrom);
  p.prismStaticFrom = dmx(p.prismStaticFrom);
  p.prismStaticTo = Math.max(dmx(p.prismStaticTo), p.prismStaticFrom);
  p.prismRotFrom = dmx(p.prismRotFrom);
  p.prismRotTo = Math.max(dmx(p.prismRotTo), p.prismRotFrom);
  if (!Number.isFinite(p.prismMaxRPM)) p.prismMaxRPM = 60;
  p.prismMaxRPM = clamp(p.prismMaxRPM, 1, 600);
  if (!Number.isFinite(p.prismMinRPM)) p.prismMinRPM = 3;
  p.prismMinRPM = clamp(p.prismMinRPM, 0.5, p.prismMaxRPM);
  for (const g of p.gobos) {
    g.from = dmx(g.from);
    g.to = clamp(Math.trunc(g.to), g.from, 255);
  }
}

// ───────────────────────── Lettura tollerante (come i decoder Swift) ─────────────────────────

function normalizeWheelSlot(raw: unknown): ColorWheelSlot | null {
  if (!isObject(raw)) return null;
  return {
    ...raw,
    id: idOrNew(raw.id),
    from: intOr(raw.from, 0),
    to: intOr(raw.to, 0),
    name: strOr(raw.name, ''),
    colorHex: strOr(raw.colorHex, '#FFFFFF'),
  } as ColorWheelSlot;
}

function normalizeChannel(raw: unknown): ChannelDefinition | null {
  if (!isObject(raw)) return null;
  const role = typeof raw.role === 'string' && (ALL_ROLES as string[]).includes(raw.role) ? (raw.role as ChannelRole) : 'custom';
  const slots = Array.isArray(raw.wheelSlots)
    ? raw.wheelSlots.map(normalizeWheelSlot).filter((s): s is ColorWheelSlot => s !== null)
    : [];
  const ch: ChannelDefinition = {
    ...raw,
    id: idOrNew(raw.id),
    name: strOr(raw.name, ''),
    role,
    wheelSlots: slots,
  } as ChannelDefinition;
  if (typeof raw.qlabParam !== 'string') delete ch.qlabParam;
  return ch;
}

function normalizeGobo(raw: unknown): GoboSlot | null {
  if (!isObject(raw)) return null;
  const g: GoboSlot = {
    ...raw,
    id: idOrNew(raw.id),
    from: intOr(raw.from, 0),
    to: intOr(raw.to, 0),
    name: strOr(raw.name, ''),
    revision: idOrNew(raw.revision),
  } as GoboSlot;
  if (typeof raw.imageData !== 'string') delete g.imageData;
  if (typeof raw.sourceName !== 'string') delete g.sourceName;
  return g;
}

function normalizePixelConfig(raw: unknown): PixelConfig | undefined {
  if (!isObject(raw)) return undefined;
  const comps = Array.isArray(raw.components)
    ? (raw.components.filter((c) => c === 'R' || c === 'G' || c === 'B' || c === 'W') as PixelComponent[])
    : [];
  return {
    ...raw,
    count: intOr(raw.count, 10),
    components: comps.length > 0 ? comps : ['R', 'G', 'B'],
    firstChannel: intOr(raw.firstChannel, 0),
  } as PixelConfig;
}

/**
 * Profilo letto da un file: ogni chiave mancante prende il valore predefinito di Swift, le chiavi sconosciute si
 * conservano. File 1.1 (senza `colorMode`) e 1.2/1.3 (prisma con soglia singola) si convertono come nell'app macOS.
 */
export function normalizeProfile(raw: unknown): FixtureProfile {
  const src: Record<string, unknown> = isObject(raw) ? raw : {};
  const channels = Array.isArray(src.channels)
    ? src.channels.map(normalizeChannel).filter((c): c is ChannelDefinition => c !== null)
    : [];
  if (channels.length === 0) channels.push(makeChannel('CH 1', 'custom'));
  const type: FixtureType = FIXTURE_TYPES.includes(src.type as FixtureType) ? (src.type as FixtureType) : 'PAR LED';

  let colorMode: ColorMode;
  if (COLOR_MODES.includes(src.colorMode as ColorMode)) {
    colorMode = src.colorMode as ColorMode;
  } else {
    const roles = new Set(channels.map((c) => c.role));
    if (roles.has('red') || roles.has('green') || roles.has('blue')) colorMode = roles.has('white') ? 'RGBW' : 'RGB';
    else if (roles.has('colorWheel')) colorMode = 'Ruota Colori';
    else colorMode = 'RGB';
  }

  const p = {
    ...src,
    id: idOrNew(src.id),
    modelName: strOr(src.modelName, 'Fixture'),
    type,
    channels,
    panRange: finiteOr(src.panRange, 540),
    tiltRange: finiteOr(src.tiltRange, 270),
    beamAngle: finiteOr(src.beamAngle, 25),
    colorMode,
    strobeMaxHz: finiteOr(src.strobeMaxHz, 16),
    strobeOffFrom: intOr(src.strobeOffFrom, 0),
    strobeOffTo: intOr(src.strobeOffTo, 9),
    strobeActiveFrom: intOr(src.strobeActiveFrom, 10),
    strobeActiveTo: intOr(src.strobeActiveTo, 255),
    gobos: Array.isArray(src.gobos) ? src.gobos.map(normalizeGobo).filter((g): g is GoboSlot => g !== null) : [],
    prismFacets: intOr(src.prismFacets, 6),
    prismMaxRPM: finiteOr(src.prismMaxRPM, 60),
    bodyShape: BODY_SHAPES.includes(src.bodyShape as BodyShape) ? (src.bodyShape as BodyShape) : 'Tondo',
    barMotorized: typeof src.barMotorized === 'boolean' ? src.barMotorized : false,
  } as FixtureProfile & Record<string, unknown>;

  const pc = normalizePixelConfig(src.pixelConfig);
  if (pc) p.pixelConfig = pc;
  else delete p.pixelConfig;

  if ('prismStaticFrom' in src) {
    p.prismOffFrom = intOr(src.prismOffFrom, 0);
    p.prismOffTo = intOr(src.prismOffTo, 9);
    p.prismStaticFrom = intOr(src.prismStaticFrom, 10);
    p.prismStaticTo = intOr(src.prismStaticTo, 127);
    p.prismRotFrom = intOr(src.prismRotFrom, 128);
    p.prismRotTo = intOr(src.prismRotTo, 255);
    p.prismMinRPM = finiteOr(src.prismMinRPM, 3);
  } else {
    // File 1.2 / 1.3: «inserito da» + soglia di rotazione → tre intervalli equivalenti.
    const inFrom = clamp(intOr(src.prismInFrom, 1), 0, 255);
    const thr = clamp(intOr(src.prismRotateThreshold, 128), 0, 255);
    p.prismOffFrom = 0;
    p.prismOffTo = Math.max(inFrom - 1, 0);
    p.prismStaticFrom = Math.max(inFrom, 1);
    p.prismStaticTo = Math.max(thr, p.prismStaticFrom);
    p.prismRotFrom = Math.min(p.prismStaticTo + 1, 255);
    p.prismRotTo = 255;
    p.prismMinRPM = 1;
  }
  delete p.prismInFrom;
  delete p.prismRotateThreshold;

  migrateLegacyPixelChannels(p);
  sanitizeOptics(p);
  return p;
}
