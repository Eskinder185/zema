# Product Requirements

## 1. Mission

ZEMA (ዜማ) is an independent, free, production-grade platform that teaches
Ethiopian Orthodox mezmur and traditional instruments. It must teach, listen,
analyse, demonstrate, evaluate, recommend improvements and measure progress —
reaching functional parity with the publicly documented premium capabilities of
leading consumer singing-training apps (real-time pitch feedback, vocal range
discovery, warm-ups, guided lessons, sing-along with scoring, progress
tracking) and extending them to Ethiopian Orthodox repertoire and instruments.

ZEMA is original: no proprietary code, branding, illustrations, interface
designs, catalogs or lesson material from any other product.

## 2. Audiences

| Persona | Needs |
| --- | --- |
| Complete beginner | No musical knowledge assumed; plain-language guidance; confidence |
| Intermediate learner | Structured progression, measurable accuracy |
| Experienced singer | Repertoire, nuance (qenet, ornamentation), efficient practice |
| Choir member (መዘምራን) | Part learning, timing, blending, liturgical repertoire |
| Instructor / choir leader | Review recordings, assign work, approve content |

## 3. Academies (independent but interconnected)

Each academy must work on its own (own curriculum, practice tools, progress)
while sharing identity, audio engine and progress model.

1. **Mezmur** — breath, posture, pitch matching, melody, phrasing, Amharic and Ge'ez lyrics, choir parts.
2. **Kebero** — hand strokes, patterns, tempo stability, accompaniment.
3. **Tsenatsil** — grip and motion, pulse/subdivision, synchrony with choir.
4. **Begena** — tuning, plucking technique, singing with begena.
5. **Krar** — qenet tuning, strumming/plucking, melody playing.

## 4. Capability requirements (by phase)

| Area | Requirement | Phase |
| --- | --- | --- |
| Foundation | App shell, routes, onboarding, guest mode, en/am, themes, accessibility, mic setup and quality check, data model, API, worker | 1 |
| Voice | Live pitch tracking, tuner, vocal range discovery, daily warm-ups, practice studio with real-time feedback, latency calibration | 2 |
| Repertoire | Mezmur library (rights-cleared), user audio imports, reference analysis, synced lyrics (Amharic/Ge'ez/transliteration/translation), sing-along scoring, favorites | 3 |
| Instruments | Onset/tempo analysis, kebero & tsenatsil rhythm training, begena & krar tuning and technique evaluation, rhythm studio | 4 |
| Progress & teaching | Performance history, achievements, recommendations, instructor workspace, content management & publication workflow, hosted accounts UI, production hardening | 5 |

## 5. Non-functional requirements

- **Real analysis only**; deterministic DSP; optional AI behind provider interfaces.
- **Privacy**: on-device processing of live audio; explicit consent for uploads; private by default.
- **Latency**: live visual feedback ≤ 50 ms after the analysed block on desktop Chrome (Phase 2 target, to be measured).
- **Accessibility**: WCAG 2.2 AA target; keyboard, screen readers, reduced motion, high contrast, ≥ 44 px practice targets.
- **Languages**: English and Amharic UI; Ge'ez text in content; Ethiopic fonts bundled.
- **Platforms**: desktop/tablet/mobile browsers (Chrome, Edge, Firefox, Safari incl. iOS).
- **No paid tier or payment requirement.**
- **Evidence**: no "production ready" claims without recorded tests.

## 6. Out of scope (for now)

Native mobile apps; live multi-user rehearsal; selling content; social feeds.
