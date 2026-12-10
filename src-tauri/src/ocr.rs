use std::path::Path;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrWordBox {
    pub text: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrLineBox {
    pub text: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub words: Vec<OcrWordBox>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrLayout {
    pub width: u32,
    pub height: u32,
    pub lines: Vec<OcrLineBox>,
}

#[derive(Debug, Clone)]
pub struct OcrResultData {
    pub text: String,
    pub layout: OcrLayout,
}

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

/// Merges `ocrLayout` into an item's existing `metadata_json` without disturbing image dimensions/colors/dhash.
pub fn merge_ocr_layout_into_metadata(existing: Option<&str>, layout: &OcrLayout) -> String {
    let mut obj = existing
        .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default();
    if let Ok(val) = serde_json::to_value(layout) {
        obj.insert("ocrLayout".to_string(), val);
    }
    serde_json::Value::Object(obj).to_string()
}

#[cfg(windows)]
pub fn recognize_image_with_layout(image_path: &Path) -> Result<OcrResultData, String> {
    use windows::core::HSTRING;
    use windows::Graphics::Imaging::{BitmapDecoder, BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::{FileAccessMode, StorageFile};
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

    if !image_path.exists() {
        return Err("图片文件不存在".to_string());
    }

    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let abs = std::fs::canonicalize(image_path).unwrap_or_else(|_| image_path.to_path_buf());
    let raw_str = abs.to_string_lossy();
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

    let ocr_bitmap = if bitmap.BitmapPixelFormat().ok() == Some(BitmapPixelFormat::Bgra8) {
        bitmap
    } else {
        SoftwareBitmap::Convert(&bitmap, BitmapPixelFormat::Bgra8)
            .map_err(|e| format!("转换 OCR 位图格式失败: {e}"))?
    };

    let img_w = ocr_bitmap.PixelWidth().unwrap_or(1).max(1) as f32;
    let img_h = ocr_bitmap.PixelHeight().unwrap_or(1).max(1) as f32;

    let engine = OcrEngine::TryCreateFromUserProfileLanguages()
        .map_err(|e| format!("无法初始化 Windows 离线 OCR 引擎（请确认系统已安装语言包）: {e}"))?;

    let result = engine
        .RecognizeAsync(&ocr_bitmap)
        .map_err(|e| format!("OCR 识别启动失败: {e}"))?
        .get()
        .map_err(|e| format!("OCR 识别失败: {e}"))?;

    let mut lines_text = Vec::new();
    let mut line_boxes = Vec::new();

    if let Ok(lines) = result.Lines() {
        for i in 0..lines.Size().unwrap_or(0) {
            if let Ok(line) = lines.GetAt(i) {
                let raw_line = line.Text().map(|t| t.to_string()).unwrap_or_default();
                let clean_line = normalize_ocr_text(&raw_line);
                if clean_line.trim().is_empty() {
                    continue;
                }
                lines_text.push(clean_line.clone());

                let mut word_boxes = Vec::new();
                let mut min_x = f32::MAX;
                let mut min_y = f32::MAX;
                let mut max_x = 0.0f32;
                let mut max_y = 0.0f32;

                if let Ok(words) = line.Words() {
                    for j in 0..words.Size().unwrap_or(0) {
                        if let Ok(word) = words.GetAt(j) {
                            let wtxt = word.Text().map(|t| t.to_string()).unwrap_or_default();
                            if wtxt.trim().is_empty() {
                                continue;
                            }
                            if let Ok(rect) = word.BoundingRect() {
                                let nx = (rect.X / img_w).clamp(0.0, 1.0);
                                let ny = (rect.Y / img_h).clamp(0.0, 1.0);
                                let nw = (rect.Width / img_w).clamp(0.0, 1.0 - nx);
                                let nh = (rect.Height / img_h).clamp(0.0, 1.0 - ny);
                                if nw <= 0.0 || nh <= 0.0 {
                                    continue;
                                }
                                min_x = min_x.min(nx);
                                min_y = min_y.min(ny);
                                max_x = max_x.max(nx + nw);
                                max_y = max_y.max(ny + nh);
                                word_boxes.push(OcrWordBox {
                                    text: wtxt,
                                    x: nx,
                                    y: ny,
                                    w: nw,
                                    h: nh,
                                });
                            }
                        }
                    }
                }

                if !word_boxes.is_empty() && min_x < max_x && min_y < max_y {
                    line_boxes.push(OcrLineBox {
                        text: clean_line,
                        x: min_x,
                        y: min_y,
                        w: (max_x - min_x).clamp(0.0, 1.0),
                        h: (max_y - min_y).clamp(0.0, 1.0),
                        words: word_boxes,
                    });
                }
            }
        }
    }

    let text = if lines_text.is_empty() {
        let fallback = result.Text().map(|t| t.to_string()).unwrap_or_default();
        normalize_ocr_text(&fallback)
    } else {
        lines_text.join("\n")
    };

    Ok(OcrResultData {
        text,
        layout: OcrLayout {
            width: img_w as u32,
            height: img_h as u32,
            lines: line_boxes,
        },
    })
}

#[cfg(not(windows))]
pub fn recognize_image_with_layout(_image_path: &Path) -> Result<OcrResultData, String> {
    Err("当前系统不支持 Windows 离线 OCR".to_string())
}
