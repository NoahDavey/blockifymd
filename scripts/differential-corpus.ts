/**
 * Emit a JSON corpus of { markdown, blocks } pairs — seeded random documents
 * with the TypeScript implementation's output. The Python test suite replays
 * the corpus and asserts identical output (tests/test_differential.py).
 *
 * Run with: bun scripts/differential-corpus.ts [count] [outfile]
 * Writes to outfile if given (large output truncates on stdout), else stdout.
 */
import { markdownToBlocks } from "../src/index.js";

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = ["alpha", "beta_gamma", "delta-9", "épsilon", "🎉", "<@U012ABCDEF>", ":tada:", "a|b"];
const CONSTRUCTS: Array<(word: string) => string> = [
  (w) => w,
  (w) => `**${w}**`,
  (w) => `*${w}*`,
  (w) => `~~${w}~~`,
  (w) => `\`${w}\``,
  (w) => `[${w}](https://example.com)`,
  (w) => `![${w}](https://example.com/i.png)`,
  (w) => `# ${w}`,
  (w) => `###### ${w}`,
  (w) => `> ${w}`,
  (w) => `- ${w}\n- ${w} again\n  - nested ${w}`,
  (w) => `1. ${w}\n2. ${w}`,
  (w) => `- [ ] ${w}\n- [x] ${w}`,
  (w) => `\`\`\`python\nprint("${w}")\n\`\`\``,
  (_w) => "---",
  (w) => `| ${w} | b |\n| --- | :-: |\n| 1 | ${w} |`,
];

function randomMarkdown(rand: () => number): string {
  const parts: string[] = [];
  const count = 1 + Math.floor(rand() * 8);
  for (let i = 0; i < count; i++) {
    const construct = CONSTRUCTS[Math.floor(rand() * CONSTRUCTS.length)];
    const word = WORDS[Math.floor(rand() * WORDS.length)];
    if (construct && word !== undefined) parts.push(construct(word));
  }
  return parts.join("\n\n");
}

const count = Number(process.argv[2] ?? 100);
const corpus = Array.from({ length: count }, (_, i) => {
  const markdown = randomMarkdown(mulberry32(i + 1));
  return { markdown, blocks: markdownToBlocks(markdown, { blockLimit: "split" }) };
});
const json = JSON.stringify(corpus);
const outfile = process.argv[3];
if (outfile) {
  await Bun.write(outfile, json);
} else {
  console.log(json);
}
