import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { AlertAudio } from './audio/alertAudio';
import { detectCompat } from './capture/compat';
import { startFrameLoop, type FrameLoopOptions, type LoopStats } from './capture/frameLoop';
import {
  applyQualityEvents,
  classifyQuality,
  formatQualityRow,
  measureSample,
  QUALITY_CONFIG,
  QualityTracker,
  qualityDebugRow,
  trimHistory,
  type Quality,
  type QualityDebugRow,
  type QualityEvent,
} from './capture/frameQuality';
import {
  attachVideoStream,
  CaptureError,
  listCameras,
  requestCameraAccess,
  startScreenShare,
  startWebcam,
  stopStream,
  watchPermission,
  watchStreamEnd,
  type CaptureSession,
  type PermState,
  type SourceKind,
} from './capture/sources';
import { drawDemoFace } from './demo/drawFace';
import { DemoPlayer } from './demo/player';
import { buildScenario } from './demo/scenario';
import { DEMO_H, DEMO_W } from './demo/synthFace';
import type { Contradiction } from './detectors/claims';
import { annotateFrame } from './evidence/annotate';
import { alertText } from './evidence/auditLog';
import { blobToDataUrl } from './evidence/blobs';
import { MAX_STORED_IMAGES } from './evidence/cap';
import { captureEyeCloseup, type FrameSource } from './evidence/eyeCrop';
import { explain } from './evidence/explain';
import {
  buildIntegrity,
  buildSidecar,
  getDigest,
  sha256Hex,
  sidecarFilename,
  sidecarText,
  type IntegrityBundle,
} from './evidence/integrity';
import { classifyGaze, GAZE_LOG_INTERVAL_MS } from './evidence/gazeLog';
import { ALERT_LABEL, PRIVACY_LOCAL, PRIVACY_SPEECH_ON, PRIVACY_STORAGE } from './evidence/labels';
import { SessionStore } from './evidence/store';
import { StripRing, type LatestFrame, type StripFrame } from './evidence/strip';
import type { EvidenceEvent } from './evidence/types';
import { getConfig } from './fusion/configStore';
import { cameraIssueFor, DEFAULT_CHECKS, type InterviewChecks } from './monitoring/checks';
import { useInterviewMonitoring, type InterviewMonitoring } from './monitoring/useInterviewMonitoring';
import { Engine, type AlertEvent, type AlertType, type EngineState } from './fusion/engine';
import type { StripAsset } from './report/buildReport';
import { loadReport, preloadReport } from './report/loadReport';
import { drawTimeline } from './report/timelineChart';
import { SpeechListener, type SpeechStatus } from './speech/recognizer';
import { loadLandmarker, type Delegate } from './tracking/modelLoader';
import { drawOverlay } from './tracking/overlay';
import { Tracker, type TrackOutput } from './tracking/tracker';
import { AlertBanner } from './ui/AlertBanner';
import { BlinkStats } from './ui/BlinkStats';
import { CalibrationPanel, type CalibrationStep } from './ui/CalibrationPanel';
import { CrtOverlay } from './ui/CrtOverlay';
import { DebugPanel } from './ui/DebugPanel';
import { EkgTrace } from './ui/EkgTrace';
import { EventTimeline } from './ui/EventTimeline';
import { SessionReview } from './ui/SessionReview';
import { gazeKey, incidentKey } from './ui/sessionLog';
import { useSessionLog } from './ui/useSessionLog';
import { Gauge } from './ui/Gauge';
import { IrisScope } from './ui/IrisScope';
import { LandingScreen } from './ui/LandingScreen';
import { MonitoringPanel } from './ui/MonitoringPanel';
import { CompatNotice, ErrorState, InfoNote, QualityNotice, qualityAnnouncement } from './ui/Notices';
import { OutOfFrameBanner } from './ui/OutOfFrameBanner';
import { ReportPreview } from './ui/ReportPreview';
import { SessionTimer, type RunState } from './ui/SessionTimer';
import { SetupScreen, type SetupSource } from './ui/SetupScreen';
import { Stamp } from './ui/Stamp';
import { TelemetryPanel } from './ui/TelemetryPanel';
import { ThemeToggle } from './ui/ThemeToggle';
import { TranscriptPanel } from './ui/TranscriptPanel';
import { WhyPanel } from './ui/WhyPanel';
import { version as APP_VERSION } from '../package.json';
import { applyTheme, loadTheme, saveTheme, type Theme } from './theme/theme';

type Phase = 'idle' | 'loading' | 'running';
type SessionState = 'none' | 'active' | 'ended';
/** Simple state-based navigation. No router. */
type Screen = 'landing' | 'setup' | 'calibration' | 'dashboard';

const SOURCE_LABEL: Record<SourceKind, string> = { webcam: 'Local webcam', screen: 'Zoom / Teams capture' };
const DEMO_SOURCE = 'Demo scenario (simulated data)';

const SCREEN_TITLE: Record<Screen, string> = {
  landing: 'Fovea | Real-Time Gaze Observation',
  setup: 'Setup | Fovea',
  calibration: 'Calibrating baseline | Fovea',
  dashboard: 'Dashboard | Fovea',
};
const BAND_WORD = { NORMAL: 'Normal', SUSPICIOUS: 'Elevated', ALERT: 'Alert' } as const;

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => loadTheme(window.localStorage));
  const compat = useMemo(() => detectCompat(), []);
  const [screen, setScreen] = useState<Screen>('landing');
  const [setupSource, setSetupSource] = useState<SetupSource>('webcam');
  const [consented, setConsented] = useState(false);
  const [cameraPerm, setCameraPerm] = useState<PermState>('unknown');
  const [micPerm, setMicPerm] = useState<PermState>('unknown');
  const [checkingCamera, setCheckingCamera] = useState(false);

  const [phase, setPhase] = useState<Phase>('idle');
  const [paused, setPaused] = useState(false);
  const [kind, setKind] = useState<SourceKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasAudio, setHasAudio] = useState(true);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>('');
  // Some virtual-camera scenes contain horizontally mirrored pixels. The user must state that explicitly.
  const [sourceMirrored, setSourceMirrored] = useState(false);
  const [track, setTrack] = useState<TrackOutput | null>(null);
  const [stats, setStats] = useState<LoopStats | null>(null);
  const [delegate, setDelegate] = useState<Delegate | null>(null);
  const [engineState, setEngineState] = useState<EngineState | null>(null);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [speech, setSpeech] = useState<{ status: SpeechStatus; detail?: string }>({ status: 'idle' });
  const [lines, setLines] = useState<string[]>([]);
  const [interim, setInterim] = useState('');
  const [contradiction, setContradiction] = useState<Contradiction | null>(null);
  const [debug, setDebug] = useState(false);
  const [muted, setMuted] = useState(false);
  const [crtOn, setCrtOn] = useState(true);
  // Single-character shortcuts can be switched off (WCAG 2.1.4).
  const [shortcutsOn, setShortcutsOn] = useState(true);
  const [announcement, setAnnouncement] = useState('');
  // Picture quality (debounced): 'ok', or 'dark' / 'blurry' while the video is unusable.
  const [quality, setQuality] = useState<Quality>('ok');
  // Opt-in speech analysis, chosen on the setup screen. Session state only (never persisted). Off by default.
  const [speechEnabled, setSpeechEnabled] = useState(false);
  const [stampAlert, setStampAlert] = useState<{ id: string; type: AlertType } | null>(null);
  // Interview checks (out of frame, possible phone use), chosen on the setup screen. Session state only.
  const [checks, setChecks] = useState<InterviewChecks>(DEFAULT_CHECKS);

  const [demoOn, setDemoOn] = useState(false);
  const [demoPhase, setDemoPhase] = useState('');
  const [demoProgress, setDemoProgress] = useState(0);

  const [session, setSession] = useState<SessionState>('none');
  const [recovered, setRecovered] = useState(false);
  const [eventCount, setEventCount] = useState(0);
  /** Key of the log entry open in the event review panel, or null when it is closed. */
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const [report, setReport] = useState<{
    blob: Blob;
    filename: string;
    caseId: string;
    integrity: IntegrityBundle;
    pdfSha256: string | null;
    sidecar: string;
    sidecarName: string;
  } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [reportError, setReportError] = useState<{ title: string; message: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const demoCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<CaptureSession | null>(null);
  const landmarkerRef = useRef<{ lm: FaceLandmarker; faces: number; delegate: Delegate } | null>(null);
  const trackerRef = useRef(new Tracker());
  const engineRef = useRef(new Engine(getConfig));
  const storeRef = useRef(new SessionStore());
  const audioRef = useRef(new AlertAudio());
  const speechRef = useRef<SpeechListener | null>(null);
  const stopLoopRef = useRef<(() => void) | null>(null);
  /** The options of the running frame loop, kept so Resume can restart it without recalibrating. */
  const loopOptsRef = useRef<FrameLoopOptions | null>(null);
  const unwatchRef = useRef<(() => void) | null>(null);
  const demoRef = useRef<DemoPlayer | null>(null);
  const demoRafRef = useRef(0);
  const endSessionRef = useRef<() => Promise<void>>(async () => {});
  const lastUiRef = useRef(0);
  const lastTimelineRef = useRef(-Infinity);
  const lastGazeRef = useRef(-Infinity);
  /** Short in-memory ring of tiny eye crops for the before / during / after strip. Never persisted. */
  const stripRef = useRef(new StripRing());
  const latestFrameRef = useRef<LatestFrame | null>(null);
  /** Evidence encodes asynchronously; report generation and wipe await every active capture. */
  const pendingEvidenceRef = useRef(new Set<Promise<void>>());
  /** Debounced picture-quality state. Read inside the frame loop, so it lives in a ref. */
  const qualityRef = useRef(new QualityTracker());
  const lastQualityRef = useRef(-Infinity);
  const qualityCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const lastAlertRef = useRef<string | null>(null);
  const originRef = useRef<number | null>(null);
  const runIdRef = useRef(0);
  const speechEnabledRef = useRef(false);
  speechEnabledRef.current = speechEnabled;
  /** True while the current calibration is the first one of a session (cancelling then discards the session). */
  const firstRunRef = useRef(true);
  const contentRef = useRef<HTMLDivElement>(null);
  const wipeBtnRef = useRef<HTMLButtonElement>(null);
  const firstScreenRef = useRef(true);
  const prevBandRef = useRef<string | null>(null);

  // Out-of-frame and possible-phone-use checks. They read the tracker output and never change the engine.
  const monitoring = useInterviewMonitoring({
    store: storeRef.current,
    checks,
    getDetectorConfig: getConfig,
    announce: setAnnouncement,
    beep: () => audioRef.current.beep(),
  });
  /** A stable handle, so callbacks that must not change identity can reach the monitoring hook. */
  const monRef = useRef<InterviewMonitoring>(monitoring);
  monRef.current = monitoring;

  // Recover data left from before a reload.
  useEffect(() => {
    const store = storeRef.current;
    void store.open().then(() => {
      if (store.hasData()) {
        setSession('ended');
        setRecovered(true);
        setEventCount(store.events.length);
        monRef.current.refresh();
      }
    });
  }, []);

  // Browsers block audio until a user gesture. Unlock on the first click or key press.
  useEffect(() => {
    const unlock = () => audioRef.current.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // New alert: sound and stamp. Text alternative is in AlertBanner.
  useEffect(() => {
    const a = alerts[alerts.length - 1];
    if (!a || a.id === lastAlertRef.current) return;
    lastAlertRef.current = a.id;
    audioRef.current.play(a.type);
    setStampAlert({ id: a.id, type: a.type });
  }, [alerts]);

  // Setup screen: follow camera (and microphone, if speech is on) permission and refresh the camera list.
  useEffect(() => {
    if (screen !== 'setup') return;
    void listCameras()
      .then(setCameras)
      .catch(() => {});
    const offCam = watchPermission('camera', setCameraPerm);
    const offMic = speechEnabled && setupSource !== 'demo' ? watchPermission('microphone', setMicPerm) : () => {};
    return () => {
      offCam();
      offMic();
    };
  }, [screen, speechEnabled, setupSource]);

  useEffect(() => {
    applyTheme(theme, document.documentElement);
    saveTheme(theme, window.localStorage);
  }, [theme]);

  // Calibration finished (the tracker froze a baseline): move on to the dashboard.
  useEffect(() => {
    if (screen === 'calibration' && track?.baseline) {
      setScreen('dashboard');
      setAnnouncement('Calibration complete. Live dashboard.');
      storeRef.current.logAudit('calibration_finished', 'Calibration finished. The baseline was measured.');
    }
  }, [screen, track?.baseline]);

  // Screen change: update the page title and move focus to the new screen's heading, so keyboard and
  // screen reader users are not left on an element that has just been removed.
  useEffect(() => {
    document.title = SCREEN_TITLE[screen];
    if (firstScreenRef.current) {
      firstScreenRef.current = false;
      return;
    }
    document.getElementById(`screen-${screen}`)?.focus();
  }, [screen]);

  // Announce confidence band changes politely, once the new band has held for a moment (no per-tick chatter).
  const band = engineState?.band;
  // Not while the picture is unusable: the gauge falls back to Normal then, and that must not talk over the notice.
  const bandTracked = screen === 'dashboard' && !!engineState && !engineState.calibrating && quality === 'ok';
  useEffect(() => {
    if (!bandTracked || !band) {
      prevBandRef.current = null;
      return;
    }
    if (prevBandRef.current === null) {
      prevBandRef.current = band;
      return;
    }
    if (prevBandRef.current === band) return;
    const id = setTimeout(() => {
      prevBandRef.current = band;
      setAnnouncement(`Confidence band: ${BAND_WORD[band]}.`);
    }, 1500);
    return () => clearTimeout(id);
  }, [band, bandTracked]);

  // While the report preview is open, make the rest of the page inert so focus cannot leave the dialog.
  useEffect(() => {
    contentRef.current?.toggleAttribute('inert', previewOpen);
  }, [previewOpen]);

  // Start fetching the report builder as soon as a session begins (calibration or dashboard, never on the Landing
  // or Setup screens), so ending a session still works if the network drops later. A failed download is ignored
  // here and tried again when a screen is entered or the connection returns. endSession reports a failure that
  // is still there when the user ends the session.
  useEffect(() => {
    if (screen !== 'calibration' && screen !== 'dashboard') return;
    preloadReport();
    window.addEventListener('online', preloadReport);
    return () => window.removeEventListener('online', preloadReport);
  }, [screen]);

  /** Write quality events into the session meta as intervals in session time. No-op before a session exists. */
  const recordQuality = useCallback((events: QualityEvent[]) => {
    const store = storeRef.current;
    const origin = originRef.current;
    if (events.length === 0 || !store.meta || origin === null) return;
    void store.setMeta({ ...store.meta, quality: applyQualityEvents(store.meta.quality ?? [], events, origin) });
  }, []);

  /** Forget the quality state (pause, stop, new source). An open bad period is closed now and recorded. */
  const resetQuality = useCallback(() => {
    recordQuality(qualityRef.current.reset(performance.now()));
    lastQualityRef.current = -Infinity;
    setQuality('ok');
  }, [recordQuality]);

  const stopSpeech = useCallback(() => {
    speechRef.current?.stop();
    speechRef.current = null;
    setInterim('');
  }, []);

  const stopDemoLoop = useCallback(() => {
    cancelAnimationFrame(demoRafRef.current);
    demoRef.current = null;
    setDemoOn(false);
    setDemoPhase('');
    setDemoProgress(0);
    const o = overlayRef.current;
    o?.getContext('2d')?.clearRect(0, 0, o.width, o.height);
  }, []);

  const teardown = useCallback(() => {
    stopLoopRef.current?.();
    stopLoopRef.current = null;
    loopOptsRef.current = null;
    unwatchRef.current?.();
    unwatchRef.current = null;
    monRef.current.closeOpen();
    stopSpeech();
    stopStream(sessionRef.current?.stream);
    sessionRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    const c = overlayRef.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    resetQuality();
  }, [stopSpeech, resetQuality]);

  const stop = useCallback(() => {
    runIdRef.current++;
    teardown();
    setPhase('idle');
    setPaused(false);
    setTrack(null);
    setStats(null);
  }, [teardown]);

  const startSpeech = useCallback(() => {
    // Opt-in only: without it, SpeechRecognition is never constructed and no mic is requested.
    if (!speechEnabledRef.current) {
      setSpeech({ status: 'idle' });
      return;
    }
    const engine = engineRef.current;
    const listener: SpeechListener = new SpeechListener({
      onStatus: (status, detail) => setSpeech({ status, detail }),
      onInterim: setInterim,
      onFinal: (text, t) => {
        engine.addTranscript(text, t);
        trackerRef.current.setSpeechCadence(listener.cadenceWpm());
        setLines((l) => [...l.slice(-30), text]);
      },
      onSpeechStart: (t) => engine.onSpeechStart(t, trackerRef.current.getBaseline()?.speechCadenceWpm ?? null),
      onSpeechEnd: (t) => engine.onSpeechEnd(t),
    });
    speechRef.current = listener;
    if (!SpeechListener.supported()) {
      setSpeech({ status: 'unsupported', detail: 'Speech recognition is not available in this browser.' });
      return;
    }
    listener.start();
  }, []);

  /**
   * Per-frame bookkeeping for the gaze summary and the eye strip: remember the latest frame, store the
   * baseline once, log gaze at about 5 Hz after calibration, and feed the strip ring. It must never throw,
   * because it runs inside the frame loop.
   */
  const observe = useCallback((out: TrackOutput, frame: FrameSource, t: number, origin: number) => {
    try {
      latestFrameRef.current = { frame, landmarks: out.landmarks, wallMs: performance.now() };
      const store = storeRef.current;
      if (out.baseline) store.noteBaseline(out.baseline);
      if (out.sample && out.baseline && t - lastGazeRef.current >= GAZE_LOG_INTERVAL_MS) {
        lastGazeRef.current = t;
        store.addGazePoint({ tMs: t - origin, ah: out.sample.ah, av: out.sample.av });
      }
      if (out.baseline) stripRef.current.maybeCapture(frame, out.landmarks, t - origin);
    } catch {
      /* the gaze log and strip are extras: never disturb tracking */
    }
  }, []);

  /**
   * Picture-quality check. About twice a second it draws the frame the loop already has onto a small detached
   * canvas, averages that down to the 64x36 analysis grid and classifies it, using the current state so a state is
   * only left through its wider exit limits. When the debounced state changes it updates the notice, announces once
   * (politely), and records the bad period in the session meta. Nothing here may throw into the frame loop.
   * In development it also logs the raw numbers ([quality] in the console, window.__foveaQuality) for tuning.
   */
  const checkQuality = useCallback(
    (frame: HTMLCanvasElement, t: number) => {
      if (t - lastQualityRef.current < QUALITY_CONFIG.sampleIntervalMs) return;
      lastQualityRef.current = t;
      try {
        let ctx = qualityCtxRef.current;
        const cw = QUALITY_CONFIG.captureWidth;
        const ch = QUALITY_CONFIG.captureHeight;
        if (!ctx) {
          const c = document.createElement('canvas');
          c.width = cw;
          c.height = ch;
          ctx = c.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          qualityCtxRef.current = ctx;
        }
        ctx.drawImage(frame, 0, 0, cw, ch);
        const m = measureSample(ctx.getImageData(0, 0, cw, ch).data, cw, ch);
        const raw = classifyQuality(m, QUALITY_CONFIG, qualityRef.current.state);
        const upd = qualityRef.current.push(raw, t);
        if (import.meta.env.DEV) {
          // Development only (removed from the production build): raw numbers to tune the limits on real hardware.
          const row = qualityDebugRow(t, m, raw, upd.state);
          console.debug('[quality]', formatQualityRow(row));
          const w = window as unknown as { __foveaQuality?: QualityDebugRow[] };
          w.__foveaQuality = trimHistory([...(w.__foveaQuality ?? []), row], QUALITY_CONFIG.debugHistory);
        }
        if (!upd.changed) return;

        recordQuality(upd.events);
        setQuality(upd.state);
        setAnnouncement(qualityAnnouncement(upd.state));
        if (upd.state !== 'ok' && upd.from === 'ok') {
          monRef.current.logIssue('video_unusable');
          // The video just became unusable. Drop what the engine and tracker built up so far, so black or blurry
          // frames cannot add to an alert, and stop any evidence capture that is still pending.
          engineRef.current.reset();
          trackerRef.current.samples.length = 0;
          stripRef.current.clear();
          latestFrameRef.current = null;
        } else if (upd.state === 'ok') {
          // Recovered: clear once more and carry on. No recalibration.
          trackerRef.current.samples.length = 0;
        }
      } catch {
        /* a failed quality sample is skipped. It must never break the frame loop. */
      }
    },
    [recordQuality],
  );

  /** Grab and annotate the frame for an alert, then store the event. Never blocks the frame loop. */
  const captureEvidence = useCallback(
    async (a: AlertEvent, out: TrackOutput, frameSource: FrameSource, origin: number) => {
      const tMs = a.tMs - origin;
      storeRef.current.logAudit('alert', alertText(a.type, a.confidence, tMs));
      const label = ALERT_LABEL[a.type];
      // All three grabs below read the frame synchronously in this same tick, before any await,
      // so the photo, the close-up and the "during" crop all match the alert. Each one fails to null.
      const annotating = annotateFrame(frameSource, out.landmarks, out.sample, {
        label,
        confidence: a.confidence,
        tMs,
        frameMirrored: out.frameMirrored === true,
      }).catch(() => null);
      const closing = captureEyeCloseup(frameSource, out.landmarks, out.sample, out.frameMirrored === true).catch(() => null);
      const during = stripRef.current.during(frameSource, out.landmarks);
      let before: StripFrame[] = [];
      try {
        before = stripRef.current.before(tMs);
      } catch {
        before = [];
      }
      const ann = await annotating;
      const eye = await closing;
      const duringFrame = await during;
      const baseline = out.baseline;
      const gaze = out.sample
        ? { ah: out.sample.ah, av: out.sample.av, direction: classifyGaze(out.sample.ah, out.sample.av, baseline) }
        : null;
      const strip: StripFrame[] = [...before, ...(duringFrame ? [duringFrame] : [])];
      const ev: EvidenceEvent = {
        id: a.id,
        type: a.type,
        tMs,
        confidence: a.confidence,
        signals: a.signals,
        contributions: a.contributions,
        transcript: a.transcript,
        contradiction: a.contradiction,
        manual: a.manual,
        explanation: explain({ type: a.type, signals: a.signals, contradiction: a.contradiction, manual: a.manual }),
        image: ann?.blob ?? null,
        imageSize: ann ? [ann.width, ann.height] : null,
        eyeImage: eye?.blob ?? null,
        eyeImageSize: eye ? [eye.width, eye.height] : null,
        strip,
        gaze,
      };
      await storeRef.current.addEvent(ev);
      setEventCount(storeRef.current.events.length);
      // Fill the "after" crops later. They attach only if the event still holds its images.
      stripRef.current.scheduleAfter(
        () => latestFrameRef.current,
        (f) => void storeRef.current.attachStripFrame(a.id, f),
      );
    },
    [],
  );

  const queueEvidence = useCallback(
    (alert: AlertEvent, out: TrackOutput, frameSource: FrameSource, origin: number) => {
      const pending = captureEvidence(alert, out, frameSource, origin);
      pendingEvidenceRef.current.add(pending);
      void pending.then(
        () => pendingEvidenceRef.current.delete(pending),
        () => pendingEvidenceRef.current.delete(pending),
      );
    },
    [captureEvidence],
  );

  const waitForEvidence = useCallback(async () => {
    await Promise.allSettled([...pendingEvidenceRef.current]);
  }, []);

  const start = useCallback(
    async (source: SourceKind, camId?: string, frameMirrored = sourceMirrored) => {
      const runId = ++runIdRef.current;
      firstRunRef.current = originRef.current === null;
      teardown();
      setError(null);
      setReportError(null);
      setTrack(null);
      setEngineState(null);
      setKind(source);
      setPaused(false);
      setPhase('loading');
      // Every start measures a fresh baseline, so it always begins on the calibration screen.
      setScreen('calibration');
      try {
        const captured =
          source === 'webcam'
            ? await startWebcam(camId)
            : await startScreenShare(speechEnabledRef.current);
        if (runId !== runIdRef.current) {
          stopStream(captured.stream);
          return;
        }
        sessionRef.current = captured;
        monRef.current.attachStream(captured.stream);
        setHasAudio(captured.hasAudio);

        const video = videoRef.current!;
        const signal = await attachVideoStream(video, captured.stream, 5000, source === 'screen' ? 'SHARED VIDEO' : 'CAMERA');
        if (import.meta.env.DEV) console.info('[capture] video signal ready', signal);

        unwatchRef.current = watchStreamEnd(captured.stream, () => {
          if (runId !== runIdRef.current) return;
          runIdRef.current++; // also cancels a start that is still loading the model
          teardown();
          setPhase('idle');
          setPaused(false);
          setError('SIGNAL LOST. The camera or shared window stopped. Select a source to continue.');
          setScreen(originRef.current !== null ? 'dashboard' : 'setup');
        });

        if (source === 'webcam') {
          try {
            setCameras(await listCameras());
          } catch {
            // The selected stream is already delivering frames; a later enumeration failure must not stop it.
          }
          setDeviceId(captured.deviceId ?? camId ?? '');
        }

        const faces = source === 'screen' ? 4 : 1;
        if (!landmarkerRef.current || landmarkerRef.current.faces !== faces) {
          landmarkerRef.current?.lm.close();
          const loaded = await loadLandmarker(faces);
          landmarkerRef.current = { lm: loaded.landmarker, faces, delegate: loaded.delegate };
        }
        if (runId !== runIdRef.current) return;
        setDelegate(landmarkerRef.current.delegate);

        // Begin the evidence session only now that capture and the model are ready, so a failed start
        // leaves no half-created session. Later source switches continue the same session.
        const store = storeRef.current;
        if (originRef.current === null) {
          originRef.current = performance.now();
          const monitoringMeta = monRef.current.begin(originRef.current);
          await store.setMeta({
            key: 'session',
            startedAt: Date.now(),
            source: SOURCE_LABEL[source],
            durationMs: 0,
            degraded: [],
            speech: speechEnabledRef.current ? 'enabled' : 'not-enabled',
            quality: [],
            monitoring: monitoringMeta,
          });
          setSession('active');
          store.logAudit('session_started', `Session started (${SOURCE_LABEL[source]}, speech analysis ${speechEnabledRef.current ? 'on' : 'off'}).`);
        } else if (store.meta && !store.meta.source.includes(SOURCE_LABEL[source])) {
          await store.setMeta({ ...store.meta, source: `${store.meta.source}, ${SOURCE_LABEL[source]}` });
          store.logAudit('source_switched', `Source switched to ${SOURCE_LABEL[source]}.`);
        }
        if (runId !== runIdRef.current) return;

        trackerRef.current.setFrameMirrored(frameMirrored);
        trackerRef.current.reset();
        engineRef.current.reset();
        lastTimelineRef.current = -Infinity;
        lastGazeRef.current = -Infinity;
        startSpeech();

        const lm = landmarkerRef.current.lm;
        const loopOpts: FrameLoopOptions = {
          video,
          onStats: setStats,
          onFrameUnavailable: (t) => {
            const tracker = trackerRef.current;
            const es = engineRef.current.step({
              nowMs: t,
              samples: tracker.samples,
              baseline: tracker.getBaseline(),
              status: 'no-subject',
            });
            if (t - lastUiRef.current > 100) {
              lastUiRef.current = t;
              setEngineState(es);
              setTrack((previous) => (previous ? { ...previous, status: 'no-subject', sample: null } : previous));
            }
          },
          process: (frame, t) => {
            checkQuality(frame, t);
            const bad = qualityRef.current.state !== 'ok';
            const result = lm.detectForVideo(frame, t);
            const tracker = trackerRef.current;
            const out = tracker.update(result, t, video.videoWidth / video.videoHeight);
            if (bad) {
              // While the picture is unusable, nothing it produces may be kept. Before calibration has finished
              // the whole measurement restarts (so its 10 s only count good video). Afterwards the sample buffer
              // is emptied every tick, the same way Resume does it, and the baseline is left alone.
              if (out.baseline) tracker.samples.length = 0;
              else tracker.reset();
            }
            try {
              monRef.current.feed(
                {
                  tMs: t,
                  status: out.status,
                  sample: out.sample,
                  faceBoxes: out.faceBoxes,
                  trackedIndex: out.trackedIndex,
                  baseline: out.baseline,
                  videoUsable: !bad,
                },
                frame,
              );
            } catch {
              /* the interview checks are extras: never disturb tracking */
            }
            const es = engineRef.current.step({
              nowMs: t,
              samples: tracker.samples,
              baseline: out.baseline,
              status: out.status,
            });
            const origin = originRef.current ?? t;
            // No gaze log, strip crops, photos, close-ups or alerts from a period of unusable video.
            if (!bad) observe(out, video, t, origin);
            if (es.alert && !bad) {
              const a = es.alert;
              setAlerts((prev) => [...prev, a]);
              queueEvidence(a, out, video, origin);
            }
            // The timeline stays gap-free: during a bad period (after calibration) it keeps a point per second.
            if ((es.active || (bad && !!out.baseline)) && t - lastTimelineRef.current >= 1000) {
              lastTimelineRef.current = t;
              storeRef.current.addTimelinePoint({ tMs: t - origin, confidence: es.smoothed });
            }
            const canvas = overlayRef.current;
            if (canvas) {
              if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
              if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
              drawOverlay(canvas, out);
            }
            if (t - lastUiRef.current > 100) {
              lastUiRef.current = t;
              setTrack(out);
              setEngineState(es);
              setContradiction(es.contradiction);
            }
          },
        };
        loopOptsRef.current = loopOpts;
        stopLoopRef.current = startFrameLoop(loopOpts);
        setPhase('running');
      } catch (e) {
        if (runId !== runIdRef.current) return;
        teardown();
        setPhase('idle');
        const issue = cameraIssueFor(e);
        if (issue) monRef.current.logIssue(issue);
        setError(e instanceof CaptureError ? e.message : 'TRACKING FAILED TO START. Reload the page and retry.');
        // Back to setup if nothing was started yet, otherwise back to the session that was already running.
        setScreen(originRef.current !== null ? 'dashboard' : 'setup');
      }
    },
    [teardown, startSpeech, queueEvidence, observe, checkQuality, sourceMirrored],
  );

  /** Pause analysis. The camera and the calibrated baseline are kept, so resuming needs no recalibration. */
  const pause = useCallback(() => {
    if (phase !== 'running' || paused || demoOn) return;
    stopLoopRef.current?.();
    stopLoopRef.current = null;
    stopSpeech(); // do not keep sending microphone audio to the speech service while paused
    resetQuality(); // the picture check restarts after Resume, and an open bad period is closed now
    setPaused(true);
    monRef.current.setPaused(true);
    storeRef.current.logAudit('paused', 'Analysis paused. The camera stays on.');
    setAnnouncement('Analysis paused. The camera stays on.');
  }, [phase, paused, demoOn, stopSpeech, resetQuality]);

  const resume = useCallback(() => {
    const opts = loopOptsRef.current;
    if (!paused || !opts || !sessionRef.current) return;
    // Drop live state from before the break so stale data cannot raise an alert. The session record
    // (events, timeline) and the baseline are untouched.
    engineRef.current.reset();
    trackerRef.current.samples.length = 0;
    lastTimelineRef.current = -Infinity;
    lastGazeRef.current = -Infinity;
    startSpeech();
    stopLoopRef.current = startFrameLoop(opts);
    setPaused(false);
    monRef.current.setPaused(false);
    storeRef.current.logAudit('resumed', 'Analysis resumed.');
    setAnnouncement('Analysis resumed.');
  }, [paused, startSpeech]);

  /** Demo Mode: replay the scripted scenario through the real detectors, fusion and alert gate. */
  const startDemo = useCallback(async () => {
    stop();
    setSelectedKey(null);
    setError(null);
    setReportError(null);
    firstRunRef.current = true;
    setKind(null);
    setScreen('calibration');
    const store = storeRef.current;
    const base = performance.now();
    originRef.current = base;
    await store.setMeta({
      key: 'session',
      startedAt: Date.now(),
      source: DEMO_SOURCE,
      durationMs: 0,
      degraded: ['Simulated data: no camera or microphone was used'],
      speech: 'demo',
    });
    store.logAudit('session_started', 'Session started (simulated demo, speech analysis off).');
    setSession('active');
    setAlerts([]);
    setLines([]);
    setContradiction(null);
    setEngineState(null);
    setTrack(null);
    setEventCount(0);
    setSpeech({ status: 'idle' });
    engineRef.current.reset();
    lastTimelineRef.current = -Infinity;
    lastGazeRef.current = -Infinity;

    const player = new DemoPlayer(buildScenario(), engineRef.current, base, (text) => setLines((l) => [...l, text]));
    demoRef.current = player;
    setDemoOn(true);

    const tick = () => {
      const p = demoRef.current;
      if (!p) return;
      demoRafRef.current = requestAnimationFrame(tick);
      const now = performance.now();
      const r = p.advance(now);

      if (r.track && r.engine && r.track.sample && r.track.landmarks) {
        const face = demoCanvasRef.current;
        const overlay = overlayRef.current;
        if (face) drawDemoFace(face, r.track.landmarks, r.track.sample);
        if (overlay) {
          if (overlay.width !== DEMO_W) overlay.width = DEMO_W;
          if (overlay.height !== DEMO_H) overlay.height = DEMO_H;
          drawOverlay(overlay, r.track);
        }
        if (face) observe(r.track, face, r.t, base);
        for (const a of r.alerts) {
          setAlerts((prev) => [...prev, a]);
          if (face) queueEvidence(a, r.track, face, base);
        }
        if (r.engine.active && r.t - lastTimelineRef.current >= 1000) {
          lastTimelineRef.current = r.t;
          storeRef.current.addTimelinePoint({ tMs: r.t - base, confidence: r.engine.smoothed });
        }
        if (now - lastUiRef.current > 100) {
          lastUiRef.current = now;
          setTrack(r.track);
          setEngineState(r.engine);
          setContradiction(r.engine.contradiction);
          setDemoPhase(r.phase);
          setDemoProgress(r.progress);
        }
      }

      if (r.done) {
        cancelAnimationFrame(demoRafRef.current);
        void endSessionRef.current();
      }
    };
    demoRafRef.current = requestAnimationFrame(tick);
  }, [stop, queueEvidence, observe]);

  // Record degraded modes so the report can list them.
  useEffect(() => {
    if (phase !== 'running') return;
    const store = storeRef.current;
    if (delegate === 'CPU') store.noteDegraded('CPU delegate (slower tracking)');
    if (stats?.targetFps === 15) store.noteDegraded('Frame rate reduced to 15 FPS');
    // Leaving speech off is a choice, not a degraded mode. The report states the choice on its own line.
    if (speechEnabled && (speech.status === 'unsupported' || speech.status === 'denied' || speech.status === 'error')) {
      store.noteDegraded('No transcript (visual signals only)');
    }
    if (kind === 'screen' && speechEnabled && !hasAudio) store.noteDegraded('Screen capture without shared audio');
  }, [phase, delegate, stats?.targetFps, speech.status, kind, hasAudio, speechEnabled]);

  useEffect(
    () => () => {
      runIdRef.current++;
      cancelAnimationFrame(demoRafRef.current);
      teardown();
      landmarkerRef.current?.lm.close();
    },
    [teardown],
  );

  const endSession = useCallback(async () => {
    setBuilding(true);
    setError(null);
    setReportError(null);
    try {
      // Get the report builder first. If it cannot be loaded (offline, and it was never preloaded), stop here
      // before anything is ended, so the session and its data are untouched and the user can reconnect and retry.
      let reportModule: Awaited<ReturnType<typeof loadReport>>;
      try {
        reportModule = await loadReport();
      } catch {
        setReportError({
          title: 'REPORT BUILDER NOT LOADED',
          message:
            'The code that builds the PDF could not be downloaded. It is fetched from this site once per visit, and the network is unavailable or the download failed. Nothing is lost: your session data is safe on this device. Reconnect, then press Try again.',
        });
        return;
      }
      stopDemoLoop();
      stop();
      await waitForEvidence(); // include every alert already being encoded before the report snapshots store state
      const store = storeRef.current;
      const origin = originRef.current;
      if (store.meta && origin !== null) {
        store.meta = { ...store.meta, durationMs: Math.max(store.meta.durationMs, performance.now() - origin) };
      }
      await store.flush();

      const meta = store.meta;
      const events = [...store.events].sort((a, b) => a.tMs - b.tMs);
      const durationMs = meta?.durationMs ?? 0;
      const timelinePng = drawTimeline(store.timeline, events, durationMs);
      const images: Record<string, string> = {};
      const eyeImages: Record<string, string> = {};
      const strips: Record<string, StripAsset[]> = {};
      for (const e of events) {
        if (e.image) images[e.id] = await blobToDataUrl(e.image);
        if (e.eyeImage) eyeImages[e.id] = await blobToDataUrl(e.eyeImage);
        if (e.strip && e.strip.length > 0) {
          strips[e.id] = [];
          for (const f of e.strip) {
            strips[e.id].push({
              slot: f.slot,
              offsetMs: f.offsetMs,
              width: f.width,
              height: f.height,
              dataUrl: await blobToDataUrl(f.blob),
            });
          }
        }
      }
      const incidentImages: Record<string, { dataUrl: string; width: number; height: number }> = {};
      for (const i of store.incidents) {
        if (i.snapshot && i.snapshotSize) {
          incidentImages[i.id] = { dataUrl: await blobToDataUrl(i.snapshot), width: i.snapshotSize[0], height: i.snapshotSize[1] };
        }
      }
      // The strip ring is for this session only. Events keep their own crops, the ring and its timers are cleared.
      stripRef.current.clear();

      const { buildReport, newCaseId } = reportModule;
      const caseId = report?.caseId ?? meta?.monitoring?.sessionId ?? newCaseId();
      const cfg = getConfig();
      store.logAudit('report_generated', `Report generated for case ${caseId}.`);
      const generatedAt = Date.now();
      const sourceName = meta?.source ?? 'Unknown';
      const degraded = meta?.degraded ?? [];
      const simulated = sourceName === DEMO_SOURCE;
      const speechAnalysis =
        simulated || degraded.some((d) => d.startsWith('Speech analysis off')) ? 'off' : recovered ? 'unknown' : speechEnabledRef.current ? 'on' : 'off';
      const integrity = await buildIntegrity(
        {
          caseId,
          events,
          audit: store.audit,
          startedAt: meta?.startedAt ?? generatedAt,
          endedAt: generatedAt,
          generatedAt,
          durationMs,
          source: sourceName,
          simulated,
          speechAnalysis,
          baselineBlinkRatePerMin: meta?.baseline?.blinkRatePerMin ?? null,
          baselineEyeContactRatio: meta?.baseline?.eyeContactRatio ?? null,
          appVersion: APP_VERSION,
          config: cfg,
          degraded,
          imageCap: MAX_STORED_IMAGES,
        },
        getDigest(),
      );
      const built = buildReport(
        {
          caseId,
          startedAt: meta?.startedAt ?? Date.now(),
          durationMs,
          source: sourceName,
          events,
          timeline: store.timeline,
          degraded,
          integrity,
          cfg: {
            alertThreshold: cfg.alert.threshold,
            cooldownMs: cfg.alert.cooldownMs,
            alpha: cfg.smoothingAlpha,
            aiSustainMs: cfg.aiDetected.sustainMs,
          },
          gaze: store.gaze,
          baseline: meta?.baseline ?? null,
          speech: meta?.speech,
          quality: meta?.quality,
          incidents: meta?.monitoring || store.incidents.length > 0 ? [...store.incidents] : undefined,
          monitoring: meta?.monitoring,
        },
        { timelinePng, images, eyeImages, strips, incidentImages },
      );
      const filename = `fovea-${caseId}.pdf`;
      const pdfSha256 = await sha256Hex(new Uint8Array(await built.blob.arrayBuffer()), getDigest());
      const sidecar = sidecarText(buildSidecar(integrity, { filename, sha256: pdfSha256 }, generatedAt));
      setReport({ blob: built.blob, filename, caseId, integrity, pdfSha256, sidecar, sidecarName: sidecarFilename(caseId) });
      store.logAudit('report_previewed', 'Report preview opened.');
      setPreviewOpen(true);
      originRef.current = null;
      setSession('ended');
      setScreen('dashboard');
    } catch {
      storeRef.current.logAudit('report_failed', 'The report could not be built.');
      setReportError({
        title: 'REPORT FAILED',
        message:
          'The report could not be built. Your session data is still stored on this device. Press Try again. If it keeps failing, wipe the session and start a new one.',
      });
    } finally {
      setBuilding(false);
    }
  }, [stop, stopDemoLoop, report, recovered, waitForEvidence]);
  endSessionRef.current = endSession;

  /** Discard the session. A full wipe also resets consent and the speech choice, then returns to setup. */
  const resetSession = useCallback(
    async (resetChoices: boolean) => {
      stopDemoLoop();
      stop();
      setSelectedKey(null);
      await waitForEvidence();
      stripRef.current.clear();
      latestFrameRef.current = null;
      try {
        await storeRef.current.wipe();
      } catch {
        setError('WIPE FAILED. Stored data could not be removed from this device. Close other tabs using Fovea, then retry.');
        setScreen('dashboard');
        return;
      }
      monRef.current.reset();
      originRef.current = null;
      engineRef.current.reset();
      trackerRef.current.reset();
      setAlerts([]);
      setLines([]);
      setContradiction(null);
      setEngineState(null);
      setStampAlert(null);
      setReport(null);
      setPreviewOpen(false);
      setEventCount(0);
      setRecovered(false);
      setSession('none');
      setConfirmWipe(false);
      setError(null);
      setReportError(null);
      setSpeech({ status: 'idle' });
      if (resetChoices) {
        setSpeechEnabled(false);
        setSourceMirrored(false);
        setChecks(DEFAULT_CHECKS);
        setConsented(false);
        setSetupSource('webcam');
      }
      setScreen('setup');
    },
    [stop, stopDemoLoop, waitForEvidence],
  );
  const wipe = useCallback(() => resetSession(true), [resetSession]);

  const openPreview = useCallback(() => {
    storeRef.current.logAudit('report_previewed', 'Report preview opened.');
    setPreviewOpen(true);
  }, []);
  // Stable so ReportPreview can retain focus correctly while this component rerenders.
  const closePreview = useCallback(() => setPreviewOpen(false), []);

  const cancelCalibration = useCallback(() => {
    if (firstRunRef.current) {
      // First calibration of a session: nothing worth keeping, go back to setup with the choices intact.
      void resetSession(false);
    } else {
      // Re-calibrating inside a running session: keep the session and its data.
      stopDemoLoop();
      stop();
      setScreen('dashboard');
    }
  }, [resetSession, stop, stopDemoLoop]);

  const beginFromSetup = useCallback(() => {
    if (!consented) return;
    setError(null);
    if (setupSource === 'demo') void startDemo();
    else void start(setupSource, setupSource === 'webcam' ? deviceId || undefined : undefined);
  }, [consented, setupSource, deviceId, start, startDemo]);

  const checkCamera = useCallback(async () => {
    setCheckingCamera(true);
    setError(null);
    try {
      setCameras(await requestCameraAccess(deviceId || undefined));
    } catch (e) {
      setError(e instanceof CaptureError ? e.message : 'CAMERA CHECK FAILED. Retry, or choose another source.');
    } finally {
      setCheckingCamera(false);
    }
  }, [deviceId]);

  const toggleMute = useCallback(() => {
    const next = !audioRef.current.muted;
    audioRef.current.muted = next;
    setMuted(next);
  }, []);

  const live = phase === 'running' || demoOn;

  // Keyboard: D debug, M mute, 1 and 2 raise a manual scenario (dashboard only). Neither bypasses the 75% rule.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!shortcutsOn) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        el &&
        ((el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range') ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          el.isContentEditable)
      )
        return;
      const k = e.key.toLowerCase();
      if (k === 'd') setDebug((v) => !v);
      else if (k === 'm') toggleMute();
      else if (k === '1' && live && !paused && screen === 'dashboard' && qualityRef.current.state === 'ok')
        engineRef.current.force('AI_DETECTED', performance.now());
      else if (k === '2' && live && !paused && screen === 'dashboard' && qualityRef.current.state === 'ok')
        engineRef.current.force('FALSE', performance.now());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [live, paused, screen, shortcutsOn, toggleMute]);

  const onStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || phase !== 'running' || paused) return;
    trackerRef.current.requestLock([(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height]);
  };

  const getSamples = useCallback(() => demoRef.current?.buffer ?? trackerRef.current.samples, []);
  const getPoints = useCallback(() => storeRef.current.timeline, []);
  const sessionLog = useSessionLog(storeRef.current, monitoring.incidents);
  /** Session clock: wall time since the session began (matches event times and the report length). */
  const getElapsedMs = useCallback(
    () => (originRef.current !== null ? performance.now() - originRef.current : (storeRef.current.meta?.durationMs ?? 0)),
    [],
  );

  // Keyboard alternative to clicking a face in the video: lock the next detected face, or release the lock.
  const lockNextFace = useCallback(() => {
    const boxes = track?.faceBoxes ?? [];
    if (boxes.length === 0) return;
    const next = boxes[((track?.trackedIndex ?? -1) + 1) % boxes.length];
    trackerRef.current.requestLock([next.x + next.w / 2, next.y + next.h / 2]);
  }, [track]);
  const releaseFaceLock = useCallback(() => trackerRef.current.releaseLock(), []);

  const running = phase === 'running';
  const isCal = screen === 'calibration';
  const isDash = screen === 'dashboard';
  const showLive = isCal || isDash;
  const aspect = demoOn
    ? `${DEMO_W} / ${DEMO_H}`
    : videoRef.current?.videoWidth
      ? `${videoRef.current.videoWidth} / ${videoRef.current.videoHeight}`
      : '16 / 9';
  const calibrating = !engineState || engineState.calibrating;
  const calStep: CalibrationStep = demoOn
    ? 'measuring'
    : phase === 'loading'
      ? 'loading'
      : quality !== 'ok'
        ? 'video'
        : !track?.sample
          ? 'waiting'
          : 'measuring';
  // Only a real fault when the user asked for speech. A deliberate "off" is shown as a neutral status.
  const speechOff = running && !paused && speechEnabled && speech.status !== 'listening';
  const sourcesBlocked = !consented || phase === 'loading' || session === 'ended' || building || demoOn;
  const canStart = phase === 'idle' && !demoOn && session === 'active' && !building;
  const runState: RunState = demoOn
    ? 'demo'
    : paused
      ? 'paused'
      : phase === 'loading'
        ? 'loading'
        : running
          ? 'live'
          : session === 'ended'
            ? 'ended'
            : 'stopped';

  return (
    <>
      {showLive && (
        <a
          href="#live-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:border focus:border-phosphor focus:bg-void focus:px-3 focus:py-2 focus:text-phosphor"
        >
          Skip to live panels
        </a>
      )}
      <div ref={contentRef} className="mx-auto flex min-h-full max-w-7xl flex-col gap-4 p-4">
      {crtOn && <CrtOverlay />}
      <div className="relative z-10 flex justify-end">
        <ThemeToggle theme={theme} onChange={setTheme} />
      </div>

      {screen === 'landing' && (
        <LandingScreen
          compat={compat}
          storedSession={session !== 'none'}
          onBegin={() => setScreen('setup')}
          onDemo={() => {
            setSetupSource('demo');
            setScreen('setup');
          }}
          onReviewStored={() => setScreen('dashboard')}
        />
      )}

      {screen === 'setup' && (
        <SetupScreen
          compat={compat}
          source={setupSource}
          onSourceChange={(s) => {
            setSetupSource(s);
            setError(null);
          }}
          consented={consented}
          onConsentChange={setConsented}
          speechEnabled={speechEnabled}
          onSpeechChange={setSpeechEnabled}
          checks={checks}
          onChecksChange={(patch) => setChecks((c) => ({ ...c, ...patch }))}
          cameras={cameras}
          deviceId={deviceId}
          onDeviceChange={setDeviceId}
          sourceMirrored={sourceMirrored}
          onSourceMirroredChange={setSourceMirrored}
          cameraPermission={cameraPerm}
          micPermission={micPerm}
          checkingCamera={checkingCamera}
          onCheckCamera={() => void checkCamera()}
          error={error}
          storedSession={session !== 'none'}
          onReviewStored={() => setScreen('dashboard')}
          onStart={beginFromSetup}
          onBack={() => {
            setError(null);
            setScreen('landing');
          }}
        />
      )}

      {isCal && (
        <header>
          <h1 id="screen-calibration" tabIndex={-1} className="font-display text-4xl text-phosphor glow focus:outline-none">
            CALIBRATING BASELINE
          </h1>
          <p className="text-sm text-ink/80">Measuring this person&apos;s normal blink rate and gaze spread. No scores or alerts yet.</p>
        </header>
      )}

      {isDash && (
        <>
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 id="screen-dashboard" tabIndex={-1} className="font-display text-5xl text-phosphor glow focus:outline-none">
                FOVEA
              </h1>
              <p className="text-sm text-ink/80">Real-time gaze observation. Video is analyzed in this browser.</p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <SessionTimer getElapsedMs={getElapsedMs} state={runState} />
              <span
                className={`inline-block border px-2 py-0.5 text-xs uppercase tracking-wider ${
                  speechEnabled && !demoOn ? 'border-amber text-amber' : 'border-phosphor-dim text-ink/80'
                }`}
                aria-label={speechEnabled && !demoOn ? 'Speech analysis on' : 'Speech analysis off'}
              >
                {speechEnabled && !demoOn ? 'SPEECH ON' : 'SPEECH OFF'}
              </span>
            </div>
          </header>

          <div role="group" aria-label="Session controls" className="panel flex flex-wrap items-center gap-2 p-2">
            <button
              className="btn"
              disabled={!canStart}
              onClick={() => void start(kind ?? 'webcam', deviceId || undefined)}
              title="Restart capture from the chosen source. This re-runs the 10 second calibration."
            >
              Start
            </button>
            <button
              className="btn"
              aria-pressed={paused}
              disabled={!running || demoOn || building}
              onClick={paused ? resume : pause}
              title={demoOn ? 'Not available in demo mode' : 'Pause analysis. The camera and baseline are kept.'}
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button
              className="btn"
              disabled={session === 'none' || building || phase === 'loading'}
              onClick={() => void endSession()}
            >
              {building ? 'Building report...' : 'End session + report'}
            </button>
            {demoOn && (
              <button className="btn btn-alert" onClick={() => void wipe()} title="Leave demo mode and discard the simulated session">
                Exit demo
              </button>
            )}
            {demoOn && <span className="text-xs text-ink/80">Pause is not available in demo mode.</span>}

            <span className="mx-1 hidden h-6 border-l border-phosphor-dim sm:inline-block" aria-hidden="true" />

            <button className="btn" disabled={!report} onClick={openPreview}>
              Preview report
            </button>
            {!confirmWipe ? (
              <button
                ref={wipeBtnRef}
                className="btn btn-alert"
                disabled={session === 'none' && !live}
                onClick={() => setConfirmWipe(true)}
              >
                Wipe session data
              </button>
            ) : (
              <span
                role="alertdialog"
                aria-label="Confirm wipe"
                className="flex items-center gap-2 border border-crimson px-2 py-1 text-sm"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setConfirmWipe(false);
                    requestAnimationFrame(() => wipeBtnRef.current?.focus());
                  }
                }}
              >
                Erase all events, photos and the timeline?
                <button className="btn btn-alert" onClick={() => void wipe()} autoFocus>
                  Confirm wipe
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    setConfirmWipe(false);
                    requestAnimationFrame(() => wipeBtnRef.current?.focus());
                  }}
                >
                  Cancel
                </button>
              </span>
            )}
            <button className="btn" aria-pressed={muted} onClick={toggleMute} title="Mute alert sounds (M)">
              {muted ? 'Sound off' : 'Sound on'}
            </button>
            <span className="ml-auto text-sm text-ink/80" aria-live="polite">
              {session !== 'none' ? `${eventCount} flagged event${eventCount === 1 ? '' : 's'} stored on this device` : ''}
            </span>
          </div>

          {!demoOn && (
            <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Input source">
              <span className="text-ink/80">Source (switching re-runs calibration):</span>
              <button
                className="btn"
                disabled={sourcesBlocked || !compat.getUserMedia}
                aria-pressed={running && kind === 'webcam'}
                onClick={() => start('webcam', deviceId || undefined)}
              >
                Local webcam
              </button>
              <button
                className="btn"
                disabled={sourcesBlocked || !compat.getDisplayMedia}
                aria-pressed={running && kind === 'screen'}
                onClick={() => start('screen')}
              >
                Zoom / Teams capture
              </button>
              {kind === 'webcam' && cameras.length > 1 && (
                <label>
                  <span className="sr-only">Camera</span>
                  <select
                    className="border border-phosphor-dim bg-panel px-2 py-1.5 text-sm text-ink"
                    value={deviceId}
                    onChange={(e) => {
                      setDeviceId(e.target.value);
                      start('webcam', e.target.value);
                    }}
                  >
                    {cameras.map((c, i) => (
                      <option key={c.deviceId} value={c.deviceId}>
                        {c.label || `Camera ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {kind !== null && (
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-phosphor"
                    checked={sourceMirrored}
                    disabled={sourcesBlocked}
                    onChange={(e) => {
                      const mirrored = e.target.checked;
                      setSourceMirrored(mirrored);
                      void start('webcam', deviceId || undefined, mirrored);
                    }}
                  />
                  Source pixels mirrored
                </label>
              )}
            </div>
          )}

          <CompatNotice compat={compat} speechEnabled={speechEnabled} />
          {error && <ErrorState message={error} onRetry={kind && session !== 'ended' ? () => start(kind, deviceId || undefined) : undefined} />}
          {reportError && (
            <ErrorState
              title={reportError.title}
              message={reportError.message}
              retryLabel="Try again"
              onRetry={() => void endSession()}
            />
          )}
          {demoOn && (
            <InfoNote live={false}>
              DEMO MODE: scripted simulation, not a real person. No camera or microphone is used. {demoPhase}{' '}
              ({Math.round(demoProgress * 100)}%)
            </InfoNote>
          )}
          {paused && (
            <InfoNote>
              PAUSED: analysis and speech recognition are stopped, but the camera stays on so you can resume without
              recalibrating. Resuming clears the live signal state, not the session record. Use End session to release
              the camera.
            </InfoNote>
          )}
          {recovered && session === 'ended' && !report && (
            <InfoNote>
              RECOVERED SESSION: data from before a page reload was found on this device. Build the report from it, or
              wipe it to start a new session.
            </InfoNote>
          )}
          {session === 'ended' && report && (
            <InfoNote>SESSION ENDED. Download the report, then wipe session data to start a new session.</InfoNote>
          )}
          {running && kind === 'screen' && speechEnabled && !hasAudio && (
            <InfoNote>NO TAB AUDIO: share a browser tab to include audio. Continuing with video only.</InfoNote>
          )}
          {running && !paused && kind === 'screen' && (
            <div role="group" aria-label="Face lock" className="panel flex flex-wrap items-center gap-2 p-2 text-sm">
              <span className="text-ink/80">
                Tracking the largest face by default. Click a face in the video, or use the buttons:
              </span>
              <button className="btn" disabled={(track?.faceBoxes.length ?? 0) < 1} onClick={lockNextFace}>
                Lock next face
              </button>
              <button className="btn" disabled={!track?.locked} onClick={releaseFaceLock}>
                Release lock
              </button>
            </div>
          )}
          {quality !== 'ok' && <QualityNotice kind={quality} />}
          {speechOff && (
            <InfoNote>
              NO TRANSCRIPT: VISUAL SIGNALS ONLY. {speech.detail ?? 'Speech recognition is not running.'}
            </InfoNote>
          )}
          {running && !paused && speechEnabled && speech.status === 'listening' && (
            <InfoNote>
              {PRIVACY_LOCAL} {PRIVACY_SPEECH_ON} {PRIVACY_STORAGE}
            </InfoNote>
          )}
        </>
      )}

      {/*
        One grid serves the calibration and dashboard screens. The video stage is its first child in both, so
        it is never remounted (the frame loop holds the video element). It is hidden on landing and setup.
      */}
      <main
        id="live-main"
        tabIndex={-1}
        className={showLive ? 'grid grid-cols-1 gap-4 focus:outline-none md:grid-cols-2 lg:grid-cols-12' : 'hidden'}
      >
        <div
          ref={stageRef}
          className={`panel relative w-full cursor-crosshair self-start overflow-hidden md:col-span-2 ${
            isCal ? 'lg:col-span-8' : 'lg:col-span-7'
          }`}
          style={{ aspectRatio: aspect }}
          onClick={onStageClick}
        >
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-contain"
            style={{ display: demoOn ? 'none' : undefined }}
            muted
            playsInline
          />
          <canvas
            ref={demoCanvasRef}
            width={DEMO_W}
            height={DEMO_H}
            className="absolute inset-0 h-full w-full object-contain"
            style={{ display: demoOn ? undefined : 'none' }}
            aria-label="Simulated subject for demo mode"
            role="img"
          />
          <canvas
            ref={overlayRef}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            aria-hidden="true"
          />
          <Stamp alert={stampAlert} />
          {paused && (
            <div
              role="status"
              className="absolute inset-0 flex items-center justify-center bg-scrim/80 font-display text-6xl tracking-widest text-overlay-warning"
            >
              PAUSED
            </div>
          )}
          {phase === 'idle' && !demoOn && !error && (
            <p className="absolute inset-0 flex items-center justify-center text-center text-ink/80">
              NO SIGNAL. PRESS START OR CHOOSE A SOURCE.
            </p>
          )}
        </div>

        {isCal && (
          <div className="flex flex-col gap-4 md:col-span-2 lg:col-span-4">
            {quality !== 'ok' && <QualityNotice kind={quality} />}
            <CalibrationPanel
              progress={track?.calibration ?? 0}
              step={calStep}
              speechEnabled={speechEnabled}
              demo={demoOn}
              onCancel={cancelCalibration}
            />
          </div>
        )}

        {isDash && (
          <div className="grid gap-4 sm:grid-cols-2 md:col-span-2 lg:col-span-5">
            <Gauge value={engineState?.smoothed ?? 0} band={engineState?.band ?? 'NORMAL'} calibrating={calibrating} />
            <IrisScope
              sample={track?.sample ?? null}
              calibrating={calibrating}
              band={engineState?.band ?? 'NORMAL'}
              frameMirrored={track?.frameMirrored === true}
              trackingAvailable={!calibrating && track?.status === 'tracking' && quality === 'ok'}
            />
            <div className="sm:col-span-2">
              <AlertBanner alerts={alerts} originMs={originRef.current ?? 0} />
            </div>
          </div>
        )}

        {isDash && (
          <div className="md:col-span-2 lg:col-span-12">
            <EventTimeline
              getPoints={getPoints}
              events={storeRef.current.events}
              simulated={demoOn}
              theme={theme}
              onSelect={(id) => setSelectedKey(gazeKey(id))}
            />
          </div>
        )}
        {isDash && (
          <SessionReview
            entries={sessionLog}
            selectedKey={selectedKey}
            onSelect={setSelectedKey}
            meta={storeRef.current.meta}
            simulated={demoOn}
            onReview={monitoring.review}
            onAnnounce={setAnnouncement}
          />
        )}
        {isDash && (
          <div className="md:col-span-2 lg:col-span-6">
            <EkgTrace getSamples={getSamples} theme={theme} />
          </div>
        )}
        {isDash && (
          <div className="lg:col-span-3">
            <BlinkStats track={track} engine={engineState} getSamples={getSamples} simulated={demoOn} />
          </div>
        )}
        {isDash && (
          <div className="lg:col-span-3">
            <TelemetryPanel track={track} stats={stats} delegate={delegate} />
          </div>
        )}
        {isDash && (
          <div className="md:col-span-2 lg:col-span-6">
            <TranscriptPanel
              status={speech.status}
              detail={speech.detail}
              lines={lines}
              interim={interim}
              contradiction={contradiction}
              screenMode={kind === 'screen' && !demoOn}
              demo={demoOn}
              speechEnabled={speechEnabled}
            />
          </div>
        )}
        {isDash && engineState && (
          <div className="md:col-span-2 lg:col-span-6">
            <WhyPanel state={engineState} speechActive={speechEnabled || demoOn} />
          </div>
        )}
        {isDash && (monitoring.state.status !== 'off' || monitoring.incidents.length > 0) && (
          <div className="md:col-span-2 lg:col-span-6">
            <MonitoringPanel
              state={monitoring.state}
              incidents={monitoring.incidents}
              elapsedMs={getElapsedMs()}
              beepOn={monitoring.beepOn}
              onBeepChange={monitoring.setBeepOn}
              onReview={monitoring.review}
              onSelect={(i) => setSelectedKey(incidentKey(i))}
              notesMode={checks.notesMode}
              objectCheck={checks.objectCheck}
            />
          </div>
        )}
      </main>

      <footer className="flex flex-wrap items-center gap-x-6 gap-y-2 pb-2 text-xs text-ink/80">
        {isDash && (
          <span>
            Keys: <kbd>1</kbd> force a possible-AI-reading scenario, <kbd>2</kbd> force a possible-inconsistency scenario, <kbd>D</kbd> debug
            tuning, <kbd>M</kbd> mute. Forced scenarios still need smoothed confidence above 75%.
          </span>
        )}
        {isDash && (
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="h-4 w-4 accent-phosphor"
              checked={shortcutsOn}
              onChange={(e) => setShortcutsOn(e.target.checked)}
            />
            Single-key shortcuts (1, 2, D, M)
          </label>
        )}
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            className="h-4 w-4 accent-phosphor"
            checked={crtOn}
            onChange={(e) => setCrtOn(e.target.checked)}
          />
          CRT effects (scanlines and vignette)
        </label>
      </footer>

      {debug && <DebugPanel onClose={() => setDebug(false)} />}
      </div>

      <OutOfFrameBanner visible={monitoring.state.bannerVisible} warnings={monitoring.state.warnings} maxWarnings={monitoring.state.maxWarnings} />

      {previewOpen && report && (
        <ReportPreview
          blob={report.blob}
          filename={report.filename}
          onClose={closePreview}
          onDownload={() => storeRef.current.logAudit('report_downloaded', 'Report PDF downloaded.')}
        />
      )}

      {/* Polite announcements for screen readers: band changes, pause and resume, calibration complete. */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </>
  );
}
