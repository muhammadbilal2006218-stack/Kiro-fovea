# Style: Voight-Kampff visual language

Cyber-noir interrogation monitor. Dark, clinical, slightly menacing.

## Color tokens (Tailwind theme, `tailwind.config.ts` -> `theme.extend.colors`)

| Token | Hex | Use |
|---|---|---|
| `void` | `#050806` | page background |
| `phosphor` | `#39ff14` | telemetry lines, text accents, glow |
| `phosphor-dim` | `#1f8f0b` | grid, secondary lines |
| `crimson` | `#ff1744` | alert stamps, red band |
| `amber` | `#ffb300` | yellow band (Elevated) |
| `signal` | `#00b0ff` | blue channel of the RGB-split glitch stamp, decorative only |
| `ink` | `#c8f7c0` | body text (contrast >= 4.5:1 on `void`) |
| `panel` | `#0a120b` | panel fill |

Rules: no raw hex in components or CSS outside the theme config. Use tokens only. `scripts/check-tokens.mjs` enforces this.

## Type

- Body and telemetry: IBM Plex Mono
- Headings and stamps: VT323
- Self-hosted; no runtime font CDN.

## Effects

- CRT scanlines overlay and vignette, pointer-events none.
- Phosphor glow: `text-shadow` / `drop-shadow` using `phosphor` at low alpha.
- Stamp animation: glitch with RGB split, 600 ms, for POSSIBLE AI READING and POSSIBLE INCONSISTENCY.
- Iris-scope: large circular panel, pupil dilates with eye openness.
- EKG-style scrolling gaze trace.
- `prefers-reduced-motion`: disable scanline flicker, glitch and scrolling animation; show static equivalents.

## Bands

Green 0-39 Normal, Yellow 40-69 Elevated, Red 70-100 Alert. Never rely on color alone: always show the band label.

## Copy tone

Terse, clinical, present tense, uppercase status labels. Examples: `CALIBRATING BASELINE`, `SUBJECT LOCKED`. Errors are in-theme but plain: say what happened and what to do. Never accuse: use "indicator", "pattern", "consistent with".

### Speech is opt-in: choice versus fault

Speech analysis is off by default and chosen on the setup screen. Word the two cases differently so a deliberate choice never looks like a failure:

- **Speech off (a choice).** Neutral status, `ink` text on a `phosphor-dim` border, never amber or crimson: `SPEECH: OFF (VISUAL SIGNALS ONLY)`. Speech-only rows, such as Contradiction and Latency in the Why? panel, are muted and read `disabled (speech off)`. The header chip reads `SPEECH OFF`.
- **Speech on but not working (a fault).** Amber: `NO TRANSCRIPT: VISUAL SIGNALS ONLY.` followed by the reason. The header chip reads `SPEECH ON`.
- **Privacy wording.** Use these sentences, and keep them identical wherever they appear (landing, setup, the in-app note, the README): "Video and eye-tracking analysis run entirely in your browser. Nothing is uploaded. Speech analysis is optional and off by default. If you enable it, Chrome and Edge may send microphone audio to their own speech service for transcription. Photos, eye images, transcript excerpts and reports are stored on this device only, and are removed by Wipe session data." The strings live in `src/evidence/labels.ts` (`PRIVACY_LOCAL`, `PRIVACY_SPEECH`, `PRIVACY_STORAGE`) and the Landing, Setup and in-app note import them. The PDF privacy page uses the same constants. Never write "no data leaves your device" or "100% client-side" without this qualification.
- **Checkbox label.** "Enable speech analysis (may send mic audio to your browser's speech service)", unchecked by default. The line under it says recognition uses the browser language.
- **Flag labels.** Use `ALERT_LABEL` from `src/evidence/labels.ts` everywhere: POSSIBLE AI READING and POSSIBLE INCONSISTENCY. The code identifiers `AI_DETECTED` and `FALSE` are not shown to people. The spoken text is `ALERT_WHY`. The contradiction box is headed POSSIBLE INCONSISTENCY (FOR HUMAN REVIEW). Never show "AI DETECTED", "FALSE", "forensic", "dossier", "integrity" or "verdict" as a label or title.

### No verdict numbers

Never show a single score, grade, rank or pass/fail for a person: no trust score, risk score or candidate rating, in the UI or the PDF. Describe what was observed with counts, durations and the signals involved. The gauge is a live indicator for the current moment, not a rating of the person. Do not name any number "trust", "integrity" or "risk".

### Simulated data

Anything produced by Demo Mode is labeled in amber, for example `SIMULATED SUBJECT`, `SIMULATED DATA (DEMO MODE)` and `DEMO (SIMULATED)`. A reader must never be able to mistake demo output for a real person. The PDF source line and degraded-modes list say so too.

### Screens

Landing, Setup, Calibration and Dashboard use the same tokens, type and effects. Required controls stay visible and keyboard operable: the consent box, the speech checkbox, Cancel on the calibration screen, and Pause, End session and Wipe on the dashboard.

## Accessibility

- **Text contrast.** Text must reach 4.5:1 on the background it sits on (3:1 for text of 24 px and above). Measured on the tokens: `ink` 15.9 on `panel`, `phosphor` 14.0, `amber` 10.6, `crimson` 4.94, `phosphor-dim` 4.52.
- **Margins are thin for two colors.** `crimson` text must sit on `panel` or `void`, never on anything lighter. `phosphor-dim` is for grids, borders and decorative lines only, never for text.
- **Muted text.** Do not set informational text below `ink` at 60% opacity. Disabled controls are exempt.
- **CRT effects are decorative and switchable.** Keep the vignette starting at 70% or later and no darker than 50% at the corners, and the scanlines no darker than 20%. They must stay behind the footer "CRT effects" checkbox, and switch off under `prefers-contrast: more`.
- **Motion.** Every animation or transition needs a `motion-reduce` class or media-query fallback. Inline transitions and canvas animation must check `useReducedMotion`.
- **Focus.** Keep the visible `phosphor` focus ring. A heading that receives focus from code (screen changes) may hide its outline with `focus:outline-none`. Interactive controls may not.
- **State is never color alone.** Bands, alerts and statuses always carry a text label.
- **Single-key shortcuts** must stay switchable from the footer.
