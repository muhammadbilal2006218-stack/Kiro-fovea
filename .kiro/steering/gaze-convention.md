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
- The app applies no flip today: frames are analysed as the browser delivers them. A raw webcam frame is unmirrored (`false`). For a shared window it depends on what is shared (a remote participant's tile is normally unmirrored, a self-view often is mirrored), so the right value has to come from the user or the source, not from the code guessing.

## Status: not applied yet

**The values the app produces today are still in the camera convention.** `gx` (iris position), `ah` (combined horizontal angle) and `yaw` are positive toward the **right of the image**, which is the **subject's left**. `src/cv/gazeConvention.ts` defines and tests the convention, and **nothing calls it yet**. A follow-up has to apply the adapter at one boundary and update the consumers (detectors, demo, drawing, report) together. Until then, treat `gx`, `ah` and `yaw` as camera values.

What already follows the subject view: the `direction` labels produced by `classifyGaze`, `sideOf` and `describeGaze` in `src/evidence/gazeLog.ts` (`ah > 0` is reported as the subject's left), and the "subject's left / right" wording and plot orientation in the PDF. They assume an **unmirrored** frame and have no `frameMirrored` argument, so they would be reversed for a mirrored one. The tests in `src/cv/gazeConvention.test.ts` pin both facts.

## Rules for future changes

1. Convert once, at a boundary, with the adapter. Do not add ad-hoc `-x` flips next to the drawing or detector code.
2. When a new field holds a horizontal gaze or yaw value, say in its doc comment which view it is in.
3. Do not mix views in one array, one chart or one comparison.
4. Never flip pitch or any vertical value.
5. Do not default or guess `frameMirrored`.

## Known issue (unverified): reading direction may be mirrored

`src/detectors/reading.ts:35` only counts a line-reading cycle when a slow drift of `ah` **rises** and is followed by a fast return that **falls** (`drift.dir !== 1 || back.dir !== -1` is skipped). `ah` is in the camera convention, so a rise means the gaze moving toward the right of the image, which is the subject's **left**.

A person reading left-to-right text moves their gaze slowly toward **their right** and snaps back to the left. In camera convention that is `ah` falling slowly and rising fast, the mirror image of what the detector looks for. If that reasoning holds, live left-to-right reading would be missed, and right-to-left reading would be matched. The demo does not show it because its synthetic gaze was written in the same convention as the detector.

**This is not verified.** It comes from reading the code. It has not been tried with a real person or a recorded session, and it has not been changed. It needs its own task: record a real session reading a paragraph left to right, look at the `ah` trace (the sawtooth direction on the gaze trace panel), and only then decide whether the detector, the data or neither should change. Do not fix it as a side effect of the convention work.

## Review of the CV branch and the frontend labels

State reviewed: `origin/feat/cv` at `a03897a` and `frontend/polish` at `dffd6a2`. Nothing here has been checked on a real camera.

### What the CV branch does

- `gaze.x = -ah` and `gaze.y = av` (`src/cv/adapt/observation.ts` on `feat/cv`). `x > 0` is the subject's own right. It is documented in `docs/PR-cv-engine.md` ("Contract meaning change") and `.kiro/specs/cv-engine/design.md`, and the PR asks the frontend developer to approve that meaning.
- It negates inline and assumes an unmirrored camera. It has no `frameMirrored` argument, and it does not import `src/cv/gazeConvention.ts`. Nothing imports that file.
- `ah` itself stays in camera convention. `App.tsx` still uses the tracker directly, so the app's `gx` and `ah` are unchanged until the facade swap, which `docs/FACADE-SWAP-PLAN.md` puts after the demo.
- The sign is derived from the code and is not checked on a real camera. The harness "Raw sign test" row is meant to confirm it.

### The two `direction` vocabularies agree on sign but not on meaning

| | CV `gaze.direction` | Frontend `GazeDirection` (`src/evidence/gazeLog.ts`) |
|---|---|---|
| Values | left, right, up, down, center, unknown | left, right, up, down, center, away |
| `center` | everywhere inside the off-screen limits (14 deg sideways, 12 deg up or down, or 3 times the subject's own spread if larger) | only a narrow zone (5 deg, 4 deg, or 1.5 times the spread) |
| `left`, `right`, `up`, `down` | beyond the off-screen limits, toward that side | inside the away limits and outside the center zone |
| Beyond the limits | the same four names | `away` |

So a CV `left` is the frontend's away-to-the-left, and a frontend `left` is a CV `center`. Do not feed one into the other. The PDF bins are computed from the logged angles with the frontend rules.

### Frontend labels, by convention

- **Side words, subject's own view, assuming an unmirrored frame** (none takes a `frameMirrored` argument): the PDF direction bins LEFT, RIGHT, UP and DOWN, the statement that left and right are the subject's own, the plot labels SUBJECT'S LEFT and SUBJECT'S RIGHT, and the caption "toward the subject's left" or "right". No UI label names a side.
- **Raw horizontal values in camera convention, with no sign legend:** `GAZE X` and `GAZE Y` in `TelemetryPanel` (`gx`, `gy`), the gaze trace in `EkgTrace` (`ah`) and the pupil offset in `IrisScope` (`gx`). They stay in camera convention until the facade swap.
- **Drawn on the picture, so image space on purpose:** the overlay vectors and the close-up arrow. In the PDF the arrow follows the picture while the caption is in the subject's view, so on an unmirrored webcam a gaze "toward the subject's left" points to the RIGHT of the picture.

### Open items

1. **Where `gazeConvention.ts` lives.** `.kiro/steering/cv-module-boundaries.md` (on `feat/cv`) says the frontend may import only `src/cv/index.ts`, and that `src/cv` must not import `evidence`. The file is not exported from `index.ts`, and its test imports `../evidence/gazeLog`, which that rule forbids. Options: the CV developer exports it and uses it in `observation.ts`, or it moves to a frontend-owned folder with a test that checks it agrees with `observation.ts`, or it is removed.
2. **`frameMirrored`.** Needs a source: a webcam is `false`, and for a shared window it cannot be known from the pixels.
3. **`direction` meaning.** See the table above.
4. **Reading direction.** See the known issue above. `docs/PR-cv-engine.md` raises the same suspicion independently. It is still not measured.