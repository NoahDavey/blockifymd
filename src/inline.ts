import type { PhrasingContent } from "mdast";
import { toString as mdastToString } from "mdast-util-to-string";
import type { ResolvedOptions, RichTextElement, TextStyle } from "./types.js";

/**
 * Convert mdast phrasing content into Slack rich text elements.
 *
 * Styles accumulate down the tree (bold containing italic emits both flags).
 * Inside links, text becomes `link` elements carrying the accumulated style;
 * mention/emoji tokenization is skipped there since link text is display-only.
 */
export function convertInline(
  nodes: PhrasingContent[],
  options: ResolvedOptions,
): RichTextElement[] {
  const out: RichTextElement[] = [];
  walk(nodes, {}, undefined, out, options);
  return mergeAdjacentText(out);
}

function walk(
  nodes: PhrasingContent[],
  style: TextStyle,
  linkUrl: string | undefined,
  out: RichTextElement[],
  options: ResolvedOptions,
): void {
  for (const node of nodes) {
    switch (node.type) {
      case "text":
        emitText(node.value, style, linkUrl, out, options);
        break;
      case "strong":
        walk(node.children, { ...style, bold: true }, linkUrl, out, options);
        break;
      case "emphasis":
        walk(node.children, { ...style, italic: true }, linkUrl, out, options);
        break;
      case "delete":
        walk(node.children, { ...style, strike: true }, linkUrl, out, options);
        break;
      case "inlineCode":
        pushText(node.value, { ...style, code: true }, linkUrl, out);
        break;
      case "link":
        walk(node.children, style, node.url, out, options);
        break;
      case "image":
        // Inside a link (badge pattern), keep the outer destination.
        pushLink(linkUrl ?? node.url, node.alt || node.url, style, out);
        break;
      case "break":
        emitText("\n", style, linkUrl, out, options);
        break;
      case "html":
        emitText(node.value, style, linkUrl, out, options);
        break;
      default:
        // linkReference, imageReference, footnoteReference, etc. — degrade to
        // their readable text content rather than throwing.
        emitText(mdastToString(node), style, linkUrl, out, options);
        break;
    }
  }
}

// Matches, in order: <@U…> user, <#C…> channel, <!subteam^S…> usergroup,
// <!here> style broadcasts, bare @here/@channel/@everyone, :emoji:.
const TOKEN_RE =
  /<@([UW][A-Z0-9]{2,})(?:\|[^>]*)?>|<#(C[A-Z0-9]{2,})(?:\|[^>]*)?>|<!subteam\^(S[A-Z0-9]{2,})(?:\|[^>]*)?>|<!(here|channel|everyone)>|(?<![\w.@])@(here|channel|everyone)\b(?!\.\w)|:([a-zA-Z0-9_+-]+):/g;

function emitText(
  value: string,
  style: TextStyle,
  linkUrl: string | undefined,
  out: RichTextElement[],
  options: ResolvedOptions,
): void {
  if (value === "") return;
  if (linkUrl !== undefined) {
    // Link text is display-only; never tokenize it.
    pushLink(linkUrl, value, style, out);
    return;
  }
  if (!options.mentions && !options.emoji) {
    pushText(value, style, undefined, out);
    return;
  }

  TOKEN_RE.lastIndex = 0;
  let cursor = 0;
  for (let match = TOKEN_RE.exec(value); match !== null; match = TOKEN_RE.exec(value)) {
    const [raw, user, channel, usergroup, bangBroadcast, atBroadcast, emoji] = match;
    const isMention = user ?? channel ?? usergroup ?? bangBroadcast ?? atBroadcast;
    if ((isMention && !options.mentions) || (emoji && !options.emoji)) {
      continue; // leave the raw text in place
    }
    if (match.index > cursor) {
      pushText(value.slice(cursor, match.index), style, undefined, out);
    }
    if (user) out.push({ type: "user", user_id: user });
    else if (channel) out.push({ type: "channel", channel_id: channel });
    else if (usergroup) out.push({ type: "usergroup", usergroup_id: usergroup });
    else if (bangBroadcast || atBroadcast) {
      out.push({
        type: "broadcast",
        range: (bangBroadcast ?? atBroadcast) as "here" | "channel" | "everyone",
      });
    } else if (emoji) out.push({ type: "emoji", name: emoji });
    cursor = match.index + raw.length;
  }
  if (cursor < value.length) {
    pushText(value.slice(cursor), style, undefined, out);
  }
}

function pushText(
  text: string,
  style: TextStyle,
  linkUrl: string | undefined,
  out: RichTextElement[],
): void {
  if (text === "") return;
  if (linkUrl !== undefined) {
    pushLink(linkUrl, text, style, out);
    return;
  }
  const normalized = normalizeStyle(style);
  out.push(normalized ? { type: "text", text, style: normalized } : { type: "text", text });
}

function pushLink(url: string, text: string, style: TextStyle, out: RichTextElement[]): void {
  const normalized = normalizeStyle(style);
  out.push(
    normalized ? { type: "link", url, text, style: normalized } : { type: "link", url, text },
  );
}

function normalizeStyle(style: TextStyle): TextStyle | undefined {
  const normalized: TextStyle = {};
  if (style.bold) normalized.bold = true;
  if (style.italic) normalized.italic = true;
  if (style.strike) normalized.strike = true;
  if (style.code) normalized.code = true;
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function sameStyle(a: TextStyle | undefined, b: TextStyle | undefined): boolean {
  return (
    (a?.bold ?? false) === (b?.bold ?? false) &&
    (a?.italic ?? false) === (b?.italic ?? false) &&
    (a?.strike ?? false) === (b?.strike ?? false) &&
    (a?.code ?? false) === (b?.code ?? false)
  );
}

export function mergeAdjacentText(elements: RichTextElement[]): RichTextElement[] {
  const merged: RichTextElement[] = [];
  for (const element of elements) {
    const previous = merged[merged.length - 1];
    if (
      element.type === "text" &&
      previous?.type === "text" &&
      sameStyle(previous.style, element.style)
    ) {
      previous.text += element.text;
      continue;
    }
    merged.push(element);
  }
  return merged;
}
