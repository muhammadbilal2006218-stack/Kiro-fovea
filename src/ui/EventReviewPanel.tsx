import { useEffect, useReducer } from 'react';
import type { SessionMeta } from '../evidence/types';
import { buildReviewModel, HUMAN_REVIEW_NOTE, SIGN_NOTE, type ReviewLine, type ReviewModel, type ReviewRow } from './eventReview';
import { buildImagePlan, type ImageGroup, type ImageItem } from './reviewImages';
import type { LogEntry } from './sessionLog';
import { useBlobUrls } from './useBlobUrls';

export interface EventReviewViewProps {
  entry: LogEntry;
  model: ReviewModel;
  groups: ImageGroup[];
  /** Object URL per picture id. Missing or null means it is still being made. */
  urls: Record<string, string | null | undefined>;
  position: {
    index: number;
    total: number;
    /** Current Session Log filter, for filter-scoped navigation context. */
    filterLabel?: string;
    /** False when a preserved selection is excluded by the active filter. */
    selectedInFilter?: boolean;
    hasPrevious?: boolean;
    hasNext?: boolean;
  };
  simulated: boolean;
  onClose: () => void;
  onNavigate: (delta: -1 | 1) => void;
  /** For incidents only: the same "reviewed, no concern" mark the monitoring list has. */
  onReview?: (incidentId: string, noConcern: boolean) => void;
}

const H3 = 'mt-4 text-sm font-bold uppercase tracking-wider text-phosphor';

function facts(rows: readonly ReviewRow[]) {
  return (
    <dl className="mt-2 text-sm">
      {rows.map((r) => (
        <div key={r.label} className="flex flex-wrap gap-x-2 border-b border-phosphor-dim/40 py-0.5">
          <dt className="w-44 shrink-0 text-ink/80">{r.label}</dt>
          <dd className="min-w-0 flex-1">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function lines(rows: readonly ReviewLine[]) {
  return (
    <ul className="mt-1 text-sm">
      {rows.map((r) => (
        <li key={r.label} className={'flex justify-between gap-2 border-b border-phosphor-dim/40 py-0.5 ' + (r.muted ? 'text-ink/60' : '')}>
          <span>{r.label}</span>
          <span className="tabular-nums">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}
/** One picture, a loading box that keeps the right shape, or a plain note saying why there is none. */
export function pictureBox(item: ImageItem, url: string | null | undefined) {
  if (item.blob === null) {
    return (
      <div role="note" className="border border-dashed border-phosphor-dim p-3 text-sm text-ink/80">
        <strong className="block text-ink">NO PICTURE</strong>
        {item.missing ?? 'No picture is stored.'}
      </div>
    );
  }
  const known = item.width !== null && item.height !== null;
  const ratio = known ? item.width + ' / ' + item.height : '4 / 3';
  if (!url) {
    return (
      <div aria-busy="true" className="border border-phosphor-dim bg-media" style={{ aspectRatio: ratio }}>
        <span className="sr-only">Loading picture</span>
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={item.caption}
      width={known ? (item.width as number) : undefined}
      height={known ? (item.height as number) : undefined}
      className="h-auto max-h-96 w-full border border-phosphor-dim bg-media object-contain"
      style={known ? { aspectRatio: ratio } : undefined}
    />
  );
}
function pictures(groups: readonly ImageGroup[], urls: EventReviewViewProps['urls']) {
  return groups.map((g) => (
    <div key={g.heading}>
      <h3 className={H3}>{g.heading}</h3>
      <div className={g.layout === 'strip' ? 'mt-1 grid grid-cols-3 gap-2' : 'mt-1'}>
        {g.items.map((it) => (
          <figure key={it.id} className={g.layout === 'strip' && it.blob === null ? 'col-span-3' : ''}>
            {pictureBox(it, urls[it.id])}
            <figcaption className="mt-1 text-xs text-ink/80">{it.caption}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  ));
}
function textSections(m: ReviewModel) {
  return (
    <>
      {m.measured.length > 0 ? (
        <>
          <h3 className={H3}>WHAT WAS MEASURED</h3>
          {facts(m.measured)}
        </>
      ) : null}
      {m.contributions ? (
        <>
          <h3 className={H3}>{m.contributions.heading}</h3>
          {lines(m.contributions.lines)}
        </>
      ) : null}
      {m.signalValues.length > 0 ? (
        <>
          <h3 className={H3}>SIGNAL VALUES AT THIS MOMENT</h3>
          {lines(m.signalValues)}
        </>
      ) : null}
      <h3 className={H3}>RECORDED REASONS</h3>
      <ul className="mt-1 list-disc pl-5 text-sm">
        {m.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <h3 className={H3}>WHEN THE APP RECORDS THIS</h3>
      <ul className="mt-1 list-disc pl-5 text-sm">
        {m.trigger.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {m.statements ? (
        <>
          <h3 className={H3}>{m.statements.heading}</h3>
          <p className="mt-1 text-sm">
            {'Earlier: "' + m.statements.earlier + '"'}
            <br />
            {'Later: "' + m.statements.later + '"'}
          </p>
        </>
      ) : null}
      {m.transcript ? (
        <>
          <h3 className={H3}>TRANSCRIPT EXCERPT</h3>
          <p className="mt-1 text-sm text-ink/80">{m.transcript}</p>
        </>
      ) : null}
      {m.quality.length > 0 ? (
        <>
          <h3 className={H3}>CAMERA AND PICTURE QUALITY</h3>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {m.quality.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
/** The review panel. No state or effects, so a test can call it, press Close, Previous or Next, and read the markup. */
export function EventReviewView(p: EventReviewViewProps) {
  const { entry, model } = p;
  const last = p.position.index >= p.position.total - 1;
  const review = model.review;
  return (
    <section
      role="region"
      aria-label="Event review"
      className="panel p-3"
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          p.onClose();
        }
      }}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-ink/80">
            {p.position.selectedInFilter === false
              ? 'EVENT REVIEW, NOT IN THE CURRENT ' + p.position.filterLabel + ' FILTER'
              : 'EVENT REVIEW, ENTRY ' + (p.position.index + 1) + ' OF ' + p.position.total + (p.position.filterLabel ? ' (' + p.position.filterLabel + ')' : '')}
          </p>
          {p.position.selectedInFilter === false ? <p className="text-xs text-ink/80">Prev and Next move within the current filter.</p> : null}
          <h2 className="font-display text-3xl text-phosphor glow">{model.title}</h2>
          <p className="text-xs">
            <span className="border border-phosphor-dim px-1">{model.categoryLabel}</span>
          </p>
          {p.simulated ? <p className="text-xs text-amber">SIMULATED DATA (DEMO MODE)</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" disabled={p.position.hasPrevious ?? p.position.index <= 0} aria-label="Previous entry" onClick={() => p.onNavigate(-1)}>
            Prev
          </button>
          <button type="button" className="btn" disabled={p.position.hasNext ?? last} aria-label="Next entry" onClick={() => p.onNavigate(1)}>
            Next
          </button>
          <button type="button" className="btn" aria-label="Close event review" onClick={p.onClose}>
            Close
          </button>
        </div>
      </header>
      {model.subtitle ? <p className="mt-2 text-sm">{model.subtitle}</p> : null}
      {facts(model.facts)}
      {pictures(p.groups, p.urls)}
      {textSections(model)}
      {review && p.onReview ? (
        <>
          <h3 className={H3}>REVIEW MARK</h3>
          <p className="mt-1 text-sm">{review.text}</p>
          <button type="button" className="btn mt-1" aria-pressed={review.reviewed} onClick={() => p.onReview?.(review.id, !review.reviewed)}>
            {review.reviewed ? 'Reviewed, no concern (undo)' : 'Reviewed, no concern'}
          </button>
        </>
      ) : null}
      <p className="mt-4 border-t border-phosphor-dim pt-2 text-xs text-ink/80">{HUMAN_REVIEW_NOTE}</p>
      {entry.source.kind === 'gaze' ? <p className="mt-1 text-xs text-ink/80">{SIGN_NOTE}</p> : null}
    </section>
  );
}
export interface EventReviewPanelProps {
  entry: LogEntry;
  meta: SessionMeta | null;
  position: {
    index: number;
    total: number;
    /** Current Session Log filter, for filter-scoped navigation context. */
    filterLabel?: string;
    /** False when a preserved selection is excluded by the active filter. */
    selectedInFilter?: boolean;
    hasPrevious?: boolean;
    hasNext?: boolean;
  };
  simulated: boolean;
  onClose: () => void;
  onNavigate: (delta: -1 | 1) => void;
  onReview?: (incidentId: string, noConcern: boolean) => void;
}
/**
 * The review panel with its pictures. It reads the original stored record on every render, and re-renders once a
 * second while open, because the small "after" crops are attached a few seconds after an event and change the
 * record without any other part of the page re-rendering.
 */
export function EventReviewPanel(props: EventReviewPanelProps) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const model = buildReviewModel(props.entry, props.meta, props.simulated);
  const groups = buildImagePlan(props.entry, props.meta);
  const items = groups.flatMap((g) => g.items);
  const list = useBlobUrls(items.map((i) => i.blob));
  const urls: Record<string, string | null> = {};
  items.forEach((it, n) => {
    urls[it.id] = list[n] ?? null;
  });
  return <EventReviewView {...props} model={model} groups={groups} urls={urls} />;
}