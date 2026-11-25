# Evidence Capture: Design

## Modules (`src/evidence`)

- `annotate.ts`: draws the frame (a video element, or the demo canvas) to a detached canvas at <= 640 px wide, overlays gaze vectors and iris rings in `crimson`, writes a timestamp + confidence footer, returns a JPEG Blob (quality 0.8).
- `store.ts`: in-memory store plus IndexedDB (`fovea-session` DB, stores `events`, `timeline`). API: `addEvent`, `listEvents`, `addTimelinePoint`, `wipe`. Enforces the 50-image cap.
- `types.ts`:

```ts
interface EvidenceEvent { id: string; type: 'AI_DETECTED'|'FALSE'; tMs: number; confidence: number;
  signals: {id: string; value: number; points: number}[]; transcript?: string;
  image?: Blob; contradiction?: [string, string]; }
interface TimelinePoint { tMs: number; confidence: number; }
```

- `explain.ts` (pure): maps contributing signals to plain-English sentences, shared with the report.

## Decisions

- Images stored as Blobs, not data URLs, to reduce memory.
- IndexedDB writes are async and non-blocking for the frame loop.
- Wipe requires a confirm dialog.
