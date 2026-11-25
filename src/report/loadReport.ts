// The PDF builder (and jsPDF) is a separate chunk, so the first page load stays small. This module is the
// one place that loads it, so the early preload and the real "End session" call share the same download.

export type ReportModule = typeof import('./buildReport');

let pending: Promise<ReportModule> | null = null;

/**
 * Load the report builder. The first call starts the download and later calls reuse it. A failed download is
 * forgotten, so the next call tries again (for example after the connection comes back).
 */
export function loadReport(): Promise<ReportModule> {
  if (!pending) {
    pending = import('./buildReport').catch((e: unknown) => {
      pending = null;
      throw e;
    });
  }
  return pending;
}

/** Start loading in the background and ignore failure. Safe to call repeatedly. */
export function preloadReport(): void {
  loadReport().catch(() => {
    /* Offline or blocked. endSession loads it again and reports a failure that is still there. */
  });
}
