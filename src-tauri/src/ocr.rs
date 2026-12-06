use std::path::Path;

fn is_cjk_char(c: char) -> bool {
    matches!(
        c as u32,
        0x4E00..=0x9FFF
            | 0x3400..=0x4DBF
            | 0x3000..=0x303F
            | 0x3040..=0x30FF
            | 0xAC00..=0xD7AF
            | 0xFF00..=0xFFEF
    )
}

/// Removes spurious inter-character spaces that Windows.Media.Ocr inserts between CJK characters
/// while preserving normal spaces between Latin/ASCII words and preserving line breaks.
pub fn normalize_ocr_text(raw: &str) -> String {
    let mut out_lines: Vec<String> = Vec::new();
    for line in raw.replace("\r\n", "\n").lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let chars: Vec<char> = trimmed.chars().collect();
        let mut cleaned = String::with_capacity(trimmed.len());
        let mut i = 0;
        while i < chars.len() {
            let c = chars[i];
            if c == ' ' || c == '\t' {
                // Skip run of spaces
                let mut j = i;
                while j < chars.len() && (chars[j] == ' ' || chars[j] == '\t') {
                    j += 1;
                }
                let prev = cleaned.chars().last();
                let next = chars.get(j).copied();
                let drop_space = match (prev, next) {
                    (Some(p), Some(n)) => {
                        is_cjk_char(p) && is_cjk_char(n)
                            || (is_cjk_char(p) && n.is_ascii_punctuation())
                            || (p.is_ascii_punctuation() && is_cjk_char(n))
                            || (is_cjk_char(p) && n.is_ascii_digit())
                            || (p.is_ascii_digit() && is_cjk_char(n))
                    }
                    _ => true,
                };
                if !drop_space {
                    cleaned.push(' ');
                }
                i = j;
            } else {
                cleaned.push(c);
                i += 1;
            }
        }
        if !cleaned.is_empty() {
            out_lines.push(cleaned);
        }
    }
    out_lines.join("\n")
}

#[cfg(windows)]
pub fn recognize_image_text(image_path: &Path) -> Result<String, String> {
    use windows::core::HSTRING;
    use windows::Graphics::Imaging::{BitmapDecoder, BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::{FileAccessMode, StorageFile};
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

    if !image_path.exists() {
        return Err("图片文件不存在".to_string());
    }

    // Ensure COM/WinRT apartment is initialized on this worker thread
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let abs = std::fs::canonicalize(image_path).unwrap_or_else(|_| image_path.to_path_buf());
    let raw_str = abs.to_string_lossy();
    // WinRT StorageFile::GetFileFromPathAsync rejects the verbatim \\?\ prefix
    let clean_path = raw_str.strip_prefix(r"\\?\").unwrap_or(&raw_str);

    let hpath = HSTRING::from(clean_path);
    let file = StorageFile::GetFileFromPathAsync(&hpath)
        .map_err(|e| format!("无法打开图片文件: {e}"))?
        .get()
        .map_err(|e| format!("读取图片文件失败: {e}"))?;

    let stream = file
        .OpenAsync(FileAccessMode::Read)
        .map_err(|e| format!("无法打开图片流: {e}"))?
        .get()
        .map_err(|e| format!("读取图片流失败: {e}"))?;

    let decoder = BitmapDecoder::CreateAsync(&stream)
        .map_err(|e| format!("图片解码器创建失败: {e}"))?
        .get()
        .map_err(|e| format!("图片解码失败: {e}"))?;

    let bitmap = decoder
        .GetSoftwareBitmapAsync()
        .map_err(|e| format!("获取位图失败: {e}"))?
        .get()
        .map_err(|e| format!("位图解码失败: {e}"))?;

    // Convert to Bgra8 if needed so OcrEngine always accepts it
    let ocr_bitmap = if bitmap.BitmapPixelFormat().ok() == Some(BitmapPixelFormat::Bgra8) {
        bitmap
    } else {
        SoftwareBitmap::Convert(&bitmap, BitmapPixelFormat::Bgra8)
            .map_err(|e| format!("转换 OCR 位图格式失败: {e}"))?
    };

    let engine = OcrEngine::TryCreateFromUserProfileLanguages()
        .map_err(|e| format!("无法初始化 Windows 离线 OCR 引擎（请确认系统已安装语言包）: {e}"))?;

    let result = engine
        .RecognizeAsync(&ocr_bitmap)
        .map_err(|e| format!("OCR 识别启动失败: {e}"))?
        .get()
        .map_err(|e| format!("OCR 识别失败: {e}"))?;

    let mut lines_out = Vec::new();
    if let Ok(lines) = result.Lines() {
        for i in 0..lines.Size().unwrap_or(0) {
            if let Ok(line) = lines.GetAt(i) {
                if let Ok(txt) = line.Text() {
                    let s = txt.to_string();
                    if !s.trim().is_empty() {
                        lines_out.push(s);
                    }
                }
            }
        }
    }

    if lines_out.is_empty() {
        let fallback = result
            .Text()
            .map(|t| t.to_string())
            .unwrap_or_default();
        Ok(normalize_ocr_text(&fallback))
    } else {
        Ok(normalize_ocr_text(&lines_out.join("\n")))
    }
}

#[cfg(not(windows))]
pub fn recognize_image_text(_image_path: &Path) -> Result<String, String> {
    Err("当前系统不支持 Windows 离线 OCR".to_string())
}
