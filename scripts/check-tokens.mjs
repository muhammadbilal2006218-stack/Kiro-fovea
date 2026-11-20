// Fails if raw hex colors appear in src/ or index.html outside src/theme/tokens.ts.
// Keeps all colors as Tailwind theme tokens (see .kiro/steering/style.md).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const ALLOW = new Set(['src/theme/tokens.ts']);
const HEX = /#[0-9a-fA-F]{3,8}\b/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(ts|tsx|css|html)$/.test(name) && !/\.test\./.test(name)) yield p;
  }
}

const files = [...walk(join(root, 'src')), join(root, 'index.html')];
const hits = [];
for (const file of files) {
  const rel = relative(root, file).split(sep).join('/');
  if (ALLOW.has(rel)) continue;
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (HEX.test(line)) hits.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
}

if (hits.length) {
  console.error('RAW HEX COLOR FOUND. Use theme tokens from src/theme/tokens.ts:\n' + hits.join('\n'));
  process.exit(1);
}
console.log('check-tokens: OK (no raw hex outside the token file)');
