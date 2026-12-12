use crate::markdown::extract_outline;
use crate::stats::compute_stats;
use crate::Result;
use chrono::{DateTime, Utc};
use regex::{Regex, RegexBuilder};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileNode {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub extension: Option<String>,
    pub modified: Option<i64>,
    pub size: u64,
    pub children: Vec<FileNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArticleSummary {
    pub title: String,
    pub file_name: String,
    pub path: String,
    pub relative_path: String,
    pub snippet: String,
    pub modified: i64,
    pub word_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuickOpenEntry {
    pub name: String,
    pub path: String,
    pub relative_path: String,
    pub score: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchOptions {
    pub query: String,
    pub case_sensitive: bool,
    pub whole_word: bool,
    pub use_regex: bool,
    pub max_results: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchMatch {
    pub line: usize,
    pub column: usize,
    pub length: usize,
    pub line_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchFileResult {
    pub file_name: String,
    pub path: String,
    pub relative_path: String,
    pub matches: Vec<SearchMatch>,
}

const IGNORED_DIRS: &[&str] = &[
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    "target",
    ".idea",
    ".vscode",
    "__pycache__",
    "dist",
    "build",
];

pub fn is_markdown_extension(ext: Option<&str>) -> bool {
    matches!(
        ext.map(|s| s.to_ascii_lowercase()).as_deref(),
        Some("md")
            | Some("markdown")
            | Some("mdown")
            | Some("mkdn")
            | Some("mkd")
            | Some("mdwn")
            | Some("mdx")
            | Some("txt")
    )
}

fn should_skip_dir(name: &str) -> bool {
    IGNORED_DIRS.contains(&name) || (name.starts_with('.') && name.len() > 1)
}

fn modified_epoch(meta: &fs::Metadata) -> Option<i64> {
    meta.modified().ok().map(|t| {
        let dt: DateTime<Utc> = t.into();
        dt.timestamp()
    })
}

pub fn scan_file_tree(root: &Path, markdown_only: bool, max_depth: usize) -> Result<FileNode> {
    scan_dir_recursive(root, markdown_only, 0, max_depth)
}

fn scan_dir_recursive(
    dir: &Path,
    markdown_only: bool,
    depth: usize,
    max_depth: usize,
) -> Result<FileNode> {
    let meta = fs::metadata(dir)?;
    let name = dir
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| dir.to_string_lossy().to_string());

    let mut children = Vec::new();

    if dir.is_dir() && depth < max_depth {
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                let fname = entry.file_name().to_string_lossy().to_string();
                if path.is_dir() {
                    if should_skip_dir(&fname) {
                        continue;
                    }
                    if let Ok(child) = scan_dir_recursive(&path, markdown_only, depth + 1, max_depth)
                    {
                        if !markdown_only || !child.children.is_empty() || depth < 1 {
                            children.push(child);
                        }
                    }
                } else {
                    if fname.starts_with('.') {
                        continue;
                    }
                    let ext = path
                        .extension()
                        .map(|e| e.to_string_lossy().to_string());
                    if markdown_only && !is_markdown_extension(ext.as_deref()) {
                        continue;
                    }
                    let fmeta = entry.metadata().ok();
                    children.push(FileNode {
                        name: fname,
                        path: path.to_string_lossy().to_string(),
                        is_dir: false,
                        extension: ext,
                        modified: fmeta.as_ref().and_then(modified_epoch),
                        size: fmeta.as_ref().map(|m| m.len()).unwrap_or(0),
                        children: Vec::new(),
                    });
                }
            }
        }

        // Sort directories first, then natural case-insensitive alphabetical
        children.sort_by(|a, b| match (a.is_dir, b.is_dir) {
            (true, false) => std::cmp::Ordering::Less,
            (false, true) => std::cmp::Ordering::Greater,
            _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
        });
    }

    Ok(FileNode {
        name,
        path: dir.to_string_lossy().to_string(),
        is_dir: dir.is_dir(),
        extension: None,
        modified: modified_epoch(&meta),
        size: meta.len(),
        children,
    })
}

/// List all Markdown articles in a workspace for Typora's Articles List view.
pub fn list_articles(root: &Path, filter: Option<&str>) -> Result<Vec<ArticleSummary>> {
    let filter_lc = filter.map(|f| f.trim().to_lowercase()).unwrap_or_default();
    let mut articles = Vec::new();

    for entry in WalkDir::new(root)
        .max_depth(8)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            if e.file_type().is_dir() {
                !should_skip_dir(&e.file_name().to_string_lossy())
            } else {
                true
            }
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path.extension().and_then(|e| e.to_str());
        if !is_markdown_extension(ext) {
            continue;
        }
        let file_name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let rel = path
            .strip_prefix(root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");

        let content = fs::read_to_string(path).unwrap_or_default();
        let outline = extract_outline(&content);
        let title = outline
            .first()
            .map(|h| h.text.clone())
            .filter(|t| !t.is_empty())
            .unwrap_or_else(|| {
                path.file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| file_name.clone())
            });

        let snippet: String = content
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && !l.starts_with('#') && *l != "---")
            .take(2)
            .collect::<Vec<_>>()
            .join(" ")
            .chars()
            .take(140)
            .collect();

        if !filter_lc.is_empty()
            && !title.to_lowercase().contains(&filter_lc)
            && !file_name.to_lowercase().contains(&filter_lc)
            && !snippet.to_lowercase().contains(&filter_lc)
        {
            continue;
        }

        let modified = entry
            .metadata()
            .ok()
            .and_then(|m| modified_epoch(&m))
            .unwrap_or(0);
        let stats = compute_stats(&content);

        articles.push(ArticleSummary {
            title,
            file_name,
            path: path.to_string_lossy().to_string(),
            relative_path: rel,
            snippet,
            modified,
            word_count: stats.words,
        });
    }

    // Most recently modified first
    articles.sort_by(|a, b| b.modified.cmp(&a.modified));
    Ok(articles)
}

/// Fuzzy search across workspace files for Typora's Quick Open (`Ctrl+P`).
pub fn quick_open_search(root: &Path, query: &str, limit: usize) -> Result<Vec<QuickOpenEntry>> {
    let q = query.trim().to_lowercase();
    let mut results = Vec::new();

    for entry in WalkDir::new(root)
        .max_depth(8)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            if e.file_type().is_dir() {
                !should_skip_dir(&e.file_name().to_string_lossy())
            } else {
                true
            }
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path.extension().and_then(|e| e.to_str());
        if !is_markdown_extension(ext) {
            continue;
        }
        let name = path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        let rel = path
            .strip_prefix(root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");

        if let Some(score) = fuzzy_score(&q, &name, &rel) {
            results.push(QuickOpenEntry {
                name,
                path: path.to_string_lossy().to_string(),
                relative_path: rel,
                score,
            });
        }
    }

    results.sort_by(|a, b| {
        b.score
            .cmp(&a.score)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    results.truncate(limit);
    Ok(results)
}

fn fuzzy_score(query: &str, name: &str, rel: &str) -> Option<i64> {
    if query.is_empty() {
        return Some(1);
    }
    let name_lc = name.to_lowercase();
    let rel_lc = rel.to_lowercase();

    if name_lc == query {
        return Some(1000);
    }
    if name_lc.starts_with(query) {
        return Some(500 - (name_lc.len() as i64));
    }
    if let Some(pos) = name_lc.find(query) {
        return Some(300 - (pos as i64) * 2);
    }
    if let Some(pos) = rel_lc.find(query) {
        return Some(150 - (pos as i64));
    }

    // Subsequence match on relative path
    let mut qi = query.chars().peekable();
    let mut score = 50i64;
    let mut streak = 0i64;
    for ch in rel_lc.chars() {
        if qi.peek() == Some(&ch) {
            qi.next();
            streak += 1;
            score += streak * 5;
        } else {
            streak = 0;
        }
    }
    if qi.peek().is_none() {
        Some(score)
    } else {
        None
    }
}

/// Full-text search across all Markdown files in a workspace (`Ctrl+Shift+F`).
pub fn search_workspace(root: &Path, opts: &SearchOptions) -> Result<Vec<SearchFileResult>> {
    if opts.query.is_empty() {
        return Ok(Vec::new());
    }

    let pattern = if opts.use_regex {
        opts.query.clone()
    } else {
        regex::escape(&opts.query)
    };
    let final_pattern = if opts.whole_word {
        format!(r"\b{}\b", pattern)
    } else {
        pattern
    };

    let re: Regex = RegexBuilder::new(&final_pattern)
        .case_insensitive(!opts.case_sensitive)
        .build()?;

    let max_results = opts.max_results.unwrap_or(500);
    let mut total_matches = 0usize;
    let mut file_results = Vec::new();

    for entry in WalkDir::new(root)
        .max_depth(8)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            if e.file_type().is_dir() {
                !should_skip_dir(&e.file_name().to_string_lossy())
            } else {
                true
            }
        })
        .flatten()
    {
        if total_matches >= max_results {
            break;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path.extension().and_then(|e| e.to_str());
        if !is_markdown_extension(ext) {
            continue;
        }

        let content = match fs::read_to_string(path) {
            Ok(c) => c,
            Err(_) => continue,
        };

        let mut matches = Vec::new();
        for (line_idx, line_str) in content.lines().enumerate() {
            for m in re.find_iter(line_str) {
                if total_matches >= max_results {
                    break;
                }
                let col = line_str[..m.start()].chars().count() + 1;
                let len = m.as_str().chars().count();
                matches.push(SearchMatch {
                    line: line_idx + 1,
                    column: col,
                    length: len,
                    line_text: line_str.chars().take(240).collect(),
                });
                total_matches += 1;
            }
        }

        if !matches.is_empty() {
            let file_name = path
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            let rel = path
                .strip_prefix(root)
                .unwrap_or(path)
                .to_string_lossy()
                .replace('\\', "/");

            file_results.push(SearchFileResult {
                file_name,
                path: path.to_string_lossy().to_string(),
                relative_path: rel,
                matches,
            });
        }
    }

    Ok(file_results)
}

pub fn create_file_in_dir(dir: &Path, name: &str) -> Result<PathBuf> {
    let clean = name.trim();
    if clean.is_empty() || clean.contains("..") {
        return Err(crate::OpenMdError::InvalidInput("Invalid file name".into()));
    }
    let path = dir.join(clean);
    if path.exists() {
        return Err(crate::OpenMdError::InvalidInput(format!(
            "File already exists: {}",
            path.display()
        )));
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&path, "")?;
    Ok(path)
}

pub fn create_folder_in_dir(dir: &Path, name: &str) -> Result<PathBuf> {
    let clean = name.trim();
    if clean.is_empty() || clean.contains("..") {
        return Err(crate::OpenMdError::InvalidInput("Invalid folder name".into()));
    }
    let path = dir.join(clean);
    fs::create_dir_all(&path)?;
    Ok(path)
}

pub fn rename_path(from: &Path, new_name: &str) -> Result<PathBuf> {
    let clean = new_name.trim();
    if clean.is_empty() || clean.contains('/') || clean.contains('\\') || clean.contains("..") {
        return Err(crate::OpenMdError::InvalidInput("Invalid new name".into()));
    }
    let parent = from
        .parent()
        .ok_or_else(|| crate::OpenMdError::InvalidInput("Cannot determine parent directory".into()))?;
    let to = parent.join(clean);
    fs::rename(from, &to)?;
    Ok(to)
}

pub fn delete_path(target: &Path) -> Result<()> {
    if target.is_dir() {
        fs::remove_dir_all(target)?;
    } else if target.exists() {
        fs::remove_file(target)?;
    }
    Ok(())
}
