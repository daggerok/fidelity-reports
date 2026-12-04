/// <reference types="bun" />
/// <reference types="node" />
import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXPORT_ICON, ICON_LABELS, IMPORT_ICON, paintIcon } from './icons';

const html = readFileSync(join(__dirname, 'index.html'), 'utf8');
/** The text of a button, its tags stripped (what a reader would see). */
const textOf = (markup: string) => markup.replace(/<[^>]*>/g, '').trim();
/** The markup of the <button id="..."> element in index.html, start tag to end tag. */
const button = (id: string) => html.match(new RegExp(`<button[^>]*\\bid="${id}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? '';

function painted(icon: string, label: string) {
  const attrs: Record<string, string> = {};
  const b = { innerHTML: '', title: '', setAttribute: (k: string, v: string) => { attrs[k] = v; } };
  paintIcon(b, icon, label);
  return { ...b, aria: attrs['aria-label'] };
}

describe('icon buttons (pattern export-import-icons)', () => {
  it('Load files and Export hold only the svg, title = aria-label, starting with the verb', () => {
    for (const [icon, label, verb] of [[IMPORT_ICON, ICON_LABELS.load, 'Load files: '], [EXPORT_ICON, ICON_LABELS.export, 'Export: ']]) {
      const b = painted(icon, label);
      expect(b.innerHTML.startsWith('<svg')).toBe(true);
      expect(textOf(b.innerHTML)).toBe('');
      expect(b.title).toBe(b.aria);
      expect(b.title.startsWith(verb)).toBe(true);
    }
  });

  it('Export is the arrow down into the tray, Load the arrow up, 18 px in currentColor', () => {
    expect(EXPORT_ICON).toContain('d="M7 10l5 5 5-5"');
    expect(IMPORT_ICON).toContain('d="M17 8l-5-5-5 5"');
    for (const icon of [EXPORT_ICON, IMPORT_ICON]) {
      expect(icon).toContain('width="18" height="18" viewBox="0 0 24 24"');
      expect(icon).toContain('stroke="currentColor"');
      expect(icon).toContain('d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"');
    }
  });

  it('index.html: the icon buttons carry no text, the export ways sit in the Export menu with their words', () => {
    expect(textOf(button('load-btn'))).toBe('');
    expect(textOf(button('export-btn'))).toBe('');
    expect(button('export-btn')).toContain('aria-haspopup="menu"');
    expect(button('export-btn')).toContain('disabled');
    const menu = html.match(/<div id="export-menu"[\s\S]*?<\/div>/)?.[0] ?? '';
    expect(menu).toContain('hidden');
    expect(Array.from(menu.matchAll(/<button[^>]*role="menuitem"[^>]*id="([^"]+)"[^>]*>([^<]*)<\/button>/g)).map(m => [m[1], m[2]]))
      .toEqual([['export-csv-btn', 'Export .csv'], ['export-txt-btn', 'Export .txt'], ['download-all-btn', 'Download all']]);
    for (const id of ['export-csv-btn', 'export-txt-btn', 'download-all-btn']) expect(button(id)).toContain('disabled');
  });
});
