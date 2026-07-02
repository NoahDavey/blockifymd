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

describe("paragraphs", () => {
  test("single paragraph", () => {
    expect(convert("hello")).toEqual([
      {
        type: "rich_text",
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "hello" }] }],
      },
    ]);
  });

  test("consecutive paragraphs join into one section with blank line", () => {
    expect(convert("one\n\ntwo")).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [{ type: "text", text: "one\n\ntwo" }],
          },
        ],
      },
    ]);
  });

  test("styled paragraphs keep element boundaries when joined", () => {
    expect(convert("one\n\n**two**")).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [
              { type: "text", text: "one\n\n" },
              { type: "text", text: "two", style: { bold: true } },
            ],
          },
        ],
      },
    ]);
  });
});

describe("headings", () => {
  test("h1 through h4 map to header levels", () => {
    expect(convert("# One")).toEqual([
      { type: "header", text: { type: "plain_text", text: "One" }, level: 1 },
    ]);
    expect(convert("#### Four")).toEqual([
      { type: "header", text: { type: "plain_text", text: "Four" }, level: 4 },
    ]);
  });

  test("h5 and h6 clamp to level 4", () => {
    expect(convert("##### Five")).toEqual([
      { type: "header", text: { type: "plain_text", text: "Five" }, level: 4 },
    ]);
    expect(convert("###### Six")).toEqual([
      { type: "header", text: { type: "plain_text", text: "Six" }, level: 4 },
    ]);
  });

  test("heading styling is flattened to plain text", () => {
    expect(convert("## Hi **there** `code`")).toEqual([
      { type: "header", text: { type: "plain_text", text: "Hi there code" }, level: 2 },
    ]);
  });

  test("long heading truncates to 150 chars with ellipsis", () => {
    const heading = `# ${"x".repeat(200)}`;
    const [block] = convert(heading);
    if (block?.type !== "header") throw new Error("expected header");
    expect(block.text.text).toHaveLength(150);
    expect(block.text.text.endsWith("…")).toBe(true);
  });

  test("empty heading gets a single space (Slack plain_text min length 1)", () => {
    expect(convert("#")).toEqual([
      { type: "header", text: { type: "plain_text", text: " " }, level: 1 },
    ]);
  });

  test("heading interrupts rich text run", () => {
    const blocks = convert("before\n\n# Title\n\nafter");
    expect(blocks.map((block) => block.type)).toEqual(["rich_text", "header", "rich_text"]);
  });
});

describe("code blocks", () => {
  test("fenced code with language", () => {
    expect(convert('```json\n{"a": 1}\n```')).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_preformatted",
            elements: [{ type: "text", text: '{"a": 1}' }],
            language: "json",
          },
        ],
      },
    ]);
  });

  test("fenced code without language omits the field", () => {
    const [block] = convert("```\nplain\n```");
    if (block?.type !== "rich_text") throw new Error("expected rich_text");
    expect(block.elements[0]).toEqual({
      type: "rich_text_preformatted",
      elements: [{ type: "text", text: "plain" }],
    });
  });

  test("empty fence gets a single space (Slack rejects empty text elements)", () => {
    const [block] = convert("```\n```");
    if (block?.type !== "rich_text") throw new Error("expected rich_text");
    expect(block.elements[0]).toEqual({
      type: "rich_text_preformatted",
      elements: [{ type: "text", text: " " }],
    });
  });

  test("code block content is never tokenized", () => {
    const [block] = convert("```\n:rocket: <@U012ABCDEF>\n```");
    if (block?.type !== "rich_text") throw new Error("expected rich_text");
    expect(block.elements[0]).toEqual({
      type: "rich_text_preformatted",
      elements: [{ type: "text", text: ":rocket: <@U012ABCDEF>" }],
    });
  });
});

describe("blockquotes", () => {
  test("single-paragraph quote", () => {
    expect(convert("> wise words")).toEqual([
      {
        type: "rich_text",
        elements: [{ type: "rich_text_quote", elements: [{ type: "text", text: "wise words" }] }],
      },
    ]);
  });

  test("multi-paragraph quote joins with newline", () => {
    const [block] = convert("> line one\n>\n> line two");
    if (block?.type !== "rich_text") throw new Error("expected rich_text");
    expect(block.elements[0]).toEqual({
      type: "rich_text_quote",
      elements: [{ type: "text", text: "line one\nline two" }],
    });
  });

  test("quote keeps inline styling", () => {
    const [block] = convert("> **bold** claim");
    if (block?.type !== "rich_text") throw new Error("expected rich_text");
    expect(block.elements[0]).toEqual({
      type: "rich_text_quote",
      elements: [
        { type: "text", text: "bold", style: { bold: true } },
        { type: "text", text: " claim" },
      ],
    });
  });
});

describe("lists", () => {
  test("bullet list", () => {
    expect(convert("- one\n- two")).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_list",
            style: "bullet",
            elements: [
              { type: "rich_text_section", elements: [{ type: "text", text: "one" }] },
              { type: "rich_text_section", elements: [{ type: "text", text: "two" }] },
            ],
          },
        ],
      },
    ]);
  });

  test("ordered list starting at 3 gets offset", () => {
    const [block] = convert("3. three\n4. four");
    if (block?.type !== "rich_text") throw new Error("expected rich_text");
    expect(block.elements[0]).toMatchObject({
      type: "rich_text_list",
      style: "ordered",
      offset: 2,
    });
  });

  test("nested list becomes indented sibling list", () => {
    const [block] = convert("- parent\n  - child\n- next");
    if (block?.type !== "rich_text") throw new Error("expected rich_text");
    expect(block.elements).toEqual([
      {
        type: "rich_text_list",
        style: "bullet",
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "parent" }] }],
      },
      {
        type: "rich_text_list",
        style: "bullet",
        indent: 1,
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "child" }] }],
      },
      {
        type: "rich_text_list",
        style: "bullet",
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "next" }] }],
      },
    ]);
  });

  test("ordered list resumes numbering after nested list", () => {
    const [block] = convert("1. first\n   - sub\n2. second");
    if (block?.type !== "rich_text") throw new Error("expected rich_text");
    expect(block.elements).toEqual([
      {
        type: "rich_text_list",
        style: "ordered",
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "first" }] }],
      },
      {
        type: "rich_text_list",
        style: "bullet",
        indent: 1,
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "sub" }] }],
      },
      {
        type: "rich_text_list",
        style: "ordered",
        offset: 1,
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "second" }] }],
      },
    ]);
  });

  test("task list items get checkbox glyph prefixes", () => {
    const [block] = convert("- [ ] todo\n- [x] done");
    if (block?.type !== "rich_text") throw new Error("expected rich_text");
    expect(block.elements[0]).toEqual({
      type: "rich_text_list",
      style: "bullet",
      elements: [
        { type: "rich_text_section", elements: [{ type: "text", text: "☐ todo" }] },
        { type: "rich_text_section", elements: [{ type: "text", text: "☑ done" }] },
      ],
    });
  });

  test("list item with styled content", () => {
    const [block] = convert("- **bold** item");
    if (block?.type !== "rich_text") throw new Error("expected rich_text");
    expect(block.elements[0]).toEqual({
      type: "rich_text_list",
      style: "bullet",
      elements: [
        {
          type: "rich_text_section",
          elements: [
            { type: "text", text: "bold", style: { bold: true } },
            { type: "text", text: " item" },
          ],
        },
      ],
    });
  });
});

describe("dividers", () => {
  test("thematic break becomes divider block", () => {
    expect(convert("above\n\n---\n\nbelow")).toEqual([
      {
        type: "rich_text",
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "above" }] }],
      },
      { type: "divider" },
      {
        type: "rich_text",
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "below" }] }],
      },
    ]);
  });
});

describe("images", () => {
  test("image-only paragraph becomes image block", () => {
    expect(convert("![a diagram](https://x.com/d.png)")).toEqual([
      { type: "image", image_url: "https://x.com/d.png", alt_text: "a diagram" },
    ]);
  });

  test("image without alt falls back to url as alt_text", () => {
    expect(convert("![](https://x.com/d.png)")).toEqual([
      { type: "image", image_url: "https://x.com/d.png", alt_text: "https://x.com/d.png" },
    ]);
  });

  test("image mid-paragraph is extracted preserving order", () => {
    expect(convert("before ![pic](https://x.com/p.png) after")).toEqual([
      {
        type: "rich_text",
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: "before " }] }],
      },
      { type: "image", image_url: "https://x.com/p.png", alt_text: "pic" },
      {
        type: "rich_text",
        elements: [{ type: "rich_text_section", elements: [{ type: "text", text: " after" }] }],
      },
    ]);
  });

  test("link mode keeps images inline as links", () => {
    expect(convert("see ![pic](https://x.com/p.png)", { images: "link" })).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [
              { type: "text", text: "see " },
              { type: "link", url: "https://x.com/p.png", text: "pic" },
            ],
          },
        ],
      },
    ]);
  });

  test("image wrapped in link keeps the outer link url", () => {
    expect(convert("[![badge](https://img.shields.io/b.svg)](https://ci.example.com)")).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [{ type: "link", url: "https://ci.example.com", text: "badge" }],
          },
        ],
      },
    ]);
  });
});

describe("fallbacks", () => {
  test("block html degrades to plain text", () => {
    expect(convert("<div>raw</div>")).toEqual([
      {
        type: "rich_text",
        elements: [
          { type: "rich_text_section", elements: [{ type: "text", text: "<div>raw</div>" }] },
        ],
      },
    ]);
  });

  test("empty input yields empty blocks", () => {
    expect(convert("")).toEqual([]);
    expect(convert("   \n\n  ")).toEqual([]);
  });

  test("link definitions produce no output", () => {
    const blocks = convert("[ref]\n\n[ref]: https://x.com");
    expect(blocks).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [{ type: "text", text: "ref" }],
          },
        ],
      },
    ]);
  });
});
