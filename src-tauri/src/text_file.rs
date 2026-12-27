use std::fs::{self, File, Metadata, Permissions};
use std::io::{self, ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tempfile::{NamedTempFile, TempPath};

use crate::encoding::{self, DecodedText, Encoding};

/// Modified time and size of a file. It differs once another program saves the file.
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")] // javascript use camelCase JSON by default
pub(crate) struct Stamp {
    /// Time since 1970. Microseconds, because nanoseconds are too large for a JavaScript number.
    pub(crate) modified_microseconds: u64,
    pub(crate) size_bytes: u64,
}

/// Content of a file, with what is needed to save it again.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TextFile {
    pub(crate) text: String,
    pub(crate) encoding: Encoding,
    pub(crate) stamp: Stamp,
}

/// Reason a file was not read or written.
#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum FileError {
    NotFound,
    PermissionDenied,
    /// The bytes are not UTF-8, or not UTF-16 with a byte order mark.
    UnsupportedEncoding,
    /// Another program changed the file since it was read.
    ChangedOnDisk,
    /// Any other reason, in the words of the operating system.
    Other {
        message: String,
    },
}

// Implements the From trait for FileError, enabling conversion from
// io::Error to FileError via FileError::from(), .into(), or the ? operator.
impl From<io::Error> for FileError {
    fn from(error: io::Error) -> Self {
        let kind: ErrorKind = error.kind();
        match kind {
            ErrorKind::NotFound => FileError::NotFound,
            ErrorKind::PermissionDenied => FileError::PermissionDenied,
            _ => FileError::Other {
                message: error.to_string(),
            },
        }
    }
}

/// Text, encoding, and stamp of a file.
///
/// ## Arguments
/// - `path` - File to read.
///
/// ## Returns
/// Text with no byte order mark, its encoding, and its stamp.
///
/// ## Errors
/// - [`FileError::NotFound`] when no file is at `path`.
/// - [`FileError::PermissionDenied`] when the system refuses access.
/// - [`FileError::UnsupportedEncoding`] when the bytes do not fit the encoding.
/// - [`FileError::Other`] for any other failure of the system.
pub(crate) fn read(path: &Path) -> Result<TextFile, FileError> {
    let mut file: File = File::open(path)?;
    // before the text. a change made during the read then shows as a different stamp
    let metadata: Metadata = file.metadata()?;
    let stamp: Stamp = build_stamp(&metadata)?;

    let mut bytes: Vec<u8> = Vec::new();
    file.read_to_end(&mut bytes)?;
    let Some(decoded): Option<DecodedText> = encoding::decode_text(&bytes) else {
        return Err(FileError::UnsupportedEncoding);
    };

    Ok(TextFile {
        text: decoded.text,
        encoding: decoded.encoding,
        stamp,
    })
}

/// Stamp of a file as it is on disk now.
///
/// ## Arguments
/// - `path` - File to look at.
///
/// ## Returns
/// Stamp of the file.
///
/// ## Errors
/// - [`FileError::NotFound`] when no file is at `path`.
/// - [`FileError::PermissionDenied`] when the system refuses access.
/// - [`FileError::Other`] for any other failure of the system.
pub(crate) fn read_stamp(path: &Path) -> Result<Stamp, FileError> {
    let metadata: Metadata = fs::metadata(path)?;
    let stamp: Stamp = build_stamp(&metadata)?;
    Ok(stamp)
}

/// Replace the content of a file, or create it with any missing folders.
///
/// The old file stays whole until the new one is complete.
///
/// ## Arguments
/// - `path` - File to write.
/// - `text` - Text with no byte order mark.
/// - `encoding` - Encoding to store the text in.
/// - `expected_stamp` - Stamp from the last read or write. `None` replaces any file at `path`.
///
/// ## Returns
/// Stamp of the written file.
///
/// ## Errors
/// - [`FileError::ChangedOnDisk`] when the file no longer has the expected stamp.
/// - [`FileError::NotFound`] when a stamp is expected and the file is gone.
/// - [`FileError::PermissionDenied`] when the file is read-only or the system refuses access.
/// - [`FileError::Other`] for any other failure of the system.
pub(crate) fn write(
    path: &Path,
    text: &str,
    encoding: Encoding,
    expected_stamp: Option<&Stamp>,
) -> Result<Stamp, FileError> {
    let target: PathBuf = resolve_target(path)?;
    let old_permissions: Option<Permissions> = find_permissions(&target)?;
    let folder: &Path = target.parent().unwrap_or(&target);
    fs::create_dir_all(folder)?;

    // same folder: a rename cannot cross drives
    let mut new_file: NamedTempFile =
        tempfile::Builder::new().make_in(folder, |new_path| File::create_new(new_path))?;
    let bytes: Vec<u8> = encoding::encode_text(text, encoding);
    new_file.write_all(&bytes)?;
    new_file.as_file().sync_all()?; // on the disk before the swap, in case of a power cut

    let new_path: TempPath = new_file.into_temp_path(); // closes the file, deletes it on an early return
    if let Some(permissions) = old_permissions {
        fs::set_permissions(&new_path, permissions)?;
    }
    let new_stamp: Stamp = read_stamp(&new_path)?;

    // last step before the swap, so a change made during the write still counts
    if let Some(expected) = expected_stamp {
        let current: Stamp = read_stamp(&target)?;
        if current != *expected {
            return Err(FileError::ChangedOnDisk);
        }
    }
    new_path.persist(&target).map_err(io::Error::from)?;
    Ok(new_stamp)
}

/// File behind a link. The swap would otherwise replace the link itself.
fn resolve_target(path: &Path) -> io::Result<PathBuf> {
    let real_path: io::Result<PathBuf> = fs::canonicalize(path);
    match real_path {
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(path.to_owned()), // new file
        other => other,
    }
}

/// Permissions of the file about to be replaced. `None` when there is no file yet.
fn find_permissions(path: &Path) -> io::Result<Option<Permissions>> {
    // open for writing: macOS and Linux allow a rename over a read-only file
    let opened: io::Result<File> = File::options().write(true).open(path);
    match opened {
        Ok(file) => Ok(Some(file.metadata()?.permissions())),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn build_stamp(metadata: &Metadata) -> io::Result<Stamp> {
    let modified_at: SystemTime = metadata.modified()?;
    // zero for a time before 1970
    let since_1970: Duration = modified_at.duration_since(UNIX_EPOCH).unwrap_or_default();

    Ok(Stamp {
        modified_microseconds: since_1970.as_micros() as u64, // u64 holds 584,000 years
        size_bytes: metadata.len(),
    })
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};
    use tempfile::TempDir;

    use super::*;

    #[test]
    fn reads_the_text_encoding_and_size() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("menu.json");
        fs::write(&path, b"\xEF\xBB\xBF[1]\r\n").unwrap();

        let file: TextFile = read(&path).unwrap();

        assert_eq!(file.text, "[1]\r\n");
        assert_eq!(file.encoding, Encoding::Utf8WithMark);
        assert_eq!(file.stamp.size_bytes, 8);
    }

    #[test]
    fn gives_a_new_stamp_when_only_the_time_changed() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("menu.json");
        fs::write(&path, "[1]").unwrap();
        let first: TextFile = read(&path).unwrap();

        let file: File = File::options().write(true).open(&path).unwrap();
        let modified_at: SystemTime = file.metadata().unwrap().modified().unwrap();
        let later: SystemTime = modified_at + Duration::from_millis(5);
        file.set_modified(later).unwrap();
        let second: TextFile = read(&path).unwrap();

        assert_eq!(first.stamp.size_bytes, second.stamp.size_bytes);
        assert_ne!(first.stamp, second.stamp);
    }

    #[test]
    fn says_when_the_file_does_not_exist() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("missing.json");

        assert_eq!(read(&path), Err(FileError::NotFound));
    }

    #[test]
    fn refuses_a_file_in_another_encoding() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("latin1.json");
        fs::write(&path, b"\"caf\xE9\"").unwrap();

        assert_eq!(read(&path), Err(FileError::UnsupportedEncoding));
    }

    #[test]
    fn saves_the_text_in_the_encoding_given() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("menu.json");
        fs::write(&path, b"\xFF\xFE[\x00]\x00").unwrap();
        let opened: TextFile = read(&path).unwrap();

        write(&path, "[1]\r\n", opened.encoding, Some(&opened.stamp)).unwrap();

        let saved: TextFile = read(&path).unwrap();
        assert_eq!(saved.text, "[1]\r\n");
        assert_eq!(saved.encoding, Encoding::Utf16LittleEndian);
    }

    #[test]
    fn saves_twice_with_the_stamp_it_returned() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("menu.json");

        let first: Stamp = write(&path, "[1]", Encoding::Utf8, None).unwrap();
        assert_eq!(read_stamp(&path).unwrap(), first);

        let second: Stamp = write(&path, "[1, 2]", Encoding::Utf8, Some(&first)).unwrap();
        assert_eq!(read_stamp(&path).unwrap(), second);
    }

    #[test]
    fn creates_the_folders_a_new_file_needs() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join(".jastri/schemas/menu.schema.json");

        write(&path, "{}", Encoding::Utf8, None).unwrap();

        assert_eq!(fs::read(&path).unwrap(), b"{}");
    }

    #[test]
    fn refuses_to_replace_a_file_another_program_changed() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("menu.json");
        let stamp: Stamp = write(&path, "[1]", Encoding::Utf8, None).unwrap();
        fs::write(&path, "[1, 2, 3]").unwrap();

        let refused: Result<Stamp, FileError> = write(&path, "[4]", Encoding::Utf8, Some(&stamp));

        assert_eq!(refused, Err(FileError::ChangedOnDisk));
        assert_eq!(fs::read(&path).unwrap(), b"[1, 2, 3]");
        assert_eq!(count_files(&folder), 1); // no temporary file left behind
    }

    #[test]
    fn refuses_to_bring_back_a_deleted_file_unasked() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("menu.json");
        let stamp: Stamp = write(&path, "[1]", Encoding::Utf8, None).unwrap();
        fs::remove_file(&path).unwrap();

        let refused: Result<Stamp, FileError> = write(&path, "[4]", Encoding::Utf8, Some(&stamp));

        assert_eq!(refused, Err(FileError::NotFound));
        assert_eq!(count_files(&folder), 0);
    }

    #[test]
    fn replaces_any_file_when_no_stamp_is_expected() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("menu.json");
        fs::write(&path, "[1, 2, 3]").unwrap();

        write(&path, "[4]", Encoding::Utf8, None).unwrap();

        assert_eq!(fs::read(&path).unwrap(), b"[4]");
        assert_eq!(count_files(&folder), 1);
    }

    #[test]
    fn refuses_to_replace_a_read_only_file() {
        let folder: TempDir = tempfile::tempdir().unwrap();
        let path: PathBuf = folder.path().join("menu.json");
        fs::write(&path, "[1]").unwrap();
        let writable: Permissions = fs::metadata(&path).unwrap().permissions();
        let mut read_only: Permissions = writable.clone();
        read_only.set_readonly(true);
        fs::set_permissions(&path, read_only).unwrap();

        let refused: Result<Stamp, FileError> = write(&path, "[4]", Encoding::Utf8, None);

        assert_eq!(refused, Err(FileError::PermissionDenied));
        assert_eq!(fs::read(&path).unwrap(), b"[1]");
        fs::set_permissions(&path, writable).unwrap(); // Windows cannot delete a read-only file
    }

    #[cfg(unix)] // Windows needs extra rights to create a link
    #[test]
    fn saves_through_a_link_and_keeps_permissions() {
        use std::os::unix::fs::{PermissionsExt, symlink};

        let folder: TempDir = tempfile::tempdir().unwrap();
        let real_path: PathBuf = folder.path().join("real.json");
        let link_path: PathBuf = folder.path().join("link.json");
        fs::write(&real_path, "[1]").unwrap();
        fs::set_permissions(&real_path, Permissions::from_mode(0o640)).unwrap();
        symlink(&real_path, &link_path).unwrap();

        write(&link_path, "[4]", Encoding::Utf8, None).unwrap();

        assert!(fs::symlink_metadata(&link_path).unwrap().is_symlink());
        assert_eq!(fs::read(&real_path).unwrap(), b"[4]");
        let mode: u32 = fs::metadata(&real_path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o640);
    }

    fn count_files(folder: &TempDir) -> usize {
        fs::read_dir(folder.path()).unwrap().count()
    }

    #[test]
    fn sends_names_the_window_can_use() {
        let file = TextFile {
            text: "[1]".to_owned(),
            encoding: Encoding::Utf16LittleEndian,
            stamp: Stamp {
                modified_microseconds: 5,
                size_bytes: 8,
            },
        };

        let file_json: Value = serde_json::to_value(file).unwrap();
        assert_eq!(
            file_json,
            json!({
                "text": "[1]",
                "encoding": "utf16LittleEndian",
                "stamp": { "modifiedMicroseconds": 5, "sizeBytes": 8 },
            })
        );

        let error_json: Value = serde_json::to_value(FileError::NotFound).unwrap();
        assert_eq!(error_json, json!({ "kind": "notFound" }));
    }
}
