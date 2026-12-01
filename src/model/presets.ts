// Preset di fixture della versione macOS (`FixturePresets.swift`), con gli stessi UUID fissi (…A1 – …A6).

import type { ColorWheelSlot, FixtureProfile, GoboSlot } from './types';
import {
  makeChannel,
  makeGobo,
  makeProfile,
  makeWheelSlot,
  regeneratePixelChannels,
  setBarMotorized,
  setChannelCount,
} from './profile';

export const PRESET_IDS = {
  par: '00000000-0000-0000-0000-0000000000A1',
  mover: '00000000-0000-0000-0000-0000000000A2',
  bar: '00000000-0000-0000-0000-0000000000A3',
  wallWash: '00000000-0000-0000-0000-0000000000A4',
  smoke: '00000000-0000-0000-0000-0000000000A5',
  barMotor: '00000000-0000-0000-0000-0000000000A6',
} as const;

const PRESET_ID_SET = new Set<string>(Object.values(PRESET_IDS));

/** Vero per gli UUID dei preset: non si modificano mai direttamente (la prima modifica ne crea una copia). */
export function isPresetId(id: string): boolean {
  return PRESET_ID_SET.has(id.toUpperCase());
}

/** Ruota colori standard a range da 10 valori DMX. */
export function standardWheel(): ColorWheelSlot[] {
  const items: Array<[number, number, string, string]> = [
    [0, 9, 'Bianco', '#FFFFFF'],
    [10, 19, 'Rosso', '#FF0000'],
    [20, 29, 'Arancione', '#FF7A00'],
    [30, 39, 'Giallo', '#FFE600'],
    [40, 49, 'Verde', '#00D84A'],
    [50, 59, 'Azzurro', '#00B7FF'],
    [60, 69, 'Blu', '#0030FF'],
    [70, 79, 'Viola', '#8A2BE2'],
    [80, 89, 'Magenta', '#FF00B4'],
    [90, 99, 'Rosa', '#FF8FC7'],
  ];
  return items.map(([from, to, name, hex]) => makeWheelSlot(from, to, name, hex));
}

/** Gobo di partenza: solo «Aperto». */
export function defaultGobos(): GoboSlot[] {
  return [makeGobo(0, 9, 'Aperto')];
}

/** PAR LED RGBW a 8 canali. */
export function presetPar(): FixtureProfile {
  return makeProfile({
    id: PRESET_IDS.par,
    modelName: 'PAR LED RGBW 8ch',
    type: 'PAR LED',
    channels: [
      makeChannel('Dimmer', 'dimmer'),
      makeChannel('Rosso', 'red'),
      makeChannel('Verde', 'green'),
      makeChannel('Blu', 'blue'),
      makeChannel('Bianco', 'white'),
      makeChannel('Strobe', 'strobe'),
      makeChannel('Macro colore', 'custom'),
      makeChannel('Velocità auto', 'custom'),
    ],
    panRange: 0,
    tiltRange: 0,
    beamAngle: 35,
    colorMode: 'RGBW',
    strobeMaxHz: 20,
  });
}

/** Testa mobile Beam a 12 canali, pan/tilt 16-bit e ruota colori. */
export function presetMover(): FixtureProfile {
  return makeProfile({
    id: PRESET_IDS.mover,
    modelName: 'Moving Head Beam 12ch',
    type: 'Moving Head Beam',
    channels: [
      makeChannel('Pan', 'pan'),
      makeChannel('Pan Fine', 'panFine'),
      makeChannel('Tilt', 'tilt'),
      makeChannel('Tilt Fine', 'tiltFine'),
      makeChannel('Pan/Tilt Speed', 'panTiltSpeed'),
      makeChannel('Dimmer', 'dimmer'),
      makeChannel('Strobe / Shutter', 'strobe'),
      makeChannel('Color Wheel', 'colorWheel', standardWheel()),
      makeChannel('Gobo', 'gobo'),
      makeChannel('Prisma', 'prism'),
      makeChannel('Focus', 'custom'),
      makeChannel('Controllo', 'custom'),
    ],
    panRange: 540,
    tiltRange: 270,
    beamAngle: 5,
    colorMode: 'Ruota Colori',
    strobeMaxHz: 20,
    gobos: defaultGobos(),
    prismFacets: 8,
    prismMaxRPM: 60,
  });
}

/** Barra LED con 10 pixel RGB indipendenti (30 canali, senza dimmer master). */
export function presetBar(): FixtureProfile {
  const p = makeProfile({
    id: PRESET_IDS.bar,
    modelName: 'Barra LED 10 pixel RGB',
    type: 'Barra LED Multi-Pixel',
    channels: [],
    panRange: 0,
    tiltRange: 0,
    beamAngle: 40,
    pixelConfig: { count: 10, components: ['R', 'G', 'B'], firstChannel: 0 },
  });
  setChannelCount(p, 30);
  regeneratePixelChannels(p);
  return p;
}

/** Wall Wash RGBW a 7 canali (corpo rettangolare, fascio largo). */
export function presetWallWash(): FixtureProfile {
  return makeProfile({
    id: PRESET_IDS.wallWash,
    modelName: 'Wall Wash RGBW 7ch',
    type: 'Wall Wash',
    channels: [
      makeChannel('Dimmer', 'dimmer'),
      makeChannel('Rosso', 'red'),
      makeChannel('Verde', 'green'),
      makeChannel('Blu', 'blue'),
      makeChannel('Bianco', 'white'),
      makeChannel('Strobe', 'strobe'),
      makeChannel('Macro colore', 'custom'),
    ],
    panRange: 0,
    tiltRange: 0,
    beamAngle: 70,
    colorMode: 'RGBW',
    strobeMaxHz: 20,
    bodyShape: 'Rettangolare',
  });
}

/** Macchina del fumo a 1 canale (0 = spenta, 255 = massima emissione). */
export function presetSmoke(): FixtureProfile {
  return makeProfile({
    id: PRESET_IDS.smoke,
    modelName: 'Macchina del Fumo 1ch',
    type: 'Macchina del Fumo',
    channels: [makeChannel('Fumo', 'smoke')],
    panRange: 0,
    tiltRange: 0,
    beamAngle: 0,
  });
}

/** Barra LED motorizzata a 8 pixel RGBW con canale Tilt (33 canali). */
export function presetBarMotor(): FixtureProfile {
  const p = makeProfile({
    id: PRESET_IDS.barMotor,
    modelName: 'Barra LED motorizzata 8 pixel RGBW',
    type: 'Barra LED Multi-Pixel',
    channels: [],
    panRange: 0,
    tiltRange: 180,
    beamAngle: 40,
    pixelConfig: { count: 8, components: ['R', 'G', 'B', 'W'], firstChannel: 0 },
  });
  setChannelCount(p, 32);
  regeneratePixelChannels(p);
  setBarMotorized(p, true);
  return p;
}

export interface PresetEntry {
  key: keyof typeof PRESET_IDS;
  title: string;
  subtitle: string;
  make: () => FixtureProfile;
}

/** Voci del menu «Aggiungi luce». */
export const PRESET_ENTRIES: PresetEntry[] = [
  { key: 'mover', title: 'Beam / Testa mobile', subtitle: '12 canali · pan/tilt, ruota colori, gobo, prisma', make: presetMover },
  { key: 'par', title: 'PAR LED RGBW', subtitle: '8 canali · dimmer, RGBW, strobo', make: presetPar },
  { key: 'bar', title: 'Barra LED multi-pixel RGB', subtitle: '10 pixel · 30 canali', make: presetBar },
  { key: 'barMotor', title: 'Barra LED motorizzata RGBW', subtitle: '8 pixel · 33 canali con tilt', make: presetBarMotor },
  { key: 'wallWash', title: 'Wall Wash RGBW', subtitle: '7 canali · dimmer, RGBW, strobo', make: presetWallWash },
  { key: 'smoke', title: 'Macchina del fumo', subtitle: '1 canale', make: presetSmoke },
];

/** Profilo vuoto per una luce personalizzata (come «Nuovo profilo» di macOS). */
export function blankProfile(): FixtureProfile {
  return makeProfile({
    modelName: 'Nuova fixture',
    type: 'PAR LED',
    channels: [
      makeChannel('Dimmer', 'dimmer'),
      makeChannel('Rosso', 'red'),
      makeChannel('Verde', 'green'),
      makeChannel('Blu', 'blue'),
    ],
    beamAngle: 30,
  });
}
