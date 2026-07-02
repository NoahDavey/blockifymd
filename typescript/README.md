# blockifymd

Convert GitHub-Flavored Markdown into [Slack Block Kit](https://docs.slack.dev/reference/block-kit) blocks — rich text, headers, tables, dividers, images — ready to pass straight to `chat.postMessage`.

Built on the [March 2026 Block Kit rich text expansion](https://docs.slack.dev/changelog/2026/03/06/block-kit-rich-text/): syntax-highlighted code blocks, table blocks, and variable-sized headers.

Available for **TypeScript/JavaScript** (this directory) and **Python** ([`python/`](./python/)). Both implementations produce byte-identical JSON, enforced by a shared fixture corpus and a differential test.

- **ESM only**, works on Node ≥18 and Bun ≥1.0 (Python ≥3.9 for the Python package)
- Pure and synchronous — no Slack client, no network, just JSON in/out
- Valid Markdown **never throws**; unsupported constructs degrade to readable text

## Install

```sh
npm install blockifymd   # or: bun add blockifymd
```

## Usage

```ts
import { markdownToBlocks } from "blockifymd";
import { WebClient } from "@slack/web-api";

const blocks = markdownToBlocks(`
# Deploy report :rocket:

**Status:** all green — thanks <@U012ABCDEF>!

| Service | Result |
| --- | :-: |
| api | ✅ |

- [x] notify the channel
- [ ] update the runbook
`);

await new WebClient(token).chat.postMessage({ channel, blocks, text: "Deploy report" });
```

### API

```ts
markdownToBlocks(markdown, options?)   // → Block[]        (throws BlockLimitError past 50 blocks by default)
markdownToMessages(markdown, options?) // → Block[][]      (auto-splits into ≤50-block messages)
markdownToRichText(markdown, options?) // → RichTextBlock  (everything folded into one rich_text block)
```

### Options

| Option | Values | Default | Effect |
| --- | --- | --- | --- |
| `images` | `"image-block"` \| `"link"` | `"image-block"` | `![alt](url)` becomes a top-level image block, or stays inline as a link |
| `blockLimit` | `"error"` \| `"truncate"` \| `"split"` | `"error"` | Past 50 blocks: throw `BlockLimitError`, truncate with a marker, or don't enforce (use `markdownToMessages` for real splitting) |
| `mentions` | `boolean` | `true` | Parse `<@U…>`, `<#C…>`, `<!subteam^S…>`, `@here`/`@channel`/`@everyone` into mention elements |
| `emoji` | `boolean` | `true` | Parse `:shortcode:` into emoji elements |

## What maps to what

| Markdown | Slack output |
| --- | --- |
| Paragraphs, **bold**, *italic*, ~~strike~~, `code` | `rich_text` sections with styled text elements |
| `[text](url)`, autolinks, emails | `link` elements |
| `#`–`######` headings | `header` blocks, `level` 1–4 (h5/h6 clamp to 4; 150-char cap) |
| Fenced code with language | `rich_text_preformatted` with `language` (syntax highlighting) |
| `>` blockquotes | `rich_text_quote` |
| Bullet / ordered / nested lists | `rich_text_list` with `indent`, ordered numbering preserved via `offset` |
| `- [ ]` / `- [x]` task lists | bullet list items prefixed `☐` / `☑` (Block Kit has no checkbox element) |
| `---` | `divider` block |
| GFM tables | `table` blocks with alignment `column_settings`; formatted cells become `rich_text` cells |
| `![alt](url)` | `image` block (or inline link via `images: "link"`) |
| `<@U…>` `<#C…>` `@here` `:rocket:` | native `user` / `channel` / `broadcast` / `emoji` elements |
| Raw HTML, footnotes, reference defs | degrade to plain text (never throw) |

### Limits handled for you

- **50 blocks per message** — throw, truncate, or split per `blockLimit`
- **Header text ≤150 chars** — truncated with `…`
- **Tables ≤100 rows / ≤20 columns / ≤10k chars** — rows/columns dropped, oversized tables degrade to preformatted text

## Python

```sh
pip install blockifymd
```

```python
from blockifymd import markdown_to_blocks
blocks = markdown_to_blocks("# Hello **world**")
```

Same API surface with snake_case names (`markdown_to_blocks`, `markdown_to_messages`, `markdown_to_rich_text`; options `images`, `block_limit`, `mentions`, `emoji` as keyword arguments). See [python/README.md](https://github.com/NoahDavey/blockifymd/blob/main/python/README.md).

## Development

From the repo's `typescript/` directory:

```sh
bun install
bun test              # full suite
bun run typecheck     # tsc --noEmit
bun run lint          # biome
bun run build         # dist/ (js + d.ts)
bun scripts/generate-fixtures.ts   # regenerate fixture baselines (review the diff!)
```

The fixture baselines in the repo-root `fixtures/` directory are the cross-language contract: the TS and Python implementations must both convert every `.md` to exactly its `.json`. If you change conversion behavior, regenerate baselines with the TS script, review the diff, and make the Python suite pass again.

See [SPEC.md](https://github.com/NoahDavey/blockifymd/blob/main/SPEC.md) for the full specification.

## License

MIT
