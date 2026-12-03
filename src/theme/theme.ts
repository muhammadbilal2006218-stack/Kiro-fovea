export type Theme = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'fovea-theme';

interface ThemeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function parseTheme(value: unknown): Theme {
  return value === 'light' ? 'light' : 'dark';
}

export function loadTheme(storage?: ThemeStorage | null): Theme {
  if (!storage) return 'dark';
  try {
    return parseTheme(storage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: Theme, storage?: ThemeStorage | null): void {
  if (!storage) return;
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Appearance still changes for this page when storage is unavailable.
  }
}

export const nextTheme = (theme: Theme): Theme => (theme === 'dark' ? 'light' : 'dark');

export function applyTheme(theme: Theme, root?: HTMLElement | null): void {
  if (!root) return;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}
