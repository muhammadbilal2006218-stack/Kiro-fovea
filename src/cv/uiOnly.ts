// UI-ONLY. Not part of the public contract (src/cv/types) and not part of FoveaEngine.
//
// The existing overlay, iris scope, EKG trace and evidence photos draw from the raw tracker and
// fusion objects. onFrame hands them over once per processed frame so the UI does not need its own
// copy of the pipeline. Everything here is raw internal data: it uses the fusion engine's own alert
// names, carries no neutral explanation or limitations text, and must NOT be shown as a finding.
// Findings come from onEvent().
//
// The claims test does not treat this payload as product claims. See claims.test.ts.
import type { AlertEvent, EngineState } from '../fusion/engine';
import type { TrackOutput } from '../tracking/tracker';
import type { FoveaEngine } from './types';

export interface UiFrame {
  track: TrackOutput;
  engine: EngineState;
  /** Set only on the frame where the fusion alert gate let an alert through. */
  alert: AlertEvent | null;
}

export interface UiFrameSource {
  /** UI-only. Returns an unsubscribe function. Subscriptions survive stop() and start(). */
  onFrame(cb: (f: UiFrame) => void): () => void;
}

/** What createEngine() returns: the public contract plus the UI-only frame subscription. */
export type CvUiEngine = FoveaEngine & UiFrameSource;
