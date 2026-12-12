pub mod docx;
pub mod epub;
pub mod html;
pub mod latex;
pub mod text;

use crate::{Result, OpenMdError};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ExportFormat {
    Html,
    HtmlUnstyled,
    Docx,
    Epub,
    Latex,
    Rtf,
    Rst,
    MediaWiki,
    PlainText,
    AstJson,
    PandocOdt,
    PandocOpml,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportOptions {
    pub title: String,
    pub author: String,
    pub theme: String,
    pub custom_css: Option<String>,
    pub include_katex_cdn: bool,
    pub include_mermaid_cdn: bool,
    pub pandoc_path: Option<String>,
}

impl Default for ExportOptions {
    fn default() -> Self {
        Self {
            title: "Untitled".into(),
            author: String::new(),
            theme: "github".into(),
            custom_css: None,
            include_katex_cdn: true,
            include_mermaid_cdn: true,
            pandoc_path: None,
        }
    }
}

pub fn export_to_bytes(
    markdown: &str,
    format: &ExportFormat,
    opts: &ExportOptions,
) -> Result<Vec<u8>> {
    match format {
        ExportFormat::Html => Ok(html::export_html(markdown, opts, true).into_bytes()),
        ExportFormat::HtmlUnstyled => Ok(html::export_html(markdown, opts, false).into_bytes()),
        ExportFormat::Docx => docx::export_docx(markdown, opts),
        ExportFormat::Epub => epub::export_epub(markdown, opts),
        ExportFormat::Latex => Ok(latex::export_latex(markdown, opts).into_bytes()),
        ExportFormat::Rtf => Ok(text::export_rtf(markdown, opts).into_bytes()),
        ExportFormat::Rst => Ok(text::export_rst(markdown).into_bytes()),
        ExportFormat::MediaWiki => Ok(text::export_mediawiki(markdown).into_bytes()),
        ExportFormat::PlainText => Ok(text::export_plain_text(markdown).into_bytes()),
        ExportFormat::AstJson => text::export_ast_json(markdown).map(|s| s.into_bytes()),
        ExportFormat::PandocOdt => export_via_pandoc_bytes(markdown, "odt", opts),
        ExportFormat::PandocOpml => export_via_pandoc_bytes(markdown, "opml", opts),
    }
}

pub fn export_to_file(
    markdown: &str,
    format: &ExportFormat,
    opts: &ExportOptions,
    output_path: &Path,
) -> Result<()> {
    let bytes = export_to_bytes(markdown, format, opts)?;
    if let Some(parent) = output_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(output_path, bytes)?;
    Ok(())
}

pub fn detect_pandoc(custom_path: Option<&str>) -> Option<String> {
    let candidate = custom_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("pandoc");
    let out = Command::new(candidate).arg("--version").output().ok()?;
    if out.status.success() {
        Some(candidate.to_string())
    } else {
        None
    }
}

fn export_via_pandoc_bytes(
    markdown: &str,
    target_format: &str,
    opts: &ExportOptions,
) -> Result<Vec<u8>> {
    let pandoc = detect_pandoc(opts.pandoc_path.as_deref()).ok_or_else(|| {
        OpenMdError::Export(
            "Pandoc is not installed or not configured in Preferences -> Export.".into(),
        )
    })?;

    let tmp_dir = std::env::temp_dir().join(format!("openmd-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&tmp_dir)?;
    let in_path = tmp_dir.join("input.md");
    let out_path = tmp_dir.join(format!("output.{}", target_format));
    fs::write(&in_path, markdown)?;

    let status = Command::new(&pandoc)
        .arg(&in_path)
        .arg("-f")
        .arg("markdown")
        .arg("-t")
        .arg(target_format)
        .arg("-o")
        .arg(&out_path)
        .status()
        .map_err(|e| OpenMdError::Export(format!("Failed to run pandoc: {}", e)))?;

    let result = if status.success() {
        fs::read(&out_path).map_err(OpenMdError::from)
    } else {
        Err(OpenMdError::Export(format!(
            "Pandoc exited with status {}",
            status
        )))
    };

    let _ = fs::remove_dir_all(&tmp_dir);
    result
}
