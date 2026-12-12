use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
pub struct FsChangePayload {
    pub kind: String,
    pub paths: Vec<String>,
}

pub struct WatcherState {
    pub workspace_watcher: Mutex<Option<RecommendedWatcher>>,
    pub file_watcher: Mutex<Option<RecommendedWatcher>>,
}

impl Default for WatcherState {
    fn default() -> Self {
        Self {
            workspace_watcher: Mutex::new(None),
            file_watcher: Mutex::new(None),
        }
    }
}

pub fn watch_workspace_dir(
    app: AppHandle,
    state: &WatcherState,
    dir: PathBuf,
) -> Result<(), String> {
    let app_clone = app.clone();
    let mut watcher = RecommendedWatcher::new(
        move |res: notify::Result<Event>| {
            if let Ok(event) = res {
                let paths: Vec<String> = event
                    .paths
                    .iter()
                    .map(|p| p.to_string_lossy().to_string())
                    .collect();
                if !paths.is_empty() {
                    let payload = FsChangePayload {
                        kind: format!("{:?}", event.kind),
                        paths,
                    };
                    let _ = app_clone.emit("fs-workspace-changed", payload);
                }
            }
        },
        Config::default(),
    )
    .map_err(|e| e.to_string())?;

    watcher
        .watch(&dir, RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;

    let mut guard = state.workspace_watcher.lock().map_err(|e| e.to_string())?;
    *guard = Some(watcher);
    Ok(())
}

pub fn watch_single_file(
    app: AppHandle,
    state: &WatcherState,
    file: PathBuf,
) -> Result<(), String> {
    let app_clone = app.clone();
    let target_file = file.clone();
    let watch_target = file
        .parent()
        .map(PathBuf::from)
        .unwrap_or_else(|| file.clone());

    let mut watcher = RecommendedWatcher::new(
        move |res: notify::Result<Event>| {
            if let Ok(event) = res {
                let matched = event.paths.iter().any(|p| p == &target_file);
                if matched {
                    let payload = FsChangePayload {
                        kind: format!("{:?}", event.kind),
                        paths: vec![target_file.to_string_lossy().to_string()],
                    };
                    let _ = app_clone.emit("fs-file-changed", payload);
                }
            }
        },
        Config::default(),
    )
    .map_err(|e| e.to_string())?;

    watcher
        .watch(&watch_target, RecursiveMode::NonRecursive)
        .map_err(|e| e.to_string())?;

    let mut guard = state.file_watcher.lock().map_err(|e| e.to_string())?;
    *guard = Some(watcher);
    Ok(())
}
