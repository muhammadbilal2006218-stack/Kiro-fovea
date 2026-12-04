import { OUT_OF_FRAME_BANNER, warningsText } from '../monitoring/incidents';

interface Props {
  visible: boolean;
  warnings: number;
  maxWarnings: number;
}

/**
 * Shown to the candidate when they have been out of the camera view for a few seconds. It does not block anything
 * (clicks pass through it) and it goes away by itself when the face returns. Screen readers get the same words once,
 * through the page's polite announcement, so this is hidden from them to avoid reading it twice.
 */
export function OutOfFrameBanner({ visible, warnings, maxWarnings }: Props) {
  if (!visible) return null;
  const limit = warnings >= maxWarnings;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-3">
      <div className="max-w-xl border-2 border-overlay-warning bg-scrim/90 px-4 py-3 text-center">
        <p className="font-display text-2xl text-overlay-warning">{OUT_OF_FRAME_BANNER}</p>
        <p className="mt-1 text-sm text-overlay-ink/80">
          Warning {warningsText(warnings, maxWarnings)}.{' '}
          {limit ? 'Limit reached. The interviewer will review this. The interview goes on.' : 'The interview goes on.'}
        </p>
      </div>
    </div>
  );
}
