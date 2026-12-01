# Product: Fovea

Fovea is a web app for real-time gaze observation during live video interviews. Video and eye-tracking analysis run entirely in the browser. It watches eye movement and blinks and, only if the user opts in, speech, and raises two flags:

- **POSSIBLE AI READING**: a gaze pattern that resembles reading text off-screen.
- **POSSIBLE INCONSISTENCY**: a stress or inconsistency cluster coincides with visual signals.

At session end it produces a PDF report. No backend, no uploads, no API keys. Video, photos, eye images, transcript excerpts and reports are stored on this device only and are removed by Wipe session data. The one exception is optional speech analysis: when the user switches it on, the browser's own speech service (Chrome or Edge) may receive microphone audio for transcription. See the privacy wording in style.md.

## Screens

The app has four screens, switched by state:

1. **Landing**: what Fovea does, "indicators, not proof", and a privacy summary.
2. **Setup**: choose the source (local webcam, Zoom / Teams capture, or demo), check the camera, decide on speech analysis, and confirm consent.
3. **Calibration**: about 10 seconds that measure this person's own baseline. No scores or alerts yet.
4. **Dashboard**: live panels, a session timer, Start, Pause/Resume and End session controls, and the PDF report.

## Ethics framing (applies to UI copy, PDF and README)

- Outputs are probabilistic behavioral indicators, not proof of deception or cheating.
- Neurodivergence, vision impairment, camera position and cultural differences in eye contact all affect results.
- The report supports a human reviewer and never replaces one.
- All participants must be informed and agree before monitoring starts. The Setup screen has a consent checkbox that is unticked by default. Start stays disabled until it is ticked, and nothing is captured before that. Consent is asked again for every new session, because a wipe resets it. There is no consent banner.
- Speech analysis is opt-in: an unticked checkbox on the Setup screen, off by default, held in memory only and reset by a wipe. When it is off, Fovea never requests the microphone or starts speech recognition, and says so. Demo Mode never uses the microphone.
- A "Wipe session data" control must always be reachable on the Dashboard.
- Thresholds are relative to each subject's own 10-second baseline, never global constants.
- No single score, grade or verdict for a person, in the UI or the PDF. The report gives counts, durations and the signals involved (the session observation summary), and leaves interpretation to the human reviewer.

## Product rules

- Never fail silently: every degraded mode (speech off or failing, no tab audio while speech is on, CPU fallback, 15 FPS mode) is stated in the UI. A deliberate choice, such as speech off, is shown as a neutral status and not as a fault.
- Alerts need two independent signal categories and smoothed confidence > 75%.
- Demo Mode must show the full flow in under 90 seconds, and everything it shows is labeled as simulated.

## Audience

Hackathon judges (Kiroween) and interviewers reviewing remote candidates. Tone: clinical, terse, noir.

## Interview monitoring (out of frame, possible phone use)

- These checks flag moments for a human reviewer. They never end, fail or reject an interview, and no text may say a candidate cheated. Use "possible phone use" and "pattern consistent with reading from a screen below the camera".
- The consent notice lists exactly what is checked and what is stored before monitoring starts. Only event data is stored, never continuous video.
- A "This interview allows notes" mode switches the phone-use check off. Every incident can be marked "Reviewed, no concern".
- Known false-positive causes are in `docs/FALSE_POSITIVES.md`. Keep that list current when the checks change.
