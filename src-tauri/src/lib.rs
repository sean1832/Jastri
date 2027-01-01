//! Rust side of Jastri. It reads and writes text files for the window.

mod encoding;
mod file_preview;
mod screen_color;
mod system_info;
mod text_file;
mod window_start;
mod window_theme;

use std::path::PathBuf;

use encoding::Encoding;
use file_preview::PreviewError;
use screen_color::ScreenColorError;
use system_info::SystemInfo;
use tauri::ipc::Response;
use tauri::{AppHandle, Manager, WebviewWindow, Window, WindowEvent};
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

#[tauri::command(async)]
fn read_preview(
    path: PathBuf,
    folder: Option<PathBuf>,
    is_image: bool,
) -> Result<Response, PreviewError> {
    let bytes: Vec<u8> = file_preview::read(&path, folder.as_deref(), is_image)?;
    Ok(Response::new(bytes)) // raw bytes, as JSON would write a number for each
}

#[tauri::command(async)]
fn read_system_info() -> SystemInfo {
    system_info::read()
}

// async, as the user may take a while and must not block the thread
#[tauri::command]
async fn pick_screen_color(app: AppHandle) -> Result<Option<String>, ScreenColorError> {
    screen_color::pick(app).await
}

/// Keep the background of a window in the theme on screen, which the user or the system can change.
fn follow_theme(window: &Window, event: &WindowEvent) {
    let WindowEvent::ThemeChanged(theme) = event else {
        return;
    };
    let webview_window: Option<WebviewWindow> = window.get_webview_window(window.label());
    if let Some(webview_window) = webview_window {
        // safe to ignore, the page covers the background
        let _ = window_theme::paint_background(&webview_window, *theme);
    }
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
            read_stamp,
            read_preview,
            pick_screen_color,
            read_system_info
        ])
        .on_window_event(follow_theme)
        .setup(|app| {
            window_start::show(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
