// «Testo / Teleprompter per Marker»: un box di testo per ogni marker e lo script dei Text Cue di QLab 5.
import { useState } from 'react';
import { useProject } from '../context';
import { qlabData, setQLab } from '../model/ops';
import { formatTime, hasLyrics, lyricsFor, markerColor, sortMarkers, withLyrics } from '../model/qlab';
import { buildTextCueScript } from '../model/qlabTextCues';
import { Button, Caption, Card, IconButton, NumField, TextArea, TextInput } from '../ui/widgets';
import { copyText } from './clip';

export function TeleprompterBox() {
  const { doc, edit, audio, notify } = useProject();
  const q = qlabData(doc);
  const [expanded, setExpanded] = useState(true);
  const markers = sortMarkers(q.markers);
  const withText = markers.filter((m) => hasLyrics(q, m.id)).length;

  const copy = async () => {
    const script = buildTextCueScript(q, audio.name, audio.duration);
    const ok = await copyText(script);
    notify(ok ? 'Script Text Cue QLab 5 copiato negli appunti.' : 'Impossibile copiare negli appunti.', ok ? 'info' : 'error');
  };

  return (
    <Card
      title="Testo / Teleprompter per Marker"
      icon="text"
      trailing={<IconButton icon={expanded ? 'chevronUp' : 'chevronDown'} title={expanded ? 'Comprimi' : 'Espandi'} onClick={() => setExpanded((e) => !e)} />}
    >
      {expanded && (
        <div className="stack">
          <Caption>
            Incolla sotto ogni marker il testo (e/o gli accordi) di quella sezione. Lascia vuoto il box nelle parti strumentali (Intro, Assolo, Finale): lì il testo
            precedente si ferma e lo schermo resta nero fino al marker successivo con testo.
          </Caption>
          <div className="row wrap">
            <span className="caption-bold">Video Stage</span>
            <TextInput
              width={300}
              value={q.teleprompterStage}
              placeholder="Vuoto = stage predefinito (es. Teleprompter)"
              onChange={(v) => edit((d) => setQLab(d, { ...qlabData(d), teleprompterStage: v }))}
            />
            <span className="caption-bold">Font</span>
            <IconButton
              icon="minus"
              title="Riduci il font"
              disabled={q.teleprompterFontSize <= 16}
              onClick={() => edit((d) => setQLab(d, { ...qlabData(d), teleprompterFontSize: Math.max(qlabData(d).teleprompterFontSize - 4, 16) }))}
            />
            <NumField
              value={q.teleprompterFontSize}
              min={16}
              max={300}
              step={4}
              width={78}
              suffix="pt"
              onChange={(v) => edit((d) => setQLab(d, { ...qlabData(d), teleprompterFontSize: v }))}
            />
            <IconButton
              icon="plus"
              title="Aumenta il font"
              disabled={q.teleprompterFontSize >= 300}
              onClick={() => edit((d) => setQLab(d, { ...qlabData(d), teleprompterFontSize: Math.min(qlabData(d).teleprompterFontSize + 4, 300) }))}
            />
          </div>

          {markers.length === 0 ? (
            <Caption warn>Nessun marker: importa una traccia o aggiungi marker nella sezione A, qui compariranno i box del testo.</Caption>
          ) : (
            markers.map((m) => (
              <div key={m.id} className="lyric-box">
                <div className="row">
                  <span className="dot" style={{ background: markerColor(m.kind) }} />
                  <b className="mono caption-bold lyric-title">{`[${formatTime(m.time)} — ${m.label === '' ? 'Marker' : m.label}]`}</b>
                  <span className="spacer" />
                  {!hasLyrics(q, m.id) && <span className="caption">strumentale · nessun testo</span>}
                </div>
                <TextArea
                  mono
                  rows={3}
                  value={lyricsFor(q, m.id)}
                  onChange={(text) => edit((d) => setQLab(d, withLyrics(qlabData(d), m.id, text)))}
                />
              </div>
            ))
          )}

          <div className="row wrap">
            <Button icon="check" prominent disabled={markers.length === 0} onClick={() => void copy()}>
              Copia Script Text Cue QLab 5
            </Button>
            <span className="caption">{`${withText} con testo · ${markers.length - withText} strumentali`}</span>
          </div>
          <Caption>
            Lo script crea in QLab 5 un Group Cue in modalità Timeline: un Text Cue per ogni marker con testo (pre wait = tempo del marker) e uno Stop Cue sul testo
            precedente, così non si sovrappongono. Incollalo in Script Editor ed eseguilo con il workspace aperto.
          </Caption>
        </div>
      )}
    </Card>
  );
}
