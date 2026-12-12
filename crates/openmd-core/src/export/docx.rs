use crate::export::ExportOptions;
use crate::markdown::{extract_front_matter, heading_level_to_u8};
use crate::Result;
use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd};
use std::io::{Cursor, Write};
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

fn xml_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            _ => out.push(ch),
        }
    }
    out
}

#[derive(Default, Clone)]
struct RunStyle {
    bold: bool,
    italic: bool,
    strike: bool,
    code: bool,
    superscript: bool,
    subscript: bool,
    link_color: bool,
}

fn render_run(text: &str, style: &RunStyle) -> String {
    let mut rpr = String::new();
    if style.bold {
        rpr.push_str("<w:b/>");
    }
    if style.italic {
        rpr.push_str("<w:i/>");
    }
    if style.strike {
        rpr.push_str("<w:strike/>");
    }
    if style.code {
        rpr.push_str("<w:rFonts w:ascii=\"Consolas\" w:hAnsi=\"Consolas\"/><w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"F0F2F5\"/>");
    }
    if style.superscript {
        rpr.push_str("<w:vertAlign w:val=\"superscript\"/>");
    } else if style.subscript {
        rpr.push_str("<w:vertAlign w:val=\"subscript\"/>");
    }
    if style.link_color {
        rpr.push_str("<w:color w:val=\"0969DA\"/><w:u w:val=\"single\"/>");
    }

    let rpr_xml = if rpr.is_empty() {
        String::new()
    } else {
        format!("<w:rPr>{}</w:rPr>", rpr)
    };

    format!(
        "<w:r>{}<w:t xml:space=\"preserve\">{}</w:t></w:r>",
        rpr_xml,
        xml_escape(text)
    )
}

/// Pure Rust OOXML (.docx) generator producing native Microsoft Word documents.
pub fn export_docx(markdown: &str, opts: &ExportOptions) -> Result<Vec<u8>> {
    let (_, body) = extract_front_matter(markdown);

    let mut md_opts = Options::empty();
    md_opts.insert(Options::ENABLE_TABLES);
    md_opts.insert(Options::ENABLE_FOOTNOTES);
    md_opts.insert(Options::ENABLE_STRIKETHROUGH);
    md_opts.insert(Options::ENABLE_TASKLISTS);
    md_opts.insert(Options::ENABLE_MATH);
    md_opts.insert(Options::ENABLE_SUPERSCRIPT);
    md_opts.insert(Options::ENABLE_SUBSCRIPT);

    let mut doc_body = String::new();
    let mut style = RunStyle::default();
    let mut in_paragraph = false;
    let mut in_code_block = false;
    let mut code_buf = String::new();
    let mut in_blockquote = false;
    let mut list_stack: Vec<bool> = Vec::new();
    let mut in_table_head = false;
    let mut in_table_cell = false;

    for event in Parser::new_ext(body, md_opts) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                let lvl = heading_level_to_u8(level);
                doc_body.push_str(&format!(
                    "<w:p><w:pPr><w:pStyle w:val=\"Heading{}\"/></w:pPr>",
                    lvl
                ));
                in_paragraph = true;
            }
            Event::End(TagEnd::Heading(_)) => {
                doc_body.push_str("</w:p>\n");
                in_paragraph = false;
            }
            Event::Start(Tag::Paragraph) => {
                if in_table_cell {
                    doc_body.push_str("<w:p>");
                } else if in_blockquote {
                    doc_body.push_str("<w:p><w:pPr><w:pStyle w:val=\"Quote\"/><w:pBdr><w:left w:val=\"single\" w:sz=\"18\" w:space=\"8\" w:color=\"B0B8C1\"/></w:pBdr><w:ind w:left=\"480\"/></w:pPr>");
                } else if !list_stack.is_empty() {
                    let indent = list_stack.len() * 360;
                    doc_body.push_str(&format!(
                        "<w:p><w:pPr><w:ind w:left=\"{}\"/></w:pPr>",
                        indent
                    ));
                } else {
                    doc_body.push_str("<w:p>");
                }
                in_paragraph = true;
            }
            Event::End(TagEnd::Paragraph) => {
                doc_body.push_str("</w:p>\n");
                in_paragraph = false;
            }
            Event::Start(Tag::BlockQuote(_)) => {
                in_blockquote = true;
            }
            Event::End(TagEnd::BlockQuote(_)) => {
                in_blockquote = false;
            }
            Event::Start(Tag::List(ordered)) => {
                list_stack.push(ordered.is_some());
            }
            Event::End(TagEnd::List(_)) => {
                list_stack.pop();
            }
            Event::Start(Tag::Item) => {
                let indent = list_stack.len() * 360;
                let bullet = if *list_stack.last().unwrap_or(&false) {
                    "• "
                } else {
                    "• "
                };
                doc_body.push_str(&format!(
                    "<w:p><w:pPr><w:ind w:left=\"{}\"/></w:pPr>{}",
                    indent,
                    render_run(bullet, &RunStyle::default())
                ));
                in_paragraph = true;
            }
            Event::End(TagEnd::Item) => {
                if in_paragraph {
                    doc_body.push_str("</w:p>\n");
                    in_paragraph = false;
                }
            }
            Event::TaskListMarker(checked) => {
                let mark = if checked { "☑ " } else { "☐ " };
                doc_body.push_str(&render_run(mark, &RunStyle::default()));
            }
            Event::Start(Tag::CodeBlock(_)) => {
                in_code_block = true;
                code_buf.clear();
            }
            Event::End(TagEnd::CodeBlock) => {
                in_code_block = false;
                let mut code_style = RunStyle::default();
                code_style.code = true;
                for line in code_buf.lines() {
                    doc_body.push_str("<w:p><w:pPr><w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"F4F6F8\"/><w:spacing w:before=\"0\" w:after=\"40\"/></w:pPr>");
                    doc_body.push_str(&render_run(line, &code_style));
                    doc_body.push_str("</w:p>\n");
                }
                code_buf.clear();
            }
            Event::Start(Tag::Table(_)) => {
                doc_body.push_str("<w:tbl><w:tblPr><w:tblW w:w=\"0\" w:type=\"auto\"/><w:tblBorders><w:top w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"D0D7DE\"/><w:left w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"D0D7DE\"/><w:bottom w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"D0D7DE\"/><w:right w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"D0D7DE\"/><w:insideH w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"D0D7DE\"/><w:insideV w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"D0D7DE\"/></w:tblBorders></w:tblPr>\n");
            }
            Event::End(TagEnd::Table) => {
                doc_body.push_str("</w:tbl>\n");
            }
            Event::Start(Tag::TableHead) => {
                in_table_head = true;
                doc_body.push_str("<w:tr>");
            }
            Event::End(TagEnd::TableHead) => {
                in_table_head = false;
                doc_body.push_str("</w:tr>\n");
            }
            Event::Start(Tag::TableRow) => {
                doc_body.push_str("<w:tr>");
            }
            Event::End(TagEnd::TableRow) => {
                doc_body.push_str("</w:tr>\n");
            }
            Event::Start(Tag::TableCell) => {
                in_table_cell = true;
                let shading = if in_table_head {
                    "<w:tcPr><w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"F3F4F6\"/></w:tcPr>"
                } else {
                    ""
                };
                doc_body.push_str(&format!("<w:tc>{}<w:p>", shading));
                in_paragraph = true;
                if in_table_head {
                    style.bold = true;
                }
            }
            Event::End(TagEnd::TableCell) => {
                if in_table_head {
                    style.bold = false;
                }
                if in_paragraph {
                    doc_body.push_str("</w:p>");
                    in_paragraph = false;
                }
                doc_body.push_str("</w:tc>");
                in_table_cell = false;
            }
            Event::Start(Tag::Strong) => style.bold = true,
            Event::End(TagEnd::Strong) => style.bold = false,
            Event::Start(Tag::Emphasis) => style.italic = true,
            Event::End(TagEnd::Emphasis) => style.italic = false,
            Event::Start(Tag::Strikethrough) => style.strike = true,
            Event::End(TagEnd::Strikethrough) => style.strike = false,
            Event::Start(Tag::Superscript) => style.superscript = true,
            Event::End(TagEnd::Superscript) => style.superscript = false,
            Event::Start(Tag::Subscript) => style.subscript = true,
            Event::End(TagEnd::Subscript) => style.subscript = false,
            Event::Start(Tag::Link { .. }) => style.link_color = true,
            Event::End(TagEnd::Link) => style.link_color = false,
            Event::Text(t) => {
                if in_code_block {
                    code_buf.push_str(&t);
                } else {
                    if !in_paragraph {
                        doc_body.push_str("<w:p>");
                        in_paragraph = true;
                    }
                    doc_body.push_str(&render_run(&t, &style));
                }
            }
            Event::Code(c) => {
                let mut cs = style.clone();
                cs.code = true;
                doc_body.push_str(&render_run(&c, &cs));
            }
            Event::InlineMath(m) | Event::DisplayMath(m) => {
                let mut ms = style.clone();
                ms.italic = true;
                doc_body.push_str(&render_run(&m, &ms));
            }
            Event::HardBreak => {
                doc_body.push_str("<w:r><w:br/></w:r>");
            }
            Event::SoftBreak => {
                if in_code_block {
                    code_buf.push('\n');
                } else {
                    doc_body.push_str(&render_run(" ", &style));
                }
            }
            Event::Rule => {
                doc_body.push_str("<w:p><w:pPr><w:pBdr><w:bottom w:val=\"single\" w:sz=\"6\" w:space=\"1\" w:color=\"CCCCCC\"/></w:pBdr></w:pPr></w:p>\n");
            }
            _ => {}
        }
    }

    if in_paragraph {
        doc_body.push_str("</w:p>\n");
    }

    let document_xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
{}
<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
</w:body>
</w:document>"#,
        doc_body
    );

    let styles_xml = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:spacing w:before="280" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:spacing w:before="240" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:pPr><w:spacing w:before="200" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:pPr><w:spacing w:before="160" w:after="60"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading5"><w:name w:val="heading 5"/><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading6"><w:name w:val="heading 6"/><w:rPr><w:b/><w:color w:val="555555"/><w:sz w:val="20"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:rPr><w:i/><w:color w:val="57606A"/></w:rPr></w:style>
</w:styles>"#;

    let content_types = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>"#;

    let rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>"#;

    let doc_rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"#;

    let core_xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>{}</dc:title>
  <dc:creator>{}</dc:creator>
</cp:coreProperties>"#,
        xml_escape(&opts.title),
        xml_escape(&opts.author)
    );

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let zopts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

        zip.start_file("[Content_Types].xml", zopts)?;
        zip.write_all(content_types.as_bytes())?;

        zip.start_file("_rels/.rels", zopts)?;
        zip.write_all(rels.as_bytes())?;

        zip.start_file("docProps/core.xml", zopts)?;
        zip.write_all(core_xml.as_bytes())?;

        zip.start_file("word/_rels/document.xml.rels", zopts)?;
        zip.write_all(doc_rels.as_bytes())?;

        zip.start_file("word/styles.xml", zopts)?;
        zip.write_all(styles_xml.as_bytes())?;

        zip.start_file("word/document.xml", zopts)?;
        zip.write_all(document_xml.as_bytes())?;

        zip.finish()?;
    }

    Ok(cursor.into_inner())
}
