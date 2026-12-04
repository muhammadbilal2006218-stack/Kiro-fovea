import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { nextTabTarget, pickReturnFocus } from './focusTrap';

interface Props {
  blob: Blob;
  filename: string;
  onClose: () => void;
  onDownload?: () => void;
}

/**
 * Create and release one object URL as an effect resource. Keeping this out of render is required for React
 * StrictMode: its development effect replay revokes the first URL, then this setup creates a fresh live one.
 */
export function bindObjectUrl(blob: Blob | null, setUrl: Dispatch<SetStateAction<string | null>>): () => void {
  if (!blob) {
    setUrl(null);
    return () => undefined;
  }
  const next = URL.createObjectURL(blob);
  setUrl(next);
  return () => URL.revokeObjectURL(next);
}

function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => bindObjectUrl(blob, setUrl), [blob]);
  return url;
}

export function ReportPreview({ blob, filename, onClose, onDownload }: Props) {
  const url = useObjectUrl(blob);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Focus Close on open, keep Tab inside the dialog, close on Escape, and return focus when it closes.
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const nodes = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []);
      const target = nextTabTarget(nodes.length, nodes.indexOf(document.activeElement as HTMLElement), event.shiftKey);
      if (target !== null) {
        event.preventDefault();
        nodes[target].focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      requestAnimationFrame(() => pickReturnFocus<HTMLElement>([trigger, document.getElementById('screen-dashboard'), document.getElementById('live-main')])?.focus());
    };
  }, []);

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="report-title" className="fixed inset-0 z-50 flex flex-col bg-void/95 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="report-title" className="font-display text-3xl text-phosphor glow">REPORT PREVIEW</h2>
        <div className="flex gap-2">
          <a
            className="btn"
            href={url ?? undefined}
            download={filename}
            aria-disabled={!url}
            onClick={(event) => {
              if (!url) {
                event.preventDefault();
                return;
              }
              onDownload?.();
            }}
          >
            Download PDF
          </a>
          <button ref={closeRef} className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
      <p className="sr-only">Press Escape to close.</p>
      <iframe title="Report preview" src={url ?? undefined} tabIndex={-1} className="min-h-0 w-full flex-1 border border-phosphor-dim bg-panel" />
    </div>
  );
}
