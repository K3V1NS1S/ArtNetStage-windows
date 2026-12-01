// Sezione B · Luci coinvolte: spunta per luce e, sotto ogni luce spuntata, le opzioni adatte alla fixture
// (colori, strobo, gobo, prisma, pixel, note) in base ai canali mappati nella scheda Luci.
import { useMemo, useState, type ReactNode } from 'react';
import { useProject } from '../context';
import { isInvolved, qlabData, setInvolved, setQLab, fixtureEnd } from '../model/ops';
import {
  PIXEL_STATES,
  QLabColor,
  QLabDMX,
  STROBE_DIVISIONS,
  configFor,
  divisionMultiplier,
  fmtG,
  formatTime,
  newColorStep,
  newGoboStep,
  newPrismStep,
  nextPixelState,
  pixelStateAt,
  withConfig,
  withPixelState,
} from '../model/qlab';
import { hasChannel, pixelLayout, qlabHasColor, qlabUsesColorWheel } from '../model/profile';
import type { PatchedFixture, QLabLightConfig, QLabPixelState, QLabPrismStep, QLabStrobeDivision, QLabTransitionStyle } from '../model/types';
import { Button, Caption, Card, Checkbox, CommitInput, DropMenu, IconButton, Segmented, Select, Slider, TextArea } from '../ui/widgets';
import { Icon, type IconName } from '../ui/icons';

const PRESETS: Array<[string, string]> = [
  ['Rosso', '#FF0000'],
  ['Arancio', '#FF7A00'],
  ['Giallo', '#FFE000'],
  ['Verde', '#00FF40'],
  ['Ciano', '#00E5FF'],
  ['Blu', '#0030FF'],
  ['Magenta', '#FF00AA'],
  ['Bianco', '#FFFFFF'],
];

function Box({ title, icon, trailing, children }: { title: string; icon: IconName; trailing?: ReactNode; children: ReactNode }) {
  return (
    <div className="opt-box">
      <div className="row opt-head">
        <Icon name={icon} size={14} className="card-icon" />
        <b>{title}</b>
        <span className="spacer" />
        {trailing}
      </div>
      {children}
    </div>
  );
}

function Presence({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Segmented<boolean>
      small
      value={value}
      options={[
        { value: false, label: 'Assente' },
        { value: true, label: 'Presente' },
      ]}
      onChange={onChange}
    />
  );
}

function LightOptions({ fixture }: { fixture: PatchedFixture }) {
  const { doc, edit, audio } = useProject();
  const q = qlabData(doc);
  const p = fixture.profile;
  const cfg = configFor(q, fixture.id);
  const wheel = p.channels.find((c) => c.role === 'colorWheel');
  const pixels = pixelLayout(p).length;
  const pixelCount = pixels > 1 ? pixels : 0;
  const bpm = audio.analysis?.bpm;

  const markerOptions = useMemo(
    () => [
      { value: '', label: 'Tutto il brano' },
      ...[...q.markers]
        .sort((a, b) => a.time - b.time)
        .map((m) => ({ value: m.id, label: `${formatTime(m.time)} · ${m.label === '' ? '—' : m.label}` })),
    ],
    [q.markers],
  );

  /** Applica una trasformazione alla configurazione di questa luce. */
  const mutate = (change: (c: QLabLightConfig) => QLabLightConfig) =>
    edit((d) => {
      const cur = qlabData(d);
      return setQLab(d, withConfig(cur, fixture.id, change(configFor(cur, fixture.id))));
    });

  const markerRow = (markerID: string | undefined, onChange: (id: string | undefined) => void) => (
    <div className="row">
      <span className="caption">Punto del brano</span>
      <Select
        value={markerID ?? ''}
        width={260}
        title="Punto della canzone in cui usare questa scelta (opzionale)"
        options={markerOptions}
        onChange={(v) => onChange(v === '' ? undefined : v)}
      />
    </div>
  );

  const setNotes = (text: string) =>
    edit((d) => {
      const cur = qlabData(d);
      const hints = { ...cur.hints };
      const key = fixture.id.toUpperCase();
      if (text === '') delete hints[key];
      else hints[key] = text;
      return setQLab(d, { ...cur, hints });
    });

  // ───── Colori ─────
  const usesWheel = qlabUsesColorWheel(p);
  const colorsTitle = usesWheel ? 'Colori · ruota colori' : hasChannel(p, 'white') ? 'Colori · RGBW' : 'Colori · RGB';
  const colorsBox = (
    <Box title={colorsTitle} icon="palette">
      {cfg.colors.length === 0 && <Caption>Nessun colore scelto: l'IA propone la palette in base al genere. Aggiungi uno o più colori per fissarla.</Caption>}
      {cfg.colors.map((step) => {
        const remove = (
          <IconButton icon="xCircle" danger title="Rimuovi" onClick={() => mutate((c) => ({ ...c, colors: c.colors.filter((x) => x.id !== step.id) }))} />
        );
        const setMarker = (id: string | undefined) =>
          mutate((c) => ({
            ...c,
            colors: c.colors.map((x) => {
              if (x.id !== step.id) return x;
              const n = { ...x };
              if (id) n.markerID = id;
              else delete n.markerID;
              return n;
            }),
          }));
        const setHex = (hex: string) => mutate((c) => ({ ...c, colors: c.colors.map((x) => (x.id === step.id ? { ...x, hex } : x)) }));
        if (usesWheel) {
          const slot = wheel?.wheelSlots.find((s) => s.id.toUpperCase() === (step.slotID ?? '').toUpperCase());
          return (
            <div key={step.id} className="opt-step">
              <div className="row">
                <span className="swatch" style={{ background: slot ? slot.colorHex : '#888', width: 16, height: 16 }} />
                <b>{slot ? slot.name : 'Slot non più presente'}</b>
                {slot && <span className="mono caption">{`DMX ${slot.from}–${slot.to}`}</span>}
                <span className="spacer" />
                {remove}
              </div>
              {markerRow(step.markerID, setMarker)}
            </div>
          );
        }
        const rgb = QLabColor.rgb(step.hex);
        return (
          <div key={step.id} className="opt-step">
            <div className="row wrap">
              <input
                type="color"
                className="colorpick"
                title="Ruota colori del sistema"
                value={QLabColor.hex(rgb.r, rgb.g, rgb.b).toLowerCase()}
                onChange={(e) => setHex(e.target.value.toUpperCase())}
              />
              <CommitInput
                mono
                width={92}
                value={step.hex.toUpperCase()}
                placeholder="#RRGGBB"
                title="Codice HEX, es. #FF00AA"
                onCommit={(text) => {
                  const c = QLabColor.parseHex(text);
                  if (!c) return false;
                  setHex(QLabColor.hex(c.r, c.g, c.b));
                  return true;
                }}
              />
              <CommitInput
                mono
                width={112}
                value={QLabColor.rgbText(step.hex)}
                placeholder="R, G, B"
                title="Valori RGB 0–255, es. 255, 0, 170"
                onCommit={(text) => {
                  const c = QLabColor.parseRGB(text);
                  if (!c) return false;
                  setHex(QLabColor.hex(c.r, c.g, c.b));
                  return true;
                }}
              />
              <span className="spacer" />
              {remove}
            </div>
            {markerRow(step.markerID, setMarker)}
          </div>
        );
      })}
      {usesWheel ? (
        <div className="stack">
          {!wheel || wheel.wheelSlots.length === 0 ? (
            <Caption>Nessun colore configurato sulla ruota: aggiungili nella scheda Luci.</Caption>
          ) : (
            <>
              <Caption>Tocca un colore per aggiungerlo alla sequenza:</Caption>
              <div className="chips">
                {[...wheel.wheelSlots]
                  .sort((a, b) => a.from - b.from)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="chip"
                      title={`DMX ${s.from}–${s.to}`}
                      onClick={() => mutate((c) => ({ ...c, colors: [...c.colors, newColorStep({ slotID: s.id })] }))}
                    >
                      <span className="swatch" style={{ background: s.colorHex, width: 13, height: 13 }} />
                      {s.name}
                    </button>
                  ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="row wrap">
          <Button small icon="plus" onClick={() => mutate((c) => ({ ...c, colors: [...c.colors, newColorStep({ hex: '#FF0000' })] }))}>
            Aggiungi colore
          </Button>
          {PRESETS.map(([name, hex]) => (
            <button
              key={hex}
              type="button"
              className="preset-dot"
              title={`Aggiungi ${name} (${hex})`}
              style={{ background: hex }}
              onClick={() => mutate((c) => ({ ...c, colors: [...c.colors, newColorStep({ hex })] }))}
            />
          ))}
        </div>
      )}
      {cfg.colors.length > 1 && (
        <div className="row">
          <span className="caption">Passaggio tra i colori</span>
          <Segmented<QLabTransitionStyle>
            small
            value={cfg.transition}
            options={[
              { value: 'Netto', label: 'Netto' },
              { value: 'Morbido', label: 'Morbido' },
            ]}
            onChange={(t) => mutate((c) => ({ ...c, transition: t }))}
          />
        </div>
      )}
    </Box>
  );

  // ───── Strobo ─────
  const strobeResult = (() => {
    if (!bpm || bpm <= 0) return <p className="caption warn">Importa e analizza una traccia per conoscere il BPM e calcolare Hz e DMX.</p>;
    const mult = divisionMultiplier(cfg.strobeDivision);
    if (mult !== null) {
      const r = QLabDMX.strobe(p, bpm, mult);
      return (
        <div className="stack tight">
          <p className="mono caption-bold">{`${bpm.toFixed(1)} BPM · ${cfg.strobeDivision} → ${r.hz.toFixed(2)} Hz → DMX ${r.dmx} (${(r.normalized * 100).toFixed(0)} %, ${r.normalized.toFixed(3)})`}</p>
          {r.clamped && <p className="caption warn">Oltre il massimo della fixture: limitato a fine intervallo.</p>}
        </div>
      );
    }
    const lo = QLabDMX.strobe(p, bpm, 2);
    const hi = QLabDMX.strobe(p, bpm, 8);
    return (
      <p className="mono caption-bold">{`Random: valori a caso tra DMX ${lo.dmx} (1/8 = ${lo.hz.toFixed(2)} Hz) e ${hi.dmx} (1/32 = ${hi.hz.toFixed(2)} Hz)`}</p>
    );
  })();
  const open = QLabDMX.strobeOpen(p);
  const strobeBox = (
    <Box title="Strobo" icon="bolt" trailing={<Presence value={cfg.strobePresent} onChange={(v) => mutate((c) => ({ ...c, strobePresent: v }))} />}>
      {!cfg.strobePresent ? (
        <Caption>{`Assente: l'IA riceve il valore DMX ${open} per «Strobo spento (Open)» (intervallo ${p.strobeOffFrom}–${p.strobeOffTo} della scheda Luci) e lo mantiene in tutte le cue.`}</Caption>
      ) : (
        <>
          <Segmented<QLabStrobeDivision>
            small
            value={cfg.strobeDivision}
            options={STROBE_DIVISIONS.map((d) => ({ value: d, label: d }))}
            onChange={(d) => mutate((c) => ({ ...c, strobeDivision: d }))}
          />
          {strobeResult}
          <Caption>{`Hz = BPM / 60 × moltiplicatore (1/4 = un lampo per battito). Il DMX è mappato solo nell'intervallo attivo ${p.strobeActiveFrom}–${p.strobeActiveTo}, saltando l'Open (${p.strobeOffFrom}–${p.strobeOffTo}); massimo ${fmtG(p.strobeMaxHz)} Hz.`}</Caption>
        </>
      )}
    </Box>
  );

  // ───── Gobo ─────
  const goboBox = (
    <Box title="Gobo" icon="hexagon" trailing={<Presence value={cfg.goboPresent} onChange={(v) => mutate((c) => ({ ...c, goboPresent: v }))} />}>
      {!cfg.goboPresent ? (
        <Caption>Assente: gobo aperto (valore 0) in tutte le cue.</Caption>
      ) : p.gobos.length === 0 ? (
        <Caption>Nessun gobo mappato nella scheda Luci per questa fixture.</Caption>
      ) : (
        <>
          {cfg.goboSteps.map((step) => {
            const g = p.gobos.find((x) => x.id.toUpperCase() === step.slotID.toUpperCase());
            return (
              <div key={step.id} className="opt-step">
                <div className="row">
                  <Icon name="hexagon" size={14} className="card-icon" />
                  <b>{g ? g.name : 'Gobo non più presente'}</b>
                  {g && <span className="mono caption">{`DMX ${g.from}–${g.to}`}</span>}
                  <span className="spacer" />
                  <IconButton icon="xCircle" danger title="Rimuovi" onClick={() => mutate((c) => ({ ...c, goboSteps: c.goboSteps.filter((x) => x.id !== step.id) }))} />
                </div>
                {markerRow(step.markerID, (id) =>
                  mutate((c) => ({
                    ...c,
                    goboSteps: c.goboSteps.map((x) => {
                      if (x.id !== step.id) return x;
                      const n = { ...x };
                      if (id) n.markerID = id;
                      else delete n.markerID;
                      return n;
                    }),
                  })),
                )}
              </div>
            );
          })}
          <div className="row">
            <DropMenu
              small
              icon="plus"
              label="Aggiungi gobo"
              items={[...p.gobos]
                .sort((a, b) => a.from - b.from)
                .map((g) => ({ label: `${g.name} (${g.from}–${g.to})`, onClick: () => mutate((c) => ({ ...c, goboSteps: [...c.goboSteps, newGoboStep(g.id)] })) }))}
            />
          </div>
          {cfg.goboSteps.length === 0 && <Caption>Nessun gobo scelto: l'IA sceglie tra quelli mappati.</Caption>}
        </>
      )}
    </Box>
  );

  // ───── Prisma ─────
  const prismSummary = (step: QLabPrismStep) => {
    const r = QLabDMX.prism(p, step);
    let t = `DMX prisma ${r.prismDMX}`;
    if (r.rotationDMX !== null) t += ` · rotazione ${r.rotationDMX}`;
    if (step.rotating && r.rpm !== null) t += ` · ≈ ${r.rpm.toFixed(0)} giri/min`;
    return t;
  };
  const setPrism = (id: string, patch: Partial<QLabPrismStep>, dropMarker = false) =>
    mutate((c) => ({
      ...c,
      prismSteps: c.prismSteps.map((x) => {
        if (x.id !== id) return x;
        const n = { ...x, ...patch };
        if (dropMarker) delete n.markerID;
        return n;
      }),
    }));
  const prismBox = (
    <Box title="Prisma" icon="rhombus" trailing={<Presence value={cfg.prismPresent} onChange={(v) => mutate((c) => ({ ...c, prismPresent: v }))} />}>
      {!cfg.prismPresent ? (
        <Caption>{`Assente: prisma spento (valore ${p.prismOffFrom}) in tutte le cue.`}</Caption>
      ) : (
        <>
          {cfg.prismSteps.map((step) => (
            <div key={step.id} className="opt-step">
              <div className="row">
                <Segmented<boolean>
                  small
                  value={step.rotating}
                  options={[
                    { value: false, label: 'Fisso' },
                    { value: true, label: 'In rotazione' },
                  ]}
                  onChange={(v) => setPrism(step.id, { rotating: v })}
                />
                <span className="spacer" />
                <IconButton icon="xCircle" danger title="Rimuovi" onClick={() => mutate((c) => ({ ...c, prismSteps: c.prismSteps.filter((x) => x.id !== step.id) }))} />
              </div>
              {step.rotating && (
                <div className="row">
                  <span className="caption">Velocità</span>
                  <Slider value={step.speed} min={0} max={1} step={0.01} width={200} onChange={(v) => setPrism(step.id, { speed: v })} />
                  <span className="mono caption">{`${(step.speed * 100).toFixed(0)} %`}</span>
                </div>
              )}
              <p className="mono caption">{prismSummary(step)}</p>
              {markerRow(step.markerID, (id) => (id ? setPrism(step.id, { markerID: id }) : setPrism(step.id, {}, true)))}
            </div>
          ))}
          <div className="row">
            <Button small icon="plus" onClick={() => mutate((c) => ({ ...c, prismSteps: [...c.prismSteps, newPrismStep()] }))}>
              Aggiungi impostazione
            </Button>
          </div>
          <Caption>{`Fisso = intervallo ${p.prismStaticFrom}–${p.prismStaticTo}; rotazione = ${p.prismRotFrom}–${p.prismRotTo}, da ${fmtG(p.prismMinRPM)} a ${fmtG(p.prismMaxRPM)} giri/min, mappata in modo proporzionale.`}</Caption>
        </>
      )}
    </Box>
  );

  // ───── Pixel ─────
  const stateClass = (s: QLabPixelState) => (s === 'Sempre Acceso' ? 'on' : s === 'Spento' ? 'off' : 'alt');
  const shortName = (s: QLabPixelState) => (s === 'Sempre Acceso' ? 'accesi' : s === 'Spento' ? 'spenti' : 'alternati');
  const pixelBox = (
    <Box title={`Pixel LED · ${pixelCount} LED`} icon="pixels">
      <Caption>Vista dal pubblico: il pixel 1 è a sinistra. Tocca un LED per passare da Sempre acceso ad Alternato e a Spento.</Caption>
      <div className="px-grid">
        {Array.from({ length: pixelCount }, (_, i) => {
          const st = pixelStateAt(cfg, i);
          return (
            <button
              key={i}
              type="button"
              className={`px-cell ${stateClass(st)}`}
              title={`Pixel ${i + 1}: ${st}`}
              onClick={() => mutate((c) => withPixelState(c, i, nextPixelState(st), pixelCount))}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="row wrap">
        {PIXEL_STATES.map((s) => (
          <span key={s} className="legend">
            <i className={`px-legend ${stateClass(s)}`} />
            {s}
          </span>
        ))}
      </div>
      <div className="row wrap">
        {PIXEL_STATES.map((s) => (
          <Button key={s} small onClick={() => mutate((c) => ({ ...c, pixelStates: Array.from({ length: pixelCount }, () => s) }))}>
            {`Tutti: ${shortName(s)}`}
          </Button>
        ))}
      </div>
    </Box>
  );

  return (
    <div className="stack light-options">
      {qlabHasColor(p) && colorsBox}
      {hasChannel(p, 'strobe') && strobeBox}
      {hasChannel(p, 'gobo') && goboBox}
      {hasChannel(p, 'prism') && prismBox}
      {pixelCount > 0 && pixelBox}
      <Box title="Indicazioni extra" icon="text">
        <TextArea
          value={q.hints[fixture.id.toUpperCase()] ?? ''}
          rows={3}
          placeholder="Es. «Strobo veloce sul ritornello, fascio fisso sul soggetto durante l'assolo»"
          onChange={setNotes}
        />
        <Caption>Facoltativo: cosa deve fare questa luce nel pezzo.</Caption>
      </Box>
    </div>
  );
}

function LightRow({ fixture, shared }: { fixture: PatchedFixture; shared: boolean }) {
  const { doc, edit } = useProject();
  const [collapsed, setCollapsed] = useState(false);
  const included = isInvolved(doc, fixture.id);
  return (
    <div className="light-row">
      <div className="row light-head">
        <Checkbox checked={included} title="Includi questa luce nel pacchetto (uno script per ogni luce spuntata)" onChange={(on) => edit((d) => setInvolved(d, fixture.id, on))} />
        <div className="light-names">
          <b>{fixture.label}</b>
          <small className="mono">{`${fixture.profile.type} · Uni ${fixture.universe} · DMX ${fixture.startAddress}–${fixtureEnd(fixture)}`}</small>
        </div>
        {shared && (
          <span className="shared-link" title="Più luci usano lo stesso universo e indirizzo: includi una sola luce come Master.">
            <Icon name="link" size={15} />
          </span>
        )}
        <span className="spacer" />
        {included && (
          <IconButton
            icon={collapsed ? 'chevronDown' : 'chevronUp'}
            title={collapsed ? 'Mostra le opzioni' : 'Nascondi le opzioni'}
            onClick={() => setCollapsed((c) => !c)}
          />
        )}
      </div>
      {included && !collapsed && <LightOptions fixture={fixture} />}
    </div>
  );
}

export function LightsBox() {
  const { doc, edit } = useProject();
  const q = qlabData(doc);
  const fixtures = doc.fixtures;
  const sharedKeys = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of fixtures) {
      const k = `${f.universe}:${f.startAddress}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return new Set([...counts].filter(([, n]) => n > 1).map(([k]) => k));
  }, [fixtures]);
  const selectedCount = fixtures.filter((f) => isInvolved(doc, f.id)).length;

  const setAll = (on: boolean) =>
    edit((d) => {
      const cur = qlabData(d);
      return setQLab(d, { ...cur, selected: on ? d.fixtures.map((f) => f.id.toUpperCase()) : [] });
    });

  return (
    <Card title="B · Luci coinvolte" icon="bulb">
      <div className="stack">
        {fixtures.length === 0 ? (
          <Caption>Nessuna luce in catena. Aggiungi le luci nella scheda Luci.</Caption>
        ) : (
          <>
            <div className="row">
              <b>{`${selectedCount} di ${fixtures.length} luci incluse`}</b>
              <span className="spacer" />
              <Button small disabled={selectedCount === fixtures.length} onClick={() => setAll(true)}>
                Tutte
              </Button>
              <Button small disabled={q.selected.length === 0} onClick={() => setAll(false)}>
                Nessuna
              </Button>
            </div>
            <Caption>
              Spunta solo le luci da programmare: il pacchetto contiene esattamente un blocco e un script per ogni luce spuntata. Sotto ogni luce spuntata compaiono le
              opzioni adatte alla fixture (colori, strobo, gobo, prisma, pixel). Con più proiettori sullo stesso indirizzo DMX spunta una sola luce «Master».
            </Caption>
          </>
        )}
        {fixtures.map((f) => (
          <LightRow key={f.id} fixture={f} shared={sharedKeys.has(`${f.universe}:${f.startAddress}`)} />
        ))}
      </div>
    </Card>
  );
}

