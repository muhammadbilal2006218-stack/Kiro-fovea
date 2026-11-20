# Style: Voight-Kampff visual language

Cyber-noir interrogation monitor. Dark, clinical, slightly menacing.

## Color tokens (Tailwind theme, `tailwind.config.ts` -> `theme.extend.colors`)

| Token | Hex | Use |
|---|---|---|
| `void` | `#050806` | page background |
| `phosphor` | `#39ff14` | telemetry lines, text accents, glow |
| `phosphor-dim` | `#1f8f0b` | grid, secondary lines |
| `crimson` | `#ff1744` | alert stamps, red band |
| `amber` | `#ffb300` | yellow band (Suspicious) |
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
- Stamp animation: glitch with RGB split, 600 ms, for AI DETECTED and FALSE.
- Iris-scope: large circular panel, pupil dilates with eye openness.
- EKG-style scrolling gaze trace.
- `prefers-reduced-motion`: disable scanline flicker, glitch and scrolling animation; show static equivalents.

## Bands

Green 0-39 Normal, Yellow 40-69 Suspicious, Red 70-100 Alert. Never rely on color alone: always show the band label.

## Copy tone

Terse, clinical, present tense, uppercase status labels. Examples: `CALIBRATING BASELINE`, `SUBJECT LOCKED`, `NO TRANSCRIPT: VISUAL SIGNALS ONLY`. Errors are in-theme but plain: say what happened and what to do. Never accuse: use "indicator", "pattern", "consistent with".
