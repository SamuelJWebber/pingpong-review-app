# Review app: known limits (updated 2026-11-28)

## What has and has not been tried

- **No real model has been called from this app.** The request and reply shapes for Anthropic, Gemini and OpenAI-compatible endpoints follow each provider's public documentation as read on 2026-11-28 and are exercised against a local stand-in server (`scripts/e2e_app.js`). The hosted-Claude path is exercised against a pretend host that implements the documented contract. Expect the first real run to need a look.
- **No real footage has gone through it.** Every test uses generated test-pattern video. Frame capture, sheet layout and the motion scan are therefore shown to work mechanically, not to show a player well.
- **Not tried on a real phone.** Checked in desktop Chrome and in Chrome's device emulation at 412 px.

## Model reviews

- A review is an AI model's reading of a few still frames. The checks on a reply look at its form only: the shape, time ranges inside the clip, rubric ids, no measurements, no health advice. They cannot tell whether the model saw what it says. Every review is labelled unverified.
- The model never receives video. Frames are about 0.1 to 0.5 s apart, so most motion is missing and the moment of contact is usually not in any frame. The ball is a few pixels wide and rarely visible. A note about contact point, backswing, elbow, follow-through or body drive from such frames is flagged.
- More frames a second means smaller frames, because a review sends at most 8 images (fewer if the host allows fewer) of about 1.2 megapixels each, and at most 48 frames. On a wide venue camera a player is small to begin with.
- Near and far are the model's reading of the picture. Nothing checks that it took the right person as "near".
- A reply that does not parse, or breaks a check, is recorded as a failure. There is no automatic retry.
- In a hosted Claude page, if you decline Claude's permission prompt (or the host refuses), the page stops offering Claude until it is reloaded. It does not ask again by itself, and nothing is recorded on the point.
- "Review again" asks for a fresh answer. Two runs on the same clip can differ; nothing measures how much.
- The `frames-v1` prompt has never been evaluated. It was written from the build-spec rubric and the lessons in `docs/model-test-*.md`.

## Practice plan

- It is a count of what the reviews said, so it inherits every error in them. A fault that a model repeats wrongly in three points becomes a fix.
- The threshold (3 points, or 2 when fewer than 6 were reviewed), the ranking and the confidence words are rules from the build spec, not measured values.
- Cues and drills are generic text for each of the ten rubric items. They are not chosen from the footage.
- Pasted free-text responses are shown but not counted.

## Point suggestions

- A suggestion marks a stretch where pixels changed. It does not know what a point is. Measured earlier (`docs/video-first-mvp.md`): motion separates activity from idle well, and does not separate a rally from walking or picking up the ball.
- The thresholds are starting values, tested on generated video only. Camera shake, a second table in frame, or people walking past will produce candidates.
- The scan plays the video at up to 16x. A phone that cannot decode that fast samples less often and may miss short points. Keep the page in front while it runs: a browser slows timers in a background tab.
- If a device takes more than 20 s to jump to a frame, the review fails with that reason. It does not send a stale frame under a new time stamp.

## Keys, storage, privacy

- An own-key provider's key is kept in memory for the page load only, unless the user ticks "Remember keys on this computer". A remembered key sits in the browser's `localStorage`, readable by anyone who can use that browser profile and, in Chrome, by any other page opened from a `file://` address. A key stored by an earlier version is ignored and wiped on the next settings save. It is sent only in a request header to the address shown, never in an address, and never written to a session file or report. Plain `http` is accepted only for `localhost`.
- Sessions autosave in the browser (points, statuses, reviews, pasted text; never video or frames). A file is matched by name, size and duration. Clearing site data loses the autosave; use Save session file. If storage is blocked the page says so and keeps working in memory.
- Frames show everyone in the picture. The app asks before the first send to each connection and says so. It cannot know whether you may share the footage.
- `window.PP_AUTO_DIALOG` is a hook for the automated tests: when a page script sets it to a function, that function answers the app's dialogs. Nothing sets it in normal use.

## By-hand route (unchanged)

- Pasted responses are unverified; the 80-character and error-text filters are not proof of a real model response.
- Neutral-prompt responses are clip-level only. Side-prompt responses are bound to the side asked for; whether the model coached the right person is unverified.
- Timestamps in a pasted response are assumed clip-relative; the model may use other conventions.
- Clip export re-records playback in real time (webm); quality and frame accuracy are not guaranteed. The ffmpeg command is the exact-cut alternative.
