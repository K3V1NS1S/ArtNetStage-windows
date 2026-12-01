// Icone vettoriali (24×24, tratto 2) usate in tutta l'interfaccia. Nessuna dipendenza esterna.
import type { ReactNode } from 'react';

const P = (d: string, key?: string) => <path key={key ?? d} d={d} />;
const C = (cx: number, cy: number, r: number) => <circle key={`${cx}-${cy}-${r}`} cx={cx} cy={cy} r={r} />;

const ICONS = {
  plus: [P('M12 5v14M5 12h14')],
  minus: [P('M5 12h14')],
  trash: [P('M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6')],
  copy: [P('M9 9h11v11H9z'), P('M5 15V4h11', 'b')],
  x: [P('M6 6l12 12M18 6L6 18')],
  xCircle: [C(12, 12, 9), P('M9 9l6 6M15 9l-6 6', 'x')],
  folder: [P('M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z')],
  folderQuestion: [P('M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'), P('M10 11.5a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6 1M12 17h.01', 'q')],
  filePlus: [P('M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11v6M9 14h6')],
  save: [P('M5 3h11l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v6h8V3M7 21v-7h10v7')],
  play: [<path key="p" d="M7 4l13 8-13 8z" fill="currentColor" />],
  pause: [<path key="p" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />],
  stop: [<path key="p" d="M6 6h12v12H6z" fill="currentColor" />],
  pin: [P('M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z'), C(12, 10, 2)],
  zoomIn: [C(11, 11, 7), P('M21 21l-4.3-4.3M11 8v6M8 11h6', 'p')],
  zoomOut: [C(11, 11, 7), P('M21 21l-4.3-4.3M8 11h6', 'p')],
  scope: [C(12, 12, 7), C(12, 12, 2), P('M12 2v3M12 19v3M2 12h3M19 12h3', 'p')],
  importFile: [P('M12 3v12M7 10l5 5 5-5M4 21h16')],
  chevronUp: [P('M6 15l6-6 6 6')],
  chevronDown: [P('M6 9l6 6 6-6')],
  chevronRight: [P('M9 6l6 6-6 6')],
  grip: [P('M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01')],
  arrowUp: [P('M12 19V5M5 12l7-7 7 7')],
  arrowDown: [P('M12 5v14M19 12l-7 7-7-7')],
  link: [P('M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1')],
  bolt: [P('M13 2L4 14h7l-1 8 9-12h-7z')],
  bulb: [P('M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.7.6 1 1.4 1 2.3h6c0-.9.3-1.7 1-2.3A7 7 0 0 0 12 2z')],
  music: [P('M9 18V5l12-2v13'), C(6, 18, 3), C(18, 16, 3)],
  wave: [P('M3 12h.01M7 8v8M11 4v16M15 7v10M19 10v4')],
  doc: [P('M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6')],
  text: [P('M4 6h16M4 12h10M4 18h16')],
  hexagon: [P('M12 2l9 5v10l-9 5-9-5V7z')],
  rhombus: [P('M12 2l10 10-10 10L2 12z')],
  palette: [P('M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.2-1.6-.3-.9.2-1.9 1.2-1.9H17a4 4 0 0 0 4-4c0-5-4-10.5-9-10.5z'), P('M7.5 11h.01M10 7.5h.01M14.5 7.5h.01', 'd')],
  check: [P('M5 13l4 4L19 7')],
  clock: [C(12, 12, 9), P('M12 7v5l3 2', 'h')],
  cloud: [P('M7 18a4 4 0 0 1-.5-7.97A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9z')],
  theater: [P('M3 4h18v6a9 9 0 0 1-18 0z'), P('M8 10h.01M16 10h.01M9 14c1 1 5 1 6 0', 'f')],
  clipboard: [P('M9 4h6v3H9zM7 5H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2')],
  refresh: [P('M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5')],
  pixels: [P('M3 7h18v10H3zM9 7v10M15 7v10')],
  waveDrop: [P('M12 3v10M8 9l4 4 4-4'), P('M4 17h.01M8 15v4M12 14v6M16 15v4M20 17h.01', 'w')],
  note: [P('M4 5h16v11H9l-5 4z')],
  sliders: [P('M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h.01'), C(16, 6, 2), C(10, 12, 2), C(18, 18, 2)],
  info: [C(12, 12, 9), P('M12 11v6M12 7.5h.01', 'i')],
  lock: [P('M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4')],
  home: [P('M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6')],
  more: [P('M5 12h.01M12 12h.01M19 12h.01')],
  warning: [P('M12 3l10 18H2z'), P('M12 10v5M12 18h.01', 'w')],
} satisfies Record<string, ReactNode[]>;

export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 16, className }: IconProps) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICONS[name]}
    </svg>
  );
}
