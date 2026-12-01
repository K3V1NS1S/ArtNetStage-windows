// Forma d'onda interattiva: righello dei secondi (28 px, unico punto di seek), corpo con inviluppo e griglia,
// marker trascinabili, testina e navigatore. Zoom e inizio della finestra arrivano dal contenitore.
//
// Comportamento (come macOS 4.11):
// • righello: click o trascinamento → la testina si muove subito, l'audio salta una volta al rilascio;
// • corpo: rotella / due dita = scorrimento; Ctrl, Alt o Meta + rotella (o pizzico) = zoom; mai seek;
// • marker: trascina per spostare, doppio click per rinominare e cambiare il tempo, Canc/⌫ per eliminare.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { QLabMarker } from '../model/types';
import type { AudioAnalysis } from '../audio/analyzer';
import { useClockTime, type Clock } from '../audio/clock';
import { MARKER_COLORS, formatTime, isAutomaticKind, markerColor, markerKindTitle, parseTime, secondsText } from '../model/qlab';
import { Button, CommitInput, TextInput } from '../ui/widgets';
import { Icon } from '../ui/icons';

/** Altezza del righello dei secondi. */
export const RULER_HEIGHT = 28;

const GRID_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800];

/** Passo del righello e della griglia: il primo con almeno 90 px fra due tacche. */
export function gridStep(span: number, width: number): number {
  if (!(span > 0)) return 1800;
  return GRID_STEPS.find((s) => (s / span) * width >= 90) ?? 1800;
}

function accentOf(el: Element | null): string {
  if (!el) return '#1DE9B6';
  const v = getComputedStyle(el).getPropertyValue('--accent').trim();
  return v || '#1DE9B6';
}

function withAlpha(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return `rgba(29,233,182,${a})`;
  const v = parseInt(m[1], 16);
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
}

/** Canvas ad alta risoluzione che segue la dimensione del contenitore. */
function useCanvasSize(ref: RefObject<HTMLElement | null>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

function prepare(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  const pw = Math.max(Math.round(w * dpr), 1);
  const ph = Math.max(Math.round(h * dpr), 1);
  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

// ───────────────────────── Righello ─────────────────────────

function Ruler({
  duration,
  start,
  span,
  onScrub,
  onSeek,
}: {
  duration: number;
  start: number;
  span: number;
  onScrub: (t: number) => void;
  onSeek: (t: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dragging = useRef(false);
  const { w, h } = useCanvasSize(host);

  useEffect(() => {
    const c = canvas.current;
    if (!c || w < 1 || h < 1) return;
    const ctx = prepare(c, w, h);
    if (!ctx) return;
    const accent = accentOf(c);
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = withAlpha(accent, 0.55);
    ctx.fillRect(0, h - 1, w, 1);
    if (!(duration > 0) || !Number.isFinite(span) || !(span > 0) || !Number.isFinite(start)) return;
    const xOf = (t: number) => ((t - start) / span) * w;
    const step = gridStep(span, w);
    const minor = step / 5;
    if ((minor / span) * w >= 7) {
      ctx.beginPath();
      for (let j = Math.ceil(start / minor); j * minor <= start + span; j++) {
        const x = xOf(j * minor);
        ctx.moveTo(x, h - 6);
        ctx.lineTo(x, h - 1);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.font = '600 10.5px "Cascadia Mono", Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let k = Math.ceil(start / step); k * step <= start + span; k++) {
      const t = k * step;
      const x = xOf(t);
      ctx.moveTo(x, h - 13);
      ctx.lineTo(x, h - 1);
      const label = step < 1 ? formatTime(t) : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
      ctx.fillText(label, x + 4, 9);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }, [w, h, duration, start, span]);

  const timeAt = (clientX: number): number => {
    const r = host.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return 0;
    return Math.min(Math.max(start + ((clientX - r.left) / r.width) * span, 0), duration);
  };

  return (
    <div
      ref={host}
      className="wave-ruler"
      title="Righello dei secondi: click o trascina per spostare la riproduzione"
      style={{ cursor: duration > 0 ? 'pointer' : 'default' }}
      onPointerDown={(e) => {
        if (!(duration > 0) || e.button !== 0) return;
        const a = document.activeElement;
        if (a instanceof HTMLElement && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) a.blur();
        e.currentTarget.setPointerCapture(e.pointerId);
        dragging.current = true;
        onScrub(timeAt(e.clientX));
      }}
      onPointerMove={(e) => {
        if (dragging.current) onScrub(timeAt(e.clientX));
      }}
      onPointerUp={(e) => {
        if (!dragging.current) return;
        dragging.current = false;
        onSeek(timeAt(e.clientX));
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
    >
      <canvas ref={canvas} />
    </div>
  );
}

// ───────────────────────── Corpo: sezioni, griglia, beat, inviluppo ─────────────────────────

function drawBody(
  c: HTMLCanvasElement,
  w: number,
  h: number,
  analysis: AudioAnalysis | null,
  duration: number,
  sectionStarts: number[],
  start: number,
  span: number,
) {
  const ctx = prepare(c, w, h);
  if (!ctx) return;
  if (!(duration > 0) || !Number.isFinite(duration) || !(span > 0) || !Number.isFinite(span) || !Number.isFinite(start)) return;
  const accent = accentOf(c);
  const xOf = (t: number) => ((t - start) / span) * w;
  const mid = h / 2;

  // Bande delle sezioni (derivate dai marker di sezione, quindi seguono le modifiche dell'utente).
  ctx.fillStyle = withAlpha(accent, 0.07);
  sectionStarts.forEach((s0, i) => {
    if (i % 2 !== 0) return;
    const s1 = i + 1 < sectionStarts.length ? sectionStarts[i + 1] : duration;
    const x0 = Math.max(xOf(s0), 0);
    const x1 = Math.min(xOf(s1), w);
    if (x1 > x0) ctx.fillRect(x0, 0, x1 - x0, h);
  });

  // Griglia, allineata alle tacche del righello.
  const step = gridStep(span, w);
  ctx.beginPath();
  for (let k = Math.ceil(start / step); k * step <= start + span; k++) {
    const x = xOf(k * step);
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  const a = analysis;
  if (!a || !(a.hop > 0) || a.envelope.length === 0) return;

  // Beat (solo se abbastanza distanziati).
  if (a.bpm && a.beats.length > 1 && (60 / a.bpm / span) * w >= 4) {
    ctx.beginPath();
    for (const b of a.beats) {
      if (b < start - 1 || b > start + span + 1) continue;
      const x = xOf(b);
      ctx.moveTo(x, h - 6);
      ctx.lineTo(x, h);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 0.75;
    ctx.stroke();
  }

  // Forma d'onda.
  const env = a.envelope;
  const amp = h / 2 - 6;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, accent);
  grad.addColorStop(1, withAlpha(accent, 0.55));
  const samplesPerPixel = span / a.hop / w;
  if (samplesPerPixel >= 1) {
    // Massimo dell'inviluppo per colonna di pixel.
    ctx.beginPath();
    const columns = Math.max(Math.floor(w), 1);
    for (let col = 0; col < columns; col++) {
      const t0 = start + (col / w) * span;
      const t1 = start + ((col + 1) / w) * span;
      const lo = Math.max(Math.floor(t0 / a.hop), 0);
      if (lo >= env.length) break;
      const hi = Math.min(Math.max(Math.floor(t1 / a.hop), lo + 1), env.length);
      let m = 0;
      for (let i = lo; i < hi; i++) if (env[i] > m) m = env[i];
      const half = m * amp;
      ctx.moveTo(col + 0.5, mid - half);
      ctx.lineTo(col + 0.5, mid + half);
    }
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    // Zoom spinto: poche misure per pixel, profilo continuo che le collega.
    const i0 = Math.max(Math.floor(start / a.hop) - 1, 0);
    const i1 = Math.min(Math.ceil((start + span) / a.hop) + 1, env.length - 1);
    if (i1 > i0) {
      ctx.beginPath();
      ctx.moveTo(xOf(i0 * a.hop), mid - env[i0] * amp);
      for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(xOf(i * a.hop), mid - env[i] * amp);
      for (let i = i1; i >= i0; i--) ctx.lineTo(xOf(i * a.hop), mid + env[i] * amp);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }
  }
}

// ───────────────────────── Testina ─────────────────────────

function Playhead({ clock, duration, start, span, width }: { clock: Clock; duration: number; start: number; span: number; width: number }) {
  const t = useClockTime(clock);
  const x = duration > 0 && span > 0 ? ((t - start) / span) * width : -20;
  const visible = x >= -7 && x <= width + 7;
  return (
    <div className="wave-playhead" style={{ transform: `translateX(${x}px)`, opacity: visible ? 1 : 0 }}>
      <i className="wave-playhead-line" />
      <i className="wave-playhead-cap" />
    </div>
  );
}

// ───────────────────────── Marker ─────────────────────────

interface DragState {
  id: string;
  time: number;
}

interface MarkerHandleProps {
  marker: QLabMarker;
  lane: number;
  time: number;
  start: number;
  span: number;
  width: number;
  selected: boolean;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  onDragMove: (id: string, time: number) => void;
  onDragEnd: (commit: boolean) => void;
}

function MarkerHandle({ marker, lane, time, start, span, width, selected, onSelect, onEdit, onDragMove, onDragEnd }: MarkerHandleProps) {
  const color = markerColor(marker.kind);
  const x = ((time - start) / span) * width;
  const press = useRef<{ x: number; moved: boolean; origin: number } | null>(null);
  return (
    <div
      className={`wave-marker${selected ? ' sel' : ''}`}
      style={{ transform: `translateX(${x - 7}px)`, ['--mc' as string]: color }}
      title={`${markerKindTitle(marker.kind)}: trascina per spostare, doppio click per modificare, ⌫ per eliminare`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        const a = document.activeElement;
        if (a instanceof HTMLElement && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) a.blur();
        e.currentTarget.setPointerCapture(e.pointerId);
        press.current = { x: e.clientX, moved: false, origin: marker.time };
        onSelect(marker.id);
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (!p) return;
        if (!p.moved) {
          if (Math.abs(e.clientX - p.x) < 3) return;
          p.moved = true;
        }
        onDragMove(marker.id, p.origin + ((e.clientX - p.x) / Math.max(width, 1)) * span);
      }}
      onPointerUp={() => {
        const p = press.current;
        press.current = null;
        if (p?.moved) onDragEnd(true);
      }}
      onPointerCancel={() => {
        const p = press.current;
        press.current = null;
        if (p?.moved) onDragEnd(false);
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onSelect(marker.id);
        onEdit(marker.id);
      }}
    >
      <i className="wave-marker-line" />
      <span className="wave-marker-label" style={{ top: 6 + lane * 15 }}>
        {marker.label === '' ? '—' : marker.label}
      </span>
    </div>
  );
}

function MarkerEditor({
  marker,
  x,
  width,
  onLabel,
  onTime,
  onDelete,
  onClose,
}: {
  marker: QLabMarker;
  x: number;
  width: number;
  onLabel: (label: string) => void;
  onTime: (t: number) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);
  const left = Math.min(Math.max(x - 130, 4), Math.max(width - 264, 4));
  return (
    <div ref={ref} className="wave-editor" style={{ left }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="row">
        <span className="dot" style={{ background: markerColor(marker.kind) }} />
        <b className="caption-bold">{markerKindTitle(marker.kind)}</b>
      </div>
      <TextInput value={marker.label} placeholder="Etichetta" autoFocus onChange={onLabel} />
      <CommitInput
        mono
        value={formatTime(marker.time)}
        placeholder="MM:SS.cc"
        onCommit={(text) => {
          const t = parseTime(text);
          if (t === null) return false;
          onTime(t);
          return true;
        }}
      />
      <div className="row">
        <Button small danger onClick={onDelete}>
          Elimina
        </Button>
        <span className="spacer" />
        <Button small prominent onClick={onClose}>
          Fine
        </Button>
      </div>
    </div>
  );
}

// ───────────────────────── Pannello completo ─────────────────────────

export interface WaveformProps {
  analysis: AudioAnalysis | null;
  analyzing: boolean;
  duration: number;
  zoom: number;
  start: number;
  markers: QLabMarker[];
  selectedId: string | null;
  markerMode: boolean;
  /** Scheda attiva: rotella e pizzico agiscono solo quando la scheda QLab è in primo piano. */
  enabled: boolean;
  clock: Clock;
  /** Altezza del corpo (righello escluso). */
  bodyHeight: number;
  onSeek: (t: number) => void;
  onScrub: (t: number) => void;
  onZoom: (factor: number, anchor: number) => void;
  onPan: (seconds: number) => void;
  onSelect: (id: string | null) => void;
  onAddMarker: (t: number) => void;
  onMoveMarker: (id: string, t: number) => void;
  onLabelMarker: (id: string, label: string) => void;
  onDeleteMarker: (id: string) => void;
}

export function Waveform(p: WaveformProps) {
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w, h } = useCanvasSize(body);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const span = p.duration > 0 ? p.duration / p.zoom : 1;

  const sectionStarts = p.markers
    .filter((m) => m.kind === 'section')
    .map((m) => m.time)
    .sort((a, b) => a - b)
    .join(',');

  useEffect(() => {
    const c = canvas.current;
    if (!c || w < 1 || h < 1) return;
    const starts = sectionStarts === '' ? [] : sectionStarts.split(',').map(Number);
    drawBody(c, w, h, p.analysis, p.duration, starts, p.start, span);
  }, [w, h, p.analysis, p.duration, p.start, span, sectionStarts]);

  // Rotella, trackpad e pizzico: ascoltatore non passivo (deve poter fermare lo scorrimento della pagina).
  const wheelProps = useRef(p);
  wheelProps.current = p;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const cur = wheelProps.current;
      if (!cur.enabled || !(cur.duration > 0)) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 2) return;
      e.preventDefault();
      const fraction = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.width : 1;
      if (e.ctrlKey || e.metaKey || e.altKey) {
        // Zoom attorno al puntatore (solo vista, mai l'audio). Il pizzico del trackpad arriva come Ctrl+rotella con deltaY piccolo.
        const dy = Math.max(Math.min(e.deltaY * unit, 240), -240);
        const k = Math.abs(dy) < 30 ? 0.012 : 0.0022;
        cur.onZoom(Math.exp(-dy * k), fraction);
      } else {
        const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
        const notch = Math.abs(d) >= 50 ? 0.3 : 1;
        cur.onPan(d * notch * (cur.duration / cur.zoom / rect.width));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const timeAtClientX = useCallback(
    (clientX: number): number => {
      const r = body.current?.getBoundingClientRect();
      if (!r || r.width <= 0) return 0;
      return Math.min(Math.max(p.start + ((clientX - r.left) / r.width) * span, 0), p.duration);
    },
    [p.start, p.duration, span],
  );

  const showMarkers = p.analysis !== null || p.duration > 0;
  const visible = p.markers
    .map((m, i) => ({ m, lane: i % 3 }))
    .filter(({ m }) => {
      if (drag?.id === m.id) return true;
      const x = ((m.time - p.start) / span) * w;
      return x > -80 && x < w + 80;
    });
  const editingMarker = editing ? p.markers.find((m) => m.id === editing) : undefined;

  return (
    <div ref={root} className="wave">
      <Ruler duration={p.duration} start={p.start} span={span} onScrub={p.onScrub} onSeek={p.onSeek} />
      <div
        ref={body}
        className="wave-body"
        style={{ height: p.bodyHeight }}
        onClick={(e) => {
          if (!(p.duration > 0)) return;
          if (p.markerMode) p.onAddMarker(timeAtClientX(e.clientX));
          else p.onSelect(null);
        }}
      >
        <canvas ref={canvas} />
        {p.analysis === null && (
          <div className="wave-empty">
            {p.analyzing ? (
              <>
                <span className="spinner" />
                <span className="caption">Analisi in corso…</span>
              </>
            ) : (
              <>
                <Icon name="waveDrop" size={32} className="wave-empty-icon" />
                <b>Drag and drop</b>
                <small>mp3 · wav · m4a · aiff</small>
              </>
            )}
          </div>
        )}
      </div>

      {showMarkers && (
        <div className="wave-markers" style={{ top: RULER_HEIGHT, height: p.bodyHeight }}>
          {visible.map(({ m, lane }) => (
            <MarkerHandle
              key={m.id}
              marker={m}
              lane={lane}
              time={drag?.id === m.id ? drag.time : m.time}
              start={p.start}
              span={span}
              width={w}
              selected={p.selectedId === m.id}
              onSelect={(id) => p.onSelect(id)}
              onEdit={(id) => setEditing(id)}
              onDragMove={(id, t) => setDrag({ id, time: Math.min(Math.max(t, 0), p.duration) })}
              onDragEnd={(commit) => {
                if (commit && drag) p.onMoveMarker(drag.id, drag.time);
                setDrag(null);
              }}
            />
          ))}
          {drag && (
            <span
              className="wave-dragtime"
              style={{ left: Math.min(Math.max(((drag.time - p.start) / span) * w, 70), Math.max(w - 70, 70)) - 55, top: p.bodyHeight - 28 }}
            >
              {`${formatTime(drag.time)}  ·  ${secondsText(drag.time)} s`}
            </span>
          )}
          {editingMarker && (
            <MarkerEditor
              marker={editingMarker}
              x={((editingMarker.time - p.start) / span) * w}
              width={w}
              onLabel={(label) => p.onLabelMarker(editingMarker.id, label)}
              onTime={(t) => p.onMoveMarker(editingMarker.id, t)}
              onDelete={() => {
                setEditing(null);
                p.onDeleteMarker(editingMarker.id);
              }}
              onClose={() => setEditing(null)}
            />
          )}
        </div>
      )}

      <div className="wave-playhead-host" style={{ height: RULER_HEIGHT + p.bodyHeight }}>
        <Playhead clock={p.clock} duration={p.duration} start={p.start} span={span} width={w} />
      </div>
    </div>
  );
}

// ───────────────────────── Navigatore ─────────────────────────

/** La traccia intera in miniatura con il rettangolo della parte visibile, trascinabile. */
export function WaveformNavigator({
  duration,
  markers,
  start,
  span,
  active,
  onMove,
}: {
  duration: number;
  markers: QLabMarker[];
  start: number;
  span: number;
  active: boolean;
  onMove: (start: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const grab = useRef<number | null>(null);
  const d = Math.max(duration, 0.001);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const update = () => setW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const vw = Math.min(Math.max((span / d) * w, 8), w);
  const x0 = Math.min(Math.max((start / d) * w, 0), Math.max(w - vw, 0));
  return (
    <div
      ref={host}
      className="wave-nav"
      style={{ opacity: active ? 1 : 0.45 }}
      title="Parte visibile della traccia: trascina per scorrere"
      onPointerDown={(e) => {
        if (!(duration > 0) || e.button !== 0) return;
        const r = e.currentTarget.getBoundingClientRect();
        const px = e.clientX - r.left;
        grab.current = px >= x0 && px <= x0 + vw ? px - x0 : vw / 2;
        e.currentTarget.setPointerCapture(e.pointerId);
        onMove(((px - grab.current) / Math.max(w, 1)) * d);
      }}
      onPointerMove={(e) => {
        if (grab.current === null) return;
        const r = e.currentTarget.getBoundingClientRect();
        onMove(((e.clientX - r.left - grab.current) / Math.max(w, 1)) * d);
      }}
      onPointerUp={() => {
        grab.current = null;
      }}
      onPointerCancel={() => {
        grab.current = null;
      }}
    >
      {markers.map((m) => (
        <i key={m.id} className="wave-nav-tick" style={{ left: (m.time / d) * w, background: isAutomaticKind(m.kind) ? MARKER_COLORS.automatic : MARKER_COLORS.custom }} />
      ))}
      <i className="wave-nav-view" style={{ width: vw, transform: `translateX(${x0}px)` }} />
    </div>
  );
}
