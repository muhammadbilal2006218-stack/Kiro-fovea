// The one place UI components import shared data types from.
// Types only: nothing here runs, and no wiring lives here. Where each type is defined stays unchanged.
// What the UI reads from each type is documented in .kiro/specs/frontend-contract/design.md.

// Per-frame tracking output (the main contract with the CV side).
export type { TrackOutput, Telemetry, TrackStatus } from '../tracking/tracker';
export type { GazeSample, Baseline, SignalValues, Category } from '../detectors/types';

// Engine output and alerts.
export type { EngineState, AlertEvent, AlertType } from '../fusion/engine';
export type { Band, WeightedId } from '../fusion/fuse';

// Capture, model and speech status shown in the UI.
export type { LoopStats } from '../capture/frameLoop';
export type { Compat } from '../capture/compat';
export type { CaptureSession, SourceKind, PermState } from '../capture/sources';
export type { Delegate } from '../tracking/modelLoader';
export type { Contradiction } from '../detectors/claims';
export type { BadKind, Quality } from '../capture/frameQuality';
export type { EvidenceEvent, TimelinePoint } from '../evidence/types';
export type { SpeechStatus } from '../speech/recognizer';
