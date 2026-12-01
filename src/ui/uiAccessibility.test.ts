import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import appSource from '../App.tsx?raw';
import { CalibrationPanel } from './CalibrationPanel';
import { InfoNote } from './Notices';
import { ReportPreview } from './ReportPreview';
import previewSource from './ReportPreview.tsx?raw';

/** The text of every role="status" element in some markup. */
function statusTexts(html: string): string[] {
  return [...html.matchAll(/<(\w+)[^>]*role="status"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]+>/g, '').trim());
}

const calibration = (progress: number, step: 'loading' | 'waiting' | 'measuring' | 'video' = 'measuring') =>
  renderToStaticMarkup(
    createElement(CalibrationPanel, { progress, step, speechEnabled: false, demo: false, onCancel: () => undefined }),
  );

describe('calibration screen announcements', () => {
  it('has one live region, and the visible percentage is not inside it', () => {
    const html = calibration(0.17);
    const live = statusTexts(html);
    expect(live).toEqual(['Measuring baseline.']);
    expect(html).toContain('MEASURING BASELINE 17%');
  });

  it('keeps the live text the same while the percentage climbs inside a quarter', () => {
    expect(statusTexts(calibration(0.03))).toEqual(statusTexts(calibration(0.17)));
    expect(statusTexts(calibration(0.17))).toEqual(statusTexts(calibration(0.24)));
  });

  it('changes the live text when progress passes 25 percent', () => {
    expect(statusTexts(calibration(0.26))).toEqual(['Measuring baseline: 25 percent.']);
  });

  it('announces the on-hold and no-subject steps', () => {
    expect(statusTexts(calibration(0.4, 'video'))[0]).toMatch(/waiting for usable video/);
    expect(statusTexts(calibration(0.4, 'waiting'))[0]).toMatch(/face the camera/);
  });

  it('still shows the progress bar with its label and value', () => {
    const html = calibration(0.5);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Calibration progress"');
    expect(html).toContain('aria-valuenow="50"');
  });
});

describe('InfoNote', () => {
  it('is a live region by default', () => {
    expect(statusTexts(renderToStaticMarkup(createElement(InfoNote, { children: 'PAUSED' })))).toEqual(['PAUSED']);
  });

  it('is not a live region when live is false', () => {
    const html = renderToStaticMarkup(createElement(InfoNote, { live: false, children: 'DEMO MODE (21%)' }));
    expect(html).not.toContain('role=');
    expect(html).toContain('DEMO MODE (21%)');
  });

  it('is switched off for the demo note, which carries a running percentage', () => {
    expect(appSource).toMatch(/<InfoNote live=\{false\}>\s*DEMO MODE:/);
  });
});

describe('report preview dialog', () => {
  const html = renderToStaticMarkup(
    createElement(ReportPreview, { blob: new Blob(['%PDF-1.3'], { type: 'application/pdf' }), filename: 'r.pdf', onClose: () => undefined }),
  );

  it('is a modal dialog with a label, a download link and a close button', () => {
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="report-title"');
    expect(html).toContain('Download PDF');
    expect(html).toMatch(/<button[^>]*>Close<\/button>/);
  });

  it('keeps the PDF frame out of the Tab order, so Tab and Escape stay in the page', () => {
    expect(html).toMatch(/<iframe[^>]*tabindex="-1"/);
  });

  it('runs its focus effect once per open, not on every render of the parent', () => {
    const src = previewSource;
    expect(src).not.toMatch(/\[\s*onClose\s*\]/);
    expect(src).toContain('onCloseRef');
  });

  it('gives focus back to a control that can take it', () => {
    const src = previewSource;
    expect(src).toContain('pickReturnFocus');
    expect(src).toContain('requestAnimationFrame');
  });
});
