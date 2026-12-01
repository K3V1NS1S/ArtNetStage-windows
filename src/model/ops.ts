// Operazioni sul documento di progetto (funzioni pure: restituiscono un nuovo documento).
// Porting della logica di `PatchManager` e della selezione di QLab: catena DMX, conflitti, profili, libreria.

import type { FixtureProfile, FixtureType, MountOrientation, PatchedFixture, ProjectDoc, QLabData } from './types';
import { cloneProfile, syncPixelConfig } from './profile';
import { isPresetId } from './presets';
import { defaultQLab } from './qlab';
import { newId } from './uuid';

function num(v: unknown, def: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

function clampInt(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(Math.trunc(v), lo), hi);
}

// ───────────────────────── Catena DMX ─────────────────────────

export function fixtureEnd(f: PatchedFixture): number {
  return f.startAddress + f.profile.channels.length - 1;
}

/** Primo slot libero dopo `fixture` (se non entra nell'universo passa al successivo). */
export function nextSlot(after: PatchedFixture | undefined, channelCount: number): { universe: number; address: number } {
  let u = after?.universe ?? 0;
  let a = after ? fixtureEnd(after) + 1 : 1;
  if (a + channelCount - 1 > 512) {
    u += 1;
    a = 1;
  }
  return { universe: Math.min(u, 15), address: a };
}

/** Luci in conflitto: indirizzi sovrapposti nello stesso universo oppure fuori dai limiti (512 canali, universi 0–15). */
export function conflictIds(fixtures: PatchedFixture[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < fixtures.length; i++) {
    const a = fixtures[i];
    if (fixtureEnd(a) > 512 || a.universe > 15) out.add(a.id);
    for (let j = i + 1; j < fixtures.length; j++) {
      const b = fixtures[j];
      if (a.universe === b.universe && a.startAddress <= fixtureEnd(b) && b.startAddress <= fixtureEnd(a)) {
        out.add(a.id);
        out.add(b.id);
      }
    }
  }
  return out;
}

function stageNum(doc: ProjectDoc, key: string, def: number): number {
  return num(doc.stage[key], def);
}

/** Posizione iniziale in scena (stessa logica di macOS: serve solo perché il file si apra con luci ordinate). */
function placement(doc: ProjectDoc, type: FixtureType, n: number): { x: number; y: number; z: number; mount: MountOrientation } {
  const width = stageNum(doc, 'width', 12);
  const depth = stageNum(doc, 'depth', 8);
  const trussHeight = stageNum(doc, 'trussHeight', 5);
  const frontZ = 0;
  const backZ = -(depth / 2 - 0.5);
  switch (type) {
    case 'Moving Head Beam':
    case 'Moving Head Spot': {
      const row = Math.floor(n / 4);
      const step = Math.min(3, width / 4);
      return { x: ((n % 4) - 1.5) * step, y: trussHeight - 0.2, z: row === 0 ? frontZ : backZ, mount: 'Su americana / truss' };
    }
    case 'PAR LED': {
      const step = Math.min(1, width / 8);
      return { x: ((n % 7) - 3) * step, y: 0, z: depth / 2 - 1 - Math.floor(n / 7), mount: 'A terra' };
    }
    case 'Barra LED Multi-Pixel': {
      const step = Math.min(3, width / 4);
      return { x: ((n % 3) - 1) * step, y: 0, z: -depth / 2 + 1.5 + Math.floor(n / 3), mount: 'A terra' };
    }
    case 'Wall Wash': {
      const step = Math.min(1.6, width / 6);
      return { x: ((n % 6) - 2.5) * step, y: 0, z: -depth / 2 + 0.8 + Math.floor(n / 6) * 0.6, mount: 'A terra' };
    }
    default: {
      const step = Math.min(2, width / 6);
      return { x: width / 2 - 1 - n * step, y: 0, z: -depth / 2 + 0.7, mount: 'A terra' };
    }
  }
}

function upsertLibrary(library: FixtureProfile[] | undefined, p: FixtureProfile): FixtureProfile[] {
  const lib = library ?? [];
  const i = lib.findIndex((x) => x.id === p.id);
  if (i < 0) return [...lib, p];
  const copy = [...lib];
  copy[i] = p;
  return copy;
}

// ───────────────────────── Aggiungere, duplicare, rimuovere ─────────────────────────

/**
 * Aggiunge una luce con il profilo dato. Il profilo è sempre indipendente: ogni luce ha il suo, così la modifica di
 * una non cambia le altre (anche quando il profilo di partenza è un preset condiviso).
 */
export function addFixture(
  doc: ProjectDoc,
  profile: FixtureProfile,
  universe: number,
  address: number,
): { doc: ProjectDoc; id: string } {
  const own = cloneProfile(profile);
  own.id = newId();
  const sameType = doc.fixtures.filter((f) => f.profile.type === own.type).length;
  const sameName = doc.fixtures.filter((f) => f.profile.modelName === own.modelName).length;
  const pl = placement(doc, own.type, sameType);
  const fixture: PatchedFixture = {
    id: newId(),
    label: `${own.modelName} ${sameName + 1}`,
    profile: own,
    universe: clampInt(universe, 0, 15),
    startAddress: clampInt(address, 1, 512),
    x: pl.x,
    y: pl.y,
    z: pl.z,
    mount: pl.mount,
    yaw: 0,
    staticPan: 0,
    staticTilt: 0,
    invertPan: false,
    invertTilt: false,
  };
  return {
    doc: { ...doc, fixtures: [...doc.fixtures, fixture], library: upsertLibrary(doc.library, own) },
    id: fixture.id,
  };
}

/** «Collega in serie»: primo canale libero dopo l'ultima luce della catena. */
export function addFixtureInSeries(doc: ProjectDoc, profile: FixtureProfile): { doc: ProjectDoc; id: string } {
  const slot = nextSlot(doc.fixtures[doc.fixtures.length - 1], profile.channels.length);
  return addFixture(doc, profile, slot.universe, slot.address);
}

/** Duplica la luce (profilo compreso) in coda alla catena, subito dopo l'ultima. */
export function duplicateFixture(doc: ProjectDoc, id: string): { doc: ProjectDoc; id: string } | null {
  const src = doc.fixtures.find((f) => f.id === id);
  if (!src) return null;
  const profile = cloneProfile(src.profile);
  profile.id = newId();
  const slot = nextSlot(doc.fixtures[doc.fixtures.length - 1], profile.channels.length);
  const copy: PatchedFixture = {
    ...JSON.parse(JSON.stringify(src)),
    id: newId(),
    label: `${src.label} (copia)`,
    profile,
    universe: slot.universe,
    startAddress: slot.address,
    x: src.x + 0.5,
  };
  // Una copia non resta agganciata allo stativo della luce originale.
  delete (copy as unknown as Record<string, unknown>).mountedOn;
  delete (copy as unknown as Record<string, unknown>).mountSlot;

  // Con la luce si copia anche la configurazione QLab (colori, strobo, gobo, prisma, pixel). Gli id degli slot
  // della ruota e dei gobo restano uguali nel profilo clonato, quindi i riferimenti dei passi restano validi.
  let qlab = doc.qlab;
  const srcCfg = qlab?.lightConfigs[src.id.toUpperCase()];
  if (qlab && srcCfg) {
    const cfg = JSON.parse(JSON.stringify(srcCfg)) as typeof srcCfg;
    cfg.colors = cfg.colors.map((c) => ({ ...c, id: newId() }));
    cfg.goboSteps = cfg.goboSteps.map((g) => ({ ...g, id: newId() }));
    cfg.prismSteps = cfg.prismSteps.map((p) => ({ ...p, id: newId() }));
    qlab = { ...qlab, lightConfigs: { ...qlab.lightConfigs, [copy.id.toUpperCase()]: cfg } };
  }
  return {
    doc: { ...doc, fixtures: [...doc.fixtures, copy], library: upsertLibrary(doc.library, profile), ...(qlab ? { qlab } : {}) },
    id: copy.id,
  };
}

export function removeFixture(doc: ProjectDoc, id: string): ProjectDoc {
  const fixtures = doc.fixtures.filter((f) => f.id !== id);
  let qlab = doc.qlab;
  if (qlab && qlab.selected.some((s) => s.toUpperCase() === id.toUpperCase())) {
    qlab = { ...qlab, selected: qlab.selected.filter((s) => s.toUpperCase() !== id.toUpperCase()) };
  }
  return { ...doc, fixtures, ...(qlab ? { qlab } : {}) };
}

export function moveFixture(doc: ProjectDoc, id: string, step: number): ProjectDoc {
  const i = doc.fixtures.findIndex((f) => f.id === id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= doc.fixtures.length) return doc;
  const copy = [...doc.fixtures];
  [copy[i], copy[j]] = [copy[j], copy[i]];
  return { ...doc, fixtures: copy };
}

/** Ricollega una singola luce subito dopo la precedente della catena. */
export function autoPatch(doc: ProjectDoc, id: string): ProjectDoc {
  const i = doc.fixtures.findIndex((f) => f.id === id);
  if (i < 0) return doc;
  const slot = nextSlot(i > 0 ? doc.fixtures[i - 1] : undefined, doc.fixtures[i].profile.channels.length);
  const copy = [...doc.fixtures];
  copy[i] = { ...copy[i], universe: slot.universe, startAddress: slot.address };
  return { ...doc, fixtures: copy };
}

/** Riassegna l'intera catena in sequenza da Universo 0 / canale 1. */
export function repatchChain(doc: ProjectDoc): ProjectDoc {
  const copy: PatchedFixture[] = [];
  let prev: PatchedFixture | undefined;
  for (const f of doc.fixtures) {
    const slot = nextSlot(prev, f.profile.channels.length);
    const next = { ...f, universe: slot.universe, startAddress: slot.address };
    copy.push(next);
    prev = next;
  }
  return { ...doc, fixtures: copy };
}

// ───────────────────────── Modifica di luce e profilo ─────────────────────────

export function updateFixture(doc: ProjectDoc, id: string, patch: Partial<PatchedFixture>): ProjectDoc {
  const i = doc.fixtures.findIndex((f) => f.id === id);
  if (i < 0) return doc;
  const copy = [...doc.fixtures];
  const merged = { ...copy[i], ...patch } as PatchedFixture;
  merged.universe = clampInt(merged.universe, 0, 15);
  merged.startAddress = clampInt(merged.startAddress, 1, 512);
  copy[i] = merged;
  return { ...doc, fixtures: copy };
}

/**
 * Modifica il profilo della luce con `mutate` (che lavora su una copia). Come macOS, il profilo della luce e quello
 * della libreria con lo stesso id coincidono; se il profilo è un preset o è condiviso con altre luci, la prima
 * modifica ne crea una copia indipendente (nuovo UUID) così le altre luci non cambiano.
 */
export function updateProfile(doc: ProjectDoc, fixtureId: string, mutate: (draft: FixtureProfile) => void): ProjectDoc {
  const i = doc.fixtures.findIndex((f) => f.id === fixtureId);
  if (i < 0) return doc;
  const fixture = doc.fixtures[i];
  const draft = cloneProfile(fixture.profile);
  mutate(draft);
  syncPixelConfig(draft);
  // Gli intervalli ottici non si correggono qui (come in macOS): durante la digitazione «Da» può superare «A»;
  // l'editor mostra l'avviso e `normalizeProfile` li riporta in ordine alla riapertura del file.
  if (draft.channels.length === 0) return doc;

  const shared = doc.fixtures.some((f, k) => k !== i && f.profile.id === draft.id);
  if (isPresetId(draft.id) || shared) draft.id = newId();

  const fixtures = [...doc.fixtures];
  fixtures[i] = { ...fixture, profile: draft };
  return { ...doc, fixtures, library: upsertLibrary(doc.library, draft) };
}

/** Un profilo non più usato da nessuna luce può uscire dalla libreria quando la copia indipendente lo sostituisce. */
export function pruneUnusedLibrary(doc: ProjectDoc): ProjectDoc {
  if (!doc.library) return doc;
  const used = new Set(doc.fixtures.map((f) => f.profile.id));
  const library = doc.library.filter((p) => used.has(p.id));
  return library.length === doc.library.length ? doc : { ...doc, library };
}

// ───────────────────────── Luci coinvolte (QLab) ─────────────────────────

export function qlabData(doc: ProjectDoc): QLabData {
  return doc.qlab ?? defaultQLab();
}

export function setQLab(doc: ProjectDoc, q: QLabData): ProjectDoc {
  return { ...doc, qlab: q };
}

export function isInvolved(doc: ProjectDoc, id: string): boolean {
  return qlabData(doc).selected.some((s) => s.toUpperCase() === id.toUpperCase());
}

/** Seleziona/deseleziona una luce mantenendo l'ordine della catena (come macOS). */
export function setInvolved(doc: ProjectDoc, id: string, on: boolean): ProjectDoc {
  const q = qlabData(doc);
  const key = id.toUpperCase();
  if (on && !q.selected.some((s) => s.toUpperCase() === key)) {
    const order = doc.fixtures.map((f) => f.id.toUpperCase());
    const selected = [...q.selected, key].sort((a, b) => Math.max(order.indexOf(a), 0) - Math.max(order.indexOf(b), 0));
    return setQLab(doc, { ...q, selected });
  }
  if (!on) return setQLab(doc, { ...q, selected: q.selected.filter((s) => s.toUpperCase() !== key) });
  return doc;
}

/** Luci coinvolte, nell'ordine della catena. */
export function involvedFixtures(doc: ProjectDoc): PatchedFixture[] {
  const sel = new Set(qlabData(doc).selected.map((s) => s.toUpperCase()));
  return doc.fixtures.filter((f) => sel.has(f.id.toUpperCase()));
}
