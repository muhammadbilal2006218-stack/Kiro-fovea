import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import appSource from '../App.tsx?raw';
import type { EvidenceEvent } from '../evidence/types';
import type { Incident } from '../monitoring/types';
import { EventReviewView, pictureBox } from './EventReviewPanel';
import { buildReviewModel } from './eventReview';
import { buildImagePlan } from './reviewImages';
import { SessionReview, closeFocusTargetId, selectionAnnouncement } from './SessionReview';
import sessionReviewSource from './SessionReview.tsx?raw';
import { TimelineView } from './SessionTimeline';
import {
  buildSessionLog,
  countByFilter,
  filterLog,
  findEntry,
  gazeKey,
  incidentKey,
  logFilterDomId,
  logItemDomId,
  LOG_VISIBLE_LIMIT,
  neighborInFilter,
  neighborKey,
  shortText,
} from './sessionLog';

const ev = (n: number, tMs: number, over: Record<string, unknown> = {}) =>
  ({
    id: 'ev-' + n, type: 'AI_DETECTED', tMs, confidence: 80, signals: {}, contributions: {}, transcript: '',
    contradiction: null, manual: false, explanation: ['reason one'], image: null, imageSize: null, ...over,
  }) as unknown as EvidenceEvent;
const inc = (n: number, startMs: number, over: Record<string, unknown> = {}) =>
  ({
    id: 's:inc-' + n, candidateId: null, sessionId: 's', type: 'out_of_frame', startMs, endMs: startMs + 5000,
    durationMs: 5000, signals: [], reason: 'Face not visible', reviewed: 'none', ...over,
  }) as unknown as Incident;
const quality = [{ kind: 'dark' as const, startMs: 3000, endMs: 9000 }];
const noop = () => undefined;
const sample = () => buildSessionLog({ events: [ev(2, 20000), ev(1, 10000)], incidents: [inc(1, 15000)], quality });

/** Walk a React element tree and collect every element that has the given prop. */
function find(node: unknown, prop: string, out: Array<{ props: Record<string, any> }> = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { node.forEach((n) => find(n, prop, out)); return out; }
  const el = node as { props?: Record<string, any> };
  if (el.props) {
    if (prop in el.props) out.push(el as { props: Record<string, any> });
    find(el.props.children, prop, out);
  }
  return out;
}

describe('session log', () => {
  it('is empty for no input and for null input', () => {
    expect(buildSessionLog({})).toEqual([]);
    expect(buildSessionLog({ events: null, incidents: null, quality: null })).toEqual([]);
  });
  it('orders by time across categories', () => {
    expect(sample().map((e) => e.startMs)).toEqual([3000, 10000, 15000, 20000]);
  });
  it('puts entries without a usable time last and does not throw on malformed records', () => {
    const bad = [ev(3, Number.NaN), null, undefined, {}] as unknown as EvidenceEvent[];
    const log = buildSessionLog({ events: [...bad, ev(1, 5)], incidents: [{ id: 'x' } as Incident], quality: [{ kind: 'dark' }] as never });
    expect(log[0].startMs).toBe(5);
    expect(log.some((e) => e.startMs === null)).toBe(true);
  });
  it('maps categories and keeps unique keys', () => {
    const log = sample();
    expect(log.map((e) => e.category).sort()).toEqual(['gaze', 'gaze', 'monitoring', 'quality']);
    expect(new Set(log.map((e) => e.key)).size).toBe(log.length);
    expect(log.some((e) => e.key === gazeKey('ev-1'))).toBe(true);
    expect(log.some((e) => e.key === incidentKey(inc(1, 0)))).toBe(true);
  });
  it('makes keys unique when ids repeat', () => {
    const log = buildSessionLog({ events: [ev(1, 1), ev(1, 2)] });
    expect(new Set(log.map((e) => e.key)).size).toBe(2);
  });
  it('filters and counts', () => {
    const log = sample();
    expect(filterLog(log, 'gaze')).toHaveLength(2);
    expect(filterLog(log, 'all')).toHaveLength(4);
    expect(countByFilter(log)).toMatchObject({ all: 4, gaze: 2, monitoring: 1, quality: 1 });
  });
  it('finds entries and neighbours, and stops at the ends', () => {
    const log = sample();
    expect(findEntry(log, 'nope')).toBeNull();
    expect(findEntry(log, null)).toBeNull();
    expect(neighborKey(log, log[1].key, 1)).toBe(log[2].key);
    expect(neighborKey(log, log[0].key, -1)).toBeNull();
    expect(neighborKey(log, log[3].key, 1)).toBeNull();
    expect(neighborKey(log, 'nope', 1)).toBeNull();
  });
  it('shortens text safely', () => {
    expect(shortText(undefined)).toBe('');
    expect(shortText('x'.repeat(500)).length).toBeLessThan(200);
  });
});

describe('timeline view', () => {
  const view = (over: Record<string, unknown> = {}) =>
    TimelineView({ entries: sample(), filter: 'all', onFilter: noop, showAll: false, onShowAll: noop, selectedKey: null, onSelect: noop, simulated: false, ...over } as never);
  it('shows the empty message with no entries', () => {
    expect(renderToStaticMarkup(view({ entries: [] }))).toContain('No recorded moments yet.');
  });
  it('marks the selected row and not the others', () => {
    const log = sample();
    const html = renderToStaticMarkup(view({ entries: log, selectedKey: log[1].key }));
    expect(html.match(/aria-current/g)).toHaveLength(1);
  });
  it('opens the clicked entry', () => {
    const log = sample();
    const onSelect = vi.fn();
    const clickable = find(view({ entries: log, onSelect }), 'onClick').filter((x) => String(x.props.id ?? '').startsWith('log-item-'));
    expect(clickable.length).toBe(log.length);
    clickable[2].props.onClick();
    expect(onSelect).toHaveBeenCalledWith(log[2].key);
  });
  it('filters when a filter button is pressed', () => {
    const onFilter = vi.fn();
    const buttons = find(view({ onFilter }), 'onClick').filter((x) => x.props['aria-pressed'] !== undefined);
    buttons[1].props.onClick();
    expect(onFilter).toHaveBeenCalledWith('gaze');
  });
  it('limits rendering and offers the rest', () => {
    const many = buildSessionLog({ events: Array.from({ length: LOG_VISIBLE_LIMIT + 5 }, (_, i) => ev(i, i)) });
    expect(renderToStaticMarkup(view({ entries: many }))).toContain('Show all ' + many.length);
  });
});

describe('review panel', () => {
  const meta = { key: 'session', startedAt: 0, source: 'webcam', durationMs: 0, degraded: [], quality } as never;
  const make = (entry = sample()[1], over: Record<string, unknown> = {}) =>
    EventReviewView({
      entry, model: buildReviewModel(entry, meta, false), groups: buildImagePlan(entry, meta), urls: {},
      position: { index: 1, total: 4 }, simulated: false, onClose: noop, onNavigate: noop, ...over,
    } as never);
  it('shows a placeholder when an event has no image', () => {
    const html = renderToStaticMarkup(make());
    expect(html).toMatch(/NO PICTURE/);
    expect(html).not.toMatch(/<img/);
  });
  it('wires close, previous and next', () => {
    const onClose = vi.fn();
    const onNavigate = vi.fn();
    const handlers = find(make(sample()[1], { onClose, onNavigate }), 'onClick');
    handlers.forEach((h) => { try { h.props.onClick(); } catch { /* not ours */ } });
    expect(onClose).toHaveBeenCalled();
    expect(onNavigate).toHaveBeenCalledWith(-1);
    expect(onNavigate).toHaveBeenCalledWith(1);
  });
  it('renders every kind of entry without throwing', () => {
    for (const e of sample()) expect(() => renderToStaticMarkup(make(e))).not.toThrow();
  });
  it('uses neutral wording', () => {
    const html = sample().map((e) => renderToStaticMarkup(make(e))).join(' ');
    expect(html).not.toMatch(/cheat|lying|liar|forensic|dossier|verdict|AI DETECTED|suspicious/i);
  });
  it('keeps the aspect ratio of a picture box', () => {
    const html = renderToStaticMarkup(
      createElement('div', null, pictureBox({ id: 'a', label: 'Photo', width: 640, height: 360 } as never, 'blob:x')),
    );
    expect(html).toMatch(/640/);
  });
});

describe('session review', () => {
  const log = sample();
  const render = (selectedKey: string | null) =>
    renderToStaticMarkup(createElement(SessionReview, { entries: log, selectedKey, onSelect: noop, meta: null, simulated: false }));
  it('shows no panel when nothing is selected or the key is unknown', () => {
    expect(render(null)).not.toContain('Event review');
    expect(render('gaze:nope')).not.toContain('Event review');
  });
  it('shows the panel for the selected entry and a different one after switching', () => {
    const a = render(log[1].key);
    const b = render(log[3].key);
    expect(a).toContain('Event review');
    expect(a).not.toEqual(b);
  });
  it('moves focus into the review panel when a selection opens', () => {
    expect(sessionReviewSource).toContain("querySelector<HTMLElement>('[aria-label=\"Close event review\"]')?.focus()");
  });
  it('announces a selection neutrally', () => {
    expect(selectionAnnouncement(log[0], 0, 4)).toMatch(/1 of 4/);
  });
  it('returns focus to the selected row while that row remains visible', () => {
    const gaze = filterLog(log, 'gaze');
    expect(closeFocusTargetId(gaze[0].key, gaze, 'gaze')).toBe(logItemDomId(gaze[0].key));
  });
  it('returns focus to the active filter when a preserved selection is filtered out', () => {
    const gaze = filterLog(log, 'gaze');
    const monitoring = filterLog(log, 'monitoring')[0];
    expect(closeFocusTargetId(gaze[0].key, [monitoring], 'monitoring')).toBe(logFilterDomId('monitoring'));
  });
});

describe('App wiring', () => {
  it('mounts the review and clears the selection on reset', () => {
    expect(appSource).toContain('<SessionReview');
    expect(appSource.match(/setSelectedKey\(null\)/g)!.length).toBeGreaterThanOrEqual(2);
  });
});


describe('filtered review navigation', () => {
  it('moves only through the active filter when the selection is in it', () => {
    const log = sample();
    const gaze = filterLog(log, 'gaze');
    expect(neighborInFilter(log, gaze, gaze[0].key, 1)).toBe(gaze[1].key);
    expect(neighborInFilter(log, gaze, gaze[0].key, -1)).toBeNull();
    expect(neighborInFilter(log, gaze, gaze[1].key, 1)).toBeNull();
  });
  it('keeps an excluded selection and finds the closest filtered entry by direction', () => {
    const log = sample();
    const gaze = filterLog(log, 'gaze');
    const monitoring = filterLog(log, 'monitoring')[0];
    expect(neighborInFilter(log, gaze, monitoring.key, -1)).toBe(gaze[0].key);
    expect(neighborInFilter(log, gaze, monitoring.key, 1)).toBe(gaze[1].key);
    expect(neighborInFilter(log, [], monitoring.key, 1)).toBeNull();
    expect(neighborInFilter(log, gaze, 'missing', 1)).toBeNull();
  });
  it('labels a preserved selection outside the active filter and uses its navigation state', () => {
    const entry = filterLog(sample(), 'monitoring')[0];
    const html = renderToStaticMarkup(
      EventReviewView({
        entry, model: buildReviewModel(entry, null, false), groups: [], urls: {},
        position: { index: -1, total: 2, filterLabel: 'GAZE', selectedInFilter: false, hasPrevious: true, hasNext: true },
        simulated: false, onClose: noop, onNavigate: noop,
      }),
    );
    expect(html).toContain('NOT IN THE CURRENT GAZE FILTER');
    expect(html).toContain('Prev and Next move within the current filter.');
  });
});

describe('separate camera quality records', () => {
  it('keeps a VIDEO UNUSABLE incident and a quality gap as distinct entries', () => {
    const videoIssue = inc(2, 5000, { type: 'camera_issue', detail: 'video_unusable' });
    const log = buildSessionLog({ incidents: [videoIssue], quality: [{ kind: 'blurry', startMs: 5000, endMs: 9000 }] });
    expect(log).toHaveLength(2);
    expect(log.map((e) => e.source.kind).sort()).toEqual(['incident', 'quality']);
  });
  it('adds only a factual overlap reference for a VIDEO UNUSABLE incident', () => {
    const videoIssue = inc(2, 5000, { type: 'camera_issue', detail: 'video_unusable' });
    const log = buildSessionLog({ incidents: [videoIssue], quality: [{ kind: 'blurry', startMs: 5000, endMs: 9000 }] });
    const issue = log.find((e) => e.source.kind === 'incident')!;
    const gap = log.find((e) => e.source.kind === 'quality')!;
    const issueModel = buildReviewModel(issue, { key: 'session', startedAt: 0, source: 'webcam', durationMs: 0, degraded: [], quality: [{ kind: 'blurry', startMs: 5000, endMs: 9000 }] } as never, false);
    const gapModel = buildReviewModel(gap, null, false);
    expect(issueModel.quality.join(' ')).toContain('listed separately in the session log');
    expect(gapModel.reasons.join(' ')).toContain('may also be listed separately');
  });
});
