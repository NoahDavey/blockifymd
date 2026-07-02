import type { BlockifyOptions, ResolvedOptions } from "./types.js";

export const DEFAULT_OPTIONS: ResolvedOptions = {
  images: "image-block",
  blockLimit: "error",
  mentions: true,
  emoji: true,
};

export function resolveOptions(options?: BlockifyOptions): ResolvedOptions {
  return { ...DEFAULT_OPTIONS, ...options };
}
