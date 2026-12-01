// «Copia Script Text Cue QLab 5»: script AppleScript deterministico (nessuna IA) che crea un Group Cue in modalità
// Timeline con un Text Cue per ogni marker che ha testo e gli Stop Cue per le parti strumentali.
// Porting di `QLabTextCues.swift`.

import type { QLabData } from './types';
import { APP_VERSION } from './project';
import { formatTime, hasLyrics, lyricsFor, secondsText } from './qlab';

/** Testo AppleScript tra virgolette: `\` e `"` protetti, a capo resi con `linefeed`. */
export function asString(s: string): string {
  const unified = s.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return unified
    .split('\n')
    .map((line) => `"${line.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)
    .join(' & linefeed & ');
}

/** Per i comandi eseguiti con `run script` (testo dentro testo): nome senza apici né barre. */
export function plainName(s: string): string {
  return s.replace(/\\/g, ' ').replace(/"/g, ' ').trim();
}

function trimNewlines(s: string): string {
  return s.replace(/^[\r\n]+|[\r\n]+$/g, '');
}

/** Script completo, sempre identico a parità di marker, testi e opzioni. */
export function buildTextCueScript(q: QLabData, audioName: string | null, duration: number): string {
  const sorted = [...q.markers].sort((a, b) => a.time - b.time);
  const stage = plainName(q.teleprompterStage);
  const size = Math.round(Math.min(Math.max(q.teleprompterFontSize, 12), 300));
  const baseName = audioName ? audioName.replace(/\.[^./\\]+$/, '') : null;
  const title = 'Teleprompter' + (baseName !== null ? ' — ' + baseName : '');

  let s = `-- ArtNet Stage ${APP_VERSION} · Text Cue sincronizzati ai marker (QLab 5)\n`;
  s += `-- ${sorted.length} marker · ${sorted.filter((m) => hasLyrics(q, m.id)).length} con testo · schermata nera nelle sezioni senza testo\n`;
  s += "-- Un Group Cue in modalità Timeline: ogni cue parte al tempo del marker (pre wait = secondi dall'inizio del brano).\n";
  s += '-- Font, dimensione e Video Stage sono impostati con tentativi silenziosi (try): se la tua versione di QLab\n';
  s += "-- non li accetta, regola il primo Text Cue nell'Inspector e duplicalo.\n\n";

  s += 'on qlTry(cmd)\n';
  s += '    try\n';
  s += '        run script "tell application id \\"com.figure53.QLab.5\\" to tell front workspace to " & cmd\n';
  s += '    end try\n';
  s += 'end qlTry\n\n';

  s += 'tell application id "com.figure53.QLab.5" to tell front workspace\n';
  s += '    make type "Group"\n';
  s += '    set grp to last item of (selected as list)\n';
  s += `    set q name of grp to ${asString(title)}\n`;
  s += '    set mode of grp to timeline\n';
  s += '    set grpID to uniqueID of grp\n';

  let activeVar: string | null = null; // variabile AppleScript con l'id del Text Cue attualmente a schermo
  let activeLabel = '';
  let n = 0;

  const stopCue = (t: number, target: string, name: string): void => {
    s += `\n    -- ${formatTime(t)} · Stop: ${name}\n`;
    s += '    make type "Stop"\n';
    s += '    set c to last item of (selected as list)\n';
    s += `    set q name of c to ${asString('Stop testo — ' + name)}\n`;
    s += `    set cue target of c to cue id ${target}\n`;
    s += `    set pre wait of c to ${secondsText(t)}\n`;
    s += '    set cID to uniqueID of c\n';
    s += '    move cue id cID to end of cue id grpID\n';
  };

  for (const m of sorted) {
    const name = m.label === '' ? 'Marker' : m.label;
    if (hasLyrics(q, m.id)) {
      // Il testo precedente si spegne al timestamp di questo marker, così i testi non si sovrappongono.
      if (activeVar !== null) stopCue(m.time, activeVar, activeLabel);
      n += 1;
      const v = `textID${n}`;
      const body = trimNewlines(lyricsFor(q, m.id));
      s += `\n    -- ${formatTime(m.time)} · ${name}\n`;
      s += '    make type "Text"\n';
      s += '    set c to last item of (selected as list)\n';
      s += `    set q name of c to ${asString('Testo — ' + name)}\n`;
      s += `    set text of c to ${asString(body)}\n`;
      s += `    set pre wait of c to ${secondsText(m.time)}\n`;
      s += `    set ${v} to uniqueID of c\n`;
      s += `    move cue id ${v} to end of cue id grpID\n`;
      if (stage !== '') {
        s += `    my qlTry("set surface name of cue id \\"" & ${v} & "\\" to \\"${stage}\\"")\n`;
      }
      s += `    my qlTry("set text format of cue id \\"" & ${v} & "\\" to {font family:\\"Helvetica Neue\\", font size:${size}, alignment:center}")\n`;
      activeVar = v;
      activeLabel = name;
    } else if (activeVar !== null) {
      // Sezione strumentale: si ferma il testo precedente e lo schermo resta nero fino al prossimo marker con testo.
      stopCue(m.time, activeVar, activeLabel);
      activeVar = null;
    } else {
      s += `\n    -- ${formatTime(m.time)} · ${name}: nessun testo (schermo già nero, niente da fermare)\n`;
    }
  }

  // Ultimo testo ancora a schermo: si spegne a fine traccia.
  if (activeVar !== null && duration > (sorted.length > 0 ? sorted[sorted.length - 1].time : 0)) {
    stopCue(duration, activeVar, activeLabel);
  }

  s += 'end tell\n';
  return s;
}
