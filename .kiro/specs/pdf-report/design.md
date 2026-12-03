# PDF Report: Design

## Modules (`src/report`)

- `observationSummary.ts` (pure): `summarize(timeline, events, sessionMs, bands?) -> ObservationSummary`.
  - `ObservationSummary` holds `flaggedCount`, `aiDetectedCount`, `falseCount`, `sessionMs`, `observedMs`, `bandTimes` (always three entries: NORMAL, SUSPICIOUS, ALERT, each with `ms` and `fraction`) and `signals` (only signals involved in at least one event, most frequent first, each with `eventCount` and `totalPoints`). It has no score field.
  - Band time: for each pair of consecutive timeline points, the interval is attributed to the band of the earlier point's confidence. An interval is capped at `MAX_GAP_MS` (5000 ms), so stopped or paused time is not counted as observed.
  - Bands default to `DEFAULT_BANDS` (yellow 40, red 70, the same edges as the gauge). `bandName` and `bandRangeLabel` are exported for labels.
  - A signal is involved in an event when `contributions[id] >= SIGNAL_MIN_POINTS` (0.5). `SIGNAL_LABEL` holds the display names and is shared with the event pages.
- `gazeSummary.ts` (pure): `shapeGazeData(samples, events, baseline) -> GazeSummary` and `thinPlot(plot, max)`.
  - It reduces the input to about 5 samples per second (keeps a sample when it is at least 199 ms after the last kept one), attributes each interval to the direction of its sample (an interval is capped at 1000 ms, so a pause is not counted), and returns six direction bins (`ms`, `fraction`), `awayMs`, `awayFraction`, `eyeContactRatio` (1 minus the away fraction, null with no data), `baselineEyeContactRatio`, and plot points. A plot point is flagged when it lies from 1.5 s before to 0.5 s after a flagged moment.
  - The direction rules live in `evidence/gazeLog.ts` (`classifyGaze`). "Away" is the same fixed test that produced the calibration ratio, so the two ratios are comparable. `thinPlot` caps the drawn points at 1500 and always keeps flagged ones.
  - Left and right are the subject's own: `ah > 0` is toward the right of the camera image, which is the subject's left. The plot puts the subject's right on the right of the page.
- plotPoint(ah, av, xr, yr, box) and plotAxisLabels(box) in gazeSummary.ts (pure) place the scatter-plot dots and the UP, DOWN, SUBJECT'S LEFT and SUBJECT'S RIGHT labels from one box. v > 0 is down and lands below the centre (PDF y grows downward), h > 0 is the subject's left and lands left of the centre. A test fails if UP and DOWN are swapped.
- 	imelineChart.ts: draws the confidence line, band shading, the 75% line and numbered event markers into a detached canvas and returns a PNG data URL for jsPDF.
- `buildReport.ts`: assembles pages with jsPDF using the dark theme (`void` background, `phosphor` text, `crimson` stamps), embedding event JPEGs. Returns `{ blob, pages }`. The stacked band bar on the summary page is drawn with jsPDF rectangles.
- `ui/ReportPreview.tsx`: modal that renders the Blob in an iframe via an object URL, plus Download. It focuses itself on open, closes on Escape, and returns focus on close. The parent makes the rest of the page inert while it is open.
- `loadReport.ts`: the single place that loads `buildReport.ts` with a dynamic `import()`. `loadReport()` shares one promise between callers and forgets a failed one, so the next call retries. `preloadReport()` calls it and ignores failure.
- Fonts: standard jsPDF monospace (Courier) to stay offline and dependency-free.

## Pages

1. Cover.
2. Session observation summary: flagged moments (with the POSSIBLE AI READING and POSSIBLE INCONSISTENCY split), time in each band (stacked bar plus a duration and percentage per band, and the observed-versus-session time), signals involved, and a note that it is not a score, ranking or verdict.
3. Gaze summary: direction breakdown (left, right, center, up, down, away) as time, percent and a bar; total time away from the camera; the session eye-contact ratio next to the calibration baseline ratio; a scatter plot of `ah` against `av`. Or "No gaze data was recorded in this session."
4. Timeline, with a list of the flagged moments.
5..n. One page per event: the full photo on the left, the eye close-up and its caption (time, confidence, gaze direction, first reason) beside it, then the before / during / after strip when it exists, the privacy note for eye images, then the reasons, signals, contradiction and transcript.
Next to last. Methodology, limitations, disclaimer, responsible-use note.
Last. Privacy and data handling: local processing, opt-in speech that may send audio to the browser's speech service, and storage on this device with removal by Wipe session data.

A session with no events still has the cover, summary, gaze summary, timeline, methodology and privacy pages (six pages in total). The cover has a separate "Speech analysis" line and no longer lists leaving speech off as a degraded mode.

## Decisions

- No single number per person. A score invites being read as a verdict, and the report is only meant to support a human reviewer. The earlier design (a "Candidate Trust Score" computed from time-weighted exposure and a per-event penalty) was removed, together with `trustScore.ts`.
- `html2canvas` is not used; everything is drawn natively. jsPDF still ships it as an optional dependency, and it ends up as an unused lazy chunk in the build.
- The PDF code is a separate chunk, so the first page load stays small. `App.tsx` calls `preloadReport()` when the calibration or dashboard screen is entered (never on Landing or Setup) and again on the browser's `online` event, and ignores a failure there. `endSession` calls `loadReport()` first, before it stops the camera or the demo. If that fails the user sees "REPORT BUILDER NOT LOADED" with "Try again", and the live session and stored data are untouched. A report that loads but then fails to build shows "REPORT FAILED" with the same button.
- No service worker is used. The chunk is held in memory once loaded. A page reload while offline would need the browser cache or the network again.
- Object URLs are revoked when the preview closes.
- Event photos are annotated at capture time and stored as JPEG Blobs. The app converts them to data URLs before it calls the report builder.
## Integrity page (added)
- The page order is now: cover, summary, timeline, one page per event, methodology, integrity record. A session with no events has five pages. The integrity page can run onto a second page when the fusion config list is long ("CONTINUED"), so page-count tests allow two or three extra pages after the events.
- On the integrity page the record hash, the "check later" note and the hedge come first. The chain links follow, and the fusion config list (path=value) comes last.
- `ReportData.integrity` carries the bundle built before the PDF. `buildReport.ts` never hashes anything itself, so it stays synchronous and testable.
- The PDF hash is computed in `App.tsx` after `buildReport` returns, from the blob bytes. The preview shows it, plus the session record hash, a copy button, a "Re-check stored evidence" button and a "Download audit file" link.
- If hashing is not available, the page and the preview say "hash unavailable in this browser".
- This is a tamper-evident record on this device. It is not a signature.
