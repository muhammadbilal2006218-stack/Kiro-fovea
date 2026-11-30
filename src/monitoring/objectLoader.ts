// Loads the optional phone-object detector from files on this site (public/models). It makes no network call of
// its own: MediaPipe reads the model and WASM files from the same origin, as it does for the face model.
// See .kiro/steering/tech.md ("Optional object detector").
import type { ObjectDetector } from '@mediapipe/tasks-vision';

const base = import.meta.env.BASE_URL;

/** The bundled model. EfficientDet-Lite0, trained on the COCO classes, which include "cell phone". */
export const OBJECT_MODEL_PATH = `${base}models/efficientdet_lite0.tflite`;

/**
 * Lazy-load the MediaPipe ObjectDetector on the CPU delegate only. The GPU delegate is not used: in a headless run its
 * first call paused the page for about 2.4 s, and this check runs about once a second, so the CPU is fast enough.
 * Throws if the model file is missing.
 */
export async function loadObjectDetector(): Promise<ObjectDetector> {
  const vision = await import('@mediapipe/tasks-vision');
  const fileset = await vision.FilesetResolver.forVisionTasks(`${base}models/wasm`);
  const create = (delegate: 'CPU') =>
    vision.ObjectDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: OBJECT_MODEL_PATH, delegate },
      runningMode: 'VIDEO',
      scoreThreshold: 0.2,
      maxResults: 5,
      categoryAllowlist: ['cell phone'],
    });
  return create('CPU');
}
