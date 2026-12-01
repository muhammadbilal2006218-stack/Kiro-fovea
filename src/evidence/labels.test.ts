import { describe, expect, it } from 'vitest';
import {
  ALERT_LABEL,
  ALERT_WHY,
  ALERT_WHY_HELD_AWAY,
  INCONSISTENCY_HEADING,
  PRIVACY_LOCAL,
  PRIVACY_SPEECH,
  PRIVACY_SPEECH_ON,
  PRIVACY_STORAGE,
  SPEECH_LANGUAGE_NOTE,
} from './labels';

/** Words that state a conclusion about a person. "not proof" disclaimers live elsewhere, not in these maps. */
const DEFINITIVE =
  /\b(lie[sd]?|lying|liar|cheat\w*|proof|prov(e|es|en)|truth\w*|fraud\w*|guilty|dishonest|deception|deceptive|verdict|caught|trust)\b|AI DETECTED|\bFALSE\b|forensic|integrity/i;

const shared: Record<string, string> = {
  'label AI_DETECTED': ALERT_LABEL.AI_DETECTED,
  'label FALSE': ALERT_LABEL.FALSE,
  'why AI_DETECTED': ALERT_WHY.AI_DETECTED,
  'why FALSE': ALERT_WHY.FALSE,
  'why held away': ALERT_WHY_HELD_AWAY,
  heading: INCONSISTENCY_HEADING,
  'privacy local': PRIVACY_LOCAL,
  'privacy speech': PRIVACY_SPEECH,
  'privacy speech on': PRIVACY_SPEECH_ON,
  'privacy storage': PRIVACY_STORAGE,
  'speech language': SPEECH_LANGUAGE_NOTE,
};

describe('shared wording map', () => {
  it('has no definitive words in any user-facing string', () => {
    for (const [name, value] of Object.entries(shared)) {
      expect(value, name).not.toMatch(DEFINITIVE);
    }
  });

  it('keeps the flag labels hedged and distinct', () => {
    expect(ALERT_LABEL.AI_DETECTED).toBe('POSSIBLE AI READING');
    expect(ALERT_LABEL.FALSE).toBe('POSSIBLE INCONSISTENCY');
    for (const label of Object.values(ALERT_LABEL)) expect(label.startsWith('POSSIBLE ')).toBe(true);
    expect(INCONSISTENCY_HEADING).toContain('FOR HUMAN REVIEW');
  });

  it('ends every spoken reason with "Indicator for human review."', () => {
    for (const why of [...Object.values(ALERT_WHY), ALERT_WHY_HELD_AWAY]) expect(why.endsWith('Indicator for human review.')).toBe(true);
    expect(ALERT_WHY.AI_DETECTED).toBe('Gaze pattern resembles line-by-line reading. Indicator for human review.');
    expect(ALERT_WHY.FALSE).toBe('A possible inconsistency coincided with unusual gaze signals. Indicator for human review.');
  });

  it('says the three privacy things: local processing, opt-in speech that may send audio, and local storage with wipe', () => {
    expect(PRIVACY_LOCAL).toContain('entirely in your browser');
    expect(PRIVACY_LOCAL).toContain('Nothing is uploaded');
    expect(PRIVACY_SPEECH).toContain('optional and off by default');
    expect(PRIVACY_SPEECH).toContain('may send microphone audio');
    expect(PRIVACY_SPEECH_ON).toContain('may send microphone audio');
    expect(PRIVACY_STORAGE).toContain('transcript excerpts');
    expect(PRIVACY_STORAGE).toContain('eye images');
    expect(PRIVACY_STORAGE).toContain('this device only');
    expect(PRIVACY_STORAGE).toContain('Wipe session data');
  });
});

// The user-facing files are read as text, so a stray old label or phrase cannot slip back in.
const files = import.meta.glob(
  ['../ui/*.tsx', '../App.tsx', '../report/buildReport.ts', '../report/observationSummary.ts', './explain.ts', './annotate.ts', './labels.ts'],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

describe('user-facing source files', () => {
  it('finds the files it is meant to scan', () => {
    const names = Object.keys(files);
    expect(names.length).toBeGreaterThan(15);
    expect(names.some((n) => n.endsWith('Stamp.tsx'))).toBe(true);
    expect(names.some((n) => n.endsWith('AlertBanner.tsx'))).toBe(true);
    expect(names.some((n) => n.endsWith('buildReport.ts'))).toBe(true);
  });

  it('no longer contain the old labels, titles or accusatory phrases', () => {
    const banned: Array<[RegExp, string]> = [
      [/AI DETECTED/, 'AI DETECTED'],
      [/forensic/i, 'forensic'],
      [/interview integrity/i, 'interview integrity'],
      [/reading from a (hidden )?script/i, 'reading from a script'],
      [/Chrome\/Edge send/, 'Chrome/Edge send'],
      [/Chrome processes speech online/, 'Chrome processes speech online'],
      [/as if looking at a second screen/, 'as if looking at a second screen'],
      [/typical of reading/, 'typical of reading'],
      [/INCONSISTENCY INDICATOR/, 'INCONSISTENCY INDICATOR'],
      // The middle band is shown as "Elevated". Only the upper-case code identifier SUSPICIOUS may remain, and it is not matched.
      [/Suspicious/, 'Suspicious (title case)'],
    ];
    for (const [file, src] of Object.entries(files)) {
      for (const [re, name] of banned) expect(src.match(re), `${file}: ${name}`).toBeNull();
    }
  });

  it('contain no accusatory or conclusive vocabulary, apart from the "not proof" disclaimers', () => {
    // The disclaimers name these words on purpose ("not proof of deception or cheating"), so they are removed first.
    const accusatory: Array<[RegExp, string]> = [
      [/\b(liars?|lied|lying|guilty|fraud\w*|dishonest\w*|caught|incriminat\w*)\b/i, 'accusation'],
      [/\blie\b/i, 'lie'],
      [/\bcheat\w*/i, 'cheat'],
      [/decepti\w*/i, 'deception'],
      [/\bproof\b/i, 'proof'],
      [/\bdossier\b/i, 'dossier'],
    ];
    for (const [file, src] of Object.entries(files)) {
      const body = src.replace(/not[ -]proof( of deception or cheating)?/gi, '');
      for (const [re, name] of accusatory) expect(body.match(re), `${file}: ${name}`).toBeNull();
    }
  });

  it('the guard itself works: it would catch an accusation, and it lets the disclaimers through', () => {
    const strip = (s: string) => s.replace(/not[ -]proof( of deception or cheating)?/gi, '');
    expect(strip('They are not proof of deception or cheating.')).not.toMatch(/proof|cheat|decepti/i);
    expect(strip('INDICATORS, NOT PROOF')).not.toMatch(/proof/i);
    expect(strip('The subject lied and is guilty of cheating.')).toMatch(/\blied\b/);
    expect(strip('This is proof.')).toMatch(/\bproof\b/);
  });

  it('hedges the speech checkbox: "may send", never "sends"', () => {
    const setup = files['../ui/SetupScreen.tsx'];
    expect(setup).toContain('Enable speech analysis (may send mic audio to your browser');
    expect(setup).not.toMatch(/\bsends (mic|microphone)\b/i);
  });
  it('shows the middle band as Elevated on the gauge and in the spoken band change', () => {
    expect(files['../ui/Gauge.tsx']).toContain("SUSPICIOUS: 'ELEVATED'");
    expect(files['../App.tsx']).toContain("SUSPICIOUS: 'Elevated'");
    expect(files['../report/observationSummary.ts']).toContain('Elevated (');
  });

  it('keeps the code identifiers and the "not proof" disclaimers', () => {
    expect(files['../report/buildReport.ts']).toContain('not proof of deception or cheating');
    expect(files['../ui/LandingScreen.tsx']).toContain('INDICATORS, NOT PROOF');
    expect(files['../ui/Stamp.tsx']).toContain('ALERT_LABEL');
  });
});
