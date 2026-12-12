use crate::assets::ImageInsertAction;
use crate::Result;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppSettings {
    pub language: String,
    pub theme: String,
    pub font_family: String,
    pub code_font_family: String,
    pub font_size: u32,
    pub line_height: f32,
    pub max_width: u32,

    pub auto_save: bool,
    pub auto_save_interval_secs: u32,
    pub default_line_ending: String,
    pub indent_size: u8,
    pub use_tabs: bool,
    pub smart_punctuation: bool,
    pub auto_pair_brackets: bool,
    pub auto_pair_markdown: bool,

    pub focus_mode: bool,
    pub typewriter_mode: bool,
    pub source_mode: bool,
    pub show_status_bar: bool,
    pub show_line_numbers_in_code: bool,
    pub word_count_unit: String,

    pub enable_inline_math: bool,
    pub enable_subscript: bool,
    pub enable_superscript: bool,
    pub enable_highlight: bool,
    pub enable_diagrams: bool,
    pub enable_emoji: bool,
    pub enable_html: bool,
    pub heading_auto_number: bool,

    pub image_action: ImageInsertAction,
    pub image_custom_folder: String,
    pub image_prefer_relative: bool,
    pub image_apply_to_local: bool,

    pub pandoc_path: String,
    pub recent_files: Vec<String>,
    pub recent_folders: Vec<String>,
    pub last_opened_folder: Option<String>,
    pub sidebar_visible: bool,
    pub sidebar_tab: String,
    pub sidebar_width: u32,
    pub zoom_level: f32,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: "zh-CN".into(),
            theme: "github".into(),
            font_family: String::new(),
            code_font_family: "\"JetBrains Mono\", \"Fira Code\", Consolas, monospace".into(),
            font_size: 16,
            line_height: 1.7,
            max_width: 860,

            auto_save: true,
            auto_save_interval_secs: 30,
            default_line_ending: "lf".into(),
            indent_size: 2,
            use_tabs: false,
            smart_punctuation: false,
            auto_pair_brackets: true,
            auto_pair_markdown: true,

            focus_mode: false,
            typewriter_mode: false,
            source_mode: false,
            show_status_bar: true,
            show_line_numbers_in_code: true,
            word_count_unit: "words".into(),

            enable_inline_math: true,
            enable_subscript: true,
            enable_superscript: true,
            enable_highlight: true,
            enable_diagrams: true,
            enable_emoji: true,
            enable_html: true,
            heading_auto_number: false,

            image_action: ImageInsertAction::CopyToFilenameAssets,
            image_custom_folder: "./assets".into(),
            image_prefer_relative: true,
            image_apply_to_local: true,

            pandoc_path: String::new(),
            recent_files: Vec::new(),
            recent_folders: Vec::new(),
            last_opened_folder: None,
            sidebar_visible: true,
            sidebar_tab: "outline".into(),
            sidebar_width: 260,
            zoom_level: 1.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecoveryDraft {
    pub id: String,
    pub original_path: Option<String>,
    pub title: String,
    pub content: String,
    pub saved_at: i64,
}

pub fn config_dir() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("openmd")
}

pub fn settings_path() -> PathBuf {
    config_dir().join("settings.json")
}

pub fn recovery_dir() -> PathBuf {
    config_dir().join("recovery")
}

pub fn load_settings_from(path: &Path) -> AppSettings {
    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str::<AppSettings>(&raw) {
            return parsed;
        }
    }
    AppSettings::default()
}

pub fn save_settings_to(path: &Path, settings: &AppSettings) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string_pretty(settings)?;
    fs::write(path, json)?;
    Ok(())
}

pub fn load_settings() -> AppSettings {
    load_settings_from(&settings_path())
}

pub fn save_settings(settings: &AppSettings) -> Result<()> {
    save_settings_to(&settings_path(), settings)
}

pub fn push_recent(list: &mut Vec<String>, item: &str, max_len: usize) {
    list.retain(|x| x != item);
    list.insert(0, item.to_string());
    list.truncate(max_len);
}

pub fn save_recovery_draft(
    dir: &Path,
    id: &str,
    original_path: Option<String>,
    title: String,
    content: String,
) -> Result<()> {
    fs::create_dir_all(dir)?;
    let draft = RecoveryDraft {
        id: id.to_string(),
        original_path,
        title,
        content,
        saved_at: Utc::now().timestamp(),
    };
    let safe_id: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let path = dir.join(format!("{}.json", safe_id));
    fs::write(path, serde_json::to_string_pretty(&draft)?)?;
    Ok(())
}

pub fn list_recovery_drafts(dir: &Path) -> Vec<RecoveryDraft> {
    let mut drafts = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("json") {
                if let Ok(raw) = fs::read_to_string(&p) {
                    if let Ok(d) = serde_json::from_str::<RecoveryDraft>(&raw) {
                        drafts.push(d);
                    }
                }
            }
        }
    }
    drafts.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
    drafts
}

pub fn clear_recovery_draft(dir: &Path, id: &str) -> Result<()> {
    let safe_id: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let path = dir.join(format!("{}.json", safe_id));
    if path.exists() {
        fs::remove_file(path)?;
    }
    Ok(())
}
