/// <reference types="bun" />
/// <reference types="node" />
/// <reference lib="esnext" />
// The pure rules of the theme button and the pre-paint script of index.html (expected values of the theme-modes plan, section 2.2)
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDarkTheme, isThemeMode, nextThemeMode, readThemeMode, themeIcon, themeTitle } from './theme';

const KEY = 'fidelity-reports-theme';
const html = readFileSync(join(__dirname, 'index.html'), 'utf8');
const bootCode = html.match(/<script id="theme-boot">([\s\S]*?)<\/script>/)![1]!;
const main = readFileSync(join(__dirname, 'main.tsx'), 'utf8');

test('cycle: light -> dark -> system -> light', () => {
  expect(['light', 'dark', 'system'].map(nextThemeMode)).toEqual(['dark', 'system', 'light']);
});

test('dark only for dark, or system when the OS is dark', () => {
  expect([isDarkTheme('light', true), isDarkTheme('dark', false), isDarkTheme('system', true), isDarkTheme('system', false)]).toEqual([false, true, true, false]);
});

test('icon is the theme in use, system adds the A', () => {
  expect(themeIcon('light', true)).toEqual({ icon: '☀️', auto: false });
  expect(themeIcon('dark', false)).toEqual({ icon: '🌙', auto: false });
  expect(themeIcon('system', true)).toEqual({ icon: '🌙', auto: true });
  expect(themeIcon('system', false)).toEqual({ icon: '☀️', auto: true });
});

test('title names the mode in use and what a click does', () => {
  expect(themeTitle('light', false)).toBe('Light theme. Click: dark theme');
  expect(themeTitle('dark', false)).toBe('Dark theme. Click: system theme');
  expect(themeTitle('system', true)).toBe('System theme, now dark. Click: light theme');
  expect(themeTitle('system', false)).toBe('System theme, now light. Click: light theme');
});

test('stored mode: system by default, junk and the old auto ignored, blocked storage is safe', () => {
  const memory = (v: string | null) => ({ getItem: (k: string) => (k === KEY ? v : null) });
  expect(readThemeMode(undefined, KEY)).toBe('system');
  expect(readThemeMode(memory('auto'), KEY)).toBe('system');
  expect(readThemeMode(memory('true'), KEY)).toBe('system');
  expect(readThemeMode(memory('junk'), KEY)).toBe('system');
  expect(readThemeMode(memory('dark'), KEY)).toBe('dark');
  expect(readThemeMode(memory('light'), KEY)).toBe('light');
  expect(readThemeMode({ getItem: () => { throw new Error('blocked'); } }, KEY)).toBe('system');
  expect(['light', 'dark', 'system', 'auto', null].map(isThemeMode)).toEqual([true, true, true, false, false]);
});

test('pre-paint script = module for every stored value and OS setting (10 cases)', () => {
  let n = 0;
  for (const stored of [null, 'light', 'dark', 'system', 'junk']) {
    for (const sys of [false, true]) {
      const classes = new Set<string>();
      const dataset: Record<string, string> = {};
      const style: Record<string, string> = {};
      const store = { getItem: (k: string) => (k === KEY ? stored : null) };
      const doc = { documentElement: { classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) }, style, dataset } };
      new Function('localStorage', 'window', 'document', 'location', bootCode)(store, { matchMedia: () => ({ matches: sys }) }, doc, { search: '' });
      const mode = readThemeMode(store, KEY);
      const dark = isDarkTheme(mode, sys);
      expect(classes.has('dark')).toBe(dark);
      expect(dataset.themeMode).toBe(mode);
      expect(style.backgroundColor).toBe(dark ? '#0f172a' : '#f8fafc');
      n++;
    }
  }
  expect(n).toBe(10);
});

test('the key of main.tsx is the one the boot script reads', () => {
  expect(main).toContain("const PREFIX = 'fidelity-reports';");
  expect(main).toContain('const THEME_KEY = `${PREFIX}-theme`;');
  expect(bootCode).toContain(`'${KEY}'`);
});
