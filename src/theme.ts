/// <reference lib="esnext" />
// Pure rules of the theme button, pattern theme-toggle (.claude/docs/patterns/theme-toggle) and the ui-std block
// theme-block.tsx of the workspace: one button cycles light -> dark -> system -> light. system ("Auto") follows the OS setting
// live and carries an "A" on the icon; the icon is the theme in use (sun = light, moon = dark). The DOM part is in main.tsx,
// the pre-paint script in index.html repeats isDarkTheme(readThemeMode(...)); theme.test.ts keeps all three in step
export const DEFAULT_THEME_MODE = 'system';
export const DARK_QUERY = '(prefers-color-scheme: dark)';

export function isThemeMode(value: unknown): boolean {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function nextThemeMode(mode: string): string {
  return mode === 'light' ? 'dark' : mode === 'dark' ? 'system' : 'light';
}

export function isDarkTheme(mode: string, systemDark: boolean): boolean {
  return mode === 'system' ? systemDark : mode === 'dark';
}

export function themeIcon(mode: string, systemDark: boolean): { icon: string; auto: boolean } {
  return { icon: isDarkTheme(mode, systemDark) ? '🌙' : '☀️', auto: mode === 'system' };
}

export function themeTitle(mode: string, systemDark: boolean): string {
  if (mode === 'light') return 'Light theme. Click: dark theme';
  if (mode === 'dark') return 'Dark theme. Click: system theme';
  return systemDark ? 'System theme, now dark. Click: light theme' : 'System theme, now light. Click: light theme';
}

/** the saved mode, system for nothing, junk (also the old clock value auto) or blocked storage */
export function readThemeMode(storage: { getItem(key: string): string | null } | undefined, key: string): string {
  try {
    const value = storage?.getItem(key);
    return isThemeMode(value) ? String(value) : DEFAULT_THEME_MODE;
  } catch {
    return DEFAULT_THEME_MODE;
  }
}
