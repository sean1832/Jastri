//! Rust side of Jastri. It reads and writes text files for the window.

mod encoding;
mod text_file;
mod window_start;

use std::path::PathBuf;

use encoding::Encoding;
use text_file::{FileError, Stamp, TextFile};

#[tauri::command(async)]
fn read_text_file(path: PathBuf) -> Result<TextFile, FileError> {
    text_file::read(&path)
}

#[tauri::command(async)]
fn write_text_file(
    path: PathBuf,
    text: String,
    encoding: Encoding,
    expected_stamp: Option<Stamp>,
) -> Result<Stamp, FileError> {
    text_file::write(&path, &text, encoding, expected_stamp.as_ref())
}

#[tauri::command(async)]
fn read_stamp(path: PathBuf) -> Result<Stamp, FileError> {
    text_file::read_stamp(&path)
}

/// Open the window and run the app until it closes.
///
/// ## Panics
/// When Tauri cannot start.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            read_text_file,
            write_text_file,
            read_stamp
        ])
        .setup(|app| {
            window_start::show(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
