// Contesto condiviso dalle schede: documento di progetto, modifica, notifiche e sessione audio.
import { createContext, useContext } from 'react';
import type { ProjectDoc } from './model/types';
import type { AudioSession } from './audio/session';

export interface ProjectContextValue {
  doc: ProjectDoc;
  /** Applica una trasformazione al documento (segna il progetto come modificato). */
  edit: (fn: (d: ProjectDoc) => ProjectDoc) => void;
  notify: (text: string, kind?: 'info' | 'error') => void;
  audio: AudioSession;
  /** Cartella del file di progetto, se già salvato. */
  projectDir: string | null;
  /** Scheda attiva (le schede restano montate: le viste con animazioni si fermano quando sono nascoste). */
  active: boolean;
}

export const ProjectContext = createContext<ProjectContextValue | null>(null);

export function useProject(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProject fuori da ProjectContext');
  return ctx;
}
