# Spec: blockifymd

Markdown → Slack Block Kit converter library for Bun/Node, written in TypeScript.

## Status

**IMPLEMENTED** (2026-07-02) — user confirmed output shape, parser choice, v1 feature set, and packaging; v0.1.0 implemented with 118 tests green, coverage ≥96% on converter core, package smoke-tested on Node 22 and Bun 1.2. Remaining human steps in [PUBLISH_INSTRUCTIONS.md](./PUBLISH_INSTRUCTIONS.md); success criterion 2 (live Slack rendering spot-check) is listed there as manual QA.

**Python port added** (2026-07-02, user-confirmed scope): native Python implementation in `python/` on markdown-it-py, same monorepo. Same API surface with snake_case names; 89 pytest tests. Cross-language parity is enforced two ways: both suites run the shared repo-root `fixtures/` corpus, and a differential test replays 100 seeded random documents through both implementations requiring byte-identical JSON (`typescript/scripts/differential-corpus.ts` + `python/tests/test_differential.py`). Parity note: markdown-it-py's linkify runs with `fuzzy_link` disabled to match remark-gfm autolink behavior.

**Restructured** (2026-07-02): TS implementation moved from repo root into `typescript/`, mirroring `python/`; shared fixtures promoted to repo-root `fixtures/`. Paths in the Project Structure section below are relative to `typescript/`.

**MCP server added** (2026-07-02, user-confirmed scope): `blockifymd-mcp`, a thin MCP server shipped as the `[mcp]` extra of the Python package (`blockifymd.mcp_server`, console script `blockifymd-mcp`). Tools: `send_markdown_message` (markdown → blocks → `chat.postMessage` with text fallback, >50-block input auto-split and threaded) and `preview_markdown` (blocks + Block Kit Builder URL, no send). Rationale: hosted Slack MCP connectors accept markdown text only with no `blocks` parameter, so agents constrained to MCP couldn't use blockifymd output; this wrapper puts markdown at the tool boundary instead of Block Kit JSON. Note: the MCP SDK requires Python ≥3.10, so the package's `requires-python` was bumped from 3.9 to 3.10 (3.9 is EOL).

## Confirmed Decisions

1. Primary API returns a **Block Kit blocks array** (`Block[]`), ready to pass to `chat.postMessage`. A secondary `markdownToRichText()` export is included since it falls out of the same walker.
2. Parser is **remark/mdast** (`remark-parse` + `remark-gfm`) — typed AST, tables and task lists for free.
3. All four Slack-specific behaviors are in v1 scope: mentions passthrough, emoji shortcodes, images → image blocks, 50-block limit handling.
4. **ESM-only** distribution, built with Bun toolchain, published to npm, works on Bun ≥1.0 and Node ≥18.
5. Library is pure/synchronous: no network calls, no Slack API client — it only produces JSON.

## Objective

Teams posting programmatic Slack messages (bots, CI notifications, LLM output) usually have Markdown and want it rendered faithfully in Slack. Slack's legacy `mrkdwn` is lossy and quirky; the March 2026 Block Kit rich text expansion (syntax-highlighted code blocks, tables, task lists, dividers, variable-sized headers — see [changelog](https://docs.slack.dev/changelog/2026/03/06/block-kit-rich-text/)) makes a faithful structural conversion possible.

**What we're building:** a small, dependency-light TypeScript library that parses GitHub-Flavored Markdown and emits a Block Kit `blocks` array using `rich_text` blocks plus dedicated block types (`header`, `divider`, `table`, `image`) where Markdown maps to them.

**User story:** As a developer, I call `markdownToBlocks(md)` and get back JSON I can drop into `chat.postMessage({ blocks })` with no further massaging, and the message renders in Slack the way the Markdown reads.

**Success looks like:** every GFM construct in the mapping table below converts correctly, output passes Slack's Block Kit validation, and the API surface is small enough to learn from one README example.

## Tech Stack

- **Language:** TypeScript 5.x, strict mode
- **Runtime targets:** Bun ≥1.0, Node ≥18 (ESM only)
- **Parser:** `remark-parse` + `remark-gfm` via `unified` (mdast AST)
- **Build:** `bun build` for JS + `tsc --emitDeclarationOnly` for types
- **Test:** `bun test` (built-in runner)
- **Lint/format:** Biome
- **Runtime dependencies:** unified/remark ecosystem only. No Slack SDK dependency — Block Kit types are defined locally (or via `@slack/types` as devDependency for conformance tests only).

## Public API

```ts
import { markdownToBlocks, markdownToRichText } from "blockifymd";

// Primary: full blocks array
const blocks = markdownToBlocks(markdown, {
  images: "image-block" | "link",          // default "image-block"
  blockLimit: "error" | "truncate" | "split", // default "error"; "split" returns Block[][] via markdownToMessages()
  mentions: boolean,                        // default true — parse <@U…>, <#C…>, @here/@channel/@everyone
  emoji: boolean,                           // default true — :shortcode: → emoji element
});
// → Block[]

// Secondary: everything folded into one rich_text block
const block = markdownToRichText(markdown, options);
// → RichTextBlock

// For blockLimit-aware multi-message sending
const messages = markdownToMessages(markdown, options);
// → Block[][]  (each inner array ≤ 50 blocks, split at top-level block boundaries)
```

## Markdown → Block Kit Mapping

| Markdown (GFM) | Block Kit output |
|---|---|
| Paragraph | `rich_text` → `rich_text_section` |
| `**bold**` / `*italic*` / `~~strike~~` / `` `code` `` | `text` element `style: { bold / italic / strike / code }` |
| `[text](url)` | `link` element |
| Heading `#`–`######` | `header` block with `level` field (1–4 = H1–H4; h5/h6 clamp to `level: 4`) |
| `>` blockquote | `rich_text_quote` |
| Fenced code block with lang | `rich_text_preformatted` with `language` field (2026 syntax highlighting) |
| `-` / `1.` lists, nested | `rich_text_list` `style: bullet/ordered`, `indent` for nesting, `offset` for ordered start |
| `- [ ]` / `- [x]` task list | `rich_text_list` bullet with `☐ ` / `☑ ` text prefix — verified: rich_text has no checkbox element and `task_card` block needs task-management semantics (task_id/status), unsuited to static lists |
| `---` horizontal rule | `divider` block |
| GFM table | `table` block — `rows` of `raw_text` cells (`rich_text` cells when formatted), `column_settings.align` from GFM alignment; caps: 100 rows, 20 cols, 10k chars/table |
| `![alt](url)` | `image` block (or link, per option) |
| `<@U123>` / `<#C123>` | `user` / `channel` element |
| `@here` / `@channel` / `@everyone` | `broadcast` element |
| `:shortcode:` | `emoji` element |
| Raw HTML, footnotes | Degrade to plain text; never throw on valid Markdown |

**Constraint handling:** header block text max length (150 chars per current docs — verify) → truncate with `…`; 50-block message cap → per `blockLimit` option; unknown/unsupported mdast nodes → plain-text fallback, never an exception.

## Commands

```
Install:   bun install
Build:     bun run build          # bun build + tsc --emitDeclarationOnly
Test:      bun test
Test (1):  bun test tests/lists.test.ts
Typecheck: bun run typecheck      # tsc --noEmit
Lint:      bun run lint           # biome check
Fix:       bun run lint:fix       # biome check --write
```

## Project Structure

```
src/index.ts          → Public exports only
src/to-blocks.ts      → markdownToBlocks / markdownToMessages entry points
src/to-rich-text.ts   → markdownToRichText entry point
src/walker.ts         → mdast → Block[] tree walker (core)
src/inline.ts         → mdast inline nodes → rich text elements (text/link/emoji/mention)
src/types.ts          → Block Kit output types + public option types
src/limits.ts         → 50-block cap + text-length truncation logic
tests/                → bun test files, one per construct group
tests/fixtures/       → paired .md input / .json expected output
docs/                 → README is the doc; ADRs here if decisions change
```

## Code Style

```ts
// Discriminated unions for Block Kit types; exhaustive switches on mdast node type.
export function convertBlockNode(node: MdastBlockNode, ctx: Ctx): Block[] {
  switch (node.type) {
    case "heading":
      return [headerBlock(node)];
    case "thematicBreak":
      return [{ type: "divider" }];
    case "paragraph":
      return [richText([section(convertInline(node.children, ctx))])];
    default:
      return [richText([section([plainText(toString(node))])])];
  }
}
```

- Named exports only, no default exports
- `camelCase` functions, `PascalCase` types, kebab-case filenames
- Pure functions; no classes, no mutable module state
- Options objects with defaults resolved once at the entry point
- Biome defaults for formatting; no manual style debates

## Testing Strategy

- **Framework:** `bun test`, tests in `tests/`, named `<area>.test.ts`
- **Fixture tests:** each mapping-table row gets at least one `.md` → expected `.json` fixture pair; the fixture runner asserts deep equality
- **Unit tests:** inline-style edge cases (nested bold-in-italic, links with styled text, adjacent styles), list nesting depth, limit truncation/split boundaries
- **Property test:** any valid Markdown input never throws; output is always a non-empty `Block[]`
- **Conformance:** output types checked against `@slack/types` (devDependency) in a compile-time test
- **Coverage:** ≥90% lines on `src/walker.ts` and `src/inline.ts`; no PR merges with failing tests

## Boundaries

- **Always:** run `bun test` and `bun run typecheck` before every commit; keep the library pure (no I/O, no network); update SPEC.md when a mapping decision changes; add a fixture when fixing a conversion bug
- **Ask first:** adding any runtime dependency; changing public API signatures; publishing a release to npm; supporting non-GFM Markdown extensions
- **Never:** commit secrets or Slack tokens; call the Slack API from library code; remove or skip failing tests to get green; emit blocks that knowingly violate Block Kit limits without surfacing it per `blockLimit`

## Success Criteria

1. Every row of the mapping table converts correctly, proven by a fixture test
2. `markdownToBlocks` output for the fixture corpus is accepted by Slack (spot-checked in Block Kit Builder / a real `chat.postMessage` during development)
3. Valid Markdown never throws; unsupported constructs degrade to readable plain text
4. 50-block limit enforced per option: `error` throws typed error, `truncate` drops with warning marker, `split` yields valid ≤50-block messages
5. Package installs and runs on both Bun and Node ≥18 with types resolving correctly
6. README example is copy-paste runnable

## Open Questions

1. ~~New 2026 element schemas~~ — resolved from reference docs (2026-07-02): header block takes `level: 1-4`; table block schema confirmed (see mapping table); rich_text has no task-list element, so task lists degrade to `☐`/`☑`-prefixed bullet lists.
2. ~~Package name~~ — resolved: `blockifymd` is unclaimed on the npm registry (checked 2026-07-02).
