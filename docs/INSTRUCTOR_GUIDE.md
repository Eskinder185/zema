# Instructor guide

For teachers, choir leaders and merigeta who use ZEMA with learners. ZEMA gives feedback from the measured sound; it **does not
replace the instructor and is not an authority on liturgical practice** — your judgement overrides any score.

## Getting access

An administrator grants the **instructor** role to your account (*Account → sign in*, then the administrator runs the role grant;
see `DEPLOYMENT.md`). Without it, the page says "This account is not an instructor". Other roles: *content-editor* and *reviewer*
(for the publication workflow), *admin*.

## The instructor workspace (`/instructor`)

* **Your share code** — give it to a learner (*Copy code*). The learner enters the code or your e-mail when they share something.
* **Shared with you** — only the practice reports and recordings learners *chose* to share, and only until they stop sharing. When a
  learner stops, the item disappears for you at once ("This share is no longer available").
* **Open** a shared item to see:
  * a *practice report* (score where measurable; "Not enough clear sound to score" where the sound was unclear — ZEMA withholds a
    number instead of guessing), the findings and the scoring version;
  * a *shared recording* with playback (signed links that are re-checked on every request);
  * **Comments**, optionally anchored to a time in seconds. Comments are visible to the learner.
* **Assign a lesson** — choose a learner who currently shares something with you, a lesson, an optional note and a due date. You can
  assign only to learners who currently share with you.

## Interpreting what you see

* Scores come from deterministic, versioned signal processing (`zema.vocal-score@…`). They are **estimates**; they have been tested
  only with synthetic signals, not yet against expert judgement on real voices or instruments (`AUDIO_BENCHMARK_REPORT.md`).
  A useful exercise: compare ZEMA's findings with your own assessment for a few learners and write the disagreements down — that is
  the evidence the project needs.
* *Advanced* feedback detail (the learner's *Settings*) shows the measured numbers behind each statement ("started phrase 2 below the
  reference in 3 of your last 3 attempts"); *Basic* mode explains in plain language.
* Pitch is measured in cents and not forced onto 12-tone equal temperament for qenet; Yaredic modes (Ge'ez, Ezel, Araray) are not
  defined in ZEMA and **need your expert definition** before they can be taught with automatic feedback.
* Instrument detection (kebero/tsenatsil onsets, begena/krar tuning) is unvalidated on physical instruments. Please run the protocol in
  `INSTRUMENT_VALIDATION.md` and `INSTRUMENT_CALIBRATION_GUIDE.md` with a learner and record what you find.

## Content review (reviewers and editors)

Lessons, patterns and anything about Ethiopian traditions are **drafts until a qualified person reviews them**. In *Content*
(`/content`): draft → in review → approved → published, with the actor and note recorded in an append-only log. Check, in order:
liturgical accuracy, Amharic/Ge'ez text, the rights record (who may let us publish this, under what permission), and that the
content does not present an approximation as authoritative. See `CONTENT_POLICY.md` and `CONTENT_RIGHTS_REGISTER.md`. Never approve
something you cannot verify; "unverified" is a valid and honest state.

## Privacy duties

Treat a learner's shared recording as private: use it only to give feedback; do not download or forward it; learners can withdraw access
at any time. Do not ask learners to share more than needed.
