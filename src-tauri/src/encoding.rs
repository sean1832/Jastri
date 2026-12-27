use serde::{Deserialize, Serialize};

/// Text encoding of a file, with or without a byte order mark.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Encoding {
    Utf8,
    Utf8WithMark,
    Utf16LittleEndian,
    Utf16BigEndian,
}

impl Encoding {
    /// Bytes at the start of a file that name its encoding. Empty for plain UTF-8.
    fn byte_order_mark(self) -> &'static [u8] {
        // https://www.unicode.org/faq/utf_bom.html#bom4
        match self {
            Encoding::Utf8 => &[],
            Encoding::Utf8WithMark => &[0xEF, 0xBB, 0xBF],
            Encoding::Utf16LittleEndian => &[0xFF, 0xFE],
            Encoding::Utf16BigEndian => &[0xFE, 0xFF],
        }
    }
}

/// Text of a file and the encoding it was stored in.
#[derive(Debug, PartialEq)]
pub(crate) struct DecodedText {
    /// Text with no byte order mark.
    pub(crate) text: String,
    pub(crate) encoding: Encoding,
}

/// Text decoded from the bytes of a file.
///
/// ## Arguments
/// - `bytes` - Whole content of the file.
///
/// ## Returns
/// Text and encoding. `None` when the bytes do not fit the encoding.
pub(crate) fn decode_text(bytes: &[u8]) -> Option<DecodedText> {
    let encoding: Encoding = resolve_encoding(bytes);
    let mark_length: usize = encoding.byte_order_mark().len();
    let content: &[u8] = &bytes[mark_length..]; // skip the mark

    let text: String = match encoding {
        Encoding::Utf8 | Encoding::Utf8WithMark => str::from_utf8(content).ok()?.to_owned(),
        Encoding::Utf16LittleEndian => decode_utf16(content, u16::from_le_bytes)?,
        Encoding::Utf16BigEndian => decode_utf16(content, u16::from_be_bytes)?,
    };
    Some(DecodedText { text, encoding })
}

/// Bytes of a file that holds the text.
///
/// ## Arguments
/// - `text` - Text with no byte order mark.
/// - `encoding` - Encoding to store the text in.
///
/// ## Returns
/// Whole content of the file, starting with the byte order mark if the encoding has one.
pub(crate) fn encode_text(text: &str, encoding: Encoding) -> Vec<u8> {
    let content: Vec<u8> = match encoding {
        Encoding::Utf8 | Encoding::Utf8WithMark => text.as_bytes().to_vec(),
        Encoding::Utf16LittleEndian => encode_utf16(text, u16::to_le_bytes),
        Encoding::Utf16BigEndian => encode_utf16(text, u16::to_be_bytes),
    };
    [encoding.byte_order_mark(), &content].concat()
}

/// Encoding named by the byte order mark.
fn resolve_encoding(bytes: &[u8]) -> Encoding {
    let marked_encodings: [Encoding; 3] = [
        Encoding::Utf8WithMark,
        Encoding::Utf16LittleEndian,
        Encoding::Utf16BigEndian,
    ];
    for encoding in marked_encodings {
        if bytes.starts_with(encoding.byte_order_mark()) {
            return encoding;
        }
    }
    Encoding::Utf8 // plain UTF-8 when there is no mark.
}

fn decode_utf16(content: &[u8], read_unit: fn([u8; 2]) -> u16) -> Option<String> {
    let (pairs, leftover): (&[[u8; 2]], &[u8]) = content.as_chunks::<2>();
    if !leftover.is_empty() {
        return None;
    }

    let units: Vec<u16> = pairs.iter().map(|pair| read_unit(*pair)).collect();
    String::from_utf16(&units).ok()
}

fn encode_utf16(text: &str, write_unit: fn(u16) -> [u8; 2]) -> Vec<u8> {
    text.encode_utf16().flat_map(write_unit).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build_expected(text: &str, encoding: Encoding) -> Option<DecodedText> {
        Some(DecodedText {
            text: text.to_owned(),
            encoding,
        })
    }

    #[test]
    fn reads_utf8_with_no_mark() {
        let text: &str = "{\"name\": \"Zo\u{EB}\"}";
        let decoded: Option<DecodedText> = decode_text(text.as_bytes());
        assert_eq!(decoded, build_expected(text, Encoding::Utf8));
    }

    #[test]
    fn leaves_the_mark_out_of_the_text() {
        let decoded: Option<DecodedText> = decode_text(b"\xEF\xBB\xBF[1]");
        assert_eq!(decoded, build_expected("[1]", Encoding::Utf8WithMark));
    }

    #[test]
    fn reads_utf16_in_both_byte_orders() {
        let little_endian: Option<DecodedText> = decode_text(b"\xFF\xFE[\x001\x00]\x00");
        assert_eq!(
            little_endian,
            build_expected("[1]", Encoding::Utf16LittleEndian)
        );

        let big_endian: Option<DecodedText> = decode_text(b"\xFE\xFF\x00[\x001\x00]");
        assert_eq!(big_endian, build_expected("[1]", Encoding::Utf16BigEndian));
    }

    #[test]
    fn joins_two_utf16_units_into_one_character() {
        // U+1F600, stored as D83D DE00
        let decoded: Option<DecodedText> = decode_text(b"\xFE\xFF\xD8\x3D\xDE\x00");
        assert_eq!(
            decoded,
            build_expected("\u{1F600}", Encoding::Utf16BigEndian)
        );
    }

    #[test]
    fn refuses_bytes_that_do_not_fit_the_encoding() {
        let latin1: &[u8] = b"\"caf\xE9\"";
        let odd_length_utf16: &[u8] = b"\xFF\xFE[\x00]";
        let half_character: &[u8] = b"\xFE\xFF\xD8\x3D";

        assert_eq!(decode_text(latin1), None);
        assert_eq!(decode_text(odd_length_utf16), None);
        assert_eq!(decode_text(half_character), None);
    }

    #[test]
    fn keeps_line_endings_as_they_are() {
        let decoded: Option<DecodedText> = decode_text(b"[\r\n1,\n2\r\n]");
        assert_eq!(decoded, build_expected("[\r\n1,\n2\r\n]", Encoding::Utf8));
    }

    #[test]
    fn reads_an_empty_file_as_empty_text() {
        assert_eq!(decode_text(b""), build_expected("", Encoding::Utf8));
    }

    #[test]
    fn writes_back_the_bytes_it_read() {
        let files: [&[u8]; 4] = [
            b"{\"name\": \"Zo\xC3\xAB\"}\r\n",
            b"\xEF\xBB\xBF[1]",
            b"\xFF\xFE[\x00\x3D\xD8\x00\xDE]\x00", // U+1F600 between brackets
            b"\xFE\xFF\x00[\xD8\x3D\xDE\x00\x00]",
        ];
        for bytes in files {
            let decoded: DecodedText = decode_text(bytes).unwrap();
            assert_eq!(encode_text(&decoded.text, decoded.encoding), bytes);
        }
    }
}
