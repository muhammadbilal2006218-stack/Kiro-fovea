import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import appSource from '../App.tsx?raw';
import storeSource from '../evidence/store.ts?raw';
import { ReportPreview, bindObjectUrl } from './ReportPreview';
import previewSource from './ReportPreview.tsx?raw';

const render = () =>
  renderToStaticMarkup(
    createElement(ReportPreview, {
      blob: new Blob(['%PDF-1.3'], { type: 'application/pdf' }),
      filename: 'fovea-FOV-20250101-ABC123.pdf',
      onClose: () => undefined,
    }),
  );

describe('download object URL lifecycle', () => {
  it('creates a fresh live URL when StrictMode replays an effect and revokes each setup URL only in its cleanup', () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const setUrl = vi.fn();
    const blob = new Blob(['file'], { type: 'application/pdf' });

    const firstCleanup = bindObjectUrl(blob, setUrl);
    firstCleanup();
    const secondCleanup = bindObjectUrl(blob, setUrl);

    expect(create).toHaveBeenCalledTimes(2);
    expect(setUrl).toHaveBeenNthCalledWith(1, 'blob:first');
    expect(setUrl).toHaveBeenNthCalledWith(2, 'blob:second');
    expect(revoke).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith('blob:first');

    secondCleanup();
    expect(revoke).toHaveBeenNthCalledWith(2, 'blob:second');
    create.mockRestore();
    revoke.mockRestore();
  });
});

describe('the report preview', () => {
  const html = render();

  it('keeps PDF download, preview and Close without an empty evidence-check panel', () => {
    expect(html).toMatch(/<a[^>]*download="fovea-FOV-20250101-ABC123\.pdf"[^>]*>Download PDF<\/a>/);
    expect(html).toMatch(/<button[^>]*>Close<\/button>/);
    expect(html).toContain('title="Report preview"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).not.toContain('<section');
  });

  it('removes the complete visible hash and stored-evidence control panel', () => {
    for (const removed of [
      'SHA-256 OF THIS PDF',
      'Copy hash',
      'SESSION EVIDENCE RECORD HASH',
      'certutil',
      'Check stored evidence',
      'Download audit file',
      'Stored-evidence check',
    ]) {
      expect(html).not.toContain(removed);
      expect(previewSource).not.toContain(removed);
    }
  });

  it('retains the keyboard-accessibility instructions', () => {
    expect(html).toContain('Press Escape to close.');
    expect(html).not.toContain('aria-live');
  });
});

describe('how the app uses it', () => {
  it('passes a stable close callback, so the preview does not pull focus back to Close on every render', () => {
    expect(appSource).toContain('const closePreview = useCallback(() => setPreviewOpen(false), []);');
    expect(appSource).toContain('onClose={closePreview}');
    expect(appSource).not.toMatch(/<ReportPreview[^>]*onClose=\{\(\) =>/);
    expect(previewSource).toContain('const onCloseRef = useRef(onClose);');
    expect(previewSource).toContain('}, []);');
  });

  it('still calculates the finished PDF hash and audit JSON internally', () => {
    const buildAt = appSource.indexOf('const built = buildReport(');
    const hashAt = appSource.indexOf('const pdfSha256 = await sha256Hex(');
    expect(buildAt).toBeGreaterThan(-1);
    expect(hashAt).toBeGreaterThan(buildAt);
    expect(appSource).toContain('sidecarText(buildSidecar(');
    expect(appSource).toContain('sidecarFilename(caseId)');
  });

  it('still builds the evidence record before the report from stored events and audit entries', () => {
    const integrityAt = appSource.indexOf('await buildIntegrity(');
    expect(integrityAt).toBeGreaterThan(-1);
    expect(integrityAt).toBeLessThan(appSource.indexOf('const built = buildReport('));
    expect(appSource).toContain('audit: store.audit,');
    expect(appSource).toContain('appVersion: APP_VERSION,');
    expect(appSource).toContain('config: cfg,');
  });

  it('keeps lifecycle, alert, evidence and PDF-download audit events', () => {
    for (const kind of [
      'session_started',
      'calibration_finished',
      'paused',
      'resumed',
      'source_switched',
      'report_generated',
      'report_previewed',
      'report_downloaded',
      'report_failed',
    ]) {
      expect(appSource, kind).toContain(`logAudit('${kind}'`);
    }
    expect(appSource).toContain("logAudit('alert', alertText(");
    expect(storeSource).toContain("logAudit('evidence_stored'");
    expect(storeSource).toContain("logAudit('evidence_dropped'");
  });

  it('waits for active evidence encodes before reporting or wiping', () => {
    expect(appSource).toContain('pendingEvidenceRef.current.add(pending)');
    expect(appSource).toContain('await waitForEvidence(); // include every alert already being encoded');
    expect(appSource.indexOf('await waitForEvidence(); // include every alert already being encoded')).toBeLessThan(
      appSource.indexOf('const events = [...store.events]'),
    );
  });

  it('wipes audit entries with the rest of the session and reports persistent deletion failures', () => {
    expect(storeSource).toContain("this.db.transaction(['events', 'timeline', 'gaze', 'meta', 'incidents', 'audit'], 'readwrite')");
    expect(storeSource).toContain("tx.objectStore('audit').clear();");
    expect(storeSource).toContain('await doneStrict(tx);');
    expect(storeSource).toMatch(/await doneStrict\(tx\);\r?\n\s*}\r?\n\s*this\.events = \[\];/);
    expect(storeSource).toContain('this.auditLog.clear();');
    expect(appSource).toContain('WIPE FAILED. Stored data could not be removed');
    expect(appSource).toContain('await storeRef.current.wipe();');
    expect(appSource).toContain('setReport(null);');
  });

  it('keeps the version-4 missing-store upgrade', () => {
    expect(storeSource).toContain('const DB_VERSION = 4;');
    expect(storeSource).toContain('indexedDB.open(DB_NAME, DB_VERSION)');
    expect(storeSource).toContain('if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });');
    expect(storeSource).toContain("['audit', 'seq']");
  });
});
