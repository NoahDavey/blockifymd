"""Slack's 50-blocks-per-message cap. Mirrors the TypeScript src/limits.ts."""

from __future__ import annotations

MAX_BLOCKS_PER_MESSAGE = 50


class BlockLimitError(Exception):
    def __init__(self, block_count: int) -> None:
        super().__init__(
            f"Markdown converted to {block_count} blocks, exceeding Slack's limit of "
            f"{MAX_BLOCKS_PER_MESSAGE} per message. Pass block_limit='truncate' or use "
            "markdown_to_messages() to split across messages."
        )
        self.block_count = block_count


def enforce_block_limit(blocks: list[dict], strategy: str) -> list[dict]:
    if len(blocks) <= MAX_BLOCKS_PER_MESSAGE:
        return blocks
    if strategy == "error":
        raise BlockLimitError(len(blocks))
    if strategy == "truncate":
        kept = blocks[: MAX_BLOCKS_PER_MESSAGE - 1]
        kept.append(_truncation_marker(len(blocks) - len(kept)))
        return kept
    # "split": splitting produces multiple messages, which markdown_to_blocks
    # cannot return — markdown_to_messages() owns that. Here it means "don't enforce".
    return blocks


def split_blocks(
    blocks: list[dict], max_per_chunk: int = MAX_BLOCKS_PER_MESSAGE
) -> list[list[dict]]:
    return [blocks[i : i + max_per_chunk] for i in range(0, len(blocks), max_per_chunk)]


def _truncation_marker(dropped_count: int) -> dict:
    return {
        "type": "rich_text",
        "elements": [
            {
                "type": "rich_text_section",
                "elements": [
                    {
                        "type": "text",
                        "text": f"… output truncated ({dropped_count} more blocks)",
                        "style": {"italic": True},
                    }
                ],
            }
        ],
    }
