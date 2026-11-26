"""Parse a PingPod replay page into a downloadable video reference.

Verified 2026-11-25: public replay share pages
(app.pingpod.com/replays/<uuid>) embed a direct MP4 URL on Google Cloud
Storage that downloads over plain HTTP with no auth (HTTP 200,
video/mp4). Replay pages are shareable; the app also delivers ordered
replays by email and deposits them in the user's account.

This is the user-export leg of the coaching pipeline: the user orders a Custom
Replay in the PingPod iOS app (History -> pick reservation/event -> start
time + length), shares the link, and this module turns the page into the
video URL for downstream analysis (e.g. PongLens upload or local scoring).

Live fetch is MANUAL ONLY from the CLI; tests run offline on a saved
fixture page.
"""

from __future__ import annotations

import argparse
import json
import re
import urllib.request
from dataclasses import dataclass, asdict
from typing import Sequence

HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36"
}

_MP4_RE = re.compile(
    r"https://storage\.googleapis\.com/podify-pingpod-clips/clips/"
    r"(?P<camera>camera\d+)/(?P<year>\d{4})/(?P<month>\d{1,2})/(?P<day>\d{1,2})/"
    r"(?P<clip>[0-9a-f-]{36})\.mp4"
)
_LABEL_RE = re.compile(r"([A-Z][a-z]{2} \d{1,2}(?:st|nd|rd|th) at [^\"<]+)")


@dataclass
class ReplayRef:
    mp4_url: str
    camera: str
    recorded_date: str  # YYYY-MM-DD from the clip path
    clip_id: str
    session_label: str | None  # e.g. "Jul 29th at East 86th - Private Pod"


def parse_replay_page(html_text: str) -> ReplayRef | None:
    m = _MP4_RE.search(html_text)
    if not m:
        return None
    label_m = _LABEL_RE.search(html_text)
    date = f"{m.group('year')}-{int(m.group('month')):02d}-{int(m.group('day')):02d}"
    return ReplayRef(
        mp4_url=m.group(0),
        camera=m.group("camera"),
        recorded_date=date,
        clip_id=m.group("clip"),
        session_label=label_m.group(1).strip() if label_m else None,
    )


def fetch_replay_page(url: str) -> str:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read().decode("utf-8", errors="replace")


def download_video(ref: ReplayRef, dest_dir: str = ".") -> str:
    """Download the replay MP4. Verified 2026-11-25: the clip URL serves
    video/mp4 over plain HTTPS with no auth. Returns the file path written."""
    import os

    req = urllib.request.Request(ref.mp4_url, headers=HEADERS)
    dest = os.path.join(dest_dir, f"pingpod-replay-{ref.recorded_date}-{ref.clip_id[:8]}.mp4")
    with urllib.request.urlopen(req, timeout=120) as resp, open(dest, "wb") as out:
        while True:
            chunk = resp.read(1 << 20)
            if not chunk:
                break
            out.write(chunk)
    return dest


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", help="Public PingPod replay URL to fetch and parse")
    parser.add_argument("--html", help="Saved replay page HTML (offline)")
    parser.add_argument("--download", metavar="DIR", help="also download the MP4 into DIR (live)")
    args = parser.parse_args(argv)
    if not args.url and not args.html:
        parser.error("one of --url or --html is required")
    text = fetch_replay_page(args.url) if args.url else open(args.html, encoding="utf-8").read()
    ref = parse_replay_page(text)
    if not ref:
        print(json.dumps({"error": "no replay found"}, indent=2))
        return 1
    out: dict = {"replay": asdict(ref)}
    if args.download:
        out["downloaded_to"] = download_video(ref, args.download)
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
