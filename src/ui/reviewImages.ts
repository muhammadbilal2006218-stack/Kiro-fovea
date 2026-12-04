// Which pictures a log entry can have, and a plain reason for each one that is missing. Pure: no React, no DOM.
// The pictures are the Blobs the app already stores. Nothing is captured or created here.
import { MAX_STORED_IMAGES } from '../evidence/cap';
import type { SessionMeta } from '../evidence/types';
import type { LogEntry } from './sessionLog';
export interface ImageItem {
  /** Unique across entries, so a stale picture is never shown for the wrong entry. */
  id: string;
  caption: string;
  blob: Blob | null;
  width: number | null;
  height: number | null;
  /** Why there is no picture, when there is none. */
  missing: string | null;
}

export interface ImageGroup {
  heading: string;
  layout: 'single' | 'strip';
  items: ImageItem[];
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBlob = (v: unknown): v is Blob => typeof Blob !== 'undefined' && v instanceof Blob;

/** Width and height from a stored [w, h] pair. Both are null unless both are positive numbers. */
export function pictureSize(v: unknown): [number | null, number | null] {
  if (Array.isArray(v) && finite(v[0]) && finite(v[1]) && v[0] > 0 && v[1] > 0) return [v[0], v[1]];
  return [null, null];
}
function snapshotGroup(entry: LogEntry, meta: SessionMeta | null): ImageGroup[] {
  if (entry.source.kind !== 'incident') return [];
  const i = entry.source.incident;
  const [w, h] = pictureSize(i.snapshotSize);
  const has = isBlob(i.snapshot);
  const off = meta?.monitoring ? !meta.monitoring.snapshots : false;
  const none = off
    ? 'Snapshots were not enabled for this session.'
    : 'No snapshot is stored for this record. It may not have been captured, or the oldest snapshots were removed to stay within the limit.';
  const item: ImageItem = {
    id: entry.key + '/snapshot',
    caption: 'Small snapshot taken when the incident opened',
    blob: has ? (i.snapshot as Blob) : null,
    width: w,
    height: h,
    missing: has ? null : none,
  };
  return [{ heading: 'SNAPSHOT', layout: 'single', items: [item] }];
}
function photoGroup(entry: LogEntry): ImageGroup {
  const e = entry.source.kind === 'gaze' ? entry.source.event : null;
  const [w, h] = pictureSize(e?.imageSize);
  const has = isBlob(e?.image);
  const limit = 'When more than ' + MAX_STORED_IMAGES + ' images are held, those from the lowest-confidence events are removed first.';
  const item: ImageItem = {
    id: entry.key + '/photo',
    caption: 'Camera frame at the flagged moment, with the gaze marked',
    blob: has ? (e?.image as Blob) : null,
    width: w,
    height: h,
    missing: has ? null : 'No photo is stored for this moment. Capture can fail. ' + limit,
  };
  return { heading: 'PHOTO AT THE FLAGGED MOMENT', layout: 'single', items: [item] };
}

function eyeGroup(entry: LogEntry): ImageGroup {
  const e = entry.source.kind === 'gaze' ? entry.source.event : null;
  const [w, h] = pictureSize(e?.eyeImageSize);
  const has = isBlob(e?.eyeImage);
  const item: ImageItem = {
    id: entry.key + '/eye',
    caption: 'Close-up of the eye region at the flagged moment',
    blob: has ? (e?.eyeImage as Blob) : null,
    width: w,
    height: h,
    missing: has ? null : 'No eye close-up is stored. There may have been no usable eye region at that moment, or it was removed by the image limit.',
  };
  return { heading: 'EYE REGION CLOSE-UP', layout: 'single', items: [item] };
}
function stripCaption(slot: string, offsetMs: number): string {
  if (!finite(offsetMs) || offsetMs === 0) return slot;
  const s = Math.abs(offsetMs) / 1000;
  return slot + ', ' + s + (offsetMs < 0 ? ' s before' : ' s after');
}

function stripGroup(entry: LogEntry): ImageGroup {
  const e = entry.source.kind === 'gaze' ? entry.source.event : null;
  const frames = (Array.isArray(e?.strip) ? e.strip : []).filter((f) => isRecord(f) && isBlob(f.blob));
  frames.sort((a, b) => a.offsetMs - b.offsetMs);
  const items: ImageItem[] = frames.map((f, n) => {
    const [w, h] = pictureSize([f.width, f.height]);
    return { id: entry.key + '/strip-' + n, caption: stripCaption(f.slot, f.offsetMs), blob: f.blob, width: w, height: h, missing: null };
  });
  if (items.length === 0) {
    items.push({
      id: entry.key + '/strip-none',
      caption: 'Small eye crops around the flagged moment',
      blob: null,
      width: null,
      height: null,
      missing: 'No small before, during and after crops are stored. The after crops arrive a few seconds late, and all crops are removed together with the photos.',
    });
  }
  return { heading: 'BEFORE, DURING AND AFTER (EYE REGION)', layout: 'strip', items };
}

/** The picture groups for an entry. Quality gaps have no pictures, so they get none. */
export function buildImagePlan(entry: LogEntry, meta: SessionMeta | null): ImageGroup[] {
  if (entry.source.kind === 'quality') return [];
  if (entry.source.kind === 'incident') return snapshotGroup(entry, meta);
  return [photoGroup(entry), eyeGroup(entry), stripGroup(entry)];
}