"""markdown-it tree -> Slack Block Kit blocks. Mirrors the TypeScript src/walker.ts.

Consecutive rich-text-shaped nodes (paragraphs, lists, quotes, code) merge
into a single rich_text block; headings, dividers, images, and tables
interrupt the run. Adjacent paragraphs fold into one rich_text_section joined
by a blank line, mirroring how Slack's own composer represents paragraph breaks.
"""

from __future__ import annotations

from markdown_it.tree import SyntaxTreeNode

from ._inline import convert_inline, merge_adjacent_text, node_text
from ._options import ResolvedOptions
from ._table import convert_table

HEADER_MAX_CHARS = 150

_LIST_TYPES = ("bullet_list", "ordered_list")


def convert_root(root: SyntaxTreeNode, options: ResolvedOptions) -> list[dict]:
    blocks: list[dict] = []
    run: list[dict] = []
    state = {"last_was_paragraph": False}

    def flush_run() -> None:
        if run:
            blocks.append({"type": "rich_text", "elements": list(run)})
            run.clear()
        state["last_was_paragraph"] = False

    def push_sub(element: dict) -> None:
        run.append(element)
        state["last_was_paragraph"] = False

    def push_paragraph(elements: list[dict]) -> None:
        if not elements:
            return
        previous = run[-1] if run else None
        if (
            state["last_was_paragraph"]
            and previous is not None
            and previous["type"] == "rich_text_section"
        ):
            previous["elements"] = merge_adjacent_text(
                [*previous["elements"], {"type": "text", "text": "\n\n"}, *elements]
            )
        else:
            run.append({"type": "rich_text_section", "elements": elements})
        state["last_was_paragraph"] = True

    for node in root.children:
        _convert_node(node, options, blocks, flush_run, push_sub, push_paragraph)
    flush_run()
    return blocks


def _convert_node(node, options, blocks, flush_run, push_sub, push_paragraph) -> None:
    kind = node.type
    if kind == "paragraph":
        children = _inline_children(node)
        if options.images == "image-block":
            for segment in _split_image_segments(children):
                if isinstance(segment, SyntaxTreeNode):  # an image node
                    flush_run()
                    blocks.append(_image_block(segment))
                else:
                    push_paragraph(convert_inline(segment, options))
        else:
            push_paragraph(convert_inline(children, options))
    elif kind == "heading":
        flush_run()
        blocks.append(header_block(node_text(node), int(node.tag[1])))
    elif kind in ("fence", "code_block"):
        element: dict = {
            "type": "rich_text_preformatted",
            # Slack rejects empty text elements; keep a space for empty fences.
            "elements": [{"type": "text", "text": node.content.removesuffix("\n") or " "}],
        }
        language = (node.info or "").strip().split(" ")[0] if kind == "fence" else ""
        if language:
            element["language"] = language
        push_sub(element)
    elif kind == "blockquote":
        elements: list[dict] = []
        for child in node.children:
            inner = (
                convert_inline(_inline_children(child), options)
                if child.type == "paragraph"
                else _plain_text(node_text(child))
            )
            if not inner:
                continue
            if elements:
                elements.append({"type": "text", "text": "\n"})
            elements.extend(inner)
        push_sub({"type": "rich_text_quote", "elements": merge_adjacent_text(elements)})
    elif kind in _LIST_TYPES:
        _convert_list(node, 0, options, push_sub)
    elif kind == "hr":
        flush_run()
        blocks.append({"type": "divider"})
    elif kind == "table":
        flush_run()
        blocks.append(convert_table(node, options))
    elif kind == "html_block":
        push_sub(
            {
                "type": "rich_text_section",
                "elements": _plain_text(node.content.rstrip("\n")),
            }
        )
    else:
        text = node_text(node)
        if text:
            push_sub({"type": "rich_text_section", "elements": _plain_text(text)})


def header_block(text: str, depth: int) -> dict:
    level = min(max(depth, 1), 4)
    if len(text) > HEADER_MAX_CHARS:
        text = text[: HEADER_MAX_CHARS - 1] + "…"
    # Slack requires plain_text to be at least 1 character.
    return {"type": "header", "text": {"type": "plain_text", "text": text or " "}, "level": level}


def _image_block(node: SyntaxTreeNode) -> dict:
    src = str(node.attrs.get("src", ""))
    return {"type": "image", "image_url": src, "alt_text": node_text(node) or src}


def _inline_children(paragraph: SyntaxTreeNode) -> list[SyntaxTreeNode]:
    inline = next((child for child in paragraph.children if child.type == "inline"), None)
    return list(inline.children) if inline else []


def _split_image_segments(children: list[SyntaxTreeNode]) -> list:
    """Split top-level inline children at image nodes. Image nodes are yielded
    directly; text runs are yielded as lists."""
    segments: list = []
    current: list[SyntaxTreeNode] = []
    for child in children:
        if child.type == "image":
            if current:
                segments.append(current)
                current = []
            segments.append(child)
        else:
            current.append(child)
    if current:
        segments.append(current)
    return segments


def _is_task_checkbox(node: SyntaxTreeNode) -> bool:
    return node.type == "html_inline" and "task-list-item-checkbox" in node.content


def _task_state(item: SyntaxTreeNode) -> bool | None:
    """None if not a task item, else the checked state."""
    if "task-list-item" not in str(item.attrs.get("class", "")):
        return None
    for child in item.children:
        if child.type != "paragraph":
            continue
        for inline_child in _inline_children(child):
            if _is_task_checkbox(inline_child):
                return "checked=" in inline_child.content
        break
    return None


def _convert_list(list_node, indent: int, options: ResolvedOptions, push_sub) -> None:
    """Slack flattens nested lists into sibling rich_text_list elements with an
    `indent`. A nested list splits its parent; ordered parents resume numbering
    afterwards via `offset`."""
    ordered = list_node.type == "ordered_list"
    style = "ordered" if ordered else "bullet"
    counter = int(list_node.attrs.get("start", 1)) if ordered else 1
    run_start = counter
    pending: list[dict] = []

    def flush() -> None:
        nonlocal pending
        if not pending:
            return
        element: dict = {"type": "rich_text_list", "style": style, "elements": pending}
        if indent > 0:
            element["indent"] = indent
        if style == "ordered" and run_start > 1:
            element["offset"] = run_start - 1
        push_sub(element)
        pending = []

    for item in list_node.children:
        elements: list[dict] = []
        checked = _task_state(item)
        if checked is not None:
            elements.append({"type": "text", "text": "☑ " if checked else "☐ "})
        nested: list[SyntaxTreeNode] = []
        wrote_content = False
        for child in item.children:
            if child.type in _LIST_TYPES:
                nested.append(child)
                continue
            if child.type == "paragraph":
                inline_children = _inline_children(child)
                if checked is not None and not wrote_content:
                    inline_children = [c for c in inline_children if not _is_task_checkbox(c)]
                inner = convert_inline(inline_children, options)
                if checked is not None and not wrote_content and inner:
                    inner = _lstrip_first_text(inner)
            else:
                inner = _plain_text(node_text(child))
            if not inner:
                continue
            if wrote_content:
                elements.append({"type": "text", "text": "\n"})
            elements.extend(inner)
            wrote_content = True
        pending.append({"type": "rich_text_section", "elements": merge_adjacent_text(elements)})
        counter += 1
        if nested:
            flush()
            for nested_list in nested:
                _convert_list(nested_list, indent + 1, options, push_sub)
            run_start = counter

    flush()


def _lstrip_first_text(elements: list[dict]) -> list[dict]:
    first = elements[0]
    if first["type"] == "text":
        stripped = first["text"].lstrip(" ")
        if not stripped and "style" not in first:
            return elements[1:]
        first = {**first, "text": stripped} if stripped else first
        return [first, *elements[1:]] if stripped else elements[1:]
    return elements


def _plain_text(text: str) -> list[dict]:
    return [{"type": "text", "text": text}] if text else []
