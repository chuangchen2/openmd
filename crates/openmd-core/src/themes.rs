use crate::Result;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemeInfo {
    pub id: String,
    pub name: String,
    pub is_dark: bool,
    pub is_builtin: bool,
    pub description: String,
    pub css_path: Option<String>,
}

pub fn builtin_themes() -> Vec<ThemeInfo> {
    vec![
        ThemeInfo {
            id: "github".into(),
            name: "GitHub".into(),
            is_dark: false,
            is_builtin: true,
            description: "Clean modern technical documentation theme".into(),
            css_path: None,
        },
        ThemeInfo {
            id: "night".into(),
            name: "Night".into(),
            is_dark: true,
            is_builtin: true,
            description: "Comfortable dark charcoal theme for night writing".into(),
            css_path: None,
        },
        ThemeInfo {
            id: "newsprint".into(),
            name: "Newsprint".into(),
            is_dark: false,
            is_builtin: true,
            description: "Classic editorial serif paper theme".into(),
            css_path: None,
        },
        ThemeInfo {
            id: "pixyll".into(),
            name: "Pixyll".into(),
            is_dark: false,
            is_builtin: true,
            description: "Minimalist typographic blog theme".into(),
            css_path: None,
        },
        ThemeInfo {
            id: "whitey".into(),
            name: "Whitey".into(),
            is_dark: false,
            is_builtin: true,
            description: "Warm minimal paper theme".into(),
            css_path: None,
        },
        ThemeInfo {
            id: "gothic".into(),
            name: "Gothic".into(),
            is_dark: false,
            is_builtin: true,
            description: "Crisp high-contrast geometric sans-serif theme".into(),
            css_path: None,
        },
    ]
}

pub fn themes_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("openmd").join("themes")
}

pub fn ensure_themes_dir() -> Result<PathBuf> {
    let dir = themes_dir();
    fs::create_dir_all(&dir)?;
    let readme = dir.join("README.txt");
    if !readme.exists() {
        let _ = fs::write(
            &readme,
            "Drop any custom Typora-compatible .css theme files into this folder.\n\
             They will automatically appear in the Themes menu inside OpenMD.\n\
             Target #write (the editor canvas) and CSS variables (--bg-color, --text-color, --accent-color).\n",
        );
    }
    Ok(dir)
}

pub fn list_all_themes(custom_dir: Option<&Path>) -> Vec<ThemeInfo> {
    let mut themes = builtin_themes();
    let dir = custom_dir.map(PathBuf::from).unwrap_or_else(themes_dir);

    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("css") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    let id = format!("custom:{}", stem.to_lowercase());
                    let display = stem
                        .replace(['-', '_'], " ")
                        .split_whitespace()
                        .map(|w| {
                            let mut c = w.chars();
                            match c.next() {
                                None => String::new(),
                                Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
                            }
                        })
                        .collect::<Vec<_>>()
                        .join(" ");
                    let is_dark = stem.to_lowercase().contains("dark")
                        || stem.to_lowercase().contains("night");
                    themes.push(ThemeInfo {
                        id,
                        name: display,
                        is_dark,
                        is_builtin: false,
                        description: "Custom user CSS theme".into(),
                        css_path: Some(path.to_string_lossy().to_string()),
                    });
                }
            }
        }
    }

    themes
}

pub fn load_custom_theme_css(theme_id: &str, custom_dir: Option<&Path>) -> Result<Option<String>> {
    if let Some(stem) = theme_id.strip_prefix("custom:") {
        let dir = custom_dir.map(PathBuf::from).unwrap_or_else(themes_dir);
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) == Some("css") {
                    if let Some(s) = path.file_stem().and_then(|s| s.to_str()) {
                        if s.eq_ignore_ascii_case(stem) {
                            return Ok(Some(fs::read_to_string(path)?));
                        }
                    }
                }
            }
        }
    }
    Ok(None)
}

/// Built-in standalone CSS used when exporting to HTML.
pub fn export_theme_css(theme_id: &str) -> String {
    let base = r#"
* { box-sizing: border-box; }
html { font-size: 16px; }
body {
  margin: 0;
  padding: 2rem 1.5rem 4rem;
  font-family: var(--font-body);
  background: var(--bg);
  color: var(--fg);
  line-height: 1.7;
  -webkit-font-smoothing: antialiased;
}
#write {
  max-width: 860px;
  margin: 0 auto;
}
h1, h2, h3, h4, h5, h6 {
  font-family: var(--font-heading, var(--font-body));
  color: var(--heading, var(--fg));
  margin-top: 1.5em;
  margin-bottom: 0.7em;
  font-weight: 600;
  line-height: 1.3;
}
h1 { font-size: 2.1em; border-bottom: 1px solid var(--border); padding-bottom: 0.3em; }
h2 { font-size: 1.65em; border-bottom: 1px solid var(--border); padding-bottom: 0.25em; }
h3 { font-size: 1.35em; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
blockquote {
  margin: 1em 0;
  padding: 0.5em 1em;
  border-left: 4px solid var(--quote-border);
  background: var(--quote-bg);
  color: var(--muted);
}
.md-alert { border-left-width: 4px; border-radius: 4px; padding: 0.75em 1em; }
.md-alert-title { font-weight: 700; margin: 0 0 0.4em; }
.md-alert-note { border-left-color: #2563eb; background: rgba(37, 99, 235, 0.08); }
.md-alert-tip { border-left-color: #16a34a; background: rgba(22, 163, 74, 0.08); }
.md-alert-important { border-left-color: #9333ea; background: rgba(147, 51, 234, 0.08); }
.md-alert-warning { border-left-color: #d97706; background: rgba(217, 119, 6, 0.08); }
.md-alert-caution { border-left-color: #dc2626; background: rgba(220, 38, 38, 0.08); }
code {
  font-family: "JetBrains Mono", "Fira Code", Consolas, monospace;
  font-size: 0.9em;
  background: var(--code-bg);
  padding: 0.15em 0.35em;
  border-radius: 4px;
}
pre {
  background: var(--code-bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 0.9em 1.1em;
  overflow-x: auto;
  line-height: 1.5;
}
pre code { background: transparent; padding: 0; font-size: 0.88em; }
table {
  border-collapse: collapse;
  width: 100%;
  margin: 1.2em 0;
}
th, td {
  border: 1px solid var(--border);
  padding: 0.5em 0.8em;
}
thead th { background: var(--table-head); font-weight: 600; }
tbody tr:nth-child(even) { background: var(--table-stripe); }
img { max-width: 100%; height: auto; border-radius: 4px; }
hr { border: 0; border-top: 1px solid var(--border); margin: 1.8em 0; }
mark { background: #fef08a; color: #111; padding: 0 0.2em; border-radius: 2px; }
.md-meta-block {
  font-size: 0.85em;
  color: var(--muted);
  border-left: 3px solid var(--accent);
}
.md-toc {
  background: var(--code-bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 0.8em 1.2em;
  margin: 1em 0;
}
.md-toc-list { list-style: none; padding-left: 0; margin: 0; }
.md-toc-h2 { padding-left: 1em; }
.md-toc-h3 { padding-left: 2em; }
.md-toc-h4 { padding-left: 3em; }
.md-toc-h5 { padding-left: 4em; }
.md-toc-h6 { padding-left: 5em; }
.footnote-def { font-size: 0.9em; color: var(--muted); border-top: 1px dashed var(--border); padding-top: 0.4em; margin-top: 0.6em; }
@media print {
  body { background: #fff !important; color: #111 !important; padding: 0; }
  pre, blockquote, table { page-break-inside: avoid; }
}
"#;

    let vars = match theme_id {
        "night" => r#":root {
  --bg: #282c34; --fg: #d7dae0; --heading: #f0f4f8; --muted: #9da5b4;
  --accent: #61afef; --border: #3e4451; --code-bg: #21252b;
  --quote-border: #5c6370; --quote-bg: rgba(255,255,255,0.03);
  --table-head: #2c313c; --table-stripe: rgba(255,255,255,0.02);
  --font-body: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}"#,
        "newsprint" => r#":root {
  --bg: #f3f2ee; --fg: #1f0909; --heading: #111; --muted: #6e6a63;
  --accent: #065588; --border: #d5d1c8; --code-bg: #e9e6de;
  --quote-border: #8b8579; --quote-bg: rgba(0,0,0,0.02);
  --table-head: #e7e4dc; --table-stripe: rgba(0,0,0,0.015);
  --font-body: "PT Serif", Georgia, "Noto Serif SC", serif;
}"#,
        "pixyll" => r#":root {
  --bg: #ffffff; --fg: #333333; --heading: #222222; --muted: #7a7a7a;
  --accent: #0076df; --border: #e5e5e5; --code-bg: #f7f7f7;
  --quote-border: #7a7a7a; --quote-bg: #fafafa;
  --table-head: #f3f3f3; --table-stripe: #fafafa;
  --font-body: "Merriweather", Georgia, serif;
  --font-heading: "Lato", -apple-system, sans-serif;
}"#,
        "whitey" => r#":root {
  --bg: #fdfdfd; --fg: #363636; --heading: #222222; --muted: #777777;
  --accent: #4183c4; --border: #e6e6e6; --code-bg: #f5f5f5;
  --quote-border: #cccccc; --quote-bg: #f9f9f9;
  --table-head: #f0f0f0; --table-stripe: #fafafa;
  --font-body: "Vollkorn", Georgia, "Songti SC", serif;
}"#,
        "gothic" => r#":root {
  --bg: #fcfcfc; --fg: #2c2c2c; --heading: #111111; --muted: #777777;
  --accent: #0e7490; --border: #dddddd; --code-bg: #f2f4f6;
  --quote-border: #0e7490; --quote-bg: #f4f8f9;
  --table-head: #edf2f4; --table-stripe: #f9fbfb;
  --font-body: "Century Gothic", "Avenir Next", "PingFang SC", sans-serif;
}"#,
        _ => r#":root {
  --bg: #ffffff; --fg: #24292f; --heading: #1f2328; --muted: #57606a;
  --accent: #0969da; --border: #d0d7de; --code-bg: #f6f8fa;
  --quote-border: #d0d7de; --quote-bg: #f6f8fa;
  --table-head: #f6f8fa; --table-stripe: #f9fafb;
  --font-body: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}"#,
    };

    format!("{}\n{}", vars, base)
}
