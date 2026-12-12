mod commands;
mod watcher;

use watcher::WatcherState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(WatcherState::default())
        .invoke_handler(tauri::generate_handler![
            commands::list_encodings,
            commands::read_file_text,
            commands::write_file_text,
            commands::scan_workspace_tree,
            commands::list_workspace_articles,
            commands::quick_open,
            commands::search_in_workspace,
            commands::create_workspace_file,
            commands::create_workspace_folder,
            commands::rename_workspace_item,
            commands::delete_workspace_item,
            commands::reveal_in_explorer,
            commands::compute_doc_stats,
            commands::extract_doc_outline,
            commands::format_doc_markdown,
            commands::render_doc_html,
            commands::search_emojis,
            commands::save_pasted_image,
            commands::import_image_file,
            commands::read_local_image_data_url,
            commands::get_settings,
            commands::update_settings,
            commands::list_themes,
            commands::get_custom_theme_css,
            commands::open_themes_folder,
            commands::export_document,
            commands::detect_pandoc_binary,
            commands::save_recovery,
            commands::list_recoveries,
            commands::clear_recovery,
            commands::watch_workspace,
            commands::watch_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenMD");
}
