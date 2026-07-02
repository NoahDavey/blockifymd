import { describe, expect, test } from "bun:test";
import type { Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { resolveOptions } from "../src/options.js";
import type { Block } from "../src/types.js";
import { convertRoot } from "../src/walker.js";

const parser = unified().use(remarkParse).use(remarkGfm);

function convert(markdown: string, options?: Parameters<typeof resolveOptions>[0]): Block[] {
  return convertRoot(parser.parse(markdown) as Root, resolveOptions(options));
}

describe("tables", () => {
  test("simple table becomes table block with raw_text cells", () => {
    expect(convert("| Name | Age |\n| --- | --- |\n| Ada | 36 |")).toEqual([
      {
        type: "table",
        rows: [
          [
            { type: "raw_text", text: "Name" },
            { type: "raw_text", text: "Age" },
          ],
          [
            { type: "raw_text", text: "Ada" },
            { type: "raw_text", text: "36" },
          ],
        ],
      },
    ]);
  });

  test("column alignment maps to column_settings", () => {
    const [block] = convert("| a | b | c |\n| --- | :-: | --: |\n| 1 | 2 | 3 |");
    if (block?.type !== "table") throw new Error("expected table");
    expect(block.column_settings).toEqual([{}, { align: "center" }, { align: "right" }]);
  });

  test("no alignment omits column_settings", () => {
    const [block] = convert("| a |\n| --- |\n| 1 |");
    if (block?.type !== "table") throw new Error("expected table");
    expect(block.column_settings).toBeUndefined();
  });

  test("formatted cell becomes rich_text cell", () => {
    const [block] = convert("| a |\n| --- |\n| **bold** move |");
    if (block?.type !== "table") throw new Error("expected table");
    expect(block.rows[1]).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [
              { type: "text", text: "bold", style: { bold: true } },
              { type: "text", text: " move" },
            ],
          },
        ],
      },
    ]);
  });

  test("mention in cell becomes rich_text cell", () => {
    const [block] = convert("| owner |\n| --- |\n| <@U012ABCDEF> |");
    if (block?.type !== "table") throw new Error("expected table");
    expect(block.rows[1]).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [{ type: "user", user_id: "U012ABCDEF" }],
          },
        ],
      },
    ]);
  });

  test("empty cell becomes a single-space raw_text (Slack min length 1)", () => {
    const [block] = convert("| a | b |\n| --- | --- |\n| 1 | |");
    if (block?.type !== "table") throw new Error("expected table");
    expect(block.rows[1]).toEqual([
      { type: "raw_text", text: "1" },
      { type: "raw_text", text: " " },
    ]);
  });

  test("rows beyond 100 are dropped", () => {
    const header = "| n |\n| --- |\n";
    const body = Array.from({ length: 120 }, (_, i) => `| ${i} |`).join("\n");
    const [block] = convert(header + body);
    if (block?.type !== "table") throw new Error("expected table");
    expect(block.rows).toHaveLength(100);
  });

  test("columns beyond 20 are dropped", () => {
    const cells = Array.from({ length: 25 }, (_, i) => `c${i}`);
    const md = `| ${cells.join(" | ")} |\n| ${cells.map(() => "---").join(" | ")} |\n| ${cells
      .map((_, i) => i)
      .join(" | ")} |`;
    const [block] = convert(md);
    if (block?.type !== "table") throw new Error("expected table");
    expect(block.rows[0]).toHaveLength(20);
    expect(block.rows[1]).toHaveLength(20);
  });

  test("table over 10k chars degrades to preformatted text", () => {
    const bigCell = "x".repeat(600);
    const body = Array.from({ length: 20 }, () => `| ${bigCell} |`).join("\n");
    const [block] = convert(`| big |\n| --- |\n${body}`);
    if (block?.type !== "rich_text") throw new Error("expected rich_text degradation");
    const [element] = block.elements;
    if (element?.type !== "rich_text_preformatted") throw new Error("expected preformatted");
    expect(element.elements[0]?.type).toBe("text");
  });

  test("table interrupts rich text run", () => {
    const blocks = convert("before\n\n| a |\n| --- |\n| 1 |\n\nafter");
    expect(blocks.map((block) => block.type)).toEqual(["rich_text", "table", "rich_text"]);
  });
});
