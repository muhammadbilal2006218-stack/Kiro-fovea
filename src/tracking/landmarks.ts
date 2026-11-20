// FaceMesh landmark indices (MediaPipe FaceLandmarker, 478 points with iris).
export interface EyeDef {
  /** Outer/inner corners (p1, p4 in the EAR formula). */
  corners: [number, number];
  /** [p2, p6, p3, p5] for EAR = (|p2-p6| + |p3-p5|) / (2|p1-p4|). */
  ear: [number, number, number, number];
  /** Upper and lower lid midpoints. */
  lids: [number, number];
  /** Iris center landmark. */
  iris: number;
  /** Iris ring (center + 4 edge points). */
  irisRing: number[];
  contour: number[];
}

// "right" is the subject's right eye (left side of the image when not mirrored).
export const RIGHT_EYE: EyeDef = {
  corners: [33, 133],
  ear: [160, 144, 158, 153],
  lids: [159, 145],
  iris: 468,
  irisRing: [468, 469, 470, 471, 472],
  contour: [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
};

export const LEFT_EYE: EyeDef = {
  corners: [362, 263],
  ear: [385, 380, 387, 373],
  lids: [386, 374],
  iris: 473,
  irisRing: [473, 474, 475, 476, 477],
  contour: [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249],
};

export const LANDMARK_COUNT = 478;
