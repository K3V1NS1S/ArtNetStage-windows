// Scheda «Luci»: catena delle luci (aggiungi, duplica, elimina, riordina, indirizzi DMX) e modifica del profilo.
import { useMemo, useState } from 'react';
import type { FixtureProfile, FixtureType, PatchedFixture } from '../model/types';
import { useProject } from '../context';
import {
  addFixture,
  addFixtureInSeries,
  autoPatch,
  conflictIds,
  duplicateFixture,
  fixtureEnd,
  moveFixture,
  removeFixture,
  repatchChain,
  updateFixture,
  updateProfile,
} from '../model/ops';
import { PRESET_ENTRIES, blankProfile, isPresetId } from '../model/presets';
import { Button, Caption, Card, IconButton, Modal, NumField, Select, TextInput } from '../ui/widgets';
import { Icon, type IconName } from '../ui/icons';
import { ProfileEditor } from './ProfileEditor';
import type { Mutate } from './OpticsBoxes';

function typeIcon(t: FixtureType): IconName {
  switch (t) {
    case 'Moving Head Beam':
    case 'Moving Head Spot':
      return 'scope';
    case 'PAR LED':
      return 'bulb';
    case 'Barra LED Multi-Pixel':
      return 'pixels';
    case 'Wall Wash':
      return 'theater';
    default:
      return 'cloud';
  }
}

const pad3 = (n: number) => String(n).padStart(3, '0');

/** Voce del selettore «Luce da aggiungere»: preset, profilo vuoto o profilo già presente nella libreria del progetto. */
interface Choice {
  value: string;
  label: string;
  make: () => FixtureProfile;
}

export function LuciTab() {
  const { doc, edit, notify } = useProject();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [choiceKey, setChoiceKey] = useState('preset:mover');
  const [newUniverse, setNewUniverse] = useState(0);
  const [newAddress, setNewAddress] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const fixtures = doc.fixtures;
  const conflicts = useMemo(() => conflictIds(fixtures), [fixtures]);
  const selected: PatchedFixture | undefined = fixtures.find((f) => f.id === selectedId) ?? fixtures[0];

  const choices = useMemo<Choice[]>(() => {
    const out: Choice[] = PRESET_ENTRIES.map((e) => ({ value: `preset:${e.key}`, label: `${e.title} — ${e.subtitle}`, make: e.make }));
    out.push({ value: 'blank', label: 'Profilo vuoto (PAR LED a 4 canali) — personalizzabile', make: blankProfile });
    const seen = new Set<string>();
    for (const p of doc.library ?? []) {
      if (isPresetId(p.id) || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push({ value: `lib:${p.id}`, label: `Dal progetto: ${p.modelName} — ${p.channels.length} ch`, make: () => p });
    }
    return out;
  }, [doc.library]);
  const choice = choices.find((c) => c.value === choiceKey) ?? choices[0];

  const mutate: Mutate | null = selected ? (fn) => edit((d) => updateProfile(d, selected.id, fn)) : null;

  // Il nuovo documento si calcola qui (non dentro `edit`): l'id della luce creata serve subito per selezionarla.
  const add = (series: boolean) => {
    const profile = choice.make();
    const r = series ? addFixtureInSeries(doc, profile) : addFixture(doc, profile, newUniverse, newAddress);
    edit(() => r.doc);
    setSelectedId(r.id);
    if (!series) {
      // L'indirizzo proposto per la prossima luce è il primo canale libero dopo questa.
      const f = r.doc.fixtures.find((x) => x.id === r.id);
      if (f) {
        const next = fixtureEnd(f) + 1;
        if (next <= 512) {
          setNewUniverse(f.universe);
          setNewAddress(next);
        } else if (f.universe < 15) {
          setNewUniverse(f.universe + 1);
          setNewAddress(1);
        }
      }
    }
  };

  const duplicate = () => {
    if (!selected) return;
    const r = duplicateFixture(doc, selected.id);
    if (!r) return;
    edit(() => r.doc);
    setSelectedId(r.id);
  };

  const remove = (id: string) => {
    const i = fixtures.findIndex((f) => f.id === id);
    const next = fixtures[i + 1] ?? fixtures[i - 1];
    edit((d) => removeFixture(d, id));
    setSelectedId(next ? next.id : null);
    setConfirmDelete(null);
  };

  const pending = fixtures.find((f) => f.id === confirmDelete);
  const selIndex = selected ? fixtures.findIndex((f) => f.id === selected.id) : -1;

  return (
    <div className="luci">
      <div className="luci-left">
        <Card title="Aggiungi luce" icon="plus">
          <div className="stack">
            <Select value={choice.value} options={choices.map((c) => ({ value: c.value, label: c.label }))} onChange={setChoiceKey} width="100%" />
            <div className="row wrap">
              <span className="caption">Universo</span>
              <NumField value={newUniverse} min={0} max={15} width={64} onChange={setNewUniverse} />
              <span className="caption">Indirizzo</span>
              <NumField value={newAddress} min={1} max={512} width={72} onChange={setNewAddress} />
            </div>
            <div className="row wrap">
              <Button icon="plus" small onClick={() => add(false)}>
                Aggiungi
              </Button>
              <Button icon="link" small prominent onClick={() => add(true)} title="Primo canale libero dopo l'ultima luce della catena">
                Collega in serie (auto-catena)
              </Button>
              <Button
                small
                title="Riassegna tutte le luci in sequenza da Universo 0 / canale 1"
                disabled={fixtures.length === 0}
                onClick={() => {
                  edit((d) => repatchChain(d));
                  notify('Catena ricalcolata da Universo 0 / canale 1.');
                }}
              >
                Ricalcola catena
              </Button>
            </div>
          </div>
        </Card>

        <Card
          title={`Luci del progetto (${fixtures.length})`}
          icon="bulb"
          trailing={
            <>
              <IconButton icon="arrowUp" title="Sposta la luce su nella catena" disabled={selIndex <= 0} onClick={() => selected && edit((d) => moveFixture(d, selected.id, -1))} />
              <IconButton icon="arrowDown" title="Sposta la luce giù nella catena" disabled={selIndex < 0 || selIndex >= fixtures.length - 1} onClick={() => selected && edit((d) => moveFixture(d, selected.id, 1))} />
              <IconButton icon="copy" title="Duplica la luce selezionata (in fondo alla catena)" disabled={!selected} onClick={duplicate} />
              <IconButton icon="trash" danger title="Elimina la luce selezionata" disabled={!selected} onClick={() => selected && setConfirmDelete(selected.id)} />
            </>
          }
        >
          {conflicts.size > 0 && (
            <div className="conflict-box">
              <div className="row">
                <Icon name="warning" size={14} />
                <span>{`Conflitto di indirizzi DMX: ${conflicts.size} luci si sovrappongono o escono dall'universo (canale > 512).`}</span>
              </div>
            </div>
          )}
          {fixtures.length === 0 ? (
            <Caption>Nessuna luce. Aggiungine una dal menu qui sopra: serve per mappare i parametri QLab e scegliere le «Luci coinvolte».</Caption>
          ) : (
            <div className="fixture-list" role="listbox" aria-label="Luci del progetto">
              {fixtures.map((f) => {
                const conflict = conflicts.has(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="option"
                    aria-selected={f.id === selected?.id}
                    className={`fixture-row${f.id === selected?.id ? ' on' : ''}`}
                    onClick={() => setSelectedId(f.id)}
                  >
                    <Icon name={typeIcon(f.profile.type)} size={17} />
                    <span className="fixture-names">
                      <b>{f.label}</b>
                      <small>{f.profile.modelName}</small>
                    </span>
                    {conflict && (
                      <span className="fixture-conflict">
                        <Icon name="warning" size={12} />
                        Conflitto
                      </span>
                    )}
                    <span className={`mono fixture-addr${conflict ? ' bad' : ''}`}>{`U${f.universe}  ${pad3(f.startAddress)}–${pad3(fixtureEnd(f))}`}</span>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <div className="luci-right">
        {selected && mutate ? (
          <>
            <Card title="Luce selezionata" icon="sliders">
              <div className="stack">
                <div className="row">
                  <TextInput
                    value={selected.label}
                    placeholder="Nome"
                    className="grow"
                    onChange={(v) => edit((d) => updateFixture(d, selected.id, { label: v }))}
                  />
                </div>
                <div className="row wrap">
                  <span className="caption">Universo</span>
                  <NumField value={selected.universe} min={0} max={15} width={64} onChange={(v) => edit((d) => updateFixture(d, selected.id, { universe: v }))} />
                  <span className="caption">Indirizzo iniziale</span>
                  <NumField value={selected.startAddress} min={1} max={512} width={72} onChange={(v) => edit((d) => updateFixture(d, selected.id, { startAddress: v }))} />
                  <span className={`caption${fixtureEnd(selected) > 512 ? ' warn' : ''}`}>{`Indirizzo finale: ${fixtureEnd(selected)} (${selected.profile.channels.length} canali)`}</span>
                  <span className="spacer" />
                  <Button small onClick={() => edit((d) => autoPatch(d, selected.id))}>
                    Collega in serie dopo la precedente
                  </Button>
                </div>
                {conflicts.has(selected.id) && (
                  <Caption warn>Indirizzi sovrapposti ad un'altra luce sullo stesso universo.</Caption>
                )}
                <Caption>Ogni luce ha un profilo indipendente: modificare i canali di questa luce non cambia le altre, anche se sono nate dallo stesso preset.</Caption>
              </div>
            </Card>
            <ProfileEditor key={selected.id} fixture={selected} fixtures={fixtures} mutate={mutate} />
          </>
        ) : (
          <div className="empty-state">
            <Icon name="bulb" size={34} />
            <p>Seleziona o aggiungi una luce per modificarne indirizzo, canali e parametri QLab.</p>
          </div>
        )}
      </div>

      {pending && (
        <Modal
          title="Eliminare la luce?"
          onClose={() => setConfirmDelete(null)}
          actions={[
            { label: 'Annulla', onClick: () => setConfirmDelete(null) },
            { label: 'Elimina', danger: true, prominent: true, onClick: () => remove(pending.id) },
          ]}
        >
          <p>{`«${pending.label}» verrà rimossa dalla catena e dalle «Luci coinvolte» della scheda QLab.`}</p>
        </Modal>
      )}
    </div>
  );
}
