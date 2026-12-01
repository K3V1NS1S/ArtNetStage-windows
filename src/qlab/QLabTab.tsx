// Scheda «QLab»: traccia audio e marker (A), luci coinvolte (B), testi (teleprompter), pacchetto per l'IA (C) e
// script restituiti (D). Scorciatoie: Spazio = Play/Pausa, ⌫ / Canc = elimina il marker selezionato.
import { useEffect, useMemo, useState } from 'react';
import { useProject } from '../context';
import { qlabData, setQLab } from '../model/ops';
import { withMarkerAdded, withMarkerLabel, withMarkerRemoved, withMarkerTime } from '../model/qlab';
import { newId } from '../model/uuid';
import { Caption, isTypingTarget } from '../ui/widgets';
import { AudioBox, type MarkerActions } from './AudioBox';
import { LightsBox } from './LightOptions';
import { PackageBox, ReturnScriptsBox } from './PackageBox';
import { TeleprompterBox } from './Teleprompter';

export function QLabTab() {
  const { doc, edit, audio, active } = useProject();
  const [selectedRaw, setSelected] = useState<string | null>(null);
  const q = qlabData(doc);
  const selected = selectedRaw !== null && q.markers.some((m) => m.id === selectedRaw) ? selectedRaw : null;
  const duration = audio.duration;

  const actions = useMemo<MarkerActions>(
    () => ({
      add: (time) => {
        const id = newId();
        edit((d) => setQLab(d, withMarkerAdded(qlabData(d), time, undefined, id).q));
        setSelected(id);
      },
      move: (id, time) => edit((d) => setQLab(d, withMarkerTime(qlabData(d), id, time, duration))),
      label: (id, label) => edit((d) => setQLab(d, withMarkerLabel(qlabData(d), id, label))),
      remove: (id) => {
        edit((d) => setQLab(d, withMarkerRemoved(qlabData(d), id)));
        setSelected((cur) => (cur === id ? null : cur));
      },
    }),
    [edit, duration],
  );

  // Tasti rapidi: solo con la scheda QLab in primo piano e fuori dai campi di testo.
  useEffect(() => {
    if (!active) return;
    const blocked = (e: KeyboardEvent) =>
      e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target) || document.querySelector('.modal-backdrop') !== null;
    const onDown = (e: KeyboardEvent) => {
      if (blocked(e)) return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) audio.togglePlay();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
        e.preventDefault();
        actions.remove(selected);
      }
    };
    // Anche al rilascio: così Spazio non «preme» il pulsante che ha il fuoco.
    const onUp = (e: KeyboardEvent) => {
      if (blocked(e)) return;
      if (e.key === ' ' || e.code === 'Space') e.preventDefault();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [active, audio, selected, actions]);

  return (
    <div className="qlab">
      <div className="qlab-col">
        <Caption>
          Prepara qui il progetto QLab 5 senza un Mac: importa la traccia, metti i marker, scegli le luci e le loro opzioni, poi copia il pacchetto per l'IA e incolla gli
          script ricevuti in QLab 5. L'analisi dell'audio avviene tutta in locale.
        </Caption>
        <AudioBox selectedId={selected} onSelect={setSelected} actions={actions} />
        <LightsBox />
        <TeleprompterBox />
        <PackageBox />
        <ReturnScriptsBox />
      </div>
    </div>
  );
}
