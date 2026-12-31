//! System that the app runs on, for a report about a problem.

use serde::Serialize;

/// What a report about a problem needs to know. It names neither the user nor any file.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SystemInfo {
    /// Name and version, such as `Windows 11, build 26100`. Only the name when the version is unknown.
    system: String,
    /// Kind of processor that the app was built for, such as `x86_64`.
    architecture: &'static str,
    /// Version of the browser that draws the window. `None` when the system does not tell it.
    web_view_version: Option<String>,
    tauri_version: &'static str,
}

/// System that the app runs on.
///
/// ## Returns
/// Name and versions of the system and of what draws the window.
pub(crate) fn read() -> SystemInfo {
    SystemInfo {
        system: read_system_name(),
        architecture: std::env::consts::ARCH,
        web_view_version: tauri::webview_version().ok(),
        tauri_version: tauri::VERSION,
    }
}

#[cfg(target_os = "windows")]
fn read_system_name() -> String {
    const FIRST_BUILD_OF_11: u32 = 22000; // Windows 11 still calls itself 10.0
    let build: u32 = windows_version::OsVersion::current().build;
    let name: &str = if build >= FIRST_BUILD_OF_11 {
        "Windows 11"
    } else {
        "Windows 10"
    };
    format!("{name}, build {build}")
}

#[cfg(target_os = "macos")]
fn read_system_name() -> String {
    let list: Option<String> =
        std::fs::read_to_string("/System/Library/CoreServices/SystemVersion.plist").ok();
    match list.as_deref().and_then(find_product_version) {
        Some(version) => format!("macOS {version}"),
        None => "macOS".to_owned(),
    }
}

#[cfg(target_os = "linux")]
fn read_system_name() -> String {
    // https://www.freedesktop.org/software/systemd/man/latest/os-release.html
    let release: Option<String> = std::fs::read_to_string("/etc/os-release").ok();
    match release.as_deref().and_then(find_pretty_name) {
        Some(name) => name.to_owned(),
        None => "Linux".to_owned(),
    }
}

/// Version in the property list of macOS, such as `15.2`.
#[cfg(any(target_os = "macos", test))]
fn find_product_version(list: &str) -> Option<&str> {
    let (_, after_key) = list.split_once("<key>ProductVersion</key>")?;
    let (_, after_tag) = after_key.split_once("<string>")?;
    let (version, _) = after_tag.split_once("</string>")?;
    Some(version)
}

/// Name with version in the release file of Linux, such as `Ubuntu 22.04.5 LTS`.
#[cfg(any(target_os = "linux", test))]
fn find_pretty_name(release: &str) -> Option<&str> {
    let value: &str = release
        .lines()
        .find_map(|line: &str| line.strip_prefix("PRETTY_NAME="))?;
    Some(value.trim_matches(['"', '\'']))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_the_system_it_runs_on() {
        let info: SystemInfo = read();
        assert!(!info.system.is_empty());
        assert_eq!(info.architecture, std::env::consts::ARCH);
    }

    #[test]
    fn finds_the_version_of_macos() {
        let list: &str = "<dict>\n<key>ProductBuildVersion</key>\n<string>24C101</string>\n\
            <key>ProductVersion</key>\n<string>15.2</string>\n</dict>";
        assert_eq!(find_product_version(list), Some("15.2"));
        assert_eq!(find_product_version("<dict></dict>"), None);
    }

    #[test]
    fn finds_the_name_of_a_linux_distribution() {
        let release: &str = "NAME=\"Ubuntu\"\nPRETTY_NAME=\"Ubuntu 22.04.5 LTS\"\nID=ubuntu\n";
        assert_eq!(find_pretty_name(release), Some("Ubuntu 22.04.5 LTS"));
        assert_eq!(find_pretty_name("PRETTY_NAME=Arch\n"), Some("Arch"));
        assert_eq!(find_pretty_name("ID=arch\n"), None);
    }
}
