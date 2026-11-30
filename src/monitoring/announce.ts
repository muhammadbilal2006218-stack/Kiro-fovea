import { CAMERA_ISSUE_TEXT, OUT_OF_FRAME_BANNER } from './incidents';
import type { MonitorEvent, MonitorState } from './types';

export const FACE_RETURNED_TEXT = 'Camera view restored.';
export const PHONE_FLAGGED_TEXT = 'Possible phone use flagged for human review.';

/**
 * What a screen reader should be told after one monitor step: only meaningful changes. A status or a timer that
 * changes every moment is never announced. Returns an empty list when nothing needs saying.
 */
export function announcementsFor(events: MonitorEvent[], prev: MonitorState, next: MonitorState): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (e.kind === 'out_of_frame_alert') out.push(OUT_OF_FRAME_BANNER);
    else if (e.kind === 'incident_opened') {
      if (e.incident.type === 'possible_phone_use') out.push(PHONE_FLAGGED_TEXT);
      // The picture-quality notice already announces unusable video, so it is not announced a second time here.
      else if (e.incident.type === 'camera_issue' && e.incident.detail && e.incident.detail !== 'video_unusable') {
        const t = CAMERA_ISSUE_TEXT[e.incident.detail];
        out.push(`${t.title}. ${t.message}`);
      }
    }
  }
  if (prev.bannerVisible && !next.bannerVisible && next.status === 'ok') out.push(FACE_RETURNED_TEXT);
  return out;
}

/**
 * True when nothing the screen shows has changed, so the UI can skip a re-render. Seconds of absence and the score
 * are compared coarsely, because they change on every check.
 */
export function sameMonitorState(a: MonitorState, b: MonitorState): boolean {
  return (
    a.status === b.status &&
    a.suspendedBy === b.suspendedBy &&
    a.phone === b.phone &&
    a.warnings === b.warnings &&
    a.maxWarnings === b.maxWarnings &&
    a.bannerVisible === b.bannerVisible &&
    Math.floor(a.absenceMs / 1000) === Math.floor(b.absenceMs / 1000) &&
    Math.round(a.phoneScore * 10) === Math.round(b.phoneScore * 10)
  );
}
