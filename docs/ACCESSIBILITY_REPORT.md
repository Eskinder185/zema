# Accessibility report

Target: WCAG 2.2 level AA. **ZEMA does not claim conformance.** Conformance requires evaluation by people (including people who use
assistive technology) across the whole product; what exists today is automated scanning, targeted tests and engineering review. An
automated scan finds roughly a third of WCAG problems at best.

## What was run (2026-11-28)

| Check | Scope | Result |
| --- | --- | --- |
| axe-core with tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` (`tests/e2e/phase4.spec.ts`) | 18 pages (home, pathways, plan, history, achievements, library, favorites, feedback, instructor, content, settings, AI settings, audio settings, account, operations, krar, begena, help), desktop and 412 px phone, English | No serious or critical violations |
| Horizontal overflow | same pages; and 320 / 375 / 430 / 768 / 1024 / 1440 px on six pages (`browsers.spec.ts`) | None |
| Target size (WCAG 2.2 SC 2.5.8, ≥ 24 px) | buttons, selects, inputs and nav links on six pages at six widths | None below 24 × 24 CSS px; practice controls are designed at ≥ 44 px |
| Large-text preference | five screens at 390 px | No horizontal scroll, headings visible |
| Keyboard operation | virtual kebero (F/J keys), tab lists, dialogs in specific specs | Operable in Chromium, Firefox, WebKit smoke |
| Language | `<html lang>` switches `en`/`am`; English/Amharic string parity test | Pass |
| Reduced motion / high contrast | CSS media queries honoured by the design system; checked in component tests, not by a user | Engineering-verified only |
| Live-region announcements | status/alert roles on audio state, session expiry, import failures, sync | Asserted in E2E; not heard with a screen reader |
| Cross-language | Amharic pages were **not** axe-scanned; Amharic text is machine-assisted and unreviewed by a native speaker | Gap |

Fixes made because of these checks include the brand link accessible name (axe `label-in-name`), labelled controls on new forms,
status banners with appropriate roles, and error states with a way to retry.

## Not done — required before claiming anything

* Screen-reader walkthroughs: NVDA/JAWS (Windows), VoiceOver (macOS/iOS), TalkBack (Android) of: sign-in, tuner, a practice session,
  results, import, settings. (`REAL_DEVICE_CHECKLIST.md` §8.)
* Manual keyboard-only pass of every screen, including focus order and visible focus (SC 2.4.7, 2.4.11), drag alternatives (2.5.7: any drag-based
  interaction, e.g. in the melody editor, must be reviewed for a non-drag alternative), and consistent help (3.2.6).
* Colour contrast review of every state in light, dark and high-contrast modes, including charts and the pitch display (non-text
  contrast 1.4.11).
* The pitch/tuner visualisations are graphical; text equivalents (current note, cents, status) are provided, but their usefulness
  for blind learners has not been tested.
* Cognitive/language review of basic-mode explanations; Amharic proofreading by a native speaker; users with dyslexia or low vision.
* Time limits (SC 2.2.1): there are none in practice sessions; the signed-in session may expire (banner offers sign-in).
* Audio-only feedback for practice is not provided: the product is musical, but every visual result also has text.

## Known issues / risks

* Microphone-based features inherently require hearing/singing; alternative flows (virtual instruments, theory, notation views)
  exist but not a full equivalent for every exercise.
* Some third-party-like widgets are native elements (selects, dialogs); native behaviour varies across engines.
* Emulated phone viewports do not test touch target accuracy, pinch zoom or OS font scaling.

## How to re-run

```powershell
pnpm exec playwright test tests/e2e/phase4.spec.ts -g accessibility
```

Record screen-reader and manual results here with tester, tool, version and date. Do not delete negative results.
