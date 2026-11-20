// The only file allowed to load network resources (same-origin model + WASM).
// MediaPipe fetches these internally. See scripts/check-no-network.mjs.
import type { FaceLandmarker } from '@mediapipe/tasks-vision';

export type Delegate = 'GPU' | 'CPU';

export interface LoadedLandmarker {
  landmarker: FaceLandmarker;
  delegate: Delegate;
}

const base = import.meta.env.BASE_URL;

/** Lazy-load FaceLandmarker. Tries the GPU delegate first, then falls back to CPU. */
export async function loadLandmarker(numFaces: number): Promise<LoadedLandmarker> {
  const vision = await import('@mediapipe/tasks-vision');
  const fileset = await vision.FilesetResolver.forVisionTasks(`${base}models/wasm`);

  const create = (delegate: Delegate) =>
    vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${base}models/face_landmarker.task`, delegate },
      runningMode: 'VIDEO',
      numFaces,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });

  try {
    return { landmarker: await create('GPU'), delegate: 'GPU' };
  } catch {
    return { landmarker: await create('CPU'), delegate: 'CPU' };
  }
}
