"""Inline conversion tests, ported from tests/inline.test.ts."""

from blockifymd import markdown_to_blocks


def section_elements(markdown: str, **options) -> list[dict]:
    blocks = markdown_to_blocks(markdown, **options)
    assert blocks[0]["type"] == "rich_text"
    section = blocks[0]["elements"][0]
    assert section["type"] == "rich_text_section"
    return section["elements"]


class TestStyles:
    def test_plain_text(self):
        assert section_elements("hello world") == [{"type": "text", "text": "hello world"}]

    def test_bold(self):
        assert section_elements("**bold**") == [
            {"type": "text", "text": "bold", "style": {"bold": True}}
        ]

    def test_italic(self):
        assert section_elements("*italic*") == [
            {"type": "text", "text": "italic", "style": {"italic": True}}
        ]

    def test_strike(self):
        assert section_elements("~~gone~~") == [
            {"type": "text", "text": "gone", "style": {"strike": True}}
        ]

    def test_inline_code(self):
        assert section_elements("`code`") == [
            {"type": "text", "text": "code", "style": {"code": True}}
        ]

    def test_nested_styles_merge(self):
        assert section_elements("**bold *both***") == [
            {"type": "text", "text": "bold ", "style": {"bold": True}},
            {"type": "text", "text": "both", "style": {"bold": True, "italic": True}},
        ]

    def test_bold_code(self):
        assert section_elements("**a `b`**") == [
            {"type": "text", "text": "a ", "style": {"bold": True}},
            {"type": "text", "text": "b", "style": {"bold": True, "code": True}},
        ]

    def test_mixed_sequence(self):
        assert section_elements("a **b** c") == [
            {"type": "text", "text": "a "},
            {"type": "text", "text": "b", "style": {"bold": True}},
            {"type": "text", "text": " c"},
        ]

    def test_hard_break(self):
        assert section_elements("a  \nb") == [{"type": "text", "text": "a\nb"}]


class TestLinks:
    def test_simple_link(self):
        assert section_elements("[Slack](https://slack.com)") == [
            {"type": "link", "url": "https://slack.com", "text": "Slack"}
        ]

    def test_autolink(self):
        assert section_elements("https://slack.com") == [
            {"type": "link", "url": "https://slack.com", "text": "https://slack.com"}
        ]

    def test_styled_link(self):
        assert section_elements("[**bold link**](https://x.com)") == [
            {"type": "link", "url": "https://x.com", "text": "bold link", "style": {"bold": True}}
        ]

    def test_mixed_style_link_splits(self):
        assert section_elements("[a **b**](https://x.com)") == [
            {"type": "link", "url": "https://x.com", "text": "a "},
            {"type": "link", "url": "https://x.com", "text": "b", "style": {"bold": True}},
        ]

    def test_email_becomes_mailto_not_broadcast(self):
        assert section_elements("mail me@here.com ok") == [
            {"type": "text", "text": "mail "},
            {"type": "link", "url": "mailto:me@here.com", "text": "me@here.com"},
            {"type": "text", "text": " ok"},
        ]

    def test_badge_image_in_link_keeps_outer_url(self):
        assert section_elements(
            "[![badge](https://img.shields.io/b.svg)](https://ci.example.com)",
        ) == [{"type": "link", "url": "https://ci.example.com", "text": "badge"}]


class TestMentions:
    def test_user(self):
        assert section_elements("hi <@U012ABCDEF>") == [
            {"type": "text", "text": "hi "},
            {"type": "user", "user_id": "U012ABCDEF"},
        ]

    def test_channel(self):
        assert section_elements("see <#C012ABCDEF>") == [
            {"type": "text", "text": "see "},
            {"type": "channel", "channel_id": "C012ABCDEF"},
        ]

    def test_usergroup(self):
        assert section_elements("cc <!subteam^S012ABCDEF>") == [
            {"type": "text", "text": "cc "},
            {"type": "usergroup", "usergroup_id": "S012ABCDEF"},
        ]

    def test_here_broadcast(self):
        assert section_elements("@here deploy done") == [
            {"type": "broadcast", "range": "here"},
            {"type": "text", "text": " deploy done"},
        ]

    def test_channel_broadcast_mid_sentence(self):
        assert section_elements("ping @channel now") == [
            {"type": "text", "text": "ping "},
            {"type": "broadcast", "range": "channel"},
            {"type": "text", "text": " now"},
        ]

    def test_domain_like_text_not_broadcast(self):
        assert section_elements("domain is @here.com ok", emoji=False) == [
            {"type": "text", "text": "domain is @here.com ok"}
        ]

    def test_mentions_disabled(self):
        assert section_elements("hi <@U012ABCDEF>", mentions=False) == [
            {"type": "text", "text": "hi <@U012ABCDEF>"}
        ]

    def test_mention_inside_bold(self):
        assert section_elements("**hi <@U012ABCDEF>**") == [
            {"type": "text", "text": "hi ", "style": {"bold": True}},
            {"type": "user", "user_id": "U012ABCDEF"},
        ]


class TestEmoji:
    def test_shortcode(self):
        assert section_elements("ship it :rocket:") == [
            {"type": "text", "text": "ship it "},
            {"type": "emoji", "name": "rocket"},
        ]

    def test_disabled(self):
        assert section_elements("ship it :rocket:", emoji=False) == [
            {"type": "text", "text": "ship it :rocket:"}
        ]

    def test_plain_colons_untouched(self):
        assert section_elements("ratio 1:2 and 3:4x") == [
            {"type": "text", "text": "ratio 1:2 and 3:4x"}
        ]


class TestInlineImages:
    def test_mixed_image_link_mode(self):
        assert section_elements("see ![diagram](https://x.com/d.png) here", images="link") == [
            {"type": "text", "text": "see "},
            {"type": "link", "url": "https://x.com/d.png", "text": "diagram"},
            {"type": "text", "text": " here"},
        ]

    def test_image_without_alt_uses_url(self):
        assert section_elements("![](https://x.com/d.png) x", images="link") == [
            {"type": "link", "url": "https://x.com/d.png", "text": "https://x.com/d.png"},
            {"type": "text", "text": " x"},
        ]
