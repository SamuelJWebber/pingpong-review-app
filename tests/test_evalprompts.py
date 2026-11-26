"""The frozen neutral prompts stay frozen and stay neutral."""

from ppperf.evalprompts import LEADING_TERMS, PROMPT_VERSION, templates


def test_version_pinned():
    assert PROMPT_VERSION == "neutral-v1"


def test_no_leading_terms():
    for name, text in templates().items():
        low = text.lower()
        for term in LEADING_TERMS:
            assert term not in low, f"{name} contains leading term {term!r}"


def test_abstention_is_symmetric():
    for name, text in templates().items():
        low = text.lower()
        # every template must offer the explicit out, not just ask for answers
        assert "cannot determine" in low or "say so explicitly" in low, name


def test_no_prior_answer_references():
    for name, text in templates().items():
        low = text.lower()
        for ref in ("previous", "earlier answer", "before,", "again"):
            assert ref not in low, f"{name} references prior context"
