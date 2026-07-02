"""Block-level conversion tests, ported from tests/walker.test.ts and
table.test.ts edge cases not covered by the shared fixtures."""

import pytest

from blockifymd import markdown_to_blocks


class TestParagraphs:
    def test_consecutive_paragraphs_fold(self):
        assert markdown_to_blocks("one\n\ntwo") == [
            {
                "type": "rich_text",
                "elements": [
                    {
                        "type": "rich_text_section",
                        "elements": [{"type": "text", "text": "one\n\ntwo"}],
                    }
                ],
            }
        ]

    def test_styled_paragraphs_keep_boundaries(self):
        assert markdown_to_blocks("one\n\n**two**")[0]["elements"][0]["elements"] == [
            {"type": "text", "text": "one\n\n"},
            {"type": "text", "text": "two", "style": {"bold": True}},
        ]


class TestHeadings:
    def test_levels_clamp(self):
        for depth, level in [(1, 1), (4, 4), (5, 4), (6, 4)]:
            [block] = markdown_to_blocks(f"{'#' * depth} T")
            assert block == {
                "type": "header",
                "text": {"type": "plain_text", "text": "T"},
                "level": level,
            }

    def test_styling_flattened(self):
        [block] = markdown_to_blocks("## Hi **there** `code`")
        assert block["text"]["text"] == "Hi there code"

    def test_truncation(self):
        [block] = markdown_to_blocks(f"# {'x' * 200}")
        assert len(block["text"]["text"]) == 150
        assert block["text"]["text"].endswith("…")

    def test_empty_heading_gets_space(self):
        # Slack's plain_text requires >=1 char.
        [block] = markdown_to_blocks("#")
        assert block == {
            "type": "header",
            "text": {"type": "plain_text", "text": " "},
            "level": 1,
        }

    def test_interrupts_run(self):
        blocks = markdown_to_blocks("before\n\n# Title\n\nafter")
        assert [b["type"] for b in blocks] == ["rich_text", "header", "rich_text"]


class TestCode:
    def test_language(self):
        [block] = markdown_to_blocks('```json\n{"a": 1}\n```')
        assert block["elements"][0] == {
            "type": "rich_text_preformatted",
            "elements": [{"type": "text", "text": '{"a": 1}'}],
            "language": "json",
        }

    def test_no_language(self):
        [block] = markdown_to_blocks("```\nplain\n```")
        assert block["elements"][0] == {
            "type": "rich_text_preformatted",
            "elements": [{"type": "text", "text": "plain"}],
        }

    def test_never_tokenized(self):
        [block] = markdown_to_blocks("```\n:rocket: <@U012ABCDEF>\n```")
        assert block["elements"][0]["elements"] == [
            {"type": "text", "text": ":rocket: <@U012ABCDEF>"}
        ]

    def test_empty_fence_gets_space(self):
        # Slack rejects empty text elements.
        [block] = markdown_to_blocks("```\n```")
        assert block["elements"][0]["elements"] == [{"type": "text", "text": " "}]


class TestQuotesAndLists:
    def test_multi_paragraph_quote(self):
        [block] = markdown_to_blocks("> line one\n>\n> line two")
        assert block["elements"][0] == {
            "type": "rich_text_quote",
            "elements": [{"type": "text", "text": "line one\nline two"}],
        }

    def test_ordered_offset(self):
        [block] = markdown_to_blocks("3. three\n4. four")
        assert block["elements"][0]["offset"] == 2

    def test_numbering_resumes_after_nested(self):
        [block] = markdown_to_blocks("1. first\n   - sub\n2. second")
        kinds = [(el["style"], el.get("indent"), el.get("offset")) for el in block["elements"]]
        assert kinds == [("ordered", None, None), ("bullet", 1, None), ("ordered", None, 1)]

    def test_task_glyphs(self):
        [block] = markdown_to_blocks("- [ ] todo\n- [x] done")
        sections = block["elements"][0]["elements"]
        assert sections[0]["elements"] == [{"type": "text", "text": "☐ todo"}]
        assert sections[1]["elements"] == [{"type": "text", "text": "☑ done"}]


class TestImages:
    def test_image_only_paragraph(self):
        assert markdown_to_blocks("![a diagram](https://x.com/d.png)") == [
            {"type": "image", "image_url": "https://x.com/d.png", "alt_text": "a diagram"}
        ]

    def test_mid_paragraph_extraction_order(self):
        blocks = markdown_to_blocks("before ![pic](https://x.com/p.png) after")
        assert [b["type"] for b in blocks] == ["rich_text", "image", "rich_text"]
        assert blocks[0]["elements"][0]["elements"] == [{"type": "text", "text": "before "}]
        assert blocks[2]["elements"][0]["elements"] == [{"type": "text", "text": " after"}]


class TestTables:
    def test_empty_cell_gets_space(self):
        # Slack's raw_text requires >=1 char; empty cells become a single space.
        [block] = markdown_to_blocks("| a | b |\n| --- | --- |\n| 1 | |")
        assert block["rows"][1] == [
            {"type": "raw_text", "text": "1"},
            {"type": "raw_text", "text": " "},
        ]

    def test_row_cap(self):
        header = "| n |\n| --- |\n"
        body = "\n".join(f"| {i} |" for i in range(120))
        [block] = markdown_to_blocks(header + body)
        assert len(block["rows"]) == 100

    def test_column_cap(self):
        cells = [f"c{i}" for i in range(25)]
        md = (
            f"| {' | '.join(cells)} |\n"
            f"| {' | '.join('---' for _ in cells)} |\n"
            f"| {' | '.join(str(i) for i in range(25))} |"
        )
        [block] = markdown_to_blocks(md)
        assert all(len(row) == 20 for row in block["rows"])

    def test_oversize_degrades(self):
        big = "x" * 600
        body = "\n".join(f"| {big} |" for _ in range(20))
        [block] = markdown_to_blocks(f"| big |\n| --- |\n{body}")
        assert block["type"] == "rich_text"
        assert block["elements"][0]["type"] == "rich_text_preformatted"


class TestFallbacks:
    def test_html_block(self):
        [block] = markdown_to_blocks("<div>raw</div>")
        assert block["elements"][0]["elements"] == [{"type": "text", "text": "<div>raw</div>"}]

    def test_empty_input(self):
        assert markdown_to_blocks("") == []
        assert markdown_to_blocks("   \n\n  ") == []

    @pytest.mark.parametrize(
        "nasty",
        [
            "",
            " ",
            "****",
            "``",
            "[](",
            "![](",
            "<<<>>>",
            "| | |",
            "> > > deep",
            "*a **b `c ~~d",
            "1.",
            "- ",
            "#",
            "[a]: https://x.com",
            "```\nunclosed fence",
            "@here@channel@everyone",
            "<@U> <#C> <!subteam^S>",
            ":not an emoji: ::",
            "&#x1F600;" * 500,
        ],
    )
    def test_nasty_inputs_never_raise(self, nasty):
        assert isinstance(markdown_to_blocks(nasty, block_limit="split"), list)
        assert markdown_to_rich_text_ok(nasty)


def markdown_to_rich_text_ok(markdown: str) -> bool:
    from blockifymd import markdown_to_rich_text

    return markdown_to_rich_text(markdown)["type"] == "rich_text"
