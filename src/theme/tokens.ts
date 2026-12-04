// Fixed colors are used for evidence images, camera overlays and PDFs so saved evidence does not change appearance
// when the live application theme changes. This is the only place raw hex values are allowed in src/.
export const colors = {
  void: '#050806',
  phosphor: '#39ff14',
  'phosphor-dim': '#1f8f0b',
  crimson: '#ff1744',
  signal: '#00b0ff',
  amber: '#ffb300',
  ink: '#c8f7c0',
  panel: '#0a120b',
} as const;

export type ColorToken = keyof typeof colors;

/** Existing Tailwind names mapped to semantic live-UI custom properties, with opacity support. */
export const uiTailwindColors = {
  void: 'rgb(var(--color-background) / <alpha-value>)',
  panel: 'rgb(var(--color-surface) / <alpha-value>)',
  ink: 'rgb(var(--color-text-primary) / <alpha-value>)',
  phosphor: 'rgb(var(--color-accent) / <alpha-value>)',
  'phosphor-dim': 'rgb(var(--color-phosphor-dim) / <alpha-value>)',
  crimson: 'rgb(var(--color-danger) / <alpha-value>)',
  amber: 'rgb(var(--color-warning) / <alpha-value>)',
  signal: 'rgb(var(--color-signal) / <alpha-value>)',
  border: 'rgb(var(--color-border) / <alpha-value>)',
  secondary: 'rgb(var(--color-surface-secondary) / <alpha-value>)',
  scrim: 'rgb(var(--color-scrim) / <alpha-value>)',
  media: 'rgb(var(--color-media-matte) / <alpha-value>)',
  'overlay-ink': 'rgb(var(--color-overlay-ink) / <alpha-value>)',
  'overlay-warning': 'rgb(var(--color-overlay-warning) / <alpha-value>)',
  'overlay-danger': 'rgb(var(--color-overlay-danger) / <alpha-value>)',
} as const;

/** CSS-variable colors for live SVG and inline-style UI. */
export const uiColors = {
  void: 'rgb(var(--color-background))',
  panel: 'rgb(var(--color-surface))',
  ink: 'rgb(var(--color-text-primary))',
  phosphor: 'rgb(var(--color-accent))',
  'phosphor-dim': 'rgb(var(--color-phosphor-dim))',
  crimson: 'rgb(var(--color-danger))',
  amber: 'rgb(var(--color-warning))',
  signal: 'rgb(var(--color-signal))',
} as const;

/** Resolve custom properties to concrete colors for Canvas APIs, which do not accept CSS var() values reliably. */
export function readUiColors(root?: Element | null): Record<ColorToken, string> {
  if (typeof getComputedStyle !== 'function' || !root) return colors;
  const style = getComputedStyle(root);
  const value = (name: string, fallback: string) => {
    const channels = style.getPropertyValue(name).trim();
    return channels ? `rgb(${channels})` : fallback;
  };
  return {
    void: value('--color-background', colors.void),
    panel: value('--color-surface', colors.panel),
    ink: value('--color-text-primary', colors.ink),
    phosphor: value('--color-accent', colors.phosphor),
    'phosphor-dim': value('--color-phosphor-dim', colors['phosphor-dim']),
    crimson: value('--color-danger', colors.crimson),
    amber: value('--color-warning', colors.amber),
    signal: value('--color-signal', colors.signal),
  };
}
