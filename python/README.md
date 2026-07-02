# blockifymd (Python)

Convert GitHub-Flavored Markdown into [Slack Block Kit](https://docs.slack.dev/reference/block-kit) blocks — rich text, headers, tables, dividers, images — ready to pass straight to `chat.postMessage`.

Native Python port of the TypeScript [blockifymd](https://github.com/NoahDavey/blockifymd) library. Both implementations are validated against the same fixture corpus, so their JSON output is identical.

- Python ≥3.9, pure Python (markdown-it-py underneath)
- Pure and synchronous — no Slack client, no network, just dicts in/out
- Valid Markdown **never raises**; unsupported constructs degrade to readable text

## Install

```sh
pip install blockifymd   # or: uv add blockifymd
```

## Usage

```python
from blockifymd import markdown_to_blocks
from slack_sdk import WebClient

blocks = markdown_to_blocks("""
# Deploy report :rocket:

**Status:** all green — thanks <@U012ABCDEF>!

| Service | Result |
| --- | :-: |
| api | ✅ |

- [x] notify the channel
- [ ] update the runbook
""")

WebClient(token=token).chat_postMessage(channel=channel, blocks=blocks, text="Deploy report")
```

### API

```python
markdown_to_blocks(markdown, **options)    # -> list[dict]        (raises BlockLimitError past 50 blocks by default)
markdown_to_messages(markdown, **options)  # -> list[list[dict]]  (auto-splits into <=50-block messages)
markdown_to_rich_text(markdown, **options) # -> dict              (everything folded into one rich_text block)
```

### Options (keyword arguments)

| Option | Values | Default | Effect |
| --- | --- | --- | --- |
| `images` | `"image-block"` \| `"link"` | `"image-block"` | `![alt](url)` becomes a top-level image block, or stays inline as a link |
| `block_limit` | `"error"` \| `"truncate"` \| `"split"` | `"error"` | Past 50 blocks: raise `BlockLimitError`, truncate with a marker, or don't enforce (use `markdown_to_messages` for real splitting) |
| `mentions` | `bool` | `True` | Parse `<@U…>`, `<#C…>`, `<!subteam^S…>`, `@here`/`@channel`/`@everyone` into mention elements |
| `emoji` | `bool` | `True` | Parse `:shortcode:` into emoji elements |

See the [repository README](https://github.com/NoahDavey/blockifymd#what-maps-to-what) for the full Markdown → Block Kit mapping table and limit handling.

## MCP server (`blockifymd-mcp`)

A thin [Model Context Protocol](https://modelcontextprotocol.io) server so any MCP-capable agent (Claude Code, Cursor, custom agents) can send richly formatted Slack messages by writing plain Markdown — no Block Kit JSON at the tool boundary.

```sh
pip install 'blockifymd[mcp]'   # Python >=3.10
export SLACK_BOT_TOKEN=xoxb-…   # needs chat:write scope
blockifymd-mcp                  # stdio transport
```

Claude Code registration:

```sh
claude mcp add blockifymd -e SLACK_BOT_TOKEN=xoxb-… -- blockifymd-mcp
```

Tools:

- **`send_markdown_message(channel, markdown, thread_ts?)`** — converts and posts with a plain-text notification fallback. Input over 50 blocks is split into multiple messages, continuations threaded under the first. Returns message timestamps + permalink.
- **`preview_markdown(markdown)`** — converts without sending; returns the blocks and a Block Kit Builder URL to eyeball rendering.

Slack errors surface as explicit tool errors (with how many chunks were posted before failure) — no silent degradation.

## Development

```sh
cd python
uv sync
uv run pytest            # includes shared-fixture conformance against the TS baseline
uv run ruff check .
```

## License

MIT
