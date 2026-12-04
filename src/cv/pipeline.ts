import type { LoopStats } from '../capture/frameLoop';
import type { EngineState, AlertEvent } from '../fusion/engine';
import type { Delegate } from '../tracking/modelLoader';
import type { TrackOutput } from '../tracking/tracker';
import { sessionTime } from './clock';
import { EventAdapter } from './adapt/events';
import { toObservation } from './adapt/observation';
import { SummaryAggregator } from './adapt/summary';
import type { CvEventUpdate, FrameObservation, SessionSummary } from './types';

export interface FrameInput {
  track: TrackOutput;
  /** Latest fusion engine state, or null if none was produced. */
  engine: EngineState | null;
  /** Alerts the fusion engine raised since the previous frame. */
  alerts: AlertEvent[];
  /** performance.now() for this frame. */
  clockMs: number;
  loop: LoopStats | null;
  delegate: Delegate | null;
}

export interface PipelineOptions {
  originMs: number;
  simulated: boolean;
}

export interface PipelineResult {
  observation: FrameObservation;
  updates: CvEventUpdate[];
}

/**
 * The shared adapter chain. The mock engine and the real facade both feed it,
 * so they produce output through one code path.
 */
export class CvPipeline {
  private events: EventAdapter;
  private summary: SummaryAggregator;

  constructor(private opts: PipelineOptions) {
    this.events = new EventAdapter(opts.originMs);
    this.summary = new SummaryAggregator(opts.simulated);
  }

  push(i: FrameInput): PipelineResult {
    const updates = this.events.update({
      timestampMs: sessionTime(i.clockMs, this.opts.originMs),
      status: i.track.status,
      faceCount: i.track.faceBoxes.length,
      engine: i.engine,
      alerts: i.alerts,
    });
    const observation = toObservation(i.track, {
      clockMs: i.clockMs,
      originMs: this.opts.originMs,
      simulated: this.opts.simulated,
      loop: i.loop,
      delegate: i.delegate,
      activeEventIds: this.events.activeIds(),
    });
    for (const u of updates) this.summary.onEvent(u);
    this.summary.add(observation);
    return { observation, updates };
  }

  /** Ends all ongoing events (pause, stop, device loss). */
  closeOpenEvents(clockMs: number): CvEventUpdate[] {
    const updates = this.events.closeAll(sessionTime(clockMs, this.opts.originMs));
    for (const u of updates) this.summary.onEvent(u);
    return updates;
  }

  /** The next observation starts a new active interval. */
  markGap(): void {
    this.summary.markGap();
  }

  getSummary(): SessionSummary {
    return this.summary.snapshot();
  }
}
