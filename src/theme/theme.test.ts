import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import pageSource from '../../index.html?raw';
import { ThemeToggle } from '../ui/ThemeToggle';
import { applyTheme, loadTheme, nextTheme, parseTheme, saveTheme, THEME_STORAGE_KEY } from './theme';
import { colors, uiColors, uiTailwindColors } from './tokens';

describe('theme preference', () => {
  it('defaults to dark for a missing or invalid preference', () => {
    expect(parseTheme(null)).toBe('dark');
    expect(parseTheme('system')).toBe('dark');
    expect(loadTheme({ getItem: () => null, setItem: () => undefined })).toBe('dark');
  });

  it('loads and saves the light preference under one stable key', () => {
    const values = new Map<string, string>([[THEME_STORAGE_KEY, 'light']]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    expect(loadTheme(storage)).toBe('light');
    saveTheme('dark', storage);
    expect(values.get(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('applies the theme without replacing application state', () => {
    const root = { dataset: {}, style: {} } as unknown as HTMLElement;
    applyTheme('light', root);
    expect(root.dataset.theme).toBe('light');
    expect(root.style.colorScheme).toBe('light');
    expect(nextTheme('light')).toBe('dark');
  });

  it('sets a stored light theme before the application module loads', () => {
    expect(pageSource.indexOf("localStorage.getItem('fovea-theme')")).toBeGreaterThan(-1);
    expect(pageSource.indexOf("localStorage.getItem('fovea-theme')")).toBeLessThan(pageSource.indexOf('/src/main.tsx'));
  });
});

describe('theme toggle', () => {
  it('renders the current appearance and requests the other theme', () => {
    const onChange = vi.fn();
    const view = ThemeToggle({ theme: 'dark', onChange }) as ReactElement<{ children: unknown }>;
    const children = view.props.children as ReactElement<{ onClick: () => void }>[];
    children[1].props.onClick();
    expect(onChange).toHaveBeenCalledWith('light');
    expect(renderToStaticMarkup(createElement(ThemeToggle, { theme: 'light', onChange }))).toContain('Light mode');
    expect(renderToStaticMarkup(createElement(ThemeToggle, { theme: 'light', onChange }))).toContain('Switch to dark mode');
  });
});

describe('theme tokens', () => {
  it('keeps saved evidence and PDF colors concrete', () => {
    for (const value of Object.values(colors)) expect(value).toMatch(/^#/);
  });

  it('maps every established live UI token to a CSS custom property', () => {
    for (const key of Object.keys(colors) as Array<keyof typeof colors>) {
      expect(uiTailwindColors[key]).toContain('var(--color-');
      expect(uiColors[key]).toContain('var(--color-');
    }
  });
});
