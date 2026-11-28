# Privacy policy — DRAFT for legal review

> **Status: draft written from the behaviour of the implemented software. It has NOT been reviewed by a lawyer.** It does not
> claim compliance with GDPR, COPPA, CCPA or any other law. The operator must complete the bracketed fields, have the text
> reviewed for each jurisdiction in which ZEMA is offered (including rules for children), and keep it in step with the software.

## 1. Who is responsible
[Operator name, address and contact e-mail — to be completed by the operator.]

## 2. What ZEMA does with your voice and instruments
* **Microphone.** The microphone is used only after you press *Start*. Singing and playing are analysed **on your device**; the
  sound is not uploaded. Closing the page, leaving the screen or pressing *Stop* releases the microphone.
* **Practice results.** After an attempt ZEMA stores numbers (scores where they could be measured, timing and pitch findings,
  exercise name, date, duration and the scoring version) on your device. If you sign in, the same results are sent to your
  account so that your progress follows you. No audio is included.
* **Imported recordings.** If you import a recording it is uploaded to the server so it can be analysed. It is **private to you**
  by default. You can delete it at any time, and you can choose *Automatically delete my imported recordings* after 30, 90 or
  365 days.
* **Sharing with an instructor.** Only if you choose, you can share one practice report or one recording with one named
  instructor. They see only that item, only while sharing is on, and can add comments. You can stop sharing at any time and
  access ends immediately.

## 3. What ZEMA does **not** do
* It does not use your recordings or results to train models. It does not sell data. It has no advertising or tracking
  scripts and does not set tracking cookies.
* It does not send your recordings, lyrics, titles, device names or anything that identifies you to an AI provider. The
  optional AI helper (off by default) can receive **anonymous measured findings** (for example "started 40 cents low in 3 of
  5 attempts"), only after you enable it and agree on the AI settings page. A local model on your own computer sends
  nothing off your machine.

## 4. Data we hold when you have an account
Account identifier and e-mail (from the sign-in service), display name, preferences, practice sessions and scores, imported
recordings and their analysis, lyrics you wrote, collections, shares and assignments, an encrypted AI provider key if you added
one, and an audit log of sensitive actions (such as publishing content or deleting an account) that records identifiers and
timestamps but no recordings or lyrics.

## 5. Your choices
* **Export** your data (Account → *Export my data*): a JSON file of your profile, progress, lyrics, collections and results.
* **Delete recordings** one by one, or set automatic deletion.
* **Delete your account** (Account → *Delete my account*): removes your recordings, history, lyrics, collections, shares, AI
  settings and unpublished content and anonymises the account record. Content you published stays, attributed to a deleted
  account. **Backups** keep copies until they rotate out (the operator's schedule keeps 14 copies).
* **Local data.** Everything on your device can be deleted from Settings → *Offline use and storage*. The offline cache holds
  the application's own files only; it never stores your recordings or account data.

## 6. Security
Transport encryption (HTTPS), private storage, short-lived signed media links, row-level isolation between accounts and
encrypted provider keys are described in `docs/SECURITY_ARCHITECTURE.md`. No system is perfectly secure and no independent
security audit has been carried out.

## 7. Retention
Practice results and imports stay until you delete them (or the retention period you chose expires). Deleted data is removed
from live systems immediately and from backups as they rotate. Logs contain request identifiers and timings only and are kept
for [period — operator to define].

## 8. Children
[The operator must decide the minimum age and obtain any parental consent required by law before offering ZEMA to children.]

## 9. Changes and contact
[Process for announcing changes and the contact for privacy requests — operator to complete.]
