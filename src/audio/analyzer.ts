// Analisi locale della traccia: inviluppo per la forma d'onda, BPM per autocorrelazione dell'onset, picchi energetici e
// cambi di sezione. Porting di `AudioAnalyzer.swift` (macOS). Tutto in locale: nessun dato lascia il computer.
// I risultati sono euristiche: i marker manuali servono a correggerli.

export interface AudioPeak {
  time: number;
  /** Energia normalizzata (1 = livello tipico dei passaggi più forti). */
  energy: number;
}

export interface AudioSection {
  start: number;
  label: string;
  /** Energia media normalizzata della sezione (0…1.2). */
  level: number;
}

export interface AudioAnalysis {
  duration: number;
  sampleRate: number;
  /** Intervallo fra due valori dell'inviluppo (secondi). */
  hop: number;
  /** Ampiezza di picco per intervallo, normalizzata 0…1: è la forma d'onda mostrata. */
  envelope: Float32Array;
  bpm?: number;
  beats: number[];
  peaks: AudioPeak[];
  sections: AudioSection[];
}

export class AudioAnalyzerError extends Error {}

/** Analizza i campioni (un array per canale). */
export function analyzeSamples(channels: Float32Array[], sampleRate: number): AudioAnalysis {
  const sr = sampleRate;
  const nch = channels.length;
  const length = nch > 0 ? channels[0].length : 0;
  if (!(sr > 0) || nch === 0 || length === 0) throw new AudioAnalyzerError('La traccia audio è vuota o troppo breve.');

  const hop = Math.max(Math.round(sr / 200), 1); // 200 valori al secondo
  const count = Math.floor(length / hop);
  if (count <= 200) throw new AudioAnalyzerError('La traccia audio è vuota o troppo breve.');

  const rms = new Float32Array(count);
  const peak = new Float32Array(count);
  const inv = 1 / nch;
  for (let w = 0; w < count; w++) {
    const base = w * hop;
    let sumSq = 0;
    let mx = 0;
    for (let i = 0; i < hop; i++) {
      let v = 0;
      for (let c = 0; c < nch; c++) v += channels[c][base + i];
      v *= inv;
      sumSq += v * v;
      const a = v < 0 ? -v : v;
      if (a > mx) mx = a;
    }
    rms[w] = Math.sqrt(sumSq / hop);
    peak[w] = mx;
  }

  const hopSec = hop / sr;
  const duration = length / sr;

  let maxPeak = 0;
  for (let i = 0; i < peak.length; i++) if (peak[i] > maxPeak) maxPeak = peak[i];
  const envelope = new Float32Array(peak.length);
  if (maxPeak > 0) {
    const scale = 1 / maxPeak;
    for (let i = 0; i < peak.length; i++) envelope[i] = peak[i] * scale;
  } else {
    envelope.set(peak);
  }

  const rate = 1 / hopSec;
  const tempo = estimateTempo(rms, rate);
  const peaks = findPeaks(rms, rate);
  const sections = findSections(rms, rate, tempo.beats);
  return { duration, sampleRate: sr, hop: hopSec, envelope, bpm: tempo.bpm, beats: tempo.beats, peaks, sections };
}

/** Come `analyzeSamples` ma cede il controllo al browser prima di iniziare (l'interfaccia resta reattiva). */
export async function analyzeSamplesAsync(channels: Float32Array[], sampleRate: number): Promise<AudioAnalysis> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  return analyzeSamples(channels, sampleRate);
}

// ───────────────────────── Tempo ─────────────────────────

function estimateTempo(rms: Float32Array, rate: number): { bpm?: number; beats: number[] } {
  // Forza dell'onset: aumento positivo dell'energia in scala logaritmica.
  const n = rms.length;
  const onset = new Float32Array(n);
  let previous = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.fround(Math.log10(1 + 100 * rms[i]));
    onset[i] = Math.max(v - previous, 0);
    previous = v;
  }
  const minLag = Math.max(Math.trunc((rate * 60) / 200), 2);
  const maxLag = Math.trunc((rate * 60) / 60);
  if (!(n > maxLag * 4 && maxLag > minLag + 2)) return { beats: [] };

  const scores = new Float32Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let d = 0;
    const len = n - lag;
    for (let i = 0; i < len; i++) d += onset[i] * onset[i + lag];
    scores[lag] = d / len;
  }
  // Lieve preferenza per tempi vicini a 120 BPM (evita metà e doppio tempo).
  let bestLag = minLag;
  let bestScore = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * rate) / lag;
    const weight = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120), 2));
    const s = scores[lag] * weight;
    if (s > bestScore) {
      bestScore = s;
      bestLag = lag;
    }
  }
  if (!(bestScore > 0)) return { beats: [] };

  let lagF = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const a = scores[bestLag - 1];
    const b = scores[bestLag];
    const c = scores[bestLag + 1];
    const denom = a - 2 * b + c;
    // L'interpolazione parabolica non sposta mai il lag di più di un campione (protegge dai massimi non propri).
    if (Math.abs(denom) > 1e-12) lagF += Math.min(Math.max((0.5 * (a - c)) / denom, -1), 1);
  }
  let bpm = (60 * rate) / lagF;
  if (!Number.isFinite(bpm) || bpm <= 0) return { beats: [] };
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;

  // Fase della griglia: l'offset che raccoglie più energia d'onset.
  const period = (rate * 60) / bpm;
  const phases = Math.max(Math.trunc(period), 1);
  let bestPhase = 0;
  let bestSum = -1;
  for (let phase = 0; phase < phases; phase++) {
    let sum = 0;
    for (let k = 0; ; k++) {
      const idx = Math.round(phase + k * period);
      if (idx >= n) break;
      sum += onset[idx];
    }
    if (sum > bestSum) {
      bestSum = sum;
      bestPhase = phase;
    }
  }
  const beats: number[] = [];
  for (let k = 0; ; k++) {
    const idx = bestPhase + k * period;
    if (Math.trunc(idx) >= n) break;
    beats.push(idx / rate);
  }
  return { bpm, beats };
}

// ───────────────────────── Energia ─────────────────────────

function movingAverage(x: ArrayLike<number>, window: number): Float32Array {
  const n = x.length;
  const out = new Float32Array(n);
  if (!(window > 1 && n > window)) {
    for (let i = 0; i < n; i++) out[i] = x[i];
    return out;
  }
  const cumulative = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cumulative[i + 1] = cumulative[i] + x[i];
  const half = Math.trunc(window / 2);
  for (let i = 0; i < n; i++) {
    const a = Math.max(i - half, 0);
    const b = Math.min(i + half + 1, n);
    out[i] = (cumulative[b] - cumulative[a]) / (b - a);
  }
  return out;
}

function reference(x: ArrayLike<number>): number {
  const sorted = Array.from(x).sort((a, b) => a - b);
  const ref = sorted[Math.min(Math.trunc(sorted.length * 0.95), sorted.length - 1)];
  return Math.max(ref, 1e-6);
}

function findPeaks(rms: Float32Array, rate: number): AudioPeak[] {
  const smooth = movingAverage(rms, Math.max(Math.trunc(rate * 0.1), 3));
  const ref = reference(smooth);
  const threshold = ref * 0.7;
  const radius = Math.trunc(rate); // un picco per secondo al massimo
  const found: AudioPeak[] = [];
  const step = Math.max(Math.trunc(radius / 8), 1);
  for (let i = 0; i < smooth.length; i += step) {
    const v = smooth[i];
    if (v >= threshold) {
      const a = Math.max(i - radius, 0);
      const b = Math.min(i + radius, smooth.length - 1);
      let isMax = true;
      for (let j = a; j <= b; j++) {
        if (smooth[j] > v || (smooth[j] === v && j < i)) {
          isMax = false;
          break;
        }
      }
      if (isMax) found.push({ time: i / rate, energy: v / ref });
    }
  }
  // Valori vicini candidati più volte: si tiene il più forte entro 1 s.
  const unique: AudioPeak[] = [];
  for (const p of [...found].sort((a, b) => b.energy - a.energy)) {
    if (!unique.some((u) => Math.abs(u.time - p.time) < 1.0)) unique.push(p);
  }
  return unique.slice(0, 60).sort((a, b) => a.time - b.time);
}

interface Run {
  start: number;
  end: number;
  level: number;
}

function findSections(rms: Float32Array, rate: number, beats: number[]): AudioSection[] {
  const binFrames = Math.max(Math.trunc(rate * 0.5), 1);
  const bins: number[] = [];
  for (let i = 0; i < rms.length; ) {
    const end = Math.min(i + binFrames, rms.length);
    let sum = 0;
    for (let k = i; k < end; k++) sum += rms[k];
    bins.push(sum / (end - i));
    i = end;
  }
  if (bins.length < 8) return [];
  const smooth = movingAverage(bins, 5);
  const ref = reference(smooth);
  const norm = Array.from(smooth, (v) => Math.min(v / ref, 1.2));

  const levelOf = (v: number): number => (v < 0.4 ? 0 : v < 0.7 ? 1 : 2);

  // Tratti con livello costante; quelli più corti di 4 s si fondono con il tratto precedente.
  const runs: Run[] = [];
  norm.forEach((v, j) => {
    const l = levelOf(v);
    const last = runs[runs.length - 1];
    if (last && last.level === l) last.end = j + 1;
    else runs.push({ start: j, end: j + 1, level: l });
  });
  const merged: Run[] = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (r.end - r.start < 8 && merged.length > 0) last.end = r.end;
    else if (last && last.level === r.level) last.end = r.end;
    else merged.push({ ...r });
  }
  if (merged.length >= 2 && merged[0].end - merged[0].start < 8) {
    merged[1].start = merged[0].start;
    merged.shift();
  }

  const meanOf = (r: Run): number => {
    let s = 0;
    for (let k = r.start; k < r.end; k++) s += norm[k];
    return s / Math.max(r.end - r.start, 1);
  };

  let strofa = 0;
  let ritornello = 0;
  let brk = 0;
  const sections: AudioSection[] = [];
  merged.forEach((r, n) => {
    const mean = meanOf(r);
    const prevMean = n > 0 ? meanOf(merged[n - 1]) : 0;
    let label: string;
    if (n === 0) {
      label = 'Intro';
    } else if (r.level === 2) {
      ritornello += 1;
      label = mean - prevMean >= 0.4 ? `Ritornello ${ritornello} (drop)` : `Ritornello ${ritornello}`;
    } else if (r.level === 1) {
      strofa += 1;
      label = `Strofa ${strofa}`;
    } else {
      brk += 1;
      label = n === merged.length - 1 ? 'Outro' : brk === 1 ? 'Break' : `Break ${brk}`;
    }
    let start = (r.start * binFrames) / rate;
    let nearest: number | undefined;
    for (const b of beats) if (nearest === undefined || Math.abs(b - start) < Math.abs(nearest - start)) nearest = b;
    if (nearest !== undefined && Math.abs(nearest - start) < 0.3) start = nearest;
    sections.push({ start: n === 0 ? 0 : start, label, level: mean });
  });
  return sections;
}
