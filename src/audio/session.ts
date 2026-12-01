// Sessione audio della scheda QLab: motore di riproduzione, analisi e orologio. Vive per tutto il tempo in cui il
// progetto è aperto (la scheda QLab resta montata anche quando si guarda la scheda Luci, la musica non si interrompe).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectDoc } from '../model/types';
import { qlabData, setQLab } from '../model/ops';
import { withAudioCleared, withAutoMarkers, withAutoMarkersRestored, withMarkerAdded } from '../model/qlab';
import { newId } from '../model/uuid';
import { backend, errorText } from '../backend';
import { analyzeSamplesAsync, type AudioAnalysis } from './analyzer';
import { Clock } from './clock';
import { baseName, channelsOf, isAudioName } from './decode';
import { AudioEngine, type TransportState } from './engine';

export interface AudioSession {
  clock: Clock;
  /** Nome del file caricato (null = nessuna traccia). */
  name: string | null;
  duration: number;
  analysis: AudioAnalysis | null;
  analyzing: boolean;
  status: string | null;
  transport: TransportState;
  canPlay: boolean;
  importPath: (path: string) => Promise<void>;
  importFile: (file: File) => Promise<void>;
  clear: () => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  stop: () => void;
  /** Salto esplicito dell'audio (righello, marker). */
  seek: (t: number) => void;
  /** Trascinamento della testina: si muove solo la testina; l'audio salta al rilascio con `seek`. */
  scrub: (t: number) => void;
  addMarkerHere: () => string | null;
  restoreAutomaticMarkers: () => void;
  setStatus: (s: string | null) => void;
}

interface Options {
  doc: ProjectDoc;
  /** Cartella del file di progetto (per ritrovare tracce spostate accanto al progetto). */
  projectDir: string | null;
  edit: (fn: (d: ProjectDoc) => ProjectDoc) => void;
}

function joinPath(dir: string, name: string): string {
  return dir.replace(/[\\/]+$/, '') + '/' + name;
}

export function normalizePath(p: string): string {
  return p.replace(/\\/g, '/');
}

export function useAudioSession({ doc, projectDir, edit }: Options): AudioSession {
  const engine = useMemo(() => new AudioEngine(), []);
  const clock = useMemo(() => new Clock(), []);
  const [name, setName] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [analysis, setAnalysis] = useState<AudioAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [transport, setTransport] = useState<TransportState>('stopped');
  const token = useRef(0);
  const scrubbing = useRef(false);
  const analysisRef = useRef<AudioAnalysis | null>(null);
  const clockTimeRef = clock;

  // Orologio a 60 Hz mentre si riproduce (non scrive mai nel documento).
  useEffect(() => {
    if (transport !== 'playing') return;
    let raf = 0;
    const tick = () => {
      if (!scrubbing.current) clock.set(engine.time);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [transport, engine, clock]);

  useEffect(() => {
    const off = engine.onEnded(() => {
      scrubbing.current = false;
      clock.set(0);
      setTransport('stopped');
    });
    return () => {
      off();
    };
  }, [engine, clock]);

  // Chiusura del progetto: ferma e libera l'audio.
  useEffect(() => {
    return () => {
      token.current += 1;
      void engine.dispose();
    };
  }, [engine]);

  const resetTrack = useCallback(() => {
    token.current += 1;
    engine.unload();
    scrubbing.current = false;
    clock.set(0);
    analysisRef.current = null;
    setTransport('stopped');
    setName(null);
    setDuration(0);
    setAnalysis(null);
    setAnalyzing(false);
  }, [engine, clock]);

  /** Decodifica e analizza; `storedPath` (se dato) diventa `qlab.audioPath` del progetto. */
  const loadBytes = useCallback(
    async (bytes: ArrayBuffer, fileName: string, storedPath: string | null) => {
      const my = ++token.current;
      engine.stop();
      scrubbing.current = false;
      clock.set(0);
      setTransport('stopped');
      setStatus(null);
      setAnalysis(null);
      analysisRef.current = null;
      let buffer: AudioBuffer;
      try {
        buffer = await engine.load(bytes, fileName);
      } catch (e) {
        if (my !== token.current) return;
        setName(null);
        setDuration(0);
        setStatus(errorText(e));
        return;
      }
      if (my !== token.current) return;
      setName(fileName);
      setDuration(buffer.duration);
      if (storedPath !== null) {
        edit((d) => setQLab(d, { ...qlabData(d), audioPath: storedPath }));
      }
      setAnalyzing(true);
      try {
        const result = await analyzeSamplesAsync(channelsOf(buffer), buffer.sampleRate);
        if (my !== token.current) return;
        analysisRef.current = result;
        setAnalysis(result);
        setAnalyzing(false);
        edit((d) => {
          const q = qlabData(d);
          const next = withAutoMarkers(q, result);
          return next === q ? d : setQLab(d, next);
        });
      } catch (e) {
        if (my !== token.current) return;
        setAnalyzing(false);
        setStatus(`Analisi non riuscita: ${errorText(e)}`);
      }
    },
    [engine, clock, edit],
  );

  const importPath = useCallback(
    async (path: string) => {
      const fileName = baseName(path);
      if (!isAudioName(fileName)) {
        setStatus('Formato non supportato: scegli un file WAV, MP3, AIFF o M4A.');
        return;
      }
      try {
        const bytes = await backend.readAudio(path);
        await loadBytes(bytes, fileName, normalizePath(path));
      } catch (e) {
        setStatus(`Impossibile leggere la traccia: ${errorText(e)}`);
      }
    },
    [loadBytes],
  );

  const importFile = useCallback(
    async (file: File) => {
      if (!isAudioName(file.name)) {
        setStatus('Formato non supportato: trascina un file WAV, MP3, AIFF o M4A.');
        return;
      }
      try {
        const bytes = await file.arrayBuffer();
        // Un file trascinato non espone il percorso completo: nel progetto resta il solo nome (il file si ritrova
        // se sta nella cartella del progetto).
        await loadBytes(bytes, file.name, file.name);
      } catch (e) {
        setStatus(`Impossibile leggere la traccia: ${errorText(e)}`);
      }
    },
    [loadBytes],
  );

  // Apertura del progetto: ricarica la traccia salvata (anche dalla cartella del progetto, se è stata spostata).
  const initialPath = useRef(doc.qlab?.audioPath);
  useEffect(() => {
    const stored = initialPath.current;
    if (!stored) return;
    let cancelled = false;
    void (async () => {
      const fileName = baseName(stored);
      const candidates = [stored];
      if (projectDir) candidates.push(joinPath(projectDir, fileName));
      for (const c of candidates) {
        if (!/[\\/]/.test(c) && !projectDir) continue; // solo nome e nessuna cartella di riferimento
        try {
          if (await backend.fileExists(c)) {
            const bytes = await backend.readAudio(c);
            if (!cancelled) await loadBytes(bytes, fileName, null);
            return;
          }
        } catch {
          /* prova il prossimo percorso */
        }
      }
      if (!cancelled) setStatus(`Traccia audio non trovata: ${fileName}. Importala di nuovo.`);
    })();
    return () => {
      cancelled = true;
    };
    // Solo all'apertura del progetto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clear = useCallback(() => {
    resetTrack();
    setStatus(null);
    edit((d) => setQLab(d, withAudioCleared(qlabData(d))));
  }, [resetTrack, edit]);

  const play = useCallback(() => {
    if (!engine.loaded) return;
    void engine.play().then(() => {
      if (engine.transport === 'playing') {
        scrubbing.current = false;
        setTransport('playing');
      }
    });
  }, [engine]);

  const pause = useCallback(() => {
    if (engine.transport !== 'playing') return;
    engine.pause();
    clock.set(engine.time);
    setTransport('paused');
  }, [engine, clock]);

  const togglePlay = useCallback(() => {
    if (engine.transport === 'playing') pause();
    else play();
  }, [engine, pause, play]);

  const stop = useCallback(() => {
    engine.stop();
    scrubbing.current = false;
    clock.set(0);
    setTransport('stopped');
  }, [engine, clock]);

  const seek = useCallback(
    (t: number) => {
      scrubbing.current = false;
      const target = Math.min(Math.max(t, 0), engine.duration);
      engine.seek(target);
      clock.set(target);
    },
    [engine, clock],
  );

  const scrub = useCallback(
    (t: number) => {
      scrubbing.current = true;
      clock.set(Math.min(Math.max(t, 0), engine.duration));
    },
    [engine, clock],
  );

  const addMarkerHere = useCallback((): string | null => {
    if (!engine.loaded) return null;
    const t = clockTimeRef.time;
    const id = newId();
    edit((d) => setQLab(d, withMarkerAdded(qlabData(d), t, undefined, id).q));
    return id;
  }, [engine, edit, clockTimeRef]);

  const restoreAutomaticMarkers = useCallback(() => {
    const a = analysisRef.current;
    if (!a) return;
    edit((d) => setQLab(d, withAutoMarkersRestored(qlabData(d), a)));
  }, [edit]);

  return {
    clock,
    name,
    duration,
    analysis,
    analyzing,
    status,
    transport,
    canPlay: name !== null && duration > 0,
    importPath,
    importFile,
    clear,
    play,
    pause,
    togglePlay,
    stop,
    seek,
    scrub,
    addMarkerHere,
    restoreAutomaticMarkers,
    setStatus,
  };
}
