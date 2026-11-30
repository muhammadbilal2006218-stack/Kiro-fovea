# Bundled models

Everything in this folder is served from this site. Nothing is loaded from a CDN, and nothing is fetched while the
app runs except these files, by MediaPipe, from the same origin.

This note covers the **phone-object model**. `face_landmarker.task` and `wasm/` are the face-tracking files. Their
source is not recorded here.

## `efficientdet_lite0.tflite` (phone-shaped object check)

| | |
|---|---|
| What | MediaPipe Object Detector model, EfficientDet-Lite0, **int8** (320 x 320 input), trained on the COCO dataset (80 classes, including `cell phone`) |
| Used by | `src/monitoring/objectLoader.ts`, only when the interviewer ticks the optional phone-object check |
| Source URL | https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite |
| Documented at | https://developers.google.com/edge/mediapipe/solutions/vision/object_detector (section "EfficientDet-Lite0"). Google's docs link an int8 copy on Hugging Face (`litert-community/MediaPipe-ObjectDetector-EfficientDet-Lite0`) with the same size (4,602,795 bytes). Its model card says its files are byte-identical to the ones in the bucket above. That copy was not downloaded here, so the checksums were not compared. |
| License | Apache License 2.0 (full text in `LICENSE-Apache-2.0.txt`). Citation: Tan, Pang and Le, "EfficientDet: Scalable and Efficient Object Detection", CVPR 2020. |
| Size | 4,602,795 bytes (4.39 MiB) |
| SHA-256 | `0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb` |
| Also checked | MD5 `cebf64af6c35e5abd734494685064842`, equal to the `x-goog-hash` the server sent. The file starts with the TensorFlow Lite header (`TFL3`) and contains the label `cell phone`. |
| Server `Last-Modified` | Thu, 27 Apr 2023 22:53:33 GMT |
| Downloaded | 2026-11-30, once, by the developer, from the URL above. The file is unmodified. |

To check it yourself (PowerShell): `Get-FileHash public/models/efficientdet_lite0.tflite -Algorithm SHA256`.
On macOS or Linux: `shasum -a 256 public/models/efficientdet_lite0.tflite`.

### What it can and cannot do

- It is a general COCO detector. A phone is one of 80 classes.
- Small objects, heavy occlusion, motion blur and unusual camera angles reduce recall. A phone held low, flat on a desk,
  or out of the frame is often not seen. A quiet result does not mean there was no phone.
- A detection does not mean the phone was used. In Fovea the object signal has a low weight and can never raise an
  incident on its own.
- It has not been tried with this app on a real camera.

### Replacing it

Keep the file name, or change `OBJECT_MODEL_PATH` in `src/monitoring/objectLoader.ts`. Record the new URL, license, size
and SHA-256 here in the same commit.
