import type { Image, List, PhrasingContent, Root, RootContent } from "mdast";
import { toString as mdastToString } from "mdast-util-to-string";
import { convertInline, mergeAdjacentText } from "./inline.js";
import { convertTable } from "./table.js";
import type {
  Block,
  HeaderBlock,
  ImageBlock,
  ResolvedOptions,
  RichTextElement,
  RichTextList,
  RichTextPreformatted,
  RichTextSection,
  RichTextSubElement,
  TextElement,
} from "./types.js";

const HEADER_MAX_CHARS = 150;

/**
 * Convert an mdast document into Slack Block Kit blocks.
 *
 * Consecutive rich-text-shaped nodes (paragraphs, lists, quotes, code) merge
 * into a single rich_text block; headings, dividers, images, and tables
 * interrupt the run and emit their own top-level block. Adjacent paragraphs
 * fold into one rich_text_section joined by a blank line, mirroring how
 * Slack's own composer represents paragraph breaks.
 */
export function convertRoot(root: Root, options: ResolvedOptions): Block[] {
  const blocks: Block[] = [];
  let run: RichTextSubElement[] = [];
  let lastWasParagraph = false;

  const flushRun = (): void => {
    if (run.length > 0) {
      blocks.push({ type: "rich_text", elements: run });
      run = [];
    }
    lastWasParagraph = false;
  };

  const pushSub = (element: RichTextSubElement): void => {
    run.push(element);
    lastWasParagraph = false;
  };

  const pushParagraph = (elements: RichTextElement[]): void => {
    if (elements.length === 0) return;
    const previous = run[run.length - 1];
    if (lastWasParagraph && previous?.type === "rich_text_section") {
      previous.elements = mergeAdjacentText([
        ...previous.elements,
        { type: "text", text: "\n\n" },
        ...elements,
      ]);
    } else {
      run.push({ type: "rich_text_section", elements });
    }
    lastWasParagraph = true;
  };

  for (const node of root.children) {
    convertNode(node, options, { blocks, flushRun, pushSub, pushParagraph });
  }
  flushRun();
  return blocks;
}

interface Emit {
  blocks: Block[];
  flushRun: () => void;
  pushSub: (element: RichTextSubElement) => void;
  pushParagraph: (elements: RichTextElement[]) => void;
}

function convertNode(node: RootContent, options: ResolvedOptions, emit: Emit): void {
  switch (node.type) {
    case "paragraph": {
      if (options.images === "image-block") {
        for (const segment of splitImageSegments(node.children)) {
          if (segment.kind === "image") {
            emit.flushRun();
            emit.blocks.push(imageBlock(segment.node));
          } else {
            emit.pushParagraph(convertInline(segment.nodes, options));
          }
        }
      } else {
        emit.pushParagraph(convertInline(node.children, options));
      }
      break;
    }
    case "heading": {
      emit.flushRun();
      emit.blocks.push(headerBlock(mdastToString(node), node.depth));
      break;
    }
    case "code": {
      const element: RichTextPreformatted = {
        type: "rich_text_preformatted",
        // Slack rejects empty text elements; keep a space for empty fences.
        elements: [{ type: "text", text: node.value || " " }],
      };
      if (node.lang) element.language = node.lang;
      emit.pushSub(element);
      break;
    }
    case "blockquote": {
      const elements: RichTextElement[] = [];
      for (const child of node.children) {
        const inner: RichTextElement[] =
          child.type === "paragraph"
            ? convertInline(child.children, options)
            : plainText(mdastToString(child));
        if (inner.length === 0) continue;
        if (elements.length > 0) elements.push({ type: "text", text: "\n" });
        elements.push(...inner);
      }
      emit.pushSub({ type: "rich_text_quote", elements: mergeAdjacentText(elements) });
      break;
    }
    case "list": {
      convertList(node, 0, options, emit.pushSub);
      break;
    }
    case "thematicBreak": {
      emit.flushRun();
      emit.blocks.push({ type: "divider" });
      break;
    }
    case "table": {
      emit.flushRun();
      emit.blocks.push(convertTable(node, options));
      break;
    }
    case "html": {
      emit.pushSub({ type: "rich_text_section", elements: plainText(node.value) });
      break;
    }
    case "definition":
    case "footnoteDefinition": {
      break; // reference targets render nothing themselves
    }
    default: {
      const text = mdastToString(node);
      if (text !== "") {
        emit.pushSub({ type: "rich_text_section", elements: plainText(text) });
      }
      break;
    }
  }
}

export function headerBlock(text: string, depth: number): HeaderBlock {
  const level = Math.min(Math.max(depth, 1), 4) as 1 | 2 | 3 | 4;
  const chars = Array.from(text);
  const truncated =
    chars.length > HEADER_MAX_CHARS ? `${chars.slice(0, HEADER_MAX_CHARS - 1).join("")}…` : text;
  // Slack requires plain_text to be at least 1 character.
  return { type: "header", text: { type: "plain_text", text: truncated || " " }, level };
}

function imageBlock(node: Image): ImageBlock {
  return { type: "image", image_url: node.url, alt_text: node.alt || node.url };
}

type ParagraphSegment = { kind: "text"; nodes: PhrasingContent[] } | { kind: "image"; node: Image };

function splitImageSegments(children: PhrasingContent[]): ParagraphSegment[] {
  const segments: ParagraphSegment[] = [];
  let current: PhrasingContent[] = [];
  for (const child of children) {
    if (child.type === "image") {
      if (current.length > 0) {
        segments.push({ kind: "text", nodes: current });
        current = [];
      }
      segments.push({ kind: "image", node: child });
    } else {
      current.push(child);
    }
  }
  if (current.length > 0) segments.push({ kind: "text", nodes: current });
  return segments;
}

/**
 * Slack flattens nested lists into sibling rich_text_list elements with an
 * `indent`. A nested list splits its parent; ordered parents resume numbering
 * afterwards via `offset`.
 */
function convertList(
  list: List,
  indent: number,
  options: ResolvedOptions,
  pushSub: (element: RichTextSubElement) => void,
): void {
  const style = list.ordered ? "ordered" : "bullet";
  let pending: RichTextSection[] = [];
  let counter = list.start ?? 1;
  let runStart = counter;

  const flush = (): void => {
    if (pending.length === 0) return;
    const element: RichTextList = { type: "rich_text_list", style, elements: pending };
    if (indent > 0) element.indent = indent;
    if (style === "ordered" && runStart > 1) element.offset = runStart - 1;
    pushSub(element);
    pending = [];
  };

  for (const item of list.children) {
    const elements: RichTextElement[] = [];
    if (typeof item.checked === "boolean") {
      elements.push({ type: "text", text: item.checked ? "☑ " : "☐ " });
    }
    const nestedLists: List[] = [];
    let wroteContent = false;
    for (const child of item.children) {
      if (child.type === "list") {
        nestedLists.push(child);
        continue;
      }
      const inner: RichTextElement[] =
        child.type === "paragraph"
          ? convertInline(child.children, options)
          : plainText(mdastToString(child));
      if (inner.length === 0) continue;
      if (wroteContent) elements.push({ type: "text", text: "\n" });
      elements.push(...inner);
      wroteContent = true;
    }
    pending.push({ type: "rich_text_section", elements: mergeAdjacentText(elements) });
    counter += 1;
    if (nestedLists.length > 0) {
      flush();
      for (const nested of nestedLists) {
        convertList(nested, indent + 1, options, pushSub);
      }
      runStart = counter;
    }
  }
  flush();
}

function plainText(text: string): TextElement[] {
  return text === "" ? [] : [{ type: "text", text }];
}
