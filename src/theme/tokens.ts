// Single source of truth for color tokens (see .kiro/steering/style.md).
// Tailwind imports this file; canvas drawing code imports it too.
// This is the only place raw hex values are allowed in src/.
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
