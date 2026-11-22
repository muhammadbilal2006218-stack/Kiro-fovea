// Claims test. Checks product claims in src/cv: string and template literals, identifiers, and
// the text the engine emits. Comments, .kiro/ and docs/ are not scanned, and neither are test files
// (this file lists the terms). See .kiro/steering/cv-responsible-claims.md.
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { runFullMock } from './testkit';

/** The one file that maps the fusion engine's internal alert names to neutral ones. */
const INTERNAL_NAMES_FILE = 'adapt/alertMap.ts';

/**
 * UI-only files. They type the raw onFrame payload (TrackOutput, EngineState, AlertEvent) that the
 * existing overlay and evidence code draw from. That payload is internal data, not product claims,
 * so it is not on the list of product-claim strings. Findings and their text come from onEvent(),
 * which the "emitted text" tests below cover. onFrame payloads are never scanned.
 */
export const UI_ONLY_FILES: ReadonlySet<string> = new Set(['uiOnly.ts']);

const BANNED_WORDS = /\b(lie|lies|lying|liar|liars|deceiv\w*|decepti\w*|dishonest\w*|cheat\w*|fraud\w*|suspicious|guilty)\b/i;
const VERDICT_LABELS = /\bAI[ _]DETECTED\b|\bFALSE\b/;

interface Hit {
  file: string;
  line: number;
  kind: 'string' | 'identifier';
  text: string;
}

const words = (id: string) => id.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ');

export function scanSource(file: string, source: string): Hit[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const hits: Hit[] = [];
  const add = (node: ts.Node, kind: Hit['kind'], text: string) => {
    const spaced = kind === 'identifier' ? words(text) : text;
    const bad = BANNED_WORDS.test(spaced) || (file !== INTERNAL_NAMES_FILE && VERDICT_LABELS.test(text));
    if (bad) hits.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, kind, text });
  };
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      add(node, 'string', node.text);
    } else if (ts.isIdentifier(node)) {
      add(node, 'identifier', node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

/** Every non-test source file under src/cv, as raw text, keyed by path relative to src/cv. */
const SOURCES = import.meta.glob(['./**/*.ts', '!./**/*.test.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('scanner', () => {
  it('flags banned terms in strings and identifiers', () => {
    expect(scanSource('x.ts', `const a = "possible cheating";`)).toHaveLength(1);
    expect(scanSource('x.ts', 'const b = `liar ${1}`;')).toHaveLength(1);
    expect(scanSource('x.ts', `const isLying = 1;`)).toHaveLength(1);
    expect(scanSource('x.ts', `type T = 'FALSE';`)).toHaveLength(1);
    expect(scanSource('x.ts', `const k = 'AI_DETECTED';`)).toHaveLength(1);
  });
  it('ignores comments and ordinary words', () => {
    expect(scanSource('x.ts', `// this is not a lie\n/* cheating */ const believe = 'relies on timing';`)).toEqual([]);
  });
  it('allows the internal alert names only in the mapping file', () => {
    expect(scanSource(INTERNAL_NAMES_FILE, `const m = { AI_DETECTED: 1, FALSE: 2 };`)).toEqual([]);
  });
});

describe('src/cv source', () => {
  it('contains no verdict language in strings or identifiers', () => {
    const files = Object.entries(SOURCES)
      .map(([path, source]) => [path.replace(/^\.\//, ''), source] as const)
      .filter(([path]) => !UI_ONLY_FILES.has(path));
    expect(files.length).toBeGreaterThan(8);
    const hits: Hit[] = [];
    for (const [path, source] of files) hits.push(...scanSource(path, source));
    expect(hits).toEqual([]);
  });

  it('excludes exactly the UI-only files, and they exist', () => {
    const paths = Object.keys(SOURCES).map((p) => p.replace(/^\.\//, ''));
    for (const f of UI_ONLY_FILES) expect(paths).toContain(f);
    expect([...UI_ONLY_FILES]).toEqual(['uiOnly.ts']);
  });
});

describe('emitted text', () => {
  it('has no verdict language in any event field or measurement key', async () => {
    const { updates, observations } = await runFullMock();
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) {
      const e = u.event;
      const texts = [e.id, e.type, e.explanation, e.limitations, ...Object.keys(e.measurements)];
      for (const t of texts) {
        expect(BANNED_WORDS.test(t), t).toBe(false);
        expect(VERDICT_LABELS.test(t), t).toBe(false);
      }
      expect(e.limitations.length).toBeGreaterThan(0);
      expect(e.explanation.length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(observations)).not.toMatch(BANNED_WORDS);
  });

  it('requires "possible" in the text of inferred patterns', async () => {
    const { updates } = await runFullMock();
    const gated = updates.filter((u) => u.event.gated);
    expect(gated.length).toBeGreaterThan(0);
    for (const u of gated) {
      const e = u.event;
      expect(`${e.type} ${e.explanation}`.toLowerCase()).toContain('possible');
    }
  });
});
