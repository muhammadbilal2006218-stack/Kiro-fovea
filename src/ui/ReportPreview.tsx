import { useEffect, useMemo, useRef, useState } from 'react';
import { CHECK_LATER_TEXT, HASH_UNAVAILABLE_TEXT, RECHECK_SCOPE_TEXT, type RecheckResult } from '../evidence/integrity';

/** What the preview shows about the integrity record. All of it was worked out when the report was built. */
export interface PreviewIntegrity {
  /** SHA-256 of the PDF file, or null where Web Crypto is not available. */
  pdfSha256: string | null;
  sessionRecordHash: string | null;
  hashAvailable: boolean;
  /** The audit file (JSON sidecar), ready to download. */
  sidecarJson: string;
  sidecarFilename: string;
}

interface Props {
  blob: Blob;
  filename: string;
  onClose: () => void;
  integrity?: PreviewIntegrity;
  /** Called when the PDF download link is used. */
  onDownload?: () => void;
  /** Called when the audit file link is used. */
  onAuditFileDownload?: () => void;
  /** Recompute the hash chain from the stored data and compare it with the record. */
  onRecheck?: () => Promise<RecheckResult>;
}

export function ReportPreview({ blob, filename, onClose, integrity, onDownload, onAuditFileDownload, onRecheck }: Props) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  const sidecarText = integrity?.sidecarJson ?? null;
  const sidecarUrl = useMemo(
    () => (sidecarText === null ? null : URL.createObjectURL(new Blob([sidecarText], { type: 'application/json' }))),
    [sidecarText],
  );
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [rechecking, setRechecking] = useState(false);
  const [recheck, setRecheck] = useState<RecheckResult | null>(null);

  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  useEffect(() => () => (sidecarUrl ? URL.revokeObjectURL(sidecarUrl) : undefined), [sidecarUrl]);

  // Focus the dialog on open, keep Tab inside it, close on Escape, and give focus back to where it came from.
  // (The rest of the page is made inert by the parent while this is open.)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const nodes = dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), iframe');
      if (!nodes || nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  const copyHash = async () => {
    if (!integrity?.pdfSha256) return;
    try {
      await navigator.clipboard.writeText(integrity.pdfSha256);
      setCopied('copied');
    } catch {
      setCopied('failed');
    }
  };

  const runRecheck = async () => {
    if (!onRecheck || rechecking) return;
    setRechecking(true);
    setRecheck(null);
    try {
      setRecheck(await onRecheck());
    } catch {
      setRecheck({ status: 'unavailable', message: 'Could not read the stored data.' });
    } finally {
      setRechecking(false);
    }
  };

  // One live region, and it changes only when the person presses Copy or Re-check.
  const statusText = [
    copied === 'copied' ? 'Hash copied.' : copied === 'failed' ? 'Copy is not available here. Select the hash and copy it.' : '',
    rechecking ? 'Re-checking the stored data...' : (recheck?.message ?? ''),
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-title"
      className="fixed inset-0 z-50 flex flex-col bg-void/95 p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="report-title" className="font-display text-3xl text-phosphor glow">
          REPORT PREVIEW
        </h2>
        <div className="flex gap-2">
          <a className="btn" href={url} download={filename} onClick={onDownload}>
            Download PDF
          </a>
          <button ref={closeRef} className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      {integrity && (
        <section aria-label="Report integrity" className="mb-2 border border-phosphor-dim p-2 text-xs">
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-ink/80">SHA-256 OF THIS PDF</span>
            <code className="break-all text-phosphor">{integrity.pdfSha256 ?? HASH_UNAVAILABLE_TEXT}</code>
            {integrity.pdfSha256 && (
              <button className="btn" onClick={() => void copyHash()}>
                Copy hash
              </button>
            )}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-ink/80">SESSION RECORD HASH</span>
            <code className="break-all">{integrity.sessionRecordHash ?? HASH_UNAVAILABLE_TEXT}</code>
          </p>
          <p className="mt-1 text-ink/80">
            {CHECK_LATER_TEXT} On Windows: <code>certutil -hashfile {filename} SHA256</code>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button className="btn" aria-disabled={rechecking} onClick={() => void runRecheck()}>
              Re-check stored evidence
            </button>
            {sidecarUrl && (
              <a className="btn" href={sidecarUrl} download={integrity.sidecarFilename} onClick={onAuditFileDownload}>
                Download audit file
              </a>
            )}
          </div>
          <p role="status" className="mt-1 min-h-[1rem]">
            {statusText}
          </p>
          <p className="mt-1 text-ink/80">{RECHECK_SCOPE_TEXT} It is not a signature and not proof of authenticity.</p>
        </section>
      )}
      <iframe title="Report preview" src={url} className="min-h-0 w-full flex-1 border border-phosphor-dim bg-panel" />
      <p className="mt-2 text-xs text-ink/80">Press Escape to close. If the preview does not show, use Download PDF.</p>
    </div>
  );
}
