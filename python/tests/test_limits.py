"""Block limit strategy tests, ported from tests/limits.test.ts."""

import pytest

from blockifymd import (
    MAX_BLOCKS_PER_MESSAGE,
    BlockLimitError,
    markdown_to_blocks,
    markdown_to_messages,
    split_blocks,
)


def headings(count: int) -> str:
    return "\n\n".join(f"# h{i}" for i in range(count))


class TestBlockLimit:
    def test_under_limit_untouched(self):
        for strategy in ("error", "truncate", "split"):
            assert len(markdown_to_blocks(headings(3), block_limit=strategy)) == 3

    def test_error_strategy(self):
        with pytest.raises(BlockLimitError) as excinfo:
            markdown_to_blocks(headings(60))
        assert excinfo.value.block_count == 60
        assert "60" in str(excinfo.value)
        assert "50" in str(excinfo.value)

    def test_truncate_strategy(self):
        blocks = markdown_to_blocks(headings(60), block_limit="truncate")
        assert len(blocks) == MAX_BLOCKS_PER_MESSAGE
        marker = blocks[-1]["elements"][0]["elements"][0]
        assert "truncated" in marker["text"]
        assert "11" in marker["text"]  # 60 - 49 dropped

    def test_split_passthrough(self):
        assert len(markdown_to_blocks(headings(60), block_limit="split")) == 60


class TestMessages:
    def test_chunks_preserve_order(self):
        messages = markdown_to_messages(headings(120))
        assert [len(m) for m in messages] == [50, 50, 20]
        flat = [b for m in messages for b in m]
        assert flat[0]["text"]["text"] == "h0"
        assert flat[119]["text"]["text"] == "h119"

    def test_empty_input(self):
        assert markdown_to_messages("") == []


def test_split_blocks_chunking():
    blocks = [{"type": "divider"} for _ in range(7)]
    assert [len(c) for c in split_blocks(blocks, 3)] == [3, 3, 1]
