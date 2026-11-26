# Examples

`sample_coach_read.json` — SYNTHETIC demonstration data, not a real match.
Generated with:

    PYTHONPATH=. python3 -m ppperf.coach --games 'AABBAABBAABAAABAA,A;AAAAAABBBBBBBBBBB,B;AABAAAABABABBAAAB,A' --player A

It shows the coach module's output shape: pattern areas with evidence
numbers and framing caveats. Real reads require a real point log
(scoreboard, DataTT charting, or PongLens scoring of a replay video).
