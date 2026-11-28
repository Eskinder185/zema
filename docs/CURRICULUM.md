# Instrument curriculum (Phase 3)

## Content classes

| Class | Meaning | Where it appears |
| --- | --- | --- |
| `generic-technique` | Original ZEMA practice material: pulse, alternation, accents, subdivisions, string order. Makes **no** claim to be traditional. | All 80 shipped exercises (20 per academy) |
| `traditional-reviewed` | Patterns, tunings or pieces reviewed by knowledgeable instructors, with sources and a review record. | **None yet.** `TRADITIONAL_COLLECTION` is empty by design |
| `unverified-draft` | Learner/instructor imports and locally authored patterns; always `review: pending`. | "My draft patterns" |

Imported packages are validated (`validatePatternDef`, `validateTuningProfile`): ids and tokens are whitelisted, tempo and
size bounded, and a package can never declare itself `traditional-reviewed` or `expert-reviewed`. Publication needs the
Phase-4 review workflow.

## Source registry

`content/sources/registry.json` lists every source consulted. All current entries are *secondary web* material and are
marked **unverified**; one is a scholarly reference named by a web page and **not read**. They support only general
background (instrument names, five/six-string krar, ten-string begena, four kignit names, tuning by ear). They are shown
in each academy's *Sources* tab with their caveats. No exercise relies on them for an authenticity claim.

Open research questions for instructors: traditional stroke vocabulary and hand technique for kebero; reviewed patterns
and their liturgical contexts for kebero and tsenatsil; begena string numbering and tuning traditions (and where it is
played); krar string-by-string tunings per kignit and regional variants; the cultural role of each instrument (the krar
does not share the kebero/tsenatsil liturgical role).

## Levels and competencies

Every academy has three levels × ≥ 5 exercises (kebero 8/7/5, tsenatsil 8/7/5, begena 8/7/5, krar 8/7/5).

| Level | Competencies (instrument-agnostic wording) |
| --- | --- |
| 1 Foundations | Produce single events cleanly; keep a steady pulse; alternate; place rests; play accents (strings: identify and pluck individual strings, repeat a note, simple up/down order) |
| 2 Developing | Subdivide the beat; syncopation/off-beat answers; three-beat bars; call and response; shifting accents (strings: runs, alternation, drone-like low–high pairing, simple motifs, strum/mute for krar) |
| 3 Advanced technique | Faster subdivisions, coordination, syncopated placement, longer phrases |

An exercise counts as completed when the learner has a scored attempt ≥ 70 under a single scoring configuration, **or** marks
it done manually. Assessment problems (microphone limits, no instrument at hand) never block progress; any exercise can be
opened at any time.

## Modes per exercise

- **Listen** — synthetic demonstration on the rhythm highway.
- **Virtual instrument** — touch, mouse, keyboard (kebero F/J; tsenatsil Space; strings 1–9/0, krar S for strum); optional
  tsenatsil device-motion input with explicit permission (detects shakes only). Taps are timed on the audio clock and
  compensated for output latency. Touch pressure is never faked.
- **My instrument (microphone)** — onset detection (kebero, strings), shake-burst grouping (tsenatsil), harmonic-aware pitch
  for plucked notes when a tuning profile provides targets. Head labels only after a successful calibration; otherwise
  timing-only. Strum/mute events are scored for timing only.

## Scoring (`zema.event-match@1.0.0`)

One-to-one monotone matching within the profile window (150/100/60 ms). Reported: hits, missed, extra, precision/recall,
pattern completion, mean signed offset (early/late), tempo ratio and drift from a linear fit, accent consistency (from
measured strengths), head/string accuracy (virtual input, or calibrated and confident microphone classes), note accuracy
(pitched events with confident pitch). Overall = 60 % F1 + 40 % timing; `insufficient-evidence` when nothing is detected,
far too much is detected, or recall is below the profile minimum. Coaching comes only from measured findings
(`zema.instrument-coaching@1.0.0`) and never comments on technique ZEMA cannot observe (direction, wrist angle, fingering).

## Ensemble Studio

Separate tracks (vocal reference from the learner's own imports, kebero guide, tsenatsil guide, string guide) with
independent volume/mute/solo, shared tempo, count-in, looping and exportable configuration. Imports marked *formal
liturgical zema* disable instrument tracks entirely; unspecified context warns. The studio is a practice aid for one player;
assessment stays per-instrument.

## Phase 4: competency curriculum (`zema.curriculum@1.0.0`)

44 original competencies across the five academies (mezmur 11, kebero 8, tsenatsil 9, begena 7, krar 9) in four levels —
foundations, beginner, intermediate, advanced — plus the *independent* and *instructor-led* tracks. Each competency lists
the exercises that can demonstrate it, the prerequisites that make it the natural next step, a lesson `version`, and the
evidence rule: scored attempts reaching 70 under **one** scoring configuration (per exercise), criterion evidence
(a tuning check inside the profile's own tolerance), or manual/instructor confirmation. `validateCurriculum` checks unique
ids, existing prerequisites and exercises, acyclicity and that prerequisites never sit at a higher level;
`curriculumManifest` gives a hashable manifest.

Nothing is locked. A level ("course") is complete when every competency in it is demonstrated or confirmed. Insufficient-
evidence attempts count as practice only. Competency thresholds are engineering defaults awaiting instructor review.
Instructor-authored courses and traditional pathways enter through the content workflow (`docs/LESSON_PACKAGE_SCHEMA.md`).

### Daily planner and spaced repetition

`buildSessionPlan` creates 5/10/15/20/30-minute sessions: gentle start (or tuning check / pulse preparation for
instruments), ear training, next-competency technique, a spaced review of something measured as difficult, the learner's own
repertoire, an independent performance of something already demonstrated, and a progress review. Slots that cannot be filled
from the learner's own material are omitted with the reason shown. Spaced repetition uses Leitner boxes (1/2/4/8/16/32
days) derived from recorded attempts only, for whole exercises and for individual phrases.

