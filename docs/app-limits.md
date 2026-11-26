# Local review app: known limits (2026-11-26)
- No automated analysis. The user cuts/exports the clip, runs the neutral-v1 prompt in a chat, records status, pastes the response.
- Pasted responses are unverified; hygiene filters (80 chars, error text) are not proof of a real model response.
- Saves live in this browser's localStorage only (metadata, statuses, pasted text; never video bytes). Files are matched by name+size+modified time+duration. Clearing site data loses them; Use Save session file for a strict-schema backup (same video only).
- Near/far is the user's own selection. Neutral-prompt responses are clip-level only. Side-prompt responses are bound to the side asked for; whether the model coached the right person is unverified.
- Timestamps in responses are assumed clip-relative; the model may use other conventions.
- Clip export re-records playback in real time (webm); quality/frame accuracy not guaranteed. ffmpeg command is the exact-cut alternative.
- Point bounds are set by hand; no automatic segmentation in the app. Chrome only tested; mobile tested at 420px emulation, not on a phone.
