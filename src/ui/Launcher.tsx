// Schermata di avvio (stile CleanMyMac): azioni principali a sinistra, progetti recenti a destra.
import { useCallback, useEffect, useState } from 'react';
import { backend, errorText, type RecentEntry } from '../backend';
import { APP_VERSION } from '../model/project';
import { Icon } from './icons';
import { Button } from './widgets';

interface LauncherProps {
  onNew: () => void;
  onOpenDialog: () => void;
  onOpenPath: (path: string) => void;
  /** Se un progetto è aperto, permette di tornarci. */
  onReturn?: () => void;
  notify: (text: string, kind?: 'info' | 'error') => void;
}

function dirOf(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return i > 0 ? path.slice(0, i) : path;
}

function formatDate(ms: number): string {
  try {
    return new Date(ms).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return new Date(ms).toISOString();
  }
}

export function Launcher({ onNew, onOpenDialog, onOpenPath, onReturn, notify }: LauncherProps) {
  const [entries, setEntries] = useState<RecentEntry[] | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setEntries(await backend.recentList());
    } catch (e) {
      setEntries([]);
      notify(`Impossibile leggere i progetti recenti: ${errorText(e)}`, 'error');
    }
  }, [notify]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const remove = async (ids: string[]) => {
    try {
      await backend.recentRemove(ids);
    } catch (e) {
      notify(errorText(e), 'error');
    }
    await refresh();
  };

  const missing = (entries ?? []).filter((e) => !e.exists);

  return (
    <div className="launcher" data-section="launcher">
      <div className="launcher-main">
        <div className="launcher-spacer" />
        <img className="launcher-icon" src="/assets/AppIcon.png" alt="ArtNet Stage" draggable={false} />
        <div className="launcher-title">
          <h1>ArtNet Stage {APP_VERSION}</h1>
          <p>Prepara i progetti QLab 5 da Windows</p>
        </div>
        <div className="launcher-actions">
          <button type="button" className="action-btn prominent" onClick={onNew}>
            <Icon name="filePlus" size={24} />
            <span className="action-text">
              <b>Nuovo Progetto</b>
              <small>Progetto vuoto: aggiungi le luci e prepara QLab</small>
            </span>
          </button>
          <button type="button" className="action-btn" onClick={onOpenDialog}>
            <Icon name="folder" size={24} />
            <span className="action-text">
              <b>Apri da File…</b>
              <small>Scegli un file .artnetstage</small>
            </span>
          </button>
        </div>
        <div className="launcher-spacer" />
        {onReturn && (
          <button type="button" className="link-btn" onClick={onReturn}>
            Torna al progetto aperto
          </button>
        )}
      </div>

      <div className="launcher-divider" />

      <div className="launcher-recents">
        <div className="recents-head">
          <h2>Progetti Recenti</h2>
          <span className="spacer" />
          {missing.length > 0 && (
            <Button small title="Toglie dall'elenco i file che non esistono più" onClick={() => void remove(missing.map((m) => m.id))}>
              Rimuovi non trovati
            </Button>
          )}
        </div>

        {entries !== null && entries.length === 0 && (
          <div className="recents-empty">
            <Icon name="clock" size={34} />
            <b>Nessun progetto recente</b>
            <span>I progetti che apri o salvi compariranno qui.</span>
          </div>
        )}

        <div className="recents-list">
          {(entries ?? []).map((e) => (
            <div
              key={e.id}
              className={`recent-row${e.exists ? '' : ' missing'}`}
              role="button"
              tabIndex={e.exists ? 0 : -1}
              onMouseEnter={() => setHovered(e.id)}
              onMouseLeave={() => setHovered((h) => (h === e.id ? null : h))}
              onClick={() => e.exists && onOpenPath(e.path)}
              onKeyDown={(ev) => {
                if ((ev.key === 'Enter' || ev.key === ' ') && e.exists) {
                  ev.preventDefault();
                  onOpenPath(e.path);
                }
              }}
            >
              <span className="recent-icon">
                <Icon name={e.exists ? 'theater' : 'folderQuestion'} size={20} />
              </span>
              <span className="recent-text">
                <b>{e.name}</b>
                <small className="path">{dirOf(e.path)}</small>
                {e.exists ? (
                  <small>
                    Modificato {formatDate(e.modified)} · {e.lightCount} {e.lightCount === 1 ? 'luce' : 'luci'} in catena
                  </small>
                ) : (
                  <small className="not-found">File non trovato</small>
                )}
              </span>
              {(hovered === e.id || !e.exists) && (
                <button
                  type="button"
                  className="recent-remove"
                  title="Rimuovi dall'elenco"
                  aria-label="Rimuovi dall'elenco"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    void remove([e.id]);
                  }}
                >
                  <Icon name="xCircle" size={18} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
