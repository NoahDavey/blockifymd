import { describe, expect, test } from "bun:test";
import type { Paragraph, PhrasingContent, Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { convertInline } from "../src/inline.js";
import { resolveOptions } from "../src/options.js";
import type { RichTextElement } from "../src/types.js";

const parser = unified().use(remarkParse).use(remarkGfm);

function inlineNodes(markdown: string): PhrasingContent[] {
  const root = parser.parse(markdown) as Root;
  const paragraph = root.children[0] as Paragraph;
  return paragraph.children;
}

function convert(
  markdown: string,
  options?: Parameters<typeof resolveOptions>[0],
): RichTextElement[] {
  return convertInline(inlineNodes(markdown), resolveOptions(options));
}

describe("plain text and styles", () => {
  test("plain text", () => {
    expect(convert("hello world")).toEqual([{ type: "text", text: "hello world" }]);
  });

  test("bold", () => {
    expect(convert("**bold**")).toEqual([{ type: "text", text: "bold", style: { bold: true } }]);
  });

  test("italic", () => {
    expect(convert("*italic*")).toEqual([
      { type: "text", text: "italic", style: { italic: true } },
    ]);
  });

  test("strikethrough", () => {
    expect(convert("~~gone~~")).toEqual([{ type: "text", text: "gone", style: { strike: true } }]);
  });

  test("inline code", () => {
    expect(convert("`code`")).toEqual([{ type: "text", text: "code", style: { code: true } }]);
  });

  test("bold containing italic merges styles", () => {
    expect(convert("**bold *both***")).toEqual([
      { type: "text", text: "bold ", style: { bold: true } },
      { type: "text", text: "both", style: { bold: true, italic: true } },
    ]);
  });

  test("bold containing code merges styles", () => {
    expect(convert("**a `b`**")).toEqual([
      { type: "text", text: "a ", style: { bold: true } },
      { type: "text", text: "b", style: { bold: true, code: true } },
    ]);
  });

  test("mixed sequence", () => {
    expect(convert("a **b** c")).toEqual([
      { type: "text", text: "a " },
      { type: "text", text: "b", style: { bold: true } },
      { type: "text", text: " c" },
    ]);
  });

  test("hard break becomes newline", () => {
    expect(convert("a  \nb")).toEqual([{ type: "text", text: "a\nb" }]);
  });
});

describe("links", () => {
  test("simple link", () => {
    expect(convert("[Slack](https://slack.com)")).toEqual([
      { type: "link", url: "https://slack.com", text: "Slack" },
    ]);
  });

  test("autolink", () => {
    expect(convert("https://slack.com")).toEqual([
      { type: "link", url: "https://slack.com", text: "https://slack.com" },
    ]);
  });

  test("link with bold text carries style", () => {
    expect(convert("[**bold link**](https://x.com)")).toEqual([
      { type: "link", url: "https://x.com", text: "bold link", style: { bold: true } },
    ]);
  });

  test("link with mixed styling splits into styled link elements", () => {
    expect(convert("[a **b**](https://x.com)")).toEqual([
      { type: "link", url: "https://x.com", text: "a " },
      { type: "link", url: "https://x.com", text: "b", style: { bold: true } },
    ]);
  });
});

describe("mentions", () => {
  test("user mention", () => {
    expect(convert("hi <@U012ABCDEF>")).toEqual([
      { type: "text", text: "hi " },
      { type: "user", user_id: "U012ABCDEF" },
    ]);
  });

  test("channel mention", () => {
    expect(convert("see <#C012ABCDEF>")).toEqual([
      { type: "text", text: "see " },
      { type: "channel", channel_id: "C012ABCDEF" },
    ]);
  });

  test("usergroup mention", () => {
    expect(convert("cc <!subteam^S012ABCDEF>")).toEqual([
      { type: "text", text: "cc " },
      { type: "usergroup", usergroup_id: "S012ABCDEF" },
    ]);
  });

  test("at-here broadcast", () => {
    expect(convert("@here deploy done")).toEqual([
      { type: "broadcast", range: "here" },
      { type: "text", text: " deploy done" },
    ]);
  });

  test("at-channel mid-sentence", () => {
    expect(convert("ping @channel now")).toEqual([
      { type: "text", text: "ping " },
      { type: "broadcast", range: "channel" },
      { type: "text", text: " now" },
    ]);
  });

  test("email addresses become mailto links, not broadcasts", () => {
    // GFM autolinks the email; the @here inside it must not become a broadcast.
    expect(convert("mail me@here.com ok")).toEqual([
      { type: "text", text: "mail " },
      { type: "link", url: "mailto:me@here.com", text: "me@here.com" },
      { type: "text", text: " ok" },
    ]);
  });

  test("plain @here.com style text is not a broadcast", () => {
    expect(convert("domain is @here.com ok", { emoji: false })).toEqual([
      { type: "text", text: "domain is @here.com ok" },
    ]);
  });

  test("mentions disabled leaves literal text", () => {
    expect(convert("hi <@U012ABCDEF>", { mentions: false })).toEqual([
      { type: "text", text: "hi <@U012ABCDEF>" },
    ]);
  });

  test("mention inside bold keeps surrounding styles on text", () => {
    expect(convert("**hi <@U012ABCDEF>**")).toEqual([
      { type: "text", text: "hi ", style: { bold: true } },
      { type: "user", user_id: "U012ABCDEF" },
    ]);
  });
});

describe("emoji", () => {
  test("shortcode becomes emoji element", () => {
    expect(convert("ship it :rocket:")).toEqual([
      { type: "text", text: "ship it " },
      { type: "emoji", name: "rocket" },
    ]);
  });

  test("emoji disabled leaves literal text", () => {
    expect(convert("ship it :rocket:", { emoji: false })).toEqual([
      { type: "text", text: "ship it :rocket:" },
    ]);
  });

  test("plain colons untouched", () => {
    expect(convert("ratio 1:2 and 3:4x")).toEqual([{ type: "text", text: "ratio 1:2 and 3:4x" }]);
  });
});

describe("inline images", () => {
  test("inline image mixed with text degrades to link", () => {
    expect(convert("see ![diagram](https://x.com/d.png) here")).toEqual([
      { type: "text", text: "see " },
      { type: "link", url: "https://x.com/d.png", text: "diagram" },
      { type: "text", text: " here" },
    ]);
  });

  test("image without alt uses url as text", () => {
    expect(convert("![](https://x.com/d.png)")).toEqual([
      { type: "link", url: "https://x.com/d.png", text: "https://x.com/d.png" },
    ]);
  });
});
