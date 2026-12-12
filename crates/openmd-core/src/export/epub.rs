use crate::export::ExportOptions;
use crate::markdown::{escape_html, extract_outline, markdown_to_html, RenderOptions};
use crate::themes::export_theme_css;
use crate::Result;
use chrono::Utc;
use std::io::{Cursor, Write};
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

/// Pure Rust EPUB 3 generator with auto-generated TOC navigation document.
pub fn export_epub(markdown: &str, opts: &ExportOptions) -> Result<Vec<u8>> {
    let body_html = markdown_to_html(markdown, &RenderOptions::default())
        .replace("<hr>", "<hr/>")
        .replace("<br>", "<br/>");
    let outline = extract_outline(markdown);
    let uid = uuid::Uuid::new_v4().to_string();
    let now = Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();

    let mut toc_items = String::new();
    if outline.is_empty() {
        toc_items.push_str(&format!(
            "<li><a href=\"chapter1.xhtml\">{}</a></li>\n",
            escape_html(&opts.title)
        ));
    } else {
        for h in &outline {
            toc_items.push_str(&format!(
                "<li><a href=\"chapter1.xhtml#{}\">{}</a></li>\n",
                escape_html(&h.slug),
                escape_html(&h.text)
            ));
        }
    }

    let container_xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>"#;

    let content_opf = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:{uid}</dc:identifier>
    <dc:title>{title}</dc:title>
    <dc:creator>{author}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">{now}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="chap1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
  </manifest>
  <spine>
    <itemref idref="chap1"/>
  </spine>
</package>"#,
        uid = uid,
        title = escape_html(&opts.title),
        author = escape_html(if opts.author.is_empty() {
            "OpenMD"
        } else {
            &opts.author
        }),
        now = now
    );

    let nav_xhtml = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Table of Contents</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
<nav epub:type="toc" id="toc">
  <h1>Contents</h1>
  <ol>
    {toc}
  </ol>
</nav>
</body>
</html>"#,
        toc = toc_items
    );

    let chapter_xhtml = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>{title}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
<article id="write">
{body}
</article>
</body>
</html>"#,
        title = escape_html(&opts.title),
        body = body_html
    );

    let css = export_theme_css(&opts.theme);

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);

        // EPUB spec requires mimetype to be first and uncompressed
        let stored = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        zip.start_file("mimetype", stored)?;
        zip.write_all(b"application/epub+zip")?;

        let deflated =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        zip.start_file("META-INF/container.xml", deflated)?;
        zip.write_all(container_xml.as_bytes())?;

        zip.start_file("OEBPS/content.opf", deflated)?;
        zip.write_all(content_opf.as_bytes())?;

        zip.start_file("OEBPS/nav.xhtml", deflated)?;
        zip.write_all(nav_xhtml.as_bytes())?;

        zip.start_file("OEBPS/style.css", deflated)?;
        zip.write_all(css.as_bytes())?;

        zip.start_file("OEBPS/chapter1.xhtml", deflated)?;
        zip.write_all(chapter_xhtml.as_bytes())?;

        zip.finish()?;
    }

    Ok(cursor.into_inner())
}
