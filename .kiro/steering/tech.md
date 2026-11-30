# Tech

## Stack (fixed)

- React + Vite + TypeScript (strict)
- Tailwind CSS, all colors as theme tokens
- `@mediapipe/tasks-vision` FaceLandmarker: iris landmarks 468-477, `outputFaceBlendshapes: true`, `outputFacialTransformationMatrixes: true`, GPU delegate with CPU fallback
- Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`), opt-in only
- jsPDF (add html2canvas only if a section cannot be drawn natively)
- Vitest for unit tests
- No backend, no API keys, no analytics, no CDN fonts at runtime (fonts are bundled from `@fontsource` packages)

## Browser targets

Chrome and Edge desktop. Other browsers get a clear compatibility notice.

## Network policy

With speech analysis off, no network requests after the model files load. With speech on, the browser's own speech service may receive microphone audio.

- This is the target. It is enforced statically by `npm run check:network` (no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or `EventSource` in `src/` except the model loader in `src/tracking/modelLoader.ts`). It has not yet been confirmed in a browser Network tab (see docs/VERIFICATION.md).
- Model and WASM are served from the same origin (`public/models`). MediaPipe fetches them itself.
- Two more things load on demand from the same origin: the MediaPipe bundle when a source starts, and the PDF code. The PDF code is preloaded in the background as soon as a session begins (when calibration starts, never on the Landing or Setup screens) and again when the browser comes back online, so ending a session does not need the network. These are static files, not data leaving the device. If the PDF code never loaded, ending the session shows a clear message and leaves the session untouched.
- The speech request is made by the browser, not by Fovea's code, so it may not appear as an ordinary request in the page's Network tab. A quiet Network tab is not proof that no audio leaves the device when speech is on.
- Screen capture requests video only (`getDisplayMedia` with `audio: false`). The shared tab's audio is requested only when speech analysis is on, and Fovea never analyzes or records it.

## Privacy statements (must appear on Landing, Setup, README and the PDF privacy page)

- Video and eye-tracking analysis run entirely in the browser on this device. Nothing is uploaded.
- Speech analysis is optional and off by default. When it is on, Chrome and Edge may send microphone audio to their own speech service for transcription.
- Photos, eye images, transcript excerpts and reports are stored on this device only (memory and IndexedDB) and are removed by Wipe session data.
- Microphone use: the webcam stream is requested with `audio: false`. The browser's `SpeechRecognition` opens its own microphone capture, and only when speech analysis is on. Recognition uses the browser language.

## Performance budget

- First meaningful load < 3 s on a laptop; the MediaPipe model and the PDF code are lazy-loaded. This is a target and has not been measured in a browser. The first page load is about 136.5 kB from the build output.
- Analysis loop: requestAnimationFrame, 30 FPS target, auto-degrade to 15 FPS when frame time exceeds budget (33 ms), recover when stable.
- Frame grabs use a detached canvas, not `OffscreenCanvas`. All analysis currently runs on the main thread. There is no worker.
- No memory growth over 30 minutes: ring buffers for samples, max 50 stored evidence frames, evidence images downscaled to max 640 px wide JPEG. This has been designed for but not measured over a 30-minute run.

## Code conventions

- Detectors in `src/detectors` are pure functions: input samples + config, output scores. No DOM, no time globals; time is passed in.
- All weights and thresholds live in `src/fusion/config.ts`.
- Unit tests sit next to detectors as `*.test.ts` using synthetic landmark sequences.
- UI components import shared types from `src/ui/contract.ts`.

## Optional object detector

The optional phone-object check uses the MediaPipe ObjectDetector with a `.tflite` model bundled under `public/models/` and the same local WASM files as the face model. Nothing is loaded from a CDN. The loader is `src/monitoring/objectLoader.ts`. It calls no network API itself, so `npm run check:network` still passes, and it is the second place that asks MediaPipe to read a model file. It runs about once a second, only when the user ticks the option, and failure to load it never stops the session.

**Status:** the model `public/models/efficientdet_lite0.tflite` (EfficientDet-Lite0 int8, 4,602,795 bytes, Apache-2.0) is in the repository. Its source URL, SHA-256 and license are in `public/models/README.md`. It is requested only when the user ticks the option, and only from this site.

Checked in headless Edge: with the option ticked the page requested that one file and nothing from another origin, and no detector failure was logged. Unticked, the file is never requested.

**Delegate: CPU only.** In the same headless run, on 640 x 360 frames, the GPU delegate's first call took about 2.4 s, which would freeze the picture for that long at the start of calibration. The CPU delegate's first call took 87 ms. After the first call the GPU was faster (about 34 ms per detection against about 49 ms), but the check runs about once a second, so the extra 15 ms is small. The loader (`src/monitoring/objectLoader.ts`) therefore asks for the CPU delegate and never the GPU one, and a unit test (`src/monitoring/objectLoader.test.ts`) pins that. These numbers came from a software renderer on one machine, so a real GPU may behave differently.

**Not checked:** how well it sees a real phone on a real camera, and its speed and any pause on real hardware. If the file is missing or fails, ticking the option logs a "phone-object check unavailable" camera issue and the other checks carry on.
