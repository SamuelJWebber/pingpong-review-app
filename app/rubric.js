// The ten things a single camera can show about one player, with one cue and
// one generic drill each. The table (id, checks, good, fault) is the rubric
// from the build spec of 2026-11-26. Cues and drills are generic coaching
// text written for this app: they are NOT chosen from anyone's footage.
// No DOM, no network.
(function (root) {
  const ITEMS = [
    { id: "ready_stance", title: "Ready stance", checks: "Position between strokes",
      good: "Knees bent, feet wider than shoulders, weight forward, racket in front",
      fault: "Standing tall, racket hanging at the side",
      cue: "Knees bent, racket in front",
      count: "I was in a low ready stance when the serve was hit",
      drill: { name: "Ready-stance reset", dose: "3 sets of 20 balls",
        how: "A partner feeds slow balls anywhere. Before each feed, say \"set\" only once your knees are bent, your feet are wide and your racket is in front of your chest. The partner waits for the word." } },
    { id: "balance", title: "Balance", checks: "Stability at contact",
      good: "Head steady, free arm out for balance",
      fault: "Falling back or sideways while hitting",
      cue: "Head still as you hit",
      count: "I was balanced when I hit, with no extra step afterwards",
      drill: { name: "Balance hold", dose: "3 sets of 12 balls",
        how: "A partner feeds slow balls wide to one side. After each stroke hold your finish for one second without taking an extra step. If you fall away, start closer to the ball." } },
    { id: "footwork", title: "Footwork", checks: "Getting to the ball",
      good: "Small steps so contact stays in the same spot",
      fault: "Planted feet, reaching and leaning",
      cue: "Small steps, then hit",
      count: "I moved my feet to the ball instead of reaching",
      drill: { name: "Two-point side step", dose: "3 sets of 20 balls",
        how: "A partner blocks one ball to your forehand corner and one to the middle, over and over. Take two small side steps between balls so you hit both from the same body position." } },
    { id: "recovery", title: "Recovery", checks: "Return to ready",
      good: "Back in ready stance before the next ball",
      fault: "Admiring the shot, racket left out wide",
      cue: "Hit, then back to ready",
      count: "I was back in ready stance before the next ball",
      drill: { name: "Hit and reset", dose: "3 sets of 20 balls",
        how: "A partner sends one ball to your forehand and one to the middle at a slow, steady pace. After every stroke bring the racket back in front of your chest before the next ball crosses the net." } },
    { id: "table_distance", title: "Distance from the table", checks: "Space from the table",
      good: "About an arm's length",
      fault: "Crowding the table or drifting far back",
      cue: "An arm's length from the table",
      count: "I started the rally about an arm's length from the table",
      drill: { name: "Arm's-length check", dose: "One full game",
        how: "Before each serve or receive, reach out with your racket arm. You should just touch the table edge. Play the point, then check your distance again before the next one." } },
    { id: "body_drive", title: "Body drive", checks: "What powers the stroke",
      good: "Legs and trunk rotate into the ball",
      fault: "Arm swings while the trunk stays still",
      cue: "Turn the hips, then the arm",
      count: "My hips and shoulders turned into the ball",
      drill: { name: "Turn, pause, hit", dose: "3 sets of 15 balls",
        how: "A partner blocks to your forehand. Turn your hips and shoulders back, pause for a beat, then rotate into the ball with a relaxed arm." } },
    { id: "contact_point", title: "Contact point", checks: "Where the racket meets the ball",
      good: "In front of the body and slightly to the side",
      fault: "Beside or behind the hip, or jammed against the body",
      cue: "Meet the ball in front",
      count: "I met the ball in front of my body",
      drill: { name: "Slow cross-court rally", dose: "3 rallies to 30",
        how: "Rally forehand to forehand at half speed. Watch the ball onto the racket and meet each one in front of your hitting-side hip, not beside it." } },
    { id: "backswing", title: "Backswing", checks: "Size of the wind-up",
      good: "Short and matched to the stroke",
      fault: "Large swing going behind the body",
      cue: "Short backswing",
      count: "My backswing stayed in front of my hip line",
      drill: { name: "Wall-side shadow swings", dose: "3 sets of 20 swings",
        how: "Stand side-on with your hitting shoulder about a forearm's length from a wall and shadow the stroke. If the racket touches the wall behind you, the backswing is too long." } },
    { id: "elbow", title: "Elbow", checks: "Elbow position and forearm use",
      good: "Elbow in front of the body, forearm does the work",
      fault: "Elbow pinned to the ribs or lifted high",
      cue: "Elbow in front, forearm works",
      count: "My elbow stayed in front of my ribs",
      drill: { name: "Forearm-only counters", dose: "3 rallies to 30",
        how: "Rally backhand to backhand at half speed with your elbow a fist's width in front of your ribs. Let the forearm do the work and keep the upper arm quiet." } },
    { id: "follow_through", title: "Follow-through", checks: "Where the stroke finishes",
      good: "Forward and up toward the target",
      fault: "Wrapping across the body or stopping dead",
      cue: "Finish forward",
      count: "My stroke finished forward, toward where I aimed",
      drill: { name: "Finish and freeze", dose: "2 sets of 20 shadow swings, then 2 sets of 20 with a ball",
        how: "Shadow the stroke and freeze at the finish for one second. The racket should end in front of you, pointing roughly where you aimed. Then repeat with a partner feeding slow balls." } },
  ];
  // ITEMS is already in tie-break order: when two faults repeat equally often,
  // the more basic one comes first (stance and movement before stroke detail).
  const IDS = ITEMS.map(i => i.id);
  // Items that need the instant of contact. Frames a quarter of a second apart
  // rarely catch it, so a judgement on these from sparse frames is flagged.
  const STROKE_LEVEL = ["contact_point", "backswing", "elbow", "follow_through", "body_drive"];
  const byId = id => ITEMS.find(i => i.id === id) || null;
  const api = { ITEMS, IDS, STROKE_LEVEL, byId };
  if (typeof module !== "undefined") module.exports = api; else root.PPRubric = api;
})(this);
