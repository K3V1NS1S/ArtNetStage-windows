// Test di audio e generatori di testo: `npx tsx tests/logic.test.ts`
import assert from 'node:assert/strict';
import { analyzeSamples } from '../src/audio/analyzer';
import { decodeAiff, isAiff } from '../src/audio/aiff';
import { buildPackage } from '../src/model/qlabPackage';
import { buildTextCueScript, asString } from '../src/model/qlabTextCues';
import { analyzeReturned, splitReturnedText, scriptFileName, extractCommands } from '../src/model/qlabReturnScripts';
import { newProject } from '../src/model/project';
import { addFixtureInSeries, setInvolved, updateProfile, setQLab, qlabData, involvedFixtures } from '../src/model/ops';
import { presetMover, presetPar, presetBar } from '../src/model/presets';
import { withMarkerAdded, withLyrics, newColorStep, newGoboStep, newPrismStep, withConfig, defaultLightConfig } from '../src/model/qlab';
import { QLabDMX } from '../src/model/qlab';

let n = 0;
function t(name: string, fn: () => void) {
  fn();
  n++;
  console.log('ok  ', name);
}

// ── Analisi audio ──
function clickTrack(bpm: number, seconds: number, sr: number): Float32Array {
  const out = new Float32Array(Math.floor(seconds * sr));
  const period = (60 / bpm) * sr;
  for (let k = 0; k * period < out.length; k++) {
    const start = Math.round(k * period);
    for (let i = 0; i < 400 && start + i < out.length; i++) out[start + i] = Math.sin((2 * Math.PI * 1000 * i) / sr) * Math.exp(-i / 90);
  }
  return out;
}
t('BPM click track 120', () => {
  const a = analyzeSamples([clickTrack(120, 30, 22050)], 22050);
  assert.ok(a.bpm !== undefined && Math.abs(a.bpm - 120) < 2, `bpm=${a.bpm}`);
  assert.ok(a.beats.length > 50);
  assert.ok(Math.abs(a.duration - 30) < 0.01);
  assert.equal(a.envelope.length > 5000, true);
  assert.ok(Math.max(...a.envelope) <= 1.0000001);
});
t('BPM click track 100', () => {
  const a = analyzeSamples([clickTrack(100, 40, 22050)], 22050);
  assert.ok(a.bpm !== undefined && Math.abs(a.bpm - 100) < 2, `bpm=${a.bpm}`);
});
t('sezioni: silenzio / forte / piano', () => {
  const sr = 8000;
  const seg = (sec: number, amp: number) => {
    const o = new Float32Array(sec * sr);
    for (let i = 0; i < o.length; i++) o[i] = Math.sin(i * 0.3) * amp;
    return o;
  };
  const parts = [seg(10, 0.2), seg(10, 0.9), seg(10, 0.2), seg(10, 0.9), seg(10, 0.05)];
  const all = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let off = 0;
  for (const p of parts) { all.set(p, off); off += p.length; }
  const a = analyzeSamples([all], sr);
  assert.equal(a.sections[0].label, 'Intro');
  assert.equal(a.sections[0].start, 0);
  assert.ok(a.sections.length >= 3, JSON.stringify(a.sections));
  assert.ok(a.sections.some((s) => s.label.startsWith('Ritornello')));
});
t('picchi energetici: bump gaussiano a 10 s', () => {
  const sr = 8000;
  const hop = 40; // 200 valori al secondo
  const x = new Float32Array(20 * sr);
  for (let i = 0; i < x.length; i++) {
    const w = Math.floor(i / hop); // ampiezza costante dentro ogni finestra: l'RMS è esatto
    const amp = 0.05 + 0.9 * Math.exp(-Math.pow((w - 2000) / 120, 2));
    x[i] = (i % 2 === 0 ? 1 : -1) * amp;
  }
  const a = analyzeSamples([x], sr);
  assert.equal(a.peaks.length, 1);
  assert.ok(Math.abs(a.peaks[0].time - 10) < 0.2, String(a.peaks[0].time));
  assert.ok(a.peaks[0].energy >= 0.99);
});
t('traccia troppo corta rifiutata', () => {
  assert.throws(() => analyzeSamples([new Float32Array(100)], 44100));
});

// ── AIFF ──
function buildAiff(samples: number[], bits: 16 | 24, sr: number, compression?: string): ArrayBuffer {
  const bytesPer = bits / 8;
  const dataSize = samples.length * bytesPer;
  const isC = compression !== undefined;
  const commSize = isC ? 22 + 8 : 18; // AIFC: tipo (4) + stringa pascal (es. 'not compressed' -> 1+14=15 -> pari 16) semplificato
  const total = 12 + 8 + (isC ? 24 : 18) + 8 + 8 + dataSize + 100;
  const buf = new ArrayBuffer(total);
  const v = new DataView(buf);
  let p = 0;
  const wTag = (s: string) => { for (let i = 0; i < 4; i++) v.setUint8(p++, s.charCodeAt(i)); };
  wTag('FORM'); const sizePos = p; p += 4; wTag(isC ? 'AIFC' : 'AIFF');
  wTag('COMM'); v.setUint32(p, isC ? 24 : 18); p += 4;
  v.setUint16(p, 1); p += 2; v.setUint32(p, samples.length); p += 4; v.setUint16(p, bits); p += 2;
  // 80 bit: sr = 44100 → exp 16398 (2^15 * 1.3458), mantissa = sr * 2^(63-15)
  const e = Math.floor(Math.log2(sr));
  v.setUint16(p, 16383 + e); p += 2;
  const mant = (sr / Math.pow(2, e)) * Math.pow(2, 63);
  const hi = Math.floor(mant / Math.pow(2, 32));
  v.setUint32(p, hi); p += 4; v.setUint32(p, Math.floor(mant - hi * Math.pow(2, 32))); p += 4;
  if (isC) { wTag(compression!); v.setUint8(p++, 0); v.setUint8(p++, 0); }
  wTag('SSND'); v.setUint32(p, 8 + dataSize); p += 4; v.setUint32(p, 0); p += 4; v.setUint32(p, 0); p += 4;
  const le = compression === 'sowt';
  for (const s of samples) {
    if (bits === 16) { v.setInt16(p, Math.round(s * 32767), le); p += 2; }
    else { const n24 = Math.round(s * 8388607); const u = n24 < 0 ? n24 + 0x1000000 : n24; v.setUint8(p++, (u >> 16) & 255); v.setUint8(p++, (u >> 8) & 255); v.setUint8(p++, u & 255); }
  }
  v.setUint32(sizePos, p - 8);
  return buf.slice(0, p);
}
t('AIFF 16 bit BE', () => {
  const src = [0, 0.5, -0.5, 1, -1, 0.25];
  const bytes = buildAiff(src, 16, 44100);
  assert.ok(isAiff(bytes));
  const d = decodeAiff(bytes);
  assert.equal(Math.round(d.sampleRate), 44100);
  assert.equal(d.channels.length, 1);
  assert.equal(d.channels[0].length, 6);
  src.forEach((s, i) => assert.ok(Math.abs(d.channels[0][i] - s) < 0.001, `i=${i} ${d.channels[0][i]}`));
});
t('AIFF 24 bit BE + AIFC sowt LE', () => {
  const src = [0.1, -0.2, 0.3];
  const d24 = decodeAiff(buildAiff(src, 24, 48000));
  src.forEach((s, i) => assert.ok(Math.abs(d24.channels[0][i] - s) < 0.0001));
  assert.equal(Math.round(d24.sampleRate), 48000);
  const dl = decodeAiff(buildAiff(src, 16, 44100, 'sowt'));
  src.forEach((s, i) => assert.ok(Math.abs(dl.channels[0][i] - s) < 0.001));
  assert.throws(() => decodeAiff(buildAiff(src, 16, 44100, 'ima4')), /non supportata/);
});

// ── Pacchetto e testi ──
function sampleDoc() {
  let doc = newProject();
  doc = addFixtureInSeries(doc, presetMover()).doc;
  doc = addFixtureInSeries(doc, presetPar()).doc;
  doc = addFixtureInSeries(doc, presetBar()).doc;
  for (const f of doc.fixtures) doc = setInvolved(doc, f.id, true);
  // Mappa i parametri del beam e del par.
  const [beam, par] = doc.fixtures;
  doc = updateProfile(doc, beam.id, (p) => {
    const names = ['pan', 'panfine', 'tilt', 'tiltfine', 'speed', 'dimmer', 'strobe', 'color', 'gobo', 'prism', 'focus', 'ctrl'];
    p.channels.forEach((c, i) => { c.qlabParam = `Beam12CH.${i + 1}${names[i]}`; });
  });
  doc = updateProfile(doc, par.id, (p) => { p.channels.forEach((c, i) => { c.qlabParam = `Par8CH.${i + 1}${c.name.toLowerCase().replace(/\s+/g, '')}`; }); });
  const a = withMarkerAdded(qlabData(doc), 12.5, 'Strofa');
  const b = withMarkerAdded(a.q, 45, 'Ritornello');
  let q = withLyrics(b.q, a.id, 'Riga uno\nRiga "due"');
  const beam2 = doc.fixtures[0];
  let cfg = defaultLightConfig();
  const wheel = beam2.profile.channels.find((c) => c.role === 'colorWheel')!;
  cfg = { ...cfg, colors: [newColorStep({ slotID: wheel.wheelSlots[1].id }), { ...newColorStep({ slotID: wheel.wheelSlots[4].id }), markerID: b.id }], strobePresent: true, strobeDivision: '1/8', goboPresent: true, goboSteps: [newGoboStep(beam2.profile.gobos[0].id)], prismPresent: true, prismSteps: [newPrismStep()] };
  q = withConfig(q, beam2.id, cfg);
  q = { ...q, genre: 'Pop / Dance', hints: { [beam2.id.toUpperCase()]: 'Sempre sul cantante\nMovimenti ampi' } };
  doc = setQLab(doc, q);
  return { doc, markerA: a.id, markerB: b.id };
}
t('pacchetto IA: struttura e contenuti', () => {
  const { doc } = sampleDoc();
  const text = buildPackage({ doc, audioName: 'brano.mp3', analysis: { duration: 200, bpm: 120, beats: [0.25] }, playerDuration: 200 });
  assert.match(text, /^# Richiesta: script QLab 5/);
  assert.match(text, /Luci coinvolte \(N = 3\)/);
  assert.match(text, /\*\*esattamente 3 script AppleScript per QLab 5\*\*/);
  assert.match(text, /### Luce 1 di 3: Moving Head Beam 12ch 1/);
  assert.match(text, /`=== SCRIPT 2 di 3 · PAR LED RGBW 8ch 1 ===`/);
  assert.match(text, /\| CH 1 \| 1 \| Pan \(8-bit \/ coarse\) \(Pan\) \| `Beam12CH\.1pan` \|/);
  assert.equal(text.includes('Pan Fine'), false); // canali fini nascosti
  assert.match(text, /Pan `Beam12CH\.1pan`, Tilt `Beam12CH\.3tilt`/);
  assert.match(text, /1\. Rosso — slot della ruota DMX 10–19: usa il valore intero `14` — per tutto il brano/);
  assert.match(text, /2\. Verde — slot della ruota DMX 40–49: usa il valore intero `44` — dal marker «Ritornello» \(00:45\.00 = 45\.00 s\) in poi/);
  assert.match(text, /Strobo: PRESENTE\*\* su `Beam12CH\.7strobe`, suddivisione musicale \*\*1\/8\*\*/);
  assert.match(text, /Già calcolato con 120\.0 BPM: 4\.00 Hz → \*\*valore DMX `\d+`\*\*/);
  assert.match(text, /Strobo: ASSENTE\.\*\* Tieni `Par8CH\.6strobe` rigorosamente a `4`/);
  assert.match(text, /Gobo: PRESENTE\*\* su `Beam12CH\.9gobo`/);
  assert.match(text, /Prisma: PRESENTE\*\* su `Beam12CH\.10prism`/);
  assert.match(text, /Pixel LED\*\* \(10 LED/);
  assert.match(text, /> Sempre sul cantante\n> Movimenti ampi/);
  assert.match(text, /Genere musicale: Pop \/ Dance/);
  assert.match(text, /Griglia dei beat: 120\.0 BPM, primo beat a 0\.25 s, un beat ogni 0\.500 s/);
  assert.match(text, /Movimento continuo/);
  assert.match(text, /```applescript\n-- === SCRIPT 1 di 3 · Moving Head Beam 12ch 1 ===/);
  assert.match(text, /set command text of newCue to "Beam12CH\.6dimmer = 0" & return & "Beam12CH\.1pan = 128"/);
  assert.ok(text.endsWith('end tell\n```\n'));
});
t('pacchetto senza luci né audio', () => {
  const text = buildPackage({ doc: newProject(), audioName: null, analysis: null, playerDuration: 0 });
  assert.match(text, /\(nessuna traccia caricata\)/);
  assert.match(text, /Nessuna luce selezionata\./);
  assert.match(text, /\| — \| — \| — \| nessun evento disponibile \|/);
  assert.match(text, /genere non indicato/);
});
t('strobo calcolato = QLabDMX', () => {
  const p = presetMover();
  const r = QLabDMX.strobe(p, 120, 2);
  const { doc } = sampleDoc();
  const text = buildPackage({ doc, audioName: 'x.mp3', analysis: { duration: 10, bpm: 120, beats: [] }, playerDuration: 10 });
  assert.ok(text.includes(`valore DMX \`${r.dmx}\``));
});
t('text cue script', () => {
  const { doc, markerA, markerB } = sampleDoc();
  const q = { ...qlabData(doc), teleprompterStage: 'Stage "A"', teleprompterFontSize: 72 };
  const s = buildTextCueScript(q, 'Brano mio.mp3', 200);
  assert.match(s, /^-- ArtNet Stage 4\.11\.0 · Text Cue sincronizzati ai marker \(QLab 5\)/);
  assert.match(s, /-- 2 marker · 1 con testo/);
  assert.match(s, /set q name of grp to "Teleprompter — Brano mio"/);
  assert.match(s, /set text of c to "Riga uno" & linefeed & "Riga \\"due\\""/);
  assert.match(s, /set pre wait of c to 12\.50/);
  // Il secondo marker non ha testo → Stop del testo precedente a 45.00
  assert.match(s, /-- 00:45\.00 · Stop: Strofa/);
  assert.match(s, /set cue target of c to cue id textID1/);
  assert.match(s, /set surface name of cue id \\"" & textID1 & "\\" to \\"Stage  A\\""/);
  assert.match(s, /font size:72/);
  assert.ok(s.endsWith('end tell\n'));
  assert.ok(markerA && markerB);
  // Deterministico
  assert.equal(buildTextCueScript(q, 'Brano mio.mp3', 200), s);
});
t('text cue: ultimo testo fermato a fine traccia, font limitato', () => {
  let q = qlabData(newProject());
  const a = withMarkerAdded(q, 5, 'Uno');
  q = withLyrics(a.q, a.id, 'Ciao');
  q = { ...q, teleprompterFontSize: 9999 };
  const s = buildTextCueScript(q, null, 100);
  assert.match(s, /font size:300/);
  assert.match(s, /-- 01:40\.00 · Stop: Uno/);
  assert.match(s, /set q name of grp to "Teleprompter"/);
  assert.equal(asString('a\r\nb\\"'), '"a" & linefeed & "b\\\\\\""');
});

// ── Script restituiti ──
function aiReply(doc: ReturnType<typeof sampleDoc>['doc'], mode: 'fence' | 'plain') {
  const lights = involvedFixtures(doc);
  const parts = lights.map((f, i) => {
    const dim = f.profile.channels.find((c) => c.role === 'dimmer')?.qlabParam ?? 'Pixel1.red';
    const body = `tell application id "com.figure53.QLab.5" to tell front workspace\n    make type "Light"\n    set newCue to last item of (selected as list)\n    set q name of newCue to "Setup"\n    set pre wait of newCue to 0.0\n    set duration of newCue to 0.0\n    set command text of newCue to "${dim} = 0"\nend tell`;
    const header = `=== SCRIPT ${i + 1} di ${lights.length} · ${f.label} ===`;
    return mode === 'fence' ? `${header}\n\`\`\`applescript\n${body}\n\`\`\`` : `${header}\n${body}`;
  });
  return 'Ecco gli script:\n\n' + parts.join('\n\n') + '\n\nFatto!';
}
t('script restituiti: blocchi di codice', () => {
  const { doc } = sampleDoc();
  const lights = involvedFixtures(doc);
  const rep = analyzeReturned(aiReply(doc, 'fence'), lights);
  assert.equal(rep.scripts.length, 3);
  assert.equal(rep.issues.length, 0);
  assert.equal(rep.scripts[1].fixtureLabel, lights[1].label);
  assert.equal(rep.scripts[0].headerNumber, 1);
  assert.match(rep.scripts[0].body, /^-- === SCRIPT 1 di 3 · /);
  assert.equal(rep.scripts[2].issues.length > 0, true); // «Pixel1.red» non è mappato sulla barra
});
t('script restituiti: senza blocchi, solo intestazioni', () => {
  const { doc } = sampleDoc();
  const lights = involvedFixtures(doc);
  const rep = analyzeReturned(aiReply(doc, 'plain'), lights);
  assert.equal(rep.scripts.length, 3);
  assert.equal(rep.scripts[0].cueCount, 1);
  assert.equal(rep.scripts[0].issues.length, 0);
});
t('script restituiti: numero sbagliato e valori non validi', () => {
  const { doc } = sampleDoc();
  const lights = involvedFixtures(doc);
  const body = `tell application id "com.figure53.QLab.5" to tell front workspace\n  make type "Light"\n  set command text of newCue to "Beam12CH.6dimmer = 300" & return & "Beam12CH.99x = 5"\nend tell`;
  const rep = analyzeReturned('```applescript\n' + body + '\n```', lights);
  assert.equal(rep.scripts.length, 1);
  assert.match(rep.issues[0], /Trovati 1 script, ma le luci coinvolte sono 3/);
  assert.ok(rep.scripts[0].issues.some((i) => /Valori non validi/.test(i)));
  assert.ok(rep.scripts[0].issues.some((i) => /non mappati/.test(i)));
  assert.deepEqual(extractCommands(body).map((c) => c.param), ['Beam12CH.6dimmer', 'Beam12CH.99x']);
  assert.equal(analyzeReturned('', lights).scripts.length, 0);
});
t('script restituiti: tell multipli senza intestazioni', () => {
  const one = `tell application id "com.figure53.QLab.5" to tell front workspace\n  make type "Light"\nend tell`;
  assert.equal(splitReturnedText(one + '\n\n' + one).length, 2);
});
t('nomi file script', () => {
  assert.equal(scriptFileName(0, 'Beam: 1/2', 12), '01 - Beam 1 2.applescript');
  assert.equal(scriptFileName(2, undefined, 3), '03.applescript');
});

console.log(`\n${n} test superati`);
