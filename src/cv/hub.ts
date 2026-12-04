/** A subscription list. Callbacks run asynchronously and a throwing callback cannot affect others. */
export interface Topic<T> {
  subscribe(cb: (v: T) => void): () => void;
  emit(v: T): void;
}

export function createTopic<T>(): Topic<T> {
  const subs = new Set<(v: T) => void>();
  return {
    subscribe(cb) {
      subs.add(cb);
      return () => {
        subs.delete(cb);
      };
    },
    emit(v) {
      for (const cb of [...subs]) {
        queueMicrotask(() => {
          if (!subs.has(cb)) return;
          try {
            cb(v);
          } catch (e) {
            console.error('cv subscriber failed', e);
          }
        });
      }
    },
  };
}
