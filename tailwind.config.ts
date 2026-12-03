import type { Config } from 'tailwindcss';
import { uiTailwindColors } from './src/theme/tokens';

// Color tokens live in src/theme/tokens.ts (see .kiro/steering/style.md).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { ...uiTailwindColors },
      fontFamily: {
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
        display: ['VT323', '"IBM Plex Mono"', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 8px rgb(var(--color-accent) / 0.35)',
        'glow-red': '0 0 10px rgb(var(--color-danger) / 0.45)',
      },
    },
  },
  plugins: [],
} satisfies Config;
