// Fails if network APIs appear in src/ outside the allow-listed model loader.
// Protects the "100% client-side, zero outbound requests" claim.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = new URL('../src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ALLOW = new Set(['tracking/modelLoader.ts']);
const PATTERN = /\b(fetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|importScripts\s*\()/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(ts|tsx|js|jsx)$/.test(name) && !/\.test\./.test(name)) yield p;
  }
}

const hits = [];
for (const file of walk(decodeURIComponent(ROOT))) {
  const rel = relative(decodeURIComponent(ROOT), file).split(sep).join('/');
  if (ALLOW.has(rel)) continue;
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (PATTERN.test(line) && !/^\s*(\/\/|\*)/.test(line)) hits.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
}

if (hits.length) {
  console.error('NETWORK CALL DETECTED. Fovea must stay 100% client-side:\n' + hits.join('\n'));
  process.exit(1);
}
console.log('check-no-network: OK (no network APIs outside the model loader)');
