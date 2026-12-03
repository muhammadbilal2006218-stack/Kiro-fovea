import { jsPDF } from 'jspdf';
import { DEFAULT_OFFSCREEN } from '../detectors/dwell';
import type { Baseline } from '../detectors/types';
import { formatClock } from '../evidence/annotate';
import { primaryReason } from '../evidence/explain';
import { describeGaze, type GazeDirection, type GazePoint } from '../evidence/gazeLog';
import { ALERT_LABEL, PRIVACY_LOCAL, PRIVACY_SPEECH, PRIVACY_STORAGE } from '../evidence/labels';
import {
  CHECK_LATER_TEXT,
  HASH_UNAVAILABLE_TEXT,
  imageCaption,
  INTEGRITY_HEDGE,
  INTEGRITY_NOT_SIGNATURE,
  linkEnds,
  PDF_HASH_NOTE,
  type IntegrityBundle,
} from '../evidence/integrity';
import type { EvidenceEvent, MonitoringMeta, TimelinePoint } from '../evidence/types';
import { WEIGHTED_IDS } from '../fusion/fuse';
import { colors } from '../theme/tokens';
import { plotAxisLabels, plotPoint, shapeGazeData, thinPlot } from './gazeSummary';
import { bandRangeLabel, SIGNAL_LABEL, summarize, type BandName } from './observationSummary';
import { INCIDENT_INTRO, incidentHeadline, monitoringLines, reviewedText } from '../monitoring/format';
import { signalWords } from '../monitoring/incidents';
import type { Incident } from '../monitoring/types';
import { TIMELINE_ASPECT } from './timelineChart';

// The incident wording lives in the monitoring folder so the dashboard can use it without loading this file.
export { INCIDENT_INTRO, incidentHeadline, incidentTimeText, monitoringLines, reviewedText } from '../monitoring/format';

export interface ReportData {
  caseId: string;
  startedAt: number;
  durationMs: number;
  source: string;
  events: EvidenceEvent[];
  timeline: TimelinePoint[];
  degraded: string[];
  cfg: { alertThreshold: number; cooldownMs: number; alpha: number; aiSustainMs: number };
  /** Downsampled gaze log for the gaze summary page. Missing or empty means no gaze data was recorded. */
  gaze?: GazePoint[];
  /** The subject's calibration baseline, for the eye-contact comparison. */
  baseline?: Baseline | null;
  /** The speech choice, shown on its own line on the cover. Missing means it was not recorded. */
  speech?: 'enabled' | 'not-enabled' | 'demo';
  /**
   * Stretches where the picture was too dark or too blurry, in session milliseconds. An empty array means the
   * check ran and found none. Missing means it was not recorded (a session stored by an older version).
   */
  quality?: Array<{ kind: 'dark' | 'blurry'; startMs: number; endMs: number }>;
  /** Interview monitoring incidents. Missing, with no monitoring, means the checks did not run and no page is added. */
  incidents?: Incident[];
  /** What the monitoring checks were set to. */
  monitoring?: MonitoringMeta;
  /** The stored-evidence record, hashes and audit summary built before the PDF. */
  integrity: IntegrityBundle;
}

/** Seconds of unusable video by kind, rounded. Pure, so the cover line can be tested without a PDF. */
export function qualityTotals(quality: NonNullable<ReportData['quality']>): { darkS: number; blurryS: number } {
  const secs = (kind: 'dark' | 'blurry') =>
    Math.round(quality.filter((q) => q.kind === kind).reduce((n, q) => n + Math.max(0, q.endMs - q.startMs), 0) / 1000);
  return { darkS: secs('dark'), blurryS: secs('blurry') };
}

/** The cover line about picture quality. Hedged: it says what the check judged, not why. */
export function qualityLine(quality: ReportData['quality'], demo = false): string {
  if (demo) return 'Video quality: not checked (demo mode uses simulated video)';
  if (!quality) return 'Video quality: not recorded for this session';
  const { darkS, blurryS } = qualityTotals(quality);
  const parts = [darkS > 0 ? `${darkS} s (dark)` : '', blurryS > 0 ? `${blurryS} s (blurry)` : ''].filter(Boolean);
  if (parts.length === 0) return 'No video quality problems recorded';
  return `Video quality: unusable for ${parts.join(' / ')}`;
}

export const QUALITY_NOTE =
  'The picture looked too dark or too blurry to analyze in these periods. No signals were analyzed, no moments were flagged, and the timeline shows them at 0%, so the band times count them as Normal.';

export interface StripAsset {
  /** Milliseconds relative to the flagged moment, negative before. */
  offsetMs: number;
  slot: 'BEFORE' | 'DURING' | 'AFTER';
  dataUrl: string;
  width: number;
  height: number;
}

export interface ReportAssets {
  /** PNG data URL of the confidence timeline, or null if it could not be drawn. */
  timelinePng: string | null;
  /** JPEG data URLs of annotated evidence frames, keyed by event id. */
  images: Record<string, string>;
  /** JPEG data URLs of the eye close-ups, keyed by event id. */
  eyeImages?: Record<string, string>;
  /** Before / during / after eye crops, keyed by event id, oldest first. */
  strips?: Record<string, StripAsset[]>;
  /** Small incident snapshots, keyed by incident id. */
  incidentImages?: Record<string, { dataUrl: string; width: number; height: number }>;
}

export const EYE_IMAGE_NOTE = 'Eye images stay on this device only and are removed by Wipe session data.';

const DIRECTION_LABEL: Record<GazeDirection, string> = {
  left: 'LEFT',
  right: 'RIGHT',
  center: 'CENTER',
  up: 'UP',
  down: 'DOWN',
  away: 'AWAY',
};
/** The plot draws at most this many points. Flagged points are always kept. */
const MAX_PLOT_POINTS = 1500;

export const DISCLAIMER = [
  'These are probabilistic behavioral indicators. They are not proof of deception or cheating.',
  'Neurodivergence, vision impairment, camera position, lighting, and cultural differences in eye contact can all change the results.',
  'This report is meant to support a human reviewer and must never replace one.',
];

const TYPE_LABEL = ALERT_LABEL;
const SPEECH_LINE = {
  enabled: 'Speech analysis: enabled',
  'not-enabled': 'Speech analysis: not enabled (by choice)',
  demo: 'Speech analysis: not used (demo mode)',
  unknown: 'Speech analysis: not recorded for this session',
} as const;
const BAND_COLOR: Record<BandName, string> = {
  NORMAL: colors.phosphor,
  SUSPICIOUS: colors.amber,
  ALERT: colors.crimson,
};

const W = 210;
const H = 297;
const M = 16;
const CW = W - 2 * M;
const TOP = 30;
const BOTTOM = H - 18;

export function newCaseId(date = new Date()): string {
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, '');
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `FOV-${ymd}-${hex}`;
}

/** Build the report. Everything is drawn locally with jsPDF, so it works offline. */
export function buildReport(data: ReportData, assets: ReportAssets): { blob: Blob; pages: number } {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setProperties({ title: `Fovea gaze observation report ${data.caseId}`, subject: 'Behavioral indicator report', creator: 'Fovea' });

  let first = true;
  let y = TOP;

  const paintPage = (heading: string) => {
    if (!first) doc.addPage();
    first = false;
    doc.setFillColor(colors.void);
    doc.rect(0, 0, W, H, 'F');
    doc.setFillColor(colors.panel);
    doc.rect(0, 0, W, 22, 'F');
    doc.setDrawColor(colors['phosphor-dim']);
    doc.line(0, 22, W, 22);
    doc.setFont('courier', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(colors.phosphor);
    doc.text('FOVEA', M, 14);
    doc.setFont('courier', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(colors.ink);
    doc.text(heading, W - M, 14, { align: 'right' });
    y = TOP;
  };

  const lh = (size: number) => size * 0.3528 * 1.4;

  const write = (
    text: string,
    opts: { size?: number; color?: string; bold?: boolean; x?: number; maxW?: number; gap?: number } = {},
  ) => {
    const size = opts.size ?? 10;
    doc.setFont('courier', opts.bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(opts.color ?? colors.ink);
    const lines = doc.splitTextToSize(text, opts.maxW ?? CW) as string[];
    const h = lines.length * lh(size);
    if (y + h > BOTTOM) paintPage('CONTINUED');
    doc.text(lines, opts.x ?? M, y + lh(size) * 0.75);
    y += h + (opts.gap ?? 1.5);
  };

  const rule = () => {
    doc.setDrawColor(colors['phosphor-dim']);
    doc.line(M, y, W - M, y);
    y += 3;
  };

  const date = new Date(data.startedAt);
  const summary = summarize(data.timeline, data.events, data.durationMs);

  // 1. Cover
  paintPage('GAZE OBSERVATION REPORT');
  y = 50;
  write('REAL-TIME GAZE OBSERVATION', { size: 11, color: colors['phosphor-dim'], bold: true, gap: 3 });
  write('INTERVIEW OBSERVATION SUMMARY', { size: 24, color: colors.phosphor, bold: true, gap: 8 });
  rule();
  const row = (k: string, v: string) => {
    write(k, { size: 9, color: colors['phosphor-dim'], gap: 0 });
    write(v, { size: 12, gap: 4 });
  };
  row('CASE ID', data.caseId);
  row('DATE', `${date.toISOString().slice(0, 10)} ${date.toTimeString().slice(0, 5)} (local time)`);
  row('SESSION DURATION', formatClock(data.durationMs));
  row('INPUT SOURCE', data.source);
  row('FLAGGED EVENTS', String(data.events.length));
  write(SPEECH_LINE[data.speech ?? 'unknown'], { size: 12, gap: 4 });
  const qLine = qualityLine(data.quality, data.speech === 'demo');
  write(qLine, { size: 12, gap: qLine.startsWith('Video quality: unusable') ? 1 : 4 });
  if (qLine.startsWith('Video quality: unusable')) write(QUALITY_NOTE, { size: 8, color: colors['phosphor-dim'], gap: 4 });
  // Leaving speech off is a choice. Sessions stored by an older version listed it as a degraded mode, so drop that entry.
  const degraded = data.degraded.filter((d) => !d.startsWith('Speech analysis off'));
  row('DEGRADED MODES', degraded.length ? degraded.join('; ') : 'None recorded');
  y += 6;
  write('DISCLAIMER', { size: 9, color: colors.crimson, bold: true });
  DISCLAIMER.forEach((d) => write(d, { size: 9 }));

  // 2. Session observation summary: counts and durations only, with no score or verdict.
  paintPage('SESSION OBSERVATION SUMMARY');
  write('SESSION OBSERVATION SUMMARY', { size: 18, color: colors.phosphor, bold: true, gap: 4 });
  write(
    'This page describes what was observed. It is not a score, a ranking or a verdict. Whether any of it matters is for a human reviewer to decide.',
    { size: 9, color: colors['phosphor-dim'], gap: 5 },
  );
  rule();

  write('FLAGGED MOMENTS', { size: 11, color: colors.phosphor, bold: true, gap: 3 });
  write(`${summary.flaggedCount} flagged ${summary.flaggedCount === 1 ? 'moment' : 'moments'} in this session.`, { size: 10, gap: 1 });
  if (summary.flaggedCount > 0) {
    write(`${ALERT_LABEL.AI_DETECTED}: ${summary.aiDetectedCount}`, { size: 9, gap: 1 });
    write(`${ALERT_LABEL.FALSE}: ${summary.falseCount}`, { size: 9, gap: 1 });
  }
  y += 4;

  write('TIME IN EACH BAND', { size: 11, color: colors.phosphor, bold: true, gap: 3 });
  if (summary.observedMs <= 0) {
    write('No confidence data was recorded.', { size: 9, color: colors.amber });
  } else {
    const barH = 6;
    if (y + barH + 4 > BOTTOM) paintPage('CONTINUED');
    let bx = M;
    for (const b of summary.bandTimes) {
      const w = CW * b.fraction;
      if (w <= 0) continue;
      doc.setFillColor(BAND_COLOR[b.band]);
      doc.rect(bx, y, w, barH, 'F');
      bx += w;
    }
    doc.setDrawColor(colors['phosphor-dim']);
    doc.rect(M, y, CW, barH, 'S');
    y += barH + 4;
    for (const b of summary.bandTimes) {
      write(`${bandRangeLabel(b.band).padEnd(22)} ${formatClock(b.ms).padStart(8)}  ${(b.fraction * 100).toFixed(0).padStart(3)}%`, {
        size: 9,
        gap: 1,
      });
    }
    y += 1;
    write(
      `Observed time: ${formatClock(summary.observedMs)} of a ${formatClock(summary.sessionMs)} session.` +
        (summary.observedMs + 5000 < summary.sessionMs
          ? ' The difference is time with no confidence data, such as before calibration ended or while stopped.'
          : ''),
      { size: 8, color: colors['phosphor-dim'] },
    );
  }
  y += 4;

  write('SIGNALS INVOLVED', { size: 11, color: colors.phosphor, bold: true, gap: 3 });
  if (summary.signals.length === 0) {
    write('No signal contributed to a flagged moment.', { size: 9 });
  } else {
    for (const s of summary.signals) {
      write(
        `${s.label.padEnd(18)} in ${s.eventCount} of ${summary.flaggedCount} ${summary.flaggedCount === 1 ? 'event' : 'events'}, ${s.totalPoints.toFixed(1)} pts in total`,
        { size: 9, gap: 1 },
      );
    }
    y += 2;
    write('Points are each signal\'s share of the confidence at the moment of the event. See the event pages for detail.', {
      size: 8,
      color: colors['phosphor-dim'],
    });
  }

  // 2b. Gaze summary: where the gaze was directed. Descriptive only, with no score or verdict.
  paintPage('GAZE SUMMARY');
  write('GAZE SUMMARY', { size: 18, color: colors.phosphor, bold: true, gap: 4 });
  write(
    "This page describes where the subject's gaze was directed. It describes direction only and does not show what the subject was thinking or why.",
    { size: 9, color: colors['phosphor-dim'], gap: 3 },
  );
  write(
    "Left and right are the subject's own left and right, not the left and right of the camera image. Up and down are as the subject sees them.",
    { size: 8, color: colors['phosphor-dim'], gap: 5 },
  );
  rule();
  const gz = shapeGazeData(data.gaze ?? [], data.events, data.baseline ?? null);
  if (!gz.hasData) {
    write('No gaze data was recorded in this session.', { size: 10, color: colors.amber });
  } else {
    write('DIRECTION BREAKDOWN', { size: 11, color: colors.phosphor, bold: true, gap: 3 });
    for (const b of gz.bins) {
      if (y + 6 > BOTTOM) paintPage('CONTINUED');
      const rowY = y;
      write(
        `${DIRECTION_LABEL[b.direction].padEnd(7)} ${formatClock(b.ms).padStart(8)}  ${(b.fraction * 100).toFixed(0).padStart(3)}%`,
        { size: 9, gap: 1.5 },
      );
      if (b.fraction > 0) {
        doc.setFillColor(b.direction === 'away' ? colors.amber : colors.phosphor);
        doc.rect(M + 52, rowY + 1, Math.max(0.5, 70 * b.fraction), 3, 'F');
      }
    }
    y += 1;
    write(
      `LEFT, RIGHT, UP and DOWN count only gaze within the away limits (${DEFAULT_OFFSCREEN.minH} deg sideways, ${DEFAULT_OFFSCREEN.minV} deg up or down). Gaze beyond those limits is counted as AWAY, whichever way it points. CENTER is the part of that area close to straight ahead.`,
      { size: 8, color: colors['phosphor-dim'], gap: 1.5 },
    );
    write(
      `Observed gaze time: ${formatClock(gz.observedMs)} of a ${formatClock(data.durationMs)} session. Calibration, pauses and moments with no face found are not counted.`,
      { size: 8, color: colors['phosphor-dim'] },
    );
    y += 3;

    write('AWAY FROM THE CAMERA', { size: 11, color: colors.phosphor, bold: true, gap: 3 });
    write(
      `Total time gaze was directed away from the camera: ${formatClock(gz.awayMs)} (${(gz.awayFraction * 100).toFixed(0)}% of observed gaze time).`,
      { size: 10, gap: 2 },
    );
    write(`Eye-contact ratio, this session: ${(gz.eyeContactRatio ?? 0).toFixed(2)}`, { size: 9, gap: 1 });
    write(
      `Eye-contact ratio, this subject's own calibration baseline: ${gz.baselineEyeContactRatio === null ? 'not recorded' : gz.baselineEyeContactRatio.toFixed(2)}`,
      { size: 9, gap: 2 },
    );
    write(
      `Eye-contact ratio is the share of observed time when gaze was not directed away. Away means more than ${DEFAULT_OFFSCREEN.minH} deg sideways or ${DEFAULT_OFFSCREEN.minV} deg up or down from straight ahead, the same limits used for the calibration ratio. A difference between the two numbers is a description, not a finding. Reading notes, thinking and looking at another screen are all ordinary behavior.`,
      { size: 8, color: colors['phosphor-dim'] },
    );
    y += 4;

    // Scatter plot of gaze angles, drawn with jsPDF shapes so it needs no canvas.
    const PW = 84;
    const PH = 62;
    if (y + PH + 16 > BOTTOM) paintPage('CONTINUED');
    write('GAZE POSITION OVER THE SESSION', { size: 11, color: colors.phosphor, bold: true, gap: 3 });
    const top = y;
    const px = M;
    const py = top + 4;
    const maxAh = gz.plot.reduce((m, p) => Math.max(m, Math.abs(p.ah)), 0);
    const maxAv = gz.plot.reduce((m, p) => Math.max(m, Math.abs(p.av)), 0);
    const xr = Math.min(90, Math.max(20, Math.ceil(maxAh / 10) * 10));
    const yr = Math.min(60, Math.max(15, Math.ceil(maxAv / 5) * 5));
    // One mapping for the dots and the axis labels (see plotPoint): ah > 0 is the subject's left, av > 0 is down.
    const box = { x: px, y: py, w: PW, h: PH };
    const X = (ah: number) => plotPoint(ah, 0, xr, yr, box).x;
    const Y = (av: number) => plotPoint(0, av, xr, yr, box).y;

    doc.setFillColor(colors.panel);
    doc.rect(px, py, PW, PH, 'F');
    doc.setDrawColor(colors['phosphor-dim']);
    doc.setLineWidth(0.2);
    doc.rect(px, py, PW, PH, 'S');
    doc.line(px + PW / 2, py, px + PW / 2, py + PH);
    doc.line(px, py + PH / 2, px + PW, py + PH / 2);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.rect(X(DEFAULT_OFFSCREEN.minH), Y(-DEFAULT_OFFSCREEN.minV), X(-DEFAULT_OFFSCREEN.minH) - X(DEFAULT_OFFSCREEN.minH), Y(DEFAULT_OFFSCREEN.minV) - Y(-DEFAULT_OFFSCREEN.minV), 'S');
    doc.setLineDashPattern([], 0);

    const drawn = thinPlot(gz.plot, MAX_PLOT_POINTS);
    doc.setFillColor(colors.phosphor);
    for (const p of drawn) if (!p.flagged) doc.circle(X(p.ah), Y(p.av), 0.45, 'F');
    doc.setFillColor(colors.crimson);
    for (const p of drawn) if (p.flagged) doc.circle(X(p.ah), Y(p.av), 0.8, 'F');

    doc.setFont('courier', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(colors['phosphor-dim']);
    const labels = plotAxisLabels(box);
    doc.text('UP', labels.up.x, labels.up.y, { align: 'center' });
    doc.text("SUBJECT'S LEFT", labels.subjectLeft.x, labels.subjectLeft.y);
    doc.text('DOWN', labels.down.x, labels.down.y, { align: 'center' });
    doc.text("SUBJECT'S RIGHT", labels.subjectRight.x, labels.subjectRight.y, { align: 'right' });

    const colX = M + PW + 8;
    const colW = CW - PW - 8;
    y = py + 1;
    write(`Each dot is one gaze sample, about 5 per second (${drawn.length} of ${gz.points} drawn).`, { size: 8, x: colX, maxW: colW, gap: 2 });
    write('Red dots are samples from about 1.5 s before to 0.5 s after a flagged moment.', { size: 8, x: colX, maxW: colW, gap: 2 });
    write(
      `The dashed box marks the away limits (${DEFAULT_OFFSCREEN.minH} deg sideways, ${DEFAULT_OFFSCREEN.minV} deg up or down).`,
      { size: 8, x: colX, maxW: colW, gap: 2 },
    );
    write(`The axes reach ${xr} deg sideways and ${yr} deg up or down, as combined head and iris direction.`, {
      size: 8,
      x: colX,
      maxW: colW,
    });
    y = Math.max(y, py + PH + 8);
  }

  // 3. Timeline
  paintPage('CONFIDENCE TIMELINE');
  write('SESSION TIMELINE', { size: 18, color: colors.phosphor, bold: true, gap: 4 });
  if (assets.timelinePng) {
    const h = CW * TIMELINE_ASPECT;
    doc.addImage(assets.timelinePng, 'PNG', M, y, CW, h);
    y += h + 4;
  } else {
    write('Timeline image unavailable.', { size: 10, color: colors.amber });
  }
  write('Green, yellow and red bands are Normal (0-39), Elevated (40-69) and Alert (70-100). The dashed line is the 75% alert threshold. Numbered markers are flagged events.', { size: 8 });
  y += 3;
  if (data.events.length === 0) {
    write('No events were flagged in this session.', { size: 10, color: colors.phosphor });
  } else {
    write('FLAGGED MOMENTS', { size: 11, color: colors.phosphor, bold: true, gap: 3 });
    data.events.forEach((e, i) =>
      write(`${i + 1}. T+${formatClock(e.tMs)}  ${TYPE_LABEL[e.type]}  ${e.confidence.toFixed(1)}%`, { size: 9, gap: 1 }),
    );
  }

  // 4. One section per flagged event
  data.events.forEach((e, i) => {
    paintPage(`EVENT ${i + 1} OF ${data.events.length}`);
    write(`EVENT ${i + 1}: ${TYPE_LABEL[e.type]}`, { size: 18, color: colors.crimson, bold: true, gap: 3 });
    write(`CONFIDENCE ${e.confidence.toFixed(1)}%   TIME T+${formatClock(e.tMs)}${e.manual ? '   MANUAL SCENARIO' : ''}`, {
      size: 11,
      bold: true,
      gap: 4,
    });

    const img = assets.images[e.id];
    const eye = assets.eyeImages?.[e.id];
    const photo = img && e.imageSize ? { url: img, size: e.imageSize } : null;
    const close = eye && e.eyeImageSize ? { url: eye, size: e.eyeImageSize } : null;
    const fmt = (url: string) => (url.startsWith('data:image/png') ? 'PNG' : 'JPEG');
    const strip = (assets.strips?.[e.id] ?? []).slice().sort((a, b) => a.offsetMs - b.offsetMs);

    // Caption for the close-up: time, confidence, gaze direction and the most relevant plain-English reason.
    const caption = (x: number, maxW: number) => {
      const gazeText = e.gaze ? describeGaze(e.gaze.direction, e.gaze.ah, e.gaze.av, data.baseline ?? null) : null;
      write('EYE REGION AT THE FLAGGED MOMENT', { size: 8, color: colors.phosphor, bold: true, x, maxW, gap: 1 });
      write(`T+${formatClock(e.tMs)}  CONFIDENCE ${e.confidence.toFixed(1)}%`, { size: 8, x, maxW, gap: 1 });
      write(`GAZE: ${gazeText ?? 'not recorded for this event'}`, { size: 8, x, maxW, gap: 1 });
      write(`REASON: ${primaryReason(e)}`, { size: 8, x, maxW, gap: 1 });
    };

    if (photo && close) {
      // Full photo on the left, eye close-up and its caption beside it.
      const top = y;
      const photoW = 98;
      const photoH = (photoW * photo.size[1]) / photo.size[0];
      doc.addImage(photo.url, fmt(photo.url), M, top, photoW, photoH);
      const colX = M + photoW + 4;
      const colW = CW - photoW - 4;
      const closeH = (colW * close.size[1]) / close.size[0];
      doc.addImage(close.url, fmt(close.url), colX, top, colW, closeH);
      y = top + closeH + 2;
      caption(colX, colW);
      y = Math.max(y, top + photoH) + 4;
    } else {
      if (photo) {
        const wMm = Math.min(CW, 120);
        const hMm = (wMm * photo.size[1]) / photo.size[0];
        doc.addImage(photo.url, fmt(photo.url), M, y, wMm, hMm);
        y += hMm + 4;
      } else {
        write('Annotated photo not available for this event (capture failed or the image cap was reached).', {
          size: 9,
          color: colors.amber,
          gap: 4,
        });
      }
      if (close) {
        const wMm = Math.min(CW, 100);
        const hMm = (wMm * close.size[1]) / close.size[0];
        if (y + hMm + 24 > BOTTOM) paintPage('CONTINUED');
        doc.addImage(close.url, fmt(close.url), M, y, wMm, hMm);
        y += hMm + 2;
        caption(M, CW);
        y += 3;
      }
    }
    if (!close) {
      write('Eye close-up not available for this event (no face landmarks at that moment, or the image cap was reached).', {
        size: 8,
        color: colors.amber,
        gap: 3,
      });
    }

    if (strip.length > 0) {
      const gap = 3;
      const cellW = (CW - 4 * gap) / 5;
      const heights = strip.map((s) => (cellW * s.height) / s.width);
      const rowH = Math.max(...heights);
      if (y + rowH + 16 > BOTTOM) paintPage('CONTINUED');
      write('BEFORE / DURING / AFTER (eye region, about 2 s apart)', { size: 9, color: colors.phosphor, bold: true, gap: 2 });
      const rowY = y;
      strip.forEach((s, i) => {
        const sx = M + i * (cellW + gap);
        doc.addImage(s.dataUrl, fmt(s.dataUrl), sx, rowY, cellW, heights[i]);
        doc.setFont('courier', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(s.slot === 'DURING' ? colors.crimson : colors['phosphor-dim']);
        const label =
          s.slot === 'DURING' ? 'DURING' : `${s.offsetMs < 0 ? '-' : '+'}${(Math.abs(s.offsetMs) / 1000).toFixed(1)} s ${s.slot}`;
        doc.text(label, sx, rowY + rowH + 3);
      });
      y = rowY + rowH + 6;
    }
    if (close || strip.length > 0) {
      write(EYE_IMAGE_NOTE, { size: 8, color: colors['phosphor-dim'], gap: 3 });
    }
    write(imageCaption(data.integrity, e.id), { size: 8, color: colors['phosphor-dim'], gap: 3 });

    write('WHY IT WAS FLAGGED', { size: 11, color: colors.phosphor, bold: true, gap: 2 });
    e.explanation.forEach((s) => write(`- ${s}`, { size: 9, gap: 1.5 }));
    y += 2;

    write('SIGNALS INVOLVED', { size: 11, color: colors.phosphor, bold: true, gap: 2 });
    const parts = WEIGHTED_IDS.filter((id) => e.contributions[id] >= 0.5).sort(
      (a, b) => e.contributions[b] - e.contributions[a],
    );
    if (parts.length === 0) write('No single signal contributed more than 0.5 points.', { size: 9 });
    parts.forEach((id) => write(`${SIGNAL_LABEL[id].padEnd(18)} ${e.contributions[id].toFixed(1)} pts`, { size: 9, gap: 1 }));
    y += 2;

    if (e.contradiction) {
      write('CONFLICTING STATEMENTS', { size: 11, color: colors.phosphor, bold: true, gap: 2 });
      write(`Earlier: "${e.contradiction.earlier}"`, { size: 9, gap: 1 });
      write(`Later:   "${e.contradiction.later}"`, { size: 9 });
      y += 2;
    }
    if (e.transcript) {
      write('TRANSCRIPT EXCERPT', { size: 11, color: colors.phosphor, bold: true, gap: 2 });
      write(`"${e.transcript}"`, { size: 9 });
    }
  });

  // 4b. Interview monitoring incidents, only when the checks ran. Hedged, and a person decides.
  const incidents = data.incidents ?? [];
  if (data.monitoring || incidents.length > 0) {
    paintPage('INCIDENTS FOR HUMAN REVIEW');
    write('INCIDENTS FOR HUMAN REVIEW', { size: 18, color: colors.phosphor, bold: true, gap: 4 });
    write(INCIDENT_INTRO, { size: 9, color: colors['phosphor-dim'], gap: 4 });
    rule();
    if (data.monitoring) monitoringLines(data.monitoring).forEach((l) => write(l, { size: 9, gap: 1 }));
    y += 3;
    const count = (t: Incident['type']) => incidents.filter((i) => i.type === t).length;
    write(
      `Out of frame: ${count('out_of_frame')}   Possible phone use: ${count('possible_phone_use')}   Camera issues: ${count('camera_issue')}   Reviewed, no concern: ${incidents.filter((i) => i.reviewed === 'no_concern').length}`,
      { size: 9, bold: true, gap: 4 },
    );
    if (incidents.length === 0) {
      write('No incidents were recorded in this session.', { size: 10, color: colors.phosphor });
    }
    incidents.forEach((inc, n) => {
      const thumb = assets.incidentImages?.[inc.id];
      const thumbW = thumb ? 34 : 0;
      const thumbH = thumb ? (thumbW * thumb.height) / thumb.width : 0;
      const textW = thumb ? CW - thumbW - 4 : CW;
      if (y + Math.max(thumbH, 30) > BOTTOM) paintPage('CONTINUED');
      const top = y;
      write(incidentHeadline(n + 1, inc), { size: 10, bold: true, color: inc.type === 'camera_issue' ? colors.amber : colors.crimson, maxW: textW, gap: 1 });
      if (inc.signals.length > 0) write(`Signals: ${signalWords(inc.signals.filter((s) => s.name !== 'combined' || inc.type !== 'out_of_frame'))}`, { size: 8, maxW: textW, gap: 1 });
      write(inc.reason, { size: 8, maxW: textW, gap: 1 });
      write(reviewedText(inc), { size: 8, color: inc.reviewed === 'no_concern' ? colors.phosphor : colors['phosphor-dim'], maxW: textW, gap: 1 });
      if (thumb) {
        doc.addImage(thumb.dataUrl, thumb.dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG', M + textW + 4, top, thumbW, thumbH);
        y = Math.max(y, top + thumbH + 1);
      }
      y += 3;
    });
    if (incidents.some((i) => i.snapshot || assets.incidentImages?.[i.id])) {
      write('Snapshots stay on this device and are removed by Wipe session data.', { size: 8, color: colors['phosphor-dim'] });
    }
    write('Known causes of false alerts are listed in docs/FALSE_POSITIVES.md.', { size: 8, color: colors['phosphor-dim'] });
  }

  // 5. Methodology and limitations
  paintPage('METHODOLOGY AND LIMITATIONS');
  write('METHODOLOGY', { size: 18, color: colors.phosphor, bold: true, gap: 4 });
  const method = [
    'Fovea runs in the browser. Video is analyzed on this device with the MediaPipe FaceLandmarker (face and iris landmarks).',
    'For the first 10 seconds the tool measures the subject\'s own blink rate, gaze spread and speech pace. Every later threshold is relative to that personal baseline.',
    'Reading indicators: repeated slow drifts of the gaze in one direction, each ended by a quick return sweep, gaze fixed away from the camera for over 2.5 s, reduced eye contact versus baseline, and very regular sweep timing. A possible-AI-reading flag needs the combined reading score to stay high for ' +
      `${(data.cfg.aiSustainMs / 1000).toFixed(0)} continuous seconds.`,
    'Stress indicators: fast gaze darting without a reading rhythm, blink rate more than 2 standard deviations above baseline, long pauses before answering, and statements that conflict with earlier ones. A possible-inconsistency flag needs a contradiction or stress cluster together with at least one visual signal.',
    `Signals are fused into a 0-100 confidence, smoothed (alpha ${data.cfg.alpha}). An event is recorded only when smoothed confidence is above ${data.cfg.alertThreshold}%, at least two independent signal categories agree, and ${(data.cfg.cooldownMs / 1000).toFixed(0)} s have passed since the last event.`,
  ];
  method.push(
    'Gaze summary and eye images: gaze direction comes from the same combined head and iris angle used elsewhere in this report. The direction bins describe where the gaze was pointed and do not show intent. A flagged moment may include a close-up of the eye region and a few small crops from about 2 s before to about 4 s after it. They show the eye region at those moments and can be missing, for example when no face was found.',
  );
  method.forEach((p) => write(p, { size: 9, gap: 3 }));
  y += 3;
  write('LIMITATIONS', { size: 14, color: colors.phosphor, bold: true, gap: 3 });
  [
    'Webcam angle, lighting, glasses, screen position and video compression change landmark accuracy.',
    'Looking away can be normal thinking behavior. Reading notes or a second screen is not always misconduct.',
    'Contradiction detection is keyword based. It can miss context, mishear speech, or flag harmless corrections.',
    'Speech recognition hears the microphone only. In screen-capture mode the remote speaker is not transcribed unless their audio reaches the microphone.',
    'Thresholds were tuned on synthetic and limited test data and have not been validated on a representative population.',
  ].forEach((p) => write(`- ${p}`, { size: 9, gap: 2 }));
  y += 3;
  write('RESPONSIBLE USE', { size: 14, color: colors.crimson, bold: true, gap: 3 });
  DISCLAIMER.forEach((d) => write(d, { size: 9, gap: 2 }));
  write('All participants must be informed of and agree to monitoring.', { size: 9, color: colors['phosphor-dim'], gap: 2 });

  // 6. Privacy and data handling, on its own page so the methodology page stays readable.
  paintPage('PRIVACY');
  write('PRIVACY AND DATA HANDLING', { size: 18, color: colors.phosphor, bold: true, gap: 4 });
  write(`${PRIVACY_LOCAL} No video or report data was uploaded by this tool.`, { size: 10, gap: 3 });
  write(PRIVACY_SPEECH, { size: 10, gap: 3 });
  // PRIVACY_STORAGE already says eye images stay on this device and are removed by Wipe, so the eye-image note is
  // not repeated here. It still appears on each event page that shows eye images.
  write(PRIVACY_STORAGE, { size: 10 });

  // 7. Stored-evidence record, after privacy so it is the final report page.
  const record = data.integrity.record;
  paintPage('SESSION EVIDENCE RECORD');
  write('SESSION EVIDENCE RECORD', { size: 18, color: colors.phosphor, bold: true, gap: 4 });
  write(INTEGRITY_HEDGE, { size: 9, gap: 2 });
  write(INTEGRITY_NOT_SIGNATURE, { size: 9, gap: 4 });
  rule();
  write('SESSION RECORD HASH', { size: 11, color: colors.phosphor, bold: true, gap: 2 });
  write(data.integrity.sessionRecordHash ?? HASH_UNAVAILABLE_TEXT, {
    size: 10,
    color: data.integrity.sessionRecordHash ? colors.ink : colors.amber,
    gap: 1,
  });
  write(CHECK_LATER_TEXT, { size: 9, bold: true, gap: 1 });
  write(PDF_HASH_NOTE, { size: 8, color: colors['phosphor-dim'], gap: 4 });

  const detail = (label: string, value: string) => write(`${label}: ${value}`, { size: 9, gap: 1.5 });
  write('SESSION RECORD', { size: 11, color: colors.phosphor, bold: true, gap: 2 });
  detail('Session ID', record.sessionId);
  detail('Started (UTC)', record.startedAt);
  detail('Ended (UTC)', record.endedAt);
  detail('Duration', formatClock(record.durationMs));
  detail('Input source', record.label ? `${record.source} [${record.label}]` : record.source);
  detail('Events generated', `${record.events.total} (${ALERT_LABEL.AI_DETECTED} ${record.events.byType.AI_DETECTED}, ${ALERT_LABEL.FALSE} ${record.events.byType.FALSE})`);
  detail('Evidence captured', `photos ${record.evidence.photos}, eye close-ups ${record.evidence.eyeCloseups}, strip frames ${record.evidence.stripFrames}`);
  write('AUDIT LOG SUMMARY', { size: 11, color: colors.phosphor, bold: true, gap: 2 });
  const auditKinds = Object.entries(record.audit.byKind).map(([kind, count]) => `${kind.replace(/_/g, ' ')} ${count}`).join(', ');
  detail('Audit entries', `${record.audit.entries}${auditKinds ? ` (${auditKinds})` : ''}`);
  detail('First entry', record.audit.first ? `#${record.audit.first.seq}  ${new Date(record.audit.first.at).toISOString()}  ${record.audit.first.text}` : 'none');
  detail('Last entry', record.audit.last ? `#${record.audit.last.seq}  ${new Date(record.audit.last.at).toISOString()}  ${record.audit.last.text}` : 'none');
  detail('Audit record hash', record.audit.hash ?? HASH_UNAVAILABLE_TEXT);
  const calibration = record.calibration.status === 'completed' ? 'completed' : record.calibration.status === 'recalibrated' ? `recalibrated ${record.calibration.recalibrations} ${record.calibration.recalibrations === 1 ? 'time' : 'times'}` : 'not completed';
  detail('Calibration', calibration);
  detail('Baseline', `blink rate ${record.calibration.baselineBlinkRatePerMin === null ? 'not recorded' : `${record.calibration.baselineBlinkRatePerMin.toFixed(1)} per minute`}; eye-contact ratio ${record.calibration.baselineEyeContactRatio === null ? 'not recorded' : record.calibration.baselineEyeContactRatio.toFixed(2)}`);
  detail('Evidence not kept', `${record.evidence.photosMissing} events with no photo; ${record.evidence.droppedByCap} photos dropped by the ${record.evidence.imageCap}-image cap`);
  detail('Report generated (UTC)', record.reportGeneratedAt);
  detail('Speech analysis', record.configuration.speechAnalysis === 'unknown' ? 'unknown (the session was recovered after a reload)' : record.configuration.speechAnalysis);
  detail('App version', record.configuration.appVersion);
  detail('Degraded modes', record.degraded.length ? record.degraded.join('; ') : 'none recorded');
  if (!data.integrity.hashAvailable) {
    write(`Hash chain: ${HASH_UNAVAILABLE_TEXT}. The record is complete but has no hashes.`, { size: 9, color: colors.amber, gap: 3 });
  } else if (data.integrity.chain.length === 0) {
    write('There are no events, so the chain has no links.', { size: 9, gap: 3 });
  } else {
    write('EVENT HASH CHAIN', { size: 11, color: colors.phosphor, bold: true, gap: 2 });
    for (const link of data.integrity.chain) {
      const event = data.events.find((e) => e.id === link.eventId);
      write(`${String(link.index).padStart(3)}  ${link.eventId.padEnd(8)} ${event ? `T+${formatClock(event.tMs)}` : ''}  ${linkEnds(link.hash)}`, { size: 9, gap: 1 });
    }
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(colors['phosphor-dim']);
    doc.text(`${data.caseId}  |  Probabilistic indicators, not proof  |  Page ${p} of ${pages}`, W / 2, H - 8, {
      align: 'center',
    });
  }

  return { blob: new Blob([doc.output('arraybuffer')], { type: 'application/pdf' }), pages };
}
