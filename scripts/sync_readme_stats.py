"""Keep README's test-count claim robot-written.

The README states how many tests the suite runs.  A hand-typed number goes
stale the first time someone adds a test and forgets the README — so this
script writes the number instead:

* default: rewrite every ``<N> tests`` claim in README.md with the live
  pytest collection count
* ``--check``: fail (exit 1) when the README would change — used as the
  pull-request drift gate; run without ``--check`` on master to auto-commit
  the fix

The verify harness (``verify/layers.py``, layer 1) independently re-checks
the first claim against its own collection, so README, CI and reality cannot
disagree for long.
"""

import argparse
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
README = REPO / "README.md"


def collected_test_count() -> int:
    try:
        out = subprocess.run(
            [sys.executable, "-m", "pytest", "--collect-only", "-q"],
            cwd=REPO, check=True, capture_output=True, text=True,
        )
        m = re.search(r"(\d+)\s+tests?\s+collected", out.stdout)
        if m:
            return int(m.group(1))
    except (OSError, subprocess.CalledProcessError):
        pass
    # pytest unavailable: count test functions directly, same fallback as the
    # verification harness.
    return sum(
        len(re.findall(r"^\s*def test_", path.read_text(encoding="utf-8"), re.MULTILINE))
        for path in sorted((REPO / "tests").glob("test_*.py"))
    )


def sync(text: str, count: int) -> tuple[str, int]:
    """Replace every ``<N> tests`` claim; return new text and replacements."""
    pattern = re.compile(r"\d+(?=\s+tests\b)")
    replaced = 0

    def sub(match: re.Match) -> str:
        nonlocal replaced
        replaced += 1
        return str(count)

    return pattern.sub(sub, text), replaced


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true",
                        help="fail instead of writing when README is stale")
    args = parser.parse_args()

    count = collected_test_count()
    original = README.read_text(encoding="utf-8")
    updated, replaced = sync(original, count)

    if updated == original:
        print(f"README stats already in sync ({count} tests, {replaced} claim(s))")
        return 0

    if args.check:
        print(
            f"::error::README claims a stale test count. "
            f"Run `python scripts/sync_readme_stats.py` and commit the result "
            f"(live collection: {count} tests)."
        )
        return 1

    README.write_text(updated, encoding="utf-8")
    print(f"README test-count claim synced to {count} tests ({replaced} place(s))")
    return 0


if __name__ == "__main__":
    sys.exit(main())
