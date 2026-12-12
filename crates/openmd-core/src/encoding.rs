use crate::{OpenMdError, Result};
use encoding_rs::{BIG5, EUC_KR, GB18030, GBK, SHIFT_JIS, UTF_16BE, UTF_16LE, UTF_8, WINDOWS_1252};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct EncodingInfo {
    pub id: String,
    pub label: String,
}

pub const DEFAULT_ENCODING: &str = "utf-8";

pub fn supported_encodings() -> Vec<EncodingInfo> {
    vec![
        EncodingInfo { id: "utf-8".into(), label: "UTF-8".into() },
        EncodingInfo { id: "utf-8-bom".into(), label: "UTF-8 with BOM".into() },
        EncodingInfo { id: "gb18030".into(), label: "GB18030".into() },
        EncodingInfo { id: "gbk".into(), label: "GBK".into() },
        EncodingInfo { id: "big5".into(), label: "Big5".into() },
        EncodingInfo { id: "utf-16le".into(), label: "UTF-16 LE".into() },
        EncodingInfo { id: "utf-16be".into(), label: "UTF-16 BE".into() },
        EncodingInfo { id: "shift_jis".into(), label: "Shift_JIS".into() },
        EncodingInfo { id: "euc-kr".into(), label: "EUC-KR".into() },
        EncodingInfo { id: "windows-1252".into(), label: "Windows-1252".into() },
        EncodingInfo { id: "iso-8859-1".into(), label: "ISO-8859-1".into() },
    ]
}

pub fn normalize_encoding_id(enc: &str) -> String {
    match enc.trim().to_ascii_lowercase().as_str() {
        "" | "utf8" | "utf-8" => "utf-8".into(),
        "utf-8-bom" | "utf8-bom" | "utf-8 with bom" => "utf-8-bom".into(),
        "gbk" | "gb2312" | "cp936" => "gbk".into(),
        "gb18030" => "gb18030".into(),
        "big5" | "cp950" => "big5".into(),
        "utf-16le" | "utf16le" | "utf-16 le" => "utf-16le".into(),
        "utf-16be" | "utf16be" | "utf-16 be" => "utf-16be".into(),
        "shift_jis" | "shift-jis" | "sjis" | "cp932" => "shift_jis".into(),
        "euc-kr" | "euckr" | "cp949" => "euc-kr".into(),
        "windows-1252" | "cp1252" => "windows-1252".into(),
        "iso-8859-1" | "latin1" | "latin-1" => "iso-8859-1".into(),
        other => other.to_string(),
    }
}

/// Detect encoding from raw file bytes (BOM first, then strict UTF-8, fallback to GB18030).
pub fn detect_encoding(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return "utf-8-bom";
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        return "utf-16le";
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        return "utf-16be";
    }
    if std::str::from_utf8(bytes).is_ok() {
        return "utf-8";
    }
    // Check if GB18030 decodes cleanly without replacement characters
    let (_, had_errors) = GB18030.decode_without_bom_handling(bytes);
    if !had_errors {
        return "gb18030";
    }
    "windows-1252"
}

/// Decode raw bytes using the requested encoding (or auto-detect when `encoding` is `None`).
/// Returns `(decoded_text, resolved_encoding_id)`.
pub fn decode_bytes(bytes: &[u8], encoding: Option<&str>) -> Result<(String, String)> {
    let enc_id = match encoding {
        Some(e) if !e.trim().is_empty() => normalize_encoding_id(e),
        _ => detect_encoding(bytes).to_string(),
    };

    let decoded = match enc_id.as_str() {
        "utf-8" => {
            let slice = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
            let (cow, _) = UTF_8.decode_without_bom_handling(slice);
            cow.into_owned()
        }
        "utf-8-bom" => {
            let slice = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
            let (cow, _) = UTF_8.decode_without_bom_handling(slice);
            cow.into_owned()
        }
        "gb18030" => {
            let (cow, _, _) = GB18030.decode(bytes);
            cow.into_owned()
        }
        "gbk" => {
            let (cow, _, _) = GBK.decode(bytes);
            cow.into_owned()
        }
        "big5" => {
            let (cow, _, _) = BIG5.decode(bytes);
            cow.into_owned()
        }
        "utf-16le" => {
            let slice = bytes.strip_prefix(&[0xFF, 0xFE]).unwrap_or(bytes);
            let (cow, _) = UTF_16LE.decode_without_bom_handling(slice);
            cow.into_owned()
        }
        "utf-16be" => {
            let slice = bytes.strip_prefix(&[0xFE, 0xFF]).unwrap_or(bytes);
            let (cow, _) = UTF_16BE.decode_without_bom_handling(slice);
            cow.into_owned()
        }
        "shift_jis" => {
            let (cow, _, _) = SHIFT_JIS.decode(bytes);
            cow.into_owned()
        }
        "euc-kr" => {
            let (cow, _, _) = EUC_KR.decode(bytes);
            cow.into_owned()
        }
        "windows-1252" => {
            let (cow, _, _) = WINDOWS_1252.decode(bytes);
            cow.into_owned()
        }
        "iso-8859-1" => bytes.iter().map(|&b| b as char).collect(),
        other => {
            return Err(OpenMdError::InvalidInput(format!(
                "Unsupported encoding: {}",
                other
            )));
        }
    };

    Ok((decoded, enc_id))
}

/// Encode UTF-8 string into bytes of the specified encoding.
pub fn encode_text(text: &str, encoding: Option<&str>) -> Result<Vec<u8>> {
    let enc_id = normalize_encoding_id(encoding.unwrap_or(DEFAULT_ENCODING));

    let bytes = match enc_id.as_str() {
        "utf-8" => text.as_bytes().to_vec(),
        "utf-8-bom" => {
            let mut out = Vec::with_capacity(text.len() + 3);
            out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            out.extend_from_slice(text.as_bytes());
            out
        }
        "gb18030" => GB18030.encode(text).0.into_owned(),
        "gbk" => GBK.encode(text).0.into_owned(),
        "big5" => BIG5.encode(text).0.into_owned(),
        "utf-16le" => {
            let mut out = Vec::with_capacity(2 + text.len() * 2);
            out.extend_from_slice(&[0xFF, 0xFE]);
            for u in text.encode_utf16() {
                out.extend_from_slice(&u.to_le_bytes());
            }
            out
        }
        "utf-16be" => {
            let mut out = Vec::with_capacity(2 + text.len() * 2);
            out.extend_from_slice(&[0xFE, 0xFF]);
            for u in text.encode_utf16() {
                out.extend_from_slice(&u.to_be_bytes());
            }
            out
        }
        "shift_jis" => SHIFT_JIS.encode(text).0.into_owned(),
        "euc-kr" => EUC_KR.encode(text).0.into_owned(),
        "windows-1252" => WINDOWS_1252.encode(text).0.into_owned(),
        "iso-8859-1" => text
            .chars()
            .map(|c| if (c as u32) <= 0xFF { c as u8 } else { b'?' })
            .collect(),
        other => {
            return Err(OpenMdError::InvalidInput(format!(
                "Unsupported encoding: {}",
                other
            )));
        }
    };

    Ok(bytes)
}

pub fn read_file_with_encoding(path: &Path, encoding: Option<&str>) -> Result<(String, String)> {
    let bytes = fs::read(path)?;
    decode_bytes(&bytes, encoding)
}

pub fn write_file_with_encoding(path: &Path, content: &str, encoding: Option<&str>) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let bytes = encode_text(content, encoding)?;
    fs::write(path, bytes)?;
    Ok(())
}
