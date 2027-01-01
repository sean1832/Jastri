//! Eyedropper of the system, for a webview does not support it.

use serde::Serialize;
use tauri::AppHandle;

/// Reason no color could be picked. Cancel does not count.
#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum ScreenColorError {
    /// The system has no eyedropper, or refused to show it.
    Unavailable,
}

/// Color of the pixel that the user picks, anywhere on the screen.
///
/// ## Arguments
/// - `app` - Running app, to reach the main thread.
///
/// ## Returns
/// Color such as `#3994bc`. `None` when the user cancels.
///
/// ## Errors
/// [`ScreenColorError::Unavailable`] when the system shows no eyedropper.
#[cfg(target_os = "macos")]
pub(crate) async fn pick(app: AppHandle) -> Result<Option<String>, ScreenColorError> {
    use std::sync::mpsc::{Receiver, Sender, channel};

    use tauri::async_runtime::{Receiver, Sender, channel};

    type Answer = Result<Option<String>, ScreenColorError>;
    let (sender, mut receiver): (Sender<Answer>, Receiver<Answer>) = channel(1);
    // AppKit draws on the main thread only, and a command runs on another one
    app.run_on_main_thread(move || show_sampler(sender))
        .map_err(|_| ScreenColorError::Unavailable)?;
    let answer: Option<Answer> = receiver.recv().await;
    answer.unwrap_or(Err(ScreenColorError::Unavailable))
}

#[cfg(target_os = "macos")]
fn show_sampler(sender: tauri::async_runtime::Sender<Result<Option<String>, ScreenColorError>>) {
    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2_app_kit::{NSColor, NSColorSampler};

    let on_pick: RcBlock<dyn Fn(*mut NSColor)> = RcBlock::new(move |color: *mut NSColor| {
        // SAFETY: AppKit passes a valid color or nil, and it is only read during this call
        let color: Option<&NSColor> = unsafe { color.as_ref() };
        // safe to ignore, it only fails when nobody waits for the answer
        let _ = sender.try_send(read_picked(color));
    });
    let sampler: Retained<NSColorSampler> = NSColorSampler::new();
    // SAFETY: runs on the main thread, and AppKit keeps the sampler until the user is done
    unsafe { sampler.showSamplerWithSelectionHandler(&on_pick) };
}

#[cfg(target_os = "macos")]
fn read_picked(color: Option<&objc2_app_kit::NSColor>) -> Result<Option<String>, ScreenColorError> {
    use objc2::rc::Retained;
    use objc2_app_kit::{NSColor, NSColorSpace};

    let Some(color) = color else {
        return Ok(None); // cancelled
    };
    // the color is in the space of the display, and asking it for red could raise an exception
    let srgb_color: Retained<NSColor> = color
        .colorUsingColorSpace(&NSColorSpace::sRGBColorSpace())
        .ok_or(ScreenColorError::Unavailable)?;
    Ok(Some(write_hex(
        srgb_color.redComponent(),
        srgb_color.greenComponent(),
        srgb_color.blueComponent(),
    )))
}

/// Color of the pixel that the user picks, through the desktop portal.
/// <https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Screenshot.html>
///
/// ## Arguments
/// - `_app` - Running app. Only macOS needs it.
///
/// ## Returns
/// Color such as `#3994bc`. `None` when the user cancels.
///
/// ## Errors
/// [`ScreenColorError::Unavailable`] when the desktop has no portal for it.
#[cfg(target_os = "linux")]
pub(crate) async fn pick(_app: AppHandle) -> Result<Option<String>, ScreenColorError> {
    use ashpd::desktop::{Color, Request, ResponseError};

    let request: Result<Request<Color>, ashpd::Error> = Color::pick().send().await;
    let color: Result<Color, ashpd::Error> =
        request.and_then(|request: Request<Color>| request.response());
    match color {
        Ok(color) => Ok(Some(write_hex(color.red(), color.green(), color.blue()))),
        Err(ashpd::Error::Response(ResponseError::Cancelled)) => Ok(None),
        Err(_) => Err(ScreenColorError::Unavailable), // enum from ashpd, may grow
    }
}

/// No color, as the web view of Windows has an eyedropper of its own.
///
/// ## Arguments
/// - `_app` - Running app. Only macOS needs it.
///
/// ## Errors
/// Always [`ScreenColorError::Unavailable`].
#[cfg(target_os = "windows")]
pub(crate) async fn pick(_app: AppHandle) -> Result<Option<String>, ScreenColorError> {
    Err(ScreenColorError::Unavailable)
}

/// Hex text of a color. Each part is from 0 to 1, and one outside that is limited to it.
#[cfg(any(not(target_os = "windows"), test))]
fn write_hex(red: f64, green: f64, blue: f64) -> String {
    let [red, green, blue]: [u8; 3] = [red, green, blue].map(to_byte);
    format!("#{red:02x}{green:02x}{blue:02x}")
}

#[cfg(any(not(target_os = "windows"), test))]
fn to_byte(share: f64) -> u8 {
    (share.clamp(0.0, 1.0) * 255.0).round() as u8 // clamped, so it always fits
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_a_color_as_hex() {
        assert_eq!(write_hex(0.0, 0.5, 1.0), "#0080ff");
        assert_eq!(
            write_hex(57.0 / 255.0, 148.0 / 255.0, 188.0 / 255.0),
            "#3994bc"
        );
    }

    #[test]
    fn limits_a_color_outside_the_srgb_range() {
        assert_eq!(write_hex(-0.1, 1.2, 0.0), "#00ff00");
    }
}
