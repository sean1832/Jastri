//! First moment of the window, before the page is drawn.

use std::path::PathBuf;

use tauri::{App, Manager, WebviewWindow};

use crate::window_theme::{self, ThemeChoice};

/// Show the main window in the theme that the user picked.
///
/// The config creates it hidden, as an empty web view is white.
///
/// # Arguments
///
/// * `app` - App that owns the window.
///
/// # Errors
///
/// [`tauri::Error`] when the window or the settings folder is missing, or the system refuses a call.
pub(crate) fn show(app: &App) -> tauri::Result<()> {
    let main_window: Option<WebviewWindow> = app.get_webview_window("main");
    let Some(window) = main_window else {
        return Err(tauri::Error::WindowNotFound);
    };
    let settings_folder: PathBuf = app.path().app_config_dir()?;
    let choice: ThemeChoice = window_theme::read_choice(&settings_folder.join("preferences.json"));
    window_theme::apply_choice(&window, choice)?;
    window.show()?;
    window.set_focus() // a window shown late does not always get it
}
