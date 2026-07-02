# blockifymd

Convert GitHub-Flavored Markdown into [Slack Block Kit](https://docs.slack.dev/reference/block-kit) blocks — rich text, headers, tables, dividers, images — ready to pass straight to `chat.postMessage`.

Two implementations, one behavior:

| | Package | Docs |
| --- | --- | --- |
| **TypeScript** (Node ≥18, Bun ≥1.0, ESM) | `npm install blockifymd` | [typescript/README.md](./typescript/README.md) |
| **Python** (≥3.9) | `pip install blockifymd` | [python/README.md](./python/README.md) |

Both produce **byte-identical JSON**, enforced by the shared [`fixtures/`](./fixtures/) corpus (both test suites must match every baseline exactly) and a 100-document differential test that replays TS output against the Python port.

Also ships **`blockifymd-mcp`** (`pip install 'blockifymd[mcp]'`) — a thin MCP server exposing `send_markdown_message` / `preview_markdown`, so any MCP-capable agent can post rich Slack messages by writing plain Markdown. See [python/README.md](./python/README.md#mcp-server-blockifymd-mcp).

## Repo layout

```
fixtures/     → Shared .md → .json acceptance baselines — the cross-language contract
typescript/   → TS implementation (source of truth; fixtures are generated from it)
python/       → Python port
SPEC.md       → Full specification and mapping table
```

## Development

```sh
cd typescript
bun install && bun test          # 118 tests
bun run typecheck && bun run lint

cd ../python
uv sync && uv run pytest         # 89 tests, incl. fixture conformance +
                                 # differential vs TS (needs bun on PATH)
```

**Changing conversion behavior:** change TS first, regenerate baselines (`bun scripts/generate-fixtures.ts` from `typescript/`), review the diff, then make the Python suite pass again. Never hand-edit `fixtures/*.json`.

See [PUBLISH_INSTRUCTIONS.md](./PUBLISH_INSTRUCTIONS.md) for npm + PyPI release steps.

## License

MIT
