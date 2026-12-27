use std::fs::{File, Metadata};
use std::io::{self, ErrorKind, Read};
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;

use crate::encoding::{self, DecodedText, Encoding};

/// Modified time and size of a file. It differs once another program saves the file.
#[derive(Debug, PartialEq, Serialize)]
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

/// Reason a file was not read.
#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum FileError {
    NotFound,
    PermissionDenied,
    /// The bytes are not UTF-8, or not UTF-16 with a byte order mark.
    UnsupportedEncoding,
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
    use std::fs;
    use std::path::PathBuf;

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
