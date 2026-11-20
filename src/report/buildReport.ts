import { jsPDF } from 'jspdf';
import { formatClock } from '../evidence/annotate';
import type { EvidenceEvent, TimelinePoint } from '../evidence/types';
import { WEIGHTED_IDS } from '../fusion/fuse';
import { colors } from '../theme/tokens';
import { bandRangeLabel, SIGNAL_LABEL, summarize, type BandName } from './observationSummary';
import { TIMELINE_ASPECT } from './timelineChart';

export interface ReportData {
  caseId: string;
  startedAt: number;
  durationMs: number;
  source: string;
  events: EvidenceEvent[];
  timeline: TimelinePoint[];
  degraded: string[];
  cfg: { alertThreshold: number; cooldownMs: number; alpha: number; aiSustainMs: number };
}

export interface ReportAssets {
  /** PNG data URL of the confidence timeline, or null if it could not be drawn. */
  timelinePng: string | null;
  /** JPEG data URLs of annotated evidence frames, keyed by event id. */
  images: Record<string, string>;
}

export const DISCLAIMER = [
  'These are probabilistic behavioral indicators. They are not proof of deception or cheating.',
  'Neurodivergence, vision impairment, camera position, lighting, and cultural differences in eye contact can all change the results.',
  'This report is meant to support a human reviewer and must never replace one.',
];

const TYPE_LABEL = { AI_DETECTED: 'AI DETECTED', FALSE: 'FALSE' } as const;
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

/** Build the dossier. Everything is drawn locally with jsPDF, so it works offline. */
export function buildReport(data: ReportData, assets: ReportAssets): { blob: Blob; pages: number } {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setProperties({ title: `Fovea dossier ${data.caseId}`, subject: 'Behavioral indicator report', creator: 'Fovea' });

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
  paintPage('FORENSIC DOSSIER');
  y = 50;
  write('REAL-TIME GAZE FORENSICS', { size: 11, color: colors['phosphor-dim'], bold: true, gap: 3 });
  write('INTERVIEW INTEGRITY DOSSIER', { size: 24, color: colors.phosphor, bold: true, gap: 8 });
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
  row('DEGRADED MODES', data.degraded.length ? data.degraded.join('; ') : 'None recorded');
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
    write(`AI DETECTED: ${summary.aiDetectedCount}`, { size: 9, gap: 1 });
    write(`FALSE: ${summary.falseCount}`, { size: 9, gap: 1 });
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
  write('Green, yellow and red bands are Normal (0-39), Suspicious (40-69) and Alert (70-100). The dashed line is the 75% alert threshold. Numbered markers are flagged events.', { size: 8 });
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
    if (img && e.imageSize) {
      const wMm = Math.min(CW, 120);
      const hMm = (wMm * e.imageSize[1]) / e.imageSize[0];
      doc.addImage(img, img.startsWith('data:image/png') ? 'PNG' : 'JPEG', M, y, wMm, hMm);
      y += hMm + 4;
    } else {
      write('Annotated photo not available for this event (capture failed or the image cap was reached).', {
        size: 9,
        color: colors.amber,
        gap: 4,
      });
    }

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

  // 5. Methodology and limitations
  paintPage('METHODOLOGY AND LIMITATIONS');
  write('METHODOLOGY', { size: 18, color: colors.phosphor, bold: true, gap: 4 });
  const method = [
    'Fovea runs in the browser. Video is analyzed on this device with the MediaPipe FaceLandmarker (face and iris landmarks).',
    'For the first 10 seconds the tool measures the subject\'s own blink rate, gaze spread and speech pace. Every later threshold is relative to that personal baseline.',
    'Reading indicators: repeated left-to-right drifts ended by a quick return sweep, gaze fixed away from the camera for over 2.5 s, reduced eye contact versus baseline, and very regular sweep timing. AI DETECTED needs the combined reading score to stay high for ' +
      `${(data.cfg.aiSustainMs / 1000).toFixed(0)} continuous seconds.`,
    'Stress indicators: fast gaze darting without a reading rhythm, blink rate more than 2 standard deviations above baseline, long pauses before answering, and statements that conflict with earlier ones. FALSE needs a contradiction or stress cluster together with at least one visual signal.',
    `Signals are fused into a 0-100 confidence, smoothed (alpha ${data.cfg.alpha}). An event is recorded only when smoothed confidence is above ${data.cfg.alertThreshold}%, at least two independent signal categories agree, and ${(data.cfg.cooldownMs / 1000).toFixed(0)} s have passed since the last event.`,
  ];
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
  write('All participants must be informed of and agree to monitoring. No video or report data was uploaded by this tool.', {
    size: 9,
    color: colors['phosphor-dim'],
  });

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
