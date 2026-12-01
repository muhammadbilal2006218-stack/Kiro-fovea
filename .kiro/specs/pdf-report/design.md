# PDF Report: Design

## Modules (`src/report`)

- `observationSummary.ts` (pure): `summarize(timeline, events, sessionMs, bands?) -> ObservationSummary`.
  - `ObservationSummary` holds `flaggedCount`, `aiDetectedCount`, `falseCount`, `sessionMs`, `observedMs`, `bandTimes` (always three entries: NORMAL, SUSPICIOUS, ALERT, each with `ms` and `fraction`) and `signals` (only signals involved in at least one event, most frequent first, each with `eventCount` and `totalPoints`). It has no score field.
  - Band time: for each pair of consecutive timeline points, the interval is attributed to the band of the earlier point's confidence. An interval is capped at `MAX_GAP_MS` (5000 ms), so stopped or paused time is not counted as observed.
  - Bands default to `DEFAULT_BANDS` (yellow 40, red 70, the same edges as the gauge). `bandName` and `bandRangeLabel` are exported for labels.
  - A signal is involved in an event when `contributions[id] >= SIGNAL_MIN_POINTS` (0.5). `SIGNAL_LABEL` holds the display names and is shared with the event pages.
- `timelineChart.ts`: draws the confidence line, band shading, the 75% line and numbered event markers into a detached canvas and returns a PNG data URL for jsPDF.
- `buildReport.ts`: assembles pages with jsPDF using the dark theme (`void` background, `phosphor` text, `crimson` stamps), embedding event JPEGs. Returns `{ blob, pages }`. The stacked band bar on the summary page is drawn with jsPDF rectangles.
- `ui/ReportPreview.tsx`: modal that renders the Blob in an iframe via an object URL, plus Download. It focuses itself on open, closes on Escape, and returns focus on close. The parent makes the rest of the page inert while it is open.
- `loadReport.ts`: the single place that loads `buildReport.ts` with a dynamic `import()`. `loadReport()` shares one promise between callers and forgets a failed one, so the next call retries. `preloadReport()` calls it and ignores failure.
- Fonts: standard jsPDF monospace (Courier) to stay offline and dependency-free.

## Pages

1. Cover.
2. Session observation summary: flagged moments (with the AI DETECTED and FALSE split), time in each band (stacked bar plus a duration and percentage per band, and the observed-versus-session time), signals involved, and a note that it is not a score, ranking or verdict.
3. Timeline, with a list of the flagged moments.
4..n. One page per event.
Last. Methodology, limitations, disclaimer, responsible-use note.

A session with no events still has pages 1 to 3 and the last page (four pages in total).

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
