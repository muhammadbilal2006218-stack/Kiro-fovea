# Tech

## Stack (fixed)

- React + Vite + TypeScript (strict)
- Tailwind CSS, all colors as theme tokens
- `@mediapipe/tasks-vision` FaceLandmarker: iris landmarks 468-477, `outputFaceBlendshapes: true`, `outputFacialTransformationMatrixes: true`, GPU delegate with CPU fallback
- Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`)
- jsPDF (add html2canvas only if a section cannot be drawn natively)
- Vitest for unit tests
- No backend, no API keys, no analytics, no CDN fonts at runtime (self-host fonts)

## Browser targets

Chrome and Edge desktop. Other browsers get a clear compatibility notice.

## Network policy

After the model file loads there must be zero outbound requests. Model and WASM are bundled or served from the same origin. No `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or `EventSource` in `src/` except the single allow-listed model loader in `src/tracking/modelLoader.ts`.

## Performance budget

- First meaningful load < 3 s on a laptop; MediaPipe model is lazy-loaded.
- Analysis loop: requestAnimationFrame, 30 FPS target, auto-degrade to 15 FPS when frame time exceeds budget (33 ms), recover when stable.
- Offscreen canvas for frame grabs. Heavy work off the main thread where practical.
- No memory growth over 30 minutes: ring buffers for samples, max 50 stored evidence frames, evidence images downscaled to max 640 px wide JPEG.

## Code conventions

- Detectors in `src/detectors` are pure functions: input samples + config, output scores. No DOM, no time globals; time is passed in.
- All weights and thresholds live in `src/fusion/config.ts`.
- Unit tests sit next to detectors as `*.test.ts` using synthetic landmark sequences.
