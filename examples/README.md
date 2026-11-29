# Examples

`sample_coach_read.json` — SYNTHETIC demonstration data, not a real match.
Generated with:

    PYTHONPATH=. python3 -m ppperf.coach --games 'AABBAABBAABAAABAA,A;AAAAAABBBBBBBBBBB,B;AABAAAABABABBBAAA,A' --player A

It shows the coach module's output shape: pattern areas with evidence
numbers and framing caveats. Real reads require a real point log
(scoreboard, DataTT charting, or PongLens scoring of a replay video).

Each serve, receive and balance read now carries a 95% interval and a
`strength` line. In this sample the serve/receive gap is marked weak: about 25
points per side is too few to tell a 20-point gap from chance.

(Corrected 2026-11-28: the third game string used to end `...AAAB`. That
reaches 11-5 after 16 points and then records a 17th point, which cannot
happen. `ppperf.matchlog` now rejects such a log.)
