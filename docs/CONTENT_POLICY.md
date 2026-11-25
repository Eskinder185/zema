# Content Policy

## 1. Principles

- **Respect the tradition.** Ethiopian Orthodox Tewahedo liturgical music is
  sacred. Content is prepared with, and reviewed by, qualified church
  musicians (e.g. merigeta, memhir, choir leaders).
- **Rights first.** Nothing is published without documented rights.
- **Privacy.** Learner recordings belong to the learner and are private by default.
- **Honesty.** Approximations are labelled as such; nothing is invented.

## 2. Rights and permissions

Every published media asset or text with third-party rights needs a
`content_rights` row: holder, license (`owned`, `licensed`,
`permission-granted`, `public-domain`, `cc-by`, `cc-by-sa`, `user-private`),
whether redistribution and analysis are allowed, validity window and the
permission document key. The database enforces:

- platform media (`owner_id IS NULL`) must reference rights;
- a mezmur version with reference audio must reference rights.

Do not add commercial recordings, copyrighted lyrics or lesson material
without written permission. Do not scrape streaming platforms.

## 3. User-provided audio

User imports (Phase 3) are a primary content source for personal practice:
stored privately (`visibility = private`, RLS-protected), analysed only for the
owner, never shared or used for training without explicit, revocable consent.
Sharing with an instructor is an explicit action.

## 4. Review and publication workflow

`draft → in-review → approved → published` (and `archived`), logged in
`publication_events` with actor and note. Requirements before `approved`:

- Liturgical accuracy reviewed by a qualified church musician.
- Amharic and Ge'ez text proofread by a fluent reviewer; transliteration
  scheme documented.
- Rights verified (`verified_by`, `verified_at`).
- Accessibility: captions/lyrics available for audio; alt text for images.

## 5. Musical-tradition specifics

- **Qenet** (Tezeta, Bati, Ambassel, Anchihoye): the 12-TET interval sets in
  `music-engine/modes.ts` are published approximations (status
  `approximation-published`). Evaluation must use mode-aware, generous
  tolerances and never penalise authentic intonation.
- **Yaredic chant modes** (Ge'ez, Ezel, Araray): not encoded as intervals
  (`requires-expert-definition`). Definitions must come from expert review.
- **Instrument tunings** (begena, krar per-string targets) and **kebero /
  tsenatsil patterns** are defined with instructors; until then they are marked
  provisional in data and UI.
- Avoid excessive or decorative use of sacred symbols in UI and marketing.

## 6. Synthetic fixtures

Tests use generated signals only (`content/fixtures/synthetic/README.md`).
Real recordings never enter the repository.

## 7. Translations

Amharic UI strings in Phase 1 are a draft requiring fluent review (`I18N-002`).
