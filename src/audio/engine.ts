// Motore di riproduzione: un `AudioBufferSourceNode` per ogni avvio. Il tempo si legge dall'orologio dell'AudioContext
// (mai dal contenuto grafico), così lo zoom e lo scorrimento della waveform non influenzano mai la riproduzione.

import { decodeAudio } from './decode';

export type TransportState = 'stopped' | 'playing' | 'paused';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private state: TransportState = 'stopped';
  /** Posizione (s) da cui è partito l'ultimo avvio, oppure la posizione in pausa. */
  private offset = 0;
  /** Valore di `ctx.currentTime` all'ultimo avvio. */
  private startedAt = 0;
  private endedListeners = new Set<() => void>();

  get transport(): TransportState {
    return this.state;
  }

  get duration(): number {
    return this.buffer?.duration ?? 0;
  }

  get loaded(): boolean {
    return this.buffer !== null;
  }

  get audioBuffer(): AudioBuffer | null {
    return this.buffer;
  }

  private context(): AudioContext {
    if (!this.ctx) {
      const Ctor: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.gain = this.ctx.createGain();
      this.gain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  /** Decodifica e carica la traccia (ferma l'eventuale riproduzione). */
  async load(bytes: ArrayBuffer, fileName: string): Promise<AudioBuffer> {
    this.stop();
    const buf = await decodeAudio(this.context(), bytes, fileName);
    this.buffer = buf;
    this.offset = 0;
    return buf;
  }

  unload(): void {
    this.stop();
    this.buffer = null;
  }

  /** Posizione attuale in secondi. */
  get time(): number {
    if (!this.buffer) return 0;
    if (this.state === 'playing' && this.ctx) {
      return Math.min(this.offset + (this.ctx.currentTime - this.startedAt), this.buffer.duration);
    }
    return this.offset;
  }

  private startSource(from: number): void {
    const ctx = this.context();
    if (!this.buffer || !this.gain) return;
    this.dropSource();
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(this.gain);
    src.onended = () => {
      // Fine naturale della traccia (non un `stop()` esplicito: lì `source` è già stato scollegato).
      if (this.source === src) {
        this.source = null;
        this.state = 'stopped';
        this.offset = 0;
        this.endedListeners.forEach((cb) => cb());
      }
    };
    this.offset = from;
    this.startedAt = ctx.currentTime;
    src.start(0, from);
    this.source = src;
  }

  private dropSource(): void {
    if (this.source) {
      const s = this.source;
      this.source = null;
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* già fermo */
      }
      s.disconnect();
    }
  }

  async play(): Promise<void> {
    if (!this.buffer || this.state === 'playing') return;
    const ctx = this.context();
    if (ctx.state === 'suspended') await ctx.resume();
    const from = this.offset >= this.buffer.duration - 0.05 ? 0 : this.offset;
    this.startSource(from);
    this.state = 'playing';
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.offset = this.time;
    this.dropSource();
    this.state = 'paused';
  }

  stop(): void {
    this.dropSource();
    this.offset = 0;
    this.state = 'stopped';
  }

  /** Salto esplicito (click sul righello, su un marker o rilascio della testina). */
  seek(t: number): void {
    if (!this.buffer) return;
    const target = Math.min(Math.max(t, 0), this.buffer.duration);
    if (this.state === 'playing') this.startSource(target);
    else this.offset = target;
  }

  onEnded(cb: () => void): () => void {
    this.endedListeners.add(cb);
    return () => this.endedListeners.delete(cb);
  }

  async dispose(): Promise<void> {
    this.stop();
    this.endedListeners.clear();
    if (this.ctx) {
      try {
        await this.ctx.close();
      } catch {
        /* ignora */
      }
      this.ctx = null;
    }
  }
}
