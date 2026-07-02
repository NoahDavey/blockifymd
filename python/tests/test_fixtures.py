"""Cross-language conformance: the Python port must produce byte-identical
JSON to the TypeScript implementation for every shared fixture in the repo
root fixtures/ directory. Regenerate baselines with
`cd typescript && bun scripts/generate-fixtures.ts`."""

import json
from pathlib import Path

import pytest

from blockifymd import markdown_to_blocks

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures"
NAMES = sorted(path.stem for path in FIXTURES_DIR.glob("*.md"))


def test_fixture_corpus_present():
    assert len(NAMES) >= 12


@pytest.mark.parametrize("name", NAMES)
def test_fixture(name):
    markdown = (FIXTURES_DIR / f"{name}.md").read_text()
    expected = json.loads((FIXTURES_DIR / f"{name}.json").read_text())
    assert markdown_to_blocks(markdown) == expected
