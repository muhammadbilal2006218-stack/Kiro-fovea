import { useEffect, useRef, useState } from 'react';

const ids = new WeakMap<Blob, number>();
let nextId = 1;

/** A small number that stays the same for the same Blob, so a list of Blobs can be compared cheaply. */
function blobId(blob: Blob): number {
  let id = ids.get(blob);
  if (id === undefined) {
    id = nextId++;
    ids.set(blob, id);
  }
  return id;
}
/**
 * Object URLs for stored Blobs, one per input, in the same order (null for a missing Blob or while the URL is
 * being made). URLs are made once per distinct set of Blobs and revoked when the set changes and on unmount,
 * so nothing leaks and an image does not flicker when the parent re-renders.
 */
export function useBlobUrls(blobs: ReadonlyArray<Blob | null>): Array<string | null> {
  const key = blobs.map((b) => (b ? blobId(b) : 0)).join(',');
  const latest = useRef(blobs);
  latest.current = blobs;
  const [urls, setUrls] = useState<{ key: string; list: Array<string | null> }>({ key: '', list: [] });

  useEffect(() => {
    const made = latest.current.map((b) => (b ? URL.createObjectURL(b) : null));
    setUrls({ key, list: made });
    return () => {
      for (const u of made) if (u) URL.revokeObjectURL(u);
    };
  }, [key]);

  // While the URLs for a new set are being made, show nothing instead of the previous set's pictures.
  return urls.key === key ? urls.list : blobs.map(() => null);
}