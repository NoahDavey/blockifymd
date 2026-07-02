from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ResolvedOptions:
    images: str = "image-block"  # "image-block" | "link"
    block_limit: str = "error"  # "error" | "truncate" | "split"
    mentions: bool = True
    emoji: bool = True


def resolve_options(
    *,
    images: str = "image-block",
    block_limit: str = "error",
    mentions: bool = True,
    emoji: bool = True,
) -> ResolvedOptions:
    return ResolvedOptions(images=images, block_limit=block_limit, mentions=mentions, emoji=emoji)
