"""Repository hygiene gate.

Fails CI when junk that should never be tracked lands in the tree:

* build caches and virtual environments (``__pycache__``, ``.mypy_cache``,
  ``.ruff_cache``, ``.pytest_cache``, ``node_modules``, ``.next``, ``.venv``)
* compiled artefacts (``*.pyc``, ``*.o``, ``*.elf``, ``*.tsbuildinfo``,
  ``segv.out``-class crash dumps, core files, ``*.egg-info``)
* large binary blobs (anything over ``HARD_LIMIT_BYTES``; a warning past
  ``WARN_LIMIT_BYTES``) — the repo ships text evidence, not binaries

Untracked local junk is ``.gitignore``'s job; this gate protects what is
actually committed.  Exit codes: 0 = clean, 1 = violations listed.
"""

import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

FORBIDDEN_DIR_PARTS = {
    "__pycache__", ".mypy_cache", ".ruff_cache", ".pytest_cache",
    ".tox", ".hypothesis", "node_modules", ".next", ".venv", "venv",
    ".eggs", ".vercel", ".zcode-site",
}
FORBIDDEN_SUFFIXES = (
    ".pyc", ".pyo", ".pyd", ".o", ".so", ".elf", ".tsbuildinfo",
    ".egg-info", ".coverage", ".DS_Store",
)
FORBIDDEN_NAMES = {"segv.out", "core", "report.html", "comparison.html"}

WARN_LIMIT_BYTES = 1 * 1024 * 1024
HARD_LIMIT_BYTES = 2 * 1024 * 1024


def tracked_files() -> list[str]:
    out = subprocess.run(
        ["git", "ls-files"], cwd=REPO, check=True,
        capture_output=True, text=True,
    )
    return [line for line in out.stdout.splitlines() if line]


def main() -> int:
    violations: list[str] = []
    warnings: list[str] = []

    for rel in tracked_files():
        path = Path(rel)
        parts = set(path.parts)

        hit = parts & FORBIDDEN_DIR_PARTS
        if hit:
            violations.append(f"{rel}: forbidden directory {min(hit)}")
            continue
        if path.name in FORBIDDEN_NAMES:
            violations.append(f"{rel}: forbidden file name (build/crash artefact)")
            continue
        if path.suffix in FORBIDDEN_SUFFIXES:
            violations.append(f"{rel}: forbidden suffix {path.suffix}")
            continue

        try:
            size = (REPO / path).stat().st_size
        except OSError:
            continue
        if size > HARD_LIMIT_BYTES:
            violations.append(f"{rel}: {size} bytes exceeds the {HARD_LIMIT_BYTES} byte blob limit")
        elif size > WARN_LIMIT_BYTES:
            warnings.append(f"{rel}: {size} bytes (over 1 MiB, keep evidence text-sized)")

    for warning in warnings:
        print(f"::warning::{warning}")
    if violations:
        for violation in violations:
            print(f"::error::{violation}")
        print("::error::hygiene gate: remove the files above or add them to .gitignore")
        return 1

    print(f"hygiene gate OK ({len(tracked_files())} tracked files, no junk, no oversized blobs)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
