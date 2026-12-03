import { useMemo } from 'react';
import type { SessionStore } from '../evidence/store';
import type { Incident } from '../monitoring/types';
import { buildSessionLog, type LogEntry } from './sessionLog';

/**
 * The merged session log, rebuilt only when a source really changes. The store keeps its events in one array
 * that grows in place, so the count is the signal for new events. Incidents arrive as new arrays from the
 * monitoring hook, and the quality list is replaced whenever it changes. The app re-renders about ten times a
 * second, and none of that touches these values.
 */
export function useSessionLog(store: SessionStore, incidents: Incident[]): LogEntry[] {
  const eventCount = store.events.length;
  const quality = store.meta?.quality;
  return useMemo(
    () => buildSessionLog({ events: store.events, incidents, quality }),
    // eventCount stands for the contents of store.events, which is mutated in place.
    [store, eventCount, incidents, quality],
  );
}