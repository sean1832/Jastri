//! Rust side of Jastri. It reads and writes text files for the window.

mod encoding;
mod text_file;

use std::path::PathBuf;

use text_file::{FileError, TextFile};

#[tauri::command(async)]
fn read_text_file(path: PathBuf) -> Result<TextFile, FileError> {
    text_file::read(&path)
}

/// Open the window and run the app until it closes.
///
/// ## Panics
/// When Tauri cannot start.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![read_text_file])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
