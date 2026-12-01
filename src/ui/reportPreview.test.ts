import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import appSource from '../App.tsx?raw';
import storeSource from '../evidence/store.ts?raw';
import { CHECK_LATER_TEXT, HASH_UNAVAILABLE_TEXT, RECHECK_SCOPE_TEXT } from '../evidence/integrity';
import { ReportPreview, type PreviewIntegrity } from './ReportPreview';
import previewSource from './ReportPreview.tsx?raw';

const PDF_HASH = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const RECORD_HASH = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

const integrity = (over: Partial<PreviewIntegrity> = {}): PreviewIntegrity => ({
  pdfSha256: PDF_HASH,
  sessionRecordHash: RECORD_HASH,
  hashAvailable: true,
  sidecarJson: '{"format":"fovea-audit-file"}',
  sidecarFilename: 'fovea-FOV-20250101-ABC123-audit.json',
  ...over,
});

const render = (props: { integrity?: PreviewIntegrity } = {}) =>
  renderToStaticMarkup(
    createElement(ReportPreview, {
      blob: new Blob(['%PDF-1.3'], { type: 'application/pdf' }),
      filename: 'fovea-FOV-20250101-ABC123.pdf',
      onClose: () => undefined,
      onRecheck: async () => ({ status: 'matches' as const, message: 'The stored data matches the record.' }),
      ...props,
    }),
  );

describe('the preview: the report hash and the buttons', () => {
  const html = render({ integrity: integrity() });

  it('shows the SHA-256 of the PDF, with a Copy button', () => {
    expect(html).toContain('SHA-256 OF THIS PDF');
    expect(html).toContain(PDF_HASH);
    expect(html).toMatch(/<button[^>]*>Copy hash<\/button>/);
  });

  it('shows the session record hash', () => {
    expect(html).toContain('SESSION RECORD HASH');
    expect(html).toContain(RECORD_HASH);
  });

  it('says how to check the report later, including the Windows command with the file name', () => {
    expect(html).toContain(CHECK_LATER_TEXT);
    expect(html).toContain('certutil -hashfile fovea-FOV-20250101-ABC123.pdf SHA256');
  });

  it('has a Re-check button, and says plainly what it compares', () => {
    expect(html).toMatch(/<button[^>]*>Re-check stored evidence<\/button>/);
    // The markup writes an apostrophe as an HTML entity.
    expect(html.replace(/&#x27;/g, "'")).toContain(RECHECK_SCOPE_TEXT);
    expect(html).toContain('It is not a signature and not proof of authenticity.');
  });

  it('has a small Download audit file link that saves the JSON file', () => {
    const link = html.match(/<a[^>]*>Download audit file<\/a>/)?.[0] ?? '';
    expect(link).toContain('download="fovea-FOV-20250101-ABC123-audit.json"');
    expect(link).toContain('href="blob:');
  });

  it('keeps the Download PDF link and the Close button', () => {
    expect(html).toMatch(/<a[^>]*download="fovea-FOV-20250101-ABC123\.pdf"[^>]*>Download PDF<\/a>/);
    expect(html).toMatch(/<button[^>]*>Close<\/button>/);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
  });

  it('has one status region, empty until the person presses Copy or Re-check, and no live region elsewhere', () => {
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toMatch(/<p role="status"[^>]*><\/p>/);
    expect(html).not.toContain('aria-live');
  });

  it('does not disable the Re-check button, so focus is never lost from it', () => {
    expect(html.match(/<button[^>]*>Re-check stored evidence/)?.[0]).toContain('aria-disabled="false"');
    expect(html.match(/<button[^>]*>Re-check stored evidence/)?.[0]).not.toMatch(/\sdisabled(=|\s|>)/);
  });
});

describe('the preview when hashing is not available', () => {
  const html = render({ integrity: integrity({ pdfSha256: null, sessionRecordHash: null, hashAvailable: false }) });

  it('says "hash unavailable in this browser" instead of a hash, and has no Copy button', () => {
    expect(html.split(HASH_UNAVAILABLE_TEXT).length - 1).toBe(2);
    expect(html).not.toContain('Copy hash');
  });

  it('still offers the audit file and the re-check, which explains itself when pressed', () => {
    expect(html).toContain('Download audit file');
    expect(html).toContain('Re-check stored evidence');
  });
});

describe('the preview without an integrity record', () => {
  it('is the same modal as before: no integrity section', () => {
    const html = render();
    expect(html).not.toContain('Report integrity');
    expect(html).not.toContain('Re-check stored evidence');
    expect(html).toContain('Download PDF');
    expect(html).toContain('Press Escape to close.');
  });
});

describe('how the app uses it', () => {
  it('passes a stable close callback, so the preview does not pull focus back to Close on every render', () => {
    expect(appSource).toContain('const closePreview = useCallback(() => setPreviewOpen(false), []);');
    expect(appSource).toContain('onClose={closePreview}');
    expect(appSource).not.toMatch(/<ReportPreview[^>]*onClose=\{\(\) =>/);
    // The preview's own focus logic is unchanged: it depends on onClose only.
    expect(previewSource).toContain('}, [onClose]);');
  });

  it('works out the PDF hash after the PDF is built, and never passes it into the PDF', () => {
    const buildAt = appSource.indexOf('const built = buildReport(');
    const hashAt = appSource.indexOf('const pdfSha256 = await sha256Hex(');
    expect(buildAt).toBeGreaterThan(-1);
    expect(hashAt).toBeGreaterThan(buildAt);
    const call = appSource.slice(buildAt, appSource.indexOf('{ timelinePng, images },', buildAt));
    expect(call).not.toContain('pdfSha256');
    expect(call).toContain('integrity,');
  });

  it('builds the integrity record before the report, from the stored events and the audit log', () => {
    const integrityAt = appSource.indexOf('await buildIntegrity(');
    expect(integrityAt).toBeGreaterThan(-1);
    expect(integrityAt).toBeLessThan(appSource.indexOf('const built = buildReport('));
    expect(appSource).toContain('audit: store.audit,');
    expect(appSource).toContain('appVersion: APP_VERSION,');
    expect(appSource).toContain('config: cfg,');
  });

  it('logs each audit event the spec asks for', () => {
    for (const kind of [
      'session_started',
      'calibration_finished',
      'paused',
      'resumed',
      'source_switched',
      'report_generated',
      'report_previewed',
      'report_downloaded',
      'audit_file_downloaded',
      'report_failed',
    ]) {
      expect(appSource, kind).toContain(`logAudit('${kind}'`);
    }
    expect(appSource).toContain("logAudit('alert', alertText(");
    // Stored and dropped evidence are logged where the 50-image cap is applied.
    expect(storeSource).toContain("logAudit('evidence_stored'");
    expect(storeSource).toContain("logAudit('evidence_dropped'");
  });

  it('wipes the audit log with the rest of the session, in the same store and the same transaction', () => {
    expect(storeSource).toContain("this.db.transaction(['events', 'timeline', 'meta', 'audit'], 'readwrite')");
    expect(storeSource).toContain("tx.objectStore('audit').clear();");
    expect(storeSource).toContain('this.auditLog.clear();');
    expect(appSource).toContain('await storeRef.current.wipe();');
    expect(appSource).toContain('setReport(null);');
  });

  it('upgrades an older database in place: version 2, creating only the stores that are missing', () => {
    expect(storeSource).toContain('const DB_VERSION = 2;');
    expect(storeSource).toContain('indexedDB.open(DB_NAME, DB_VERSION)');
    expect(storeSource).toContain('if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });');
    expect(storeSource).toContain("['audit', 'seq']");
  });

  it('re-checks against what is stored now, not against memory', () => {
    expect(appSource).toContain('verifyRecord(report.integrity, await storeRef.current.readPersisted(), getDigest())');
  });
});
