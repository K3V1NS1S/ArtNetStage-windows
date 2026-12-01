// Sezioni C e D: pacchetto per l'IA (copia / salva) e script restituiti dall'IA (incolla, controlla, copia, esporta).
import { useMemo, useState } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import { useProject } from '../context';
import { involvedFixtures, qlabData } from '../model/ops';
import { buildPackage } from '../model/qlabPackage';
import { analyzeReturned, combineScripts, scriptFileName, type ReturnedScript } from '../model/qlabReturnScripts';
import { backend, errorText } from '../backend';
import { Button, Caption, Card, TextArea } from '../ui/widgets';
import { Icon } from '../ui/icons';
import { copyText, pasteText } from './clip';

function trimExt(name: string | null): string {
  return (name ?? 'ArtNet Stage').replace(/\.[^.]+$/, '');
}

function joinPath(dir: string, name: string): string {
  return dir.replace(/[\\/]+$/, '') + '\\' + name;
}

export function PackageBox() {
  const { doc, audio, notify } = useProject();
  const q = qlabData(doc);
  const lights = involvedFixtures(doc);
  const count = lights.length;

  const build = (): string =>
    buildPackage({
      doc,
      audioName: audio.name,
      analysis: audio.analysis ? { duration: audio.analysis.duration, bpm: audio.analysis.bpm, beats: audio.analysis.beats } : null,
      playerDuration: audio.duration,
    });

  const copy = async () => {
    try {
      const ok = await copyText(build());
      if (ok) notify(`Pacchetto copiato negli appunti (${count} ${count === 1 ? 'luce' : 'luci'}).`);
      else notify('Impossibile copiare negli appunti: usa «Salva Pacchetto .txt».', 'error');
    } catch (e) {
      notify(`Pacchetto non creato: ${errorText(e)}`, 'error');
    }
  };

  const saveFile = async () => {
    try {
      const text = build();
      const path = await save({
        title: 'Salva pacchetto per IA',
        defaultPath: `Pacchetto QLab - ${trimExt(audio.name)}.txt`,
        filters: [{ name: 'Testo', extensions: ['txt'] }],
      });
      if (!path) return;
      await backend.writeText(path, text);
      notify(`Pacchetto salvato: ${path.split(/[\\/]/).pop() ?? path}`);
    } catch (e) {
      notify(`Salvataggio non riuscito: ${errorText(e)}`, 'error');
    }
  };

  return (
    <Card title="C · Pacchetto per l'IA" icon="clipboard">
      <div className="stack">
        <Caption>
          {`Durata, BPM, genere, marker (automatici e personalizzati); per ciascuna delle ${count} luci coinvolte Parametri QLab, legenda dei valori 0–255 e tutte le scelte fatte qui sopra (colori, strobo con Hz e DMX già calcolati, gobo, prisma, pixel, note); regole e un esempio per ottenere ${count} script AppleScript QLab 5 separati e numerati. Va bene per qualsiasi assistente IA.`}
        </Caption>
        <div className="row wrap">
          <Button icon="clipboard" prominent disabled={count === 0} onClick={() => void copy()}>
            Copia Pacchetto per IA
          </Button>
          <Button icon="save" disabled={count === 0} onClick={() => void saveFile()}>
            Salva Pacchetto .txt
          </Button>
        </div>
        {count === 0 && <Caption warn>Includi almeno una luce nella sezione B.</Caption>}
        {q.genre === undefined && <Caption>Suggerimento: scegli il genere musicale nella sezione A, così l'IA calibra movimenti, colori e strobo.</Caption>}
        <Caption>
          Incolla il testo nell'IA, poi incolla ciascuno script ricevuto in uno Script Cue di QLab 5 (oppure nella sezione D per controllarli ed esportarli).
        </Caption>
      </div>
    </Card>
  );
}

function ScriptRow({ script, total }: { script: ReturnedScript; total: number }) {
  const { notify } = useProject();
  const [shown, setShown] = useState(false);
  const label = script.fixtureLabel ?? script.headerLabel ?? `Script ${script.index + 1}`;
  const ok = script.issues.length === 0;
  return (
    <div className={`ret-row${ok ? '' : ' bad'}`}>
      <div className="row wrap">
        <Icon name={ok ? 'check' : 'warning'} size={15} className={ok ? 'ok' : 'warn'} />
        <b>{`${script.index + 1} di ${total} · ${label}`}</b>
        <span className="caption">{`${script.cueCount} cue Light · ${script.commandCount} comandi`}</span>
        <span className="spacer" />
        <Button small onClick={() => setShown((s) => !s)}>
          {shown ? 'Nascondi' : 'Mostra'}
        </Button>
        <Button
          small
          icon="copy"
          onClick={() =>
            void copyText(script.body + '\n').then((done) =>
              notify(done ? `Script «${label}» copiato negli appunti.` : 'Impossibile copiare negli appunti.', done ? 'info' : 'error'),
            )
          }
        >
          Copia
        </Button>
      </div>
      {script.issues.map((m) => (
        <p key={m} className="caption warn">
          {m}
        </p>
      ))}
      {shown && <pre className="ret-pre selectable">{script.body}</pre>}
    </div>
  );
}

export function ReturnScriptsBox() {
  const { doc, notify } = useProject();
  const [text, setText] = useState('');
  const lights = involvedFixtures(doc);
  const report = useMemo(() => analyzeReturned(text, lights), [text, doc]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = report.scripts.length;

  const paste = async () => {
    const t = await pasteText();
    if (t === null) notify('Impossibile leggere gli appunti: incolla il testo nel campo con Ctrl+V.', 'error');
    else setText(t);
  };

  const exportFiles = async () => {
    try {
      const dir = await open({ title: 'Scegli la cartella in cui salvare gli script', directory: true, multiple: false });
      if (typeof dir !== 'string') return;
      for (const s of report.scripts) {
        const name = scriptFileName(s.index, s.fixtureLabel ?? s.headerLabel, total);
        await backend.writeText(joinPath(dir, name), s.body + '\n');
      }
      notify(`${total} ${total === 1 ? 'script salvato' : 'script salvati'} in ${dir}.`);
    } catch (e) {
      notify(`Esportazione non riuscita: ${errorText(e)}`, 'error');
    }
  };

  const exportOne = async () => {
    try {
      const path = await save({
        title: 'Salva tutti gli script in un file',
        defaultPath: 'Tutti gli script.applescript',
        filters: [{ name: 'AppleScript', extensions: ['applescript', 'txt'] }],
      });
      if (!path) return;
      await backend.writeText(path, combineScripts(report.scripts));
      notify(`Script salvati: ${path.split(/[\\/]/).pop() ?? path}`);
    } catch (e) {
      notify(`Salvataggio non riuscito: ${errorText(e)}`, 'error');
    }
  };

  return (
    <Card title={`D · Script restituiti dall'IA (${lights.length} attesi)`} icon="doc">
      <div className="stack">
        <Caption>
          {`Incolla qui la risposta dell'IA: viene divisa in ${lights.length} script (uno per luce coinvolta, nell'ordine della catena) e controllata — cue Light, nomi dei parametri QLab mappati nella scheda Luci e valori interi 0–255. Poi copia ogni script in uno Script Cue di QLab 5 oppure esportali in file .applescript.`}
        </Caption>
        <TextArea
          mono
          rows={8}
          value={text}
          placeholder={'-- === SCRIPT 1 di N · Nome luce ===\ntell application id "com.figure53.QLab.5" to tell front workspace\n…\nend tell'}
          onChange={setText}
        />
        <div className="row wrap">
          <Button small icon="clipboard" onClick={() => void paste()}>
            Incolla dagli appunti
          </Button>
          <Button small disabled={text === ''} onClick={() => setText('')}>
            Svuota
          </Button>
          <span className="spacer" />
          <Button
            small
            icon="copy"
            disabled={total === 0}
            onClick={() =>
              void copyText(combineScripts(report.scripts)).then((ok) =>
                notify(ok ? 'Tutti gli script copiati negli appunti.' : 'Impossibile copiare negli appunti.', ok ? 'info' : 'error'),
              )
            }
          >
            Copia tutti
          </Button>
          <Button small icon="save" disabled={total === 0} onClick={() => void exportFiles()}>
            {`Esporta ${total || 'N'} file .applescript…`}
          </Button>
          <Button small disabled={total === 0} onClick={() => void exportOne()}>
            Salva in un solo file…
          </Button>
        </div>
        {text.trim() !== '' && (
          <p className="caption-bold">{`${total} ${total === 1 ? 'script trovato' : 'script trovati'} su ${report.expected} attesi`}</p>
        )}
        {report.issues.map((m) => (
          <p key={m} className="caption warn">
            {m}
          </p>
        ))}
        {report.scripts.map((s) => (
          <ScriptRow key={s.index} script={s} total={total} />
        ))}
      </div>
    </Card>
  );
}
