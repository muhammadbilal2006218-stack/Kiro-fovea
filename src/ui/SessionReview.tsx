import { useCallback, useEffect, useRef, useState } from 'react';
import type { SessionMeta } from '../evidence/types';
import { EventReviewPanel } from './EventReviewPanel';
import { SessionTimeline } from './SessionTimeline';
import { FILTER_LABEL, filterLog, findEntry, logFilterDomId, logItemDomId, neighborInFilter, type LogEntry, type LogFilter } from './sessionLog';

export interface SessionReviewProps {
  entries: readonly LogEntry[];
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  meta: SessionMeta | null;
  simulated: boolean;
  onReview?: (incidentId: string, noConcern: boolean) => void;
  onAnnounce?: (text: string) => void;
}

export function selectionAnnouncement(entry: LogEntry, index: number, total: number): string {
  return 'Event review opened: ' + entry.label + ', ' + (index + 1) + ' of ' + total + '.';
}

/**
 * The selected row is the preferred return target. A filter can remove that row from the DOM while retaining the
 * selection, so the active filter is the stable visible fallback. This never changes selection or filter state.
 */
export function closeFocusTargetId(selectedKey: string | null, filtered: readonly LogEntry[], filter: LogFilter): string {
  return selectedKey && filtered.some((entry) => entry.key === selectedKey) ? logItemDomId(selectedKey) : logFilterDomId(filter);
}

export function SessionReview(p: SessionReviewProps) {
  const { entries, selectedKey, onSelect, onAnnounce } = p;
  const [filter, setFilter] = useState<LogFilter>('all');
  const selected = findEntry(entries, selectedKey);
  const filtered = filterLog(entries, filter);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const select = useCallback(
    (key: string) => {
      onSelect(key);
      const at = entries.findIndex((e) => e.key === key);
      if (at >= 0) onAnnounce?.(selectionAnnouncement(entries[at], at, entries.length));
    },
    [entries, onSelect, onAnnounce],
  );

  const close = useCallback(() => {
    const key = selectedKey;
    onSelect(null);
    onAnnounce?.('Event review closed.');
    if (typeof requestAnimationFrame === 'function') {
      const targetId = closeFocusTargetId(key, filtered, filter);
      requestAnimationFrame(() => document.getElementById(targetId)?.focus());
    }
  }, [selectedKey, filtered, filter, onSelect, onAnnounce]);

  const navigate = useCallback(
    (delta: -1 | 1) => {
      const next = neighborInFilter(entries, filtered, selectedKey, delta);
      if (next) select(next);
    },
    [entries, filtered, selectedKey, select],
  );

  useEffect(() => {
    if (selected && panelRef.current) {
      panelRef.current.querySelector<HTMLElement>('[aria-label="Close event review"]')?.focus();
      if (typeof panelRef.current.scrollIntoView === 'function') panelRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [selected?.key]);

  const filteredAt = selected ? filtered.findIndex((e) => e.key === selected.key) : -1;
  const previousKey = neighborInFilter(entries, filtered, selectedKey, -1);
  const nextKey = neighborInFilter(entries, filtered, selectedKey, 1);
  return (
    <div className={'grid gap-4 md:col-span-2 lg:col-span-12 ' + (selected ? 'lg:grid-cols-12' : '')}>
      <div className={selected ? 'lg:col-span-7' : ''}>
        <SessionTimeline
          entries={entries}
          filter={filter}
          onFilter={setFilter}
          selectedKey={selected ? selected.key : null}
          onSelect={select}
          simulated={p.simulated}
        />
      </div>
      {selected && (
        <div ref={panelRef} className="lg:col-span-5 lg:sticky lg:top-2 lg:self-start lg:max-h-[calc(100vh-1rem)] lg:overflow-y-auto">
          <EventReviewPanel
            entry={selected}
            meta={p.meta}
            position={{
              index: filteredAt,
              total: filtered.length,
              filterLabel: FILTER_LABEL[filter],
              selectedInFilter: filteredAt >= 0,
              hasPrevious: previousKey !== null,
              hasNext: nextKey !== null,
            }}
            simulated={p.simulated}
            onClose={close}
            onNavigate={navigate}
            onReview={p.onReview}
          />
        </div>
      )}
    </div>
  );
}
