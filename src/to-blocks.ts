import type { Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { enforceBlockLimit, splitBlocks } from "./limits.js";
import { resolveOptions } from "./options.js";
import type { Block, BlockifyOptions, RichTextBlock } from "./types.js";
import { convertRoot } from "./walker.js";

const processor = unified().use(remarkParse).use(remarkGfm);

function parse(markdown: string): Root {
  return processor.parse(markdown) as Root;
}

/**
 * Convert GitHub-Flavored Markdown into a Slack Block Kit blocks array,
 * ready for `chat.postMessage({ blocks })`.
 */
export function markdownToBlocks(markdown: string, options?: BlockifyOptions): Block[] {
  const resolved = resolveOptions(options);
  const blocks = convertRoot(parse(markdown), resolved);
  return enforceBlockLimit(blocks, resolved.blockLimit);
}

/**
 * Convert Markdown into one or more ≤50-block messages, split at top-level
 * block boundaries. Use when the input may exceed Slack's per-message cap.
 */
export function markdownToMessages(markdown: string, options?: BlockifyOptions): Block[][] {
  const resolved = resolveOptions(options);
  return splitBlocks(convertRoot(parse(markdown), resolved));
}

/**
 * Convert Markdown into a single rich_text block. Constructs that need their
 * own top-level block degrade: headings render as bold text, dividers as
 * horizontal-rule text, tables as preformatted pipe layout, images as links.
 */
export function markdownToRichText(markdown: string, options?: BlockifyOptions): RichTextBlock {
  const resolved = resolveOptions({ ...options, images: "link" });
  const blocks = convertRoot(parse(markdown), resolved);
  const elements = blocks.flatMap((block) => {
    switch (block.type) {
      case "rich_text":
        return block.elements;
      case "header":
        return [
          {
            type: "rich_text_section" as const,
            elements: [{ type: "text" as const, text: block.text.text, style: { bold: true } }],
          },
        ];
      case "divider":
        return [
          {
            type: "rich_text_section" as const,
            elements: [{ type: "text" as const, text: "───" }],
          },
        ];
      case "image":
        return [
          {
            type: "rich_text_section" as const,
            elements: [{ type: "link" as const, url: block.image_url, text: block.alt_text }],
          },
        ];
      case "table":
        return [
          {
            type: "rich_text_preformatted" as const,
            elements: [{ type: "text" as const, text: tableToText(block) }],
          },
        ];
    }
  });
  return { type: "rich_text", elements };
}

function tableToText(block: Extract<Block, { type: "table" }>): string {
  return block.rows
    .map((row) =>
      row
        .map((cell) => {
          if (cell.type === "raw_text") return cell.text;
          return cell.elements
            .flatMap((sub) => (sub.type === "rich_text_section" ? sub.elements : []))
            .map((element) =>
              "text" in element && typeof element.text === "string" ? element.text : "",
            )
            .join("");
        })
        .join(" | "),
    )
    .join("\n");
}
