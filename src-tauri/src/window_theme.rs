//! Theme of the window. The page in it follows by itself.

use std::path::Path;

use serde::Deserialize;
use tauri::window::Color;
use tauri::{Theme, WebviewWindow};

use crate::text_file::{self, FileError, TextFile};

// --color-frame in src/app.css
const LIGHT_BACKGROUND: Color = Color(0xf0, 0xf0, 0xf3, 0xff);
const DARK_BACKGROUND: Color = Color(0x1c, 0x1d, 0x1e, 0xff);

/// Theme that the user picked.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) enum ThemeChoice {
    /// The one of the operating system, also when that changes.
    #[default]
    System,
    Light,
    Dark,
}

/// The part of `preferences.json` that is needed before the page runs. `src/lib/disk/preferences.ts` writes the file.
#[derive(Deserialize)]
struct Preferences {
    theme: ThemeChoice,
}

/// Theme that the user picked, as stored in the preferences.
///
/// ## Arguments
/// - `path` - Path of `preferences.json`.
///
/// ## Returns
/// Stored choice. [`ThemeChoice::System`] when the file is missing or damaged, as the app must still start.
pub(crate) fn read_choice(path: &Path) -> ThemeChoice {
    let file: Result<TextFile, FileError> = text_file::read(path);
    let Ok(file) = file else {
        return ThemeChoice::System;
    };
    let preferences: Result<Preferences, serde_json::Error> = serde_json::from_str(&file.text);
    match preferences {
        Ok(preferences) => preferences.theme,
        Err(_) => ThemeChoice::System,
    }
}

/// Give the window a theme.
///
/// ## Arguments
/// - `window` - Window to change.
/// - `choice` - Theme that the user picked.
///
/// ## Errors
/// [`tauri::Error`] when the system refuses a call.
pub(crate) fn apply_choice(window: &WebviewWindow, choice: ThemeChoice) -> tauri::Result<()> {
    let forced_theme: Option<Theme> = match choice {
        ThemeChoice::System => None,
        ThemeChoice::Light => Some(Theme::Light),
        ThemeChoice::Dark => Some(Theme::Dark),
    };
    window.set_theme(forced_theme)?;
    let shown_theme: Theme = window.theme()?;
    paint_background(window, shown_theme)
}

/// Give the window the color of the frame around the panels. It shows before the page is drawn, and at the edges during a resize.
///
/// ## Arguments
/// - `window` - Window to paint.
/// - `theme` - Theme on screen.
///
/// ## Errors
/// [`tauri::Error`] when the system refuses the call.
pub(crate) fn paint_background(window: &WebviewWindow, theme: Theme) -> tauri::Result<()> {
    let background: Color = match theme {
        Theme::Dark => DARK_BACKGROUND,
        _ => LIGHT_BACKGROUND, // enum from Tauri, may grow
    };
    window.set_background_color(Some(background))
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use tempfile::TempDir;

    use super::*;

    fn read_stored(text: &str) -> ThemeChoice {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("preferences.json");
        fs::write(&path, text).unwrap();
        read_choice(&path)
    }

    #[test]
    fn reads_the_stored_theme() {
        assert_eq!(read_stored(r#"{ "theme": "dark" }"#), ThemeChoice::Dark);
        assert_eq!(read_stored(r#"{ "theme": "light" }"#), ThemeChoice::Light);
        assert_eq!(read_stored(r#"{ "theme": "system" }"#), ThemeChoice::System);
    }

    #[test]
    fn ignores_preferences_it_does_not_know() {
        assert_eq!(
            read_stored(r#"{ "textSize": 15, "theme": "dark" }"#),
            ThemeChoice::Dark
        );
    }

    #[test]
    fn follows_the_system_without_a_usable_file() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        assert_eq!(
            read_choice(&folder.path().join("preferences.json")),
            ThemeChoice::System
        );
        assert_eq!(read_stored("not JSON"), ThemeChoice::System);
        assert_eq!(read_stored("{}"), ThemeChoice::System);
        assert_eq!(read_stored(r#"{ "theme": "blue" }"#), ThemeChoice::System);
    }
}
