/**
 * Gaze coordinate convention: the SUBJECT'S OWN VIEW.
 *
 *   x > 0  the subject is looking to THEIR right
 *   x < 0  the subject is looking to THEIR left
 *   x ~ 0  looking straight ahead
 *
 * A camera that faces the subject sees them as in a mirror: the subject's right is on the LEFT of an unmirrored
 * camera image. So the camera/image convention (x > 0 = toward the right of the image) is the opposite of the
 * subject-view convention for an unmirrored frame. Do not mix the two. Write `imageX` or `subjectX` in names
 * wherever the difference matters.
 *
 *   frame                                         subject looks to their right   toSubjectX
 *   unmirrored (raw webcam frame, no flip)        image x < 0                    -imageX  (> 0)
 *   mirrored (selfie view, flipped horizontally)  image x > 0                    +imageX  (> 0)
 *
 * Mirroring is never guessed. `frameMirrored` is an explicit argument with no default, and a non-boolean value
 * throws, so a caller cannot get a silent assumption by leaving it out. The app applies no flip today: it
 * analyses the frames exactly as the browser delivers them (unmirrored for a webcam). A shared window can be
 * either, depending on what is being shared, and that cannot be detected from the pixels.
 *
 * Head yaw (rotation about the vertical axis) is horizontal, so it flips exactly like x. Head pitch is vertical
 * and is never flipped: mirroring a frame left to right does not change up and down. Vertical values keep the
 * existing convention in both views: positive is down.
 *
 * STATUS: this module only defines and tests the convention. The values the tracker produces today (`gx`, `ah`,
 * `yaw`) are still in the camera convention (positive = toward the right of the image = the subject's left),
 * and nothing calls these functions yet. See .kiro/steering/gaze-convention.md.
 *
 * Pure functions. No imports, no DOM, no clocks.
 */

export type HorizontalDirection = 'left' | 'right' | 'center';

/**
 * Starting dead zone for a normalized horizontal gaze value (the -1..1 scale of `gx`). Values with a smaller
 * magnitude count as "center". It is not valid for degrees: for `ah` or yaw pass a dead zone in degrees.
 */
export const DEFAULT_DEAD_ZONE_NORMALIZED = 0.05;

function assertMirrored(frameMirrored: boolean, who: string): void {
  if (typeof frameMirrored !== 'boolean') {
    throw new TypeError(`${who}: frameMirrored must be true or false (it is never assumed), got ${String(frameMirrored)}`);
  }
}

/** Negate unless mirrored, and never return -0, so 0 stays 0 in comparisons and in saved data. */
function flip(value: number, frameMirrored: boolean): number {
  const v = frameMirrored ? value : -value;
  return v === 0 ? 0 : v;
}

/**
 * Convert a horizontal value measured in IMAGE space (positive = toward the right of the image) to the subject's
 * own view (positive = the subject's right).
 *
 * @param imageX        horizontal gaze in image space, in any unit (normalized or degrees)
 * @param frameMirrored true if the frame was flipped horizontally before analysis (selfie view), false if it is
 *                      the raw camera frame. Required.
 * @returns the same quantity and unit, in the subject's view. NaN is passed through.
 */
export function toSubjectX(imageX: number, frameMirrored: boolean): number {
  assertMirrored(frameMirrored, 'toSubjectX');
  return flip(imageX, frameMirrored);
}

/**
 * Convert horizontal head yaw measured in image space to the subject's view. The same flip as `toSubjectX`:
 * yaw is horizontal. Positive = the head is turned toward the subject's right.
 */
export function toSubjectYaw(imageYaw: number, frameMirrored: boolean): number {
  assertMirrored(frameMirrored, 'toSubjectYaw');
  return flip(imageYaw, frameMirrored);
}

/**
 * Vertical head pitch (and vertical gaze) is the same in both views and is never flipped: positive is down.
 * This identity function exists so the rule is explicit at the call site and covered by a test.
 */
export function toSubjectPitch(pitch: number): number {
  return pitch;
}

/**
 * Direction of a horizontal gaze value already in the subject's view (see `toSubjectX`).
 * 'right' means the subject's right, 'left' the subject's left. A value no larger in magnitude than `deadZone`
 * is 'center'.
 *
 * @param subjectX gaze in the subject's view. Must be a finite number.
 * @param deadZone half-width of the "center" band, in the same unit as `subjectX`. Must be 0 or more.
 *                 `DEFAULT_DEAD_ZONE_NORMALIZED` is the starting value for the normalized -1..1 scale.
 * @throws RangeError for a non-finite `subjectX` or an invalid `deadZone`, so bad data is not reported as "center".
 */
export function horizontalDirection(subjectX: number, deadZone: number): HorizontalDirection {
  if (!Number.isFinite(subjectX)) throw new RangeError(`horizontalDirection: subjectX must be finite, got ${subjectX}`);
  if (!(deadZone >= 0) || !Number.isFinite(deadZone)) {
    throw new RangeError(`horizontalDirection: deadZone must be a finite number of 0 or more, got ${deadZone}`);
  }
  if (subjectX > deadZone) return 'right';
  if (subjectX < -deadZone) return 'left';
  return 'center';
}
