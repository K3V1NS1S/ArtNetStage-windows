// Decoder AIFF / AIFF-C (Chromium non lo legge). PCM 8/16/24/32 bit big-endian, `sowt` (little-endian),
// float 32/64 bit (`fl32`, `fl64`). Restituisce i campioni come Float32 per canale.

export interface DecodedPcm {
  sampleRate: number;
  channels: Float32Array[];
}

export class AiffError extends Error {}

export function isAiff(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 12) return false;
  const v = new DataView(bytes);
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  return tag(0) === 'FORM' && (tag(8) === 'AIFF' || tag(8) === 'AIFC');
}

/** Numero a 80 bit (IEEE extended, big-endian) → double. */
function readExtended(v: DataView, o: number): number {
  const se = v.getUint16(o);
  const sign = se & 0x8000 ? -1 : 1;
  const exp = se & 0x7fff;
  const hi = v.getUint32(o + 2);
  const lo = v.getUint32(o + 6);
  if (exp === 0 && hi === 0 && lo === 0) return 0;
  if (exp === 0x7fff) return sign * Infinity;
  const e = exp - 16383;
  return sign * (hi * Math.pow(2, e - 31) + lo * Math.pow(2, e - 63));
}

export function decodeAiff(bytes: ArrayBuffer): DecodedPcm {
  if (!isAiff(bytes)) throw new AiffError('Il file non è un AIFF valido.');
  const v = new DataView(bytes);
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  const isC = tag(8) === 'AIFC';

  let numChannels = 0;
  let numFrames = 0;
  let bits = 0;
  let sampleRate = 0;
  let compression = 'NONE';
  let dataStart = -1;
  let dataBytes = 0;

  let pos = 12;
  while (pos + 8 <= bytes.byteLength) {
    const id = tag(pos);
    const size = v.getUint32(pos + 4);
    const body = pos + 8;
    if (id === 'COMM') {
      numChannels = v.getUint16(body);
      numFrames = v.getUint32(body + 2);
      bits = v.getUint16(body + 6);
      sampleRate = readExtended(v, body + 8);
      if (isC && size >= 22) compression = tag(body + 18);
    } else if (id === 'SSND') {
      const offset = v.getUint32(body);
      dataStart = body + 8 + offset;
      dataBytes = Math.max(Math.min(size - 8 - offset, bytes.byteLength - dataStart), 0);
    }
    pos = body + size + (size & 1); // i blocchi sono allineati a 2 byte
  }
  if (numChannels < 1 || numChannels > 32 || dataStart < 0) throw new AiffError('AIFF incompleto (mancano COMM o SSND).');
  if (!(sampleRate > 0)) throw new AiffError('AIFF con frequenza di campionamento non valida.');

  const comp = compression;
  const littleEndian = comp === 'sowt';
  const isFloat = comp === 'fl32' || comp === 'FL32' || comp === 'fl64' || comp === 'FL64';
  if (!(comp === 'NONE' || comp === 'none' || littleEndian || isFloat)) {
    throw new AiffError(`Compressione AIFF non supportata («${comp}»). Esporta la traccia in WAV o MP3.`);
  }
  const bytesPer = Math.ceil(bits / 8);
  if (!isFloat && ![1, 2, 3, 4].includes(bytesPer)) throw new AiffError(`AIFF a ${bits} bit non supportato.`);
  if (isFloat && bytesPer !== 4 && bytesPer !== 8) throw new AiffError(`AIFF float a ${bits} bit non supportato.`);

  const frameSize = bytesPer * numChannels;
  const frames = Math.min(numFrames, Math.floor(dataBytes / frameSize));
  const channels: Float32Array[] = Array.from({ length: numChannels }, () => new Float32Array(frames));

  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < numChannels; c++) {
      const o = dataStart + f * frameSize + c * bytesPer;
      let s: number;
      if (isFloat) s = bytesPer === 4 ? v.getFloat32(o, littleEndian) : v.getFloat64(o, littleEndian);
      else if (bytesPer === 1) s = v.getInt8(o) / 128;
      else if (bytesPer === 2) s = v.getInt16(o, littleEndian) / 32768;
      else if (bytesPer === 3) {
        const b0 = v.getUint8(o);
        const b1 = v.getUint8(o + 1);
        const b2 = v.getUint8(o + 2);
        let n = littleEndian ? (b2 << 16) | (b1 << 8) | b0 : (b0 << 16) | (b1 << 8) | b2;
        if (n & 0x800000) n -= 0x1000000;
        s = n / 8388608;
      } else s = v.getInt32(o, littleEndian) / 2147483648;
      channels[c][f] = s;
    }
  }
  return { sampleRate, channels };
}
