# ArtNet Stage 4.11.0 — Windows

Versione Windows **semplificata** di ArtNet Stage, pensata per un solo scopo: **preparare i progetti QLab 5 da un PC
Windows** senza avere un Mac. Un'unica finestra con la Schermata di Avvio e due schede:

- **Luci** — configurazione esatta delle fixture: canali DMX, parametri QLab, ruota colori, strobo (intervallo Open,
  intervallo attivo, frequenza massima in Hz), gobo, prisma a 3 intervalli, barre LED multi-pixel;
- **QLab** — audio e forma d'onda, BPM e marker automatici, genere, luci coinvolte con le loro opzioni, pacchetto per
  l'IA, script restituiti dall'IA e Teleprompter / Text Cue per marker.

Non ci sono viewport 3D, ricevitore Art-Net UDP, Rete, Catena, Palco, DMX né pulsante Test.

I progetti `.artnetstage` sono quelli della versione macOS (formato 3, **compatibili nei due sensi**): aprendo un file
creato su Mac l'app carica luci, canali, parametri QLab, marker e testi, e al salvataggio **conserva senza modifiche**
i dati che non gestisce (palco, posizioni 3D, camera, livelli…).

## Uso rapido

1. **Avvio** — `Nuovo Progetto`, `Apri da File…` (`.artnetstage`) oppure un elemento di `Progetti Recenti`.
   Anche il doppio clic su un `.artnetstage` apre il file (se l'app è già aperta lo carica nella stessa finestra).
2. **Luci** — scegli un preset (Beam, PAR LED, barre LED, Wall Wash, fumo) o il profilo vuoto, indirizza la luce
   (oppure «Collega in serie»), poi modifica i canali: ruolo, nome del parametro QLab (per esempio `Beam12CH.1pan`),
   ruota colori, strobo, gobo, prisma. Ogni luce ha un profilo indipendente.
3. **QLab** — importa la traccia (pulsante o trascinamento nel riquadro), controlla BPM e marker, aggiungi/rinomina/
   sposta i marker, spunta le «Luci coinvolte» e imposta colori, strobo, gobo, prisma e pixel per ciascuna.
   `Copia Pacchetto per IA` genera il testo da dare a un assistente; incolla nella sezione D gli script ricevuti per
   controllarli, copiarli o esportarli in `.applescript`. Nel Teleprompter scrivi il testo sotto ogni marker e usa
   `Copia Script Text Cue QLab 5`.
4. **Salva** — `Salva` / `Salva con nome…`.

Scorciatoie: `Ctrl+N` nuovo · `Ctrl+O` apri · `Ctrl+S` salva · `Ctrl+Maiusc+S` salva con nome · `Spazio` Play/Pausa
(non nei campi di testo) · `Canc` / `⌫` elimina il marker selezionato.

**Forma d'onda** — il righello dei secondi (28 px) sposta soltanto la testina; la rotellina scorre a destra e a
sinistra; `Ctrl`/`Alt` + rotellina (o pizzico sul trackpad) fa lo zoom; i marker si trascinano e con il doppio clic si
rinominano e si cambia il tempo.

## Stack

| Livello | Tecnologia |
|---|---|
| App nativa | **Tauri 2** (Rust, WebView2), una sola finestra con barra del titolo personalizzata |
| Interfaccia | **React 18 + TypeScript**, Vite — nessuna libreria 3D |
| Audio | Web Audio API (WAV, MP3, M4A…) + decoder AIFF proprio; analisi BPM/sezioni in locale |
| Installer | NSIS (italiano/inglese) e MSI, estensione `.artnetstage` associata |

Versione **4.11.0** in `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, nel titolo della finestra e
nei nomi dei file di rilascio. Il workflow controlla che coincidano.

## Struttura

```
ArtNetStage-Windows/
├─ .github/workflows/build-windows.yml   CI: build su windows-latest → .exe / setup / .msi come Artifacts
├─ index.html · vite.config.ts · tsconfig*.json · package.json
├─ public/assets/                        AppIcon.png, favicon.png
├─ tests/                                model.test.ts (28) · logic.test.ts (17)
├─ src/
│   ├─ main.tsx · App.tsx · context.tsx  avvio, schermate, scorciatoie, apri/salva, contesto del progetto
│   ├─ backend.ts                        ponte tipizzato verso Rust (comandi + eventi)
│   ├─ model/                            formato .artnetstage e logica (senza interfaccia)
│   │   ├─ types · uuid · swiftJson · project   JSON identico a Swift Codable, chiavi sconosciute conservate
│   │   ├─ profile · presets · ops              profili fixture, preset, indirizzamento e catena
│   │   └─ qlab · qlabPackage · qlabTextCues · qlabReturnScripts   marker, pacchetto IA, Text Cue, script di ritorno
│   ├─ audio/                            decodifica, analizzatore BPM/sezioni, motore di riproduzione, orologio
│   ├─ ui/                               Launcher, Main (barra + schede), TitleBar, widgets, icone
│   ├─ luci/                             scheda Luci: elenco, profilo, tabella canali, ottiche
│   ├─ qlab/                             scheda QLab: audio/waveform, luci coinvolte, pacchetto, script, teleprompter
│   └─ styles/                           tema (vetro translucido, gradienti rosa/viola per Luci e verde acqua per QLab)
└─ src-tauri/
    ├─ tauri.conf.json · capabilities/default.json · icons/
    └─ src/
        ├─ store.rs      scrittura atomica, archivio chiave/valore, progetti recenti
        ├─ files.rs      lettura/scrittura di testo (progetti, script) e byte audio, file da riga di comando
        ├─ commands.rs   comandi invocabili dalla UI
        └─ lib.rs · main.rs   plugin dialoghi file + istanza unica
```

Il backend fa solo ciò che il browser non può: file su disco, progetti recenti, archivio, istanza unica. Il drag and
drop dei file audio usa le API HTML5 (`dragDropEnabled: false` nella finestra): un file trascinato non espone il
percorso completo, quindi nel progetto resta solo il nome; con «Importa traccia…» si salva il percorso completo e alla
riapertura la traccia si ricarica da sola.

## Sviluppo

Servono Node.js 20+ (consigliato 22), Rust stable e il [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)
(già presente in Windows 10/11 aggiornati).

```powershell
npm install
npm run tauri dev                # app in modalità sviluppo
npm run tauri build              # installer e .exe in src-tauri/target/release
npm run typecheck                # controllo TypeScript
npm test                         # 45 test della logica (modelli, QLab, audio)
cd src-tauri; cargo test --lib   # test del backend Rust
```

## Build su GitHub

Il workflow `.github/workflows/build-windows.yml` compila su `windows-latest` e pubblica come **Artifacts**:

- `ArtNetStage-4.11.0-win-x64-portable.exe` — eseguibile singolo (richiede WebView2)
- `ArtNetStage-4.11.0-win-x64-setup.exe` — installer NSIS (installazione per utente, senza amministratore)
- `ArtNetStage-4.11.0-win-x64.msi` — installer MSI (passo non bloccante)

Su un tag `v*` (per esempio `v4.11.0`) i file vengono allegati anche a una Release.
Il repository non contiene `package-lock.json` né `Cargo.lock`: dopo la prima build conviene aggiungerli al commit per
avere build riproducibili.

## Compatibilità con macOS

I progetti `.artnetstage` sono JSON in formato 3, scritti come Swift Codable: chiavi ordinate, `" : "`, rientro di
2 spazi, UUID maiuscoli, `Data` in base64, `savedAt` ISO 8601, `rawValue` esatti delle enumerazioni. I file dei formati
precedenti si aprono con le stesse migrazioni dell'app Mac; i file con un formato **più recente** del 3 vengono
rifiutati con un messaggio, per non rovinarli.

Le modifiche ai profili di una luce vengono riflesse anche nella libreria del progetto, come sul Mac. Un profilo
condiviso o un preset viene duplicato (nuovo UUID) alla prima modifica, così le altre luci non cambiano.

## Stato della verifica

Il codice è stato controllato in un ambiente senza accesso a internet, dove non si possono eseguire `npm install` né
`cargo build`. Cosa è stato verificato davvero:

- TypeScript: controllo dei tipi senza errori; 45 test della logica superati (formato file, round-trip, preset,
  indirizzamento, marker, pacchetto IA, Text Cue, script di ritorno, analisi audio);
- interfaccia: l'app compilata con esbuild e un backend Tauri simulato è stata provata in Chrome — Avvio, Luci
  (aggiunta, catena, parametri QLab), QLab (importazione, BPM 119,7 su una traccia a 120, marker, zoom, Spazio,
  Canc, pacchetto, script di ritorno, Teleprompter), salvataggio, riapertura dai recenti e richiesta di conferma alla
  chiusura, senza errori in console;
- Rust: sintassi valida (`rustfmt`) e tutti i comandi usati dall'interfaccia sono registrati.

Non è stato possibile compilare la parte Rust né il pacchetto Tauri: **la prima build su GitHub Actions è la prova
reale**. Se un passo fallisce, copiare l'errore e correggerlo è questione di una riga.

## Dati dell'app

Progetti recenti e archivio stanno in `%APPDATA%\local.artnetstage.windows\`.
