# Product: Fovea

Fovea is a 100% client-side web app for real-time gaze forensics during live video interviews. It watches eye movement, blinks and speech and raises two flags:

- **AI DETECTED**: the subject appears to be reading from a hidden script.
- **FALSE**: a stress or inconsistency cluster coincides with visual signals.

At session end it produces a forensic PDF dossier. No backend, no uploads, no API keys. Nothing leaves the browser after the MediaPipe model has loaded.

## Ethics framing (applies to UI copy, PDF and README)

- Outputs are probabilistic behavioral indicators, not proof of deception or cheating.
- Neurodivergence, vision impairment, camera position and cultural differences in eye contact all affect results.
- The report supports a human reviewer and never replaces one.
- All participants must be informed and agree before monitoring starts (consent banner is mandatory, not dismissible without acknowledgement).
- A "Wipe session data" control must always be reachable.
- Thresholds are relative to each subject's own 10-second baseline, never global constants.

## Product rules

- Never fail silently: every degraded mode (no mic, no tab audio, CPU fallback, 15 FPS mode) is stated in the UI.
- Alerts need two independent signal categories and smoothed confidence > 75%.
- Demo Mode must show the full flow in under 90 seconds.

## Audience

Hackathon judges (Kiroween) and interviewers reviewing remote candidates. Tone: clinical, terse, noir.
