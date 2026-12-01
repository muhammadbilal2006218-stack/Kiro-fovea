import { useEffect, useMemo, useRef } from 'react';
import { nextTabTarget, pickReturnFocus } from './focusTrap';

interface Props {
  blob: Blob;
  filename: string;
  onClose: () => void;
}

export function ReportPreview({ blob, filename, onClose }: Props) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // The parent may pass a new onClose on every render. Keep the latest one in a ref so the effect below runs
  // once per open. If it re-ran on each render, focus would be pulled back to Close and the control to return
  // to would be forgotten.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  // Focus Close on open, keep Tab inside the dialog, close on Escape, and give focus back when it closes.
  // (The rest of the page is made inert by the parent while this is open.)
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const nodes = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []);
      const target = nextTabTarget(nodes.length, nodes.indexOf(document.activeElement as HTMLElement), e.shiftKey);
      if (target !== null) {
        e.preventDefault();
        nodes[target].focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      // Wait one frame: the parent lifts `inert` from the page in an effect that runs after this cleanup, and
      // an element inside an inert page cannot take focus. The trigger can also be disabled by then (the End
      // session button is, once the session has ended), so fall back to the dashboard heading and the live area.
      requestAnimationFrame(() => {
        const target = pickReturnFocus<HTMLElement>([
          trigger,
          document.getElementById('screen-dashboard'),
          document.getElementById('live-main'),
        ]);
        target?.focus();
      });
    };
  }, []);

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
      {/* Not a Tab stop. Key presses inside the PDF viewer never reach this page, so Escape and the Tab wrap
          cannot work there. Use Download PDF for keyboard access to the full file. */}
      <iframe
        title="Report preview"
        src={url}
        tabIndex={-1}
        className="min-h-0 w-full flex-1 border border-phosphor-dim bg-panel"
      />
      <p className="mt-2 text-xs text-ink/80">Press Escape to close. If the preview does not show, use Download PDF.</p>
    </div>
  );
}
