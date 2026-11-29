# Next session: reviewing a PingPod replay

A short path from a saved replay to a receive count you can compare with the
receive scorecard kept privately in Drive. Video stays on your device.

## Steps

1. **Save the replay.** After playing, save the PingPod replay as an MP4,
   one match per file if you can.
2. **Open the app.** Use the private claude.ai link you were sent, or download this
   repo's ZIP and open `app/index.html` in desktop Chrome.
3. **Choose the video and your side.** Under "1. Choose a video from this device", pick
   the file. Under "3. Which player are you?", pick near or far from the camera.
4. **Mark each receiving point** (a point where the other player served).
   - By hand: play the video and press `s` at the serve, `e` when the point is decided,
     then `a` to add it.
   - Or press "Suggest points from motion", then play each suggestion, trim the start
     and end, and press "Bounds look right".
5. **Count wins.** Press "Set a practice cue" and enter `I won this receiving point`.
   Under "My score" for each point, choose:
   - Met cue = won
   - Missed cue = lost
   - No opportunity = you served (if you marked one by mistake)
   - Unclear = cannot tell
   Press "Download practice card (.txt)". Its rate is wins over won plus lost. Compare it
   with the scorecard's receiving-win baseline.
6. **Count missed returns.** Press "Save session file (JSON)" first: changing the cue
   clears the scores. Then press "Change cue", enter `My return landed`, score each
   point again and download a second card. Missed cue = missed return.
   For the scorecard's middle column (return landed but lost before your fourth ball),
   note those points by hand while you replay them.
7. **Optional: Claude reviews.** Press "Review all confirmed points" (up to 12 points
   per click, up to 8 frame images each). The frames show your opponent too, and the
   page asks before anything is sent. Then read "Practice plan" and press
   "Save report (.md)".

## What to keep in mind (from docs/app-limits.md)

- No real model has been called from this app, and no real footage has gone through
  it yet. Your first run is the first real test.
- A review reads a few still frames. The ball is rarely visible, so notes about the hit
  itself are the least reliable. No coach has checked any of it.
- Point suggestions mark motion, not points: they often include the walk to pick up
  the ball.
