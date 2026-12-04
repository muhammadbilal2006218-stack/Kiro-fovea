# PDF Report: Tasks

- [x] 1. `observationSummary.ts` and `observationSummary.test.ts` (req 3, 5, 6). Covers band time, the gap cap, empty timelines, event counts, signal ordering, and that the result has no score field.
- [x] 2. `timelineChart.ts` (req 7)
- [x] 3. `buildReport.ts` cover and observation summary pages (req 2-4)
- [x] 4. Event pages with image, %, time, signals, explanation (req 8)
- [x] 5. Methodology, limitations, disclaimer, degraded modes (req 9, 12)
- [x] 6. Empty-session handling (req 11)
- [x] 7. `ReportPreview.tsx` modal and download (req 10)
- [x] 8. Remove the Candidate Trust Score: `trustScore.ts` deleted, its tests removed, and the PDF test asserts the text has no "trust" and no "PENALTY" (req 4).
- [x] 9. Label simulated data in the source line and degraded-modes list (req 13). Set where Demo Mode starts a session.
- [x] 10. Preload the report builder when a session begins (`src/report/loadReport.ts`, called from `App.tsx`), retry on `online`, load it before ending anything, and show "REPORT BUILDER NOT LOADED" with "Try again" if it still fails (req 14).
- [ ] 11. Offline check (req 1, 14). Implemented, not tried in a browser. Still to do: the three parts of docs/VERIFICATION.md section 5 (preload timing, warm offline, cold offline with Try again).
- [ ] 12. Open a real generated PDF in a browser and read every page. The builder is tested in Node only (text assertions), so layout, overflow and image placement are not checked.
- [x] 13. Gaze summary page: `gazeSummary.ts` (`shapeGazeData`, `thinPlot`), the page in `buildReport.ts`, tests for bins, away time, downsampling, empty input and the PDF text (req 15, 16, 19).
- [x] 14. Event pages: close-up beside the full photo with a caption, the before / during / after strip, the eye-image privacy note, hedged wording, and PDF text tests (req 17, 18).
- [ ] 15. Read a real generated PDF with eye images in a browser: check the close-up and caption layout, the strip size, the scatter plot, and that no page overflows. Node tests check text only. See docs/VERIFICATION.md section 12.

- [x] 16. Final Session evidence record page and internal SHA-256 sidecar generation, while retaining gaze, eye-evidence, monitoring and privacy pages and omitting raw detector configuration from the PDF (req 24, 25).
