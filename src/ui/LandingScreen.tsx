import type { Compat } from './contract';
import { CompatNotice } from './Notices';

interface Props {
  compat: Compat;
  /** True when data from an earlier session is stored on this device. */
  storedSession: boolean;
  onBegin: () => void;
  onDemo: () => void;
  onReviewStored: () => void;
}

export function LandingScreen({ compat, storedSession, onBegin, onDemo, onReviewStored }: Props) {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 py-6">
      <div>
        <h1 id="screen-landing" tabIndex={-1} className="font-display text-7xl text-phosphor glow focus:outline-none">
          FOVEA
        </h1>
        <p className="font-display text-2xl text-ink">REAL-TIME GAZE FORENSICS FOR INTERVIEW INTEGRITY</p>
      </div>

      <CompatNotice compat={compat} />

      {storedSession && (
        <div role="status" className="panel border-amber p-3 text-sm">
          <p className="text-amber">A SESSION IS STORED ON THIS DEVICE.</p>
          <p className="mt-1">It was found from before a page reload. Review it to build its report, or wipe it.</p>
          <button className="btn mt-2" onClick={onReviewStored}>
            Review stored session
          </button>
        </div>
      )}

      <section className="panel p-4" aria-labelledby="what-it-does">
        <h2 id="what-it-does" className="font-display text-2xl text-phosphor glow">
          WHAT IT DOES
        </h2>
        <p className="mt-2 text-sm leading-relaxed">
          During a live video interview, Fovea watches eye movement and blinks, and optionally speech. It raises two
          kinds of flag, each with the reasons behind it:
        </p>
        <ul className="mt-2 list-disc pl-5 text-sm leading-relaxed">
          <li>
            <strong>AI DETECTED</strong>: gaze behavior consistent with reading from a script.
          </li>
          <li>
            <strong>FALSE</strong>: stress or inconsistency indicators that coincide with visual signals.
          </li>
        </ul>
        <p className="mt-2 text-sm leading-relaxed">At the end it builds a PDF summary for a human reviewer.</p>
      </section>

      <section className="panel border-crimson p-4" aria-labelledby="not-proof">
        <h2 id="not-proof" className="font-display text-2xl text-crimson">
          INDICATORS, NOT PROOF
        </h2>
        <p className="mt-2 text-sm leading-relaxed">
          Fovea reports probabilistic behavioral indicators. They are not proof of deception or cheating.
          Neurodivergence, vision impairment, camera position and cultural differences in eye contact can all change the
          results. A human reviewer must make any decision. Every participant must be informed and agree before
          monitoring starts.
        </p>
      </section>

      <section className="panel p-4" aria-labelledby="privacy">
        <h2 id="privacy" className="font-display text-2xl text-phosphor glow">
          PRIVACY
        </h2>
        <p className="mt-2 text-sm leading-relaxed">
          Video and eye-tracking analysis run entirely in your browser. Nothing is uploaded. Speech analysis is optional
          and off by default. If you enable it, Chrome/Edge send microphone audio to their own speech service for
          transcription.
        </p>
      </section>

      <div className="flex flex-wrap gap-3">
        <button className="btn px-5 py-2.5 text-base" onClick={onBegin}>
          Begin setup
        </button>
        <button className="btn px-5 py-2.5 text-base" onClick={onDemo}>
          Try demo mode
        </button>
      </div>
      <p className="text-xs text-ink/80">
        Demo mode plays a scripted, simulated subject. It needs no camera or microphone. Best used in Chrome or Edge on
        desktop.
      </p>
    </main>
  );
}
