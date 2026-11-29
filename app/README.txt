PING PONG POINT REVIEW
======================
Start: open index.html in Chrome (right-click index.html > Open with > Google Chrome, or drag it into a
Chrome window), or open the hosted page if you were given a link. Nothing is installed.
Your video is played from your own device. It is never uploaded. What can leave the device, and only when
you press a Review button, is a handful of still frames of the point you are reviewing.

1. CHOOSE A VIDEO from your device.

2. MARK POINTS, each from the serve to the moment it is decided.
   By hand: play, press s at the start, e at the end, a to add (or use the buttons, or type the times).
   Or press "Suggest points from motion". The app plays through the video quickly and marks every stretch
   where something moved. A suggestion is only a candidate: it often runs on into the walk to pick up the
   ball, and it cannot tell a rally from a warm-up. Play each one, trim the start and end, then press
   "Bounds look right" (or save new bounds). A point cannot be reviewed before that.
   Keep the scoreboard change for a point outside its clip: scoreboards flip after the point before.

3. SAY WHICH PLAYER YOU ARE: near or far from the camera. Hand and level are optional. Nothing checks who
   is who. The practice plan is built for the player you pick.

4. REVIEW. Select a point and press "Review this point", or press "Review all confirmed points" (up to 12
   at a time). The app captures still frames across the clip, stamps each with its time, packs them into a
   few image sheets and sends them to the connected model. The first time, it tells you what will leave the
   device and asks. "Stop" under the video cancels.
   "Frames" sets how many frames a second are taken. More frames show more moments, but each one is smaller.
   What comes back, per point:
   - whether the clip looked like one whole point (if not, fix the bounds and review again);
   - up to three notes per player, each tied to one of ten things a camera can show (ready stance, balance,
     footwork, recovery, distance from the table, body drive, contact point, backswing, elbow,
     follow-through), marked "fix" or "good", with the time it was seen. Tap the time to watch it;
   - how the point ended, or "not determinable" (the usual answer: the ball is rarely visible in a frame);
   - what could not be judged.
   "Check before trusting this" lists warning signs in the answer itself, for example a note that depends
   on seeing the ball. "Frames that were sent" shows exactly what the model saw. "Exact model reply" shows
   its words.
   If a review fails, the point says FAILED with the reason and no review. "Try again" repeats it.

5. PRACTICE PLAN. Appears once a point has a model review. A fault is listed as a fix only when it shows up
   in at least 3 different points (2 when fewer than 6 points were reviewed). At most three fixes, the most
   repeated first. Each has the moments that show it, a cue, and a generic drill for that kind of fault (the
   drill is not chosen from your footage). "Count this in my practice card" makes the fix your practice cue.

6. PRACTICE CARD. To carry a measurable cue into your next session:
   - Choose "Set a practice cue" and describe one observable outcome, for example "My first receive landed."
   - Select and replay each marked point. Under "My score", record Met cue, Missed cue, Unclear, or No
     opportunity. For a receive cue, a point where you served has no opportunity. Leave unwatched points
     unmarked.
   - "Download practice card (.txt)" saves your counts, the source timestamps and a blank tally for next
     time. Use the same cue and point-selection rule each session. The rate covers only met and missed
     opportunities.

7. SAVE. "Save report (.md)" writes the plan and every point's review as text. "Save session file (JSON)"
   is the backup; "Load session file" restores it for the same video (name, size and duration must match).
   Neither file holds video, frames or a key.

MODEL CONNECTION
- Hosted Claude page: the page uses your own Claude. No key. Claude asks your permission the first time, and
  reviews count against your Claude usage.
- Opened from disk: choose a provider under "Model connection" and enter your own API key (Anthropic, Google
  Gemini, or any OpenAI-compatible address such as a model server on your own computer). The key is kept in
  this browser's storage, sent only to the address shown, and never written to a session file or report.
  "Forget this key" removes it. Calls are billed to your key.
- No model: every point still has "Do it by hand with any chat app". Export the clip (or use the ffmpeg
  command), attach it in a chat with a video-capable model, paste ONE prompt (Neutral or Side), press the
  matching "I sent..." button, then paste the full response and press Import. It is labelled USER-PASTED,
  UNVERIFIED. If the chat fails, write what happened under "Record failure". Pasted responses are free text,
  so they are shown but not counted in the practice plan.
  Neutral names no player, so its response is clip-level and is never shown as advice for a side. Side adds
  one sentence asking for coaching of the near or far player you selected; switching sides then hides it.

WHAT TO KEEP IN MIND
- A review is an AI model's reading of a few still frames. No coach has checked it and nothing in it is
  confirmed against the footage. Use it to decide what to watch again.
- Still frames miss most of the motion and almost never show the ball. Notes about posture, position and
  movement between strokes are the plausible ones. Be sceptical of anything about the hit itself.
- Other people in your video can be recognised in the frames. Only send footage you are allowed to share.

SAVING AND UNDO
- Points autosave in this browser for this exact file (name, size, duration). Clearing browser data deletes
  the autosave, so keep a session file. If the browser cannot save at all, the page says so.
- Text you typed into the response or failure box is saved per point as you type, in this browser only. It
  is not in the session file.
- Delete, Reset and editing the bounds of a point that has a review, a response, a failure or an awaiting
  state ask first. "Undo" restores the last 10 changes (including suggestions, confirmations and reviews).
  Undo is cleared when you open another video.
- A session with model reviews, suggested points or a hand/level uses file version 3; with only a practice
  card, version 2; otherwise version 1. This version of the app reads all three.
- Export clip file produces a .webm that is VIDEO ONLY (no audio), re-recorded in real time (VP9/VP8). It may
  not open everywhere and is not frame-exact. Use the shown ffmpeg command for an exact mp4 cut.

Keys: s start, e end, a add, space play/pause, left/right 1s (shift 0.1s), only when not typing in a field.
Tested in desktop Chrome and at phone width in Chrome's device emulation. Not yet tried on a real phone.
