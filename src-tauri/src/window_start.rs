//! First moment of the window, before the page is drawn.

use tauri::window::Color;
use tauri::{App, Manager, Theme, WebviewWindow};

// --color-background in src/app.css
const LIGHT_BACKGROUND: Color = Color(0xff, 0xff, 0xff, 0xff);
const DARK_BACKGROUND: Color = Color(0x12, 0x13, 0x14, 0xff);

/// Show the main window in the page color of its theme.
///
/// The config creates it hidden, as an empty web view is white.
///
/// # Arguments
///
/// * `app` - App that owns the window.
///
/// # Errors
///
/// [`tauri::Error`] when the window is missing or the system refuses a call.
pub(crate) fn show(app: &App) -> tauri::Result<()> {
    let main_window: Option<WebviewWindow> = app.get_webview_window("main");
    let Some(window) = main_window else {
        return Err(tauri::Error::WindowNotFound);
    };
    let theme: Theme = window.theme()?;
    let background: Color = match theme {
        Theme::Dark => DARK_BACKGROUND,
        _ => LIGHT_BACKGROUND, // enum from Tauri, may grow
    };
    window.set_background_color(Some(background))?;
    window.show()?;
    window.set_focus() // a window shown late does not always get it
}
