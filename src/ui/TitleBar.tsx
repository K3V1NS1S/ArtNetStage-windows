// Barra del titolo personalizzata (finestra senza decorazioni): trascinamento, riduci, ingrandisci, chiudi.
import { getCurrentWindow } from '@tauri-apps/api/window';

export function TitleBar({ title, dirty }: { title: string; dirty?: boolean }) {
  const win = getCurrentWindow();
  return (
    <div className="titlebar" data-tauri-drag-region onDoubleClick={() => void win.toggleMaximize()}>
      <img className="titlebar-icon" src="/assets/favicon.png" alt="" data-tauri-drag-region draggable={false} />
      <span className="titlebar-title" data-tauri-drag-region>
        {dirty ? '● ' : ''}
        {title}
      </span>
      <div className="titlebar-buttons">
        <button type="button" aria-label="Riduci a icona" title="Riduci a icona" onClick={() => void win.minimize()}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1 5h8" stroke="currentColor" strokeWidth="1" />
          </svg>
        </button>
        <button type="button" aria-label="Ingrandisci" title="Ingrandisci" onClick={() => void win.toggleMaximize()}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1" />
          </svg>
        </button>
        <button type="button" className="close" aria-label="Chiudi" title="Chiudi" onClick={() => void win.close()}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1" />
          </svg>
        </button>
      </div>
    </div>
  );
}
