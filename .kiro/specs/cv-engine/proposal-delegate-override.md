# Proposal: optional delegate override on `loadLandmarker`

Status: PROPOSAL for the frontend developer (owner of `src/tracking/modelLoader.ts`). Not sent, not applied.

## Why
`loadLandmarker` tries the GPU delegate and falls back to CPU only if the GPU delegate fails to start. On the demo laptop (Intel Core i5-1235U, Intel UHD Graphics, integrated, no dedicated GPU) the GPU delegate may start but run slower than CPU. Without an override we cannot measure CPU on that machine, and cannot pick the faster delegate for the demo.

## Change (default behavior unchanged)

```diff
-export async function loadLandmarker(numFaces: number): Promise<LoadedLandmarker> {
+export async function loadLandmarker(numFaces: number, delegate?: Delegate): Promise<LoadedLandmarker> {
   const vision = await import('@mediapipe/tasks-vision');
   const fileset = await vision.FilesetResolver.forVisionTasks(`${base}models/wasm`);
   const create = (delegate: Delegate) =>
     vision.FaceLandmarker.createFromOptions(fileset, { /* unchanged */ });
+  if (delegate) return { landmarker: await create(delegate), delegate };
   try {
     return { landmarker: await create('GPU'), delegate: 'GPU' };
   } catch {
     return { landmarker: await create('CPU'), delegate: 'CPU' };
   }
 }
```

- No argument: same as today (GPU first, CPU fallback).
- `'CPU'` or `'GPU'`: that delegate only, no fallback. A failure rejects, so a forced run can never silently report the other delegate.
- Existing calls (`loadLandmarker(faces)` in `App.tsx`) need no change. No new network access: same model and WASM paths.

## CV side after it is applied (not done yet)
- `CvConfig.delegate?: 'GPU' | 'CPU'` passed through by the facade. Additive, optional field.
- Harness: a delegate selector (Auto, GPU, CPU) so 1 vs 4 faces can be measured on both delegates.
- One unit test in the owner's suite for the forced path, if the owner wants it.

## Questions for the owner
1. Is the extra optional parameter acceptable, or would you prefer an options object (`{ numFaces, delegate }`)?
2. Should the app expose it (for example in the debug panel), or should it stay a CV/harness-only option?
