import type { Block, ResolvedOptions } from "./types.js";

/** Slack rejects messages with more than 50 blocks. */
export const MAX_BLOCKS_PER_MESSAGE = 50;

export class BlockLimitError extends Error {
  readonly blockCount: number;

  constructor(blockCount: number) {
    super(
      `Markdown converted to ${blockCount} blocks, exceeding Slack's limit of ` +
        `${MAX_BLOCKS_PER_MESSAGE} per message. Pass blockLimit: "truncate" or use ` +
        "markdownToMessages() to split across messages.",
    );
    this.name = "BlockLimitError";
    this.blockCount = blockCount;
  }
}

export function enforceBlockLimit(
  blocks: Block[],
  strategy: ResolvedOptions["blockLimit"],
): Block[] {
  if (blocks.length <= MAX_BLOCKS_PER_MESSAGE) return blocks;
  switch (strategy) {
    case "error":
      throw new BlockLimitError(blocks.length);
    case "truncate": {
      const kept = blocks.slice(0, MAX_BLOCKS_PER_MESSAGE - 1);
      const dropped = blocks.length - kept.length;
      kept.push(truncationMarker(dropped));
      return kept;
    }
    case "split":
      // Splitting produces multiple messages, which markdownToBlocks cannot
      // return — markdownToMessages() owns that. Here it means "don't enforce".
      return blocks;
  }
}

export function splitBlocks(blocks: Block[], maxPerChunk = MAX_BLOCKS_PER_MESSAGE): Block[][] {
  const chunks: Block[][] = [];
  for (let i = 0; i < blocks.length; i += maxPerChunk) {
    chunks.push(blocks.slice(i, i + maxPerChunk));
  }
  return chunks;
}

function truncationMarker(droppedCount: number): Block {
  return {
    type: "rich_text",
    elements: [
      {
        type: "rich_text_section",
        elements: [
          {
            type: "text",
            text: `… output truncated (${droppedCount} more blocks)`,
            style: { italic: true },
          },
        ],
      },
    ],
  };
}
