// Sezione A · Traccia audio, forma d'onda e marker.
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { useProject } from '../context';
import { qlabData, setQLab } from '../model/ops';
import {
  CUSTOM_GENRE,
  GENRES,
  formatTime,
  isAutomaticKind,
  isGenre,
  markerColor,
  markerKindTitle,
  parseTime,
  secondsText,
} from '../model/qlab';
import type { QLabGenre, QLabMarker } from '../model/types';
import { AUDIO_EXTENSIONS } from '../audio/decode';
import { useClockTime } from '../audio/clock';
import { errorText } from '../backend';
import { Button, Caption, Card, CommitInput, IconButton, Segmented, Select, Slider, Switch, TextInput } from '../ui/widgets';
import { Icon } from '../ui/icons';
import { RULER_HEIGHT, Waveform, WaveformNavigator } from './Waveform';

/** Zoom massimo: finestra minima di 0,4 s. */
const MIN_SPAN = 0.4;

export interface MarkerActions {
  add: (time: number) => void;
  move: (id: string, time: number) => void;
  label: (id: string, label: string) => void;
  remove: (id: string) => void;
}

type MarkerFilter = 'all' | 'auto' | 'custom';

function ClockLabel({ duration }: { duration: number }) {
  const { audio } = useProject();
  const t = useClockTime(audio.clock);
  return <span className="mono clock-label">{`${formatTime(t)} / ${formatTime(duration)}`}</span>;
}

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes('Files');
}

function bodyHeightFor(windowHeight: number): number {
  return Math.max(240, Math.round(windowHeight * 0.3));
}

export function AudioBox({ selectedId, onSelect, actions }: { selectedId: string | null; onSelect: (id: string | null) => void; actions: MarkerActions }) {
  const { doc, edit, audio, active } = useProject();
  const q = qlabData(doc);
  const duration = audio.duration;
  const [markerMode, setMarkerMode] = useState(false);
  const [view, setView] = useState({ zoom: 1, start: 0 });
  const [filter, setFilter] = useState<MarkerFilter>('all');
  const [dropping, setDropping] = useState(false);
  const depth = useRef(0);
  const [bodyHeight, setBodyHeight] = useState(() => bodyHeightFor(window.innerHeight));

  useEffect(() => {
    const onResize = () => setBodyHeight(bodyHeightFor(window.innerHeight));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Nuova traccia: vista intera.
  useEffect(() => {
    setView({ zoom: 1, start: 0 });
  }, [duration]);

  const maxZoom = Math.max(duration / MIN_SPAN, 1);
  const spanOf = useCallback((z: number) => (duration > 0 ? duration / z : 1), [duration]);
  const clampStart = useCallback((s: number, z: number) => Math.min(Math.max(s, 0), Math.max(duration - spanOf(z), 0)), [duration, spanOf]);
  const span = spanOf(view.zoom);

  /** `anchor` = posizione orizzontale (0…1) che resta ferma durante lo zoom. */
  const zoomBy = useCallback(
    (factor: number, anchor: number) => {
      if (!(duration > 0) || !Number.isFinite(factor) || factor <= 0) return;
      setView((v) => {
        const oldSpan = spanOf(v.zoom);
        const anchorTime = v.start + anchor * oldSpan;
        const z = Math.min(Math.max(v.zoom * factor, 1), maxZoom);
        return { zoom: z, start: clampStart(anchorTime - anchor * spanOf(z), z) };
      });
    },
    [duration, maxZoom, spanOf, clampStart],
  );

  const pan = useCallback(
    (seconds: number) => {
      if (!Number.isFinite(seconds)) return;
      setView((v) => (v.zoom > 1.001 ? { ...v, start: clampStart(v.start + seconds, v.zoom) } : v));
    },
    [clampStart],
  );

  const reveal = (t: number) => {
    if (view.zoom <= 1.001) return;
    if (t < view.start || t > view.start + span) setView((v) => ({ ...v, start: clampStart(t - span / 2, v.zoom) }));
  };

  const importDialog = async () => {
    try {
      const sel = await open({
        title: 'Importa traccia audio',
        multiple: false,
        directory: false,
        filters: [{ name: 'Audio (WAV, MP3, AIFF, M4A)', extensions: [...AUDIO_EXTENSIONS] }],
      });
      if (typeof sel === 'string') await audio.importPath(sel);
    } catch (e) {
      audio.setStatus(`Impossibile aprire la traccia: ${errorText(e)}`);
    }
  };

  const setGenre = (value: string) =>
    edit((d) => {
      const cur = qlabData(d);
      const next = { ...cur };
      if (isGenre(value)) next.genre = value as QLabGenre;
      else delete next.genre;
      return setQLab(d, next);
    });
  const setCustomGenre = (text: string) => edit((d) => setQLab(d, { ...qlabData(d), customGenre: text }));

  const markers = q.markers;
  const rows = markers.filter((m) => (filter === 'all' ? true : filter === 'auto' ? isAutomaticKind(m.kind) : !isAutomaticKind(m.kind)));
  const autoCount = markers.filter((m) => isAutomaticKind(m.kind)).length;
  const a = audio.analysis;
  const zoomLabel = duration > 0 ? `×${view.zoom.toFixed(1)} · ${span >= 10 ? span.toFixed(0) : span.toFixed(2)} s visibili` : '—';

  return (
    <div
      className={`drop-host${dropping ? ' dropping' : ''}`}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        depth.current += 1;
        setDropping(true);
      }}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e) => {
        if (!hasFiles(e)) return;
        depth.current = Math.max(depth.current - 1, 0);
        if (depth.current === 0) setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setDropping(false);
        const f = e.dataTransfer.files[0];
        if (f) void audio.importFile(f);
      }}
    >
      <Card title="A · Traccia audio, forma d'onda e marker" icon="wave">
        <div className="stack">
          <div className="row wrap">
            <Button icon="importFile" onClick={() => void importDialog()}>
              Importa traccia…
            </Button>
            {audio.name !== null && (
              <Button
                icon="xCircle"
                title="Ferma la riproduzione, svuota analisi e waveform e toglie i marker automatici (i personalizzati restano)"
                onClick={audio.clear}
              >
                Rimuovi audio
              </Button>
            )}
            {audio.analyzing && (
              <>
                <span className="spinner" />
                <span className="caption">Analisi in corso…</span>
              </>
            )}
          </div>

          <div className="row wrap meta-row">
            {audio.name !== null ? (
              <b className="file-name" title={audio.name}>
                {audio.name}
              </b>
            ) : (
              <span className="caption grow">Formati: WAV, MP3, AIFF, M4A: importa o trascina il file qui. L'analisi avviene tutta in locale.</span>
            )}
            <span className="spacer" />
            <span className="caption-bold">Genere</span>
            <Select
              value={q.genre ?? ''}
              width={230}
              title="Il genere entra nel pacchetto per l'IA: guida velocità dei movimenti, cambi colore, stacchi e strobo"
              options={[{ value: '', label: 'Non indicato' }, ...GENRES.map((g) => ({ value: g.id as string, label: g.id }))]}
              onChange={setGenre}
            />
          </div>
          {q.genre === CUSTOM_GENRE && (
            <TextInput
              value={q.customGenre}
              placeholder="Descrivi il genere (es. Swing, Metal sinfonico, Cumbia…)"
              onChange={setCustomGenre}
            />
          )}
          {audio.status && <Caption warn>{audio.status}</Caption>}

          <div className="row wrap">
            <Button
              icon={audio.transport === 'playing' ? 'pause' : 'play'}
              prominent
              disabled={!audio.canPlay}
              title={audio.transport === 'playing' ? 'Pausa (Spazio)' : 'Play: riproduce la base musicale (Spazio)'}
              onClick={audio.togglePlay}
            >
              {audio.transport === 'playing' ? 'Pausa' : 'Play'}
            </Button>
            <Button icon="stop" disabled={audio.transport === 'stopped'} title="Stop: testina a 00:00.00" onClick={audio.stop}>
              Stop
            </Button>
            <Button
              icon="pin"
              disabled={!audio.canPlay}
              title="Aggiunge un marker personalizzato alla posizione della testina (anche durante l'ascolto)"
              onClick={() => {
                const id = audio.addMarkerHere();
                if (id) onSelect(id);
              }}
            >
              Marker qui
            </Button>
            <span className="spacer" />
            <ClockLabel duration={duration} />
          </div>

          <div className="row wrap zoom-row">
            <IconButton icon="zoomOut" title="Zoom indietro" disabled={view.zoom <= 1.001} onClick={() => zoomBy(1 / 1.6, 0.5)} />
            <Slider
              value={maxZoom > 1 ? Math.log(view.zoom) / Math.log(maxZoom) : 0}
              min={0}
              max={1}
              step={0.001}
              width={220}
              disabled={!(duration > 0)}
              onChange={(v) => zoomBy(Math.pow(maxZoom, Math.min(Math.max(v, 0), 1)) / view.zoom, 0.5)}
            />
            <IconButton icon="zoomIn" title="Zoom avanti" disabled={view.zoom >= maxZoom - 0.001} onClick={() => zoomBy(1.6, 0.5)} />
            <span className="mono caption">{zoomLabel}</span>
            <Button small disabled={view.zoom <= 1.001} title="Vista intera della traccia" onClick={() => setView({ zoom: 1, start: 0 })}>
              1×
            </Button>
            <Button
              small
              icon="scope"
              disabled={view.zoom <= 1.001 || !(duration > 0)}
              title="Porta una volta la vista sulla testina; non segue la riproduzione"
              onClick={() => setView((v) => ({ ...v, start: clampStart(audio.clock.time - spanOf(v.zoom) / 2, v.zoom) }))}
            >
              Centra playhead
            </Button>
          </div>

          <Waveform
            analysis={a}
            analyzing={audio.analyzing}
            duration={duration}
            zoom={view.zoom}
            start={view.start}
            markers={markers}
            selectedId={selectedId}
            markerMode={markerMode}
            enabled={active}
            clock={audio.clock}
            bodyHeight={bodyHeight}
            onSeek={audio.seek}
            onScrub={audio.scrub}
            onZoom={zoomBy}
            onPan={pan}
            onSelect={onSelect}
            onAddMarker={actions.add}
            onMoveMarker={actions.move}
            onLabelMarker={actions.label}
            onDeleteMarker={actions.remove}
          />

          {duration > 0 && (
            <WaveformNavigator
              duration={duration}
              markers={markers}
              start={view.start}
              span={span}
              active={view.zoom > 1.001}
              onMove={(s) => setView((v) => ({ ...v, start: clampStart(s, v.zoom) }))}
            />
          )}

          <div className="row">
            <Switch checked={markerMode} onChange={setMarkerMode} label="Click sulla forma d'onda = nuovo marker" />
          </div>
          <Caption>
            {markerMode
              ? 'Modalità marker: ogni click aggiunge un marker personalizzato al punto cliccato.'
              : "Click o trascinamento sul righello dei secondi: sposta la testina. Rotellina / due dita: scorre a destra e sinistra · Ctrl o Alt + rotellina, o pizzico: zoom · trascina un marker per spostarlo · click su un marker lo seleziona (⌫ / Canc lo elimina) · doppio click: rinomina e modifica il tempo. Spazio: Play / Pausa."}
          </Caption>

          {a && (
            <div className="stack">
              <div className="stats">
                <Stat title="Durata" value={formatTime(a.duration)} />
                <Stat title="BPM stimato" value={a.bpm ? a.bpm.toFixed(1) : '—'} />
                <Stat title="Beat" value={String(a.beats.length)} />
                <Stat title="Marker auto" value={String(autoCount)} />
                <Stat title="Personalizzati" value={String(markers.length - autoCount)} />
              </div>
              <div className="row">
                <Button
                  small
                  icon="refresh"
                  title="Ricrea i marker automatici (sezioni e picchi) dall'analisi: elimina quelli automatici attuali, anche modificati. I personalizzati restano."
                  onClick={audio.restoreAutomaticMarkers}
                >
                  Rileva di nuovo
                </Button>
              </div>
            </div>
          )}

          <div className="stack">
            <div className="row wrap">
              <b className="caption-bold">{`Marker (${markers.length})`}</b>
              <span className="legend">
                <i style={{ background: '#00D9FF' }} />
                automatici
              </span>
              <span className="legend">
                <i style={{ background: '#FFBF00' }} />
                personalizzati
              </span>
              <span className="spacer" />
              <Segmented<MarkerFilter>
                small
                value={filter}
                options={[
                  { value: 'all', label: 'Tutti' },
                  { value: 'auto', label: 'Automatici' },
                  { value: 'custom', label: 'Personalizzati' },
                ]}
                onChange={setFilter}
              />
            </div>
            {rows.length === 0 ? (
              <Caption>Nessun marker. Aggiungine durante l'ascolto, con «Marker qui», o cliccando sulla forma d'onda in modalità marker.</Caption>
            ) : (
              <div className="marker-list">
                {rows.map((m) => (
                  <MarkerRow
                    key={m.id}
                    marker={m}
                    selected={selectedId === m.id}
                    onSelect={() => onSelect(m.id)}
                    onGo={() => {
                      onSelect(m.id);
                      audio.seek(m.time);
                      reveal(m.time);
                    }}
                    actions={actions}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>
      {dropping && (
        <div className="drop-overlay">
          <span>
            <Icon name="waveDrop" size={18} /> Rilascia qui la traccia audio
          </span>
        </div>
      )}
    </div>
  );
}

function Stat({ title, value }: { title: string; value: string }) {
  return (
    <div className="stat">
      <small>{title}</small>
      <b className="mono">{value}</b>
    </div>
  );
}

function MarkerRow({
  marker,
  selected,
  onSelect,
  onGo,
  actions,
}: {
  marker: QLabMarker;
  selected: boolean;
  onSelect: () => void;
  onGo: () => void;
  actions: MarkerActions;
}) {
  const color = markerColor(marker.kind);
  return (
    <div className={`marker-row${selected ? ' sel' : ''}`} style={{ ['--mc' as string]: color }} onClick={onSelect}>
      <IconButton icon="chevronRight" title="Vai al marker (lo seleziona)" onClick={onGo} />
      <span className="dot" style={{ background: color }} title={markerKindTitle(marker.kind)} />
      <CommitInput
        mono
        width={96}
        value={formatTime(marker.time)}
        placeholder="MM:SS.cc"
        onCommit={(text) => {
          const t = parseTime(text);
          if (t === null) return false;
          actions.move(marker.id, t);
          return true;
        }}
      />
      <TextInput className="grow" value={marker.label} placeholder="Etichetta (es. Assolo, Ritornello 1)" onChange={(v) => actions.label(marker.id, v)} />
      <span className="mono caption marker-secs">{`${secondsText(marker.time)} s`}</span>
      <IconButton icon="trash" danger title="Elimina marker" onClick={() => actions.remove(marker.id)} />
    </div>
  );
}

export { RULER_HEIGHT };
