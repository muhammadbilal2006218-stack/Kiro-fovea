# Interview monitoring: Requirements

Two incident types for a human reviewer: **out of frame** and **possible phone use**. Both run in the browser on the existing tracker output. Nothing is uploaded, no video is stored, and nothing ends, fails or rejects an interview. Wording is hedged everywhere. The detectors only flag moments for a person to look at.

Terms. An **incident** is one logged event for the reviewer. A **warning** is the counter shown for out-of-frame alerts (for example 2/5). A **signal** is one independent source of evidence, scored 0 to 1.

## Acceptance criteria (EARS)

### Consent, scope and fairness

1. BEFORE monitoring starts, THE Setup screen SHALL show a consent notice that lists exactly what is checked (face presence, gaze direction and head pose, and a phone-shaped object only if that option is ticked), that the checks run in this browser, and what is stored (incident records, and a small snapshot only if that option is ticked). Start SHALL stay disabled until the existing consent box is ticked, and that box SHALL cover this notice.
2. THE system SHALL store event data only: incident records and the optional snapshots. It SHALL NOT store continuous video or audio for monitoring.
3. THE Setup screen SHALL offer "This interview allows notes". WHILE it is on, THE phone-use detector SHALL be switched off by default (its weight scale is configurable, default 0), and the out-of-frame check SHALL keep working.
4. THE interviewer SHALL be able to mark each incident "Reviewed, no concern". THE mark SHALL be stored with the incident and shown in the report.
5. THE system SHALL NOT end, pause, fail or reject an interview, and SHALL NOT show a verdict, a score for the person, or any text saying the candidate cheated. Wording uses "possible phone use" and "pattern consistent with reading from a screen below the camera", and says a human decides.
6. `docs/FALSE_POSITIVES.md` SHALL list the known causes of false alerts (notes the candidate may use, glasses glare, poor lighting, cameras mounted low or off-centre, neurodivergent or atypical eye movement, a second monitor), and the consent notice SHALL link to it.

### Out of frame

7. THE system SHALL treat the candidate as out of frame when no face is tracked, or when the tracked face box is mostly outside the frame: the visible share of the box is below `minVisibleFraction` (default 0.5), or the box centre is within `edgeMargin` (default 0.04) of an edge or beyond it.
8. WHEN the candidate has been out of frame continuously for at least `absenceThresholdMs` (default 3000), AND at least `cooldownMs` (default 10000) has passed since the previous out-of-frame alert, THE system SHALL raise one out-of-frame alert for that absence. WHEN the face returns, THE timer SHALL reset.
9. WHEN an alert is raised, THE system SHALL show a non-blocking banner "We can't see you. Please return to the camera view." and increase the warnings counter. WHEN the face returns, THE banner SHALL dismiss itself. An optional beep SHALL play once per alert, and a setting SHALL switch it off.
10. THE system SHALL show the warnings counter as `n/maxWarnings` (default 5). Reaching the maximum SHALL change only the wording ("limit reached, for the interviewer to review") and SHALL NOT end the interview.
11. WHILE the tab is hidden, or the session is paused, or the video is unusable (the existing "too dark or too blurry" state), or the baseline is not yet measured, THE out-of-frame timer SHALL be suspended and reset. THE system SHALL NOT raise an out-of-frame alert in those states. The monitor SHALL handle tab visibility itself, so no other tab-switch event can be counted twice.
12. WHEN camera permission is denied, the camera disconnects, a camera track is paused (muted), or the tracking model fails to load, THE system SHALL show a clear message and log a `camera_issue` incident with the cause. These SHALL NOT increase the warnings counter.

### Possible phone use

13. THE system SHALL combine independent signals into one score with a weighted noisy-OR, `score = 1 - product(1 - weight_i x strength_i)`, using per-signal weights from the config. THE signals are: **gaze** (primary), **head pose**, and **object** (optional, weak).
14. THE gaze signal SHALL combine four parts, each 0 to 1: gaze directed downward or sideways beyond the candidate's own off-screen limits; how consistently it stays on one spot; how many separate glances return to the same spot; and a line-reading rhythm. Upward gaze SHALL contribute nothing, so looking up to think does not score. THE rhythm part SHALL accept a slow drift in either direction followed by a quick return, and SHALL NOT assume which side is the reading direction. A mirrored gaze trace SHALL give the same score.
15. THE head-pose signal SHALL rise when the head is pitched down from the candidate's own resting pitch (a phone below the camera), or turned away from the candidate's own resting yaw (a phone beside the laptop), the head is still, and the iris stays on a fixed point inside the eye.
16. WHERE the optional phone-object check is on, THE object signal SHALL be the best "cell phone" confidence from a local detector in the last `objectHoldMs`. THE object signal SHALL have a low weight and SHALL never raise an alert alone. IF the detector cannot load or fails, THEN the system SHALL carry on without it and log a `camera_issue` incident saying so.
17. NO single signal SHALL be able to raise an alert. A candidate moment SHALL require the gaze signal at or above `signalActive` AND at least one other signal at or above `signalActive`, AND a combined score at or above `scoreThreshold`.
18. A candidate moment SHALL count as an episode only after it has held for `phoneUseWindowMs` (default 5000), with gaps no longer than `gapToleranceMs` (default 500) ignored. WHEN at least `minRepeats` (default 2) episodes have happened within `repeatWindowMs` (default 180000), THE system SHALL raise one `possible_phone_use` incident, then clear the repeat count, and not raise another until `cooldownMs` has passed.
19. THE system SHALL learn the candidate's normal gaze from the existing baseline (the off-screen limits scale with the candidate's own spread) and from a warm-up of `warmupMs` (default 45000) after calibration. During warm-up, short glances (shorter than `thinkingMaxGlanceMs`, default 1500) are recorded by side. Afterwards, a short glance on a learned side counts at `thinkingDiscount` (default 0.5). A fixation or repeated pattern longer than `phoneUseWindowMs` SHALL never be discounted.
20. EVERY threshold, window, weight and flag named above SHALL come from one config object, `MonitoringConfig`, with documented defaults, and values SHALL be clamped to safe ranges. `checkIntervalMs` (default 250) SHALL set how often the checks run.

### Incidents and reporting

21. EACH incident SHALL log: candidate ID (optional), session ID, type (`out_of_frame`, `possible_phone_use` or `camera_issue`), start and end time in session milliseconds, duration, the contributing signals with their strengths, and a plain-English reason.
22. THE dashboard SHALL show a live status indicator, the warnings counter, a list of incidents with "Reviewed, no concern", and a timeline of incident times.
23. WHERE the snapshot option is on, THE system SHALL save one low-resolution JPEG (longest side 160 px) at the moment of an incident, keep at most `snapshotMax` (default 10) and drop the oldest, and keep them on this device. A snapshot SHALL leave the device only through the existing report flow.
24. THE PDF report SHALL include an "incidents for human review" section with the same hedged wording, each incident's signals and reason, and its reviewed status.
25. THE existing Wipe session data SHALL also delete incidents and snapshots.

### Accessibility

26. THE banner SHALL be announced once when it appears and once when it clears, through a polite live region, and SHALL NOT announce a changing timer. THE status indicator and counter SHALL announce only when the status changes or a warning is added, never on every tick.
27. EVERY control added SHALL be reachable and usable from the keyboard.

## Not covered

Real-world accuracy has not been measured. All thresholds are starting values chosen on synthetic data. See `docs/VERIFICATION.md`, section 16, for the manual steps.
