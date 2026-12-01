// Decodifica di una traccia audio (mp3, wav, m4a/aac, aiff) in `AudioBuffer`.

import { decodeAiff, isAiff } from './aiff';

export const AUDIO_EXTENSIONS = ['mp3', 'wav', 'm4a', 'aiff', 'aif', 'aifc'] as const;

export function audioExtension(name: string): string {
  const m = /\.([^./\\]+)$/.exec(name);
  return m ? m[1].toLowerCase() : '';
}

export function isAudioName(name: string): boolean {
  return (AUDIO_EXTENSIONS as readonly string[]).includes(audioExtension(name));
}

export function baseName(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return i >= 0 ? path.slice(i + 1) : path;
}

export async function decodeAudio(ctx: BaseAudioContext, bytes: ArrayBuffer, fileName: string): Promise<AudioBuffer> {
  if (isAiff(bytes) || ['aiff', 'aif', 'aifc'].includes(audioExtension(fileName))) {
    if (isAiff(bytes)) {
      const pcm = decodeAiff(bytes);
      const frames = pcm.channels[0].length;
      const buf = ctx.createBuffer(pcm.channels.length, Math.max(frames, 1), pcm.sampleRate);
      pcm.channels.forEach((ch, i) => buf.getChannelData(i).set(ch));
      return buf;
    }
  }
  try {
    // decodeAudioData consuma il buffer: se ne passa una copia.
    return await ctx.decodeAudioData(bytes.slice(0));
  } catch {
    throw new Error(`Impossibile decodificare «${fileName}». Formati supportati: MP3, WAV, M4A, AIFF.`);
  }
}

export function channelsOf(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
}
