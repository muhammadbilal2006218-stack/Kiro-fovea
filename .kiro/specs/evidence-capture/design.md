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
## Integrity and audit
- `auditLog.ts` (pure): `AuditLog` with `add`, `load`, `clear`, `entries`; `trimAuditEntries` keeps 500 entries and drops the oldest non-alert entries first; `summarizeAudit` gives counts and first and last entry.
- `integrity.ts`: `canonicalJson` (sorted keys, no whitespace, throws on non-plain objects so a Blob cannot hash as `{}`), `sha256Hex` over an injectable digest function, `buildChain`, `buildRecord`, `buildIntegrity`, `verifyRecord`, `buildSidecar`.
- Chain: genesis = case ID. Link = SHA-256(previous + canonicalJson({event metadata without blobs, image hashes})). Events are sorted by time, then id. Session record hash = SHA-256(last link + canonicalJson(record)), so a session with no events still has one.
- The record stores the audit `lastSeq`, entries and hash. Re-check compares only entries up to `lastSeq`, so entries added after the report (previewed, downloaded) do not raise a false difference.
- `store.ts` moves to IndexedDB version 2 and adds an `audit` store (key `seq`). The upgrade creates only missing stores. `wipe()` clears it. Events and audit entries are logged from `addEvent`.
- The final PDF hash is computed from the exported bytes after the build and is never written into the PDF.
- Decision: the audit log shares the events database (one wipe, one upgrade path). Merging with branches that also bump the database version needs the version numbers reconciled.
