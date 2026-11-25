# Design System

Original visual identity inspired by Ethiopian Orthodox artistic heritage
(manuscript borders, lozenge lattices) and professional music software.
Source: `packages/ui` (tokens in `src/styles/tokens.css`).

## 1. Principles

- Calm, focused, premium; functional visualisations over decoration.
- Restrained motifs: one thin lozenge band (`MotifBand`) at section tops; no
  heavy gradients, no oversized empty heroes, minimal sacred symbolism.
- Every unfinished area carries an honest `StatusBadge`.

## 2. Colour tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--zema-bg` | `#f8f4ec` warm ivory | `#0a1020` | page |
| `--zema-surface` / `-2` / `-3` | `#fffdf8` / `#f1ebdf` / `#e8dfcf` | `#111a2e` / `#17223a` / `#1f2c48` | cards, wells |
| `--zema-fg` | `#16203a` navy ink | `#f3ecdf` ivory | text |
| `--zema-muted` | `#59607a` | `#a9b0c3` | secondary text |
| `--zema-primary` | `#14254a` deep navy | `#d8ac52` gold | primary actions, active nav |
| `--zema-accent` / `-strong` | `#b4862b` / `#855f14` antique gold | `#d8ac52` / `#e8c27a` | motifs; strong = text-safe |
| `--zema-success` | `#19734e` emerald | `#43c08c` | available, good results |
| `--zema-warning` / `--zema-danger` | `#9a4a05` / `#b42318` | `#f5b453` / `#f88379` | review / errors |
| `--zema-focus` | `#1f4fd1` | `#8fb3ff` | focus rings (3 px) |

Tailwind utilities map onto tokens (`bg-surface`, `text-fg`, `border-border`, …)
via `@theme inline` in `apps/web/src/index.css`. Themes: `system` (follows
`prefers-color-scheme`), `light`, `dark` via `html[data-theme]`. High contrast
(`data-contrast="high"`) makes borders and muted text full-strength. Larger text
(`data-text-size="large"`) scales the root font 115 %. Reduced motion follows
the OS and the in-app toggle (`data-motion="reduced"`).

## 3. Typography (all SIL OFL, self-hosted via Fontsource)

- UI: **Inter Variable**, falling back to **Noto Sans Ethiopic** for Ethiopic glyphs.
- Display: **Source Serif 4 Variable**; Ethiopic display: **Noto Serif Ethiopic**.
- `:lang(am)` / `:lang(gez)` switch to Ethiopic families with line-height 1.7.
  Mark Ge'ez content with `lang="gez"`.

## 4. Layout

- Desktop (≥ 1024 px): 17 rem sticky sidebar with grouped navigation (Learn,
  Academies, Practice, Library, Progress, Teach, You); top bar with phase
  notice, language and theme toggles; content max 72 rem.
- Mobile: sticky header (brand + language), bottom navigation (Home, Learn,
  Practice, Library, More) with safe-area padding; "More" bottom sheet
  (Radix Dialog) contains the full navigation.
- No horizontal scrolling at 320 px+ (asserted in E2E at Pixel 7 size).

## 5. Components

`Button` (primary/secondary/ghost/danger; sm 36 px, md 44 px, lg 52 px),
`Card`/`CardHeader`, `StatusBadge` (available/partial/planned/review),
`Toggle` (Radix switch with label + hint), `MotifBand`, `ZemaMark`,
`LevelMeter` (canvas RMS + peak-hold + clip, `role="meter"` announced at 1 Hz),
`WaveformView`, `SpectrumView` (log-frequency 50 Hz–8 kHz).
Canvas views read colours from tokens and react to theme changes; drawing is
scheduled by rAF but data comes from the audio clock.

## 6. Accessibility checklist

Skip link; focus moves to `<main>` on navigation and to the step heading in
onboarding; all controls labelled; radio/checkbox "choice" cards keep native
inputs; live regions for mic state and quality phases; ≥ 44 px targets;
visible 3 px focus rings; colour never the only signal (badges have text,
meters have values).
