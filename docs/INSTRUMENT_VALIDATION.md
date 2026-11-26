# Instrument validation protocol

**Status: not yet performed.** Everything ZEMA currently knows about its percussion and string detectors comes from
*synthetic* signals (`docs/benchmarks/instrument-benchmark.md`). Synthetic audio proves the algorithms behave as
specified under controlled conditions; it does **not** show that they work on a physical kebero, tsenatsil, begena or
krar, in real rooms, with real players. This protocol lets instructors and experienced players close that gap.

## What is claimed today (and what is not)

| Capability | Evidence today | Not yet shown |
| --- | --- | --- |
| Onset timing on clean percussive hits | Synthetic: median error ≈ 11 ms, recall/precision 1.0 | Any physical drum or sistrum |
| Distinguishing two kebero head positions | Mechanism tested with two synthetic timbres; falls back to timing-only when not separable | Whether real kebero sides separate with a phone/laptop microphone |
| One event per shake | Synthetic shakes with 5 internal rattles → 1 event | Real sistrum jingle patterns, different instruments |
| String pitch / tuning | Synthetic Karplus–Strong plucks 82–880 Hz: median error ≈ 5 cents; refuses noise/silence | Real begena buzz, real krar strings, octave behaviour |
| Strum / chord recognition | **Not attempted**: strum exercises are scored for timing only | Multi-pitch detection |
| Echo / speaker bleed | Documented limitation: delayed copies create extra events (precision 0.5) | Mitigation |

## Protocol for each instrument (≈ 45 minutes per player)

Equipment: the learner's usual device and microphone, a quiet room, a second noisy condition (fan or conversation),
a metronome app to set tempo independently, and the exercise list from the academy.

1. **Record conditions.** Device, browser, microphone, distance to instrument, room, instrument (type, size, string
   count / drum size), player experience. Note whether headphones were used for the metronome.
2. **Calibration check** (kebero, tsenatsil): run *Calibrate microphone*. Record the detected count versus the true
   number of strikes/shakes the player performed (count by video or tally). Expected target: within ±1.
3. **Detection accuracy.** For five level-1 exercises per instrument, play at 60 and 90 BPM in virtual-free *microphone*
   mode. A reviewer counts missed and extra events from a video or a reference tap track; compare with ZEMA's
   hits/missed/extra. Report precision and recall per exercise.
4. **Timing accuracy.** Play along to the metronome while a second device records both the metronome and the
   instrument. Measure onset offsets in an audio editor and compare with ZEMA's reported mean offset. Report the
   difference per player and the latency-compensation source (calibrated / browser-reported).
5. **Head classification** (kebero): strike left/right alternately for 30 strikes. Record calibration verdict
   (usable or timing-only) and the share of correctly labelled strikes when usable.
6. **String tuning** (begena, krar): tune each string by ear against a reference or tuner, then read ZEMA's value.
   Record the difference in cents per string, whether the reading appeared at all, and any octave or ambiguity
   messages. Repeat with the buzzing/damping the player normally uses.
7. **Noise and bleed.** Repeat steps 3 and 6 in the noisy condition and with the metronome through speakers.
8. **Instructor review.** An instructor rates whether the feedback text was correct, helpful and respectful of the
   tradition, and flags any statement that implies authenticity ZEMA cannot support.

## Acceptance thresholds (proposed — instructors may revise with justification)

- Detection recall ≥ 0.9 and precision ≥ 0.85 for level-1 exercises in the quiet condition, per instrument.
- Mean timing offset within ±25 ms of the reference measurement.
- String readings within ±15 cents of a trusted tuner when ZEMA shows a value; ZEMA must show *no* value rather than
  a wrong one when the signal is unclear (false confident readings count as failures).
- When head classes are not separable, ZEMA must report timing-only (never invented labels).

## Reporting

Create `docs/validation/<date>-<instrument>.md` with the conditions, per-exercise tables, raw ZEMA outputs
(screenshots of results are fine), the reviewer's notes and a pass/fail against each threshold. Do **not** commit
recordings of players unless they have given written permission; summaries are sufficient.
Update `docs/feature-registry.json` limitations only after a validation report exists.
