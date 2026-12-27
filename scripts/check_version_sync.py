#!/usr/bin/env python3
"""Version-sync gate.

The version lives in exactly two places: ``pyproject.toml`` and
``rtarch/__init__.py``.  When they disagree, the built wheel reports one
version and ``import rtarch`` reports another — a silent lie.  CI runs this
on every push and the release pipeline runs it again before tagging.

Exit codes: 0 = in sync, 1 = drift (message explains both values).
"""

import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


def main() -> int:
    pyproject = (REPO / "pyproject.toml").read_text(encoding="utf-8")
    init = (REPO / "rtarch" / "__init__.py").read_text(encoding="utf-8")

    m_pyproject = re.search(r'^version\s*=\s*"([^"]+)"', pyproject, re.MULTILINE)
    m_init = re.search(r'__version__\s*=\s*"([^"]+)"', init)

    if not m_pyproject:
        print("::error::no `version = \"...\"` found in pyproject.toml")
        return 1
    if not m_init:
        print("::error::no `__version__ = \"...\"` found in rtarch/__init__.py")
        return 1

    v_pyproject, v_init = m_pyproject.group(1), m_init.group(1)
    if v_pyproject != v_init:
        print(
            f"::error::version drift: pyproject.toml says {v_pyproject} "
            f"but rtarch/__init__.py says {v_init}. "
            "Bump both in the same commit (see docs/operations.md)."
        )
        return 1

    print(f"version sync OK: {v_pyproject}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
