use crate::export::ExportOptions;
use crate::markdown::{extract_front_matter, heading_level_to_u8};
use pulldown_cmark::{CodeBlockKind, Event, Options, Parser, Tag, TagEnd};

fn escape_latex(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '\\' => out.push_str("\\textbackslash{}"),
            '{' => out.push_str("\\{"),
            '}' => out.push_str("\\}"),
            '$' => out.push_str("\\$"),
            '&' => out.push_str("\\&"),
            '#' => out.push_str("\\#"),
            '_' => out.push_str("\\_"),
            '%' => out.push_str("\\%"),
            '^' => out.push_str("\\textasciicircum{}"),
            '~' => out.push_str("\\textasciitilde{}"),
            _ => out.push(ch),
        }
    }
    out
}

pub fn export_latex(markdown: &str, opts: &ExportOptions) -> String {
    let (_, body) = extract_front_matter(markdown);

    let mut md_opts = Options::empty();
    md_opts.insert(Options::ENABLE_TABLES);
    md_opts.insert(Options::ENABLE_FOOTNOTES);
    md_opts.insert(Options::ENABLE_STRIKETHROUGH);
    md_opts.insert(Options::ENABLE_TASKLISTS);
    md_opts.insert(Options::ENABLE_MATH);
    md_opts.insert(Options::ENABLE_SUPERSCRIPT);
    md_opts.insert(Options::ENABLE_SUBSCRIPT);

    let mut out = format!(
        r#"\documentclass[11pt,a4paper]{{article}}
\usepackage[utf8]{{inputenc}}
\usepackage{{amsmath,amssymb}}
\usepackage{{graphicx}}
\usepackage{{hyperref}}
\usepackage{{listings}}
\usepackage{{booktabs}}
\usepackage[normalem]{{ulem}}
\title{{{title}}}
\author{{{author}}}
\begin{{document}}
\maketitle

"#,
        title = escape_latex(&opts.title),
        author = escape_latex(&opts.author)
    );

    let mut in_code = false;
    let mut table_col_idx = 0usize;

    for event in Parser::new_ext(body, md_opts) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                let cmd = match heading_level_to_u8(level) {
                    1 => "\\section{",
                    2 => "\\subsection{",
                    3 => "\\subsubsection{",
                    4 => "\\paragraph{",
                    _ => "\\subparagraph{",
                };
                out.push_str(cmd);
            }
            Event::End(TagEnd::Heading(_)) => out.push_str("}\n\n"),
            Event::Start(Tag::Paragraph) => {}
            Event::End(TagEnd::Paragraph) => out.push_str("\n\n"),
            Event::Start(Tag::BlockQuote(_)) => out.push_str("\\begin{quote}\n"),
            Event::End(TagEnd::BlockQuote(_)) => out.push_str("\\end{quote}\n\n"),
            Event::Start(Tag::CodeBlock(kind)) => {
                in_code = true;
                let lang = match kind {
                    CodeBlockKind::Fenced(l) => l.split_whitespace().next().unwrap_or("").to_string(),
                    CodeBlockKind::Indented => String::new(),
                };
                if lang.is_empty() {
                    out.push_str("\\begin{lstlisting}\n");
                } else {
                    out.push_str(&format!("\\begin{{lstlisting}}[language={}]\n", lang));
                }
            }
            Event::End(TagEnd::CodeBlock) => {
                in_code = false;
                out.push_str("\n\\end{lstlisting}\n\n");
            }
            Event::Start(Tag::List(Some(_))) => out.push_str("\\begin{enumerate}\n"),
            Event::Start(Tag::List(None)) => out.push_str("\\begin{itemize}\n"),
            Event::End(TagEnd::List(ordered)) => {
                out.push_str(if ordered {
                    "\\end{enumerate}\n\n"
                } else {
                    "\\end{itemize}\n\n"
                });
            }
            Event::Start(Tag::Item) => out.push_str("  \\item "),
            Event::End(TagEnd::Item) => out.push('\n'),
            Event::Start(Tag::Table(aligns)) => {
                let cols: String = aligns
                    .iter()
                    .map(|a| match a {
                        pulldown_cmark::Alignment::Center => 'c',
                        pulldown_cmark::Alignment::Right => 'r',
                        _ => 'l',
                    })
                    .collect();
                out.push_str(&format!(
                    "\\begin{{tabular}}{{{}}}\n\\toprule\n",
                    if cols.is_empty() { "l".into() } else { cols }
                ));
            }
            Event::End(TagEnd::Table) => out.push_str("\\bottomrule\n\\end{tabular}\n\n"),
            Event::Start(Tag::TableHead) => table_col_idx = 0,
            Event::End(TagEnd::TableHead) => out.push_str(" \\\\\n\\midrule\n"),
            Event::Start(Tag::TableRow) => table_col_idx = 0,
            Event::End(TagEnd::TableRow) => out.push_str(" \\\\\n"),
            Event::Start(Tag::TableCell) => {
                if table_col_idx > 0 {
                    out.push_str(" & ");
                }
                table_col_idx += 1;
            }
            Event::End(TagEnd::TableCell) => {}
            Event::Start(Tag::Strong) => out.push_str("\\textbf{"),
            Event::End(TagEnd::Strong) => out.push('}'),
            Event::Start(Tag::Emphasis) => out.push_str("\\emph{"),
            Event::End(TagEnd::Emphasis) => out.push('}'),
            Event::Start(Tag::Strikethrough) => out.push_str("\\sout{"),
            Event::End(TagEnd::Strikethrough) => out.push('}'),
            Event::Start(Tag::Superscript) => out.push_str("\\textsuperscript{"),
            Event::End(TagEnd::Superscript) => out.push('}'),
            Event::Start(Tag::Subscript) => out.push_str("\\textsubscript{"),
            Event::End(TagEnd::Subscript) => out.push('}'),
            Event::Start(Tag::Link { dest_url, .. }) => {
                out.push_str(&format!("\\href{{{}}}{{", escape_latex(&dest_url)));
            }
            Event::End(TagEnd::Link) => out.push('}'),
            Event::Start(Tag::Image { dest_url, .. }) => {
                out.push_str(&format!(
                    "\\includegraphics[width=0.9\\linewidth]{{{}}}",
                    escape_latex(&dest_url)
                ));
            }
            Event::Text(t) => {
                if in_code {
                    out.push_str(&t);
                } else {
                    out.push_str(&escape_latex(&t));
                }
            }
            Event::Code(c) => out.push_str(&format!("\\texttt{{{}}}", escape_latex(&c))),
            Event::InlineMath(m) => out.push_str(&format!("${}$", m)),
            Event::DisplayMath(m) => out.push_str(&format!("\\[\n{}\n\\]\n\n", m)),
            Event::Rule => out.push_str("\\noindent\\rule{\\textwidth}{0.4pt}\n\n"),
            Event::HardBreak => out.push_str("\\\\\n"),
            Event::SoftBreak => out.push('\n'),
            _ => {}
        }
    }

    out.push_str("\\end{document}\n");
    out
}
