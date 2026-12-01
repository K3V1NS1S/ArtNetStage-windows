// Mappatura canali: riordino, ruolo, nome e «Parametro QLab» di ogni canale.
import { useState } from 'react';
import type { ChannelDefinition, ChannelRole, FixtureProfile, PatchedFixture } from '../model/types';
import {
  ROLE_INFO,
  SELECTABLE_ROLES,
  addChannels,
  addPixelLED,
  duplicateLastChannel,
  isPixelRole,
  moveChannel,
  nudgeChannel,
  removeChannel,
  setRole,
} from '../model/profile';
import { conflictIds, fixtureEnd } from '../model/ops';
import { Caption, Card, DropMenu, IconButton, Select, TextInput, type MenuItem } from '../ui/widgets';
import { Icon } from '../ui/icons';
import type { Mutate } from './OpticsBoxes';

/** Suggerimento di nome parametro QLab in base alla funzione del canale. */
export function qlabPlaceholder(role: ChannelRole, pixelNumber: number | null): string {
  switch (role) {
    case 'dimmer': return 'Beam.dimmer';
    case 'pan': return 'Beam.pan';
    case 'tilt': return 'Beam.tilt';
    case 'colorWheel': return 'Beam.color';
    case 'red': return 'Beam.red';
    case 'green': return 'Beam.green';
    case 'blue': return 'Beam.blue';
    case 'white': return 'Beam.white';
    case 'strobe': return 'Beam.strobe';
    case 'gobo': return 'Beam.gobo';
    case 'prism': return 'Beam.prism';
    case 'prismRotation': return 'Beam.prismrot';
    case 'pixelRed': return `Bar.red${pixelNumber ?? 1}`;
    case 'pixelGreen': return `Bar.green${pixelNumber ?? 1}`;
    case 'pixelBlue': return `Bar.blue${pixelNumber ?? 1}`;
    case 'pixelWhite': return `Bar.white${pixelNumber ?? 1}`;
    default: return 'Beam.param';
  }
}

/** Le funzioni ottiche si configurano nelle sezioni dedicate sopra la mappatura. */
function sectionHint(role: ChannelRole, pixelNumber: number | null): string | null {
  switch (role) {
    case 'colorWheel': return 'Slot e colori: sezione «Colore del fascio» (modalità Ruota Colori).';
    case 'strobe': return 'Intervalli DMX (spento / attivo) e frequenza massima: sezione «Strobo».';
    case 'gobo': return 'Intervalli DMX e maschere: sezione «Gobo».';
    case 'prism': return 'Facce, 3 intervalli DMX (Spento / Fisso / Rotazione) e velocità: sezione «Prisma radiale».';
    case 'prismRotation': return 'Velocità di rotazione del prisma: 0 = ferma, 1–255 = dalla velocità minima alla massima («Prisma radiale»).';
    case 'macro':
    case 'reset': return 'Canale di controllo: viene riservato nel footprint ma non ha effetto sul risultato in QLab.';
    case 'pixelRed':
    case 'pixelGreen':
    case 'pixelBlue':
    case 'pixelWhite':
      return pixelNumber !== null ? `LED ${pixelNumber} della barra: l'ordine dei canali nell'elenco decide l'ordine dei pixel.` : null;
    case 'smoke': return 'Attivazione / intensità del fumo: 0 = spenta, 255 = massima.';
    default: return null;
  }
}

function pixelNumberAt(profile: FixtureProfile, index: number): number | null {
  const role = profile.channels[index].role;
  if (!isPixelRole(role) || role === 'pixel') return null;
  return profile.channels.slice(0, index).filter((c) => c.role === role).length + 1;
}

/** Messaggi di conflitto: sovrapposizioni con altre luci o canali oltre il 512. */
export function conflictMessages(fixture: PatchedFixture, all: PatchedFixture[]): string[] {
  const conflicts = conflictIds(all);
  if (!conflicts.has(fixture.id)) return [];
  const out = new Set<string>();
  const end = fixtureEnd(fixture);
  if (end > 512) out.add(`${fixture.label}: occupa fino al canale ${end}, oltre il limite di 512 dell'universo.`);
  for (const o of all) {
    if (o.id === fixture.id || o.universe !== fixture.universe) continue;
    if (fixture.startAddress <= fixtureEnd(o) && o.startAddress <= end) {
      out.add(`${fixture.label} (${fixture.startAddress}–${end}) invade ${o.label} (${o.startAddress}–${fixtureEnd(o)}) nell'universo ${fixture.universe}.`);
    }
  }
  return [...out].sort();
}

interface RowProps {
  index: number;
  channel: ChannelDefinition;
  profile: FixtureProfile;
  absoluteAddress: number;
  mutate: Mutate;
  isDropTarget: boolean;
  onDragStart: (id: string) => void;
  onDragOver: (id: string | null) => void;
  onDrop: (target: string | null) => void;
}

function ChannelRow({ index, channel, profile, absoluteAddress, mutate, isDropTarget, onDragStart, onDragOver, onDrop }: RowProps) {
  const count = profile.channels.length;
  const pn = pixelNumberAt(profile, index);
  const hint = sectionHint(channel.role, pn);
  const roleOptions = SELECTABLE_ROLES.map((r) => ({ value: r, label: ROLE_INFO[r].label }));
  if (channel.role === 'pixel') roleOptions.unshift({ value: 'pixel', label: ROLE_INFO.pixel.label });
  return (
    <div
      className={`chan-row${isDropTarget ? ' drop' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        onDragOver(channel.id);
      }}
      onDragLeave={() => onDragOver(null)}
      onDrop={(e) => {
        e.preventDefault();
        onDrop(channel.id);
      }}
    >
      <div className="row chan-main">
        <span
          className="chan-grip"
          draggable
          title="Trascina per riordinare il canale"
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', channel.id);
            e.dataTransfer.effectAllowed = 'move';
            onDragStart(channel.id);
          }}
          onDragEnd={() => onDragOver(null)}
        >
          <Icon name="grip" size={14} />
        </span>
        <span className="chan-badge">{`CH ${index + 1}`}</span>
        <span className={`chan-dmx${absoluteAddress > 512 ? ' over' : ''}`}>{`DMX ${absoluteAddress}`}</span>
        <TextInput
          value={channel.name}
          placeholder="Nome canale"
          className="grow"
          onChange={(v) =>
            mutate((p) => {
              const c = p.channels.find((x) => x.id === channel.id);
              if (c) c.name = v;
            })
          }
        />
        <Select
          value={channel.role}
          width={210}
          options={roleOptions}
          onChange={(r) => mutate((p) => setRole(p, channel.id, r))}
        />
        <div className="chan-arrows">
          <IconButton icon="chevronUp" size={12} title="Sposta su di una posizione" disabled={index === 0} onClick={() => mutate((p) => nudgeChannel(p, channel.id, -1))} />
          <IconButton icon="chevronDown" size={12} title="Sposta giù di una posizione" disabled={index === count - 1} onClick={() => mutate((p) => nudgeChannel(p, channel.id, 1))} />
        </div>
        <IconButton
          icon="minus"
          danger
          title={count > 1 ? 'Elimina il canale (i successivi scalano di una posizione)' : 'Una fixture deve avere almeno 1 canale'}
          disabled={count <= 1}
          onClick={() => mutate((p) => removeChannel(p, channel.id))}
        />
      </div>
      <div className="row chan-qlab">
        <Icon name="note" size={12} className="chan-qlab-icon" />
        <span className="caption">Parametro QLab</span>
        <TextInput
          mono
          className="grow"
          value={channel.qlabParam ?? ''}
          placeholder={qlabPlaceholder(channel.role, pn)}
          title={`Nome del parametro in QLab per questo canale (opzionale), es. ${qlabPlaceholder(channel.role, pn)}`}
          onChange={(v) =>
            mutate((p) => {
              const c = p.channels.find((x) => x.id === channel.id);
              if (!c) return;
              if (v === '') delete c.qlabParam;
              else c.qlabParam = v;
            })
          }
        />
      </div>
      {hint && <p className="caption chan-hint">{hint}</p>}
    </div>
  );
}

export function ChannelTable({ fixture, fixtures, mutate }: { fixture: PatchedFixture; fixtures: PatchedFixture[]; mutate: Mutate }) {
  const profile = fixture.profile;
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [atEnd, setAtEnd] = useState(false);
  const messages = conflictMessages(fixture, fixtures);

  const drop = (before: string | null) => {
    const moving = dragging;
    setDragging(null);
    setTarget(null);
    setAtEnd(false);
    if (moving) mutate((p) => moveChannel(p, moving, before));
  };

  const items: MenuItem[] = [
    { label: '+ Aggiungi Canale', onClick: () => mutate((p) => addChannels(p, 1)) },
    { label: 'Duplica ultimo canale', onClick: () => mutate((p) => duplicateLastChannel(p)) },
    { label: 'Aggiungi 2 canali', separator: true, onClick: () => mutate((p) => addChannels(p, 2)) },
    { label: 'Aggiungi 4 canali', onClick: () => mutate((p) => addChannels(p, 4)) },
    { label: 'Aggiungi 8 canali', onClick: () => mutate((p) => addChannels(p, 8)) },
    { label: 'Aggiungi LED RGB (3 canali pixel)', separator: true, onClick: () => mutate((p) => addPixelLED(p, false)) },
    { label: 'Aggiungi LED RGBW (4 canali pixel)', onClick: () => mutate((p) => addPixelLED(p, true)) },
  ];

  return (
    <Card
      title="Mappatura canali"
      icon="sliders"
      trailing={
        <>
          <span className="caption mono">{`${profile.channels.length} canali`}</span>
          <DropMenu label="Altro" icon="more" small align="right" items={items} />
        </>
      }
    >
      <div className="stack">
        <Caption>
          {`Indirizzo assoluto calcolato su ${fixture.label}: DMX ${fixture.startAddress} + offset − 1. Trascina la maniglia per riordinare i canali. Il campo «Parametro QLab» è il nome del parametro nella luce QLab (es. Beam12CH.1pan).`}
        </Caption>
        {messages.length > 0 && (
          <div className="conflict-box">
            {messages.map((m) => (
              <div key={m} className="row">
                <Icon name="warning" size={14} />
                <span>{m}</span>
              </div>
            ))}
          </div>
        )}
        <div className="chan-list">
          {profile.channels.map((ch, i) => (
            <ChannelRow
              key={ch.id}
              index={i}
              channel={ch}
              profile={profile}
              absoluteAddress={fixture.startAddress + i}
              mutate={mutate}
              isDropTarget={target === ch.id && dragging !== null && dragging !== ch.id}
              onDragStart={setDragging}
              onDragOver={(id) => {
                setTarget(id);
                if (id) setAtEnd(false);
              }}
              onDrop={drop}
            />
          ))}
          <div
            className={`chan-end${atEnd ? ' drop' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setAtEnd(true);
              setTarget(null);
            }}
            onDragLeave={() => setAtEnd(false)}
            onDrop={(e) => {
              e.preventDefault();
              drop(null);
            }}
            title="Rilascia qui per spostare il canale in fondo"
          />
        </div>
        <div className="row">
          <button type="button" className="btn small" disabled={profile.channels.length >= 512} onClick={() => mutate((p) => addChannels(p, 1))}>
            <Icon name="plus" size={14} />
            <span>Aggiungi Canale</span>
          </button>
        </div>
      </div>
    </Card>
  );
}
