import { INCONSISTENCY_HEADING } from '../evidence/labels';
import type { Contradiction, SpeechStatus } from './contract';

interface Props {
  status: SpeechStatus;
  detail?: string;
  lines: string[];
  interim: string;
  contradiction: Contradiction | null;
  screenMode: boolean;
  demo?: boolean;
  /** False when the user has not opted in to speech analysis. */
  speechEnabled: boolean;
}

function StatusLine({ status, detail }: { status: SpeechStatus; detail?: string }) {
  if (status === 'listening') return <p className="text-sm text-phosphor">LISTENING (MICROPHONE)</p>;
  if (status === 'idle') return <p className="text-sm text-ink/80">TRANSCRIPT IDLE</p>;
  return (
    <p role="status" className="text-sm text-amber">
      NO TRANSCRIPT: VISUAL SIGNALS ONLY. {detail}
    </p>
  );
}

export function TranscriptPanel({ status, detail, lines, interim, contradiction, screenMode, demo, speechEnabled }: Props) {
  return (
    <section className="panel p-3" aria-label="Transcript">
      <h2 className="font-display text-2xl text-phosphor glow">TRANSCRIPT</h2>
      {demo ? (
        <p className="text-sm text-amber">DEMO TRANSCRIPT (SCRIPTED, NO MICROPHONE)</p>
      ) : !speechEnabled ? (
        // A choice, not a fault: styled as neutral info, unlike the amber NO TRANSCRIPT error state.
        <p className="inline-block border border-phosphor-dim px-2 py-0.5 text-sm text-ink/80">
          SPEECH: OFF (VISUAL SIGNALS ONLY)
        </p>
      ) : (
        <StatusLine status={status} detail={detail} />
      )}
      {!demo && speechEnabled && screenMode && status === 'listening' && (
        <p className="mt-1 text-xs text-amber">
          Hearing the microphone only. To transcribe the remote speaker, play the call through speakers or a
          loopback device.
        </p>
      )}
      <div className="mt-2 max-h-40 overflow-y-auto text-sm" aria-live="off">
        {lines.map((l, i) => (
          <p key={i} className="mb-1">{l}</p>
        ))}
        {interim && <p className="text-ink/60">{interim}</p>}
      </div>
      {contradiction && (
        <div role="alert" className="mt-3 border border-crimson p-2">
          <p className="font-display text-xl text-crimson">{INCONSISTENCY_HEADING}</p>
          <div className="mt-1 grid grid-cols-2 gap-2 text-sm">
            <blockquote className="border-l-2 border-phosphor-dim pl-2">
              <span className="block text-xs text-ink/80">EARLIER</span>
              {contradiction.earlier.text}
            </blockquote>
            <blockquote className="border-l-2 border-crimson pl-2">
              <span className="block text-xs text-ink/80">LATER</span>
              {contradiction.later.text}
            </blockquote>
          </div>
        </div>
      )}
    </section>
  );
}
