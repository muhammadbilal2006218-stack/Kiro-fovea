# Structure

```
.kiro/
  specs/<feature>/{requirements,design,tasks}.md
  steering/{product,tech,structure,style}.md
  hooks/*.json
public/models/            face_landmarker.task + wasm (same-origin)
public/fonts/             self-hosted IBM Plex Mono, VT323
src/
  capture/                getUserMedia / getDisplayMedia, frame loop, FPS governor
  tracking/               FaceLandmarker wrapper, EAR, gaze, head pose, baseline, overlay
  detectors/              pure functions: reading, darting, blink, dwell, claims, latency (+ *.test.ts)
  fusion/                 config.ts, fuse.ts (weights, smoothing, alert gating)
  speech/                 SpeechRecognition wrapper, claim extraction, contradiction check
  evidence/               frame annotation, event store (memory + IndexedDB), caps
  report/                 jsPDF builder, trust score, timeline chart, explanations
  demo/                   scripted landmark scenario + shortcuts
  audio/                  Web Audio alert synth, mute, unlock
  ui/                     React components, theme, gauge, iris-scope, EKG trace, stamps
  App.tsx, main.tsx
scripts/check-no-network.mjs   grep guard used by the commit hook
scripts/check-tokens.mjs       color-token guard used by the UI hook
```

## Rules

- Dependencies point downward: ui -> fusion -> detectors; capture -> tracking -> detectors. `detectors` imports nothing from the other folders.
- One spec per feature area; code folder names match spec names where possible.
- Do not create new top-level folders without updating this file.
