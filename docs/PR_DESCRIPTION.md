# PR: frontend polish, wording, verification record and demo materials

Branch `frontend/polish`. It is stacked on `fix/closeup-arrow-padding` (PR #1), so until PR #1 merges this PR also shows PR #1's one commit. Nothing in `src/cv/`, `src/detectors/`, `src/fusion/`, `src/tracking/`, `src/speech/` or `src/demo/` was changed, and no threshold was changed.

## Merge order

1. **Merge PR #1 (`fix/closeup-arrow-padding`) into `main` first.** It is one commit (`57d3439`) and it is what turns `main`'s one red test green (see Test results).
2. **Then retarget this PR's base to `main`.**
   - If PR #1 was merged with a merge commit or a rebase merge, retargeting is enough. GitHub will drop the commit it already has.
   - If PR #1 was squash-merged, `frontend/polish` still contains the original commit, and the two will conflict or duplicate. In that case rebase with `git rebase --onto origin/main fix/closeup-arrow-padding frontend/polish`. That rewrites the branch and needs a force-push with `--force-with-lease` on `frontend/polish` only, never on `main`. Do not do it without the branch owner saying so.
3. The CV developer reviews this PR before it merges. Do not tag anything from this PR.

## Summary by theme

**Evidence and explanations (Phases 1 and 2)**
- The close-up crop leaves 55% of its height below the crop (was 45%), so a 35 degree downward gaze arrow fits in full. This is PR #1's change. A test that was failing on `main` passes. The test was not loosened.
- The reading sentence in the report is direction-neutral and count-aware: "at least once" for one cycle, "at least N times" for more. It never says "repeatedly" for one cycle and never names a side.
- The caption under each close-up shows the reason behind the strongest signal (`primaryReason`). The full list of reasons stays on the page.
- A short note on the gaze summary page says that LEFT, RIGHT, UP and DOWN count only gaze within the away limits.
- The scatter plot's mapping (which way UP, DOWN, left and right go) is now in pure functions (`plotPoint`, `plotAxisLabels`). A test fails if UP and DOWN swap.
- The middle confidence band is called **Elevated** on screen and in the PDF. The code identifier `SUSPICIOUS` is unchanged.
- 42 new tests.

**Wording and privacy (Phase 3)**
- The PDF metadata title is "Fovea gaze observation report <case ID>" (it said "dossier").
- The speech checkbox reads "may send mic audio to your browser's speech service" (it said "sends"). **This changes a string that an earlier step specified, so a reviewer should confirm it.**
- A guard test fails if accusatory words appear in the UI or PDF source. The "not proof" disclaimers are allowed.
- "Chrome and Edge may send microphone audio to their own speech service" is kept as written. The claim about Edge is not confirmed.

**Gaze convention review (Phase 4, docs only)**
- `.kiro/steering/gaze-convention.md` records a review of `feat/cv` and an audit of the frontend labels. No adapter is applied in `src/ui`. `GAZE X`, the gaze trace and the iris scope stay in camera convention until the CV facade swap. Two verification steps were added. A dry-run merge of `feat/cv` into this branch was clean.

**Verification record (Phases 5 and 6)**
- `docs/VERIFICATION.md` section 15 records what was checked, headless in Edge 158, mostly in Demo Mode, with an emulated offline mode and a synthetic camera. Every item is marked PASS, PARTLY, FAIL or NOT RUN. No checkbox in the file was ticked.
- Phase 6 found nothing to change: the hooks already use the current v1 format, `.gitignore` covers `node_modules` and `dist`, and no recordings, photos or credentials are tracked.

**Demo and docs (Phase 7)**
- `docs/DEMO_SCRIPT.md` is now a word-for-word 2-minute script with timings measured in a browser run (calibration ends 10.1 s, AI READING stamp 26.7 s, contradiction box 39.1 s, report opens 60.7 s after Start demo).
- `docs/example-report-demo.pdf`: a finished example report from a Demo Mode run. It contains simulated data only, and the cover says so. It is 2.1 MB.
- `docs/VIDEO_OUTLINE.md` has a one-page "How we used Kiro" section and a consent and limitations slide outline.
- The README quick start lists supported browsers and how to run the tests.

## Test results

Clean clones from GitHub (`npm ci`, then the scripts), Node 26, Windows:

| | `main` (`a12af57`) | `frontend/polish` (`d808021`) |
|---|---|---|
| `npm test` | **311 of 312 pass, 1 fails** (17 files) | **359 of 359 pass** (19 files) |
| `npm run lint` | pass | pass |
| `npm run check:network` | pass | pass |
| `npm run check:tokens` | pass | pass |
| `npm run build` | pass | pass |

The one failure on `main` is the close-up padding test in `src/evidence/eyeEvidence.test.ts` ("fits the largest downward gaze … 35 degrees", got 0.934, expected 1). PR #1 fixes it.

Not covered by these runs: Node 18, Linux, the git pre-commit hook, anything that needs a browser.

After the accessibility fixes below, `frontend/polish` runs 389 of 389 tests in 21 files, with lint, `check:network`, `check:tokens` and the build passing (local run, Node 26). The clean-clone table above was taken before those commits.

## Reviewer checklist: items marked NOT RUN in VERIFICATION.md section 15

These need a real webcam, a person, a screen reader, a PDF viewer or other hardware. Tick them in `docs/VERIFICATION.md` only when you have done them yourself.

- [ ] **Section 5.9:** the webcam variant of the cold-offline PDF failure. Also check that the browser's `online` event starts a `buildReport-*.js` request by itself (5.8).
- [ ] **Network tab with a webcam session and speech off** (only a Demo Mode run was checked).
- [ ] **Section 8:** the Setup Tab order with the webcam source (camera select, Check camera, speech checkbox). Start, Pause and Preview report with the keyboard. Two faces: Lock next face and Release lock.
- [ ] **Section 9 with NVDA or Narrator.** Headings, the progress ring, band announcements, both alert strings, the contradiction box, the timeline's text list, the gauge's accessible name, Pause and Resume, and whether anything is repeated or drowned out.
- [ ] **Section 12 on a real face:** close-up alignment and iris rings; arrow direction on all four axes; the left and right caption; face at the frame edge; covered camera; handedness of arrow and caption; the CV harness "Raw sign test"; the strip crops; "after" crops with a short or paused ending; "away" time for a known 10 s; the no-gaze-data page; up and down in the scatter plot; frame rate and memory while running; more than 25 events and the 50-image cap.
- [ ] **A PDF viewer pass over every page** for overlaps, text running off a page, the close-up, the strip and the plot.
- [ ] **Section 13:** the contradiction box heading in the browser; the single-cycle wording ("at least once"); the word Elevated on the gauge face; the PDF title in a viewer; the in-app note while listening; the dashboard notice when speech is unavailable; microphone prompts and a single microphone capture with speech on; no microphone prompt with speech off; the PDF cover's "enabled" and "not enabled (by choice)" lines.
- [ ] **Section 14 with a real camera:** normal numbers in room light, a 5-minute run with no false notice, autofocus, shake, fast head movement, a minimized shared window, a DRM window, a plain wall, a heavy defocus. And the dashboard items: no alert, photo or strip while video is unusable; keys 1 and 2 doing nothing; the report cover line; Pause with a notice; camera switch; stored-session reload; no `[quality]` lines in the production build.

## Open questions for the CV developer

1. **`gaze.x = -ah`.** On `feat/cv` (`a03897a`), `gaze.x = -ah` is set inline. That is the subject's view and it assumes an unmirrored camera. It sets no `frameMirrored`, and it does not import `src/cv/gazeConvention.ts`. The frontend still uses camera convention. Do you approve this as a change to the contract's meaning, and when should the frontend switch?
2. **Where does `gazeConvention.ts` belong?** It and its test live in `src/cv/` on `main`. The test imports `../evidence/gazeLog`, which breaks the CV boundary rules. Should the module move, or the test, or the boundary rule change?
3. **How is `frameMirrored` sourced?** Is it read from the capture source, from the video element, or set by the facade? The frontend should not guess it.
4. **The reading-drift direction.** `src/detectors/reading.ts:35` looks for a slow drift in one fixed direction followed by a fast return. Nobody has measured whether that direction suits left-to-right text on a real face. The report therefore says "in one direction" and never names a side. The `gaze.direction` words on `feat/cv` also mean something different from the frontend's `GazeDirection`. Stale "left-to-right" comments remain in `src/detectors/reading.ts:25` and `src/demo/synthetic.ts:89`, and old label names remain in comments in `alertAudio.ts:5`, `engine.ts:221` and `engine.ts:225`, and `scenario.ts:16`. All of these are in folders this PR does not touch.

## Accessibility fixes made after the verification run

Two findings from the verification run are fixed on this branch. They were checked in headless Edge (DOM text and focus only) and have unit tests. They are not checked with a real screen reader. Steps are in `docs/VERIFICATION.md` sections 8 and 9.

- **Constantly updating `role=status` regions.** The calibration line "MEASURING BASELINE n%" changed about every 0.1 s, and the Demo Mode note with the confidence percentage about every 0.6 s. Now a separate screen-reader-only text changes only at the step and at 25, 50 and 75 percent, and the demo note is not a live region. This needed a one-line change in `src/App.tsx` (`live={false}` on the demo note), approved by the branch owner.
- **Report preview focus.** The preview re-ran its focus logic on every render of the page (the parent passes a new `onClose` each time), so it lost track of the control to return to. Escape and the Tab wrap also never worked from inside the PDF frame. Now the effect runs once per open, the frame is not a Tab stop, and focus returns to the trigger, or to the FOVEA heading when the trigger is disabled. Keyboard users who want to read the PDF itself use **Download PDF**.

## Known issues

- **Video quality notice:** a flat grey wall in good light shows VIDEO TOO DARK (the rule is contrast below 4). A 14 px blur was not flagged. The screen-reader-only live region keeps the "Video too dark" text after Cancel.
- **No test covers the alert guard.** The code that suppresses alerts, photos and strips while the video is unusable lives in `App.tsx` `process()`. Only the classifier and tracker have tests. A pure function extracted from it would be testable.
- Everything listed above under "NOT RUN".
