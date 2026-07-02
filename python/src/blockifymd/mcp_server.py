"""blockifymd-mcp — a thin MCP server for sending rich Markdown to Slack.

Agents are good at writing Markdown and bad at hand-assembling Block Kit
JSON, so the tool boundary accepts Markdown: blockifymd converts it to
blocks and posts via chat.postMessage with a plain-text notification
fallback. Messages exceeding Slack's 50-block cap are split at block
boundaries (continuations go to the same thread).

Run with: blockifymd-mcp   (requires `pip install blockifymd[mcp]` and a
SLACK_BOT_TOKEN env var with chat:write scope)
"""

from __future__ import annotations

import contextlib
import json
import os
import urllib.parse

try:
    from mcp.server.fastmcp import FastMCP
    from slack_sdk import WebClient
    from slack_sdk.errors import SlackApiError
except ImportError as exc:  # pragma: no cover
    raise ImportError(
        "blockifymd-mcp requires the 'mcp' extra: pip install 'blockifymd[mcp]'"
    ) from exc

from . import markdown_to_blocks, split_blocks

FALLBACK_MAX_CHARS = 150

server = FastMCP(
    "blockifymd",
    instructions=(
        "Send richly formatted Slack messages by writing plain GitHub-Flavored "
        "Markdown. Headings, tables, code blocks with syntax highlighting, task "
        "lists, quotes, images, and Slack mentions (<@U…>, <#C…>, @here) are "
        "converted to native Block Kit blocks. Use preview_markdown to check "
        "rendering before sending."
    ),
)


def prepare_messages(markdown: str) -> tuple[list[list[dict]], str]:
    """Pure conversion step: markdown -> (<=50-block message chunks, fallback text)."""
    blocks = markdown_to_blocks(markdown, block_limit="split")
    chunks = split_blocks(blocks)
    first_line = next((line for line in markdown.splitlines() if line.strip()), "")
    fallback = first_line.strip()[:FALLBACK_MAX_CHARS] or "message"
    return chunks, fallback


def builder_url(blocks: list[dict]) -> str:
    payload = json.dumps({"blocks": blocks}, separators=(",", ":"))
    return f"https://app.slack.com/block-kit-builder/#{urllib.parse.quote(payload)}"


def _client() -> WebClient:
    token = os.environ.get("SLACK_BOT_TOKEN")
    if not token:
        raise RuntimeError("SLACK_BOT_TOKEN is not set. Export a bot token with chat:write scope.")
    return WebClient(token=token)


@server.tool()
def send_markdown_message(channel: str, markdown: str, thread_ts: str | None = None) -> str:
    """Post Markdown to a Slack channel or DM as richly formatted Block Kit blocks.

    Args:
        channel: Channel ID (C…), DM ID (D…), or user ID (U…) to message.
        markdown: GitHub-Flavored Markdown. Slack mentions (<@U…>, <#C…>,
            @here) and :emoji: shortcodes are converted to native elements.
        thread_ts: Optional parent message timestamp to reply in a thread.

    Returns JSON with the posted message timestamps and block counts. Long
    input is split into multiple <=50-block messages; continuations are
    threaded under the first message.
    """
    chunks, fallback = prepare_messages(markdown)
    if not chunks:
        raise ValueError("Markdown converted to no content; nothing to send.")

    client = _client()
    posted: list[dict] = []
    parent_ts = thread_ts
    try:
        for chunk in chunks:
            response = client.chat_postMessage(
                channel=channel,
                blocks=chunk,
                text=fallback,
                **({"thread_ts": parent_ts} if parent_ts else {}),
            )
            posted.append(
                {
                    "ts": response["ts"],
                    "channel": response["channel"],
                    "blocks": len(chunk),
                }
            )
            # Thread any continuation chunks under the first posted message.
            if parent_ts is None:
                parent_ts = response["ts"]
    except SlackApiError as exc:
        detail = exc.response.get("error", "unknown_error")
        raise RuntimeError(
            f"Slack rejected the message: {detail}. "
            f"{len(posted)} of {len(chunks)} chunks were posted before the failure."
        ) from exc

    # Permalink is a nicety; the send already succeeded if this fails.
    permalink = None
    first = posted[0]
    with contextlib.suppress(SlackApiError):
        permalink = client.chat_getPermalink(channel=first["channel"], message_ts=first["ts"])[
            "permalink"
        ]

    return json.dumps({"messages": posted, "permalink": permalink})


@server.tool()
def preview_markdown(markdown: str) -> str:
    """Convert Markdown to Slack Block Kit blocks without sending anything.

    Returns JSON with the blocks (per <=50-block message chunk) and a Block
    Kit Builder URL that renders the first chunk in the browser. Use this to
    verify formatting before send_markdown_message.
    """
    chunks, _ = prepare_messages(markdown)
    if not chunks:
        return json.dumps({"messages": [], "builder_url": None})
    return json.dumps({"messages": chunks, "builder_url": builder_url(chunks[0])})


def main() -> None:  # pragma: no cover
    server.run()


if __name__ == "__main__":  # pragma: no cover
    main()
