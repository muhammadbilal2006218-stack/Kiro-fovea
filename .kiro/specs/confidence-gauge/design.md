# Confidence Gauge: Design

## Modules

- `src/fusion/config.ts`: single exported `DEFAULT_CONFIG` (weights summing to 1, thresholds, alpha 0.2, alertThreshold 75, cooldownMs 10000, band edges). Runtime copy held in a store so debug sliders can mutate it.
- `src/fusion/fuse.ts` (pure): `fuse(signals, cfg) -> {raw, contributions: Record<SignalId, number>, categories: Set<'visual'|'temporal'|'speech'>}`.
- `src/fusion/smooth.ts` (pure): `ema(prev, next, alpha)`.
- `src/fusion/alertGate.ts` (pure): `shouldSnapshot({smoothed, categories, nowMs, lastSnapshotMs}, cfg) -> boolean`. Conditions: smoothed > 75, >= 2 categories active, nowMs - last >= 10000.
- `src/ui/Gauge.tsx`: semicircle needle gauge with band label and aria-valuenow.
- `src/ui/WhyPanel.tsx`: collapsible table of contributions.
- `src/ui/DebugPanel.tsx`: toggled by `D`, sliders bound to the config store.

## Category map

visual: darting, blink spike, eye contact. temporal: reading, dwell. speech: contradiction, latency.
A category is "active" when any member exceeds `cfg.categoryActive` (default 0.3).

## Decisions

- Strict `>` 75 on smoothed value, not raw.
- Gate is pure and unit tested, including the boundary at exactly 75 and at the cooldown edge.
