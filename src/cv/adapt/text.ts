import type { CvEventType } from '../types';

/** Plain-language description of what was observed. Static: numbers live in `measurements`. */
export const EXPLANATION: Record<CvEventType, string> = {
  possible_off_screen_reading:
    'Gaze movement over several seconds followed a pattern consistent with possible reading of material away from the camera.',
  unusual_movement_pattern:
    'A possible unusual movement pattern: a combination of gaze, blink or speech-timing indicators departed from this subject\u2019s own baseline and stayed that way for several seconds.',
  face_not_detected: 'No face was found in the camera frame for longer than the tracker\u2019s no-subject limit.',
  multiple_faces: 'More than one face was visible in the camera frame.',
};

const GAZE_LIMITS =
  'Gaze is estimated from one webcam and compared with this subject\u2019s own 10-second baseline. People look away to think, recall or read material they are allowed to use. Camera position, glasses, vision differences and neurodivergence affect the result. This is an observation for a human reviewer, not evidence of intent.';

/** Fixed limitations statement per event type. */
export const LIMITATIONS: Record<CvEventType, string> = {
  possible_off_screen_reading: GAZE_LIMITS,
  unusual_movement_pattern: GAZE_LIMITS,
  face_not_detected:
    'Leaving the frame, covering the camera, poor lighting or a moved camera all cause this. It says nothing about intent.',
  multiple_faces:
    'A person in the background, a poster or a reflection can be detected as a face. The tracker follows one face at a time.',
};
