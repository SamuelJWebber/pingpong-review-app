PINGPONG POINT REVIEW (local)
=============================
Start: unzip this folder, then open index.html IN CHROME: right-click index.html > Open with > Google Chrome,
or drag index.html into an open Chrome window. (A double-click may open another browser; only desktop Chrome is tested.)
Nothing is installed, uploaded or sent. The page makes no network calls and calls no AI model.

1. Choose a video file from your computer (the video stays on your disk).
2. Play it. Press s at the start of a point, e at the end, a to add it (or use the buttons / type times).
   Mark complete points (serve to decided). Keep the scoreboard update for THIS point outside the clip.
3. Optional: pick near or far camera. This is only your own claim.
4. Select a point. To get a review you do it by hand, because automatic analysis is not connected:
   a. "Export clip file" (records the point; takes as long as the point) or use the ffmpeg command.
   b. Open a chat with a video-capable model, attach the clip, paste ONE prompt (Neutral or Side) and press
      the matching "I sent..." button.
   c. If the model fails, write what happened under "Record failure". The point stays FAILED, with no review.
   d. If it answers, paste the full response and press Import. It is labelled USER-PASTED, UNVERIFIED.
5. Click any 0:05-style timestamp in a response to jump the video there (assumes times are relative to the clip).

Prompts: Neutral names no player, so its response is clip-level and is never shown as advice for a side.
Side adds one sentence asking for coaching of the near or far player you selected; switching sides then hides it.

Saving: points autosave in this browser for this exact file (name, size, duration). Use "Save session file"
to get a .pp-session.json backup and "Load session file" to restore it. A session file only loads for the same
video (name, size and duration must match), is checked strictly, and never carries video.
Clearing browser site data deletes the autosave, so keep a session file.

Limits: responses are not verified and are not coach truth. Near/far identity is not verified.
Clip export is a real-time re-record. Chrome desktop is the tested browser.
Safety: unsent response/failure text is saved per point as you type (survives point switches, reloads). Unlike points, statuses and imported responses, it is NOT included in the session file, so copy any text you still need before clearing browser data or switching computers. Changing a point's bounds or resetting it asks first, then clears that point's unsent text (Undo restores it).
Delete, Reset, and editing bounds of a point that has a response/failure/awaiting state ask first, and
"Undo" (top bar, last 10 changes) restores the previous state. Undo is cleared when you open another video.
Export clip file produces a .webm that is VIDEO ONLY (no audio) re-recorded in real time by Chrome (VP9/VP8);
it may not open in all players or upload sites, and is not frame-exact. Use the shown ffmpeg command for an exact mp4 cut.
Keys: s start, e end, a add, space play/pause, left/right 1s (shift 0.1s), only when not typing in a field.

To carry a measurable cue into your next session:
- Choose "Set a practice cue" and describe one observable outcome, for example "My first receive landed."
- Select and replay each marked point. Under "My score", record Met cue, Missed cue, Unclear, or No opportunity.
  For a receive cue, a point where you served has no opportunity. Leave unwatched points unmarked.
- "Download practice card (.txt)" saves your counts, the source timestamps and a blank tally for next time.
  Use the same cue and point-selection rule each session. The rate covers only met and missed opportunities.
- Save the session file to back up these observations. A session with a practice card uses file version 2.
  This version of the app reads v1 and v2 backups. Earlier app versions can read v1 backups.
