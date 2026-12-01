// «Copia Pacchetto per IA»: testo tecnico completo che chiede a un assistente IA N script AppleScript per QLab 5,
// uno per ogni luce coinvolta, usando solo i nomi dei parametri mappati. Porting di `buildPackage()` di macOS.

import type { ChannelRole, FixtureProfile, PatchedFixture, QLabData, QLabMarker, ProjectDoc } from './types';
import { ROLE_INFO, hasChannel, isPixelRole, pixelLayout, qlabHasColor, qlabUsesColorWheel } from './profile';
import {
  CUSTOM_GENRE,
  QLabColor,
  QLabDMX,
  configFor,
  divisionMultiplier,
  fmtG,
  formatTime,
  genreStyle,
  pixelStateAt,
  secondsText,
} from './qlab';
import { involvedFixtures, qlabData } from './ops';

/** Come `String(format: "%.Nf")`: arrotondamento al pari sui casi esattamente a metà. */
export function fixedC(n: number, digits: number): string {
  if (!Number.isFinite(n)) return (0).toFixed(digits);
  const scale = Math.pow(10, digits);
  const scaled = n * scale;
  const floor = Math.floor(scaled);
  if (scaled - floor === 0.5) {
    const even = floor % 2 === 0 ? floor : floor + 1;
    return (even / scale).toFixed(digits);
  }
  return n.toFixed(digits);
}

/** Analisi del brano utile al pacchetto (sottoinsieme di `AudioAnalysis`). */
export interface PackageAnalysis {
  duration: number;
  bpm?: number;
  beats: number[];
}

export interface PackageInput {
  doc: ProjectDoc;
  /** Nome del file audio caricato (null = nessuna traccia). */
  audioName: string | null;
  analysis: PackageAnalysis | null;
  /** Durata del player quando l'analisi non c'è (0 = sconosciuta). */
  playerDuration: number;
}

const HIDDEN_ROLES: ReadonlySet<ChannelRole> = new Set<ChannelRole>(['panFine', 'tiltFine', 'reset', 'macro', 'custom']);

function clean(s: string | undefined): string | null {
  if (s === undefined) return null;
  const t = s.trim();
  return t === '' ? null : t;
}

function param(p: FixtureProfile, role: ChannelRole): string | null {
  const ch = p.channels.find((c) => c.role === role);
  return ch ? clean(ch.qlabParam) : null;
}

function legend(f: PatchedFixture): string {
  const p = f.profile;
  const has = (r: ChannelRole) => hasChannel(p, r);
  const name = (r: ChannelRole) => {
    const q = param(p, r);
    return q ? `\`${q}\`` : '(parametro non mappato)';
  };
  let out = '';

  out += `- Dimmer ${has('dimmer') ? name('dimmer') + ': ' : ''}numero intero 0–255 (0 = spento, 255 = massima intensità).\n`;
  if (has('pan') || has('tilt')) {
    const names: string[] = [];
    if (has('pan')) names.push(`Pan ${name('pan')}`);
    if (has('tilt')) names.push(`Tilt ${name('tilt')}`);
    out += `- ${names.join(', ')}: numeri interi 0–255, con 128 = centro.\n`;
    if (has('panTiltSpeed')) {
      out += `- Pan/Tilt Speed ${name('panTiltSpeed')}: imposta \`0\` nel setup iniziale per ottenere la risposta immediata dei motori.\n`;
    }
  }
  const wheel = p.channels.find((c) => c.role === 'colorWheel');
  if (wheel) {
    out += `- Color Wheel ${name('colorWheel')}: usa solo questi valori interi 0–255 (un valore qualsiasi dentro l'intervallo seleziona quel colore):\n`;
    if (wheel.wheelSlots.length === 0) out += '  - (nessun colore configurato: usa 0)\n';
    for (const slot of [...wheel.wheelSlots].sort((a, b) => a.from - b.from)) {
      out += `  - ${slot.from}–${slot.to} = ${slot.name}\n`;
    }
  }
  const hasRGB = has('red') || has('green') || has('blue');
  if (hasRGB) {
    const white = has('white');
    const names: string[] = [];
    if (has('red')) names.push(`Rosso ${name('red')}`);
    if (has('green')) names.push(`Verde ${name('green')}`);
    if (has('blue')) names.push(`Blu ${name('blue')}`);
    if (white) names.push(`Bianco ${name('white')}`);
    out += `- Colore a miscelazione additiva ${white ? 'RGBW' : 'RGB'}: ${names.join(', ')}, ciascuno un numero intero 0–255. `;
    out += white
      ? 'Esempi: Rosso 255,0,0,0 · Verde 0,255,0,0 · Blu 0,0,255,0 · Bianco 0,0,0,255 (oppure 255,255,255,0).\n'
      : 'Esempi: Rosso 255,0,0 · Verde 0,255,0 · Blu 0,0,255 · Bianco 255,255,255.\n';
  }
  const layout = pixelLayout(p);
  if (layout.length > 1) {
    const hasW = layout.some((px) => px.w !== undefined);
    out += `- Barra multi-pixel: **${layout.length} pixel indipendenti** (Pixel 1 … Pixel ${layout.length}), ciascuno ${hasW ? 'RGBW' : 'RGB'} con i propri parametri QLab (vedi tabella). `;
    out += 'Puoi programmare sia accensioni uniformi su tutta la barra sia effetti pixel: onde, simmetrie centro-lati, inseguimenti (chase) a tempo di beat.\n';
  }
  if (has('strobe')) {
    out += `- Strobe ${name('strobe')}: \`${p.strobeOffFrom}\`–\`${p.strobeOffTo}\` = shutter aperto, nessuno strobo (usa \`0\` per spegnerlo); \`${p.strobeActiveFrom}\`–\`${p.strobeActiveTo}\` = strobo attivo, più il valore è alto più è veloce.\n`;
  }
  if (has('gobo')) {
    out += `- Gobo ${name('gobo')}: valori interi 0–255, \`0\` = gobo aperto.`;
    if (p.gobos.length === 0) out += '\n';
    else {
      out += ' Intervalli:\n';
      for (const g of [...p.gobos].sort((a, b) => a.from - b.from)) out += `  - ${g.from}–${g.to} = ${g.name}\n`;
    }
  }
  if (has('prism')) {
    out += `- Prism ${name('prism')}, 3 intervalli: \`${p.prismOffFrom}\`–\`${p.prismOffTo}\` = prisma spento (usa \`0\`); \`${p.prismStaticFrom}\`–\`${p.prismStaticTo}\` = prisma inserito fisso; \`${p.prismRotFrom}\`–\`${p.prismRotTo}\` = prisma inserito in rotazione (più alto = più veloce).\n`;
  }
  if (has('prismRotation')) {
    out += `- Prism Rotation ${name('prismRotation')}: \`0\` = ferma, \`1\`–\`255\` = rotazione sempre più veloce (agisce a prisma inserito).\n`;
  }
  return out;
}

function phrase(markers: QLabMarker[], markerID: string | undefined): string {
  const m = markerID ? markers.find((x) => x.id.toUpperCase() === markerID.toUpperCase()) : undefined;
  if (!m) return 'per tutto il brano';
  return `dal marker «${m.label}» (${formatTime(m.time)} = ${secondsText(m.time)} s) in poi, fino alla scelta successiva`;
}

function choices(f: PatchedFixture, q: QLabData, bpm: number | undefined): string {
  const p = f.profile;
  const cfg = configFor(q, f.id);
  let out = '';

  // Colori
  const wheel = p.channels.find((c) => c.role === 'colorWheel');
  const usesWheel = qlabUsesColorWheel(p);
  if (qlabHasColor(p)) {
    const hasWhite = hasChannel(p, 'white') || pixelLayout(p).some((px) => px.w !== undefined);
    const kind = usesWheel ? 'ruota colori' : hasWhite ? 'RGBW' : 'RGB';
    out += `- **Colori** (${kind}): `;
    if (cfg.colors.length === 0) {
      out += 'nessuna scelta dell\'utente: proponi tu una palette coerente con il genere e con le sezioni.\n';
    } else {
      out += 'sequenza scelta dall\'utente, in quest\'ordine:\n';
      cfg.colors.forEach((c, i) => {
        const slot = usesWheel && c.slotID ? wheel?.wheelSlots.find((s) => s.id.toUpperCase() === c.slotID!.toUpperCase()) : undefined;
        if (usesWheel && slot) {
          out += `  ${i + 1}. ${slot.name} — slot della ruota DMX ${slot.from}–${slot.to}: usa il valore intero \`${QLabDMX.mid(slot.from, slot.to)}\` — ${phrase(q.markers, c.markerID)}\n`;
        } else if (!usesWheel) {
          const rgb = QLabColor.rgb(c.hex);
          out += `  ${i + 1}. \`${c.hex.toUpperCase()}\` = R ${rgb.r}, G ${rgb.g}, B ${rgb.b} — ${phrase(q.markers, c.markerID)}\n`;
        }
      });
      out += `  Passaggio da un colore al successivo: **${cfg.transition.toUpperCase()}** — `;
      out += cfg.transition === 'Netto'
        ? 'cambio istantaneo (`set duration of newCue to 0.0`).\n'
        : 'dissolvenza fluida (`duration` maggiore di 0, es. 0.5–2.0 s).\n';
    }
  }

  // Strobo
  if (hasChannel(p, 'strobe')) {
    const sq = param(p, 'strobe');
    const sp = sq ? `\`${sq}\`` : '(parametro non mappato)';
    const open = QLabDMX.strobeOpen(p);
    if (!cfg.strobePresent) {
      out += `- **Strobo: ASSENTE.** Tieni ${sp} rigorosamente a \`${open}\` (shutter aperto: intervallo «Strobo spento (Open)» \`${p.strobeOffFrom}\`–\`${p.strobeOffTo}\`) in TUTTE le cue di questa luce, setup iniziale incluso. Non usare nessun altro valore.\n`;
    } else {
      out += `- **Strobo: PRESENTE** su ${sp}, suddivisione musicale **${cfg.strobeDivision}**. `;
      out += `Intervallo attivo \`${p.strobeActiveFrom}\`–\`${p.strobeActiveTo}\` (frequenza massima ${fmtG(p.strobeMaxHz)} Hz); l'intervallo «Open» \`${p.strobeOffFrom}\`–\`${p.strobeOffTo}\` NON va usato per lampeggiare: quando non deve strobare riporta il parametro a \`${open}\`. `;
      out += `Formula: DMX = ${p.strobeActiveFrom} + Hz / ${fmtG(p.strobeMaxHz)} × (${p.strobeActiveTo} − ${p.strobeActiveFrom}), limitato a ${p.strobeActiveFrom}–${p.strobeActiveTo}.\n`;
      if (bpm !== undefined && bpm > 0) {
        const mult = divisionMultiplier(cfg.strobeDivision);
        if (mult !== null) {
          const r = QLabDMX.strobe(p, bpm, mult);
          out += `  Già calcolato con ${fixedC(bpm, 1)} BPM: ${fixedC(r.hz, 2)} Hz → **valore DMX \`${r.dmx}\`** (${fixedC(r.normalized * 100, 0)} %)${r.clamped ? ', limitato al massimo della fixture' : ''}.\n`;
        } else {
          const lo = QLabDMX.strobe(p, bpm, 2);
          const hi = QLabDMX.strobe(p, bpm, 8);
          out += `  Random: varia a caso il valore a ogni colpo tra \`${lo.dmx}\` (1/8 = ${fixedC(lo.hz, 2)} Hz) e \`${hi.dmx}\` (1/32 = ${fixedC(hi.hz, 2)} Hz), restando sempre dentro \`${p.strobeActiveFrom}\`–\`${p.strobeActiveTo}\`.\n`;
        }
      } else {
        out += '  BPM non disponibile: calcola i Hz dal BPM del brano (Hz = BPM / 60 × moltiplicatore, dove 1/4 = ×1, 1/8 = ×2, 1/16 = ×4, 1/32 = ×8, 1/2 = ×0.5, 1/1 = ×0.25).\n';
      }
    }
  }

  // Gobo
  if (hasChannel(p, 'gobo')) {
    const gq = param(p, 'gobo');
    const gp = gq ? `\`${gq}\`` : '(parametro non mappato)';
    if (!cfg.goboPresent) {
      out += `- **Gobo: ASSENTE.** Tieni ${gp} a \`0\` (gobo aperto) in tutte le cue.\n`;
    } else if (cfg.goboSteps.length === 0) {
      out += `- **Gobo: PRESENTE** su ${gp}: scegli tu i gobo tra quelli mappati nella legenda.\n`;
    } else {
      out += `- **Gobo: PRESENTE** su ${gp}, gobo scelti dall'utente:\n`;
      cfg.goboSteps.forEach((st, i) => {
        const g = p.gobos.find((x) => x.id.toUpperCase() === st.slotID.toUpperCase());
        if (g) out += `  ${i + 1}. ${g.name} — DMX ${g.from}–${g.to}: usa \`${QLabDMX.mid(g.from, g.to)}\` — ${phrase(q.markers, st.markerID)}\n`;
      });
    }
  }

  // Prisma
  if (hasChannel(p, 'prism')) {
    const pq = param(p, 'prism');
    const pp = pq ? `\`${pq}\`` : '(parametro non mappato)';
    if (!cfg.prismPresent) {
      out += `- **Prisma: ASSENTE.** Tieni ${pp} a \`${p.prismOffFrom}\` (prisma spento) in tutte le cue.\n`;
    } else if (cfg.prismSteps.length === 0) {
      out += `- **Prisma: PRESENTE** su ${pp}: scegli tu velocità e momenti, usando gli intervalli della legenda.\n`;
    } else {
      out += `- **Prisma: PRESENTE** su ${pp}:\n`;
      cfg.prismSteps.forEach((st, i) => {
        const r = QLabDMX.prism(p, st);
        const rp = param(p, 'prismRotation');
        let line = `  ${i + 1}. `;
        if (st.rotating) {
          line += `in rotazione, velocità ${fixedC(st.speed * 100, 0)} % (≈ ${fixedC(r.rpm ?? 0, 0)} giri/min): \`${r.prismDMX}\``;
          if (r.rotationDMX !== null && rp) line += ` e \`${rp}\` = \`${r.rotationDMX}\``;
        } else {
          line += `inserito fisso: \`${r.prismDMX}\``;
          if (rp) line += ` e \`${rp}\` = \`0\``;
        }
        out += line + ` — ${phrase(q.markers, st.markerID)}\n`;
      });
    }
  }

  // Pixel
  const n = pixelLayout(p).length;
  if (n > 1) {
    const list = (state: string): string => {
      const ids: string[] = [];
      for (let i = 0; i < n; i++) if (pixelStateAt(cfg, i) === state) ids.push(String(i + 1));
      return ids.length === 0 ? '—' : ids.join(', ');
    };
    out += `- **Pixel LED** (${n} LED, numerati da 1 a ${n} da sinistra a destra visti dal pubblico): `;
    out += `Sempre acceso (fisso per tutto il brano): ${list('Sempre Acceso')} · Alternato acceso/spento (lampeggi, inseguimenti, a tempo di beat, con fase opposta tra pixel alternati adiacenti): ${list('Alternato (Acceso/Spento)')} · Spento: ${list('Spento')}. Rispetta questo schema alla lettera.\n`;
  }

  const note = (q.hints[f.id.toUpperCase()] ?? '').trim();
  out += '- **Indicazioni extra dell\'utente:** ';
  out += note === '' ? 'nessuna.\n' : '\n> ' + note.replace(/\n/g, '\n> ') + '\n';
  return out;
}

function fixtureSection(f: PatchedFixture, q: QLabData, bpm: number | undefined, number: number, total: number): string {
  const p = f.profile;
  let s = `### Luce ${number} di ${total}: ${f.label} — ${p.modelName} (${p.type})\n`;
  s += `- Universo ${f.universe}, indirizzo DMX ${f.startAddress}–${f.startAddress + p.channels.length - 1} (${p.channels.length} canali)\n`;
  s += `- Intestazione obbligatoria dello script: \`=== SCRIPT ${number} di ${total} · ${f.label} ===\`\n\n`;

  s += 'Parametri QLab mappati (usa ESCLUSIVAMENTE questi nomi esatti):\n\n';
  s += '| Canale | DMX | Funzione | Parametro QLab |\n|---|---|---|---|\n';
  p.channels.forEach((ch, i) => {
    if (HIDDEN_ROLES.has(ch.role)) return;
    const qpName = clean(ch.qlabParam);
    const qp = qpName ? `\`${qpName}\`` : '— (non mappato: non usarlo)';
    const extra = isPixelRole(ch.role) || ch.name === '' ? '' : ` (${ch.name})`;
    s += `| CH ${i + 1} | ${f.startAddress + i} | ${ROLE_INFO[ch.role].label}${extra} | ${qp} |\n`;
  });
  s += '\nLegenda dei valori (solo numeri interi grezzi 0–255, niente decimali, niente nomi tra virgolette, niente unità come %, deg, hz, rpm):\n';
  s += legend(f);

  s += '\nScelte dell\'utente per questa luce:\n';
  s += choices(f, q, bpm);
  return s;
}

function example(f: PatchedFixture | undefined, q: QLabData, total: number): string {
  const p = f?.profile;
  const pn = (r: ChannelRole, fallback: string): string => (p ? param(p, r) ?? fallback : fallback);
  const name = f?.label ?? 'Luce';
  const dimmer = pn('dimmer', 'Beam.dimmer');
  const setup: string[] = [`${dimmer} = 0`];
  const move: string[] = [];
  if (p ? hasChannel(p, 'pan') : true) {
    setup.push(`${pn('pan', 'Beam.pan')} = 128`);
    move.push(`${pn('pan', 'Beam.pan')} = 200`);
  }
  if (p ? hasChannel(p, 'tilt') : true) {
    setup.push(`${pn('tilt', 'Beam.tilt')} = 128`);
    move.push(`${pn('tilt', 'Beam.tilt')} = 90`);
  }
  if (p && hasChannel(p, 'panTiltSpeed')) setup.push(`${pn('panTiltSpeed', 'Beam.speed')} = 0`);
  if (p && hasChannel(p, 'colorWheel')) setup.push(`${pn('colorWheel', 'Beam.color')} = 0`);
  if (p && f && hasChannel(p, 'strobe') && !configFor(q, f.id).strobePresent) {
    setup.push(`${pn('strobe', 'Beam.strobe')} = ${QLabDMX.strobeOpen(p)}`);
  }
  if (p && hasChannel(p, 'red')) {
    setup.push(`${pn('red', 'Par.red')} = 0`);
    setup.push(`${pn('green', 'Par.green')} = 0`);
    setup.push(`${pn('blue', 'Par.blue')} = 0`);
  }
  const joined = (lines: string[]) => lines.map((l) => `"${l}"`).join(' & return & ');

  let s = '```applescript\n';
  s += `-- === SCRIPT 1 di ${total} · ${name} ===\n`;
  s += 'tell application id "com.figure53.QLab.5" to tell front workspace\n';
  s += '    -- Setup iniziale (tempo 0.0)\n';
  s += '    make type "Light"\n';
  s += '    set newCue to last item of (selected as list)\n';
  s += '    set q name of newCue to "Setup iniziale"\n';
  s += '    set pre wait of newCue to 0.0\n';
  s += '    set duration of newCue to 0.0\n';
  s += `    set command text of newCue to ${joined(setup)}\n\n`;
  s += '    -- Ingresso: dissolvenza morbida del dimmer a 12.0 s\n';
  s += '    make type "Light"\n';
  s += '    set newCue to last item of (selected as list)\n';
  s += '    set q name of newCue to "Intro - dimmer"\n';
  s += '    set pre wait of newCue to 12.0\n';
  s += '    set duration of newCue to 2.0\n';
  s += `    set command text of newCue to "${dimmer} = 120"\n`;
  if (move.length > 0) {
    s += '\n    -- Movimento continuo: la durata arriva esattamente alla cue di movimento successiva (16.0 - 12.0 = 4.0)\n';
    s += '    make type "Light"\n';
    s += '    set newCue to last item of (selected as list)\n';
    s += '    set q name of newCue to "Movimento 1"\n';
    s += '    set pre wait of newCue to 12.0\n';
    s += '    set duration of newCue to 4.0\n';
    s += `    set command text of newCue to ${joined(move)}\n`;
  }
  s += '\n    -- Fine brano: blackout\n';
  s += '    make type "Light"\n';
  s += '    set newCue to last item of (selected as list)\n';
  s += '    set q name of newCue to "Blackout"\n';
  s += '    set pre wait of newCue to 180.0\n';
  s += '    set duration of newCue to 0.0\n';
  s += `    set command text of newCue to "${dimmer} = 0"\n`;
  s += 'end tell\n```\n';
  return s;
}

function genreName(q: QLabData): string {
  const c = q.customGenre.trim();
  return c === '' ? 'genere non specificato' : c;
}

function genreDescription(q: QLabData): string {
  if (!q.genre) return 'non indicato';
  return q.genre === CUSTOM_GENRE ? `Altro — ${genreName(q)}` : q.genre;
}

/** Il prompt tecnico completo, identico a parità di progetto, analisi e scelte. */
export function buildPackage(input: PackageInput): string {
  const { doc, audioName, analysis, playerDuration } = input;
  const q = qlabData(doc);
  const fixtures = involvedFixtures(doc);
  const n = fixtures.length;
  const bpm = analysis?.bpm;
  let s = '# Richiesta: script QLab 5 per una scaletta luci sincronizzata alla musica\n\n';

  s += '## 1. Traccia audio\n';
  s += `- File: ${audioName ?? '(nessuna traccia caricata)'}\n`;
  if (analysis) {
    s += `- Durata totale: ${formatTime(analysis.duration)} (${secondsText(analysis.duration)} s)\n`;
    s += `- BPM stimato: ${analysis.bpm !== undefined ? fixedC(analysis.bpm, 1) : 'non rilevato'}\n`;
  } else if (playerDuration > 0) {
    s += `- Durata totale: ${formatTime(playerDuration)} (${secondsText(playerDuration)} s)\n- BPM stimato: analisi non disponibile\n`;
  }

  s += `- Genere musicale: ${genreDescription(q)}\n`;
  if (q.genre) {
    const label = q.genre === CUSTOM_GENRE ? genreName(q) : q.genre;
    const style = q.genre === CUSTOM_GENRE ? genreName(q) : genreStyle(q.genre);
    s += `- Istruzione di stile: calibra velocità dei movimenti, frequenza dei cambi colore, stacchi (blackout) e uso dello strobo sullo stile tipico del genere «${label}»: ${style}.\n`;
  } else {
    s += '- Istruzione di stile: genere non indicato, deduci lo stile dalla musica (BPM ed energia delle sezioni).\n';
  }

  s += '\n## 2. Cronologia degli eventi musicali\n';
  s += 'Tutti i tempi partono da 00:00.00 all\'inizio della traccia. Formato `MM:SS.cc` e secondi.\n\n';
  s += '| Tipo | Tempo MM:SS.cc | Secondi | Etichetta / energia |\n|---|---|---|---|\n';
  const rows = q.markers.map((m) => ({
    t: m.time,
    kind: m.kind === 'manual' ? 'Marker personalizzato' : m.kind === 'section' ? 'Cambio sezione' : 'Picco energetico',
    text: m.label,
  }));
  if (rows.length === 0) s += '| — | — | — | nessun evento disponibile |\n';
  for (const r of [...rows].sort((a, b) => a.t - b.t)) {
    s += `| ${r.kind} | ${formatTime(r.t)} | ${secondsText(r.t)} | ${r.text} |\n`;
  }
  if (analysis && analysis.bpm !== undefined && analysis.beats.length > 0) {
    s += `\nGriglia dei beat: ${fixedC(analysis.bpm, 1)} BPM, primo beat a ${secondsText(analysis.beats[0])} s, un beat ogni ${fixedC(60 / analysis.bpm, 3)} s.\n`;
  }

  s += `\n## 3. Luci coinvolte (N = ${n}): elenco numerato da 1 a ${n}\n`;
  if (fixtures.length === 0) s += 'Nessuna luce selezionata.\n';
  fixtures.forEach((f, i) => {
    s += '\n' + fixtureSection(f, q, bpm, i + 1, n);
  });

  const anyMover = fixtures.some((f) => hasChannel(f.profile, 'pan') || hasChannel(f.profile, 'tilt'));
  const anyDiscrete = fixtures.some((f) => hasChannel(f.profile, 'colorWheel') || hasChannel(f.profile, 'gobo') || hasChannel(f.profile, 'prism'));
  const anyPrism = fixtures.some((f) => hasChannel(f.profile, 'prism'));

  s += '\n## 4. Formato di risposta e regole (QLab 5)\n';
  s += `Restituisci **esattamente ${n} script AppleScript per QLab 5**, completamente separati e numerati da 1 a ${n}: uno per ciascuna delle ${n} luci elencate sopra, nello stesso ordine, ciascuno in un proprio blocco di codice. `;
  s += 'Ogni script è preceduto dalla riga di intestazione indicata per quella luce e contiene solo codice, pronto da incollare in uno Script Cue distinto. ';
  s += 'Non unire le luci in un solo script, non saltarne nessuna. Rispetta alla lettera le «Scelte dell\'utente» di ogni luce (colori, strobo, gobo, prisma, pixel, indicazioni extra).\n\n';

  const rules: string[] = [];
  rules.push('**Sintassi AppleScript obbligatoria.** Ogni script inizia con `tell application id "com.figure53.QLab.5" to tell front workspace` e termina con `end tell`. Crea ogni cue con `make type "Light"` seguito da `set newCue to last item of (selected as list)`. Imposta nome, tempo assoluto dall\'inizio della traccia e durata della transizione con `set q name of newCue to "…"`, `set pre wait of newCue to <secondi>` e `set duration of newCue to <secondi>`. Scrivi i comandi luce dentro `set command text of newCue to "ParametroQLab = ValoreIntero" & return & "ParametroQLab2 = ValoreIntero2"`: senza `set light`, senza virgolette attorno al parametro e senza `in X seconds`.');
  rules.push('**Solo numeri interi 0–255.** Tutti i valori sono interi grezzi da `0` a `255`, nelle legende della sezione 3. Nessun decimale, nessun nome di colore, nessuna unità (%, deg, hz, rpm). Usa solo i Parametri QLab presenti nelle tabelle della rispettiva luce.');
  if (anyMover) {
    rules.push('**Movimento continuo (solo fixture con Pan/Tilt).** Imposta Speed a `0` nel setup iniziale e crea una catena continua: la `duration` di ogni cue di movimento coincide esattamente con l\'intervallo fino alla cue di movimento successiva (`next_pre_wait - current_pre_wait`), così la luce non resta mai ferma.');
  }
  let scatti = '**Scatti e dissolvenze.** ';
  if (anyDiscrete) {
    scatti += 'Sui canali discreti (Color Wheel, Gobo, Prism) usa sempre cue dedicate con `set duration of newCue to 0.0` allo stesso `pre wait` della cue di movimento, per evitare passaggi lenti su colori o gobo intermedi. ';
  }
  scatti += 'Sui canali continui (Dimmer, Red, Green, Blue, White e pixel) alterna scatti istantanei (`duration` = 0.0) sui colpi ritmici e dissolvenze fluide (`duration` > 0) sulle transizioni morbide.';
  rules.push(scatti);
  let dyn = '**Alta dinamica e contrasto musicale.** Scala dimmer';
  dyn += anyPrism ? ', prisma' : '';
  dyn += ' ed escursione dei movimenti sull\'energia delle sezioni: Intro e Strofe calme → dimmer `90`–`150`';
  dyn += anyPrism ? ', prisma `0`' : '';
  dyn += ', cambi ampi ogni 3–5 secondi; Ritornelli e Picchi → dimmer `255`';
  dyn += anyPrism ? ', prisma attivo se presente' : '';
  dyn += ', cambi e movimenti ogni 1–2 beat. Inserisci un «respiro» di 1 beat (dimmer `25`–`30`) immediatamente prima dei picchi e dei ritornelli principali, per massimizzare l\'impatto dell\'ingresso.';
  rules.push(dyn);
  if (fixtures.some((f) => hasChannel(f.profile, 'strobe'))) {
    rules.push('**Strobo.** Dove lo strobo è «ASSENTE» il parametro Strobe resta rigorosamente al valore dell\'intervallo «Strobo spento (Open)» indicato per quella luce, in ogni cue. Dove è «PRESENTE» usa i valori DMX già calcolati, senza rifare i conti e senza mai entrare nell\'intervallo Open per lampeggiare.');
  }
  rules.push('**Inizio e chiusura.** Inizia a `0.0` con una cue di setup iniziale completo (tutti i parametri usati dalla luce) e chiudi a fine brano con una cue di blackout (dimmer `0`, oppure RGB/RGBW a `0`).');
  rules.forEach((r, i) => {
    s += `${i + 1}. ${r}\n`;
  });

  s += '\nEsempio della struttura esatta di uno script:\n';
  s += example(fixtures[0], q, n);
  return s;
}
