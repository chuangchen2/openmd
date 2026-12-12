use crate::watcher::{watch_single_file, watch_workspace_dir, WatcherState};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, State};
use openmd_core::assets::{
    import_local_image, resolve_local_image_path, save_image_base64, SavedImageResult,
};
use openmd_core::emoji::{search_emoji, EmojiEntry};
use openmd_core::encoding::{
    read_file_with_encoding, supported_encodings, write_file_with_encoding, EncodingInfo,
};
use openmd_core::export::{detect_pandoc, export_to_file, ExportFormat, ExportOptions};
use openmd_core::markdown::{
    extract_outline, format_markdown, markdown_to_html, HeadingItem, RenderOptions,
};
use openmd_core::settings::{
    clear_recovery_draft, list_recovery_drafts, load_settings, push_recent, recovery_dir,
    save_recovery_draft, save_settings, AppSettings, RecoveryDraft,
};
use openmd_core::stats::{compute_stats, DocumentStats};
use openmd_core::themes::{ensure_themes_dir, list_all_themes, load_custom_theme_css, ThemeInfo};
use openmd_core::workspace::{
    create_file_in_dir, create_folder_in_dir, delete_path, list_articles, quick_open_search,
    rename_path, scan_file_tree, search_workspace, ArticleSummary, FileNode, QuickOpenEntry,
    SearchFileResult, SearchOptions,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileReadResult {
    pub path: String,
    pub name: String,
    pub content: String,
    pub line_ending: String,
    pub encoding: String,
}

#[tauri::command]
pub fn list_encodings() -> Vec<EncodingInfo> {
    supported_encodings()
}

#[tauri::command]
pub fn read_file_text(path: String, encoding: Option<String>) -> Result<FileReadResult, String> {
    let p = PathBuf::from(&path);
    let (raw, resolved_encoding) = read_file_with_encoding(&p, encoding.as_deref())
        .map_err(|e| format!("Failed to read {}: {}", path, e))?;
    let line_ending = if raw.contains("\r\n") { "crlf" } else { "lf" }.to_string();
    let normalized = raw.replace("\r\n", "\n");
    let name = p
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Untitled.md".into());

    // Update recent files
    let mut settings = load_settings();
    push_recent(&mut settings.recent_files, &path, 20);
    let _ = save_settings(&settings);

    Ok(FileReadResult {
        path,
        name,
        content: normalized,
        line_ending,
        encoding: resolved_encoding,
    })
}

#[tauri::command]
pub fn write_file_text(
    path: String,
    content: String,
    line_ending: Option<String>,
    encoding: Option<String>,
) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let normalized = content.replace("\r\n", "\n");
    let final_text = match line_ending.as_deref() {
        Some("crlf") => normalized.replace('\n', "\r\n"),
        _ => normalized,
    };
    write_file_with_encoding(&p, &final_text, encoding.as_deref())
        .map_err(|e| format!("Failed to write {}: {}", path, e))?;

    let mut settings = load_settings();
    push_recent(&mut settings.recent_files, &path, 20);
    let _ = save_settings(&settings);

    Ok(())
}

#[tauri::command]
pub fn scan_workspace_tree(root: String, markdown_only: bool) -> Result<FileNode, String> {
    let mut settings = load_settings();
    push_recent(&mut settings.recent_folders, &root, 12);
    settings.last_opened_folder = Some(root.clone());
    let _ = save_settings(&settings);

    scan_file_tree(Path::new(&root), markdown_only, 8).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_workspace_articles(
    root: String,
    filter: Option<String>,
) -> Result<Vec<ArticleSummary>, String> {
    list_articles(Path::new(&root), filter.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn quick_open(root: String, query: String) -> Result<Vec<QuickOpenEntry>, String> {
    quick_open_search(Path::new(&root), &query, 40).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn search_in_workspace(
    root: String,
    options: SearchOptions,
) -> Result<Vec<SearchFileResult>, String> {
    search_workspace(Path::new(&root), &options).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_workspace_file(dir: String, name: String) -> Result<String, String> {
    create_file_in_dir(Path::new(&dir), &name)
        .map(|p| p.to_string_lossy().to_string())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_workspace_folder(dir: String, name: String) -> Result<String, String> {
    create_folder_in_dir(Path::new(&dir), &name)
        .map(|p| p.to_string_lossy().to_string())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn rename_workspace_item(from: String, new_name: String) -> Result<String, String> {
    rename_path(Path::new(&from), &new_name)
        .map(|p| p.to_string_lossy().to_string())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_workspace_item(target: String) -> Result<(), String> {
    delete_path(Path::new(&target)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let p = Path::new(&path);
        if p.is_dir() {
            Command::new("explorer")
                .arg(&path)
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            Command::new("explorer")
                .args(["/select,", &path])
                .spawn()
                .map_err(|e| e.to_string())?;
        }
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-R", &path])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        let dir = Path::new(&path)
            .parent()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or(path);
        Command::new("xdg-open")
            .arg(&dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn compute_doc_stats(markdown: String) -> DocumentStats {
    compute_stats(&markdown)
}

#[tauri::command]
pub fn extract_doc_outline(markdown: String) -> Vec<HeadingItem> {
    extract_outline(&markdown)
}

#[tauri::command]
pub fn format_doc_markdown(markdown: String, use_crlf: bool) -> String {
    format_markdown(&markdown, use_crlf)
}

#[tauri::command]
pub fn render_doc_html(markdown: String, options: Option<RenderOptions>) -> String {
    markdown_to_html(&markdown, &options.unwrap_or_default())
}

#[tauri::command]
pub fn search_emojis(query: String) -> Vec<EmojiEntry> {
    search_emoji(&query, 16)
}

#[tauri::command]
pub fn save_pasted_image(
    doc_path: Option<String>,
    data_url: String,
    ext: Option<String>,
) -> Result<SavedImageResult, String> {
    let settings = load_settings();
    let dp = doc_path.as_deref().map(Path::new);
    save_image_base64(
        dp,
        &data_url,
        ext.as_deref().unwrap_or("png"),
        &settings.image_action,
        Some(&settings.image_custom_folder),
        settings.image_prefer_relative,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn import_image_file(
    doc_path: Option<String>,
    source_path: String,
) -> Result<SavedImageResult, String> {
    let settings = load_settings();
    let dp = doc_path.as_deref().map(Path::new);
    import_local_image(
        dp,
        Path::new(&source_path),
        &settings.image_action,
        Some(&settings.image_custom_folder),
        settings.image_prefer_relative,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn read_local_image_data_url(
    doc_path: Option<String>,
    src: String,
) -> Result<Option<String>, String> {
    let dp = doc_path.as_deref().map(Path::new);
    let Some(resolved) = resolve_local_image_path(dp, &src) else {
        return Ok(None);
    };
    if !resolved.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&resolved).map_err(|e| e.to_string())?;
    let mime = match resolved
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("bmp") => "image/bmp",
        Some("ico") => "image/x-icon",
        _ => "image/png",
    };
    Ok(Some(format!("data:{};base64,{}", mime, STANDARD.encode(bytes))))
}

#[tauri::command]
pub fn get_settings() -> AppSettings {
    load_settings()
}

#[tauri::command]
pub fn update_settings(settings: AppSettings) -> Result<(), String> {
    save_settings(&settings).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_themes() -> Vec<ThemeInfo> {
    let _ = ensure_themes_dir();
    list_all_themes(None)
}

#[tauri::command]
pub fn get_custom_theme_css(theme_id: String) -> Result<Option<String>, String> {
    load_custom_theme_css(&theme_id, None).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_themes_folder() -> Result<String, String> {
    let dir = ensure_themes_dir().map_err(|e| e.to_string())?;
    let dir_str = dir.to_string_lossy().to_string();
    reveal_in_explorer(dir_str.clone())?;
    Ok(dir_str)
}

#[tauri::command]
pub fn export_document(
    markdown: String,
    format: ExportFormat,
    options: ExportOptions,
    output_path: String,
) -> Result<(), String> {
    export_to_file(&markdown, &format, &options, Path::new(&output_path))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn detect_pandoc_binary(custom_path: Option<String>) -> Option<String> {
    detect_pandoc(custom_path.as_deref())
}

#[tauri::command]
pub fn save_recovery(
    id: String,
    original_path: Option<String>,
    title: String,
    content: String,
) -> Result<(), String> {
    save_recovery_draft(&recovery_dir(), &id, original_path, title, content)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_recoveries() -> Vec<RecoveryDraft> {
    list_recovery_drafts(&recovery_dir())
}

#[tauri::command]
pub fn clear_recovery(id: String) -> Result<(), String> {
    clear_recovery_draft(&recovery_dir(), &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn watch_workspace(
    app: AppHandle,
    state: State<'_, WatcherState>,
    path: String,
) -> Result<(), String> {
    watch_workspace_dir(app, &state, PathBuf::from(path))
}

#[tauri::command]
pub fn watch_file(
    app: AppHandle,
    state: State<'_, WatcherState>,
    path: String,
) -> Result<(), String> {
    watch_single_file(app, &state, PathBuf::from(path))
}
