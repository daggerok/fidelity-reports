// Icon buttons of the toolbar (pattern export-import-icons of the workspace, owner 2026-12-04: "can we use some
// icon / emoji for that instead of text button? text can be tooltipped"). The button holds only the drawing; the
// word goes into title (the tooltip) and the same text into aria-label, as "<Verb>: <what it does>".
// Drawings: 24 x 24, stroke 2, round caps and joins, currentColor, drawn at 18 px (the same paths as accounts icons.tsx).

const svg = (paths: string) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const TRAY = '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>';

/** Export, save, download: the arrow down into a tray. */
export const EXPORT_ICON = svg(`${TRAY}<path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>`);
/** Import, load, upload: the same tray, the arrow up. */
export const IMPORT_ICON = svg(`${TRAY}<path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>`);

/** Tooltip and aria-label of each icon button (the app is English only, no i18n). */
export const ICON_LABELS = {
  load: 'Load files: Fidelity Portfolio_Positions CSV files replace the shown ones (drop files on the page to load them too); loaded files stay in this browser for the next visit, nothing is uploaded',
  export: 'Export: the shown table as .csv, its tickers as .txt, or every report in one zip',
} as const;

type IconTarget = { innerHTML: string; title: string; setAttribute(name: string, value: string): void };

/** Puts the drawing into the button and the word into its tooltip and aria-label. */
export function paintIcon(button: IconTarget, icon: string, label: string): void {
  button.innerHTML = icon;
  button.title = label;
  button.setAttribute('aria-label', label);
}
