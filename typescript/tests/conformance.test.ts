/**
 * Compile-time conformance against @slack/types: every block shape we emit
 * must be assignable to the official SDK's type for that block. If Slack's
 * types tighten, `bun test` fails here at transpile/typecheck time.
 *
 * Notes on intentional deltas:
 * - Our HeaderBlock adds `level` (2026 variable-sized headers); extra
 *   properties are fine for assignability.
 */
import { expect, test } from "bun:test";
import type * as Slack from "@slack/types";
import type {
  DividerBlock,
  HeaderBlock,
  ImageBlock,
  RichTextBlock,
  RichTextElement,
  RichTextSubElement,
  TableBlock,
} from "../src/index.js";
import { markdownToBlocks } from "../src/index.js";

// Type-level assertions — a failure here is a compile error, not a runtime one.
const _richText: Slack.RichTextBlock = {} as RichTextBlock;
const _header: Slack.HeaderBlock = {} as HeaderBlock;
const _divider: Slack.DividerBlock = {} as DividerBlock;
const _image: Slack.ImageBlock = {} as ImageBlock;
const _table: Slack.TableBlock = {} as TableBlock;
const _subElement: Slack.RichTextBlockElement = {} as RichTextSubElement;
const _element: Slack.RichTextElement = {} as RichTextElement;

test("emitted blocks are assignable to @slack/types KnownBlock", () => {
  const blocks: Slack.KnownBlock[] = markdownToBlocks(
    "# Title\n\n**hi** <@U012ABCDEF>\n\n- a\n- b\n\n| x |\n| --- |\n| 1 |\n\n---",
  );
  expect(blocks.length).toBeGreaterThan(0);
});
