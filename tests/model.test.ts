// Test della logica dei modelli (si eseguono con `npx tsx tests/model.test.ts`).
import assert from 'node:assert/strict';
import { parseProject, serializeProject, newProject, ProjectFileError, iso8601 } from '../src/model/project';
import { swiftJson } from '../src/model/swiftJson';
import { presetMover, presetBar, presetBarMotor, presetPar, presetSmoke, PRESET_IDS, PRESET_ENTRIES } from '../src/model/presets';
import { normalizeProfile, pixelLayout, qlabUsesColorWheel, qlabHasColor, setPixelCount, setPixelWhite, hasChannel, setBarMotorized } from '../src/model/profile';
import { addFixture, addFixtureInSeries, duplicateFixture, removeFixture, updateProfile, repatchChain, conflictIds, setInvolved, involvedFixtures, nextSlot } from '../src/model/ops';
import { parseTime, formatTime, secondsText, QLabDMX, QLabColor, withMarkerAdded, withMarkerRemoved, withLyrics, hasLyrics, withAutoMarkers, withAutoMarkersRestored, withAudioCleared, normalizeQLab, defaultQLab, fmtG } from '../src/model/qlab';

let n = 0;
function t(name: string, fn: () => void) {
  fn();
  n++;
  console.log('ok  ', name);
}

// ── Orari ──
t('parseTime formati', () => {
  assert.equal(parseTime('12.5'), 12.5);
  assert.equal(parseTime('12,5'), 12.5);
  assert.equal(parseTime('12.5s'), 12.5);
  assert.equal(parseTime('1:02.30'), 62.3);
  assert.equal(parseTime('1:02:03.5'), 3723.5);
  assert.equal(parseTime('abc'), null);
  assert.equal(parseTime(''), null);
  assert.equal(parseTime('1:2:3:4'), null);
});
t('formatTime', () => {
  assert.equal(formatTime(0), '00:00.00');
  assert.equal(formatTime(62.3), '01:02.30');
  assert.equal(formatTime(4503.2), '75:03.20');
  assert.equal(secondsText(72.349), '72.35');
  assert.equal(fmtG(20), '20');
  assert.equal(fmtG(0.5), '0.5');
});

// ── JSON stile Swift ──
t('swiftJson formato', () => {
  const s = swiftJson({ b: 1, a: 'x/y', c: [], d: {}, e: [1, 2], u: undefined, f: true, g: 0.35 });
  assert.equal(s, '{\n  "a" : "x\\/y",\n  "b" : 1,\n  "c" : [],\n  "d" : {},\n  "e" : [\n    1,\n    2\n  ],\n  "f" : true,\n  "g" : 0.35\n}');
});
t('iso8601 senza frazioni', () => {
  assert.equal(iso8601(new Date('2026-12-01T10:20:30.456Z')), '2026-12-01T10:20:30Z');
});

// ── Preset ──
t('preset: numero canali e id fissi', () => {
  assert.equal(presetPar().channels.length, 8);
  assert.equal(presetMover().channels.length, 12);
  assert.equal(presetBar().channels.length, 30);
  assert.equal(presetBarMotor().channels.length, 33);
  assert.equal(presetSmoke().channels.length, 1);
  assert.equal(presetMover().id, PRESET_IDS.mover);
  assert.equal(PRESET_ENTRIES.length, 6);
});
t('barra: layout pixel', () => {
  const bar = presetBar();
  const lay = pixelLayout(bar);
  assert.equal(lay.length, 10);
  assert.deepEqual(lay[0], { r: 0, g: 1, b: 2 });
  assert.deepEqual(lay[9], { r: 27, g: 28, b: 29 });
  setPixelCount(bar, 12);
  assert.equal(bar.channels.length, 36);
  setPixelWhite(bar, true);
  assert.equal(pixelLayout(bar).length, 12);
  assert.equal(bar.channels.length, 48);
  assert.equal(bar.colorMode, 'RGBW');
  setPixelCount(bar, 4);
  assert.equal(bar.channels.length, 16);
});
t('barra motorizzata: tilt in testa, pixel scalati', () => {
  const b = presetBarMotor();
  assert.equal(b.channels[0].role, 'tilt');
  assert.equal(b.pixelConfig!.firstChannel, 1);
  assert.equal(pixelLayout(b).length, 8);
  setBarMotorized(b, false);
  assert.equal(hasChannel(b, 'tilt'), false);
  assert.equal(b.pixelConfig!.firstChannel, 0);
  assert.equal(b.channels.length, 32);
});
t('uso ruota colori / colore', () => {
  assert.equal(qlabUsesColorWheel(presetMover()), true);
  assert.equal(qlabUsesColorWheel(presetPar()), false);
  assert.equal(qlabHasColor(presetSmoke()), false);
  assert.equal(qlabHasColor(presetBar()), true);
});

// ── Migrazioni ──
t('migrazione ruolo pixel legacy', () => {
  const p = normalizeProfile({
    modelName: 'Old', type: 'Barra LED Multi-Pixel',
    channels: Array.from({ length: 6 }, (_, i) => ({ id: '00000000-0000-0000-0000-00000000000' + i, name: 'P' + i, role: 'pixel', wheelSlots: [] })),
    pixelConfig: { count: 2, components: ['R', 'G', 'B'], firstChannel: 0 },
  });
  assert.deepEqual(p.channels.map((c) => c.role), ['pixelRed', 'pixelGreen', 'pixelBlue', 'pixelRed', 'pixelGreen', 'pixelBlue']);
});
t('migrazione prisma 1.2 e colorMode mancante', () => {
  const p = normalizeProfile({
    modelName: 'Old', type: 'Moving Head Beam',
    channels: [{ id: '00000000-0000-0000-0000-000000000001', name: 'Rosso', role: 'red', wheelSlots: [] }, { id: '00000000-0000-0000-0000-000000000002', name: 'Bianco', role: 'white', wheelSlots: [] }],
    prismInFrom: 20, prismRotateThreshold: 100,
  });
  assert.equal(p.colorMode, 'RGBW');
  assert.equal(p.prismStaticFrom, 20);
  assert.equal(p.prismStaticTo, 100);
  assert.equal(p.prismRotFrom, 101);
  assert.equal(p.prismRotTo, 255);
  assert.equal('prismInFrom' in p, false);
});
t('sanitizeOptics', () => {
  const p = normalizeProfile({ ...presetPar(), strobeMaxHz: 9999, strobeOffFrom: 300, strobeActiveTo: -4, prismFacets: 99 });
  assert.equal(p.strobeMaxHz, 60);
  assert.equal(p.strobeOffFrom, 255);
  assert.ok(p.strobeActiveTo >= p.strobeActiveFrom);
  assert.equal(p.prismFacets, 24);
});

// ── Strobo e prisma ──
t('strobo DMX', () => {
  const p = presetPar(); // maxHz 20, attivo 10..255
  assert.equal(QLabDMX.strobeOpen(p), 4);
  const s = QLabDMX.strobe(p, 120, 1); // 2 Hz
  assert.equal(s.hz, 2);
  assert.equal(s.dmx, Math.round(10 + (2 / 20) * 245));
  assert.equal(s.clamped, false);
  const f = QLabDMX.strobe(p, 240, 8); // 32 Hz > 20
  assert.equal(f.dmx, 255);
  assert.equal(f.clamped, true);
});
t('prisma DMX', () => {
  const m = presetMover();
  const st = QLabDMX.prism(m, { id: 'x', rotating: false, speed: 0.5 });
  assert.equal(st.prismDMX, Math.trunc((10 + 127) / 2));
  assert.equal(st.rotationDMX, null);
  const rot = QLabDMX.prism(m, { id: 'x', rotating: true, speed: 1 });
  assert.equal(rot.prismDMX, 255);
  assert.equal(rot.rpm, 60);
});
t('colori', () => {
  assert.deepEqual(QLabColor.parseHex('#f0a'), { r: 255, g: 0, b: 170 });
  assert.deepEqual(QLabColor.parseRGB('10, 20 30'), { r: 10, g: 20, b: 30 });
  assert.equal(QLabColor.parseRGB('10,20,300'), null);
  assert.equal(QLabColor.hex(255, 0, 128), '#FF0080');
});

// ── Progetto: round trip ──
const macSample = {
  format: 3,
  appVersion: '4.11',
  savedAt: '2026-01-02T03:04:05Z',
  nodeName: 'Nodo Mac',
  net: 1,
  subNet: 2,
  stage: { width: 14, depth: 9, baseHeight: 0.2, trussHeight: 5.5, showTruss: true, trussColorHex: '#A8ACB1', beamShadows: true, deckColorHex: '#333333', deckBrightness: 0.35, environment: 'closed', roomWidth: 14, roomDepth: 10, ceilingHeight: 6, roomColorHex: '#4A4A52', roomBrightness: 0.6, futuroCampo: { a: [1, 2, 3] } },
  fixtures: [
    {
      id: 'AAAAAAAA-0000-0000-0000-000000000001',
      label: 'Beam 1',
      profile: presetMover(),
      universe: 0, startAddress: 1, x: 1.5, y: 4.8, z: 0, mount: 'Su americana / truss', yaw: 10, staticPan: 0, staticTilt: 0, invertPan: false, invertTilt: true,
      sizeW: 0.4, mountedOn: 'BBBBBBBB-0000-0000-0000-000000000001', mountSlot: 2, smokePower: 0.5, chiaveStrana: 'ok',
    },
  ],
  library: [presetMover(), presetPar()],
  objects: [{ id: 'CCCCCCCC-0000-0000-0000-000000000001', kind: 'Kevin', x: 1, y: 0, z: 2, extra: [1, { z: 2 }] }],
  camera: { px: 1, py: 2, pz: 3 },
  ambientLevel: 0.5,
  beamMaster: 1.25,
  spotLevel: 0.4,
  qlab: {
    audioPath: '/Users/mario/Musica/brano.mp3',
    markers: [{ id: 'DDDDDDDD-0000-0000-0000-000000000001', time: 12.5, label: 'Strofa', kind: 'section', colore: 'x' }],
    selected: ['AAAAAAAA-0000-0000-0000-000000000001'],
    hints: { 'AAAAAAAA-0000-0000-0000-000000000001': 'Luce principale' },
    positions: {},
    genre: 'Pop / Dance',
    customGenre: '',
    autoImported: true,
    lightConfigs: {},
    lyrics: { 'DDDDDDDD-0000-0000-0000-000000000001': 'Ciao mondo' },
    teleprompterStage: 'Palco',
    teleprompterFontSize: 72,
    campoNuovo: 42,
  },
  campoDelFuturo: { tutto: 'bene' },
};
// Il campo `profile` della luce coincide con la libreria (come in macOS) quindi la normalizzazione non lo cambia.
t('round trip: chiavi extra conservate', () => {
  const text = JSON.stringify(macSample);
  const doc = parseProject(text);
  const out = JSON.parse(serializeProject(doc, new Date('2026-12-01T10:00:00.123Z')));
  assert.equal(out.format, 3);
  assert.equal(out.appVersion, '4.11.0');
  assert.equal(out.savedAt, '2026-12-01T10:00:00Z');
  assert.equal(out.nodeName, 'Nodo Mac');
  assert.deepEqual(out.stage.futuroCampo, { a: [1, 2, 3] });
  assert.equal(out.stage.environment, 'closed');
  assert.deepEqual(out.objects, macSample.objects);
  assert.deepEqual(out.camera, macSample.camera);
  assert.equal(out.ambientLevel, 0.5);
  assert.equal(out.beamMaster, 1.25);
  assert.equal(out.spotLevel, 0.4);
  assert.deepEqual(out.campoDelFuturo, { tutto: 'bene' });
  assert.equal(out.fixtures[0].chiaveStrana, 'ok');
  assert.equal(out.fixtures[0].mountedOn, 'BBBBBBBB-0000-0000-0000-000000000001');
  assert.equal(out.fixtures[0].mountSlot, 2);
  assert.equal(out.fixtures[0].smokePower, 0.5);
  assert.equal(out.fixtures[0].sizeW, 0.4);
  assert.equal('sizeH' in out.fixtures[0], false);
  assert.equal(out.qlab.campoNuovo, 42);
  assert.equal(out.qlab.markers[0].colore, 'x');
  assert.equal(out.qlab.audioPath, '/Users/mario/Musica/brano.mp3');
  assert.equal(out.qlab.lyrics['DDDDDDDD-0000-0000-0000-000000000001'], 'Ciao mondo');
  // Nessun null e nessun undefined nel file.
  assert.equal(serializeProject(doc).includes('null'), false);
});
t('round trip stabile (secondo giro identico)', () => {
  const d1 = parseProject(JSON.stringify(macSample));
  const t1 = serializeProject(d1, new Date('2026-12-01T10:00:00Z'));
  const d2 = parseProject(t1);
  const t2 = serializeProject(d2, new Date('2026-12-01T10:00:00Z'));
  assert.equal(t1, t2);
});
t('file più recente rifiutato', () => {
  assert.throws(() => parseProject(JSON.stringify({ ...macSample, format: 4 })), (e: unknown) => e instanceof ProjectFileError && /formato 4/.test((e as Error).message));
  assert.throws(() => parseProject('non json'), ProjectFileError);
  assert.throws(() => parseProject('[]'), ProjectFileError);
});
t('file minimo e vecchio (formato 1) si apre', () => {
  const d = parseProject(JSON.stringify({ format: 1, appVersion: '1.1', savedAt: '2020-01-01T00:00:00Z', net: 0, subNet: 0, stage: {}, fixtures: [], objects: [] }));
  assert.equal(d.fixtures.length, 0);
  assert.equal(d.qlab!.markers.length, 0);
  assert.equal(d.format, 3);
});
t('profilo luce sincronizzato con libreria (stesso id)', () => {
  const libMover = presetMover();
  libMover.modelName = 'Versione libreria';
  const doc = parseProject(JSON.stringify({ ...macSample, library: [libMover] }));
  assert.equal(doc.fixtures[0].profile.modelName, 'Versione libreria');
});
t('nuovo progetto serializzabile', () => {
  const doc = newProject();
  const out = JSON.parse(serializeProject(doc));
  assert.equal(out.stage.width, 12);
  assert.equal(out.stage.deckBrightness, 0.35);
  assert.deepEqual(out.fixtures, []);
  assert.equal(out.qlab.teleprompterFontSize, 60);
});

// ── Operazioni ──
t('aggiungere / catena / conflitti', () => {
  let doc = newProject();
  const a = addFixtureInSeries(doc, presetMover());
  doc = a.doc;
  const b = addFixtureInSeries(doc, presetBar());
  doc = b.doc;
  const c = addFixtureInSeries(doc, presetPar());
  doc = c.doc;
  assert.deepEqual(doc.fixtures.map((f) => [f.universe, f.startAddress]), [[0, 1], [0, 13], [0, 43]]);
  assert.equal(conflictIds(doc.fixtures).size, 0);
  // Il quarto non entra in 512? Verifichiamo il passaggio all'universo successivo.
  assert.deepEqual(nextSlot({ ...doc.fixtures[2], startAddress: 500 }, 12), { universe: 1, address: 1 });
  // Conflitto: sposto la barra sopra il beam.
  const clash = { ...doc, fixtures: doc.fixtures.map((f, i) => (i === 1 ? { ...f, startAddress: 5 } : f)) };
  assert.equal(conflictIds(clash.fixtures).size, 2);
  const fixed = repatchChain(clash);
  assert.equal(conflictIds(fixed.fixtures).size, 0);
  assert.equal(doc.fixtures[0].label, 'Moving Head Beam 12ch 1');
});
t('profili indipendenti per luce + libreria', () => {
  let doc = newProject();
  doc = addFixtureInSeries(doc, presetPar()).doc;
  doc = addFixtureInSeries(doc, presetPar()).doc;
  assert.notEqual(doc.fixtures[0].profile.id, doc.fixtures[1].profile.id);
  const id0 = doc.fixtures[0].id;
  doc = updateProfile(doc, id0, (p) => { p.modelName = 'PAR rosso'; p.channels[1].qlabParam = 'PAR.1red'; });
  assert.equal(doc.fixtures[0].profile.modelName, 'PAR rosso');
  assert.equal(doc.fixtures[1].profile.modelName, 'PAR LED RGBW 8ch');
  assert.equal(doc.library!.find((p) => p.id === doc.fixtures[0].profile.id)!.modelName, 'PAR rosso');
});
t('fork di profilo condiviso (file macOS)', () => {
  const doc0 = parseProject(JSON.stringify({
    ...macSample,
    fixtures: [macSample.fixtures[0], { ...macSample.fixtures[0], id: 'AAAAAAAA-0000-0000-0000-000000000002', label: 'Beam 2' }],
  }));
  assert.equal(doc0.fixtures[0].profile.id, doc0.fixtures[1].profile.id);
  const doc1 = updateProfile(doc0, doc0.fixtures[1].id, (p) => { p.modelName = 'Beam B'; });
  assert.notEqual(doc1.fixtures[1].profile.id, doc1.fixtures[0].profile.id);
  assert.equal(doc1.fixtures[0].profile.modelName, 'Moving Head Beam 12ch');
});
t('duplicare e rimuovere', () => {
  let doc = newProject();
  doc = addFixtureInSeries(doc, presetMover()).doc;
  const id = doc.fixtures[0].id;
  doc = setInvolved(doc, id, true);
  const dup = duplicateFixture(doc, id)!;
  doc = dup.doc;
  assert.equal(doc.fixtures.length, 2);
  assert.equal(doc.fixtures[1].label.endsWith('(copia)'), true);
  assert.equal(doc.fixtures[1].startAddress, 13);
  assert.notEqual(doc.fixtures[1].profile.id, doc.fixtures[0].profile.id);
  assert.equal(doc.library!.length, 2);
  doc = setInvolved(doc, dup.id, true);
  assert.deepEqual(involvedFixtures(doc).map((f) => f.id), [id, dup.id]);
  doc = removeFixture(doc, id);
  assert.equal(doc.fixtures.length, 1);
  assert.equal(doc.qlab!.selected.length, 1);
});
t('ordine delle luci coinvolte segue la catena', () => {
  let doc = newProject();
  const a = addFixtureInSeries(doc, presetPar()); doc = a.doc;
  const b = addFixtureInSeries(doc, presetPar()); doc = b.doc;
  doc = setInvolved(doc, b.id, true);
  doc = setInvolved(doc, a.id, true);
  assert.deepEqual(doc.qlab!.selected, [a.id.toUpperCase(), b.id.toUpperCase()]);
});

// ── QLab: marker ──
t('marker: aggiungi/rimuovi/testi', () => {
  let q = defaultQLab();
  const r = withMarkerAdded(q, 5);
  q = r.q;
  assert.equal(q.markers[0].label, 'Marker 1');
  q = withLyrics(q, r.id, 'Testo');
  assert.equal(hasLyrics(q, r.id), true);
  q = withLyrics(q, r.id, '   ');
  assert.equal(hasLyrics(q, r.id), false);
  q = withLyrics(q, r.id, '');
  assert.deepEqual(q.lyrics, {});
  q = withMarkerRemoved(withLyrics(q, r.id, 'x'), r.id);
  assert.equal(q.markers.length, 0);
  assert.deepEqual(q.lyrics, {});
});
t('marker automatici: importa una volta, ripristina, rimuovi audio', () => {
  const analysis = { sections: [{ start: 0, label: 'Intro' }, { start: 30, label: 'Strofa' }], peaks: [{ time: 12 }, { time: 40 }] };
  let q = withMarkerAdded(defaultQLab(), 20).q;
  q = withAutoMarkers(q, analysis);
  assert.equal(q.markers.length, 5);
  assert.deepEqual(q.markers.map((m) => m.time), [0, 12, 20, 30, 40]);
  const again = withAutoMarkers(q, analysis);
  assert.equal(again.markers.length, 5);
  const cleared = { ...q, markers: q.markers.filter((m) => m.kind === 'manual') };
  const restored = withAutoMarkersRestored(cleared, analysis);
  assert.equal(restored.markers.length, 5);
  const noAudio = withAudioCleared({ ...restored, audioPath: '/a.mp3' });
  assert.equal(noAudio.markers.length, 1);
  assert.equal('audioPath' in noAudio, false);
  assert.equal(noAudio.autoImported, false);
});
t('normalizeQLab tollerante', () => {
  const q = normalizeQLab({ markers: [{ time: 3 }, { nope: 1 }], genre: 'Inesistente', lightConfigs: { 'aaaaaaaa-0000-0000-0000-000000000001': { colors: [{ hex: '#123456' }] } } });
  assert.equal(q.markers.length, 1);
  assert.equal(q.genre, undefined);
  assert.equal(q.lightConfigs['AAAAAAAA-0000-0000-0000-000000000001'].colors[0].hex, '#123456');
  assert.equal(q.teleprompterFontSize, 60);
});

console.log(`\n${n} test superati`);
