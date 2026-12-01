// Componenti di base condivisi: pulsanti, card, campi, selettori, finestre di dialogo.
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { Icon, type IconName } from './icons';

// ───────────────────────── Pulsanti ─────────────────────────

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  icon?: IconName;
  prominent?: boolean;
  danger?: boolean;
  small?: boolean;
  title?: string;
}

export function Button({ icon, prominent, danger, small, className, children, title, ...rest }: ButtonProps) {
  const cls = ['btn', prominent ? 'prominent' : '', danger ? 'danger' : '', small ? 'small' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={cls} title={title} {...rest}>
      {icon && <Icon name={icon} size={small ? 14 : 16} />}
      {children !== undefined && children !== null && children !== false && <span>{children}</span>}
    </button>
  );
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  icon: IconName;
  title: string;
  danger?: boolean;
  size?: number;
}

export function IconButton({ icon, title, danger, size = 16, className, ...rest }: IconButtonProps) {
  return (
    <button type="button" className={`icon-btn${danger ? ' danger' : ''}${className ? ' ' + className : ''}`} title={title} aria-label={title} {...rest}>
      <Icon name={icon} size={size} />
    </button>
  );
}

// ───────────────────────── Card ─────────────────────────

interface CardProps {
  title?: ReactNode;
  icon?: IconName;
  trailing?: ReactNode;
  className?: string;
  children?: ReactNode;
  style?: CSSProperties;
}

export function Card({ title, icon, trailing, className, children, style }: CardProps) {
  return (
    <section className={`card${className ? ' ' + className : ''}`} style={style}>
      {(title !== undefined || trailing !== undefined) && (
        <header className="card-head">
          {icon && <Icon name={icon} size={16} className="card-icon" />}
          <h3>{title}</h3>
          <span className="spacer" />
          {trailing}
        </header>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
}

export function Caption({ children, warn }: { children: ReactNode; warn?: boolean }) {
  return <p className={`caption${warn ? ' warn' : ''}`}>{children}</p>;
}

// ───────────────────────── Campi ─────────────────────────

/** Campo di testo che applica la modifica a ogni battuta (nomi, note). */
export function TextInput({
  value,
  onChange,
  placeholder,
  className,
  mono,
  width,
  disabled,
  ...rest
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  mono?: boolean;
  width?: number | string;
  disabled?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'width'>) {
  return (
    <input
      type="text"
      spellCheck={false}
      className={`field${mono ? ' mono' : ''}${className ? ' ' + className : ''}`}
      style={width !== undefined ? { width } : undefined}
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      {...rest}
    />
  );
}

/**
 * Campo con modifica «a buffer»: il testo digitato resta locale e viene applicato con Invio o quando il campo perde il
 * focus (tempi `MM:SS.cc`, HEX, RGB…). `parse` restituisce undefined se il testo non è valido: il campo torna al valore.
 */
export function CommitInput({
  value,
  onCommit,
  placeholder,
  mono,
  width,
  title,
}: {
  value: string;
  onCommit: (text: string) => boolean | void;
  placeholder?: string;
  mono?: boolean;
  width?: number | string;
  title?: string;
}) {
  const [text, setText] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(value);
  }, [value, editing]);
  const commit = () => {
    setEditing(false);
    const ok = onCommit(text);
    if (ok === false) setText(value);
  };
  return (
    <input
      type="text"
      spellCheck={false}
      className={`field${mono ? ' mono' : ''}`}
      style={width !== undefined ? { width } : undefined}
      value={text}
      placeholder={placeholder}
      title={title}
      onFocus={() => setEditing(true)}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        else if (e.key === 'Escape') {
          setText(value);
          setEditing(false);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

interface NumFieldProps {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Cifre decimali mostrate (0 = intero). */
  decimals?: number;
  width?: number | string;
  suffix?: string;
  disabled?: boolean;
  title?: string;
}

/** Campo numerico: si può cancellare con ⌫ e riscrivere; il valore viene limitato a min/max al termine. */
export function NumField({ value, onChange, min, max, step = 1, decimals = 0, width = 72, suffix, disabled, title }: NumFieldProps) {
  const fmt = useCallback((n: number) => (decimals > 0 ? String(parseFloat(n.toFixed(decimals))) : String(Math.round(n))), [decimals]);
  const [text, setText] = useState(fmt(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(fmt(value));
  }, [value, editing, fmt]);

  const clamp = (n: number) => Math.min(Math.max(n, min ?? -Infinity), max ?? Infinity);
  const apply = (raw: string, final: boolean) => {
    const n = Number(raw.replace(',', '.'));
    if (raw.trim() === '' || !Number.isFinite(n)) {
      if (final) setText(fmt(value));
      return;
    }
    const c = decimals > 0 ? clamp(n) : clamp(Math.round(n));
    if (c !== value) onChange(c);
    if (final) setText(fmt(c));
  };

  return (
    <span className="numfield" style={{ width }}>
      <input
        type="text"
        inputMode="decimal"
        spellCheck={false}
        className="field mono"
        style={suffix ? { paddingRight: Math.round(14 + suffix.length * 6.4) } : undefined}
        value={text}
        disabled={disabled}
        title={title}
        onFocus={(e) => {
          setEditing(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setText(e.target.value);
          // Applica subito i valori già validi (anteprima dei calcoli), senza riformattare mentre si scrive.
          const n = Number(e.target.value.replace(',', '.'));
          if (e.target.value.trim() !== '' && Number.isFinite(n) && (min === undefined || n >= min) && (max === undefined || n <= max)) {
            apply(e.target.value, false);
          }
        }}
        onBlur={() => {
          setEditing(false);
          apply(text, true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const n = clamp(value + (e.key === 'ArrowUp' ? step : -step));
            onChange(decimals > 0 ? parseFloat(n.toFixed(decimals)) : Math.round(n));
          }
        }}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </span>
  );
}

export function TextArea({
  value,
  onChange,
  placeholder,
  rows = 3,
  mono,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  mono?: boolean;
  className?: string;
}) {
  return (
    <textarea
      className={`field area${mono ? ' mono' : ''}${className ? ' ' + className : ''}`}
      rows={rows}
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

// ───────────────────────── Selettori ─────────────────────────

export function Select<T extends string>({
  value,
  options,
  onChange,
  width,
  title,
  disabled,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  width?: number | string;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <select
      className="field select"
      style={width !== undefined ? { width } : undefined}
      value={value}
      title={title}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Segmented<T extends string | number | boolean>({
  value,
  options,
  onChange,
  width,
  small,
  title,
}: {
  value: T;
  options: Array<{ value: T; label: string; title?: string }>;
  onChange: (v: T) => void;
  width?: number | string;
  small?: boolean;
  title?: string;
}) {
  return (
    <div className={`segmented${small ? ' small' : ''}`} style={width !== undefined ? { width } : undefined} role="group" title={title}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          className={o.value === value ? 'on' : ''}
          title={o.title}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, title }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; title?: string }) {
  const id = useId();
  return (
    <label className="switch" htmlFor={id} title={title}>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="track">
        <span className="thumb" />
      </span>
      {label !== undefined && <span className="switch-label">{label}</span>}
    </label>
  );
}

export function Checkbox({ checked, onChange, title }: { checked: boolean; onChange: (v: boolean) => void; title?: string }) {
  return <input type="checkbox" className="check" checked={checked} title={title} onChange={(e) => onChange(e.target.checked)} />;
}

export function Slider({
  value,
  min,
  max,
  step,
  onChange,
  disabled,
  width,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  width?: number | string;
}) {
  return (
    <input
      type="range"
      className="slider"
      style={width !== undefined ? { width } : undefined}
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

export function ColorSwatch({ hex, size = 16 }: { hex: string; size?: number }) {
  return <span className="swatch" style={{ background: hex, width: size, height: size }} />;
}

// ───────────────────────── Dialoghi ─────────────────────────

export interface ModalAction {
  label: string;
  onClick: () => void;
  prominent?: boolean;
  danger?: boolean;
}

export function Modal({ title, children, actions, onClose }: { title: string; children: ReactNode; actions: ModalAction[]; onClose?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose?.();
        }}
      >
        <h2>{title}</h2>
        <div className="modal-body">{children}</div>
        <div className="modal-actions">
          {actions.map((a) => (
            <Button key={a.label} prominent={a.prominent} danger={a.danger} onClick={a.onClick}>
              {a.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error';
}

export function ToastStack({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} onClick={() => onDismiss(t.id)} role="status">
          <Icon name={t.kind === 'error' ? 'warning' : 'info'} size={16} />
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}

/** Vero se il fuoco è su un campo di testo (i tasti rapidi della scheda QLab non devono scattare mentre si scrive). */
export function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const t = (el as HTMLInputElement).type;
    return !['checkbox', 'radio', 'range', 'button', 'color'].includes(t);
  }
  return el.isContentEditable;
}

// ───────────────────────── Menu a tendina ─────────────────────────

export interface MenuItem {
  label: string;
  hint?: string;
  onClick: () => void;
  disabled?: boolean;
  /** Linea di separazione sopra la voce. */
  separator?: boolean;
}

/** Pulsante che apre un elenco di voci; si chiude con un click fuori o con Esc. */
export function DropMenu({
  label,
  icon,
  items,
  small,
  prominent,
  align = 'left',
  disabled,
}: {
  label: string;
  icon?: IconName;
  items: MenuItem[];
  small?: boolean;
  prominent?: boolean;
  align?: 'left' | 'right';
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="dropmenu" ref={ref}>
      <Button icon={icon} small={small} prominent={prominent} disabled={disabled} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        {label}
      </Button>
      {open && (
        <div className={`dropmenu-list ${align}`} role="menu">
          {items.map((it, i) => (
            <div key={`${i}-${it.label}`}>
              {it.separator && <div className="dropmenu-sep" />}
              <button
                type="button"
                role="menuitem"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false);
                  it.onClick();
                }}
              >
                <span>{it.label}</span>
                {it.hint && <small>{it.hint}</small>}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
