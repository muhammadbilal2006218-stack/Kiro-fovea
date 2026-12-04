import type { Compat, PermState } from './contract';
import { PRIVACY_LOCAL, PRIVACY_SPEECH, PRIVACY_STORAGE, SPEECH_LANGUAGE_NOTE } from '../evidence/labels';
import { MONITORING_CONSENT, MONITORING_CONSENT_TITLE, MONITORING_FALSE_POSITIVE_NOTE } from '../monitoring/incidents';
import type { InterviewChecks } from '../monitoring/checks';
import { CompatNotice, ErrorState } from './Notices';

export type SetupSource = 'webcam' | 'screen' | 'demo';

interface Props {
  compat: Compat;
  source: SetupSource;
  onSourceChange: (s: SetupSource) => void;
  consented: boolean;
  onConsentChange: (v: boolean) => void;
  speechEnabled: boolean;
  onSpeechChange: (v: boolean) => void;
  /** The interview checks (out of frame, possible phone use) and their options. */
  checks: InterviewChecks;
  onChecksChange: (patch: Partial<InterviewChecks>) => void;
  cameras: MediaDeviceInfo[];
  deviceId: string;
  onDeviceChange: (id: string) => void;
  sourceMirrored?: boolean;
  onSourceMirroredChange?: (mirrored: boolean) => void;
  cameraPermission: PermState;
  micPermission: PermState;
  checkingCamera: boolean;
  onCheckCamera: () => void;
  error: string | null;
  /** True when data from an earlier session blocks starting a new one. */
  storedSession: boolean;
  onReviewStored: () => void;
  onStart: () => void;
  onBack: () => void;
}

const OPTIONS: { id: SetupSource; label: string; hint: string }[] = [
  { id: 'webcam', label: 'Local webcam', hint: 'Analyze the camera on this computer.' },
  { id: 'screen', label: 'Zoom / Teams capture', hint: 'Analyze a call window or browser tab that you share.' },
  { id: 'demo', label: 'Demo mode', hint: 'A scripted, simulated subject. No camera or microphone.' },
];

function permission(label: string, s: PermState): { text: string; tone: string } {
  switch (s) {
    case 'granted':
      return { text: `${label} ACCESS: GRANTED`, tone: 'text-phosphor' };
    case 'denied':
      return {
        text: `${label} ACCESS: BLOCKED. Allow it in the browser address bar, then press Check camera.`,
        tone: 'text-crimson',
      };
    case 'prompt':
      return { text: `${label} ACCESS: NOT GRANTED YET. The browser will ask when you continue.`, tone: 'text-ink/80' };
    default:
      return {
        text: `${label} ACCESS: UNKNOWN. This browser does not report it. It will ask if it is needed.`,
        tone: 'text-ink/80',
      };
  }
}

export function SetupScreen(p: Props) {
  const available: Record<SetupSource, boolean> = {
    webcam: p.compat.getUserMedia,
    screen: p.compat.getDisplayMedia,
    demo: true,
  };
  const demo = p.source === 'demo';

  let blocker: string | null = null;
  if (p.storedSession) blocker = 'A previous session is stored on this device. Review it and wipe it before starting a new one.';
  else if (!available[p.source]) blocker = 'This source is not available in this browser. Choose another.';
  else if (!p.consented) blocker = 'Confirm that all participants agree to continue.';

  const cam = permission('CAMERA', p.cameraPermission);
  const mic = permission('MICROPHONE', p.micPermission);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 py-4">
      <div>
        <h1 id="screen-setup" tabIndex={-1} className="font-display text-5xl text-phosphor glow focus:outline-none">
          SETUP
        </h1>
        <p className="text-sm text-ink/80">Choose a source, decide on speech, and confirm consent. Then calibration starts.</p>
      </div>

      {/* The speech message is shown next to the speech checkbox, only once it is ticked. */}
      <CompatNotice compat={p.compat} />

      {p.storedSession && (
        <div role="status" className="panel border-amber p-3 text-sm">
          <p className="text-amber">A SESSION IS STORED ON THIS DEVICE.</p>
          <button className="btn mt-2" onClick={p.onReviewStored}>
            Review stored session
          </button>
        </div>
      )}

      <fieldset className="panel p-4">
        <legend className="px-1 font-display text-2xl text-phosphor glow">1. INPUT SOURCE</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-3">
          {OPTIONS.map((o) => (
            <label
              key={o.id}
              className={`flex cursor-pointer flex-col gap-1 border p-3 text-sm ${
                p.source === o.id ? 'border-phosphor bg-phosphor/10' : 'border-phosphor-dim'
              } ${available[o.id] ? '' : 'cursor-not-allowed opacity-50'}`}
            >
              <span className="flex items-center gap-2">
                <input
                  type="radio"
                  name="source"
                  className="h-4 w-4 accent-phosphor"
                  checked={p.source === o.id}
                  disabled={!available[o.id]}
                  onChange={() => p.onSourceChange(o.id)}
                />
                <span className="text-phosphor">{o.label}</span>
              </span>
              <span className="text-ink/80">{o.hint}</span>
              {!available[o.id] && <span className="text-amber">Not available in this browser.</span>}
            </label>
          ))}
        </div>

        <div className="mt-3 text-sm">
          {p.source === 'webcam' && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-ink/80">Camera</span>
                  <select
                    className="min-w-[14rem] border border-phosphor-dim bg-panel px-2 py-1.5 text-ink"
                    value={p.deviceId}
                    onChange={(e) => p.onDeviceChange(e.target.value)}
                  >
                    <option value="">Default camera</option>
                    {p.cameras
                      .filter((c) => c.deviceId)
                      .map((c, i) => (
                        <option key={c.deviceId} value={c.deviceId}>
                          {c.label || `Camera ${i + 1}`}
                        </option>
                      ))}
                  </select>
                </label>
                <button className="btn" onClick={p.onCheckCamera} disabled={p.checkingCamera || !p.compat.getUserMedia}>
                  {p.checkingCamera ? 'Checking...' : 'Check camera'}
                </button>
              </div>
              <p role="status" className={cam.tone}>
                {cam.text}
              </p>
              <p className="text-xs text-ink/80">
                Checking opens the selected camera, waits for a real video frame, then releases it. Camera names appear
                after access is granted. Start OBS Virtual Camera before checking it.
              </p>
            </div>
          )}
          {p.source === 'screen' && (
            <p className="text-ink/80">
              The browser will ask you to choose a window or tab to share. Fovea asks for the shared tab&apos;s audio
              only if speech analysis is ticked, and even then it does not analyze it: speech analysis hears the
              microphone only. Sharing a window never includes audio.
            </p>
          )}
          {(p.source === 'webcam' || p.source === 'screen') && (
            <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-phosphor"
                checked={p.sourceMirrored === true}
                onChange={(e) => p.onSourceMirroredChange?.(e.target.checked)}
              />
              <span>
                Source pixels are mirrored (in Fovea&apos;s live video, my physical left hand appears on the left).
                Leave this off when the hand appears on the right. A shared self-view tile may be mirrored.
              </span>
            </label>
          )}
          {demo && (
            <p role="note" className="border border-amber px-2 py-1 text-amber">
              SIMULATED SUBJECT: a scripted scenario of about 60 seconds. No camera or microphone is used.
            </p>
          )}
        </div>
      </fieldset>

      <fieldset className="panel p-4">
        <legend className="px-1 font-display text-2xl text-phosphor glow">2. SPEECH ANALYSIS (OPTIONAL)</legend>
        <label className={`flex items-start gap-2 text-sm ${demo ? 'cursor-not-allowed text-ink/60' : 'cursor-pointer'}`}>
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-phosphor"
            checked={p.speechEnabled}
            disabled={demo}
            onChange={(e) => p.onSpeechChange(e.target.checked)}
          />
          <span>Enable speech analysis (may send mic audio to your browser&apos;s speech service)</span>
        </label>
        <p className="mt-2 text-xs text-ink/80">
          Off by default. When off, Fovea never touches the microphone and runs on visual signals only. When on, Chrome and
          Edge may send microphone audio to their own speech service for transcription. {SPEECH_LANGUAGE_NOTE}
        </p>
        {demo && <p className="mt-2 text-xs text-ink/80">Not used in demo mode.</p>}
        {!demo && p.speechEnabled && p.compat.speechProblem && (
          <p role="status" className="mt-2 text-sm text-amber">
            {p.compat.speechProblem}
          </p>
        )}
        {!demo && p.speechEnabled && (
          <p role="status" className={`mt-2 text-sm ${mic.tone}`}>
            {mic.text}
          </p>
        )}
      </fieldset>

      <fieldset className="panel p-4">
        <legend className="px-1 font-display text-2xl text-phosphor glow">3. INTERVIEW CHECKS</legend>
        {demo ? (
          <p className="text-sm text-ink/80">Not used in demo mode.</p>
        ) : (
          <>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-phosphor"
                checked={p.checks.enabled}
                onChange={(e) => p.onChecksChange({ enabled: e.target.checked })}
              />
              <span>Run the interview checks: out of frame and possible phone use</span>
            </label>
            {p.checks.enabled && (
              <div className="mt-3 flex flex-col gap-2 text-sm">
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-phosphor"
                    checked={p.checks.notesMode}
                    onChange={(e) => p.onChecksChange({ notesMode: e.target.checked })}
                  />
                  <span>This interview allows notes (the phone-use check is switched off)</span>
                </label>
                <label className={`flex items-start gap-2 ${p.checks.notesMode ? 'cursor-not-allowed text-ink/60' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-phosphor"
                    checked={p.checks.objectCheck && !p.checks.notesMode}
                    disabled={p.checks.notesMode}
                    onChange={(e) => p.onChecksChange({ objectCheck: e.target.checked })}
                  />
                  <span>Also look for a phone-shaped object (optional and experimental: phones are small and often missed)</span>
                </label>
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-phosphor"
                    checked={p.checks.snapshots}
                    onChange={(e) => p.onChecksChange({ snapshots: e.target.checked })}
                  />
                  <span>Save a small snapshot with each flagged moment (stays on this device)</span>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-ink/80">Candidate ID (optional, kept on this device)</span>
                  <input
                    type="text"
                    maxLength={60}
                    autoComplete="off"
                    className="max-w-xs border border-phosphor-dim bg-panel px-2 py-1.5 text-ink"
                    value={p.checks.candidateId}
                    onChange={(e) => p.onChecksChange({ candidateId: e.target.value })}
                  />
                </label>
                <div role="note" className="mt-1 border border-phosphor-dim p-3">
                  <p className="font-display text-xl text-phosphor">{MONITORING_CONSENT_TITLE}</p>
                  {MONITORING_CONSENT.map((line) => (
                    <p key={line} className="mt-1 text-xs leading-relaxed">
                      {line}
                    </p>
                  ))}
                  <p className="mt-1 text-xs text-ink/80">{MONITORING_FALSE_POSITIVE_NOTE}</p>
                </div>
              </div>
            )}
          </>
        )}
      </fieldset>

      <fieldset className="panel p-4">
        <legend className="px-1 font-display text-2xl text-phosphor glow">4. CONSENT</legend>
        <p className="text-sm leading-relaxed">
          {PRIVACY_LOCAL} {PRIVACY_SPEECH} {PRIVACY_STORAGE} Fovea produces probabilistic indicators, not proof, and a
          human reviewer must make any decision.
        </p>
        <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-phosphor"
            checked={p.consented}
            onChange={(e) => p.onConsentChange(e.target.checked)}
          />
          <span>All participants have been informed of this monitoring and agree to it.</span>
        </label>
      </fieldset>

      {p.error && <ErrorState message={p.error} />}

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" onClick={p.onBack}>
          Back
        </button>
        <button className="btn px-5 py-2.5 text-base" onClick={p.onStart} disabled={blocker !== null}>
          {demo ? 'Start demo' : 'Start calibration'}
        </button>
        {blocker && (
          <p role="status" className="text-sm text-amber">
            {blocker}
          </p>
        )}
      </div>
    </main>
  );
}
