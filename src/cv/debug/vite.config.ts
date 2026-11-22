// Standalone dev server for the CV harness. Does not touch the app's vite.config.ts or index.html.
// Run from the repository root:
//   npx vite --config src/cv/debug/vite.config.ts
// Paths below are relative to the repository root (the current directory).
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/cv/debug',
  // Same-origin model and WASM files the app already ships (public/models).
  publicDir: '../../../public',
  // Plain CSS only. Skip the app's PostCSS/Tailwind setup.
  css: { postcss: { plugins: [] } },
  server: { port: 5174 },
});
