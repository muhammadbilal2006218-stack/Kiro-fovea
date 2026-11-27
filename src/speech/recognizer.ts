import { speechRecognitionCtor } from '../capture/compat';

export type SpeechStatus = 'unsupported' | 'idle' | 'listening' | 'denied' | 'error';

export interface SpeechHandlers {
  onStatus: (s: SpeechStatus, detail?: string) => void;
  onInterim: (text: string) => void;
  /** A finalized phrase, with the time it completed. */
  onFinal: (text: string, tMs: number) => void;
  /** First speech after a silence. */
  onSpeechStart: (tMs: number) => void;
  /** Silence has lasted `SILENCE_MS` since the last result. */
  onSpeechEnd: (tMs: number) => void;
}

interface RecAlternative {
  transcript: string;
}
interface RecResult {
  isFinal: boolean;
  0: RecAlternative;
}
interface RecEvent {
  resultIndex: number;
  results: ArrayLike<RecResult>;
}
interface Rec {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: RecEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

const SILENCE_MS = 1200;
const MAX_BACKOFF_MS = 5000;

/**
 * SpeechRecognition wrapper: continuous, interim results, auto-restart on end.
 * It only hears the microphone. Failures are always reported through onStatus, never swallowed.
 */
export class SpeechListener {
  private rec: Rec | null = null;
  private wanted = false;
  private speaking = false;
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  private speakingMs = 0;
  private speakStart = 0;
  private words = 0;

  constructor(
    private h: SpeechHandlers,
    private now: () => number = () => performance.now(),
  ) {}

  static supported(): boolean {
    return speechRecognitionCtor() !== null;
  }

  /** Words per minute while the subject was speaking, or null if there is too little data. */
  cadenceWpm(): number | null {
    const total = this.speakingMs + (this.speaking ? this.now() - this.speakStart : 0);
    if (total < 3000 || this.words < 5) return null;
    return this.words / (total / 60000);
  }

  start(): void {
    const Ctor = speechRecognitionCtor() as (new () => Rec) | null;
    if (!Ctor) {
      this.h.onStatus('unsupported', 'Speech recognition is not available in this browser.');
      return;
    }
    this.wanted = true;
    this.failures = 0;
    this.create(Ctor);
  }

  stop(): void {
    this.wanted = false;
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.silenceTimer = this.restartTimer = null;
    const r = this.rec;
    this.rec = null;
    if (r) {
      r.onend = r.onerror = r.onresult = null;
      try {
        r.stop();
      } catch {
        /* already stopped */
      }
    }
    this.closeSpeech();
    this.h.onStatus('idle');
  }

  private closeSpeech(): void {
    if (this.speaking) {
      this.speakingMs += this.now() - this.speakStart;
      this.speaking = false;
      this.h.onSpeechEnd(this.now());
    }
  }

  private create(Ctor: new () => Rec): void {
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || 'en-US';
    this.rec = rec;

    rec.onresult = (e) => {
      this.failures = 0;
      const t = this.now();
      if (!this.speaking) {
        this.speaking = true;
        this.speakStart = t;
        this.h.onSpeechStart(t);
      }
      if (this.silenceTimer) clearTimeout(this.silenceTimer);
      this.silenceTimer = setTimeout(() => this.closeSpeech(), SILENCE_MS);

      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0].transcript.trim();
        if (r.isFinal) {
          if (text) {
            this.words += text.split(/\s+/).length;
            this.h.onFinal(text, t);
          }
        } else {
          interim += `${text} `;
        }
      }
      this.h.onInterim(interim.trim());
    };

    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.wanted = false;
        this.h.onStatus('denied', 'MICROPHONE BLOCKED. Transcript is off. Analysis continues on visual signals only.');
      } else if (e.error === 'no-speech' || e.error === 'aborted') {
        // Routine. onend restarts the session.
      } else if (e.error === 'audio-capture') {
        this.wanted = false;
        this.h.onStatus('error', 'NO MICROPHONE FOUND. Analysis continues on visual signals only.');
      } else if (e.error === 'network') {
        // Chrome's recognizer is served online. Say so rather than failing silently.
        this.h.onStatus('error', 'SPEECH SERVICE UNREACHABLE. Chrome may process speech online. Visual signals only.');
      } else {
        this.h.onStatus('error', `SPEECH ERROR: ${e.error}`);
      }
    };

    rec.onend = () => {
      if (!this.wanted || this.rec !== rec) return;
      this.failures++;
      const delay = Math.min(MAX_BACKOFF_MS, 250 * 2 ** Math.min(this.failures, 5));
      this.restartTimer = setTimeout(() => {
        if (!this.wanted) return;
        try {
          this.create(Ctor);
        } catch {
          this.h.onStatus('error', 'SPEECH RESTART FAILED. Visual signals only.');
        }
      }, this.failures <= 1 ? 100 : delay);
    };

    try {
      rec.start();
      this.h.onStatus('listening');
    } catch {
      this.h.onStatus('error', 'SPEECH START FAILED. Visual signals only.');
    }
  }
}
