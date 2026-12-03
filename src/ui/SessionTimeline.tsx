import { memo, useEffect, useMemo, useState } from 'react';
import {
  CATEGORY_TAG,
  countByFilter,
  entryTimeText,
  FILTER_LABEL,
  FILTER_ORDER,
  filterLog,
  LOG_VISIBLE_LIMIT,
  logFilterDomId,
  logItemDomId,
  type LogCategory,
  type LogEntry,
  type LogFilter,
} from './sessionLog';

/** Left edge and tag colour per category. The tag text always says which category it is, so colour is never alone. */
const EDGE: Record<LogCategory, string> = { gaze: 'border-crimson', monitoring: 'border-amber', quality: 'border-phosphor-dim' };
const TAG: Record<LogCategory, string> = { gaze: 'text-crimson', monitoring: 'text-amber', quality: 'text-ink' };

export interface TimelineViewProps {
  /** Every entry, oldest first. The view applies the filter itself. */
  entries: readonly LogEntry[];
  filter: LogFilter;
  onFilter: (f: LogFilter) => void;
  showAll: boolean;
  onShowAll: () => void;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  simulated: boolean;
}
function row(e: LogEntry, selected: boolean, onSelect: (key: string) => void) {
  const ring = selected ? 'ring-2 ring-phosphor' : 'hover:ring-1 hover:ring-phosphor-dim';
  return (
    <li key={e.key} className="mb-1">
      <button
        id={logItemDomId(e.key)}
        type="button"
        aria-current={selected ? 'true' : undefined}
        className={'flex w-full flex-wrap items-baseline gap-x-2 border-l-4 px-2 py-1 text-left text-sm ' + EDGE[e.category] + ' ' + ring}
        onClick={() => onSelect(e.key)}
      >
        <span aria-hidden="true">{selected ? '\u25B6' : '\u00A0'}</span>
        <span className="tabular-nums text-ink/80">{entryTimeText(e)}</span>
        <span className={'text-xs font-bold ' + TAG[e.category]}>{CATEGORY_TAG[e.category]}</span>
        <span className="font-bold">{e.label}</span>
        <span className="text-ink/80">{e.summary}</span>
        {selected ? <span className="sr-only">(selected)</span> : null}
      </button>
    </li>
  );
}
/** The log list and its filters. It has no state of its own, so a test can call it and press its buttons. */
export function TimelineView(p: TimelineViewProps) {
  const counts = countByFilter(p.entries);
  const shown = filterLog(p.entries, p.filter);
  const visible = p.showAll ? shown : shown.slice(0, LOG_VISIBLE_LIMIT);
  const hidden = shown.length - visible.length;
  return (
    <section className="panel p-3" aria-label="Session log">
      <h2 className="font-display text-2xl text-phosphor glow">SESSION LOG</h2>
      {p.simulated ? <p className="text-xs text-amber">SIMULATED DATA (DEMO MODE)</p> : null}
      <p className="mt-1 text-xs text-ink/80">
        Everything recorded in this session, in time order. Entries that are close together in time are not necessarily related.
      </p>
      <div role="group" aria-label="Filter the session log" className="mt-2 flex flex-wrap gap-2">
        {FILTER_ORDER.map((f) => (
          <button id={logFilterDomId(f)} key={f} type="button" className="btn" aria-pressed={p.filter === f} onClick={() => p.onFilter(f)}>
            {FILTER_LABEL[f] + ' (' + counts[f] + ')'}
          </button>
        ))}
      </div>
      {p.entries.length === 0 ? (
        <p className="mt-3 text-sm text-ink/80">No recorded moments yet.</p>
      ) : shown.length === 0 ? (
        <p className="mt-3 text-sm text-ink/80">No entries match this filter.</p>
      ) : (
        <ol className="mt-3 max-h-80 overflow-y-auto pr-1" aria-label="Recorded moments in time order">
          {visible.map((e) => row(e, e.key === p.selectedKey, p.onSelect))}
        </ol>
      )}
      {hidden > 0 ? (
        <button type="button" className="btn mt-2" onClick={p.onShowAll}>
          {'Show all ' + shown.length + ' entries (' + hidden + ' more)'}
        </button>
      ) : null}
    </section>
  );
}
export interface SessionTimelineProps {
  entries: readonly LogEntry[];
  /** The filter belongs to the review container so Prev and Next use the same list. */
  filter: LogFilter;
  onFilter: (filter: LogFilter) => void;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  simulated: boolean;
}

/**
 * The session log. Memoised: the app re-renders about ten times a second, and with the same entries, filter,
 * selection and callbacks this does no work at all. The review container owns the filter for shared navigation.
 */
export const SessionTimeline = memo(function SessionTimeline({ entries, filter, onFilter, selectedKey, onSelect, simulated }: SessionTimelineProps) {
  const [showAll, setShowAll] = useState(false);
  const stable = useMemo(() => entries, [entries]);

  // Keep the selected row in view when the selection changes from outside (Previous, Next, another list).
  useEffect(() => {
    if (!selectedKey) return;
    document.getElementById(logItemDomId(selectedKey))?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedKey]);

  return (
    <TimelineView
      entries={stable}
      filter={filter}
      onFilter={onFilter}
      showAll={showAll}
      onShowAll={() => setShowAll(true)}
      selectedKey={selectedKey}
      onSelect={onSelect}
      simulated={simulated}
    />
  );
});