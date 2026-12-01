import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Baseline, DetectorConfig, GazeSample } from '../detectors/types';
import { takeSnapshot } from '../evidence/incidentSnapshot';
import type { SessionStore } from '../evidence/store';
import type { MonitoringMeta } from '../evidence/types';
import { announcementsFor, sameMonitorState } from './announce';
import { cleanCandidateId, configFor, makeSessionId, type InterviewChecks } from './checks';
import { DEFAULT_MONITORING_CONFIG, resolveConfig } from './config';
import { InterviewMonitor, type MonitorInput } from './monitor';
import { ObjectCheck } from './objectCheck';
import { loadObjectDetector } from './objectLoader';
import type { CameraIssueKind, FaceBoxLike, Incident, MonitorEvent, MonitorState } from './types';

export interface MonitoringHookOptions {
  store: SessionStore;
  checks: InterviewChecks;
  getDetectorConfig: () => DetectorConfig;
  /** Receives text for the page's one polite live region. Called only for meaningful changes. */
  announce: (text: string) => void;
  /** Plays the optional beep. */
  beep: () => void;
}

/** One frame of tracker output, as the monitor needs it. The hook adds the tab and pause state. */
export interface MonitoringFeed {
  /** The tracker clock (performance.now()), the same as `sample.t`. */
  tMs: number;
  status: 'calibrating' | 'tracking' | 'no-subject';
  sample: GazeSample | null;
  faceBoxes: FaceBoxLike[];
  trackedIndex: number;
  baseline: Baseline | null;
  /** False while the picture is too dark or too blurry. */
  videoUsable: boolean;
}

const IDLE: MonitorState = {
  status: 'off',
  suspendedBy: null,
  phone: 'off',
  warnings: 0,
  maxWarnings: DEFAULT_MONITORING_CONFIG.maxWarnings,
  bannerVisible: false,
  absenceMs: 0,
  phoneScore: 0,
  signals: [],
};

/**
 * The thin React layer over `InterviewMonitor`. It owns what the pure modules must not: the tab-visibility
 * listener, the camera track listeners, the optional object detector, the beep, the screen-reader text and the
 * saving of incidents. Everything it exposes is stable between renders, so callers can keep it in a ref.
 */
export function useInterviewMonitoring(o: MonitoringHookOptions) {
  const [state, setState] = useState<MonitorState>(IDLE);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [beepOn, setBeepOn] = useState(DEFAULT_MONITORING_CONFIG.beep);

  const optsRef = useRef(o);
  optsRef.current = o;
  const cfg = useMemo(
    () => resolveConfig({ ...configFor(o.checks), beep: beepOn }),
    // Only the choices that change the config matter here.
    [o.checks.notesMode, o.checks.snapshots, beepOn],
  );
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;

  const monitorRef = useRef<InterviewMonitor | null>(null);
  if (!monitorRef.current) {
    monitorRef.current = new InterviewMonitor({
      sessionId: '',
      candidateId: null,
      getConfig: () => cfgRef.current,
      getDetectorConfig: () => optsRef.current.getDetectorConfig(),
    });
  }
  const hiddenRef = useRef(typeof document !== 'undefined' && document.hidden);
  const pausedRef = useRef(false);
  const beganRef = useRef(false);
  const originRef = useRef(0);
  const pendingRef = useRef<CameraIssueKind[]>([]);
  const objectRef = useRef<ObjectCheck | null>(null);
  const streamOffRef = useRef<(() => void) | null>(null);
  const stateRef = useRef<MonitorState>(IDLE);

  const publish = useCallback((next: MonitorState, events: MonitorEvent[]) => {
    const prev = stateRef.current;
    const texts = announcementsFor(events, prev, next);
    if (!sameMonitorState(prev, next)) {
      stateRef.current = next;
      setState(next);
    }
    if (texts.length > 0) optsRef.current.announce(texts.join(' '));
  }, []);

  /** Save what the monitor reported, take a snapshot if asked, and beep once per out-of-frame alert. */
  const persist = useCallback((events: MonitorEvent[], frame?: HTMLCanvasElement) => {
    if (events.length === 0) return;
    const { store, beep } = optsRef.current;
    const c = cfgRef.current;
    for (const e of events) {
      if (e.kind === 'out_of_frame_alert') {
        if (c.beep) beep();
      } else if (e.kind === 'incident_opened') {
        const inc = e.incident;
        void store.addIncident(inc, c.snapshots.max);
        if (c.snapshots.enabled && frame && inc.type !== 'camera_issue') {
          // The frame is read right now, before the next frame replaces it. Only the small copy is kept.
          void takeSnapshot(frame, c.snapshots.maxSidePx).then(async (shot) => {
            if (!shot) return;
            await store.attachSnapshot(inc.id, shot.blob, shot.size, c.snapshots.max);
            setIncidents([...store.incidents]);
          });
        }
      } else if (e.kind === 'incident_closed' && e.incident.endMs !== null) {
        void store.closeIncident(e.incident.id, { endMs: e.incident.endMs, durationMs: e.incident.durationMs, reason: e.incident.reason });
      }
    }
    setIncidents([...store.incidents]);
  }, []);

  const logIssue = useCallback(
    (kind: CameraIssueKind) => {
      if (!optsRef.current.checks.enabled) return;
      // Before a session starts there is no clock or store to write to. Keep it, and log it when the session begins.
      if (!beganRef.current) {
        if (!pendingRef.current.includes(kind)) pendingRef.current.push(kind);
        return;
      }
      const mon = monitorRef.current!;
      const events = mon.logCameraIssue(kind, performance.now());
      persist(events);
      publish(mon.getState(), events);
    },
    [persist, publish],
  );

  /** Start a session's checks. Returns what to remember in the session meta, or undefined when the checks are off. */
  const begin = useCallback(
    (originMs: number): MonitoringMeta | undefined => {
      const { checks, store } = optsRef.current;
      if (!checks.enabled) return undefined;
      const mon = monitorRef.current!;
      const sessionId = makeSessionId();
      const candidateId = cleanCandidateId(checks.candidateId);
      mon.setSession(sessionId, candidateId);
      mon.begin(originMs);
      beganRef.current = true;
      originRef.current = originMs;
      stateRef.current = IDLE;

      objectRef.current?.dispose();
      objectRef.current = null;
      const objectOn = checks.objectCheck && !checks.notesMode;
      if (objectOn) {
        const oc = new ObjectCheck(() => loadObjectDetector(), {
          intervalMs: 1000,
          minScore: 0.2,
          onFailure: () => logIssue('object_detector_failed'),
        });
        objectRef.current = oc;
        void oc.start();
      }

      const pending = pendingRef.current;
      pendingRef.current = [];
      const events = pending.flatMap((kind) => mon.logCameraIssue(kind, originMs));
      persist(events);
      publish(mon.getState(), events);
      setIncidents([...store.incidents]);
      return { sessionId, candidateId, notesMode: checks.notesMode, objectCheck: objectOn, snapshots: checks.snapshots, maxWarnings: cfgRef.current.maxWarnings };
    },
    [logIssue, persist, publish],
  );

  const feed = useCallback(
    (f: MonitoringFeed, frame: HTMLCanvasElement) => {
      const { checks } = optsRef.current;
      if (!checks.enabled || !beganRef.current) return;
      const mon = monitorRef.current!;
      const input: MonitorInput = {
        ...f,
        hidden: hiddenRef.current,
        paused: pausedRef.current,
        objectScore: objectRef.current?.run(frame, f.tMs),
      };
      const r = mon.step(input);
      persist(r.events, frame);
      publish(r.state, r.events);
    },
    [persist, publish],
  );

  /** Close anything open and clear the banner. Used for pause, a hidden tab, and the end of the session. */
  const closeOpen = useCallback(() => {
    if (!beganRef.current) return;
    const mon = monitorRef.current!;
    const events = mon.closeAll(performance.now());
    persist(events);
    publish(mon.getState(), events);
  }, [persist, publish]);

  const setPaused = useCallback(
    (paused: boolean) => {
      pausedRef.current = paused;
      if (paused) closeOpen();
    },
    [closeOpen],
  );

  // A hidden tab pauses the checks. The frame loop is throttled away while hidden, so close what is open now and
  // let the checks start again from zero when the tab is back.
  useEffect(() => {
    const onVisibility = () => {
      hiddenRef.current = document.hidden;
      if (document.hidden) closeOpen();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [closeOpen]);

  /** Watch the camera track for a pause (muted) or a disconnect. Replaces any earlier stream's listeners. */
  const attachStream = useCallback(
    (stream: MediaStream) => {
      streamOffRef.current?.();
      const tracks = stream.getVideoTracks();
      const onMute = () => logIssue('track_paused');
      const onEnded = () => logIssue('camera_disconnected');
      tracks.forEach((t) => {
        t.addEventListener('mute', onMute);
        t.addEventListener('ended', onEnded);
      });
      streamOffRef.current = () =>
        tracks.forEach((t) => {
          t.removeEventListener('mute', onMute);
          t.removeEventListener('ended', onEnded);
        });
    },
    [logIssue],
  );

  /** The interviewer's mark. `true` is "reviewed, no concern". */
  const review = useCallback((id: string, noConcern: boolean) => {
    const { store } = optsRef.current;
    const at = Math.max(0, Math.round(performance.now() - originRef.current));
    void store.markReviewed(id, noConcern ? 'no_concern' : 'none', at).then(() => setIncidents([...store.incidents]));
  }, []);

  /** Re-read incidents from the store, for example after a session was recovered after a page reload. */
  const refresh = useCallback(() => setIncidents([...optsRef.current.store.incidents]), []);

  /** Forget everything held in memory (the store is wiped separately). */
  const reset = useCallback(() => {
    monitorRef.current!.reset();
    beganRef.current = false;
    pausedRef.current = false;
    pendingRef.current = [];
    objectRef.current?.dispose();
    objectRef.current = null;
    streamOffRef.current?.();
    streamOffRef.current = null;
    stateRef.current = IDLE;
    setState(IDLE);
    setIncidents([]);
  }, []);

  useEffect(
    () => () => {
      objectRef.current?.dispose();
      streamOffRef.current?.();
    },
    [],
  );

  return { state, incidents, beepOn, setBeepOn, begin, feed, closeOpen, setPaused, logIssue, attachStream, review, refresh, reset };
}

export type InterviewMonitoring = ReturnType<typeof useInterviewMonitoring>;
