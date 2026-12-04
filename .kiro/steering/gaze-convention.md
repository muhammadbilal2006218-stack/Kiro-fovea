# Gaze convention: the subject's own view

## The rule

Horizontal gaze is expressed in the **subject's own view**:

- `x > 0`: the subject is looking to **their** right.
- `x < 0`: the subject is looking to **their** left.
- `x ~ 0`: straight ahead.

The same applies to horizontal head yaw and to direction labels (`left`, `right`, `center`). Vertical values are the same in every view: positive is down, and they are never flipped.

## Camera view is not subject view

A camera that faces the subject sees them as in a mirror. In an **unmirrored** camera frame the subject's right is on the **left** of the image, so the camera convention (`x > 0` means toward the right of the image) is the opposite of the subject convention. Do not mix the two. Where it matters, name the variable `imageX` or `subjectX`.

| Frame | Subject looks to their right | `toSubjectX` |
|---|---|---|
| Unmirrored (the raw webcam frame, no flip) | image `x < 0` | `-imageX`, so `> 0` |
| Mirrored (selfie view, flipped left to right) | image `x > 0` | `+imageX`, so `> 0` |

## Mirroring is explicit

`src/cv/gazeConvention.ts` is the one place the conversion is defined.

- `toSubjectX(imageX, frameMirrored)` and `toSubjectYaw(imageYaw, frameMirrored)` flip unless the frame is mirrored.
- `toSubjectPitch(pitch)` does nothing on purpose. Pitch is vertical and is never flipped.
- `horizontalDirection(subjectX, deadZone)` returns `'left' | 'right' | 'center'` from a value that is already in subject view. `DEFAULT_DEAD_ZONE_NORMALIZED` (0.05) is a starting value for the -1..1 scale only. For degrees, pass a dead zone in degrees.
- `frameMirrored` has **no default** and is **never auto-detected**. A missing or non-boolean value throws. Nothing in the pixels tells a mirrored frame from an unmirrored one.
- The app does not flip pixels. It analyses frames as delivered, and normalizes horizontal values in `Tracker` when the user marks a source as mirrored. The same explicit setting is available for webcam and shared-video sources. A raw webcam is normally unmirrored (`false`); a shared self-view or virtual-camera scene may be mirrored, and the app never guesses from pixels or device names.

## Status: normalized image convention is applied

The production tracker normalizes mirrored source values in `src/tracking/tracker.ts`, using the explicit source setting. After that boundary, `gx`, `ah` and `yaw` use one **unmirrored image convention**: positive points toward image right, which is the subject's left. Detectors, evidence and reports consume that normalized convention. UI direction words convert it to the subject's own left/right; picture arrows convert back to source-image direction when the source was mirrored.

The pure helpers in `src/cv/gazeConvention.ts` define conversion from image convention to subject convention for the CV facade contract. The facade remains experimental and is not wired into `App.tsx`; it now passes the explicit mirroring choice into its tracker before processing.

## Rules for future changes

1. Convert once, at a boundary, with the adapter. Do not add ad-hoc `-x` flips next to the drawing or detector code.
2. When a new field holds a horizontal gaze or yaw value, say in its doc comment which view it is in.
3. Do not mix views in one array, one chart or one comparison.
4. Never flip pitch or any vertical value.
5. Never infer mirroring from pixels or a device name. The UI starts from the ordinary unmirrored assumption (`false`) and must expose an explicit override before processing mirrored sources.

## Known issue (unverified): reading direction may be mirrored

`src/detectors/reading.ts:35` only counts a line-reading cycle when a slow drift of `ah` **rises** and is followed by a fast return that **falls** (`drift.dir !== 1 || back.dir !== -1` is skipped). `ah` is in the camera convention, so a rise means the gaze moving toward the right of the image, which is the subject's **left**.

A person reading left-to-right text moves their gaze slowly toward **their right** and snaps back to the left. In camera convention that is `ah` falling slowly and rising fast, the mirror image of what the detector looks for. If that reasoning holds, live left-to-right reading would be missed, and right-to-left reading would be matched. The demo does not show it because its synthetic gaze was written in the same convention as the detector.

**This is not verified.** It comes from reading the code. It has not been tried with a real person or a recorded session, and it has not been changed. It needs its own task: record a real session reading a paragraph left to right, look at the `ah` trace (the sawtooth direction on the gaze trace panel), and only then decide whether the detector, the data or neither should change. Do not fix it as a side effect of the convention work.

## Review of the CV branch and the frontend labels

State reviewed: `origin/feat/cv` at `a03897a` and `frontend/polish` at `dffd6a2`. Nothing here has been checked on a real camera.

### What the CV branch does

- `gaze.x = -ah` and `gaze.y = av` (`src/cv/adapt/observation.ts`). `x > 0` is the subject's own right. The facade now accepts `frameMirrored`, configures the tracker at start/restart, and receives `ah` normalized to the common unmirrored image convention before this subject-view conversion.
- `App.tsx` still uses the tracker directly; the facade remains dormant until the separately documented swap. Both paths use the same explicit source-mirroring choice.
- The sign is derived from code and deterministic tests, but still needs confirmation on a real camera. The harness "Raw sign test" row is meant to confirm it.

### The two `direction` vocabularies agree on sign but not on meaning

| | CV `gaze.direction` | Frontend `GazeDirection` (`src/evidence/gazeLog.ts`) |
|---|---|---|
| Values | left, right, up, down, center, unknown | left, right, up, down, center, away |
| `center` | everywhere inside the off-screen limits (14 deg sideways, 12 deg up or down, or 3 times the subject's own spread if larger) | only a narrow zone (5 deg, 4 deg, or 1.5 times the spread) |
| `left`, `right`, `up`, `down` | beyond the off-screen limits, toward that side | inside the away limits and outside the center zone |
| Beyond the limits | the same four names | `away` |

So a CV `left` is the frontend's away-to-the-left, and a frontend `left` is a CV `center`. Do not feed one into the other. The PDF bins are computed from the logged angles with the frontend rules.

### Frontend labels, by convention

- **Side words, subject's own view:** the tracker first normalizes mirrored sources into the common unmirrored image convention. The PDF direction bins, subject-left/right plot labels and evidence captions then apply the established subject-view wording.
- **Raw horizontal values in normalized image convention:** `GAZE X`/`GAZE Y`, the gaze trace and detector samples use the normalized unmirrored image convention. Iris Scope and picture arrows convert back to source-image direction when displaying mirrored pixels.
- **Drawn on the picture, so image space on purpose:** the overlay vectors and the close-up arrow. In the PDF the arrow follows the picture while the caption is in the subject's view, so on an unmirrored webcam a gaze "toward the subject's left" points to the RIGHT of the picture.

### Open items

1. **Facade status.** The CV facade exists and is tested but remains experimental; `App.tsx` still uses direct capture/tracking/fusion wiring until the swap plan is separately validated.
2. **`frameMirrored`.** The UI exposes one explicit setting for webcam and shared-video pixels. The facade carries the same setting into `Tracker`; it is never inferred from pixels or device names.
3. **`direction` meaning.** See the table above; the CV and evidence direction vocabularies remain distinct.
4. **Reading direction.** See the known issue above. It is still not measured.