// Box «script restituiti dall'IA»: si incolla la risposta dell'assistente, l'app la divide in N script (uno per luce),
// controlla che usino solo i parametri QLab mappati con interi 0–255, e permette di copiarli o esportarli.

import type { PatchedFixture } from './types';

export interface ReturnedScript {
  /** Posizione (0-based) nell'elenco trovato. */
  index: number;
  /** Numero e totale letti dall'intestazione `=== SCRIPT k di N · nome ===`, se presente. */
  headerNumber?: number;
  headerTotal?: number;
  headerLabel?: string;
  /** Luce associata (per numero di intestazione, altrimenti per ordine). */
  fixtureId?: string;
  fixtureLabel?: string;
  /** Testo pronto da incollare in uno Script Cue (con l'intestazione come commento AppleScript). */
  body: string;
  cueCount: number;
  commandCount: number;
  /** Problemi trovati (vuoto = nessuno). */
  issues: string[];
}

export interface ReturnReport {
  expected: number;
  scripts: ReturnedScript[];
  /** Problemi generali (numero di script diverso dall'atteso, luci senza script, duplicati). */
  issues: string[];
}

const HEADER_RE = /^\s*(?:--\s*|\/\/\s*|#\s*)?={2,}\s*SCRIPT\s+(\d+)\s+(?:di|of|\/)\s+(\d+)\s*(?:[·\-–—:|]\s*(.*?))?\s*={2,}\s*$/i;
const TELL_RE = /tell application id "com\.figure53\.QLab\.5"/;

interface Raw {
  body: string;
  header?: { num: number; total: number; label: string };
}

function headerOf(line: string): Raw['header'] | undefined {
  const m = HEADER_RE.exec(line);
  if (!m) return undefined;
  return { num: Number(m[1]), total: Number(m[2]), label: (m[3] ?? '').trim() };
}

function normalizeHeaderLine(h: NonNullable<Raw['header']>): string {
  return `-- === SCRIPT ${h.num} di ${h.total}${h.label ? ' · ' + h.label : ''} ===`;
}

function stripOuterBlank(s: string): string {
  return s.replace(/^\s*\n/, '').replace(/\s+$/, '');
}

/** Divide il testo incollato nei blocchi di script. */
export function splitReturnedText(text: string): Raw[] {
  const src = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const out: Raw[] = [];

  // 1) Blocchi di codice ```…```
  const fence = /```[^\n]*\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  let lastEnd = 0;
  const fenced: Array<{ start: number; end: number; body: string }> = [];
  while ((m = fence.exec(src)) !== null) {
    fenced.push({ start: m.index, end: m.index + m[0].length, body: m[1] });
  }
  const scriptFences = fenced.filter((f) => TELL_RE.test(f.body));
  if (scriptFences.length > 0) {
    for (const f of scriptFences) {
      let header: Raw['header'];
      const lines = f.body.split('\n');
      let body = f.body;
      const firstIdx = lines.findIndex((l) => l.trim() !== '');
      if (firstIdx >= 0) {
        header = headerOf(lines[firstIdx]);
        if (header) {
          lines.splice(firstIdx, 1);
          body = lines.join('\n');
        }
      }
      if (!header) {
        // Intestazione scritta come testo prima del blocco (dopo il blocco precedente).
        const before = src.slice(lastEnd, f.start).split('\n');
        for (let i = before.length - 1; i >= 0; i--) {
          const h = headerOf(before[i]);
          if (h) {
            header = h;
            break;
          }
          if (before[i].trim() !== '' && !/^\s*[#*>\-]/.test(before[i]) && before.length - i > 6) break;
        }
      }
      lastEnd = f.end;
      out.push({ body: stripOuterBlank(body), header });
    }
    return out;
  }

  // 2) Nessun blocco di codice: si divide alle intestazioni.
  const lines = src.split('\n');
  const marks: Array<{ line: number; header: NonNullable<Raw['header']> }> = [];
  lines.forEach((l, i) => {
    const h = headerOf(l);
    if (h) marks.push({ line: i, header: h });
  });
  if (marks.length > 0) {
    marks.forEach((mk, k) => {
      const end = k + 1 < marks.length ? marks[k + 1].line : lines.length;
      const body = stripOuterBlank(lines.slice(mk.line + 1, end).join('\n'));
      if (TELL_RE.test(body)) out.push({ body, header: mk.header });
    });
    if (out.length > 0) return out;
  }

  // 3) Nessuna intestazione: ogni `tell application id "com.figure53.QLab.5"` a inizio riga apre uno script.
  const starts: number[] = [];
  lines.forEach((l, i) => {
    if (/^\s*tell application id "com\.figure53\.QLab\.5"/.test(l)) starts.push(i);
  });
  starts.forEach((st, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : lines.length;
    out.push({ body: stripOuterBlank(lines.slice(st, end).join('\n')) });
  });
  return out;
}

/** Valori `Parametro = Intero` dentro i `set command text of newCue to "…" & return & "…"`. */
export function extractCommands(body: string): Array<{ param: string; value: string }> {
  const out: Array<{ param: string; value: string }> = [];
  const re = /set command text of\s+\w+\s+to\s+(.+)$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    const lits = m[1].match(/"((?:[^"\\]|\\.)*)"/g) ?? [];
    for (const lit of lits) {
      const inner = lit.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      const kv = /^\s*(.+?)\s*=\s*(.+?)\s*$/.exec(inner);
      if (kv) out.push({ param: kv[1], value: kv[2] });
    }
  }
  return out;
}

function allowedParams(f: PatchedFixture): Set<string> {
  const set = new Set<string>();
  for (const c of f.profile.channels) {
    const q = c.qlabParam?.trim();
    if (q) set.add(q);
  }
  return set;
}

/** Analizza la risposta incollata rispetto alle luci coinvolte (nell'ordine della catena). */
export function analyzeReturned(text: string, lights: PatchedFixture[]): ReturnReport {
  const raws = text.trim() === '' ? [] : splitReturnedText(text);
  const expected = lights.length;
  const issues: string[] = [];
  const used = new Set<number>();

  const scripts: ReturnedScript[] = raws.map((r, index) => {
    const sIssues: string[] = [];
    // Luce: per numero dell'intestazione (se valido e libero), altrimenti per ordine.
    let lightIndex = -1;
    if (r.header && r.header.num >= 1 && r.header.num <= expected && !used.has(r.header.num - 1)) lightIndex = r.header.num - 1;
    else if (index < expected && !used.has(index)) lightIndex = index;
    if (lightIndex >= 0) used.add(lightIndex);
    const light = lightIndex >= 0 ? lights[lightIndex] : undefined;

    if (r.header && light && r.header.label && r.header.label !== light.label) {
      sIssues.push(`L'intestazione dice «${r.header.label}» ma lo script è stato assegnato a «${light.label}».`);
    }
    if (!light) sIssues.push('Script in più: non corrisponde a nessuna luce coinvolta.');

    const first = r.body.split('\n').find((l) => l.trim() !== '' && !l.trim().startsWith('--'));
    if (!first || !TELL_RE.test(first)) sIssues.push('Non inizia con «tell application id "com.figure53.QLab.5" to tell front workspace».');
    const lastLine = r.body.split('\n').filter((l) => l.trim() !== '').pop()?.trim() ?? '';
    if (!/^end tell$/i.test(lastLine)) sIssues.push('Non termina con «end tell».');

    const cueCount = (r.body.match(/make type "Light"/g) ?? []).length;
    if (cueCount === 0) sIssues.push('Nessuna cue di tipo Light.');

    const cmds = extractCommands(r.body);
    const allowed = light ? allowedParams(light) : null;
    const unknown = new Set<string>();
    const badValue = new Set<string>();
    for (const c of cmds) {
      if (!/^\d+$/.test(c.value) || Number(c.value) > 255) badValue.add(`${c.param} = ${c.value}`);
      if (allowed && allowed.size > 0 && !allowed.has(c.param)) unknown.add(c.param);
    }
    if (allowed && allowed.size === 0 && cmds.length > 0) {
      sIssues.push('La luce non ha parametri QLab mappati (scheda Luci): i nomi usati nello script non si possono verificare.');
    }
    if (unknown.size > 0) sIssues.push(`Parametri non mappati per questa luce: ${[...unknown].slice(0, 6).join(', ')}${unknown.size > 6 ? '…' : ''}.`);
    if (badValue.size > 0) sIssues.push(`Valori non validi (servono interi 0–255): ${[...badValue].slice(0, 4).join('; ')}${badValue.size > 4 ? '…' : ''}.`);

    const headerLine = r.header
      ? normalizeHeaderLine(r.header)
      : light
        ? `-- === SCRIPT ${lightIndex + 1} di ${expected} · ${light.label} ===`
        : '';
    const hasHeaderAlready = r.body.split('\n').some((l) => headerOf(l));
    const body = (headerLine && !hasHeaderAlready ? headerLine + '\n' : '') + r.body;

    return {
      index,
      headerNumber: r.header?.num,
      headerTotal: r.header?.total,
      headerLabel: r.header?.label,
      fixtureId: light?.id,
      fixtureLabel: light?.label,
      body,
      cueCount,
      commandCount: cmds.length,
      issues: sIssues,
    };
  });

  if (raws.length > 0 && raws.length !== expected) {
    issues.push(`Trovati ${raws.length} script, ma le luci coinvolte sono ${expected}. Chiedi all'IA gli script mancanti (uno per luce).`);
  }
  const missing = lights.filter((_, i) => !used.has(i));
  if (raws.length > 0 && missing.length > 0) {
    issues.push(`Senza script: ${missing.map((l) => l.label).join(', ')}.`);
  }
  return { expected, scripts, issues };
}

/** Nome file sicuro per Windows: `01 - Beam 1.applescript`. */
export function scriptFileName(index: number, label: string | undefined, total: number): string {
  const width = Math.max(2, String(total).length);
  const num = String(index + 1).padStart(width, '0');
  const safe = (label ?? '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 60);
  return safe ? `${num} - ${safe}.applescript` : `${num}.applescript`;
}

/** Tutti gli script in un solo testo, separati da una riga di commento. */
export function combineScripts(scripts: ReturnedScript[]): string {
  return scripts.map((s) => s.body).join('\n\n-- ----------------------------------------------------------------\n\n') + '\n';
}
