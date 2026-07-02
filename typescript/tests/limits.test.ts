import { describe, expect, test } from "bun:test";
import { BlockLimitError, MAX_BLOCKS_PER_MESSAGE, splitBlocks } from "../src/limits.js";
import { markdownToBlocks, markdownToMessages } from "../src/to-blocks.js";
import type { Block } from "../src/types.js";

/** Markdown producing one header block per heading. */
function headings(count: number): string {
  return Array.from({ length: count }, (_, i) => `# h${i}`).join("\n\n");
}

describe("block limit strategies", () => {
  test("under the limit passes through untouched for every strategy", () => {
    for (const blockLimit of ["error", "truncate", "split"] as const) {
      expect(markdownToBlocks(headings(3), { blockLimit })).toHaveLength(3);
    }
  });

  test("error strategy throws a typed error with the block count", () => {
    expect(() => markdownToBlocks(headings(60))).toThrow(BlockLimitError);
    try {
      markdownToBlocks(headings(60), { blockLimit: "error" });
      throw new Error("should have thrown");
    } catch (error) {
      if (!(error instanceof BlockLimitError)) throw error;
      expect(error.blockCount).toBe(60);
      expect(error.message).toContain("60");
      expect(error.message).toContain("50");
    }
  });

  test("truncate strategy caps at 50 with a truncation marker", () => {
    const blocks = markdownToBlocks(headings(60), { blockLimit: "truncate" });
    expect(blocks).toHaveLength(MAX_BLOCKS_PER_MESSAGE);
    const last = blocks[blocks.length - 1];
    if (last?.type !== "rich_text") throw new Error("expected rich_text marker");
    expect(JSON.stringify(last)).toContain("truncated");
    expect(JSON.stringify(last)).toContain("11"); // 60 - 49 dropped
  });

  test("split strategy passes through in markdownToBlocks; use markdownToMessages", () => {
    expect(markdownToBlocks(headings(60), { blockLimit: "split" })).toHaveLength(60);
  });
});

describe("markdownToMessages", () => {
  test("splits into chunks of at most 50 preserving order and content", () => {
    const messages = markdownToMessages(headings(120));
    expect(messages.map((message) => message.length)).toEqual([50, 50, 20]);
    const texts = messages.flat().map((block) => (block.type === "header" ? block.text.text : ""));
    expect(texts[0]).toBe("h0");
    expect(texts[119]).toBe("h119");
  });

  test("single short message yields one chunk", () => {
    expect(markdownToMessages("hello")).toEqual([
      [
        {
          type: "rich_text",
          elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "hello" }] }],
        },
      ],
    ]);
  });

  test("empty input yields no messages", () => {
    expect(markdownToMessages("")).toEqual([]);
  });
});

describe("splitBlocks", () => {
  test("chunks synthetic blocks at the given size", () => {
    const blocks: Block[] = Array.from({ length: 7 }, () => ({ type: "divider" }));
    expect(splitBlocks(blocks, 3).map((chunk) => chunk.length)).toEqual([3, 3, 1]);
  });
});
