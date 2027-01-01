//! Preview of a file

use std::fs::{self, File, Metadata};
use std::io::{self, ErrorKind, Read};
use std::path::{Component, Path, Prefix};

use serde::Serialize;

const IMAGE_BYTES_MAX: u64 = 20 * 1024 * 1024; // 20mb named in the message of file-note.ts

/// Reason a file has no preview.
#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum PreviewError {
    NotFound,
    Folder,
    PermissionDenied,
    /// The file is on another computer, which Jastri does not connect to by itself.
    OtherComputer,
    TooLarge,
    /// Any other reason, in the words of the operating system.
    Other {
        message: String,
    },
}

impl From<io::Error> for PreviewError {
    fn from(error: io::Error) -> Self {
        match error.kind() {
            ErrorKind::NotFound => PreviewError::NotFound,
            ErrorKind::PermissionDenied => PreviewError::PermissionDenied,
            _ => PreviewError::Other {
                message: error.to_string(),
            },
        }
    }
}

/// Bytes of an image, or a check that a file is there.
///
/// ## Arguments
/// - `path` - Full path of the file.
/// - `folder` - Folder of the JSON file. `None` while it was never saved.
/// - `is_image` - Whether to read the content.
///
/// ## Returns
/// Content of an image. Empty for any other file.
///
/// ## Errors
/// - [`PreviewError::OtherComputer`] for a network path outside the shared folder of `folder`.
/// - [`PreviewError::NotFound`] when nothing is at `path`.
/// - [`PreviewError::Folder`] when a folder is at `path`.
/// - [`PreviewError::PermissionDenied`] when the system refuses access.
/// - [`PreviewError::TooLarge`] for an image above 20 MB.
/// - [`PreviewError::Other`] for a device, and for any other failure of the system.
pub(crate) fn read(
    path: &Path,
    folder: Option<&Path>,
    is_image: bool,
) -> Result<Vec<u8>, PreviewError> {
    // before any call to the system, which would already connect
    if is_on_other_computer(path, folder) {
        return Err(PreviewError::OtherComputer);
    };
    let metadata: Metadata = fs::metadata(path)?;
    if metadata.is_dir() {
        return Err(PreviewError::Folder);
    };
    if !metadata.is_file() {
        // a pipe would wait forever
        return Err(PreviewError::Other {
            message: "Path must lead to a regular file.".to_owned(),
        });
    };

    if !is_image {
        return Ok(Vec::new());
    };

    let file: File = File::open(path)?;
    let mut bytes: Vec<u8> = Vec::new();
    // one byte more than allowed, as the file may grow after any look at its size
    file.take(IMAGE_BYTES_MAX + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > IMAGE_BYTES_MAX {
        return Err(PreviewError::TooLarge);
    };
    Ok(bytes)
}

/// Whether reading a path would connect to a computer that the user did not open a file from.
fn is_on_other_computer(path: &Path, folder: Option<&Path>) -> bool {
    let Some(Component::Prefix(prefix)) = path.components().next() else {
        return false; // only windows has prefixes
    };
    if matches!(prefix.kind(), Prefix::Disk(_)) {
        return false;
    }
    let Some(Component::Prefix(folder_prefix)) = folder.and_then(|f| f.components().next()) else {
        return true;
    };
    !prefix
        .as_os_str()
        .eq_ignore_ascii_case(folder_prefix.as_os_str())
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use serde_json::json;
    use tempfile::TempDir;

    use super::*;

    #[test]
    fn reads_an_image_and_only_looks_for_any_other_file() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("cup.png");
        fs::write(&path, [1, 2, 3]).unwrap();

        assert_eq!(read(&path, None, true), Ok(vec![1, 2, 3]));
        assert_eq!(read(&path, Some(folder.path()), false), Ok(Vec::new()));
    }

    #[test]
    fn tells_a_missing_file_from_a_folder() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let missing: PathBuf = folder.path().join("gone.png");

        assert_eq!(read(&missing, None, false), Err(PreviewError::NotFound));
        assert_eq!(read(folder.path(), None, true), Err(PreviewError::Folder));
    }

    #[test]
    fn refuses_an_image_above_the_limit() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("large.png");
        let file: File = File::create(&path).unwrap();

        file.set_len(IMAGE_BYTES_MAX).unwrap();
        assert!(read(&path, None, true).is_ok());
        file.set_len(IMAGE_BYTES_MAX + 1).unwrap();
        assert_eq!(read(&path, None, true), Err(PreviewError::TooLarge));
        assert_eq!(read(&path, None, false), Ok(Vec::new()));
    }

    #[cfg(windows)]
    #[test]
    fn connects_to_no_other_computer() {
        let refused = [
            r"\\server\photos\cup.png",
            r"//server/photos/cup.png",
            r"\\?\UNC\server\photos\cup.png",
            r"\\.\pipe\cup.png",
        ];
        for path in refused {
            let path: &Path = Path::new(path);
            assert!(is_on_other_computer(path, None), "{path:?}");
            assert!(
                is_on_other_computer(path, Some(Path::new(r"D:\site"))),
                "{path:?}"
            );
        }
        assert!(!is_on_other_computer(Path::new(r"D:\site\cup.png"), None));
    }

    #[cfg(windows)]
    #[test]
    fn reads_from_the_shared_folder_of_the_json_file() {
        let path: &Path = Path::new(r"\\server\photos\cup.png");

        assert!(!is_on_other_computer(
            path,
            Some(Path::new(r"\\SERVER\photos\menu"))
        ));
        assert!(is_on_other_computer(
            path,
            Some(Path::new(r"\\server\other"))
        ));
    }

    #[test]
    fn sends_names_the_window_can_use() {
        let error_json = serde_json::to_value(PreviewError::OtherComputer).unwrap();
        assert_eq!(error_json, json!({ "kind": "otherComputer" }));
    }
}
