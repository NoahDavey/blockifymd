"""GFM table -> Slack table block. Mirrors the TypeScript src/table.ts."""

from __future__ import annotations

from markdown_it.tree import SyntaxTreeNode

from ._inline import convert_inline, node_text
from ._options import ResolvedOptions

MAX_ROWS = 100
MAX_COLUMNS = 20
MAX_TABLE_CHARS = 10_000


def convert_table(table: SyntaxTreeNode, options: ResolvedOptions) -> dict:
    """Rows/columns beyond Slack's caps are dropped; a table whose text exceeds
    the 10k character cap degrades to a preformatted pipe layout."""
    tr_nodes = _table_rows(table)
    rows = [
        [_convert_cell(cell, options) for cell in tr.children[:MAX_COLUMNS]]
        for tr in tr_nodes[:MAX_ROWS]
    ]

    if _total_chars(rows) > MAX_TABLE_CHARS:
        return _degrade_to_preformatted(tr_nodes)

    block: dict = {"type": "table", "rows": rows}
    align = _column_alignment(tr_nodes)[:MAX_COLUMNS]
    if any(value is not None for value in align):
        block["column_settings"] = [{"align": value} if value else {} for value in align]
    return block


def _table_rows(table: SyntaxTreeNode) -> list[SyntaxTreeNode]:
    rows: list[SyntaxTreeNode] = []
    for section in table.children:  # thead / tbody
        rows.extend(child for child in section.children if child.type == "tr")
    return rows


def _column_alignment(tr_nodes: list[SyntaxTreeNode]) -> list:
    if not tr_nodes:
        return []
    alignments = []
    for cell in tr_nodes[0].children:
        style = str(cell.attrs.get("style", ""))
        if "text-align:center" in style:
            alignments.append("center")
        elif "text-align:right" in style:
            alignments.append("right")
        elif "text-align:left" in style:
            alignments.append("left")
        else:
            alignments.append(None)
    return alignments


def _convert_cell(cell: SyntaxTreeNode, options: ResolvedOptions) -> dict:
    inline = next((child for child in cell.children if child.type == "inline"), None)
    elements = convert_inline(inline.children, options) if inline else []
    # Slack requires raw_text to be at least 1 character; a single space is the
    # closest valid representation of an empty cell.
    if not elements:
        return {"type": "raw_text", "text": " "}
    only = elements[0]
    if len(elements) == 1 and only["type"] == "text" and "style" not in only:
        return {"type": "raw_text", "text": only["text"] or " "}
    return {
        "type": "rich_text",
        "elements": [{"type": "rich_text_section", "elements": elements}],
    }


def _total_chars(rows: list[list[dict]]) -> int:
    count = 0
    for row in rows:
        for cell in row:
            if cell["type"] == "raw_text":
                count += len(cell["text"])
                continue
            for sub in cell["elements"]:
                for element in sub.get("elements", []):
                    text = element.get("text")
                    if isinstance(text, str):
                        count += len(text)
    return count


def _degrade_to_preformatted(tr_nodes: list[SyntaxTreeNode]) -> dict:
    text = "\n".join(" | ".join(node_text(cell) for cell in tr.children) for tr in tr_nodes)
    return {
        "type": "rich_text",
        "elements": [
            {"type": "rich_text_preformatted", "elements": [{"type": "text", "text": text}]}
        ],
    }
