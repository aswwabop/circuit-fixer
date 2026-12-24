#!/usr/bin/env python3
"""Static regression checks for the adjacent Circuit Reader index.html."""

import html
from pathlib import Path
import re
import sys


def check(condition, message):
    if not condition:
        raise AssertionError(message)
    print("PASS: " + message)


def main():
    path = Path(__file__).resolve().with_name("index.html")
    source = path.read_text(encoding="utf-8")
    check(bool(source.strip()), "index.html exists and is nonempty")

    # Accept quoted IDs (HTML attributes, JS strings, object keys) and
    # unquoted JS object keys without requiring one implementation layout.
    for sample_id in ("led", "regulator", "mistake"):
        escaped = re.escape(sample_id)
        pattern = (
            r"""(?P<quote>['"`])"""
            + escaped
            + r"""(?P=quote)|(?<![\w$])"""
            + escaped
            + r"\s*:"
        )
        check(
            re.search(pattern, source) is not None,
            "sample identifier: " + sample_id,
        )

    # Decode HTML entities and remove tags so headings may contain markup.
    text = html.unescape(re.sub(r"<[^>]*>", " ", source)).casefold()
    text = re.sub(r"\s+", " ", text)

    check(
        all(token in text for token in ("220", "sw1")),
        "LED sample strings: 220 and SW1",
    )
    check(
        all(token in text for token in ("7805", "1000", "bridge")),
        "regulator sample strings: 7805, 1000, and bridge",
    )

    warning_patterns = (
        r"\bmissing\s+(?:a\s+)?(?:current[-\s]+limiting\s+)?resistor\b",
        r"\bno\s+current[-\s]+limiting\b",
        r"\bburn(?:out|\s+out)\b",
    )
    check(
        any(re.search(pattern, text) for pattern in warning_patterns),
        "mistake warning: missing resistor / no current-limiting / burnout",
    )

    for heading in (
        "Component list",
        "How it works",
        "Safety & sanity checks",
    ):
        check(heading.casefold() in text, "section heading: " + heading)

    uncertainty_text = re.sub(r"[-_\u2010-\u2015]+", " ", text)
    check(
        re.search(r"\buncertain\b|\bnot\s+recognized\b", uncertainty_text)
        is not None,
        "uncertain / not recognized wording",
    )
    check(
        "chat/completions" in source.casefold(),
        "OpenAI-compatible chat/completions route",
    )

    # Detect common OpenAI-style credentials, including project-style keys.
    # This is a heuristic, not an exhaustive secret scanner.
    check(
        re.search(r"\bsk-[A-Za-z0-9_-]{8,}", source) is None,
        "no OpenAI-style secret tokens",
    )

    # Reject nonempty literal assignments to common API-key variable names
    # or object properties. Empty initial state and runtime input reads pass.
    assignment_pattern = re.compile(
        r"""(?<![\w$])["']?"""
        r"""(?:[A-Za-z_$][\w$]*)?api[_-]?key"""
        r"""\b["']?\s*[:=]\s*"""
        r"""(?P<quote>['"])(?P<value>[^'"\r\n]*)(?P=quote)""",
        re.IGNORECASE,
    )
    hardcoded_key = any(
        match.group("value").strip()
        for match in assignment_pattern.finditer(source)
    )
    check(
        not hardcoded_key,
        "no nonempty hard-coded API-key literal assignments",
    )

    print("PASS: all static sample checks")


if __name__ == "__main__":
    try:
        main()
    except (OSError, UnicodeError, AssertionError) as exc:
        print("FAIL: " + str(exc), file=sys.stderr)
        sys.exit(1)
