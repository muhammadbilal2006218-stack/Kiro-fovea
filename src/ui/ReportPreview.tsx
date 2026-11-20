import { useEffect, useMemo, useRef } from 'react';

interface Props {
  blob: Blob;
  filename: string;
  onClose: () => void;
}

export function ReportPreview({ blob, filename, onClose }: Props) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => () => URL.revokeObjectURL(url), [url]);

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
          <a className="btn" href={url} download={filename}>
            Download PDF
          </a>
          <button ref={closeRef} className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <iframe title="Report preview" src={url} className="min-h-0 w-full flex-1 border border-phosphor-dim bg-panel" />
      <p className="mt-2 text-xs text-ink/80">Press Escape to close. If the preview does not show, use Download PDF.</p>
    </div>
  );
}
