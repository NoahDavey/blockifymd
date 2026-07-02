/**
 * Slack Block Kit output types — the subset blockifymd emits.
 * Field shapes follow https://docs.slack.dev/reference/block-kit/blocks
 * (including the March 2026 rich text expansion: preformatted `language`,
 * header `level`, and the `table` block).
 */

// ---------------------------------------------------------------------------
// Rich text inline elements
// ---------------------------------------------------------------------------

export interface TextStyle {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
}

export interface TextElement {
  type: "text";
  text: string;
  style?: TextStyle;
}

export interface LinkElement {
  type: "link";
  url: string;
  text?: string;
  style?: TextStyle;
}

export interface EmojiElement {
  type: "emoji";
  name: string;
}

export interface UserElement {
  type: "user";
  user_id: string;
}

export interface ChannelElement {
  type: "channel";
  channel_id: string;
}

export interface UsergroupElement {
  type: "usergroup";
  usergroup_id: string;
}

export interface BroadcastElement {
  type: "broadcast";
  range: "here" | "channel" | "everyone";
}

export type RichTextElement =
  | TextElement
  | LinkElement
  | EmojiElement
  | UserElement
  | ChannelElement
  | UsergroupElement
  | BroadcastElement;

// ---------------------------------------------------------------------------
// Rich text sub-blocks
// ---------------------------------------------------------------------------

export interface RichTextSection {
  type: "rich_text_section";
  elements: RichTextElement[];
}

export interface RichTextList {
  type: "rich_text_list";
  style: "bullet" | "ordered";
  elements: RichTextSection[];
  indent?: number;
  offset?: number;
  border?: 0 | 1;
}

export interface RichTextPreformatted {
  type: "rich_text_preformatted";
  elements: RichTextElement[];
  language?: string;
  border?: 0 | 1;
}

export interface RichTextQuote {
  type: "rich_text_quote";
  elements: RichTextElement[];
  border?: 0 | 1;
}

export type RichTextSubElement =
  | RichTextSection
  | RichTextList
  | RichTextPreformatted
  | RichTextQuote;

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

export interface RichTextBlock {
  type: "rich_text";
  elements: RichTextSubElement[];
}

export interface PlainTextObject {
  type: "plain_text";
  text: string;
  emoji?: boolean;
}

export interface HeaderBlock {
  type: "header";
  text: PlainTextObject;
  /** H1–H4. Markdown h5/h6 clamp to 4. */
  level?: 1 | 2 | 3 | 4;
}

export interface DividerBlock {
  type: "divider";
}

export interface ImageBlock {
  type: "image";
  image_url: string;
  alt_text: string;
  title?: PlainTextObject;
}

export interface TableRawTextCell {
  type: "raw_text";
  text: string;
}

export interface TableRichTextCell {
  type: "rich_text";
  elements: RichTextSubElement[];
}

export type TableCell = TableRawTextCell | TableRichTextCell;

export interface TableColumnSettings {
  align?: "left" | "center" | "right";
  is_wrapped?: boolean;
}

export interface TableBlock {
  type: "table";
  rows: TableCell[][];
  column_settings?: TableColumnSettings[];
}

export type Block = RichTextBlock | HeaderBlock | DividerBlock | ImageBlock | TableBlock;

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface BlockifyOptions {
  /** How to render `![alt](url)`. Default: "image-block". */
  images?: "image-block" | "link";
  /** Strategy when output exceeds Slack's 50-blocks-per-message cap. Default: "error". */
  blockLimit?: "error" | "truncate" | "split";
  /** Parse `<@U…>`, `<#C…>`, `@here`/`@channel`/`@everyone` into mention elements. Default: true. */
  mentions?: boolean;
  /** Parse `:shortcode:` into emoji elements. Default: true. */
  emoji?: boolean;
}

export type ResolvedOptions = Required<BlockifyOptions>;
