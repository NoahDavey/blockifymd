/**
 * Fixture acceptance tests: every fixtures/*.md (repo root, shared with the
 * Python port) converts to exactly its reviewed .json baseline. Regenerate
 * with `bun scripts/generate-fixtures.ts` and review the diff.
 */

import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { markdownToBlocks } from "../src/index.js";

const fixturesDir = join(import.meta.dir, "..", "..", "fixtures");
const names = readdirSync(fixturesDir)
  .filter((name) => name.endsWith(".md"))
  .map((name) => name.replace(/\.md$/, ""))
  .sort();

describe("fixtures", () => {
  test("fixture corpus is present", () => {
    expect(names.length).toBeGreaterThanOrEqual(12);
  });

  for (const name of names) {
    test(name, async () => {
      const markdown = await Bun.file(join(fixturesDir, `${name}.md`)).text();
      const expected = await Bun.file(join(fixturesDir, `${name}.json`)).json();
      expect(markdownToBlocks(markdown)).toEqual(expected);
    });
  }
});
