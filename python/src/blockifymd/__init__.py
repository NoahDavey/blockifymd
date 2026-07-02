"""blockifymd — convert GitHub-Flavored Markdown into Slack Block Kit blocks.

Native Python port of the TypeScript blockifymd library; both produce
identical JSON and are validated against a shared fixture corpus.
"""

from __future__ import annotations

from markdown_it import MarkdownIt
from markdown_it.tree import SyntaxTreeNode
from mdit_py_plugins.tasklists import tasklists_plugin

from ._limits import (
    MAX_BLOCKS_PER_MESSAGE,
    BlockLimitError,
    enforce_block_limit,
    split_blocks,
)
from ._options import resolve_options
from ._walker import convert_root

__all__ = [
    "MAX_BLOCKS_PER_MESSAGE",
    "BlockLimitError",
    "markdown_to_blocks",
    "markdown_to_messages",
    "markdown_to_rich_text",
    "split_blocks",
]

_parser = MarkdownIt("gfm-like").use(tasklists_plugin)
# remark-gfm parity: autolink www./http(s) literals and emails, but never bare
# domains ("here.com" must not become a link).
_parser.linkify.set({"fuzzy_link": False})


def _parse(markdown: str) -> SyntaxTreeNode:
    return SyntaxTreeNode(_parser.parse(markdown))


def markdown_to_blocks(markdown: str, **options) -> list[dict]:
    """Convert Markdown into a Slack Block Kit blocks list, ready for
    ``chat.postMessage(blocks=...)``."""
    resolved = resolve_options(**options)
    blocks = convert_root(_parse(markdown), resolved)
    return enforce_block_limit(blocks, resolved.block_limit)


def markdown_to_messages(markdown: str, **options) -> list[list[dict]]:
    """Convert Markdown into one or more <=50-block messages, split at
    top-level block boundaries."""
    resolved = resolve_options(**options)
    return split_blocks(convert_root(_parse(markdown), resolved))


def markdown_to_rich_text(markdown: str, **options) -> dict:
    """Convert Markdown into a single rich_text block. Constructs that need
    their own top-level block degrade: headings render as bold text, dividers
    as horizontal-rule text, tables as preformatted pipe layout, images as links."""
    options = {**options, "images": "link"}
    resolved = resolve_options(**options)
    blocks = convert_root(_parse(markdown), resolved)
    elements: list[dict] = []
    for block in blocks:
        kind = block["type"]
        if kind == "rich_text":
            elements.extend(block["elements"])
        elif kind == "header":
            elements.append(
                {
                    "type": "rich_text_section",
                    "elements": [
                        {
                            "type": "text",
                            "text": block["text"]["text"],
                            "style": {"bold": True},
                        }
                    ],
                }
            )
        elif kind == "divider":
            elements.append(
                {
                    "type": "rich_text_section",
                    "elements": [{"type": "text", "text": "───"}],
                }
            )
        elif kind == "image":
            elements.append(
                {
                    "type": "rich_text_section",
                    "elements": [
                        {
                            "type": "link",
                            "url": block["image_url"],
                            "text": block["alt_text"],
                        }
                    ],
                }
            )
        else:  # table
            elements.append(
                {
                    "type": "rich_text_preformatted",
                    "elements": [{"type": "text", "text": _table_to_text(block)}],
                }
            )
    return {"type": "rich_text", "elements": elements}


def _table_to_text(block: dict) -> str:
    lines = []
    for row in block["rows"]:
        cells = []
        for cell in row:
            if cell["type"] == "raw_text":
                cells.append(cell["text"])
            else:
                cells.append(
                    "".join(
                        element.get("text", "")
                        for sub in cell["elements"]
                        if sub["type"] == "rich_text_section"
                        for element in sub["elements"]
                        if isinstance(element.get("text"), str)
                    )
                )
        lines.append(" | ".join(cells))
    return "\n".join(lines)
