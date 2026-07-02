/**
 * Regenerate the shared fixtures/*.json baselines from their .md counterparts.
 *
 * Run with: bun scripts/generate-fixtures.ts
 * Review the diff before committing — the .json files are the cross-language
 * acceptance baseline (TS and Python both), not a throwaway snapshot.
 */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { markdownToBlocks } from "../src/index.js";

const fixturesDir = join(import.meta.dir, "..", "..", "fixtures");
const entries = (await readdir(fixturesDir)).filter((name) => name.endsWith(".md")).sort();

for (const entry of entries) {
  const markdown = await Bun.file(join(fixturesDir, entry)).text();
  const blocks = markdownToBlocks(markdown);
  const target = entry.replace(/\.md$/, ".json");
  await Bun.write(join(fixturesDir, target), `${JSON.stringify(blocks, null, 2)}\n`);
  console.log(`${entry} → ${target} (${blocks.length} blocks)`);
}
