import { describe, expect, it } from 'vitest';
// Read-only imports: they show what the tracker and the direction labels produce today, in the camera convention.
import { classifyGaze, sideOf } from '../evidence/gazeLog';
import { combinedGaze, headPose } from '../tracking/features';
import {
  DEFAULT_DEAD_ZONE_NORMALIZED as DZ,
  horizontalDirection,
  toSubjectPitch,
  toSubjectX,
  toSubjectYaw,
} from './gazeConvention';

const UNMIRRORED = false; // the raw camera frame, as the browser delivers it
const MIRRORED = true; // a selfie view, flipped horizontally

describe('toSubjectX: unmirrored camera frame (subject_x = -image_x)', () => {
  it('subject looking to THEIR right (x > 0): they appear on the image left, so image x is negative', () => {
    const x = toSubjectX(-0.5, UNMIRRORED);
    expect(x).toBe(0.5);
    expect(x).toBeGreaterThan(0);
    expect(horizontalDirection(x, DZ)).toBe('right');
  });

  it('subject looking to THEIR left (x < 0): image x is positive', () => {
    const x = toSubjectX(0.5, UNMIRRORED);
    expect(x).toBe(-0.5);
    expect(x).toBeLessThan(0);
    expect(horizontalDirection(x, DZ)).toBe('left');
  });

  it('centered (x ~ 0): zero stays exactly zero, never -0, and a small offset is center', () => {
    expect(Object.is(toSubjectX(0, UNMIRRORED), 0)).toBe(true);
    expect(Object.is(toSubjectX(-0, UNMIRRORED), 0)).toBe(true);
    for (const image of [-0.01, 0.01]) {
      const x = toSubjectX(image, UNMIRRORED);
      expect(x).toBeCloseTo(0, 1);
      expect(horizontalDirection(x, DZ)).toBe('center');
    }
  });

  it('keeps the unit: degrees in, degrees out', () => {
    expect(toSubjectX(-12, UNMIRRORED)).toBe(12);
    expect(toSubjectX(30, UNMIRRORED)).toBe(-30);
  });
});

describe('toSubjectX: mirrored (selfie) frame (subject_x = +image_x)', () => {
  it('subject looking to THEIR right (x > 0): they appear toward the image right, and nothing is flipped', () => {
    const x = toSubjectX(0.5, MIRRORED);
    expect(x).toBe(0.5);
    expect(horizontalDirection(x, DZ)).toBe('right');
  });

  it('subject looking to THEIR left (x < 0)', () => {
    const x = toSubjectX(-0.5, MIRRORED);
    expect(x).toBe(-0.5);
    expect(horizontalDirection(x, DZ)).toBe('left');
  });

  it('centered (x ~ 0): zero stays exactly zero, and a small offset is center', () => {
    expect(Object.is(toSubjectX(0, MIRRORED), 0)).toBe(true);
    expect(Object.is(toSubjectX(-0, MIRRORED), 0)).toBe(true);
    expect(horizontalDirection(toSubjectX(0.01, MIRRORED), DZ)).toBe('center');
    expect(horizontalDirection(toSubjectX(-0.01, MIRRORED), DZ)).toBe('center');
  });

  it('is the opposite of the unmirrored result for the same image x, for every non-zero value', () => {
    for (const image of [-30, -0.5, -0.01, 0.01, 0.5, 30]) {
      expect(toSubjectX(image, MIRRORED)).toBe(-toSubjectX(image, UNMIRRORED));
    }
  });

  it('gives one answer for one real gaze: the unmirrored frame and its mirrored copy agree', () => {
    // The subject looks to their right. The raw frame shows the iris toward image-left (-0.5). The same frame,
    // flipped, shows it toward image-right (+0.5). Both must give the same subject x.
    expect(toSubjectX(-0.5, UNMIRRORED)).toBe(toSubjectX(0.5, MIRRORED));
    expect(toSubjectX(0.5, UNMIRRORED)).toBe(toSubjectX(-0.5, MIRRORED));
    expect(toSubjectX(0.5, UNMIRRORED)).toBe(-0.5);
  });

  it('is its own inverse: converting twice with the same flag returns the original', () => {
    for (const mirrored of [false, true]) {
      for (const v of [-20, -0.3, 0.3, 20]) expect(toSubjectX(toSubjectX(v, mirrored), mirrored)).toBe(v);
    }
  });
});

describe('mirroring is explicit, never assumed', () => {
  it('declares no default for frameMirrored (a default would lower the function length)', () => {
    expect(toSubjectX.length).toBe(2);
    expect(toSubjectYaw.length).toBe(2);
  });

  it('throws when frameMirrored is missing or is not a real boolean', () => {
    const bad: unknown[] = [undefined, null, 0, 1, 'true', 'false', {}];
    for (const v of bad) {
      expect(() => toSubjectX(0.5, v as boolean)).toThrow(TypeError);
      expect(() => toSubjectYaw(10, v as boolean)).toThrow(TypeError);
    }
    expect(() => (toSubjectX as (x: number) => number)(0.5)).toThrow(TypeError);
  });

  it('passes NaN through unchanged instead of inventing a value', () => {
    expect(Number.isNaN(toSubjectX(Number.NaN, UNMIRRORED))).toBe(true);
    expect(Number.isNaN(toSubjectX(Number.NaN, MIRRORED))).toBe(true);
  });
});

describe('head yaw flips like x, head pitch never flips', () => {
  it('yaw: turned toward the image right is the subject\'s left in an unmirrored frame, and unchanged in a mirrored one', () => {
    expect(toSubjectYaw(20, UNMIRRORED)).toBe(-20);
    expect(toSubjectYaw(-15, UNMIRRORED)).toBe(15);
    expect(toSubjectYaw(20, MIRRORED)).toBe(20);
    expect(toSubjectYaw(-15, MIRRORED)).toBe(-15);
    expect(Object.is(toSubjectYaw(0, UNMIRRORED), 0)).toBe(true);
  });

  it('yaw and x use the same rule, so a head turn and an eye turn in the same direction stay in the same direction', () => {
    for (const mirrored of [false, true]) {
      expect(Math.sign(toSubjectYaw(10, mirrored))).toBe(Math.sign(toSubjectX(0.4, mirrored)));
      expect(Math.sign(toSubjectYaw(-10, mirrored))).toBe(Math.sign(toSubjectX(-0.4, mirrored)));
    }
  });

  it('pitch: the same in both views, down is positive, and mirroring a frame does not change it', () => {
    for (const pitch of [-12, 0, 8, 25]) expect(toSubjectPitch(pitch)).toBe(pitch);
    // There is no frameMirrored argument to pass.
    expect(toSubjectPitch.length).toBe(1);
  });
});

describe('horizontalDirection', () => {
  it('is right above the dead zone, left below minus the dead zone, and center in between', () => {
    expect(horizontalDirection(0.5, DZ)).toBe('right');
    expect(horizontalDirection(-0.5, DZ)).toBe('left');
    expect(horizontalDirection(0, DZ)).toBe('center');
  });

  it('puts the boundary exactly on the dead zone: at it is center, just beyond it is not', () => {
    expect(horizontalDirection(DZ, DZ)).toBe('center');
    expect(horizontalDirection(-DZ, DZ)).toBe('center');
    expect(horizontalDirection(DZ + 1e-9, DZ)).toBe('right');
    expect(horizontalDirection(-DZ - 1e-9, DZ)).toBe('left');
  });

  it('works in degrees with a dead zone in degrees', () => {
    expect(horizontalDirection(1, 1)).toBe('center');
    expect(horizontalDirection(1.5, 1)).toBe('right');
    expect(horizontalDirection(-1.5, 1)).toBe('left');
  });

  it('with no dead zone, only exactly zero is center', () => {
    expect(horizontalDirection(0, 0)).toBe('center');
    expect(horizontalDirection(1e-12, 0)).toBe('right');
    expect(horizontalDirection(-1e-12, 0)).toBe('left');
  });

  it('has a small starting dead zone for the normalized -1..1 scale', () => {
    expect(DZ).toBeGreaterThan(0);
    expect(DZ).toBeLessThan(0.2);
  });

  it('refuses a value or a dead zone it cannot use, so bad data is not reported as "center"', () => {
    for (const x of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => horizontalDirection(x, DZ)).toThrow(RangeError);
    }
    for (const dz of [-0.01, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => horizontalDirection(0.2, dz)).toThrow(RangeError);
    }
  });
});

describe('what the app produces today is still in the camera convention', () => {
  const base = { gazeSpreadH: 2, gazeSpreadV: 2 };
  const rotY = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
  };

  it('an iris toward the image right gives ah > 0, which the adapter reads as the subject looking LEFT', () => {
    const { ah } = combinedGaze({ x: 1, y: 0 }, { yaw: 0, pitch: 0 });
    expect(ah).toBeGreaterThan(0); // camera convention: positive is image right
    expect(horizontalDirection(toSubjectX(ah, UNMIRRORED), 1)).toBe('left');
    // If the frame had been mirrored, the same number would have meant the subject's right.
    expect(horizontalDirection(toSubjectX(ah, MIRRORED), 1)).toBe('right');
  });

  it('a head turned toward the image right gives yaw > 0, which the adapter reads as the subject\'s left', () => {
    const { yaw } = headPose(rotY(20));
    expect(yaw).toBeCloseTo(20, 3); // camera convention
    expect(toSubjectYaw(yaw, UNMIRRORED)).toBeCloseTo(-20, 3);
    expect(toSubjectYaw(yaw, MIRRORED)).toBeCloseTo(20, 3);
  });

  it('the existing direction labels already follow the subject view, for an unmirrored frame', () => {
    for (const ah of [-30, -8, 8, 30]) {
      expect(sideOf(ah, 0, base)).toBe(horizontalDirection(toSubjectX(ah, UNMIRRORED), 1));
    }
    expect(classifyGaze(8, 0, base)).toBe('left'); // ah > 0: toward the image right, the subject's left
    expect(classifyGaze(-8, 0, base)).toBe('right');
  });

  it('those labels do NOT adapt to a mirrored frame: for one they would be reversed (the gap a follow-up must close)', () => {
    // classifyGaze has no frameMirrored argument and assumes an unmirrored frame. For a mirrored frame the
    // convention gives the opposite side.
    expect(classifyGaze(8, 0, base)).not.toBe(horizontalDirection(toSubjectX(8, MIRRORED), 1));
    expect(classifyGaze(-8, 0, base)).not.toBe(horizontalDirection(toSubjectX(-8, MIRRORED), 1));
  });
});
