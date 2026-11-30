import { formatClock } from '../evidence/annotate';
import type { MonitoringMeta } from '../evidence/types';
import { incidentTitle } from './incidents';
import type { Incident } from './types';

// Wording for incidents, shared by the dashboard panel and the PDF report. It lives here, and not in the report
// code, so the dashboard does not have to load the PDF library to show it.

export const INCIDENT_INTRO =
  "These records mark moments that may deserve a person's attention. Each one is a pattern seen by simple checks, not a finding about the candidate. Notes, a second monitor, glasses glare, a camera that is low or off to one side, and atypical eye movement can all look the same. A person decides what, if anything, it means.";

/** "T+00:12" or "T+00:12 to T+00:20". */
export function incidentTimeText(i: Pick<Incident, 'startMs' | 'endMs'>): string {
  const start = `T+${formatClock(i.startMs)}`;
  return i.endMs !== null && i.endMs > i.startMs ? `${start} to T+${formatClock(i.endMs)}` : start;
}

/** One line per incident: number, time, title and length. Hedged, never a verdict. */
export function incidentHeadline(n: number, i: Incident): string {
  const len = i.durationMs >= 1000 ? `  (${Math.round(i.durationMs / 1000)} s)` : '';
  return `${n}. ${incidentTimeText(i)}  ${incidentTitle(i)}${len}`;
}

export function reviewedText(i: Pick<Incident, 'reviewed'>): string {
  return i.reviewed === 'no_concern' ? 'Reviewed by the interviewer: no concern.' : 'Not yet reviewed.';
}

/** What the checks were set to, for the top of the incidents page. */
export function monitoringLines(m: MonitoringMeta): string[] {
  const lines: string[] = [];
  if (m.candidateId) lines.push(`Candidate ID: ${m.candidateId}`);
  lines.push(`Session ID: ${m.sessionId}`);
  lines.push('Out of frame: checked (face in view).');
  lines.push(
    m.notesMode
      ? 'Possible phone use: not checked, because this interview allows notes.'
      : `Possible phone use: checked (gaze direction and head pose${m.objectCheck ? ', and a phone-shaped object' : ''}).`,
  );
  lines.push(m.snapshots ? 'Small snapshots: saved with incidents, on this device.' : 'Snapshots: not saved.');
  lines.push(`Out-of-frame warnings are counted up to ${m.maxWarnings}. Reaching the limit does not end an interview.`);
  return lines;
}
