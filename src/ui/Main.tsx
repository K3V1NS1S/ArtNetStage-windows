// Schermata principale: barra degli strumenti (Nuovo, Apri, Salva…), schede Luci e QLab.
import { useEffect, useMemo, useState } from 'react';
import type { ProjectDoc } from '../model/types';
import { ProjectContext, type ProjectContextValue } from '../context';
import { useAudioSession } from '../audio/session';
import { Icon } from './icons';
import { Button } from './widgets';
import { LuciTab } from '../luci/LuciTab';
import { QLabTab } from '../qlab/QLabTab';

export type TabId = 'luci' | 'qlab';

interface MainProps {
  project: { key: number; doc: ProjectDoc; path: string | null };
  dirty: boolean;
  name: string;
  edit: (fn: (d: ProjectDoc) => ProjectDoc) => void;
  notify: (text: string, kind?: 'info' | 'error') => void;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onHome: () => void;
  visible: boolean;
}

function dirOf(path: string | null): string | null {
  if (!path) return null;
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return i > 0 ? path.slice(0, i) : null;
}

export function Main({ project, dirty, name, edit, notify, onNew, onOpen, onSave, onSaveAs, onHome, visible }: MainProps) {
  const [tab, setTab] = useState<TabId>('luci');
  const projectDir = dirOf(project.path);
  const audio = useAudioSession({ doc: project.doc, projectDir, edit });

  // Quando la finestra torna alla schermata di avvio la musica si ferma (come chiudere la finestra QLab).
  useEffect(() => {
    if (!visible) audio.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const ctx = useMemo<ProjectContextValue>(
    () => ({ doc: project.doc, edit, notify, audio, projectDir, active: visible && tab === 'luci' }),
    [project.doc, edit, notify, audio, projectDir, visible, tab],
  );
  const qlabCtx = useMemo<ProjectContextValue>(() => ({ ...ctx, active: visible && tab === 'qlab' }), [ctx, visible, tab]);

  return (
    <div className="main" data-section={tab}>
      <div className="toolbar">
        <div className="toolbar-group">
          <Button icon="home" small title="Torna alla schermata di avvio" onClick={onHome} className="home-btn">
            Avvio
          </Button>
          <span className="toolbar-sep" />
          <Button icon="filePlus" title="Nuovo progetto (Ctrl+N)" onClick={onNew}>
            Nuovo
          </Button>
          <Button icon="folder" title="Apri un progetto (Ctrl+O)" onClick={onOpen}>
            Apri
          </Button>
          <Button icon="save" prominent title="Salva (Ctrl+S)" onClick={onSave}>
            Salva
          </Button>
          <Button title="Salva con nome… (Ctrl+Maiusc+S)" onClick={onSaveAs}>
            Salva con nome…
          </Button>
        </div>

        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'luci'} className={tab === 'luci' ? 'on' : ''} onClick={() => setTab('luci')}>
            <Icon name="bulb" size={17} />
            Luci
          </button>
          <button type="button" role="tab" aria-selected={tab === 'qlab'} className={tab === 'qlab' ? 'on' : ''} onClick={() => setTab('qlab')}>
            <Icon name="music" size={17} />
            QLab
          </button>
        </div>

        <div className="toolbar-right">
          <span className={`doc-name${dirty ? ' dirty' : ''}`} title={project.path ?? 'Progetto non ancora salvato'}>
            {dirty ? '● ' : ''}
            {name}.artnetstage
          </span>
        </div>
      </div>

      <div className="tab-host" hidden={tab !== 'luci'}>
        <ProjectContext.Provider value={ctx}>
          <LuciTab />
        </ProjectContext.Provider>
      </div>
      <div className="tab-host" hidden={tab !== 'qlab'}>
        <ProjectContext.Provider value={qlabCtx}>
          <QLabTab />
        </ProjectContext.Provider>
      </div>
    </div>
  );
}
