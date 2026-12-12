use crate::{Result, OpenMdError};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use chrono::Local;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ImageInsertAction {
    KeepOriginal,
    CopyToAssetsFolder,
    CopyToFilenameAssets,
    CopyToCustomFolder,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedImageResult {
    pub absolute_path: String,
    pub markdown_path: String,
}

fn target_assets_dir(
    doc_path: Option<&Path>,
    action: &ImageInsertAction,
    custom_folder: Option<&str>,
) -> Result<PathBuf> {
    let base_dir = doc_path
        .and_then(|p| p.parent())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            dirs::data_local_dir()
                .unwrap_or_else(std::env::temp_dir)
                .join("openmd")
                .join("unsaved-assets")
        });

    let folder = match action {
        ImageInsertAction::KeepOriginal | ImageInsertAction::CopyToAssetsFolder => {
            base_dir.join("assets")
        }
        ImageInsertAction::CopyToFilenameAssets => {
            let stem = doc_path
                .and_then(|p| p.file_stem())
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| "untitled".to_string());
            base_dir.join(format!("{}.assets", stem))
        }
        ImageInsertAction::CopyToCustomFolder => {
            let custom = custom_folder.unwrap_or("./assets");
            let replaced = if let Some(dp) = doc_path {
                let stem = dp
                    .file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| "untitled".to_string());
                custom.replace("${filename}", &stem)
            } else {
                custom.replace("${filename}", "untitled")
            };
            let p = PathBuf::from(&replaced);
            if p.is_absolute() {
                p
            } else {
                base_dir.join(p)
            }
        }
    };

    fs::create_dir_all(&folder)?;
    Ok(folder)
}

fn format_markdown_image_path(
    saved_path: &Path,
    doc_path: Option<&Path>,
    prefer_relative: bool,
) -> String {
    if prefer_relative {
        if let Some(doc_dir) = doc_path.and_then(|p| p.parent()) {
            if let Ok(rel) = saved_path.strip_prefix(doc_dir) {
                return format!("./{}", rel.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    saved_path.to_string_lossy().replace('\\', "/")
}

/// Save raw image bytes (e.g., from clipboard paste or drag-and-drop) to the configured assets folder.
pub fn save_image_bytes(
    doc_path: Option<&Path>,
    bytes: &[u8],
    extension: &str,
    action: &ImageInsertAction,
    custom_folder: Option<&str>,
    prefer_relative: bool,
) -> Result<SavedImageResult> {
    let dir = target_assets_dir(doc_path, action, custom_folder)?;
    let ext = extension
        .trim_start_matches('.')
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>();
    let ext = if ext.is_empty() { "png".to_string() } else { ext };

    let ts = Local::now().format("%Y%m%d%H%M%S%3f");
    let filename = format!("image-{}.{}", ts, ext);
    let dest = dir.join(filename);
    fs::write(&dest, bytes)?;

    let markdown_path = format_markdown_image_path(&dest, doc_path, prefer_relative);
    Ok(SavedImageResult {
        absolute_path: dest.to_string_lossy().to_string(),
        markdown_path,
    })
}

/// Save a base64-encoded image (or data URL `data:image/png;base64,...`).
pub fn save_image_base64(
    doc_path: Option<&Path>,
    data_or_url: &str,
    default_ext: &str,
    action: &ImageInsertAction,
    custom_folder: Option<&str>,
    prefer_relative: bool,
) -> Result<SavedImageResult> {
    let (ext, b64) = if let Some(rest) = data_or_url.strip_prefix("data:") {
        if let Some((header, payload)) = rest.split_once(',') {
            let detected_ext = if header.contains("jpeg") || header.contains("jpg") {
                "jpg"
            } else if header.contains("webp") {
                "webp"
            } else if header.contains("gif") {
                "gif"
            } else if header.contains("svg") {
                "svg"
            } else {
                "png"
            };
            (detected_ext, payload)
        } else {
            (default_ext, data_or_url)
        }
    } else {
        (default_ext, data_or_url)
    };

    let bytes = STANDARD
        .decode(b64.trim())
        .map_err(|e| OpenMdError::InvalidInput(format!("Invalid base64 image data: {}", e)))?;

    save_image_bytes(doc_path, &bytes, ext, action, custom_folder, prefer_relative)
}

/// Handle inserting an existing local image file according to Typora's image preferences.
pub fn import_local_image(
    doc_path: Option<&Path>,
    source_image: &Path,
    action: &ImageInsertAction,
    custom_folder: Option<&str>,
    prefer_relative: bool,
) -> Result<SavedImageResult> {
    if !source_image.exists() {
        return Err(OpenMdError::InvalidInput(format!(
            "Image not found: {}",
            source_image.display()
        )));
    }

    if *action == ImageInsertAction::KeepOriginal {
        let md_path = format_markdown_image_path(source_image, doc_path, prefer_relative);
        return Ok(SavedImageResult {
            absolute_path: source_image.to_string_lossy().to_string(),
            markdown_path: md_path,
        });
    }

    let dir = target_assets_dir(doc_path, action, custom_folder)?;
    let orig_name = source_image
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "image.png".to_string());

    let mut dest = dir.join(&orig_name);
    if dest.exists() {
        let stem = source_image
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "image".to_string());
        let ext = source_image
            .extension()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "png".to_string());
        let ts = Local::now().format("%Y%m%d%H%M%S");
        dest = dir.join(format!("{}-{}.{}", stem, ts, ext));
    }

    fs::copy(source_image, &dest)?;
    let markdown_path = format_markdown_image_path(&dest, doc_path, prefer_relative);

    Ok(SavedImageResult {
        absolute_path: dest.to_string_lossy().to_string(),
        markdown_path,
    })
}

/// Resolve a Markdown image src (relative or absolute) into an absolute filesystem path if local.
pub fn resolve_local_image_path(doc_path: Option<&Path>, src: &str) -> Option<PathBuf> {
    let trimmed = src.trim();
    if trimmed.starts_with("http://")
        || trimmed.starts_with("https://")
        || trimmed.starts_with("data:")
    {
        return None;
    }

    let cleaned = trimmed.strip_prefix("file:///").unwrap_or(trimmed);
    let candidate = PathBuf::from(cleaned);
    if candidate.is_absolute() {
        return Some(candidate);
    }

    doc_path
        .and_then(|p| p.parent())
        .map(|dir| dir.join(candidate))
}
