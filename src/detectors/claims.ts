// Simple client-side heuristics for factual claims. No NLP model, no network.

export type ClaimKind = 'number' | 'year' | 'absolute';

export interface Claim {
  text: string;
  tMs: number;
  kind: ClaimKind;
  /** Numeric values mentioned (as strings), e.g. ["5"] or ["2019"]. */
  values: string[];
  /** Unit that follows the number (years, people, percent ...), if any. */
  unit: string | null;
  /** 1 = affirmative, -1 = negative ("never", "didn't"). */
  polarity: 1 | -1;
  /** Content words (stemmed) used to decide whether two claims are about the same thing. */
  tokens: string[];
}

export interface Contradiction {
  earlier: Claim;
  later: Claim;
  reason: 'number' | 'polarity';
}

const NUMBER_WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  ten: '10', eleven: '11', twelve: '12', fifteen: '15', twenty: '20', thirty: '30', fifty: '50', hundred: '100',
};

const UNITS = new Set([
  'year', 'month', 'week', 'day', 'hour', 'people', 'person', 'employee', 'engineer', 'client', 'customer',
  'project', 'company', 'companie', 'percent', 'team', 'member', 'language', 'app', 'user',
]);

const STOP = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'was', 'were', 'been', 'have', 'has', 'had', 'did', 'does', 'not',
  'but', 'you', 'your', 'our', 'out', 'are', 'its', 'i', 'ive', 'im', 'my', 'me', 'we', 'a', 'an', 'of', 'in', 'on',
  'at', 'to', 'it', 'is', 'as', 'by', 'or', 'so', 'than', 'then', 'about', 'around', 'over', 'ever', 'also', 'just',
  'really', 'actually', 'very', 'some', 'any', 'all', 'more', 'less', 'what', 'when', 'where', 'how', 'who', 'would',
  'could', 'should', 'can', 'will', 'always', 'never', 'didnt', 'dont', 'havent', 'hadnt', 'wasnt', 'no',
]);

const NEGATION = /\b(never|didn'?t|did not|haven'?t|have not|hadn'?t|had not|wasn'?t|was not|no experience|don'?t|do not)\b/i;
const ABSOLUTE = /\b(i have|i've|i had|i always|i never|i did|i was|i worked|i managed|i led|i built|i used|i wrote)\b/i;
const YEAR = /\b(19[5-9]\d|20[0-4]\d)\b/g;
const NUM = /\b(\d+(?:\.\d+)?)\s*(%|percent|[a-z]+)?/gi;

/** Very light stemmer so "used" and "use", "projects" and "project" compare equal. */
export function stem(w: string): string {
  let x = w;
  if (x.length > 5 && x.endsWith('ing')) x = x.slice(0, -3);
  else if (x.length > 4 && x.endsWith('ed')) x = x.slice(0, -2);
  else if (x.length > 4 && x.endsWith('es')) x = x.slice(0, -2);
  else if (x.length > 3 && x.endsWith('s')) x = x.slice(0, -1);
  if (x.length > 3 && x.endsWith('e')) x = x.slice(0, -1);
  return x;
}

function words(sentence: string): string[] {
  return sentence
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[^a-z0-9%\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function numericWordsToDigits(sentence: string): string {
  return sentence.replace(/\b[a-z]+\b/gi, (w) => NUMBER_WORDS[w.toLowerCase()] ?? w);
}

/** Extract claims from a finalized transcript chunk. */
export function extractClaims(text: string, tMs: number): Claim[] {
  const claims: Claim[] = [];
  const sentences = text.split(/(?<=[.!?])\s+|,\s+(?=i\b)/i).map((s) => s.trim()).filter(Boolean);

  for (const raw of sentences) {
    const sentence = numericWordsToDigits(raw);
    const polarity: 1 | -1 = NEGATION.test(sentence) ? -1 : 1;

    const years = [...sentence.matchAll(YEAR)].map((m) => m[1]);
    const nums: { v: string; unit: string | null }[] = [];
    for (const m of sentence.matchAll(NUM)) {
      if (years.includes(m[1])) continue;
      const unitRaw = (m[2] ?? '').toLowerCase();
      const unit = unitRaw === '%' ? 'percent' : stem(unitRaw);
      nums.push({ v: m[1], unit: UNITS.has(unit) ? unit : null });
    }

    const unitWords = new Set(nums.map((n) => n.unit).filter((u): u is string => !!u));
    const tokens = [
      ...new Set(
        words(sentence)
          .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d/.test(w))
          .map(stem)
          .filter((w) => !unitWords.has(w) && !STOP.has(w)),
      ),
    ];

    if (years.length > 0) {
      claims.push({ text: raw, tMs, kind: 'year', values: years, unit: 'year-of', polarity, tokens });
    }
    const withUnit = nums.filter((n) => n.unit);
    if (withUnit.length > 0) {
      claims.push({
        text: raw,
        tMs,
        kind: 'number',
        values: withUnit.map((n) => n.v),
        unit: withUnit[0].unit,
        polarity,
        tokens,
      });
    } else if (years.length === 0 && ABSOLUTE.test(sentence) && tokens.length > 0) {
      claims.push({ text: raw, tMs, kind: 'absolute', values: [], unit: null, polarity, tokens });
    }
  }
  return claims;
}

export function jaccard(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const sb = new Set(b);
  const inter = a.filter((x) => sb.has(x)).length;
  return inter / (a.length + b.length - inter);
}

/** Does `later` conflict with `earlier` about the same entity or number? */
export function conflicts(earlier: Claim, later: Claim, minJaccard: number): Contradiction['reason'] | null {
  if (jaccard(earlier.tokens, later.tokens) < minJaccard) return null;

  const numeric =
    earlier.kind === later.kind && (earlier.kind === 'year' || earlier.kind === 'number') && earlier.unit === later.unit;
  if (numeric && earlier.polarity === later.polarity) {
    const same = earlier.values.some((v) => later.values.includes(v));
    if (!same) return 'number';
  }
  if (earlier.polarity !== later.polarity) return 'polarity';
  return null;
}

/** Check a new claim against earlier ones; returns the first contradiction found. */
export function findContradiction(earlier: Claim[], later: Claim, minJaccard: number): Contradiction | null {
  for (let i = earlier.length - 1; i >= 0; i--) {
    const reason = conflicts(earlier[i], later, minJaccard);
    if (reason) return { earlier: earlier[i], later, reason };
  }
  return null;
}
