"""Tests for the blockifymd-mcp server: pure conversion helpers plus the
send tool against a mocked Slack client."""

import json
import urllib.parse
from unittest.mock import MagicMock

import pytest

pytest.importorskip("mcp")
pytest.importorskip("slack_sdk")

from slack_sdk.errors import SlackApiError

from blockifymd import mcp_server
from blockifymd.mcp_server import (
    builder_url,
    prepare_messages,
    preview_markdown,
    send_markdown_message,
)


def headings(count: int) -> str:
    return "\n\n".join(f"# h{i}" for i in range(count))


class TestPrepareMessages:
    def test_single_chunk_and_fallback(self):
        chunks, fallback = prepare_messages("# Deploy done\n\nAll **green**.")
        assert len(chunks) == 1
        assert [b["type"] for b in chunks[0]] == ["header", "rich_text"]
        assert fallback == "# Deploy done"

    def test_fallback_truncates(self):
        _chunks, fallback = prepare_messages("x" * 500)
        assert len(fallback) == 150

    def test_empty_markdown_no_chunks(self):
        chunks, fallback = prepare_messages("   ")
        assert chunks == []
        assert fallback == "message"

    def test_long_input_splits(self):
        chunks, _ = prepare_messages(headings(120))
        assert [len(c) for c in chunks] == [50, 50, 20]


def test_builder_url_roundtrip():
    blocks = [{"type": "divider"}]
    url = builder_url(blocks)
    prefix = "https://app.slack.com/block-kit-builder/#"
    assert url.startswith(prefix)
    decoded = json.loads(urllib.parse.unquote(url[len(prefix) :]))
    assert decoded == {"blocks": blocks}


def test_preview_markdown_tool():
    result = json.loads(preview_markdown("# Hi"))
    assert result["messages"][0][0]["type"] == "header"
    assert result["builder_url"].startswith("https://app.slack.com/block-kit-builder/#")


def test_preview_empty():
    assert json.loads(preview_markdown("")) == {"messages": [], "builder_url": None}


@pytest.fixture
def slack_client(monkeypatch):
    client = MagicMock()
    counter = iter(range(1, 100))
    client.chat_postMessage.side_effect = lambda **kwargs: {
        "ts": f"171000000{next(counter)}.000",
        "channel": kwargs["channel"],
    }
    client.chat_getPermalink.return_value = {"permalink": "https://x.slack.com/p1"}
    monkeypatch.setattr(mcp_server, "_client", lambda: client)
    return client


class TestSendTool:
    def test_single_message(self, slack_client):
        result = json.loads(send_markdown_message("C123", "# Hi\n\n**there**"))
        assert len(result["messages"]) == 1
        assert result["messages"][0]["blocks"] == 2
        assert result["permalink"] == "https://x.slack.com/p1"
        kwargs = slack_client.chat_postMessage.call_args.kwargs
        assert kwargs["channel"] == "C123"
        assert kwargs["blocks"][0]["type"] == "header"
        assert kwargs["text"] == "# Hi"
        assert "thread_ts" not in kwargs

    def test_long_input_threads_continuations(self, slack_client):
        result = json.loads(send_markdown_message("C123", headings(120)))
        assert len(result["messages"]) == 3
        calls = slack_client.chat_postMessage.call_args_list
        assert "thread_ts" not in calls[0].kwargs
        first_ts = result["messages"][0]["ts"]
        assert calls[1].kwargs["thread_ts"] == first_ts
        assert calls[2].kwargs["thread_ts"] == first_ts

    def test_explicit_thread_ts(self, slack_client):
        send_markdown_message("C123", "reply", thread_ts="1699.42")
        assert slack_client.chat_postMessage.call_args.kwargs["thread_ts"] == "1699.42"

    def test_empty_markdown_raises(self, slack_client):
        with pytest.raises(ValueError, match="no content"):
            send_markdown_message("C123", "   ")
        slack_client.chat_postMessage.assert_not_called()

    def test_slack_error_reports_progress(self, slack_client):
        response = MagicMock()
        response.get.return_value = "channel_not_found"
        slack_client.chat_postMessage.side_effect = SlackApiError("boom", response)
        with pytest.raises(RuntimeError, match="channel_not_found"):
            send_markdown_message("CBAD", "# Hi")

    def test_permalink_failure_is_non_fatal(self, slack_client):
        response = MagicMock()
        response.get.return_value = "missing_scope"
        slack_client.chat_getPermalink.side_effect = SlackApiError("no", response)
        result = json.loads(send_markdown_message("C123", "# Hi"))
        assert result["permalink"] is None
        assert len(result["messages"]) == 1


def test_missing_token_raises(monkeypatch):
    monkeypatch.delenv("SLACK_BOT_TOKEN", raising=False)
    with pytest.raises(RuntimeError, match="SLACK_BOT_TOKEN"):
        mcp_server._client()
