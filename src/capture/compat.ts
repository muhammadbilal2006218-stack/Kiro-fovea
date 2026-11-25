export interface Compat {
  isChromium: boolean;
  getUserMedia: boolean;
  getDisplayMedia: boolean;
  speech: boolean;
  webgl: boolean;
  /** True when everything required for the video features is present. Speech is optional and is reported separately. */
  ok: boolean;
  problems: string[];
  /**
   * Set when this browser has no speech recognition. Show it only after the user ticks the speech checkbox,
   * because someone who never asked for speech analysis has nothing to be told.
   */
  speechProblem: string | null;
}

export function speechRecognitionCtor(): (new () => unknown) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => unknown) | null;
}

export function detectCompat(): Compat {
  const ua = navigator.userAgent;
  const isChromium = /Chrome\/|Edg\//.test(ua) && !/OPR\/|Firefox\//.test(ua);
  const getUserMedia = !!navigator.mediaDevices?.getUserMedia;
  const getDisplayMedia = !!navigator.mediaDevices?.getDisplayMedia;
  const speech = speechRecognitionCtor() !== null;
  let webgl = false;
  try {
    webgl = !!document.createElement('canvas').getContext('webgl2');
  } catch {
    webgl = false;
  }

  const problems: string[] = [];
  if (!isChromium) problems.push('Fovea is tested on Chrome and Edge desktop. Other browsers may not work.');
  if (!getUserMedia) problems.push('Camera access is not available in this browser.');
  if (!getDisplayMedia) problems.push('Screen/window capture is not available in this browser.');
  if (!webgl) problems.push('WebGL is not available. Tracking will run on the CPU and may be slow.');

  return {
    isChromium,
    getUserMedia,
    getDisplayMedia,
    speech,
    webgl,
    ok: problems.length === 0,
    problems,
    speechProblem: speech ? null : 'Speech recognition is not available in this browser. Analysis will use visual signals only.',
  };
}
