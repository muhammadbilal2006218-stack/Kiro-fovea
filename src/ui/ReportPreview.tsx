import { useEffect, useMemo, useRef } from 'react';

interface Props {
  blob: Blob;
  filename: string;
  onClose: () => void;
}

export function ReportPreview({ blob, filename, onClose }: Props) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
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
    </div>
  );
}
