// Tipi del progetto `.artnetstage` (formato 3), allineati ai modelli Swift della versione macOS 4.11.
// I valori delle enumerazioni sono i `rawValue` esatti di Swift: vanno scritti identici nel file.
//
// Le chiavi che l'app non gestisce (palco, oggetti 3D, camera, rete…) non compaiono qui: restano nell'oggetto JSON
// letto dal file e vengono riscritte tali e quali (ogni modifica crea nuovi oggetti con lo spread degli esistenti).

// ───────────────────────── Fixture ─────────────────────────

export type FixtureType =
  | 'Moving Head Beam'
  | 'Moving Head Spot'
  | 'PAR LED'
  | 'Barra LED Multi-Pixel'
  | 'Wall Wash'
  | 'Macchina del Fumo';

export const FIXTURE_TYPES: FixtureType[] = [
  'Moving Head Beam',
  'Moving Head Spot',
  'PAR LED',
  'Barra LED Multi-Pixel',
  'Wall Wash',
  'Macchina del Fumo',
];

export type BodyShape = 'Tondo' | 'Rettangolare';
export const BODY_SHAPES: BodyShape[] = ['Tondo', 'Rettangolare'];

export type ColorMode = 'Ruota Colori' | 'RGB' | 'RGBW';
export const COLOR_MODES: ColorMode[] = ['Ruota Colori', 'RGB', 'RGBW'];

export type MountOrientation = 'A terra' | 'Su americana / truss' | 'Verticale (laterale)';
export const MOUNTS: MountOrientation[] = ['A terra', 'Su americana / truss', 'Verticale (laterale)'];

export type PixelComponent = 'R' | 'G' | 'B' | 'W';

export type ChannelRole =
  | 'dimmer'
  | 'red'
  | 'green'
  | 'blue'
  | 'white'
  | 'colorWheel'
  | 'pan'
  | 'panFine'
  | 'tilt'
  | 'tiltFine'
  | 'panTiltSpeed'
  | 'strobe'
  | 'gobo'
  | 'prism'
  | 'prismRotation'
  | 'macro'
  | 'reset'
  | 'pixelRed'
  | 'pixelGreen'
  | 'pixelBlue'
  | 'pixelWhite'
  | 'pixel'
  | 'smoke'
  | 'custom';

export interface ColorWheelSlot {
  id: string;
  from: number;
  to: number;
  name: string;
  colorHex: string;
}

export interface ChannelDefinition {
  id: string;
  name: string;
  role: ChannelRole;
  wheelSlots: ColorWheelSlot[];
  /** Nome del parametro in QLab (es. `Beam12CH.1pan`). Assente se non mappato. */
  qlabParam?: string;
}

export interface GoboSlot {
  id: string;
  from: number;
  to: number;
  name: string;
  /** PNG in base64 (lo scrive la versione macOS); l'app lo conserva e lo mostra in miniatura. */
  imageData?: string;
  revision: string;
  sourceName?: string;
}

export interface PixelConfig {
  count: number;
  components: PixelComponent[];
  /** Indice (0-based) del primo canale dei pixel. */
  firstChannel: number;
}

export interface FixtureProfile {
  id: string;
  modelName: string;
  type: FixtureType;
  channels: ChannelDefinition[];
  panRange: number;
  tiltRange: number;
  beamAngle: number;
  pixelConfig?: PixelConfig;
  colorMode: ColorMode;
  strobeMaxHz: number;
  strobeOffFrom: number;
  strobeOffTo: number;
  strobeActiveFrom: number;
  strobeActiveTo: number;
  gobos: GoboSlot[];
  prismFacets: number;
  prismOffFrom: number;
  prismOffTo: number;
  prismStaticFrom: number;
  prismStaticTo: number;
  prismRotFrom: number;
  prismRotTo: number;
  prismMinRPM: number;
  prismMaxRPM: number;
  bodyShape: BodyShape;
  barMotorized: boolean;
}

export interface PatchedFixture {
  id: string;
  label: string;
  profile: FixtureProfile;
  universe: number;
  startAddress: number;
  x: number;
  y: number;
  z: number;
  mount: MountOrientation;
  yaw: number;
  staticPan: number;
  staticTilt: number;
  invertPan: boolean;
  invertTilt: boolean;
}

// ───────────────────────── QLab ─────────────────────────

export type MarkerKind = 'manual' | 'section' | 'peak';

export interface QLabMarker {
  id: string;
  time: number;
  label: string;
  kind: MarkerKind;
}

export type QLabGenre =
  | 'Pop / Dance'
  | 'Rock / Hard Rock'
  | 'Funk / Nu-Jazz'
  | 'Blues / Soul'
  | 'Elettronica / House / Techno'
  | 'Ballad / Acustico'
  | 'Reggaeton / Latin'
  | 'Altro / Personalizzato';

export type QLabTransitionStyle = 'Netto' | 'Morbido';

export type QLabStrobeDivision = '1/1' | '1/2' | '1/4' | '1/8' | '1/16' | '1/32' | 'Random';

export type QLabPixelState = 'Sempre Acceso' | 'Alternato (Acceso/Spento)' | 'Spento';

export interface QLabColorStep {
  id: string;
  hex: string;
  slotID?: string;
  markerID?: string;
}

export interface QLabGoboStep {
  id: string;
  slotID: string;
  markerID?: string;
}

export interface QLabPrismStep {
  id: string;
  rotating: boolean;
  speed: number;
  markerID?: string;
}

export interface QLabLightConfig {
  colors: QLabColorStep[];
  transition: QLabTransitionStyle;
  strobePresent: boolean;
  strobeDivision: QLabStrobeDivision;
  goboPresent: boolean;
  goboSteps: QLabGoboStep[];
  prismPresent: boolean;
  prismSteps: QLabPrismStep[];
  pixelStates: QLabPixelState[];
}

export interface QLabData {
  audioPath?: string;
  markers: QLabMarker[];
  /** UUID delle luci coinvolte. */
  selected: string[];
  hints: Record<string, string>;
  positions: Record<string, string>;
  genre?: QLabGenre;
  customGenre: string;
  autoImported: boolean;
  lightConfigs: Record<string, QLabLightConfig>;
  /** Testo per marker (chiave = UUID del marker). */
  lyrics: Record<string, string>;
  teleprompterStage: string;
  teleprompterFontSize: number;
}

// ───────────────────────── Progetto ─────────────────────────

export interface ProjectDoc {
  format: number;
  appVersion: string;
  savedAt: string;
  net: number;
  subNet: number;
  stage: Record<string, unknown>;
  fixtures: PatchedFixture[];
  objects: unknown[];
  library?: FixtureProfile[];
  qlab?: QLabData;
  /** Chiavi non gestite dall'app (nodeName, camera, ambientLevel, beamMaster, spotLevel, …): conservate. */
  [extra: string]: unknown;
}
