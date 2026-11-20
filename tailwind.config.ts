import type { Config } from 'tailwindcss';
import { colors } from './src/theme/tokens';

// Color tokens live in src/theme/tokens.ts (see .kiro/steering/style.md).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { ...colors },
      fontFamily: {
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
        display: ['VT323', '"IBM Plex Mono"', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 8px rgb(57 255 20 / 0.45)',
        'glow-red': '0 0 10px rgb(255 23 68 / 0.55)',
      },
    },
  },
  plugins: [],
} satisfies Config;
