// The only file in src/cv that names the fusion engine's internal alert types.
// Everything the facade exposes uses the neutral names from the contract.
import type { AlertType, EngineState } from '../../fusion/engine';
import type { GatedEventType } from '../types';

const TO_NEUTRAL: Record<AlertType, GatedEventType> = {
  AI_DETECTED: 'possible_off_screen_reading',
  FALSE: 'unusual_movement_pattern',
};

const FROM_NEUTRAL: Record<GatedEventType, AlertType> = {
  possible_off_screen_reading: 'AI_DETECTED',
  unusual_movement_pattern: 'FALSE',
};

export const GATED_EVENT_TYPES: readonly GatedEventType[] = ['possible_off_screen_reading', 'unusual_movement_pattern'];

export const neutralTypeOf = (t: AlertType): GatedEventType => TO_NEUTRAL[t];
export const alertTypeOf = (t: GatedEventType): AlertType => FROM_NEUTRAL[t];

/** Whether the fusion engine still reports the sustained condition behind this event type. */
export function isSustained(type: GatedEventType, e: EngineState): boolean {
  return type === 'possible_off_screen_reading' ? e.aiActive : e.falseActive;
}
