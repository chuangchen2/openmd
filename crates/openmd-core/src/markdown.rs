use crate::emoji::replace_emoji_shortcodes;
use pulldown_cmark::{Alignment, CodeBlockKind, Event, HeadingLevel, Options, Parser, Tag, TagEnd};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::OnceLock;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HeadingItem {
    pub level: u8,
    pub text: String,
    pub slug: String,
    pub line: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FrontMatter {
    pub raw: String,
    pub fields: Vec<(String, String)>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FootnoteItem {
    pub label: String,
    pub content: String,
    pub line: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenderOptions {
    pub enable_emoji: bool,
    pub enable_highlight: bool,
    pub enable_subscript: bool,
    pub enable_superscript: bool,
    pub enable_smart_punctuation: bool,
    pub enable_toc: bool,
    pub enable_callouts: bool,
    pub sanitize_html: bool,
}

impl Default for RenderOptions {
    fn default() -> Self {
        Self {
            enable_emoji: true,
            enable_highlight: true,
            enable_subscript: true,
            enable_superscript: true,
            enable_smart_punctuation: false,
            enable_toc: true,
            enable_callouts: true,
            sanitize_html: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AstNode {
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "HashMap::is_empty", default)]
    pub attrs: HashMap<String, String>,
    #[serde(skip_serializing_if = "Vec::is_empty", default)]
    pub children: Vec<AstNode>,
}

/// Extract YAML front matter (`--- ... ---`) at the very start of a Markdown document.
pub fn extract_front_matter(input: &str) -> (Option<FrontMatter>, &str) {
    let normalized = input.strip_prefix('\u{feff}').unwrap_or(input);
    if !normalized.starts_with("---\n") && !normalized.starts_with("---\r\n") {
        return (None, input);
    }

    let after_open = if let Some(rest) = normalized.strip_prefix("---\r\n") {
        rest
    } else if let Some(rest) = normalized.strip_prefix("---\n") {
        rest
    } else {
        return (None, input);
    };

    let mut offset = 0usize;
    for line in after_open.split_inclusive('\n') {
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
        if trimmed == "---" || trimmed == "..." {
            let raw = after_open[..offset].trim_end_matches(&['\r', '\n'][..]).to_string();
            let body = &after_open[offset + line.len()..];
            let mut fields = Vec::new();
            for fm_line in raw.lines() {
                if let Some((k, v)) = fm_line.split_once(':') {
                    let key = k.trim().to_string();
                    let val = v.trim().trim_matches('"').trim_matches('\'').to_string();
                    if !key.is_empty() && !key.starts_with('#') {
                        fields.push((key, val));
                    }
                }
            }
            return (Some(FrontMatter { raw, fields }), body);
        }
        offset += line.len();
    }

    (None, input)
}

/// Generate GitHub/Typora-compatible anchor slug from heading text.
pub fn slugify(text: &str) -> String {
    let mut slug = String::new();
    let mut last_dash = false;
    for ch in text.trim().chars() {
        if ch.is_alphanumeric() {
            for lc in ch.to_lowercase() {
                slug.push(lc);
            }
            last_dash = false;
        } else if ch.is_whitespace() || ch == '-' || ch == '_' {
            if !last_dash && !slug.is_empty() {
                slug.push('-');
                last_dash = true;
            }
        }
    }
    slug.trim_end_matches('-').to_string()
}

/// Extract document outline (headings H1-H6 with line numbers and unique slugs).
pub fn extract_outline(input: &str) -> Vec<HeadingItem> {
    let mut headings = Vec::new();
    let mut slug_counts: HashMap<String, usize> = HashMap::new();
    let mut in_fence = false;
    let mut fence_marker = "";
    let mut in_front_matter = false;

    let lines: Vec<&str> = input.lines().collect();
    for (idx, &raw_line) in lines.iter().enumerate() {
        let line_no = idx + 1;
        let trimmed = raw_line.trim();

        if idx == 0 && trimmed == "---" {
            in_front_matter = true;
            continue;
        }
        if in_front_matter {
            if trimmed == "---" || trimmed == "..." {
                in_front_matter = false;
            }
            continue;
        }

        let lead = raw_line.trim_start();
        if !in_fence && (lead.starts_with("```") || lead.starts_with("~~~")) {
            in_fence = true;
            fence_marker = if lead.starts_with("```") { "```" } else { "~~~" };
            continue;
        } else if in_fence {
            if lead.starts_with(fence_marker) {
                in_fence = false;
            }
            continue;
        }

        if lead.starts_with('#') {
            let hashes = lead.chars().take_while(|&c| c == '#').count();
            if (1..=6).contains(&hashes) {
                let rest = &lead[hashes..];
                if rest.is_empty() || rest.starts_with(' ') || rest.starts_with('\t') {
                    let text = rest.trim().trim_end_matches('#').trim().to_string();
                    let clean_text = strip_inline_md(&text);
                    let base_slug = slugify(&clean_text);
                    let count = slug_counts.entry(base_slug.clone()).or_insert(0);
                    let slug = if *count == 0 {
                        if base_slug.is_empty() {
                            format!("heading-{}", line_no)
                        } else {
                            base_slug
                        }
                    } else {
                        format!("{}-{}", base_slug, *count)
                    };
                    *count += 1;

                    headings.push(HeadingItem {
                        level: hashes as u8,
                        text: clean_text,
                        slug,
                        line: line_no,
                    });
                }
            }
        }
    }

    headings
}

fn strip_inline_md(s: &str) -> String {
    static RE_LINK: OnceLock<Regex> = OnceLock::new();
    let re_link = RE_LINK.get_or_init(|| Regex::new(r"\[([^\]]+)\]\([^)]+\)").unwrap());
    let s = re_link.replace_all(s, "$1");
    s.replace("**", "")
        .replace("__", "")
        .replace("~~", "")
        .replace("==", "")
        .replace('`', "")
        .replace('*', "")
}

/// Extract footnote definitions (`[^label]: text`).
pub fn extract_footnotes(input: &str) -> Vec<FootnoteItem> {
    static RE_FN: OnceLock<Regex> = OnceLock::new();
    let re = RE_FN.get_or_init(|| Regex::new(r"^\[\^([^\]]+)\]:\s*(.*)$").unwrap());
    let mut items = Vec::new();
    for (idx, line) in input.lines().enumerate() {
        if let Some(caps) = re.captures(line) {
            items.push(FootnoteItem {
                label: caps[1].to_string(),
                content: caps[2].to_string(),
                line: idx + 1,
            });
        }
    }
    items
}

pub fn heading_level_to_u8(level: HeadingLevel) -> u8 {
    match level {
        HeadingLevel::H1 => 1,
        HeadingLevel::H2 => 2,
        HeadingLevel::H3 => 3,
        HeadingLevel::H4 => 4,
        HeadingLevel::H5 => 5,
        HeadingLevel::H6 => 6,
    }
}

pub fn escape_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

fn build_toc_html(headings: &[HeadingItem]) -> String {
    if headings.is_empty() {
        return "<nav class=\"md-toc\"><p class=\"md-toc-empty\">Table of Contents</p></nav>".to_string();
    }
    let mut html = String::from("<nav class=\"md-toc\"><ul class=\"md-toc-list\">\n");
    for h in headings {
        html.push_str(&format!(
            "  <li class=\"md-toc-item md-toc-h{}\"><a href=\"#{}\">{}</a></li>\n",
            h.level,
            escape_html(&h.slug),
            escape_html(&h.text)
        ));
    }
    html.push_str("</ul></nav>\n");
    html
}

fn preprocess_inline_extensions(text: &str, opts: &RenderOptions) -> String {
    let mut result = escape_html(text);

    if opts.enable_highlight {
        static RE_MARK: OnceLock<Regex> = OnceLock::new();
        let re = RE_MARK.get_or_init(|| Regex::new(r"==([^=\n]+)==").unwrap());
        result = re.replace_all(&result, "<mark>$1</mark>").to_string();
    }
    if opts.enable_subscript {
        static RE_SUB: OnceLock<Regex> = OnceLock::new();
        let re = RE_SUB.get_or_init(|| Regex::new(r"~([^\s~\n]+)~").unwrap());
        result = re.replace_all(&result, "<sub>$1</sub>").to_string();
    }
    if opts.enable_superscript {
        static RE_SUP: OnceLock<Regex> = OnceLock::new();
        let re = RE_SUP.get_or_init(|| Regex::new(r"\^([^\s^\n]+)\^").unwrap());
        result = re.replace_all(&result, "<sup>$1</sup>").to_string();
    }

    result
}

/// Convert Markdown (with full GFM + Typora extensions) into semantic HTML.
pub fn markdown_to_html(input: &str, opts: &RenderOptions) -> String {
    let (front_matter, body_raw) = extract_front_matter(input);
    let outline = extract_outline(input);

    let processed = if opts.enable_emoji {
        replace_emoji_shortcodes(body_raw)
    } else {
        body_raw.to_string()
    };

    let mut md_opts = Options::empty();
    md_opts.insert(Options::ENABLE_TABLES);
    md_opts.insert(Options::ENABLE_FOOTNOTES);
    md_opts.insert(Options::ENABLE_STRIKETHROUGH);
    md_opts.insert(Options::ENABLE_TASKLISTS);
    md_opts.insert(Options::ENABLE_MATH);
    if opts.enable_smart_punctuation {
        md_opts.insert(Options::ENABLE_SMART_PUNCTUATION);
    }
    if opts.enable_superscript {
        md_opts.insert(Options::ENABLE_SUPERSCRIPT);
    }
    if opts.enable_subscript {
        md_opts.insert(Options::ENABLE_SUBSCRIPT);
    }

    let parser = Parser::new_ext(&processed, md_opts);
    let events: Vec<Event> = parser.collect();

    let mut html = String::with_capacity(input.len() * 2);

    if let Some(fm) = front_matter {
        html.push_str("<pre class=\"md-meta-block\">");
        html.push_str(&escape_html(&fm.raw));
        html.push_str("</pre>\n");
    }

    let mut heading_idx = 0usize;
    let mut in_table_head = false;
    let mut table_alignments: Vec<Alignment> = Vec::new();
    let mut col_idx = 0usize;
    let mut in_code_lang: Option<String> = None;
    let mut code_buffer = String::new();
    let mut i = 0usize;

    while i < events.len() {
        let ev = &events[i];
        match ev {
            Event::Start(Tag::Paragraph) => {
                // Check for standalone [TOC] (pulldown-cmark may split "[", "TOC", "]" into separate Text events)
                if opts.enable_toc {
                    let mut j = i + 1;
                    let mut para_text = String::new();
                    let mut only_text = true;
                    while j < events.len() {
                        match &events[j] {
                            Event::End(TagEnd::Paragraph) => break,
                            Event::Text(t) => para_text.push_str(t),
                            _ => {
                                only_text = false;
                                break;
                            }
                        }
                        j += 1;
                    }
                    if only_text
                        && j < events.len()
                        && matches!(&events[j], Event::End(TagEnd::Paragraph))
                        && para_text.trim().eq_ignore_ascii_case("[TOC]")
                    {
                        html.push_str(&build_toc_html(&outline));
                        i = j + 1;
                        continue;
                    }
                }
                html.push_str("<p>");
            }
            Event::End(TagEnd::Paragraph) => html.push_str("</p>\n"),

            Event::Start(Tag::Heading { level, .. }) => {
                let lvl = heading_level_to_u8(*level);
                let slug = outline
                    .get(heading_idx)
                    .map(|h| h.slug.as_str())
                    .unwrap_or("");
                heading_idx += 1;
                if slug.is_empty() {
                    html.push_str(&format!("<h{}>", lvl));
                } else {
                    html.push_str(&format!("<h{} id=\"{}\">", lvl, escape_html(slug)));
                }
            }
            Event::End(TagEnd::Heading(level)) => {
                html.push_str(&format!("</h{}>\n", heading_level_to_u8(*level)));
            }

            Event::Start(Tag::BlockQuote(_)) => {
                // Detect GitHub/Typora Callout syntax: > [!NOTE], > [!TIP], > [!IMPORTANT], > [!WARNING], > [!CAUTION]
                let mut callout_kind: Option<(&str, &str)> = None;
                if opts.enable_callouts && i + 1 < events.len() && matches!(&events[i + 1], Event::Start(Tag::Paragraph)) {
                    let mut first_line = String::new();
                    let mut j = i + 2;
                    while j < events.len() {
                        match &events[j] {
                            Event::Text(t) => first_line.push_str(t),
                            Event::SoftBreak | Event::HardBreak | Event::End(TagEnd::Paragraph) => break,
                            _ => break,
                        }
                        j += 1;
                    }
                    let up = first_line.trim().to_uppercase();
                    if up.starts_with("[!NOTE]") {
                        callout_kind = Some(("note", "Note"));
                    } else if up.starts_with("[!TIP]") {
                        callout_kind = Some(("tip", "Tip"));
                    } else if up.starts_with("[!IMPORTANT]") {
                        callout_kind = Some(("important", "Important"));
                    } else if up.starts_with("[!WARNING]") {
                        callout_kind = Some(("warning", "Warning"));
                    } else if up.starts_with("[!CAUTION]") {
                        callout_kind = Some(("caution", "Caution"));
                    }
                }
                if let Some((cls, title)) = callout_kind {
                    html.push_str(&format!(
                        "<blockquote class=\"md-alert md-alert-{}\"><p class=\"md-alert-title\">{}</p>\n",
                        cls, title
                    ));
                } else {
                    html.push_str("<blockquote>\n");
                }
            }
            Event::End(TagEnd::BlockQuote(_)) => html.push_str("</blockquote>\n"),

            Event::Start(Tag::CodeBlock(kind)) => {
                let lang = match kind {
                    CodeBlockKind::Fenced(l) => l.split_whitespace().next().unwrap_or("").to_string(),
                    CodeBlockKind::Indented => String::new(),
                };
                in_code_lang = Some(lang);
                code_buffer.clear();
            }
            Event::End(TagEnd::CodeBlock) => {
                let lang = in_code_lang.take().unwrap_or_default();
                if lang.eq_ignore_ascii_case("mermaid") {
                    html.push_str(&format!(
                        "<div class=\"mermaid\">{}</div>\n",
                        escape_html(&code_buffer)
                    ));
                } else if lang.eq_ignore_ascii_case("math") {
                    html.push_str(&format!(
                        "<div class=\"math-display\">$${}$$</div>\n",
                        escape_html(&code_buffer)
                    ));
                } else if lang.is_empty() {
                    html.push_str(&format!(
                        "<pre><code>{}</code></pre>\n",
                        escape_html(&code_buffer)
                    ));
                } else {
                    html.push_str(&format!(
                        "<pre data-lang=\"{}\"><code class=\"language-{}\">{}</code></pre>\n",
                        escape_html(&lang),
                        escape_html(&lang),
                        escape_html(&code_buffer)
                    ));
                }
                code_buffer.clear();
            }

            Event::Start(Tag::List(Some(start))) => {
                if *start == 1 {
                    html.push_str("<ol>\n");
                } else {
                    html.push_str(&format!("<ol start=\"{}\">\n", start));
                }
            }
            Event::Start(Tag::List(None)) => html.push_str("<ul>\n"),
            Event::End(TagEnd::List(ordered)) => {
                html.push_str(if *ordered { "</ol>\n" } else { "</ul>\n" });
            }
            Event::Start(Tag::Item) => html.push_str("<li>"),
            Event::End(TagEnd::Item) => html.push_str("</li>\n"),

            Event::TaskListMarker(checked) => {
                if *checked {
                    html.push_str("<input type=\"checkbox\" checked disabled class=\"task-list-item-checkbox\"> ");
                } else {
                    html.push_str("<input type=\"checkbox\" disabled class=\"task-list-item-checkbox\"> ");
                }
            }

            Event::Start(Tag::Table(aligns)) => {
                table_alignments = aligns.clone();
                html.push_str("<table>\n");
            }
            Event::End(TagEnd::Table) => {
                html.push_str("</tbody>\n</table>\n");
                table_alignments.clear();
            }
            Event::Start(Tag::TableHead) => {
                in_table_head = true;
                col_idx = 0;
                html.push_str("<thead>\n<tr>");
            }
            Event::End(TagEnd::TableHead) => {
                in_table_head = false;
                html.push_str("</tr>\n</thead>\n<tbody>\n");
            }
            Event::Start(Tag::TableRow) => {
                col_idx = 0;
                html.push_str("<tr>");
            }
            Event::End(TagEnd::TableRow) => html.push_str("</tr>\n"),
            Event::Start(Tag::TableCell) => {
                let tag = if in_table_head { "th" } else { "td" };
                let align_attr = match table_alignments.get(col_idx) {
                    Some(Alignment::Left) => " style=\"text-align:left\"",
                    Some(Alignment::Center) => " style=\"text-align:center\"",
                    Some(Alignment::Right) => " style=\"text-align:right\"",
                    _ => "",
                };
                col_idx += 1;
                html.push_str(&format!("<{}{}>", tag, align_attr));
            }
            Event::End(TagEnd::TableCell) => {
                html.push_str(if in_table_head { "</th>" } else { "</td>" });
            }

            Event::Start(Tag::Emphasis) => html.push_str("<em>"),
            Event::End(TagEnd::Emphasis) => html.push_str("</em>"),
            Event::Start(Tag::Strong) => html.push_str("<strong>"),
            Event::End(TagEnd::Strong) => html.push_str("</strong>"),
            Event::Start(Tag::Strikethrough) => html.push_str("<del>"),
            Event::End(TagEnd::Strikethrough) => html.push_str("</del>"),
            Event::Start(Tag::Superscript) => html.push_str("<sup>"),
            Event::End(TagEnd::Superscript) => html.push_str("</sup>"),
            Event::Start(Tag::Subscript) => html.push_str("<sub>"),
            Event::End(TagEnd::Subscript) => html.push_str("</sub>"),

            Event::Start(Tag::Link { dest_url, title, .. }) => {
                if title.is_empty() {
                    html.push_str(&format!("<a href=\"{}\">", escape_html(dest_url)));
                } else {
                    html.push_str(&format!(
                        "<a href=\"{}\" title=\"{}\">",
                        escape_html(dest_url),
                        escape_html(title)
                    ));
                }
            }
            Event::End(TagEnd::Link) => html.push_str("</a>"),

            Event::Start(Tag::Image { dest_url, title, .. }) => {
                // Collect alt text until End(Image)
                let mut alt = String::new();
                i += 1;
                while i < events.len() {
                    match &events[i] {
                        Event::End(TagEnd::Image) => break,
                        Event::Text(t) | Event::Code(t) => alt.push_str(t),
                        _ => {}
                    }
                    i += 1;
                }
                if title.is_empty() {
                    html.push_str(&format!(
                        "<img src=\"{}\" alt=\"{}\">",
                        escape_html(dest_url),
                        escape_html(&alt)
                    ));
                } else {
                    html.push_str(&format!(
                        "<img src=\"{}\" alt=\"{}\" title=\"{}\">",
                        escape_html(dest_url),
                        escape_html(&alt),
                        escape_html(title)
                    ));
                }
            }
            Event::End(TagEnd::Image) => {}

            Event::Start(Tag::FootnoteDefinition(label)) => {
                html.push_str(&format!(
                    "<div class=\"footnote-def\" id=\"fn-{}\"><span class=\"footnote-label\">[^{}]</span> ",
                    escape_html(label),
                    escape_html(label)
                ));
            }
            Event::End(TagEnd::FootnoteDefinition) => html.push_str("</div>\n"),
            Event::FootnoteReference(label) => {
                html.push_str(&format!(
                    "<sup class=\"footnote-ref\"><a href=\"#fn-{}\">[{}]</a></sup>",
                    escape_html(label),
                    escape_html(label)
                ));
            }

            Event::Text(t) => {
                if in_code_lang.is_some() {
                    code_buffer.push_str(t);
                } else {
                    // Merge adjacent Text events so extensions like ==mark==, ~sub~, ^sup^ match across split tokens
                    let mut merged = t.to_string();
                    while i + 1 < events.len() {
                        if let Event::Text(next_t) = &events[i + 1] {
                            merged.push_str(next_t);
                            i += 1;
                        } else {
                            break;
                        }
                    }
                    html.push_str(&preprocess_inline_extensions(&merged, opts));
                }
            }
            Event::Code(c) => {
                html.push_str(&format!("<code>{}</code>", escape_html(c)));
            }
            Event::InlineMath(m) => {
                html.push_str(&format!(
                    "<span class=\"math-inline\">${}$</span>",
                    escape_html(m)
                ));
            }
            Event::DisplayMath(m) => {
                html.push_str(&format!(
                    "<div class=\"math-display\">$${}$$</div>\n",
                    escape_html(m)
                ));
            }
            Event::Html(h) | Event::InlineHtml(h) => {
                if opts.sanitize_html {
                    html.push_str(&escape_html(h));
                } else {
                    html.push_str(h);
                }
            }
            Event::Rule => html.push_str("<hr>\n"),
            Event::SoftBreak => html.push('\n'),
            Event::HardBreak => html.push_str("<br>\n"),
            _ => {}
        }
        i += 1;
    }

    html
}

/// Format/beautify Markdown source: align GFM tables cleanly, normalize line endings, trim trailing spaces.
pub fn format_markdown(input: &str, use_crlf: bool) -> String {
    let lines: Vec<&str> = input.lines().collect();
    let mut output_lines: Vec<String> = Vec::with_capacity(lines.len());
    let mut i = 0;
    let mut in_fence = false;

    while i < lines.len() {
        let line = lines[i];
        let trimmed = line.trim_start();

        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            output_lines.push(line.to_string());
            i += 1;
            continue;
        }

        if !in_fence && is_table_start(&lines, i) {
            let mut table_lines = Vec::new();
            while i < lines.len() && lines[i].trim().contains('|') && !lines[i].trim().is_empty() {
                table_lines.push(lines[i]);
                i += 1;
            }
            output_lines.extend(format_gfm_table(&table_lines));
            continue;
        }

        // Preserve two trailing spaces (hard line break) if present
        if line.ends_with("  ") {
            output_lines.push(format!("{}  ", line.trim_end()));
        } else {
            output_lines.push(line.trim_end().to_string());
        }
        i += 1;
    }

    let sep = if use_crlf { "\r\n" } else { "\n" };
    let mut joined = output_lines.join(sep);
    if input.ends_with('\n') && !joined.ends_with(sep) {
        joined.push_str(sep);
    }
    joined
}

fn is_table_start(lines: &[&str], idx: usize) -> bool {
    if idx + 1 >= lines.len() {
        return false;
    }
    let header = lines[idx].trim();
    let sep = lines[idx + 1].trim();
    if !header.contains('|') || !sep.contains('|') {
        return false;
    }
    sep.chars()
        .all(|c| c == '|' || c == '-' || c == ':' || c.is_whitespace())
        && sep.contains('-')
}

fn split_table_cells(row: &str) -> Vec<String> {
    let trimmed = row.trim().trim_start_matches('|').trim_end_matches('|');
    trimmed
        .split('|')
        .map(|cell| cell.trim().to_string())
        .collect()
}

fn format_gfm_table(rows: &[&str]) -> Vec<String> {
    if rows.len() < 2 {
        return rows.iter().map(|r| r.to_string()).collect();
    }

    let parsed: Vec<Vec<String>> = rows.iter().map(|r| split_table_cells(r)).collect();
    let col_count = parsed.iter().map(|r| r.len()).max().unwrap_or(0);
    if col_count == 0 {
        return rows.iter().map(|r| r.to_string()).collect();
    }

    // Determine alignments from separator row
    let mut aligns = vec![Alignment::None; col_count];
    for (ci, cell) in parsed[1].iter().enumerate() {
        let left = cell.starts_with(':');
        let right = cell.ends_with(':');
        aligns[ci] = match (left, right) {
            (true, true) => Alignment::Center,
            (true, false) => Alignment::Left,
            (false, true) => Alignment::Right,
            _ => Alignment::None,
        };
    }

    let mut widths = vec![3usize; col_count];
    for (ri, row) in parsed.iter().enumerate() {
        if ri == 1 {
            continue;
        }
        for (ci, cell) in row.iter().enumerate() {
            let w = display_width(cell);
            if w > widths[ci] {
                widths[ci] = w;
            }
        }
    }

    let mut formatted = Vec::with_capacity(parsed.len());
    for (ri, row) in parsed.iter().enumerate() {
        let mut line = String::from("|");
        for ci in 0..col_count {
            let w = widths[ci];
            if ri == 1 {
                let dashes = match aligns[ci] {
                    Alignment::Center => format!(":{}:", "-".repeat(w.saturating_sub(2).max(1))),
                    Alignment::Left => format!(":{}", "-".repeat(w.saturating_sub(1).max(2))),
                    Alignment::Right => format!("{}:", "-".repeat(w.saturating_sub(1).max(2))),
                    Alignment::None => "-".repeat(w.max(3)),
                };
                line.push_str(&format!(" {} |", dashes));
            } else {
                let cell = row.get(ci).map(String::as_str).unwrap_or("");
                let pad = w.saturating_sub(display_width(cell));
                match aligns[ci] {
                    Alignment::Right => line.push_str(&format!(" {}{} |", " ".repeat(pad), cell)),
                    Alignment::Center => {
                        let left_pad = pad / 2;
                        let right_pad = pad - left_pad;
                        line.push_str(&format!(
                            " {}{}{} |",
                            " ".repeat(left_pad),
                            cell,
                            " ".repeat(right_pad)
                        ));
                    }
                    _ => line.push_str(&format!(" {}{} |", cell, " ".repeat(pad))),
                }
            }
        }
        formatted.push(line);
    }

    formatted
}

fn display_width(s: &str) -> usize {
    s.chars()
        .map(|c| {
            let u = c as u32;
            if (0x1100..=0x115F).contains(&u)
                || (0x2E80..=0xA4CF).contains(&u)
                || (0xAC00..=0xD7A3).contains(&u)
                || (0xF900..=0xFAFF).contains(&u)
                || (0xFF00..=0xFF60).contains(&u)
            {
                2
            } else {
                1
            }
        })
        .sum()
}

/// Build a structured AST representation of the Markdown document for JSON export / tooling.
pub fn parse_to_ast(input: &str) -> AstNode {
    let (fm, body) = extract_front_matter(input);
    let mut root = AstNode {
        kind: "Document".to_string(),
        text: None,
        attrs: HashMap::new(),
        children: Vec::new(),
    };

    if let Some(front_matter) = fm {
        root.children.push(AstNode {
            kind: "FrontMatter".to_string(),
            text: Some(front_matter.raw),
            attrs: front_matter.fields.into_iter().collect(),
            children: Vec::new(),
        });
    }

    let mut md_opts = Options::empty();
    md_opts.insert(Options::ENABLE_TABLES);
    md_opts.insert(Options::ENABLE_FOOTNOTES);
    md_opts.insert(Options::ENABLE_STRIKETHROUGH);
    md_opts.insert(Options::ENABLE_TASKLISTS);
    md_opts.insert(Options::ENABLE_MATH);
    md_opts.insert(Options::ENABLE_SUPERSCRIPT);
    md_opts.insert(Options::ENABLE_SUBSCRIPT);

    let mut stack: Vec<AstNode> = vec![root];

    for event in Parser::new_ext(body, md_opts) {
        match event {
            Event::Start(tag) => {
                let mut attrs = HashMap::new();
                let kind = match tag {
                    Tag::Paragraph => "Paragraph",
                    Tag::Heading { level, .. } => {
                        attrs.insert("level".into(), heading_level_to_u8(level).to_string());
                        "Heading"
                    }
                    Tag::BlockQuote(_) => "BlockQuote",
                    Tag::CodeBlock(CodeBlockKind::Fenced(lang)) => {
                        if !lang.is_empty() {
                            attrs.insert("lang".into(), lang.to_string());
                        }
                        "CodeBlock"
                    }
                    Tag::CodeBlock(CodeBlockKind::Indented) => "CodeBlock",
                    Tag::List(start) => {
                        attrs.insert(
                            "ordered".into(),
                            start.is_some().to_string(),
                        );
                        if let Some(s) = start {
                            attrs.insert("start".into(), s.to_string());
                        }
                        "List"
                    }
                    Tag::Item => "ListItem",
                    Tag::Table(_) => "Table",
                    Tag::TableHead => "TableHead",
                    Tag::TableRow => "TableRow",
                    Tag::TableCell => "TableCell",
                    Tag::Emphasis => "Emphasis",
                    Tag::Strong => "Strong",
                    Tag::Strikethrough => "Strikethrough",
                    Tag::Superscript => "Superscript",
                    Tag::Subscript => "Subscript",
                    Tag::Link { dest_url, title, .. } => {
                        attrs.insert("url".into(), dest_url.to_string());
                        if !title.is_empty() {
                            attrs.insert("title".into(), title.to_string());
                        }
                        "Link"
                    }
                    Tag::Image { dest_url, title, .. } => {
                        attrs.insert("src".into(), dest_url.to_string());
                        if !title.is_empty() {
                            attrs.insert("title".into(), title.to_string());
                        }
                        "Image"
                    }
                    Tag::FootnoteDefinition(label) => {
                        attrs.insert("label".into(), label.to_string());
                        "FootnoteDefinition"
                    }
                    _ => "Container",
                };
                stack.push(AstNode {
                    kind: kind.to_string(),
                    text: None,
                    attrs,
                    children: Vec::new(),
                });
            }
            Event::End(_) => {
                if stack.len() > 1 {
                    let finished = stack.pop().unwrap();
                    stack.last_mut().unwrap().children.push(finished);
                }
            }
            Event::Text(t) => {
                stack.last_mut().unwrap().children.push(AstNode {
                    kind: "Text".into(),
                    text: Some(t.to_string()),
                    attrs: HashMap::new(),
                    children: Vec::new(),
                });
            }
            Event::Code(c) => {
                stack.last_mut().unwrap().children.push(AstNode {
                    kind: "InlineCode".into(),
                    text: Some(c.to_string()),
                    attrs: HashMap::new(),
                    children: Vec::new(),
                });
            }
            Event::InlineMath(m) => {
                stack.last_mut().unwrap().children.push(AstNode {
                    kind: "InlineMath".into(),
                    text: Some(m.to_string()),
                    attrs: HashMap::new(),
                    children: Vec::new(),
                });
            }
            Event::DisplayMath(m) => {
                stack.last_mut().unwrap().children.push(AstNode {
                    kind: "DisplayMath".into(),
                    text: Some(m.to_string()),
                    attrs: HashMap::new(),
                    children: Vec::new(),
                });
            }
            Event::TaskListMarker(checked) => {
                let mut attrs = HashMap::new();
                attrs.insert("checked".into(), checked.to_string());
                stack.last_mut().unwrap().children.push(AstNode {
                    kind: "TaskMarker".into(),
                    text: None,
                    attrs,
                    children: Vec::new(),
                });
            }
            Event::Rule => {
                stack.last_mut().unwrap().children.push(AstNode {
                    kind: "HorizontalRule".into(),
                    text: None,
                    attrs: HashMap::new(),
                    children: Vec::new(),
                });
            }
            Event::FootnoteReference(label) => {
                stack.last_mut().unwrap().children.push(AstNode {
                    kind: "FootnoteRef".into(),
                    text: Some(label.to_string()),
                    attrs: HashMap::new(),
                    children: Vec::new(),
                });
            }
            _ => {}
        }
    }

    stack.into_iter().next().unwrap()
}
