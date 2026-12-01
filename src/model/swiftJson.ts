// Serializzatore JSON che imita `JSONEncoder` di Swift con `.prettyPrinted` + `.sortedKeys`:
// chiavi ordinate, indentazione a 2 spazi, `"chiave" : valore`, `[]` e `{}` per i contenitori vuoti.
// I valori `undefined` vengono omessi (equivale a un opzionale Swift nil: la chiave non compare).

function escapeString(s: string): string {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const code = s.charCodeAt(i);
    if (c === '"') out += '\\"';
    else if (c === '\\') out += '\\\\';
    else if (c === '/') out += '\\/'; // Swift scrive «\/» per lo slash
    else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else if (c === '\t') out += '\\t';
    else if (c === '\b') out += '\\b';
    else if (c === '\f') out += '\\f';
    else if (code < 0x20) out += '\\u' + code.toString(16).padStart(4, '0');
    else out += c;
  }
  return out + '"';
}

function number(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return String(n);
}

function compare(a: string, b: string): number {
  // Swift ordina le chiavi per valore Unicode (code point): stesso risultato del confronto per code unit sui caratteri BMP.
  return a < b ? -1 : a > b ? 1 : 0;
}

function write(value: unknown, indent: string): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
      return escapeString(value);
    case 'number':
      return number(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'object':
      break;
    default:
      return 'null';
  }
  const inner = indent + '  ';
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((v) => inner + write(v === undefined ? null : v, inner));
    return '[\n' + items.join(',\n') + '\n' + indent + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined && typeof obj[k] !== 'function')
    .sort(compare);
  if (keys.length === 0) return '{}';
  const items = keys.map((k) => inner + escapeString(k) + ' : ' + write(obj[k], inner));
  return '{\n' + items.join(',\n') + '\n' + indent + '}';
}

export function swiftJson(value: unknown): string {
  return write(value, '');
}
