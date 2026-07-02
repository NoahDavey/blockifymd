import type { TableCell as MdastTableCell, Table } from "mdast";
import { toString as mdastToString } from "mdast-util-to-string";
import { convertInline } from "./inline.js";
import type {
  Block,
  ResolvedOptions,
  TableBlock,
  TableCell,
  TableColumnSettings,
} from "./types.js";

const MAX_ROWS = 100;
const MAX_COLUMNS = 20;
const MAX_TABLE_CHARS = 10_000;

/**
 * GFM table → Slack table block. Rows/columns beyond Slack's caps are
 * dropped; a table whose text exceeds the 10k character cap degrades to a
 * preformatted pipe layout instead of an invalid block.
 */
export function convertTable(table: Table, options: ResolvedOptions): Block {
  const rows: TableCell[][] = table.children
    .slice(0, MAX_ROWS)
    .map((row) => row.children.slice(0, MAX_COLUMNS).map((cell) => convertCell(cell, options)));

  if (totalChars(rows) > MAX_TABLE_CHARS) {
    return degradeToPreformatted(table);
  }

  const block: TableBlock = { type: "table", rows };
  const align = (table.align ?? []).slice(0, MAX_COLUMNS);
  if (align.some((value) => value !== null && value !== undefined)) {
    block.column_settings = align.map(
      (value): TableColumnSettings => (value ? { align: value } : {}),
    );
  }
  return block;
}

function convertCell(cell: MdastTableCell, options: ResolvedOptions): TableCell {
  const elements = convertInline(cell.children, options);
  // Slack requires raw_text to be at least 1 character; a single space is the
  // closest valid representation of an empty cell.
  if (elements.length === 0) return { type: "raw_text", text: " " };
  const [only] = elements;
  if (elements.length === 1 && only?.type === "text" && only.style === undefined) {
    return { type: "raw_text", text: only.text || " " };
  }
  return {
    type: "rich_text",
    elements: [{ type: "rich_text_section", elements }],
  };
}

function totalChars(rows: TableCell[][]): number {
  let count = 0;
  for (const row of rows) {
    for (const cell of row) {
      if (cell.type === "raw_text") {
        count += cell.text.length;
        continue;
      }
      for (const sub of cell.elements) {
        if ("elements" in sub) {
          for (const element of sub.elements) {
            if ("text" in element && typeof element.text === "string") {
              count += element.text.length;
            }
          }
        }
      }
    }
  }
  return count;
}

function degradeToPreformatted(table: Table): Block {
  const text = table.children
    .map((row) => row.children.map((cell) => mdastToString(cell)).join(" | "))
    .join("\n");
  return {
    type: "rich_text",
    elements: [{ type: "rich_text_preformatted", elements: [{ type: "text", text }] }],
  };
}
