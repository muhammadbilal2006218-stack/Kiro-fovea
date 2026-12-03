import { incidentHeadline, INCIDENT_INTRO, reviewedText } from '../monitoring/format';
import { signalWords, warningsText } from '../monitoring/incidents';
import type { Incident, MonitorState } from '../monitoring/types';
import { uiColors as colors } from '../theme/tokens';

interface Props {
  state: MonitorState;
  incidents: Incident[];
  /** Session length so far, in ms, for the timeline. */
  elapsedMs: number;
  beepOn: boolean;
  onBeepChange: (on: boolean) => void;
  /** True means "reviewed, no concern". False clears the mark. */
  onReview: (id: string, noConcern: boolean) => void;
  /** When given, each incident gets an Inspect button that passes the incident. */
  onSelect?: (incident: Incident) => void;
  notesMode: boolean;
  objectCheck: boolean;
}

const FACE_TEXT: Record<MonitorState['status'], string> = {
  off: 'NOT RUNNING',
  suspended: 'CHECKS ON HOLD',
  calibrating: 'WAITING FOR THE BASELINE',
  ok: 'FACE IN VIEW',
  out_of_frame: 'OUT OF FRAME',
};
const HOLD_TEXT = { hidden: 'this tab is hidden', paused: 'the session is paused', video: 'the picture is too dark or too blurry' } as const;
const PHONE_TEXT: Record<MonitorState['phone'], string> = {
  off: 'PHONE-USE CHECK: NOT RUNNING',
  notes_mode: 'PHONE-USE CHECK: OFF (THIS INTERVIEW ALLOWS NOTES)',
  watching: 'PHONE-USE CHECK: WATCHING',
  building: 'PHONE-USE CHECK: A PATTERN IS BUILDING',
  flagged: 'PHONE-USE CHECK: FLAGGED FOR REVIEW',
};

/** Colour of the status square. Amber means "look", never "wrong". */
function tone(state: MonitorState): string {
  if (state.status === 'out_of_frame' || state.phone === 'flagged') return colors.amber;
  if (state.status === 'ok') return colors.phosphor;
  return colors['phosphor-dim'];
}

/** Dots on a time axis, one per incident. A bar shows how long an incident lasted. */
function Timeline({ incidents, spanMs }: { incidents: Incident[]; spanMs: number }) {
  const W = 600;
  const H = 36;
  const x = (ms: number) => 8 + ((W - 16) * Math.min(ms, spanMs)) / spanMs;
  const fill = (t: Incident['type']) => (t === 'camera_issue' ? colors['phosphor-dim'] : t === 'possible_phone_use' ? colors.crimson : colors.amber);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Timeline of ${incidents.length} ${incidents.length === 1 ? 'incident' : 'incidents'}. The list below has the same information.`}>
      <line x1={8} y1={H / 2} x2={W - 8} y2={H / 2} stroke={colors['phosphor-dim']} strokeWidth={1} />
      {incidents.map((i) => {
        const x0 = x(i.startMs);
        const x1 = i.endMs !== null ? Math.max(x0 + 3, x(i.endMs)) : x0 + 3;
        return <rect key={i.id} x={x0} y={H / 2 - 7} width={x1 - x0} height={14} fill={fill(i.type)} opacity={i.reviewed === 'no_concern' ? 0.35 : 1} />;
      })}
    </svg>
  );
}

/** The interviewer's view: live status, the warnings counter, a timeline and the incident list. */
export function MonitoringPanel({ state, incidents, elapsedMs, beepOn, onBeepChange, onReview, onSelect, notesMode, objectCheck }: Props) {
  const spanMs = Math.max(60000, elapsedMs, ...incidents.map((i) => i.endMs ?? i.startMs));
  const face =
    state.status === 'suspended' && state.suspendedBy ? `${FACE_TEXT.suspended}: ${HOLD_TEXT[state.suspendedBy]}` : FACE_TEXT[state.status];
  const absentSeconds = state.absenceMs >= 1000 ? ` (${Math.floor(state.absenceMs / 1000)} s)` : '';
  const newestFirst = [...incidents].reverse();

  return (
    <section className="panel p-4" aria-label="Interview checks">
      <h2 className="font-display text-2xl text-phosphor glow">INTERVIEW CHECKS</h2>
      <p className="mt-1 text-xs text-ink/80">
        These checks flag moments for a person to look at. They never end, fail or reject an interview.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-3 w-3" style={{ backgroundColor: tone(state) }} />
          <span>
            {face}
            {absentSeconds}
          </span>
        </span>
        <span>{notesMode ? PHONE_TEXT.notes_mode : PHONE_TEXT[state.phone]}</span>
        <span>
          Warnings: <strong>{warningsText(state.warnings, state.maxWarnings)}</strong>
        </span>
        <button className="btn" aria-pressed={beepOn} onClick={() => onBeepChange(!beepOn)} title="A short beep when the candidate leaves the camera view">
          {beepOn ? 'Beep on' : 'Beep off'}
        </button>
      </div>
      {objectCheck && !notesMode && <p className="mt-1 text-xs text-ink/80">The optional phone-shaped object check is on. It is a weak signal and can miss a phone.</p>}
      {state.warnings >= state.maxWarnings && (
        <p className="mt-1 text-xs text-amber">The warning limit has been reached. This changes nothing: the interview goes on. Please review the incidents below.</p>
      )}

      <div className="mt-3">
        <Timeline incidents={incidents} spanMs={spanMs} />
      </div>

      {incidents.length === 0 ? (
        <p className="mt-2 text-sm text-ink/80">No incidents so far.</p>
      ) : (
        <ol className="mt-2 max-h-72 overflow-y-auto pr-1" tabIndex={0} aria-label="Incidents, newest first">
          {newestFirst.map((i, k) => (
            <li key={i.id} className="mb-3 border-l-2 border-phosphor-dim pl-3 text-sm">
              <p className="font-bold">{incidentHeadline(incidents.length - k, i)}</p>
              <p className="text-ink/80">{i.reason}</p>
              {i.signals.length > 0 && <p className="text-xs text-ink/80">Signals: {signalWords(i.signals)}</p>}
              <p className="text-xs text-ink/80">{reviewedText(i)}</p>
              {onSelect && (
                <button type="button" className="btn mt-1 mr-2" onClick={() => onSelect(i)}>
                  Inspect<span className="sr-only"> incident</span>
                </button>
              )}
              <button className="btn mt-1" aria-pressed={i.reviewed === 'no_concern'} onClick={() => onReview(i.id, i.reviewed !== 'no_concern')}>
                {i.reviewed === 'no_concern' ? 'Reviewed, no concern (undo)' : 'Reviewed, no concern'}
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-2 text-xs text-ink/80">{INCIDENT_INTRO}</p>
    </section>
  );
}
