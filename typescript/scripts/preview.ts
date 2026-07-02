/**
 * Preview a markdown conversion in Slack's Block Kit Builder.
 *
 *   bun scripts/preview.ts path/to/file.md
 *   bun scripts/preview.ts "# inline **markdown**"
 *   echo "# from stdin" | bun scripts/preview.ts
 *
 * Prints the blocks JSON and a Block Kit Builder URL that renders it —
 * no Slack token needed.
 */
import { existsSync } from "node:fs";
import { markdownToBlocks } from "../src/index.js";

const arg = process.argv[2];
const markdown = arg
  ? existsSync(arg)
    ? await Bun.file(arg).text()
    : arg
  : await Bun.stdin.text();

const blocks = markdownToBlocks(markdown, { blockLimit: "truncate" });
const payload = JSON.stringify({ blocks });

console.log(JSON.stringify(blocks, null, 2));
console.log(`\n${blocks.length} block(s). Preview in Block Kit Builder:\n`);
console.log(`https://app.slack.com/block-kit-builder/#${encodeURIComponent(payload)}`);
