"""Differential cross-language test: the TypeScript implementation generates
100 seeded random markdown documents plus its own output; the Python port must
produce identical JSON for every one. Requires bun; skipped when unavailable."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from blockifymd import markdown_to_blocks

REPO_ROOT = Path(__file__).resolve().parents[2]

pytestmark = pytest.mark.skipif(shutil.which("bun") is None, reason="bun not installed")


@pytest.fixture(scope="module")
def corpus(tmp_path_factory):
    outfile = tmp_path_factory.mktemp("differential") / "corpus.json"
    subprocess.run(
        ["bun", "scripts/differential-corpus.ts", "100", str(outfile)],
        cwd=REPO_ROOT / "typescript",
        capture_output=True,
        text=True,
        check=True,
        timeout=120,
    )
    return json.loads(outfile.read_text())


def test_differential_corpus(corpus):
    assert len(corpus) == 100
    mismatches = []
    for i, entry in enumerate(corpus):
        actual = markdown_to_blocks(entry["markdown"], block_limit="split")
        if actual != entry["blocks"]:
            mismatches.append((i, entry["markdown"]))
    assert not mismatches, (
        f"{len(mismatches)} documents diverged from the TypeScript implementation; "
        f"first: seed {mismatches[0][0] + 1}\n{mismatches[0][1]!r}"
    )
