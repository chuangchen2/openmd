use std::fs;
use std::io::Cursor;
use tempfile::tempdir;
use openmd_core::assets::{import_local_image, save_image_base64, ImageInsertAction};
use openmd_core::emoji::{lookup_emoji, replace_emoji_shortcodes, search_emoji};
use openmd_core::encoding::{
    decode_bytes, detect_encoding, encode_text, read_file_with_encoding, supported_encodings,
    write_file_with_encoding,
};
use openmd_core::export::{export_to_bytes, ExportFormat, ExportOptions};
use openmd_core::markdown::{
    extract_footnotes, extract_front_matter, extract_outline, format_markdown, markdown_to_html,
    parse_to_ast, RenderOptions,
};
use openmd_core::settings::{
    clear_recovery_draft, list_recovery_drafts, load_settings_from, push_recent,
    save_recovery_draft, save_settings_to, AppSettings,
};
use openmd_core::stats::compute_stats;
use openmd_core::themes::{list_all_themes, load_custom_theme_css};
use openmd_core::workspace::{
    create_file_in_dir, list_articles, quick_open_search, rename_path, scan_file_tree,
    search_workspace, SearchOptions,
};

const SAMPLE_MD: &str = r#"---
title: OpenMD 架构指南
author: Alice
tags: rust, markdown
---

[TOC]

# OpenMD 指南 :rocket:

Welcome to **OpenMD**, a *fast* ==Rust-powered== editor with H~2~O and E = mc^2^.

> [!TIP]
> Press `Ctrl+/` to toggle Source Code Mode :sparkles:!

## Math & Code

Inline math $a^2 + b^2 = c^2$ and block math:

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

```rust
// :rocket: inside code must NOT be replaced
fn main() {
    println!("Hello OpenMD!");
}
```

## Tables & Tasks

| Feature | Status | Score |
| :--- | :---: | ---: |
| WYSIWYG | Done | 100 |
| 导出 DOCX | 完成 | 99 |

- [x] Implement Rust core
- [ ] Ship desktop binary

## Math & Code

Footnote reference[^1].

[^1]: Pure Rust footnote content.
"#;

#[test]
fn test_front_matter_outline_and_footnotes() {
    let (fm, body) = extract_front_matter(SAMPLE_MD);
    let fm = fm.expect("front matter should be extracted");
    assert_eq!(fm.fields.len(), 3);
    assert_eq!(fm.fields[0], ("title".into(), "OpenMD 架构指南".into()));
    assert!(!body.starts_with("---"));

    let outline = extract_outline(SAMPLE_MD);
    assert_eq!(outline.len(), 4);
    assert_eq!(outline[0].level, 1);
    assert_eq!(outline[1].text, "Math & Code");
    assert_eq!(outline[1].slug, "math-code");
    assert_eq!(outline[3].slug, "math-code-1"); // Duplicate heading gets unique suffix

    let fns = extract_footnotes(SAMPLE_MD);
    assert_eq!(fns.len(), 1);
    assert_eq!(fns[0].label, "1");
    assert_eq!(fns[0].content, "Pure Rust footnote content.");
}

#[test]
fn test_markdown_to_html_extensions() {
    let html = markdown_to_html(SAMPLE_MD, &RenderOptions::default());
    assert!(html.contains("<nav class=\"md-toc\">"));
    assert!(html.contains("🚀"));
    assert!(html.contains("<mark>Rust-powered</mark>"));
    assert!(html.contains("<sub>2</sub>"));
    assert!(html.contains("<sup>2</sup>"));
    assert!(html.contains("md-alert-tip"));
    assert!(html.contains("math-inline"));
    assert!(html.contains("math-display"));
    assert!(html.contains("task-list-item-checkbox"));
    // Emoji inside fenced code block must remain literal
    assert!(html.contains("// :rocket: inside code must NOT be replaced"));
}

#[test]
fn test_emoji_lookup_and_search() {
    assert_eq!(lookup_emoji("rocket"), Some("🚀"));
    assert_eq!(lookup_emoji(":crab:"), Some("🦀"));
    let res = search_emoji("rock", 5);
    assert!(!res.is_empty());
    assert_eq!(res[0].shortcode, "rocket");

    let replaced = replace_emoji_shortcodes("Hi :smile: and `:smile:`");
    assert_eq!(replaced, "Hi 😄 and `:smile:`");
}

#[test]
fn test_cjk_aware_stats() {
    let stats = compute_stats("Hello world 你好世界\n\n# Title\n\n```rust\nlet x = 1;\n```");
    assert_eq!(stats.cjk_chars, 4);
    assert!(stats.non_cjk_words >= 4); // Hello, world, Title, let, x, 1
    assert_eq!(stats.headings_count, 1);
    assert_eq!(stats.code_blocks_count, 1);
    assert!(stats.reading_time_seconds > 0 || stats.reading_time_minutes > 0);
}

#[test]
fn test_markdown_table_formatter() {
    let ugly = "| A | B |\n|---|---:|\n| hello | 1 |\n| x | 12345 |\n";
    let formatted = format_markdown(ugly, false);
    assert!(formatted.contains("| hello |     1 |"));
    assert!(formatted.contains("| x     | 12345 |"));
    let crlf = format_markdown(ugly, true);
    assert!(crlf.contains("\r\n"));
}

#[test]
fn test_workspace_tree_articles_quick_open_and_search() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let f1 = create_file_in_dir(root, "notes.md").unwrap();
    fs::write(&f1, "# Rust Notes\n\nTypora in Rust is blazing fast.\n").unwrap();
    let sub = root.join("guides");
    fs::create_dir_all(&sub).unwrap();
    let f2 = create_file_in_dir(&sub, "architecture.md").unwrap();
    fs::write(&f2, "# Architecture\n\nUsing ProseMirror + Tauri + Rust.\n").unwrap();

    let tree = scan_file_tree(root, true, 5).unwrap();
    assert_eq!(tree.children.len(), 2); // guides dir first, then notes.md
    assert!(tree.children[0].is_dir);
    assert_eq!(tree.children[0].name, "guides");

    let articles = list_articles(root, Some("Rust")).unwrap();
    assert_eq!(articles.len(), 2);

    let qo = quick_open_search(root, "arch", 10).unwrap();
    assert_eq!(qo.len(), 1);
    assert_eq!(qo[0].name, "architecture.md");

    let search = search_workspace(
        root,
        &SearchOptions {
            query: "blazing".into(),
            case_sensitive: false,
            whole_word: true,
            use_regex: false,
            max_results: Some(50),
        },
    )
    .unwrap();
    assert_eq!(search.len(), 1);
    assert_eq!(search[0].matches[0].line, 3);

    let renamed = rename_path(&f1, "rust-notes.md").unwrap();
    assert!(renamed.exists());
}

#[test]
fn test_assets_save_and_import() {
    let dir = tempdir().unwrap();
    let doc = dir.path().join("my-doc.md");
    fs::write(&doc, "# Doc").unwrap();

    // 1x1 transparent PNG in base64
    let png_b64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    let saved = save_image_base64(
        Some(&doc),
        png_b64,
        "png",
        &ImageInsertAction::CopyToFilenameAssets,
        None,
        true,
    )
    .unwrap();

    assert!(saved.markdown_path.starts_with("./my-doc.assets/image-"));
    assert!(std::path::Path::new(&saved.absolute_path).exists());

    let imported = import_local_image(
        Some(&doc),
        std::path::Path::new(&saved.absolute_path),
        &ImageInsertAction::CopyToAssetsFolder,
        None,
        true,
    )
    .unwrap();
    assert!(imported.markdown_path.starts_with("./assets/"));
}

#[test]
fn test_settings_themes_and_recovery() {
    let dir = tempdir().unwrap();
    let cfg = dir.path().join("settings.json");
    let mut s = AppSettings::default();
    s.theme = "night".into();
    push_recent(&mut s.recent_files, "a.md", 10);
    push_recent(&mut s.recent_files, "b.md", 10);
    push_recent(&mut s.recent_files, "a.md", 10);
    assert_eq!(s.recent_files, vec!["a.md", "b.md"]);

    save_settings_to(&cfg, &s).unwrap();
    let loaded = load_settings_from(&cfg);
    assert_eq!(loaded.theme, "night");

    let rec_dir = dir.path().join("recovery");
    save_recovery_draft(&rec_dir, "doc-1", None, "Untitled".into(), "# Draft".into()).unwrap();
    let drafts = list_recovery_drafts(&rec_dir);
    assert_eq!(drafts.len(), 1);
    assert_eq!(drafts[0].content, "# Draft");
    clear_recovery_draft(&rec_dir, "doc-1").unwrap();
    assert!(list_recovery_drafts(&rec_dir).is_empty());

    let theme_dir = dir.path().join("themes");
    fs::create_dir_all(&theme_dir).unwrap();
    fs::write(theme_dir.join("solarized-dark.css"), "#write { color: #839496; }").unwrap();
    let themes = list_all_themes(Some(&theme_dir));
    assert!(themes.iter().any(|t| t.id == "custom:solarized-dark" && t.is_dark));
    let css = load_custom_theme_css("custom:solarized-dark", Some(&theme_dir))
        .unwrap()
        .unwrap();
    assert!(css.contains("#839496"));
}

#[test]
fn test_all_pure_rust_exporters() {
    let opts = ExportOptions {
        title: "OpenMD Spec".into(),
        author: "Tester".into(),
        theme: "github".into(),
        ..ExportOptions::default()
    };

    // 1. HTML (styled + unstyled)
    let html_bytes = export_to_bytes(SAMPLE_MD, &ExportFormat::Html, &opts).unwrap();
    let html = String::from_utf8(html_bytes).unwrap();
    assert!(html.contains("<style>"));
    assert!(html.contains("katex"));

    let html_plain = String::from_utf8(
        export_to_bytes(SAMPLE_MD, &ExportFormat::HtmlUnstyled, &opts).unwrap(),
    )
    .unwrap();
    assert!(!html_plain.contains("<style>"));

    // 2. DOCX (valid zip archive containing word/document.xml)
    let docx_bytes = export_to_bytes(SAMPLE_MD, &ExportFormat::Docx, &opts).unwrap();
    let mut docx_zip = zip::ZipArchive::new(Cursor::new(docx_bytes)).unwrap();
    assert!(docx_zip.by_name("word/document.xml").is_ok());
    assert!(docx_zip.by_name("word/styles.xml").is_ok());

    // 3. EPUB 3 (valid zip archive with mimetype + nav + chapter1)
    let epub_bytes = export_to_bytes(SAMPLE_MD, &ExportFormat::Epub, &opts).unwrap();
    let mut epub_zip = zip::ZipArchive::new(Cursor::new(epub_bytes)).unwrap();
    assert!(epub_zip.by_name("mimetype").is_ok());
    assert!(epub_zip.by_name("OEBPS/nav.xhtml").is_ok());
    assert!(epub_zip.by_name("OEBPS/chapter1.xhtml").is_ok());

    // 4. LaTeX
    let tex = String::from_utf8(export_to_bytes(SAMPLE_MD, &ExportFormat::Latex, &opts).unwrap())
        .unwrap();
    assert!(tex.contains("\\documentclass"));
    assert!(tex.contains("\\section{"));
    assert!(tex.contains("a^2 + b^2 = c^2"));

    // 5. RTF (with CJK Unicode escape)
    let rtf =
        String::from_utf8(export_to_bytes(SAMPLE_MD, &ExportFormat::Rtf, &opts).unwrap()).unwrap();
    assert!(rtf.starts_with("{\\rtf1"));
    assert!(rtf.contains("\\u"));

    // 6. RST, MediaWiki, PlainText, AST JSON
    let rst =
        String::from_utf8(export_to_bytes(SAMPLE_MD, &ExportFormat::Rst, &opts).unwrap()).unwrap();
    assert!(rst.contains(".. code-block:: rust"));

    let wiki = String::from_utf8(
        export_to_bytes(SAMPLE_MD, &ExportFormat::MediaWiki, &opts).unwrap(),
    )
    .unwrap();
    assert!(wiki.contains("= OpenMD"));

    let txt = String::from_utf8(
        export_to_bytes(SAMPLE_MD, &ExportFormat::PlainText, &opts).unwrap(),
    )
    .unwrap();
    assert!(txt.contains("Welcome to OpenMD"));

    let ast_json = String::from_utf8(
        export_to_bytes(SAMPLE_MD, &ExportFormat::AstJson, &opts).unwrap(),
    )
    .unwrap();
    assert!(ast_json.contains("\"kind\": \"Document\""));
    let ast = parse_to_ast(SAMPLE_MD);
    assert_eq!(ast.kind, "Document");
}

#[test]
fn test_multi_encoding_roundtrip_and_detection() {
    let list = supported_encodings();
    assert!(list.iter().any(|e| e.id == "utf-8"));
    assert!(list.iter().any(|e| e.id == "gbk"));
    assert!(list.iter().any(|e| e.id == "utf-16le"));

    let zh_text = "# 你好 OpenMD\n多编码测试：简体中文 + English 123\n";
    for enc in ["utf-8", "utf-8-bom", "gbk", "gb18030", "utf-16le", "utf-16be"] {
        let bytes = encode_text(zh_text, Some(enc)).unwrap();
        let (decoded, used) = decode_bytes(&bytes, Some(enc)).unwrap();
        assert_eq!(used, enc);
        assert_eq!(decoded, zh_text, "round-trip failed for {}", enc);
    }

    // Auto-detection checks
    let utf8_bom = encode_text(zh_text, Some("utf-8-bom")).unwrap();
    assert_eq!(detect_encoding(&utf8_bom), "utf-8-bom");

    let utf16le = encode_text(zh_text, Some("utf-16le")).unwrap();
    assert_eq!(detect_encoding(&utf16le), "utf-16le");

    let gbk_bytes = encode_text(zh_text, Some("gbk")).unwrap();
    assert_eq!(detect_encoding(&gbk_bytes), "gb18030");

    // File read/write with explicit encoding
    let dir = tempdir().unwrap();
    let gbk_file = dir.path().join("legacy-gbk.md");
    write_file_with_encoding(&gbk_file, zh_text, Some("gbk")).unwrap();
    let (reopened, enc_used) = read_file_with_encoding(&gbk_file, Some("gbk")).unwrap();
    assert_eq!(enc_used, "gbk");
    assert_eq!(reopened, zh_text);
}
