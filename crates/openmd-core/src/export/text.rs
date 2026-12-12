use crate::export::ExportOptions;
use crate::markdown::{extract_front_matter, heading_level_to_u8, parse_to_ast};
use crate::Result;
use pulldown_cmark::{CodeBlockKind, Event, Options, Parser, Tag, TagEnd};

fn md_options() -> Options {
    let mut o = Options::empty();
    o.insert(Options::ENABLE_TABLES);
    o.insert(Options::ENABLE_FOOTNOTES);
    o.insert(Options::ENABLE_STRIKETHROUGH);
    o.insert(Options::ENABLE_TASKLISTS);
    o.insert(Options::ENABLE_MATH);
    o.insert(Options::ENABLE_SUPERSCRIPT);
    o.insert(Options::ENABLE_SUBSCRIPT);
    o
}

fn rtf_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '{' => out.push_str("\\{"),
            '}' => out.push_str("\\}"),
            '\n' => out.push_str("\\line "),
            c if (c as u32) < 128 => out.push(c),
            c => {
                // RTF Unicode escape for CJK and other non-ASCII characters
                let code = c as u32;
                if code <= 0xFFFF {
                    let signed = code as i16;
                    out.push_str(&format!("\\u{}?", signed));
                } else {
                    out.push('?');
                }
            }
        }
    }
    out
}

pub fn export_rtf(markdown: &str, _opts: &ExportOptions) -> String {
    let (_, body) = extract_front_matter(markdown);
    let mut out = String::from(
        "{\\rtf1\\ansi\\ansicpg65001\\deff0{\\fonttbl{\\f0 Segoe UI;}{\\f1 Consolas;}}\n\\f0\\fs22\n",
    );

    for event in Parser::new_ext(body, md_options()) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                let fs = match heading_level_to_u8(level) {
                    1 => 40,
                    2 => 34,
                    3 => 28,
                    _ => 24,
                };
                out.push_str(&format!("{{\\b\\fs{} ", fs));
            }
            Event::End(TagEnd::Heading(_)) => out.push_str("}\\par\\par\n"),
            Event::End(TagEnd::Paragraph) => out.push_str("\\par\\par\n"),
            Event::Start(Tag::Strong) => out.push_str("{\\b "),
            Event::End(TagEnd::Strong) => out.push('}'),
            Event::Start(Tag::Emphasis) => out.push_str("{\\i "),
            Event::End(TagEnd::Emphasis) => out.push('}'),
            Event::Start(Tag::Strikethrough) => out.push_str("{\\strike "),
            Event::End(TagEnd::Strikethrough) => out.push('}'),
            Event::Start(Tag::CodeBlock(_)) => out.push_str("{\\f1\\fs20 "),
            Event::End(TagEnd::CodeBlock) => out.push_str("}\\par\\par\n"),
            Event::Start(Tag::Item) => out.push_str("\\bullet  "),
            Event::End(TagEnd::Item) => out.push_str("\\par\n"),
            Event::Text(t) => out.push_str(&rtf_escape(&t)),
            Event::Code(c) => out.push_str(&format!("{{\\f1 {}}}", rtf_escape(&c))),
            Event::HardBreak => out.push_str("\\line "),
            Event::SoftBreak => out.push(' '),
            _ => {}
        }
    }

    out.push('}');
    out
}

pub fn export_rst(markdown: &str) -> String {
    let (_, body) = extract_front_matter(markdown);
    let mut out = String::new();
    let mut heading_lvl: Option<u8> = None;
    let mut heading_buf = String::new();
    let mut in_code = false;

    for event in Parser::new_ext(body, md_options()) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                heading_lvl = Some(heading_level_to_u8(level));
                heading_buf.clear();
            }
            Event::End(TagEnd::Heading(_)) => {
                let lvl = heading_lvl.take().unwrap_or(1);
                let underline_ch = match lvl {
                    1 => '=',
                    2 => '-',
                    3 => '~',
                    4 => '^',
                    _ => '"',
                };
                out.push_str(&heading_buf);
                out.push('\n');
                out.push_str(&underline_ch.to_string().repeat(heading_buf.chars().count().max(3)));
                out.push_str("\n\n");
            }
            Event::End(TagEnd::Paragraph) => out.push_str("\n\n"),
            Event::Start(Tag::Strong) => out.push_str("**"),
            Event::End(TagEnd::Strong) => out.push_str("**"),
            Event::Start(Tag::Emphasis) => out.push('*'),
            Event::End(TagEnd::Emphasis) => out.push('*'),
            Event::Start(Tag::CodeBlock(kind)) => {
                in_code = true;
                let lang = match kind {
                    CodeBlockKind::Fenced(l) => l.to_string(),
                    CodeBlockKind::Indented => String::new(),
                };
                out.push_str(&format!(".. code-block:: {}\n\n", lang));
            }
            Event::End(TagEnd::CodeBlock) => {
                in_code = false;
                out.push('\n');
            }
            Event::Start(Tag::Item) => out.push_str("- "),
            Event::End(TagEnd::Item) => out.push('\n'),
            Event::Text(t) => {
                if heading_lvl.is_some() {
                    heading_buf.push_str(&t);
                } else if in_code {
                    for line in t.lines() {
                        out.push_str("   ");
                        out.push_str(line);
                        out.push('\n');
                    }
                } else {
                    out.push_str(&t);
                }
            }
            Event::Code(c) => {
                if heading_lvl.is_some() {
                    heading_buf.push_str(&c);
                } else {
                    out.push_str(&format!("``{}``", c));
                }
            }
            Event::Rule => out.push_str("----\n\n"),
            Event::SoftBreak | Event::HardBreak => out.push('\n'),
            _ => {}
        }
    }

    out
}

pub fn export_mediawiki(markdown: &str) -> String {
    let (_, body) = extract_front_matter(markdown);
    let mut out = String::new();
    let mut cur_heading = 0u8;

    for event in Parser::new_ext(body, md_options()) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                let n = heading_level_to_u8(level);
                cur_heading = n;
                out.push_str(&"=".repeat(n as usize));
                out.push(' ');
            }
            Event::End(TagEnd::Heading(_)) => {
                out.push(' ');
                out.push_str(&"=".repeat(cur_heading as usize));
                out.push_str("\n\n");
                cur_heading = 0;
            }
            Event::End(TagEnd::Paragraph) => out.push_str("\n\n"),
            Event::Start(Tag::Strong) => out.push_str("'''"),
            Event::End(TagEnd::Strong) => out.push_str("'''"),
            Event::Start(Tag::Emphasis) => out.push_str("''"),
            Event::End(TagEnd::Emphasis) => out.push_str("''"),
            Event::Start(Tag::CodeBlock(kind)) => {
                let lang = match kind {
                    CodeBlockKind::Fenced(l) if !l.is_empty() => format!(" lang=\"{}\"", l),
                    _ => String::new(),
                };
                out.push_str(&format!("<syntaxhighlight{}>\n", lang));
            }
            Event::End(TagEnd::CodeBlock) => out.push_str("\n</syntaxhighlight>\n\n"),
            Event::Start(Tag::Item) => out.push_str("* "),
            Event::End(TagEnd::Item) => out.push('\n'),
            Event::Text(t) => out.push_str(&t),
            Event::Code(c) => out.push_str(&format!("<code>{}</code>", c)),
            Event::Rule => out.push_str("----\n\n"),
            Event::SoftBreak | Event::HardBreak => out.push('\n'),
            _ => {}
        }
    }

    out
}

pub fn export_plain_text(markdown: &str) -> String {
    let (_, body) = extract_front_matter(markdown);
    let mut out = String::new();

    for event in Parser::new_ext(body, md_options()) {
        match event {
            Event::End(TagEnd::Heading(_)) | Event::End(TagEnd::Paragraph) => out.push_str("\n\n"),
            Event::End(TagEnd::Item) | Event::End(TagEnd::TableRow) => out.push('\n'),
            Event::Start(Tag::TableCell) => out.push_str("  "),
            Event::Text(t) | Event::Code(t) | Event::InlineMath(t) | Event::DisplayMath(t) => {
                out.push_str(&t);
            }
            Event::SoftBreak | Event::HardBreak => out.push('\n'),
            _ => {}
        }
    }

    out.trim().to_string()
}

pub fn export_ast_json(markdown: &str) -> Result<String> {
    let ast = parse_to_ast(markdown);
    Ok(serde_json::to_string_pretty(&ast)?)
}
