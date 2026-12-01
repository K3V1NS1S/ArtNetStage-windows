// Sezioni ottiche del profilo: colore del fascio / ruota colori, strobo, gobo, prisma, multi-pixel, macchina del fumo.
import { useRef, useState } from 'react';
import type { ColorWheelSlot, FixtureProfile, GoboSlot, PixelComponent } from '../model/types';
import {
  enablePixels,
  hasChannel,
  makeGobo,
  makeWheelSlot,
  pixelLayout,
  regeneratePixelChannels,
  setChannelCount,
  setPixelCount,
  setPixelFirstChannel,
  setPixelOrder,
  setPixelWhite,
} from '../model/profile';
import { standardWheel } from '../model/presets';
import { newId } from '../model/uuid';
import { Button, Caption, Card, ColorSwatch, NumField, Segmented, Select, Switch, TextInput } from '../ui/widgets';

export type Mutate = (fn: (draft: FixtureProfile) => void) => void;

interface BoxProps {
  profile: FixtureProfile;
  mutate: Mutate;
}

// ───────────────────────── Colore del fascio ─────────────────────────

export function ColorModeBox({ profile, mutate }: BoxProps) {
  const isWash = profile.type === 'PAR LED' || profile.type === 'Wall Wash';
  const modes = isWash ? (['RGB', 'RGBW'] as const) : (['Ruota Colori', 'RGB', 'RGBW'] as const);
  const mode = isWash && profile.colorMode === 'Ruota Colori' ? 'RGBW' : profile.colorMode;
  const wheel = profile.channels.find((c) => c.role === 'colorWheel');

  const assignWheel = () =>
    mutate((p) => {
      let idx = p.channels.findIndex((c) => c.role === 'custom');
      if (idx < 0) {
        setChannelCount(p, p.channels.length + 1);
        idx = p.channels.length - 1;
      }
      const ch = p.channels[idx];
      ch.role = 'colorWheel';
      ch.name = 'Color Wheel';
      if (ch.wheelSlots.length === 0) ch.wheelSlots = standardWheel();
    });

  const setWheelSlots = (slots: ColorWheelSlot[]) =>
    mutate((p) => {
      const w = p.channels.find((c) => c.role === 'colorWheel');
      if (w) w.wheelSlots = slots;
    });

  const roles: Array<[string, 'red' | 'green' | 'blue' | 'white']> =
    mode === 'RGBW'
      ? [['Rosso', 'red'], ['Verde', 'green'], ['Blu', 'blue'], ['Bianco', 'white']]
      : [['Rosso', 'red'], ['Verde', 'green'], ['Blu', 'blue']];

  return (
    <Card title="Colore del fascio" icon="palette">
      <Segmented
        value={mode}
        options={modes.map((m) => ({ value: m, label: m }))}
        onChange={(m) => mutate((p) => { p.colorMode = m; })}
      />
      {mode === 'Ruota Colori' ? (
        wheel ? (
          <WheelEditor slots={wheel.wheelSlots} onChange={setWheelSlots} />
        ) : (
          <div className="stack">
            <Caption warn>Nessun canale ha il ruolo «Color Wheel»: il fascio resta bianco.</Caption>
            <div className="row">
              <Button small onClick={assignWheel}>
                Assegna Color Wheel al primo canale libero
              </Button>
            </div>
          </div>
        )
      ) : (
        <div className="stack">
          <Caption>Il colore cambia subito, in modo diretto, seguendo i valori dei canali.</Caption>
          <div className="row wrap">
            {roles.map(([name, role]) => {
              const i = profile.channels.findIndex((c) => c.role === role);
              return i >= 0 ? (
                <span key={role} className="caption">{`${name}: CH ${i + 1}`}</span>
              ) : (
                <span key={role} className="caption warn">{`${name}: non assegnato`}</span>
              );
            })}
          </div>
          {!profile.channels.some((c) => c.role === 'red' || c.role === 'green' || c.role === 'blue') && (
            <Caption warn>Nessun canale Rosso/Verde/Blu: il fascio resta bianco. Assegna i ruoli nella mappatura canali.</Caption>
          )}
        </div>
      )}
    </Card>
  );
}

function hasOverlap(items: Array<{ from: number; to: number }>): boolean {
  const s = [...items].sort((a, b) => a.from - b.from);
  for (let i = 1; i < s.length; i++) if (s[i].from <= s[i - 1].to) return true;
  return false;
}

export function WheelEditor({ slots, onChange }: { slots: ColorWheelSlot[]; onChange: (s: ColorWheelSlot[]) => void }) {
  const ordered = [...slots].sort((a, b) => a.from - b.from);
  const update = (id: string, patch: Partial<ColorWheelSlot>) => onChange(slots.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  return (
    <div className="stack">
      <Caption>
        Intervalli DMX (0–255) → colore. L'ordine sulla ruota segue i valori DMX crescenti: passando a uno slot non adiacente la luce attraversa e mostra
        brevemente i colori intermedi, come una ruota fisica.
      </Caption>
      {slots.length > 0 && (
        <div className="wheel-strip" title="Ordine degli slot lungo la ruota">
          {ordered.map((s) => (
            <div key={s.id} className="wheel-cell">
              <span style={{ background: s.colorHex }} />
              <small>{s.from}</small>
            </div>
          ))}
        </div>
      )}
      {slots.map((s) => (
        <div key={s.id} className="row range-row">
          <NumField
            value={s.from}
            min={0}
            max={255}
            width={56}
            onChange={(v) => update(s.id, { from: v, to: Math.max(s.to, v) })}
            title="Da"
          />
          <span>–</span>
          <NumField value={s.to} min={s.from} max={255} width={56} onChange={(v) => update(s.id, { to: v })} title="A" />
          <TextInput value={s.name} placeholder="Nome" onChange={(v) => update(s.id, { name: v })} className="grow" />
          <input
            type="color"
            className="colorpick"
            value={/^#[0-9a-fA-F]{6}$/.test(s.colorHex) ? s.colorHex : '#ffffff'}
            onChange={(e) => update(s.id, { colorHex: e.target.value.toUpperCase() })}
            title="Colore dello slot"
          />
          <Button small danger icon="minus" title="Rimuovi lo slot" onClick={() => onChange(slots.filter((x) => x.id !== s.id))} />
        </div>
      ))}
      <div className="row">
        <Button
          small
          onClick={() => {
            const start = Math.min((slots.reduce((m, s) => Math.max(m, s.to), -1)) + 1, 255);
            onChange([...slots, makeWheelSlot(start, Math.min(start + 9, 255), 'Colore', '#FFFFFF')]);
          }}
        >
          Aggiungi range
        </Button>
        <Button small onClick={() => onChange(standardWheel())}>
          Ruota standard
        </Button>
        <Button small onClick={() => onChange([])}>
          Svuota
        </Button>
      </div>
      {hasOverlap(slots) && <Caption warn>Alcuni intervalli si sovrappongono: vale il primo che contiene il valore DMX.</Caption>}
    </div>
  );
}

// ───────────────────────── Strobo ─────────────────────────

function RangeRow({ title, from, to, onFrom, onTo }: { title: string; from: number; to: number; onFrom: (v: number) => void; onTo: (v: number) => void }) {
  return (
    <div className="row">
      <span className="range-title">{title}</span>
      <span className="caption">Da</span>
      <NumField value={from} min={0} max={255} width={60} onChange={onFrom} />
      <span className="caption">A</span>
      <NumField value={to} min={0} max={255} width={60} onChange={onTo} />
    </div>
  );
}

export function StrobeBox({ profile, mutate }: BoxProps) {
  const invalid = profile.strobeOffFrom > profile.strobeOffTo || profile.strobeActiveFrom > profile.strobeActiveTo;
  const overlaps = Math.max(profile.strobeOffFrom, profile.strobeActiveFrom) <= Math.min(profile.strobeOffTo, profile.strobeActiveTo);
  return (
    <Card title="Strobo" icon="bolt">
      <div className="stack">
        <b className="caption-bold">Intervalli DMX del canale Strobo (0–255)</b>
        <RangeRow
          title="Strobo spento (Open)"
          from={profile.strobeOffFrom}
          to={profile.strobeOffTo}
          onFrom={(v) => mutate((p) => { p.strobeOffFrom = v; })}
          onTo={(v) => mutate((p) => { p.strobeOffTo = v; })}
        />
        <RangeRow
          title="Strobo attivo (Active)"
          from={profile.strobeActiveFrom}
          to={profile.strobeActiveTo}
          onFrom={(v) => mutate((p) => { p.strobeActiveFrom = v; })}
          onTo={(v) => mutate((p) => { p.strobeActiveTo = v; })}
        />
        <div className="row">
          <span>Frequenza massima (fine intervallo attivo)</span>
          <NumField value={profile.strobeMaxHz} min={0.5} max={60} step={0.5} decimals={1} width={72} suffix="Hz" onChange={(v) => mutate((p) => { p.strobeMaxHz = v; })} />
        </div>
        <div className="row">
          <Button
            small
            onClick={() =>
              mutate((p) => {
                p.strobeOffFrom = 0;
                p.strobeOffTo = 9;
                p.strobeActiveFrom = 10;
                p.strobeActiveTo = 255;
              })
            }
          >
            Valori standard
          </Button>
        </div>
        {(invalid || overlaps) && (
          <Caption warn>
            Gli intervalli si sovrappongono o hanno «Da» maggiore di «A»: se un valore cade in entrambi vale «Strobo spento»; i valori fuori da «Strobo attivo»
            lasciano il fascio fisso.
          </Caption>
        )}
        <Caption>
          Spento: lo shutter resta aperto e il fascio è fisso. Attivo: la frequenza cresce in modo proporzionale al valore DMX, da 1 Hz all'inizio dell'intervallo
          fino alla frequenza massima alla fine ({profile.strobeMaxHz.toFixed(1)} Hz). In QLab il valore «Strobo spento (Open)» è il centro dell'intervallo spento.
        </Caption>
      </div>
    </Card>
  );
}

// ───────────────────────── Gobo ─────────────────────────

/** Ritaglia al centro un quadrato, riduce a 256 px, converte in scala di grigi e restituisce un PNG in base64. */
async function normalizedGoboPng(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Il file non è un\'immagine leggibile (usa JPG o PNG).');
  });
  const side = Math.min(bitmap.width, bitmap.height);
  if (side <= 0) throw new Error('Il file non è un\'immagine leggibile (usa JPG o PNG).');
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Impossibile preparare la maschera.');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const g = Math.round(0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]);
    img.data[i] = g;
    img.data[i + 1] = g;
    img.data[i + 2] = g;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  return url.slice(url.indexOf(',') + 1);
}

function GoboRow({
  slot,
  onChange,
  onDelete,
  onError,
}: {
  slot: GoboSlot;
  onChange: (patch: Partial<GoboSlot>, removeKeys?: Array<'imageData' | 'sourceName'>) => void;
  onDelete: () => void;
  onError: (m: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    try {
      const png = await normalizedGoboPng(file);
      const base = file.name.replace(/\.[^.]+$/, '');
      const rename = slot.name === '' || slot.name.startsWith('Gobo ') || slot.name === 'Aperto';
      onChange({ imageData: png, sourceName: file.name, revision: newId(), ...(rename ? { name: base } : {}) });
      onError(null);
    } catch (e) {
      onError(`«${file.name}»: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  return (
    <div className="row gobo-row">
      <div className="gobo-thumb">
        {slot.imageData ? <img src={`data:image/png;base64,${slot.imageData}`} alt="" /> : <span>◌</span>}
      </div>
      <div className="stack grow">
        <div className="row">
          <NumField value={slot.from} min={0} max={255} width={56} onChange={(v) => onChange({ from: v, to: Math.max(slot.to, v) })} />
          <span>–</span>
          <NumField value={slot.to} min={slot.from} max={255} width={56} onChange={(v) => onChange({ to: v })} />
          <TextInput value={slot.name} placeholder="Nome" onChange={(v) => onChange({ name: v })} className="grow" />
        </div>
        <div className="row">
          <Button small onClick={() => input.current?.click()}>
            {slot.imageData ? 'Cambia immagine…' : 'Scegli immagine…'}
          </Button>
          {slot.imageData && (
            <Button small onClick={() => onChange({ revision: newId() }, ['imageData', 'sourceName'])}>
              Rimuovi (aperto)
            </Button>
          )}
          {slot.sourceName && <span className="caption">{slot.sourceName}</span>}
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg"
            hidden
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>
      <Button small danger icon="minus" title="Rimuovi il gobo" onClick={onDelete} />
    </div>
  );
}

export function GoboBox({ profile, mutate }: BoxProps) {
  const [message, setMessage] = useState<string | null>(null);
  const patchSlot = (id: string, patch: Partial<GoboSlot>, removeKeys?: Array<'imageData' | 'sourceName'>) =>
    mutate((p) => {
      const g = p.gobos.find((x) => x.id === id);
      if (!g) return;
      Object.assign(g, patch);
      for (const k of removeKeys ?? []) delete g[k];
    });
  return (
    <Card title="Gobo" icon="hexagon">
      <div className="stack">
        <Caption>
          Associa a ogni intervallo DMX (0–255) una maschera quadrata in bianco e nero, JPG o PNG: le aree bianche lasciano passare la luce, quelle nere la
          bloccano. Se l'immagine non è quadrata viene ritagliata al centro. Un intervallo senza immagine è «aperto». Le maschere vengono incorporate nei file
          scena .artnetstage.
        </Caption>
        {profile.type === 'Barra LED Multi-Pixel' && <Caption warn>I gobo non sono applicati alle barre LED multi-pixel.</Caption>}
        {profile.gobos.map((g) => (
          <GoboRow
            key={g.id}
            slot={g}
            onChange={(patch, rm) => patchSlot(g.id, patch, rm)}
            onDelete={() => mutate((p) => { p.gobos = p.gobos.filter((x) => x.id !== g.id); })}
            onError={setMessage}
          />
        ))}
        <div className="row">
          <Button
            small
            onClick={() =>
              mutate((p) => {
                const start = Math.min(p.gobos.reduce((m, g) => Math.max(m, g.to), -1) + 1, 255);
                p.gobos.push(makeGobo(start, Math.min(start + 9, 255), `Gobo ${p.gobos.length + 1}`));
              })
            }
          >
            Aggiungi gobo
          </Button>
          <Button small disabled={profile.gobos.length === 0} onClick={() => mutate((p) => { p.gobos = []; })}>
            Svuota
          </Button>
        </div>
        {hasOverlap(profile.gobos) && <Caption warn>Alcuni intervalli si sovrappongono: vale il primo che contiene il valore DMX.</Caption>}
        {message && <p className="caption error">{message}</p>}
      </div>
    </Card>
  );
}

// ───────────────────────── Prisma ─────────────────────────

export function PrismBox({ profile, mutate }: BoxProps) {
  const ranges: Array<[number, number]> = [
    [profile.prismOffFrom, profile.prismOffTo],
    [profile.prismStaticFrom, profile.prismStaticTo],
    [profile.prismRotFrom, profile.prismRotTo],
  ];
  let overlaps = false;
  for (let i = 0; i < ranges.length; i++) {
    if (ranges[i][0] > ranges[i][1]) overlaps = true;
    for (let j = i + 1; j < ranges.length; j++) if (Math.max(ranges[i][0], ranges[j][0]) <= Math.min(ranges[i][1], ranges[j][1])) overlaps = true;
  }
  return (
    <Card title="Prisma radiale" icon="rhombus">
      <div className="stack">
        {profile.type === 'Barra LED Multi-Pixel' && <Caption warn>Il prisma non è applicato alle barre LED multi-pixel.</Caption>}
        <div className="row">
          <span>Facce (sotto-fasci)</span>
          <Select
            value={String(profile.prismFacets)}
            width={80}
            options={Array.from(new Set([3, 4, 5, 6, 8, 12, 18, 24, profile.prismFacets])).sort((a, b) => a - b).map((n) => ({ value: String(n), label: String(n) }))}
            onChange={(v) => mutate((p) => { p.prismFacets = Number(v); })}
          />
          <NumField value={profile.prismFacets} min={2} max={24} width={60} onChange={(v) => mutate((p) => { p.prismFacets = v; })} />
        </div>
        <b className="caption-bold">Intervalli DMX del canale Prisma (0–255)</b>
        <RangeRow title="Spento (Off)" from={profile.prismOffFrom} to={profile.prismOffTo} onFrom={(v) => mutate((p) => { p.prismOffFrom = v; })} onTo={(v) => mutate((p) => { p.prismOffTo = v; })} />
        <RangeRow title="Attivo fisso (Static)" from={profile.prismStaticFrom} to={profile.prismStaticTo} onFrom={(v) => mutate((p) => { p.prismStaticFrom = v; })} onTo={(v) => mutate((p) => { p.prismStaticTo = v; })} />
        <RangeRow title="Rotazione (Rotation)" from={profile.prismRotFrom} to={profile.prismRotTo} onFrom={(v) => mutate((p) => { p.prismRotFrom = v; })} onTo={(v) => mutate((p) => { p.prismRotTo = v; })} />
        <div className="row">
          <span>Velocità a inizio rotazione</span>
          <NumField value={profile.prismMinRPM} min={0.5} max={Math.max(profile.prismMaxRPM, 0.5)} step={0.5} decimals={1} width={116} suffix="giri/min" onChange={(v) => mutate((p) => { p.prismMinRPM = v; })} />
        </div>
        <div className="row">
          <span>Velocità a fine rotazione</span>
          <NumField value={profile.prismMaxRPM} min={1} max={600} step={5} width={116} suffix="giri/min" onChange={(v) => mutate((p) => { p.prismMaxRPM = v; })} />
        </div>
        <div className="row">
          <Button
            small
            onClick={() =>
              mutate((p) => {
                p.prismOffFrom = 0;
                p.prismOffTo = 9;
                p.prismStaticFrom = 10;
                p.prismStaticTo = 127;
                p.prismRotFrom = 128;
                p.prismRotTo = 255;
              })
            }
          >
            Valori standard
          </Button>
        </div>
        {overlaps && (
          <Caption warn>
            Gli intervalli si sovrappongono o hanno «Da» maggiore di «A»: vale il primo in ordine Spento, Rotazione, Fisso; i valori fuori da ogni intervallo
            lasciano il prisma spento.
          </Caption>
        )}
        <Caption>
          Spento: fascio singolo. Fisso: il fascio si duplica in {profile.prismFacets} sotto-fasci a corona attorno all'asse ottico, senza ruotare. Rotazione: la
          corona ruota in modo continuo e la velocità cresce dal valore iniziale (lenta) a quello finale (veloce) dell'intervallo.
        </Caption>
      </div>
    </Card>
  );
}

// ───────────────────────── Multi-pixel ─────────────────────────

const LED_COUNTS = [4, 8, 10, 12, 16, 20, 24, 32];
const ORDER_PRESETS: PixelComponent[][] = [
  ['R', 'G', 'B'],
  ['G', 'R', 'B'],
  ['B', 'G', 'R'],
  ['R', 'G', 'B', 'W'],
  ['W', 'R', 'G', 'B'],
  ['G', 'R', 'B', 'W'],
];

export function PixelBox({ profile, mutate }: BoxProps) {
  const pc = profile.pixelConfig;
  const layout = pixelLayout(profile);
  const white = pc ? pc.components.includes('W') : false;
  const orders = ORDER_PRESETS.filter((o) => o.includes('W') === white);
  const found = pc ? orders.findIndex((o) => o.join('') === pc.components.join('')) : 0;
  const orderOptions = orders.map((o, i) => ({ value: String(i), label: o.join('') }));
  if (found < 0 && pc) orderOptions.push({ value: '-1', label: pc.components.join('') });
  const orderIndex = String(found);
  return (
    <Card title="Multi-Pixel RGB / RGBW" icon="pixels">
      <div className="stack">
        <Switch
          checked={pc !== undefined}
          onChange={(on) => mutate((p) => enablePixels(p, on))}
          label="Abilita pixel indipendenti"
        />
        {pc && (
          <>
            <div className="row">
              <span>Numero di LED</span>
              <Select
                value={String(pc.count)}
                width={110}
                options={Array.from(new Set([...LED_COUNTS, pc.count])).sort((a, b) => a - b).map((n) => ({ value: String(n), label: `${n} LED` }))}
                onChange={(v) => mutate((p) => setPixelCount(p, Number(v)))}
              />
              <NumField value={pc.count} min={1} max={170} width={64} onChange={(v) => mutate((p) => setPixelCount(p, v))} />
            </div>
            <div className="row">
              <span>Modalità colore LED</span>
              <Segmented
                value={pc.components.includes('W')}
                options={[
                  { value: false, label: 'RGB (3 canali per LED)' },
                  { value: true, label: 'RGBW (4 canali per LED)' },
                ]}
                onChange={(w) => mutate((p) => setPixelWhite(p, w))}
              />
            </div>
            <div className="row">
              <span>Ordine canali per pixel</span>
              <Select
                value={orderIndex}
                width={130}
                options={orderOptions}
                onChange={(v) => {
                  const chosen = orders[Number(v)];
                  if (chosen) mutate((p) => setPixelOrder(p, chosen));
                }}
              />
            </div>
            <div className="row">
              <span>Primo canale pixel: CH</span>
              <NumField value={pc.firstChannel + 1} min={1} max={512} width={64} onChange={(v) => mutate((p) => setPixelFirstChannel(p, v - 1))} />
            </div>
            <div className="row">
              <Button small onClick={() => mutate((p) => regeneratePixelChannels(p))}>
                Genera / aggiorna canali pixel
              </Button>
            </div>
            <Caption>Imposta i ruoli Pixel R/G/B/W e i nomi sui canali occupati dai pixel, ampliando il numero di canali se serve.</Caption>
            <b className="caption-bold">Mappa dei LED sulla barra</b>
            <div className="pixel-map">
              {layout.map((px, i) => (
                <div key={i} className="pixel-cell" title={`LED ${i + 1}`}>
                  <b>{i + 1}</b>
                  <small>
                    {px.r !== undefined && <i className="r">{px.r + 1}</i>}
                    {px.g !== undefined && <i className="g">{px.g + 1}</i>}
                    {px.b !== undefined && <i className="b">{px.b + 1}</i>}
                    {px.w !== undefined && <i className="w">{px.w + 1}</i>}
                  </small>
                </div>
              ))}
            </div>
            <Caption>Per ogni LED i numeri sono i canali (CH) di Rosso, Verde, Blu e Bianco.</Caption>
          </>
        )}
      </div>
    </Card>
  );
}

// ───────────────────────── Macchina del fumo ─────────────────────────

export function SmokeBox({ profile, mutate }: BoxProps) {
  const i = profile.channels.findIndex((c) => c.role === 'smoke');
  return (
    <Card title="Macchina del Fumo" icon="cloud">
      <div className="stack">
        {i >= 0 ? (
          <p>{`Canale di attivazione / intensità: CH ${i + 1} (0 = spenta, 255 = emissione massima).`}</p>
        ) : (
          <>
            <Caption warn>Nessun canale ha il ruolo «Fumo»: la macchina non emette.</Caption>
            <div className="row">
              <Button
                small
                onClick={() =>
                  mutate((p) => {
                    if (p.channels.length === 0) setChannelCount(p, 1);
                    p.channels[0].role = 'smoke';
                    p.channels[0].name = 'Fumo';
                  })
                }
              >
                Assegna Fumo al primo canale
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

export function hasStrobe(p: FixtureProfile): boolean {
  return hasChannel(p, 'strobe');
}

export function swatchOf(hex: string) {
  return <ColorSwatch hex={hex} />;
}
