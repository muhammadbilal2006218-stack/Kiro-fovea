# PDF Report: Design

## Modules (`src/report`)

- `trustScore.ts` (pure): `trustScore(timeline, events) -> number`. Exposure = sum over timeline of `(confidence/100)^2 * dt` for confidence > 40, normalized by session duration, plus 5 points per event, capped; score = clamp(100 - 100 * exposure). Formula text exported as a constant so the PDF prints exactly what the code does.
- `timelineChart.ts`: draws the confidence line, band shading and event markers into an offscreen canvas, exported as PNG for jsPDF.
- `buildReport.ts`: assembles pages with jsPDF using the dark theme (`void` background, `phosphor` text, `crimson` stamps), embedding event JPEGs. Returns a Blob.
- `ReportPreview.tsx`: modal that renders the Blob in an iframe via object URL, plus Download.
- Fonts: standard jsPDF monospace (Courier) to stay offline and dependency-free.

## Pages

1. Cover. 2. Trust score and formula. 3. Timeline. 4..n. One page per event. Last. Methodology, limitations, disclaimer, degraded-mode log.

## Decisions

- html2canvas is not used; everything is drawn natively.
- Object URLs are revoked on modal close.
