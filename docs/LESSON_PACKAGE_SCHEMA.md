# Lesson package schema — `zema.lesson-package/1`

Portable, text-only lesson packages for sharing practice material between learners and instructors.
Implemented in `packages/music-engine/src/library/package.ts` (`parseLessonPackage`, `exportLessonPackage`);
the same validator is used by the content workspace and by tests.

## Safety model

A package is **data**. Importing it never executes anything, never reads or writes a file path, and never fetches a
URL. Specifically:

* JSON only, at most **1 MB**, nesting depth ≤ 12.
* Keys that could carry behaviour are rejected anywhere in the document: `__proto__`, `constructor`, `prototype`,
  `script(s)`, `eval`, `exec`, `command`, `href`, `src`, `url`, `uri`, `path`, `file(name)`, `media(Refs)`, `binary`,
  `data`, `base64`, `import`, `require`, and any key starting with `on` (event handlers).
* String values are rejected when they contain HTML tags, `javascript:`/`vbscript:`/`data:text/html`/`file://`
  schemes, `../` traversal, absolute file-system paths, control characters or bidirectional-override characters.
* Identifiers are lowercase letters, digits and hyphens.
* **A package can never declare itself reviewed.** Whatever it says, an imported package is
  `provenance: "unverified-draft"`, `review: "pending"`; embedded rhythm patterns are forced to `unverified-draft`,
  tuning profiles to `user-created`, lyrics to `unreviewed`. Only the content workflow (technical, content and rights
  review, then publication) can approve content.
* No audio is embedded. Recordings are imported separately through the audio pipeline.

## Document

```jsonc
{
  "schema": "zema.lesson-package/1",
  "id": "my-lesson",                       // [a-z0-9-], 2–64 chars
  "title": "Steady pulse",                 // ≤ 120 chars
  "description": "What it teaches",        // ≤ 2000 chars
  "academy": "kebero",                     // mezmur | kebero | tsenatsil | begena | krar
  "level": "foundations",                  // foundations | beginner | intermediate | advanced
  "version": 1,                            // positive integer; bump when content changes
  "author": "Name",                        // ≤ 120 chars
  "license": { "holder": "Name", "statement": "Original material by the author." },
  "items": [                               // at most 100
    { "type": "rhythm-pattern", "pattern": { /* RhythmPatternDef: id, instrument, level, bpm, beatsPerBar, grid, steps, focus */ } },
    { "type": "tuning-profile",  "profile": { /* TuningProfile: instrument, name, tonicHz, strings[] */ } },
    { "type": "lyrics",          "lyrics":  { /* zema.lyrics/1 document */ } },
    { "type": "note",            "text": "Play slowly." }
  ]
}
```

## Lyrics document — `zema.lyrics/1`

`id`, `language` (BCP-47-style tag), `lines[]` (`id`, `start`/`end` seconds or `null`, `text`, `original`, optional
`section` `{kind, index, repeatOf}` and `translations` keyed by language tag), `source`, and `review`
`{status, history[]}`. `original` is the text exactly as first entered and is never rewritten; every edit, retiming,
translation and review is appended to `review.history`. Text is stored NFC-normalised; control and bidi-override
characters are rejected. LRC, SRT and WebVTT can be imported and exported; imports never execute markup and strip tags.

## Versioning

`version` is the package's own version. The schema string changes (`/2`) for incompatible format changes; readers
must reject unknown schemas.
