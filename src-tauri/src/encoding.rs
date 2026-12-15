//! 文字コードを指定して（または自動で判定して）ファイルを読み書きする
//!
//! 使える文字コード（名前は小文字）：
//! - "utf-8"（BOM あり・なし）・"utf-16le"・"utf-16be"・"utf-32le"・"utf-32be"
//! - "ansi"：Windows の標準の文字コード（メモ帳の「ANSI」）。日本語の Windows では Shift_JIS（CP932）
//! - "shift_jis"・"euc-jp"・"iso-2022-jp"（JIS）
//! - そのほか encoding_rs が知っている名前（"gbk"・"gb18030"・"big5"・"euc-kr"・"windows-1252" など）
//!
//! 改行は "crlf"（Windows）・"lf"（Mac・Linux）・"cr"（昔の Mac）
use encoding_rs::{Encoding, EUC_JP, ISO_2022_JP, SHIFT_JIS, UTF_16BE, UTF_16LE, UTF_8};
use serde::Serialize;
use std::fs;
use std::path::Path;

const MAX_FILE_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DecodedFile {
    pub text: String,
    /// "utf-8" "shift_jis" "euc-jp" "iso-2022-jp" "utf-16le" "utf-16be" "utf-32le" "utf-32be" など
    pub encoding: String,
    pub bom: bool,
    /// 読めない文字があって、置き換えて読んだ
    pub lossy: bool,
    /// "crlf"・"lf"・"cr"
    pub eol: String,
}

fn err(e: std::io::Error) -> String {
    e.to_string()
}

/// encoding_rs にない UTF-32 も扱うための入れ物
#[derive(Clone, Copy, PartialEq, Debug)]
enum Enc {
    Std(&'static Encoding),
    Utf32 { le: bool },
}

fn label_of(enc: Enc) -> String {
    match enc {
        Enc::Utf32 { le: true } => "utf-32le".into(),
        Enc::Utf32 { le: false } => "utf-32be".into(),
        // "Shift_JIS" → "shift_jis"、"EUC-JP" → "euc-jp" など
        Enc::Std(e) => e.name().to_ascii_lowercase(),
    }
}

/// Windows のコードページの番号から文字コードを決める
fn codepage_encoding(cp: u32) -> Option<&'static Encoding> {
    match cp {
        65001 => Some(UTF_8),
        932 => Some(SHIFT_JIS),
        20932 | 51932 => Some(EUC_JP),
        50220 | 50221 | 50222 => Some(ISO_2022_JP),
        936 => Encoding::for_label(b"gbk"),
        54936 => Encoding::for_label(b"gb18030"),
        949 | 51949 => Encoding::for_label(b"euc-kr"),
        950 => Encoding::for_label(b"big5"),
        866 => Encoding::for_label(b"ibm866"),
        874 => Encoding::for_label(b"windows-874"),
        1250..=1258 => Encoding::for_label(format!("windows-{cp}").as_bytes()),
        _ => None,
    }
}

#[cfg(windows)]
fn system_codepage() -> u32 {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetACP() -> u32;
    }
    // SAFETY: 引数のない、読むだけの Windows の関数
    unsafe { GetACP() }
}

/// 「ANSI」＝ Windows の標準の文字コード（日本語の Windows では Shift_JIS）
#[cfg(windows)]
pub fn ansi_encoding() -> &'static Encoding {
    codepage_encoding(system_codepage()).unwrap_or(SHIFT_JIS)
}

/// Mac・Linux には「ANSI」がないので、日本語の Windows と同じ Shift_JIS にする
#[cfg(not(windows))]
pub fn ansi_encoding() -> &'static Encoding {
    SHIFT_JIS
}

/// 画面に出すための「ANSI」の中身の名前（"shift_jis" など）
pub fn ansi_label() -> String {
    label_of(Enc::Std(ansi_encoding()))
}

fn find_encoding(label: &str) -> Option<Enc> {
    let l = label.trim().to_ascii_lowercase();
    Some(match l.as_str() {
        "ansi" | "system" | "default" => Enc::Std(ansi_encoding()),
        "utf-8" | "utf8" | "utf-8-bom" => Enc::Std(UTF_8),
        "shift_jis" | "sjis" | "cp932" | "ms932" | "windows-31j" | "shift-jis" => Enc::Std(SHIFT_JIS),
        "euc-jp" | "eucjp" => Enc::Std(EUC_JP),
        "iso-2022-jp" | "jis" | "csiso2022jp" => Enc::Std(ISO_2022_JP),
        "utf-16le" | "utf-16" | "unicode" | "ucs-2" => Enc::Std(UTF_16LE),
        "utf-16be" => Enc::Std(UTF_16BE),
        "utf-32le" | "utf-32" | "ucs-4" => Enc::Utf32 { le: true },
        "utf-32be" => Enc::Utf32 { le: false },
        other => {
            if let Some(cp) = other.strip_prefix("cp").or_else(|| other.strip_prefix("windows-")).and_then(|n| n.parse::<u32>().ok()) {
                if let Some(e) = codepage_encoding(cp) {
                    return Some(Enc::Std(e));
                }
            }
            Enc::Std(Encoding::for_label(other.as_bytes())?)
        }
    })
}

fn decode_utf32(bytes: &[u8], le: bool) -> (String, bool) {
    let mut out = String::with_capacity(bytes.len() / 4);
    let mut lossy = bytes.len() % 4 != 0;
    for c in bytes.chunks_exact(4) {
        let n = if le { u32::from_le_bytes([c[0], c[1], c[2], c[3]]) } else { u32::from_be_bytes([c[0], c[1], c[2], c[3]]) };
        match char::from_u32(n) {
            Some(ch) => out.push(ch),
            None => {
                out.push('\u{FFFD}');
                lossy = true;
            }
        }
    }
    (out, lossy)
}

fn decode_with(enc: Enc, bytes: &[u8]) -> (String, bool) {
    match enc {
        Enc::Utf32 { le } => decode_utf32(bytes, le),
        Enc::Std(e) => {
            let (text, had_errors) = e.decode_without_bom_handling(bytes);
            (text.into_owned(), had_errors)
        }
    }
}

/// 先頭の BOM から文字コードを決める（UTF-32 は UTF-16 より先に見る）
fn bom_of(bytes: &[u8]) -> Option<(Enc, usize)> {
    if bytes.starts_with(&[0xFF, 0xFE, 0x00, 0x00]) {
        return Some((Enc::Utf32 { le: true }, 4));
    }
    if bytes.starts_with(&[0x00, 0x00, 0xFE, 0xFF]) {
        return Some((Enc::Utf32 { le: false }, 4));
    }
    Encoding::for_bom(bytes).map(|(e, n)| (Enc::Std(e), n))
}

fn strip_bom(enc: Enc, bytes: &[u8]) -> (&[u8], bool) {
    if let Some((found, len)) = bom_of(bytes) {
        if found == enc {
            return (&bytes[len..], true);
        }
    }
    (bytes, false)
}

/// BOM のない UTF-16 か（英数字が多いと、上か下の 1 バイトが 0 になる）
fn guess_utf16_without_bom(bytes: &[u8]) -> Option<Enc> {
    let head = &bytes[..bytes.len().min(8192) & !1];
    if head.len() < 4 {
        return None;
    }
    let pairs = head.len() / 2;
    let even_zero = head.iter().step_by(2).filter(|b| **b == 0).count();
    let odd_zero = head.iter().skip(1).step_by(2).filter(|b| **b == 0).count();
    let (le, zeros, others) = if odd_zero > even_zero { (true, odd_zero, even_zero) } else { (false, even_zero, odd_zero) };
    if zeros * 10 >= pairs * 3 && others * 20 <= pairs {
        let enc = Enc::Std(if le { UTF_16LE } else { UTF_16BE });
        let (_, lossy) = decode_with(enc, bytes);
        if !lossy {
            return Some(enc);
        }
    }
    None
}

/// JIS（ISO-2022-JP）：7 ビットの文字だけで、切り替えの印（ESC $ B など）がある
fn looks_iso2022jp(bytes: &[u8]) -> bool {
    if bytes.iter().any(|b| *b >= 0x80) {
        return false;
    }
    bytes.windows(3).any(|w| w[0] == 0x1B && matches!((w[1], w[2]), (b'$', b'B') | (b'$', b'@') | (b'(', b'J') | (b'(', b'I') | (b'$', b'(')))
}

/// 日本語らしさ（ひらがな・カタカナ・漢字は点を足し、半角カナや使わない記号は点を引く）
fn japanese_score(text: &str) -> i64 {
    let mut s = 0i64;
    for ch in text.chars() {
        let c = ch as u32;
        s += match c {
            0x3040..=0x30FF => 3,                             // ひらがな・カタカナ
            0x4E00..=0x9FFF => 2,                             // 漢字
            0x3000..=0x303F | 0xFF01..=0xFF5E => 1,           // 句読点・全角の英数字
            0xFF61..=0xFF9F => -2,                            // 半角カナ（ほとんど使わない）
            0x2460..=0x24FF | 0x2160..=0x217F | 0xE000..=0xF8FF => -3, // 丸数字・ローマ数字・外字
            _ => 0,
        };
    }
    s
}

fn detect_eol(text: &str) -> String {
    let crlf = text.matches("\r\n").count();
    let lf = text.matches('\n').count() - crlf;
    let cr = text.matches('\r').count() - crlf;
    if cr > crlf && cr > lf {
        "cr".into()
    } else if crlf > 0 && crlf >= lf {
        "crlf".into()
    } else {
        "lf".into()
    }
}

/// バイト列を文字にする。label が空なら自動で判定（BOM → UTF-16 → JIS → UTF-8 → guess なら Shift_JIS・EUC-JP・ANSI）
pub fn decode_bytes(bytes: &[u8], label: Option<&str>, guess: bool) -> Result<DecodedFile, String> {
    let finish = |text: String, enc: Enc, bom: bool, lossy: bool| {
        let eol = detect_eol(&text);
        Ok(DecodedFile { text, encoding: label_of(enc), bom, lossy, eol })
    };
    // 指定されたとき
    if let Some(label) = label.filter(|l| !l.is_empty()) {
        let enc = find_encoding(label).ok_or_else(|| format!("UNKNOWN_ENCODING: {label}"))?;
        let (body, bom) = strip_bom(enc, bytes);
        let (text, lossy) = decode_with(enc, body);
        return finish(text, enc, bom, lossy);
    }
    // BOM
    if let Some((enc, len)) = bom_of(bytes) {
        let (text, lossy) = decode_with(enc, &bytes[len..]);
        return finish(text, enc, true, lossy);
    }
    // BOM のない UTF-16
    if let Some(enc) = guess_utf16_without_bom(bytes) {
        let (text, lossy) = decode_with(enc, bytes);
        return finish(text, enc, false, lossy);
    }
    let head = &bytes[..bytes.len().min(8192)];
    if head.contains(&0) {
        return Err("BINARY_FILE".into());
    }
    // JIS（メールなど）
    if looks_iso2022jp(bytes) {
        let (text, lossy) = decode_with(Enc::Std(ISO_2022_JP), bytes);
        if !lossy {
            return finish(text, Enc::Std(ISO_2022_JP), false, false);
        }
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return finish(s.to_string(), Enc::Std(UTF_8), false, false);
    }
    if guess {
        // Shift_JIS と EUC-JP は、どちらでも読めてしまうことがあるので、日本語らしいほうにする
        let mut best: Option<(String, Enc, i64)> = None;
        for e in [SHIFT_JIS, EUC_JP] {
            let (text, had_errors) = decode_with(Enc::Std(e), bytes);
            if had_errors {
                continue;
            }
            let score = japanese_score(&text);
            if best.as_ref().map_or(true, |b| score > b.2) {
                best = Some((text, Enc::Std(e), score));
            }
        }
        if let Some((text, enc, _)) = best {
            return finish(text, enc, false, false);
        }
        // 日本語でない Windows の「ANSI」（西ヨーロッパの windows-1252 など）
        let ansi = ansi_encoding();
        if ansi != SHIFT_JIS && ansi != UTF_8 {
            let (text, had_errors) = decode_with(Enc::Std(ansi), bytes);
            if !had_errors {
                return finish(text, Enc::Std(ansi), false, false);
            }
        }
    }
    let (text, lossy) = decode_with(Enc::Std(UTF_8), bytes);
    finish(text, Enc::Std(UTF_8), false, lossy)
}

/// encoding が空なら自動で判定する
#[tauri::command(async)]
pub fn fs_read_file_enc(path: String, encoding: Option<String>, guess: Option<bool>) -> Result<DecodedFile, String> {
    let meta = fs::metadata(&path).map_err(err)?;
    if meta.len() > MAX_FILE_BYTES {
        return Err("FILE_TOO_LARGE".into());
    }
    let bytes = fs::read(&path).map_err(err)?;
    decode_bytes(&bytes, encoding.as_deref(), guess.unwrap_or(true))
}

/// その文字コードで書けない文字があれば、最初のいくつかを返す
fn unmappable(enc: &'static Encoding, text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for ch in text.chars() {
        if ch.is_ascii() {
            continue;
        }
        let mut buf = [0u8; 4];
        let (_, _, had_errors) = enc.encode(ch.encode_utf8(&mut buf));
        if had_errors && !out.iter().any(|c: &String| c == &ch.to_string()) {
            out.push(ch.to_string());
            if out.len() >= 8 {
                break;
            }
        }
    }
    out
}

/// 文字をバイト列にする（改行もそろえる）
pub fn encode_text(content: &str, encoding: &str, bom: bool, eol: Option<&str>) -> Result<Vec<u8>, String> {
    let normalized = content.replace("\r\n", "\n");
    let text = match eol {
        Some("crlf") => normalized.replace('\n', "\r\n"),
        Some("cr") => normalized.replace('\n', "\r"),
        Some("lf") => normalized,
        // 指定がないときは、もらったまま
        _ => content.to_string(),
    };
    let enc = find_encoding(encoding).ok_or_else(|| format!("UNKNOWN_ENCODING: {encoding}"))?;
    Ok(match enc {
        Enc::Utf32 { le } => {
            let mut v = Vec::with_capacity(text.len() * 4 + 4);
            if bom {
                v.extend_from_slice(if le { &[0xFF, 0xFE, 0x00, 0x00] } else { &[0x00, 0x00, 0xFE, 0xFF] });
            }
            for ch in text.chars() {
                let n = ch as u32;
                v.extend_from_slice(&if le { n.to_le_bytes() } else { n.to_be_bytes() });
            }
            v
        }
        Enc::Std(e) if e == UTF_16LE || e == UTF_16BE => {
            // encoding_rs は UTF-16 への書き出しをしないので、自分で並べる
            let mut v = Vec::with_capacity(text.len() * 2 + 2);
            let le = e == UTF_16LE;
            if bom {
                v.extend_from_slice(if le { &[0xFF, 0xFE] } else { &[0xFE, 0xFF] });
            }
            for u in text.encode_utf16() {
                v.extend_from_slice(&if le { u.to_le_bytes() } else { u.to_be_bytes() });
            }
            v
        }
        Enc::Std(e) if e == UTF_8 => {
            let mut v = Vec::with_capacity(text.len() + 3);
            if bom {
                v.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            }
            v.extend_from_slice(text.as_bytes());
            v
        }
        Enc::Std(e) => {
            let (encoded, _, had_errors) = e.encode(&text);
            if had_errors {
                return Err(format!("UNMAPPABLE: {}", unmappable(e, &text).join(" ")));
            }
            encoded.into_owned()
        }
    })
}

#[tauri::command(async)]
pub fn fs_write_file_enc(path: String, content: String, encoding: String, bom: bool, eol: Option<String>) -> Result<(), String> {
    let bytes = encode_text(&content, &encoding, bom, eol.as_deref())?;
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    fs::write(&path, bytes).map_err(err)
}

/// その名前の文字コードが使えるか（使えるなら正式な名前を返す）。「その他の文字コード」を入れたとき用
#[tauri::command]
pub fn encoding_check(label: String) -> Option<String> {
    find_encoding(&label).map(label_of)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn roundtrip(text: &str, label: &str, bom: bool, eol: &str) -> DecodedFile {
        let bytes = encode_text(text, label, bom, Some(eol)).unwrap();
        decode_bytes(&bytes, None, true).unwrap()
    }

    #[test]
    fn utf8_and_bom() {
        let d = roundtrip("こんにちは\n", "utf-8", false, "lf");
        assert_eq!((d.encoding.as_str(), d.bom, d.text.as_str()), ("utf-8", false, "こんにちは\n"));
        let d = roundtrip("こんにちは\n", "utf-8", true, "crlf");
        assert_eq!((d.encoding.as_str(), d.bom, d.eol.as_str()), ("utf-8", true, "crlf"));
    }

    #[test]
    fn ansi_is_shift_jis_on_japanese() {
        // Linux・Mac と日本語の Windows では、ANSI ＝ Shift_JIS
        let bytes = encode_text("表示できる能力\n", "ansi", false, Some("crlf")).unwrap();
        assert_eq!(bytes, encode_text("表示できる能力\n", "shift_jis", false, Some("crlf")).unwrap());
        let d = decode_bytes(&bytes, None, true).unwrap();
        assert_eq!((d.encoding.as_str(), d.text.as_str(), d.eol.as_str()), ("shift_jis", "表示できる能力\r\n", "crlf"));
    }

    #[test]
    fn euc_jp_is_not_mistaken_for_shift_jis() {
        for s in ["日本語のテキストです。", "今日は良い天気ですね", "漢字とひらがな"] {
            let bytes = encode_text(s, "euc-jp", false, None).unwrap();
            let d = decode_bytes(&bytes, None, true).unwrap();
            assert_eq!((d.encoding.as_str(), d.text.as_str()), ("euc-jp", s), "{s}");
        }
    }

    #[test]
    fn iso_2022_jp() {
        let d = roundtrip("メールの本文です\n", "jis", false, "lf");
        assert_eq!((d.encoding.as_str(), d.text.as_str()), ("iso-2022-jp", "メールの本文です\n"));
    }

    #[test]
    fn utf16_with_and_without_bom() {
        for (label, want) in [("utf-16le", "utf-16le"), ("utf-16be", "utf-16be")] {
            let d = roundtrip("print(\"こんにちは\")\n", label, true, "crlf");
            assert_eq!((d.encoding.as_str(), d.bom, d.text.as_str()), (want, true, "print(\"こんにちは\")\r\n"));
            let d = roundtrip("print(\"hello\")\nx = 1\n", label, false, "lf");
            assert_eq!((d.encoding.as_str(), d.bom), (want, false));
        }
    }

    #[test]
    fn utf32() {
        for (label, want) in [("utf-32le", "utf-32le"), ("utf-32be", "utf-32be")] {
            let d = roundtrip("絵文字😀も\n", label, true, "lf");
            assert_eq!((d.encoding.as_str(), d.bom, d.text.as_str()), (want, true, "絵文字😀も\n"));
        }
    }

    #[test]
    fn cr_eol() {
        let d = roundtrip("1行目\n2行目\n3行目", "utf-8", false, "cr");
        assert_eq!((d.eol.as_str(), d.text.as_str()), ("cr", "1行目\r2行目\r3行目"));
    }

    #[test]
    fn other_encodings() {
        for (label, text) in [("gbk", "简体中文"), ("big5", "繁體中文"), ("euc-kr", "한국어"), ("windows-1252", "café"), ("cp1252", "naïve")] {
            let bytes = encode_text(text, label, false, None).unwrap();
            let d = decode_bytes(&bytes, Some(label), true).unwrap();
            assert_eq!(d.text, text, "{label}");
        }
        assert_eq!(encoding_check("CP932".into()).as_deref(), Some("shift_jis"));
        assert_eq!(encoding_check("latin1".into()).as_deref(), Some("windows-1252"));
        assert_eq!(encoding_check("no-such".into()), None);
    }

    #[test]
    fn unmappable_in_shift_jis() {
        let e = encode_text("😀", "shift_jis", false, None).unwrap_err();
        assert!(e.starts_with("UNMAPPABLE"), "{e}");
    }

    #[test]
    fn binary_is_rejected() {
        assert_eq!(decode_bytes(&[0x89, b'P', b'N', b'G', 0, 0, 0, 1, 2, 3, 0xFF], None, true).unwrap_err(), "BINARY_FILE");
    }
}
