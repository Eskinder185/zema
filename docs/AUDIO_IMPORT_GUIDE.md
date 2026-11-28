# Importing audio

ZEMA analyses recordings **you** bring: a practice recording, a reference you are allowed to use, or a teacher's own recording.
ZEMA ships no commercial or traditional recordings.

## Before you import

* **Rights.** Import only what you have the right to use. Each item has a *Rights and permission* field (my own recording, permission
  granted, public domain, personal use only, unknown). Imports are private to you: *Private: visible only to you.*
* **Privacy.** The file is uploaded to the server so it can be analysed (live microphone practice, by contrast, stays on your device).
  You can delete an item at any time and set automatic deletion after 30, 90 or 365 days (*Account → Privacy*). Deleting your
  account removes all imports.

## Supported files

WAV, MP3, M4A, FLAC, OGG or WebM, up to **50 MB** and **15 minutes** per file (administrators can change both limits). The content is
checked, not only the file name: unsupported, empty, oversized or corrupt files are rejected with a message. Duplicates are detected
automatically ("Already in your library"). You can also *Record a reference* directly in the browser, or *Add a link only* (an https
link to an external site — link-only items are never analysed).

## Steps

1. Open **Library → Imports** (`/imports`) and sign in if asked. Drag audio onto the page or *Choose files*; files appear in the
   **Upload queue**; *Upload* (or *Upload all*). Failed uploads can be retried.
2. Open the item (*My library*). Its status moves *Queued → Analysing → Ready*, or *Melody unreliable* / *Analysis failed* with the
   reason. A minute of audio takes about 6 seconds on a modern CPU; analysis runs in the background worker, so you can leave the page.
3. Fill in **Details**: Amharic/English title, transliteration, performer, rights, context (devotional mezmur, formal liturgical zema,
   other), source and attribution, difficulty, and lyrics (one line per phrase). Original text is kept exactly as typed; ZEMA never
   auto-corrects lyrics.
4. Read the **Analysis quality report**: whether melody extraction is *Reliable* or *Unreliable*, the recording type (likely solo voice,
   likely mixed/multiple parts, difficult to analyse), detected phrases, melody range and audio quality. It is an estimate: listen
   (*Playback version* / *Original file*) and compare.
5. **Edit melody** (`Reference melody editor`): select a time range on the waveform/pitch contour, then *Octave up/down*, *Mark silence*,
   *Mark phrase*, *Mark ornament* (with tolerance in cents), *Mark flexible timing*, add *Timed lyrics* lines from a selection, and
   *Undo/Redo/Restore original*. Pitch is edited continuously in cents — nothing is snapped to Western equal temperament. *Save new
   version* keeps a version history (and optionally an alternate version name); *Approve* marks a version as approved **for your own
   practice** — it is not public approval.
6. **Practise** with the item in the Song Studio (`/studio`): sing along and see where you start high or low, drift, or lose a phrase.
   Items you mark *Allow transposition and speed changes* can be adapted.

## When analysis is unreliable

Noisy, reverberant, multi-voice or heavily accompanied recordings can give weak or wrong contours: ZEMA flags *Melody unreliable* and
does **not** score against material it cannot track. Prefer a clear solo recording; trim long silences; avoid loud accompaniment on
the same pitches. Choirs and polyphony are not separated (no source separation ships).

## Sharing and removal

* **Share with an instructor** (item → *Share with an instructor*): enter the instructor's share code or e-mail and an optional message.
  They see only that item while sharing is on and can add comments. *Stop sharing* ends access immediately (media links are re-checked
  on every fetch).
* **Delete** (item → *Delete*): "Delete this item and its stored audio permanently?" removes the original, derived files and analysis.
* **Re-analyse** re-processes an item under the current algorithm version; earlier results keep their old version label and are never
  silently rewritten.

## If it fails

See `TROUBLESHOOTING.md` ("An import is failed"). Operators: check the worker on the Operations page and logs by request id.
