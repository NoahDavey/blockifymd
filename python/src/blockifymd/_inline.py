"""mdast-equivalent inline conversion: markdown-it inline trees -> Slack rich text elements.

Mirrors the TypeScript src/inline.ts — styles accumulate down the tree, link
text is display-only (never tokenized), mention/emoji tokens split text nodes.
"""

from __future__ import annotations

import re
from typing import Any

from markdown_it.tree import SyntaxTreeNode

from ._options import ResolvedOptions

# Matches, in order: <@U…> user, <#C…> channel, <!subteam^S…> usergroup,
# <!here> style broadcasts, bare @here/@channel/@everyone, :emoji:.
TOKEN_RE = re.compile(
    r"<@([UW][A-Z0-9]{2,})(?:\|[^>]*)?>"
    r"|<#(C[A-Z0-9]{2,})(?:\|[^>]*)?>"
    r"|<!subteam\^(S[A-Z0-9]{2,})(?:\|[^>]*)?>"
    r"|<!(here|channel|everyone)>"
    r"|(?<![\w.@])@(here|channel|everyone)\b(?!\.\w)"
    r"|:([a-zA-Z0-9_+-]+):"
)

_STYLE_KEYS = ("bold", "italic", "strike", "code")


def node_text(node: SyntaxTreeNode) -> str:
    """Readable text content of a node — the mdast-util-to-string equivalent."""
    if node.type in ("text", "code_inline", "code_block", "fence"):
        return node.content
    return "".join(node_text(child) for child in node.children)


def convert_inline(nodes: list[SyntaxTreeNode], options: ResolvedOptions) -> list[dict]:
    out: list[dict] = []
    _walk(nodes, {}, None, out, options)
    return merge_adjacent_text(out)


def _walk(
    nodes: list[SyntaxTreeNode],
    style: dict,
    link_url: str | None,
    out: list[dict],
    options: ResolvedOptions,
) -> None:
    for node in nodes:
        kind = node.type
        if kind == "text":
            _emit_text(node.content, style, link_url, out, options)
        elif kind == "strong":
            _walk(node.children, {**style, "bold": True}, link_url, out, options)
        elif kind == "em":
            _walk(node.children, {**style, "italic": True}, link_url, out, options)
        elif kind == "s":
            _walk(node.children, {**style, "strike": True}, link_url, out, options)
        elif kind == "code_inline":
            _push_text(node.content, {**style, "code": True}, link_url, out)
        elif kind == "link":
            _walk(node.children, style, str(node.attrs.get("href", "")), out, options)
        elif kind == "image":
            # Inside a link (badge pattern), keep the outer destination.
            src = str(node.attrs.get("src", ""))
            _push_link(link_url or src, node_text(node) or src, style, out)
        elif kind in ("softbreak", "hardbreak"):
            _emit_text("\n", style, link_url, out, options)
        elif kind in ("html_inline", "html_block"):
            _emit_text(node.content, style, link_url, out, options)
        else:
            # Degrade unknown inline nodes to their readable text content.
            _emit_text(node_text(node), style, link_url, out, options)


def _emit_text(
    value: str,
    style: dict,
    link_url: str | None,
    out: list[dict],
    options: ResolvedOptions,
) -> None:
    if value == "":
        return
    if link_url is not None:
        # Link text is display-only; never tokenize it.
        _push_link(link_url, value, style, out)
        return
    if not options.mentions and not options.emoji:
        _push_text(value, style, None, out)
        return

    cursor = 0
    for match in TOKEN_RE.finditer(value):
        user, channel, usergroup, bang_broadcast, at_broadcast, emoji = match.groups()
        is_mention = user or channel or usergroup or bang_broadcast or at_broadcast
        if (is_mention and not options.mentions) or (emoji and not options.emoji):
            continue  # leave the raw text in place
        if match.start() > cursor:
            _push_text(value[cursor : match.start()], style, None, out)
        if user:
            out.append({"type": "user", "user_id": user})
        elif channel:
            out.append({"type": "channel", "channel_id": channel})
        elif usergroup:
            out.append({"type": "usergroup", "usergroup_id": usergroup})
        elif bang_broadcast or at_broadcast:
            out.append({"type": "broadcast", "range": bang_broadcast or at_broadcast})
        elif emoji:
            out.append({"type": "emoji", "name": emoji})
        cursor = match.end()
    if cursor < len(value):
        _push_text(value[cursor:], style, None, out)


def _push_text(text: str, style: dict, link_url: str | None, out: list[dict]) -> None:
    if text == "":
        return
    if link_url is not None:
        _push_link(link_url, text, style, out)
        return
    normalized = _normalize_style(style)
    element: dict[str, Any] = {"type": "text", "text": text}
    if normalized:
        element["style"] = normalized
    out.append(element)


def _push_link(url: str, text: str, style: dict, out: list[dict]) -> None:
    normalized = _normalize_style(style)
    element: dict[str, Any] = {"type": "link", "url": url, "text": text}
    if normalized:
        element["style"] = normalized
    out.append(element)


def _normalize_style(style: dict) -> dict | None:
    normalized = {key: True for key in _STYLE_KEYS if style.get(key)}
    return normalized or None


def _same_style(a: dict | None, b: dict | None) -> bool:
    a = a or {}
    b = b or {}
    return all(bool(a.get(key)) == bool(b.get(key)) for key in _STYLE_KEYS)


def merge_adjacent_text(elements: list[dict]) -> list[dict]:
    merged: list[dict] = []
    for element in elements:
        previous = merged[-1] if merged else None
        if (
            element["type"] == "text"
            and previous is not None
            and previous["type"] == "text"
            and _same_style(previous.get("style"), element.get("style"))
        ):
            previous["text"] += element["text"]
            continue
        merged.append(element)
    return merged
