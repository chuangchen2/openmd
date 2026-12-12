use crate::markdown::extract_front_matter;
use pulldown_cmark::{Event, Options, Parser, Tag};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DocumentStats {
    pub words: usize,
    pub cjk_chars: usize,
    pub non_cjk_words: usize,
    pub chars_with_spaces: usize,
    pub chars_without_spaces: usize,
    pub lines: usize,
    pub paragraphs: usize,
    pub reading_time_minutes: usize,
    pub reading_time_seconds: usize,
    pub headings_count: usize,
    pub code_blocks_count: usize,
    pub tables_count: usize,
    pub images_count: usize,
    pub links_count: usize,
}

fn is_cjk(c: char) -> bool {
    matches!(
        c as u32,
        0x4E00..=0x9FFF   // CJK Unified Ideographs
        | 0x3400..=0x4DBF // CJK Extension A
        | 0x20000..=0x2A6DF
        | 0xF900..=0xFAFF // CJK Compatibility Ideographs
        | 0x3040..=0x309F // Hiragana
        | 0x30A0..=0x30FF // Katakana
        | 0xAC00..=0xD7AF // Hangul Syllables
    )
}

fn count_words_in_text(text: &str) -> (usize, usize) {
    let mut cjk = 0usize;
    let mut non_cjk = 0usize;
    let mut in_word = false;

    for ch in text.chars() {
        if is_cjk(ch) {
            if in_word {
                non_cjk += 1;
                in_word = false;
            }
            cjk += 1;
        } else if ch.is_alphanumeric() || ch == '\'' || ch == '-' || ch == '_' {
            in_word = true;
        } else if in_word {
            non_cjk += 1;
            in_word = false;
        }
    }
    if in_word {
        non_cjk += 1;
    }

    (cjk, non_cjk)
}

pub fn compute_stats(markdown: &str) -> DocumentStats {
    let (_, body) = extract_front_matter(markdown);

    let lines = if markdown.is_empty() {
        0
    } else {
        markdown.lines().count()
    };

    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_FOOTNOTES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_TASKLISTS);
    options.insert(Options::ENABLE_MATH);

    let parser = Parser::new_ext(body, options);

    let mut plain_text = String::with_capacity(body.len());
    let mut headings_count = 0usize;
    let mut code_blocks_count = 0usize;
    let mut tables_count = 0usize;
    let mut images_count = 0usize;
    let mut links_count = 0usize;
    let mut paragraphs = 0usize;

    for event in parser {
        match event {
            Event::Start(Tag::Heading { .. }) => headings_count += 1,
            Event::Start(Tag::CodeBlock(_)) => code_blocks_count += 1,
            Event::Start(Tag::Table(_)) => tables_count += 1,
            Event::Start(Tag::Image { .. }) => images_count += 1,
            Event::Start(Tag::Link { .. }) => links_count += 1,
            Event::Start(Tag::Paragraph) => paragraphs += 1,
            Event::Text(t) | Event::Code(t) | Event::InlineMath(t) | Event::DisplayMath(t) => {
                plain_text.push_str(&t);
                plain_text.push(' ');
            }
            Event::SoftBreak | Event::HardBreak => plain_text.push('\n'),
            _ => {}
        }
    }

    let (cjk_chars, non_cjk_words) = count_words_in_text(&plain_text);
    let words = cjk_chars + non_cjk_words;

    let chars_with_spaces = body.chars().count();
    let chars_without_spaces = body.chars().filter(|c| !c.is_whitespace()).count();

    // Typora-like reading speed: 200 WPM for Latin, 300 CPM for CJK
    let reading_seconds_f = (non_cjk_words as f64 / 200.0 + cjk_chars as f64 / 300.0) * 60.0;
    let total_seconds = if words == 0 {
        0
    } else {
        reading_seconds_f.ceil().max(1.0) as usize
    };
    let reading_time_minutes = total_seconds / 60;
    let reading_time_seconds = total_seconds % 60;

    DocumentStats {
        words,
        cjk_chars,
        non_cjk_words,
        chars_with_spaces,
        chars_without_spaces,
        lines,
        paragraphs,
        reading_time_minutes,
        reading_time_seconds,
        headings_count,
        code_blocks_count,
        tables_count,
        images_count,
        links_count,
    }
}
