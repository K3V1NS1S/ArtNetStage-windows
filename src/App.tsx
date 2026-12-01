// Applicazione: una sola finestra con la schermata di avvio e la schermata principale (schede Luci e QLab).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import { backend, errorText, onOpenFile } from './backend';
import { APP_VERSION, newProject, parseProject, serializeProject } from './model/project';
import type { ProjectDoc } from './model/types';
import { TitleBar } from './ui/TitleBar';
import { Launcher } from './ui/Launcher';
import { Main } from './ui/Main';
import { Modal, ToastStack, type ModalAction, type Toast } from './ui/widgets';

const FILTERS = [{ name: 'Progetto ArtNet Stage', extensions: ['artnetstage'] }];

interface Project {
  /** Cambia a ogni apertura: rimonta le schede (sessione audio compresa). */
  key: number;
  doc: ProjectDoc;
  /** Documento all'ultimo salvataggio: `doc !== saved` = modifiche non salvate. */
  saved: ProjectDoc;
  path: string | null;
}

type SaveChoice = 'save' | 'discard' | 'cancel';

interface DialogState {
  title: string;
  body: string;
  actions: ModalAction[];
  onClose?: () => void;
}

function fileTitle(path: string | null): string {
  if (!path) return 'Senza titolo';
  const name = path.split(/[\\/]/).pop() ?? path;
  return name.replace(/\.artnetstage$/i, '');
}

export default function App() {
  const [project, setProject] = useState<Project | null>(null);
  const [screen, setScreen] = useState<'launcher' | 'main'>('launcher');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const keyRef = useRef(0);
  const toastId = useRef(0);
  const projectRef = useRef<Project | null>(null);
  projectRef.current = project;
  const busy = useRef(false);

  const dirty = project !== null && project.doc !== project.saved;
  const title = screen === 'launcher' || !project ? `ArtNet Stage ${APP_VERSION}` : `${fileTitle(project.path)} — ArtNet Stage ${APP_VERSION}`;

  // ───────────── Notifiche e dialoghi ─────────────

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const notify = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 9000 : 4500);
  }, []);

  const showAlert = useCallback((titleText: string, body: string) => {
    setDialog({ title: titleText, body, actions: [{ label: 'OK', prominent: true, onClick: () => setDialog(null) }], onClose: () => setDialog(null) });
  }, []);

  const askUnsaved = useCallback(
    (): Promise<SaveChoice> =>
      new Promise((resolve) => {
        const finish = (c: SaveChoice) => {
          setDialog(null);
          resolve(c);
        };
        setDialog({
          title: 'Modifiche non salvate',
          body: `Il progetto «${fileTitle(projectRef.current?.path ?? null)}» ha modifiche non salvate. Vuoi salvarle prima di continuare?`,
          actions: [
            { label: 'Annulla', onClick: () => finish('cancel') },
            { label: 'Non salvare', danger: true, onClick: () => finish('discard') },
            { label: 'Salva', prominent: true, onClick: () => finish('save') },
          ],
          onClose: () => finish('cancel'),
        });
      }),
    [],
  );

  // ───────────── Documento ─────────────

  const edit = useCallback((fn: (d: ProjectDoc) => ProjectDoc) => {
    setProject((prev) => {
      if (!prev) return prev;
      const next = fn(prev.doc);
      return next === prev.doc ? prev : { ...prev, doc: next };
    });
  }, []);

  const saveProject = useCallback(
    async (asNew: boolean): Promise<boolean> => {
      const p = projectRef.current;
      if (!p) return false;
      let path = p.path;
      try {
        if (!path || asNew) {
          const chosen = await save({
            title: 'Salva progetto ArtNet Stage',
            defaultPath: path ?? 'Progetto ArtNet Stage.artnetstage',
            filters: FILTERS,
          });
          if (!chosen) return false;
          path = /\.artnetstage$/i.test(chosen) ? chosen : `${chosen}.artnetstage`;
        }
        const text = serializeProject(p.doc);
        await backend.writeText(path, text);
        const savedPath = path;
        setProject((prev) => (prev && prev.key === p.key ? { ...prev, path: savedPath, saved: p.doc } : prev));
        try {
          await backend.recentRegister(savedPath, p.doc.fixtures.length);
        } catch {
          /* l'elenco dei recenti non è essenziale */
        }
        notify(`Progetto salvato: ${fileTitle(savedPath)}.artnetstage`);
        return true;
      } catch (e) {
        showAlert('Salvataggio non riuscito', errorText(e));
        return false;
      }
    },
    [notify, showAlert],
  );

  /** Se ci sono modifiche non salvate chiede cosa fare. Vero = si può proseguire. */
  const ensureCanLeave = useCallback(async (): Promise<boolean> => {
    const p = projectRef.current;
    if (!p || p.doc === p.saved) return true;
    const choice = await askUnsaved();
    if (choice === 'cancel') return false;
    if (choice === 'save') return saveProject(false);
    return true;
  }, [askUnsaved, saveProject]);

  const openPath = useCallback(
    async (path: string) => {
      if (busy.current) return;
      busy.current = true;
      try {
        if (!(await ensureCanLeave())) return;
        const text = await backend.readText(path);
        const doc = parseProject(text);
        keyRef.current += 1;
        setProject({ key: keyRef.current, doc, saved: doc, path });
        setScreen('main');
        try {
          await backend.recentRegister(path, doc.fixtures.length);
        } catch {
          /* ignora */
        }
      } catch (e) {
        showAlert('Impossibile aprire il progetto', errorText(e));
      } finally {
        busy.current = false;
      }
    },
    [ensureCanLeave, showAlert],
  );

  const openDialog = useCallback(async () => {
    if (busy.current) return;
    try {
      if (!(await ensureCanLeave())) return;
      const chosen = await open({ title: 'Apri progetto ArtNet Stage', multiple: false, directory: false, filters: FILTERS });
      if (typeof chosen === 'string') await openPath(chosen);
    } catch (e) {
      showAlert('Impossibile aprire il progetto', errorText(e));
    }
  }, [ensureCanLeave, openPath, showAlert]);

  const createNew = useCallback(async () => {
    if (busy.current) return;
    if (!(await ensureCanLeave())) return;
    const doc = newProject();
    keyRef.current += 1;
    setProject({ key: keyRef.current, doc, saved: doc, path: null });
    setScreen('main');
  }, [ensureCanLeave]);

  const goLauncher = useCallback(() => setScreen('launcher'), []);

  // ───────────── Finestra, eventi, scorciatoie ─────────────

  // Titolo della finestra (barra delle applicazioni).
  useEffect(() => {
    void getCurrentWindow()
      .setTitle(`${dirty ? '● ' : ''}${title}`)
      .catch(() => undefined);
  }, [title, dirty]);

  // Chiusura: se ci sono modifiche non salvate si chiede conferma.
  const leaveRef = useRef(ensureCanLeave);
  leaveRef.current = ensureCanLeave;
  useEffect(() => {
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void win
      .onCloseRequested(async (event) => {
        event.preventDefault();
        if (await leaveRef.current()) await win.destroy();
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // File passato dalla riga di comando e file aperti mentre l'app è già in esecuzione.
  const openPathRef = useRef(openPath);
  openPathRef.current = openPath;
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void backend
      .startupFile()
      .then((p) => {
        if (p) void openPathRef.current(p);
      })
      .catch(() => undefined);
    void onOpenFile((p) => void openPathRef.current(p)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // Scorciatoie: Ctrl+N nuovo, Ctrl+O apri, Ctrl+S salva, Ctrl+Maiusc+S salva con nome.
  const actions = useRef({ createNew, openDialog, saveProject });
  actions.current = { createNew, openDialog, saveProject };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'n') {
        e.preventDefault();
        void actions.current.createNew();
      } else if (k === 'o') {
        e.preventDefault();
        void actions.current.openDialog();
      } else if (k === 's' && projectRef.current) {
        e.preventDefault();
        void actions.current.saveProject(e.shiftKey);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Niente menu contestuale del browser (resta quello dei campi di testo).
  useEffect(() => {
    const onCtx = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      e.preventDefault();
    };
    window.addEventListener('contextmenu', onCtx);
    return () => window.removeEventListener('contextmenu', onCtx);
  }, []);

  const mainProps = useMemo(
    () =>
      project
        ? {
            project: { key: project.key, doc: project.doc, path: project.path },
            dirty,
            name: fileTitle(project.path),
            edit,
            notify,
            onNew: () => void createNew(),
            onOpen: () => void openDialog(),
            onSave: () => void saveProject(false),
            onSaveAs: () => void saveProject(true),
            onHome: goLauncher,
          }
        : null,
    [project, dirty, edit, notify, createNew, openDialog, saveProject, goLauncher],
  );

  return (
    <div className="app">
      <TitleBar title={title} dirty={dirty && screen === 'main'} />
      <div className="app-body">
        {screen === 'launcher' || !mainProps ? (
          <Launcher
            onNew={() => void createNew()}
            onOpenDialog={() => void openDialog()}
            onOpenPath={(p) => void openPath(p)}
            onReturn={project ? () => setScreen('main') : undefined}
            notify={notify}
          />
        ) : null}
        {mainProps && (
          <div className="main-host" hidden={screen !== 'main'}>
            <Main key={mainProps.project.key} {...mainProps} visible={screen === 'main'} />
          </div>
        )}
      </div>
      {dialog && (
        <Modal title={dialog.title} actions={dialog.actions} onClose={dialog.onClose}>
          <p>{dialog.body}</p>
        </Modal>
      )}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
