# Evidence Capture: Design

## Modules (`src/evidence`)

- `annotate.ts`: draws the frame (a video element, or the demo canvas) to a detached canvas at <= 640 px wide, overlays gaze vectors and iris rings in `crimson`, writes a timestamp + confidence footer, returns a JPEG Blob (quality 0.8).
- `store.ts`: in-memory store plus IndexedDB (`fovea-session` DB, stores `events`, `timeline`). API: `addEvent`, `listEvents`, `addTimelinePoint`, `wipe`. Enforces the 50-image cap.
- `types.ts`:

```ts
interface EvidenceEvent { id: string; type: 'AI_DETECTED'|'FALSE'; tMs: number; confidence: number;
  signals: {id: string; value: number; points: number}[]; transcript?: string;
  image?: Blob; contradiction?: [string, string]; }
interface TimelinePoint { tMs: number; confidence: number; }
```

- `explain.ts` (pure): maps contributing signals to plain-English sentences, shared with the report. `explainReasons` tags each line with its signal and strength, `explain` returns the texts in the same order, and `primaryReason` returns the line behind the strongest signal (ties go to the earlier line, the manual-scenario note is never chosen) for the short caption. The line-reading sentence names no direction and uses "at least once" for one cycle and "at least N times" for more, with N recovered from the rhythm value and the detector's full-score cycle count.

## Eye evidence modules

- `eyeBox.ts` (pure): `eyeCropBox(landmarks, frameW, frameH, padding)` returns `{x,y,w,h}` in whole pixels or null. It takes the bounding box of the contour and iris-ring landmarks of both eyes (indices from `tracking/landmarks.ts`, read-only), adds `padding` times the box width on each side, grows a box flatter than `MIN_ASPECT` (0.35) vertically, then clamps to the frame. Null for missing or short landmarks, non-finite values, a frame under 1 px, a box under 1 px wide, or a clamped crop under `MIN_CROP_PX` (8).
- `eyeCrop.ts` (canvas): `captureEyeCloseup(frame, landmarks, sample)` draws the crop from the full-resolution video or demo canvas, scaled to 480 px wide (at most 8x), with `crimson` iris rings and a gaze arrow from `sample.ah` and `sample.av`. `captureTinyEye` makes the 160 px strip crop. Both read the frame before their first `await`, so call them in the same tick as `annotateFrame`. Both resolve to null on failure.
- `strip.ts`: pure helpers `pushRing`, `pickBefore`, `shouldCapture`, and the `StripRing` class (the ring, the "during" crop, the "after" timers, `clear()`). Constants: interval 2000 ms, ring 5, before count 2, before age 1 to 6 s, after offsets 2 s and 4 s, stale frame 500 ms.
- `gazeLog.ts`: `GazePoint`, the 5 Hz interval, the 4 hour cap (72,000 points), `classifyGaze`, `sideOf` and `describeGaze`. `away` uses `isOffScreen(ah, av, null)` from `detectors/dwell` (read-only), which is the same test that produced the calibration `eyeContactRatio`. The other bins are reporting bins only: a center zone of `max(5 deg, 1.5 x the subject's own spread)` horizontally and `max(4 deg, 1.5 x spread)` vertically (never larger than the away limits), then the dominant axis picks left, right, up or down.
- Sign convention. The target convention is the subject's own view (x > 0 is the subject's right), defined in `src/cv/gazeConvention.ts` and recorded in `.kiro/steering/gaze-convention.md`. **The existing `gx`, `ah` and `yaw` values are still in the camera convention until a follow-up applies that adapter**: `ah > 0` is toward the right of the camera image, which is the subject's left, and the frame is not mirrored (no flip is applied anywhere). Only the `direction` labels (`sideOf`, `classifyGaze`, `describeGaze`) and the PDF's "subject's left / right" wording are already in the subject's view, and they assume an unmirrored frame. `av > 0` is downward in both conventions and is never flipped. The sign of the head-pose part of `ah` and `av` has been reasoned against MediaPipe's documented coordinate space but not checked on a real face.
- `store.ts` adds a `gaze` object store (database version 2, created only if missing so a version 1 session survives), `addGazePoint` (flushed every 100 points), `noteBaseline` (kept in the session metadata), and `attachStripFrame` for the late "after" crops.
- `types.ts`: `EvidenceEvent` gains optional `eyeImage`, `eyeImageSize`, `strip` and `gaze`. Optional, so a session stored before this feature still loads.
- `App.tsx` wiring only: an `observe()` helper called from both frame loops (latest frame, baseline, gaze log, strip ring, never throws), and `captureEvidence` starting the photo, close-up and "during" grabs in one tick.

## Decisions

- Images stored as Blobs, not data URLs, to reduce memory.
- IndexedDB writes are async and non-blocking for the frame loop.
- Wipe requires a confirm dialog.
## Integrity and audit
- `auditLog.ts` (pure): `AuditLog` with `add`, `load`, `clear`, `entries`; `trimAuditEntries` keeps 500 entries and drops the oldest non-alert entries first; `summarizeAudit` gives counts and first and last entry.
- `integrity.ts`: `canonicalJson` (sorted keys, no whitespace, throws on non-plain objects so a Blob cannot hash as `{}`), `sha256Hex` over an injectable digest function, `buildChain`, `buildRecord`, `buildIntegrity`, `verifyRecord`, `buildSidecar`.
- Chain: genesis = case ID. Link = SHA-256(previous + canonicalJson({event metadata without blobs, image hashes})). Events are sorted by time, then id. Session record hash = SHA-256(last link + canonicalJson(record)), so a session with no events still has one.
- The record stores the audit `lastSeq`, entries and hash. Re-check compares only entries up to `lastSeq`, so entries added after the report (previewed, downloaded) do not raise a false difference.
- `store.ts` moves to IndexedDB version 2 and adds an `audit` store (key `seq`). The upgrade creates only missing stores. `wipe()` clears it. Events and audit entries are logged from `addEvent`.
- The final PDF hash is computed from the exported bytes after the build and is never written into the PDF.
- Decision: the audit log shares the events database (one wipe, one upgrade path). Merging with branches that also bump the database version needs the version numbers reconciled.
