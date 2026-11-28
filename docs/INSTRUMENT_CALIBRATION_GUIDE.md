# Instrument calibration guide

Applies to the Kebero and Tsenatsil academies (microphone detection) and the Begena/Krar tuning studio. **All detection has been tested
only with synthetic signals**; calibrating on your own instrument is how you (and an instructor) find out whether it works for you. See
`INSTRUMENT_VALIDATION.md` for the formal protocol instructors can run.

## General setup

1. Quiet room, microphone 30–60 cm from the instrument, **headphones for any metronome or backing** (speaker sound re-entering the
   microphone creates extra "events" — measured precision falls to 0.5 in that case).
2. *Settings → Audio setup*: pick the input and run the microphone check; if the level is clipping, move back or lower the input gain.
3. Run *Calibrate latency* if you play along with sound from the device (it is stored per browser).

## Kebero (two-sided drum) and Tsenatsil (sistrum)

Open the academy → **Calibration** (`CalibrationPanel`).

* **Kebero:** record a few seconds of clear strikes on each side in turn (the app shows the seconds per recording and counts detected hits).
  ZEMA tests whether the two sides sound different enough to be told apart. If yes it enables **head classification**; if not it says why
  and uses **timing-only** scoring (when each hit happened), never guessing which side was struck. The "left"/"right" labels are neutral
  practice positions, **not** traditional stroke names — ZEMA does not invent traditional strokes or patterns.
* **Tsenatsil:** shake several times with pauses. Check that each shake is detected **once** (the many small rattles must not count
  as separate events). If counts are wrong, shake with clearer pauses, move the microphone, or use timing-only/keyboard practice.
* The result is saved **in this browser only** (clear it with the *Clear* button or in Settings → Offline use and storage).
* Success criterion for yourself: detected count within ±1 of what you actually played, three times in a row.

## Begena and Krar tuning

Open the academy → **Tuning studio**.

* Create a **Tuning profile** (*New profile*), *Start from a qenet template*, or *Import profile*. A profile has a name, tonic, string
  count and, per string, a target in **cents above the tonic with a tolerance**. Every profile carries a status badge: *User-created*,
  *Template — unreviewed*, *Published approximation*, *Requires expert definition* or *Expert reviewed*. ZEMA does not claim any tuning
  is *the* traditional one — begena and krar tunings vary by tradition and teacher, and are often tuned by ear — and it never invents
  interval sets for Yaredic modes.
* Pluck one string at a time and let it ring; the tuner shows the note and cents difference and says "not enough clear sound" for
  noise or silence rather than guessing. The tuner says so when several strings share a pitch (it cannot identify the string from pitch alone) or when the fundamental is weak
  against its harmonics (octave uncertain). If the reading is an octave off, pluck more
  softly or closer to the sound hole and compare with a reference tone.
* Chords and strums are **not** recognised; strum exercises are scored for timing only.

## When to stop trusting the detector

Missed or extra events more than occasionally, readings that jump octaves, or any disagreement with a teacher's ear: stop using the
automatic score for that instrument/room, practise with the teacher, and tell the project (write down the device, microphone, room and
instrument) — those notes are exactly the evidence needed to improve and to complete the real-instrument validation.
