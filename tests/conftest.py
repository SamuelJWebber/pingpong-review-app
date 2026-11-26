"""Skip tests whose fixtures are withheld from the public repo.

Withheld: frame crops from private footage, saved third-party pages
(PingPod, rating sites). Tests that need them skip, not fail.
"""
from pathlib import Path
import pytest

_FIX = Path(__file__).parent / "fixtures"


def pytest_runtest_call(item):
    pass


def pytest_collection_modifyitems(config, items):
    for item in items:
        try:
            src = Path(str(item.fspath)).read_text()
        except OSError:
            continue
        needed = [n for n in ("profile_fixture.html", "pingpod_replay_page.html",
                              "scoreboard_panel_t22.png", "scoreboard_panel_t5.png",
                              "spindex_") if n in src]
        missing = [n for n in needed if n != "spindex_" and not (_FIX / n).exists()]
        if "spindex_" in src and not list(_FIX.glob("spindex_*")):
            missing.append("spindex_*")
        if missing:
            item.add_marker(pytest.mark.skip(reason="withheld fixture: " + ", ".join(missing)))
