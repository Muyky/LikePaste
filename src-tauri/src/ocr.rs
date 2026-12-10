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

/// High-ROI pure-Rust OCR image preprocessing:
/// 1. Dark-mode auto-inversion (WinRT OCR is trained on dark-text-on-light-bg; dark themes drop accuracy sharply)
/// 2. Auto-levels contrast stretch (sharpens anti-aliased strokes)
/// 3. Smart 2x CatmullRom upscaling for small/low-DPI screenshots (<1200w or <700h, capped at 2600px)
/// 4. 24px white safety padding around all edges (prevents edge-clipped characters)
/// Returns (temp_png_path, orig_w, orig_h, scaled_w, scaled_h, pad_px).
#[cfg(windows)]
fn preprocess_image_for_ocr(
    image_path: &Path,
) -> Option<(std::path::PathBuf, u32, u32, f32, f32, f32)> {
    use image::{imageops, GrayImage, Luma};

    let dyn_img = image::open(image_path).ok()?;
    let orig_w = dyn_img.width().max(1);
    let orig_h = dyn_img.height().max(1);

    let mut gray = dyn_img.to_luma8();

    // 1. Detect dark-mode background via mean luminance
    let pixels = gray.as_raw();
    if pixels.is_empty() {
        return None;
    }
    let step = (pixels.len() / 8000).max(1);
    let mut sum: u64 = 0;
    let mut cnt: u64 = 0;
    let mut hist = [0u32; 256];
    let mut idx = 0;
    while idx < pixels.len() {
        let v = pixels[idx];
        sum += v as u64;
        cnt += 1;
        hist[v as usize] += 1;
        idx += step;
    }
    let mean_luma = (sum as f32) / (cnt.max(1) as f32);
    let is_dark = mean_luma < 118.0;

    // 2. Auto-levels (2%..98% percentile stretch) + optional dark-mode inversion
    let low_target = ((cnt as f32) * 0.02) as u32;
    let high_target = ((cnt as f32) * 0.98) as u32;
    let mut acc = 0u32;
    let mut p_low = 0u8;
    let mut p_high = 255u8;
    for (v, &c) in hist.iter().enumerate() {
        acc += c;
        if acc >= low_target {
            p_low = v as u8;
            break;
        }
    }
    acc = 0;
    for (v, &c) in hist.iter().enumerate() {
        acc += c;
        if acc >= high_target {
            p_high = v as u8;
            break;
        }
    }
    let span = (p_high as i32 - p_low as i32).max(24) as f32;
    for px in gray.as_mut() {
        let mut norm = ((*px as f32 - p_low as f32) / span).clamp(0.0, 1.0);
        if is_dark {
            norm = 1.0 - norm;
        }
        // Subtle S-curve contrast boost for crisper strokes
        let boosted = (norm * norm * (3.0 - 2.0 * norm)).clamp(0.0, 1.0);
        *px = (boosted * 255.0).round() as u8;
    }

    // 3. Smart scaling:
    //    - Downscale huge/long screenshots above 2600px to avoid OOM & slow WinRT OCR
    //    - Upscale small screenshots (<1200w or <700h) up to 2x (capped at 2600px) so 11-14px text is crisp
    let max_dim = orig_w.max(orig_h);
    let scale: f32 = if max_dim > 2600 {
        (2600.0 / (max_dim as f32)).clamp(0.15, 1.0)
    } else if orig_w < 1200 || orig_h < 700 {
        (2600.0 / (max_dim as f32)).min(2.0).max(1.0)
    } else {
        1.0
    };
    let scaled_w = ((orig_w as f32) * scale).round().max(1.0) as u32;
    let scaled_h = ((orig_h as f32) * scale).round().max(1.0) as u32;
    let resized = if (scale - 1.0).abs() > 0.04 {
        let filter = if scale < 1.0 {
            imageops::FilterType::Triangle
        } else {
            imageops::FilterType::CatmullRom
        };
        imageops::resize(&gray, scaled_w, scaled_h, filter)
    } else {
        gray
    };

    // 4. Add 24px white safety padding around all edges
    let pad: u32 = 24;
    let mut padded = GrayImage::from_pixel(scaled_w + pad * 2, scaled_h + pad * 2, Luma([255u8]));
    imageops::overlay(&mut padded, &resized, pad as i64, pad as i64);

    let tmp_name = format!(
        "likepaste_ocr_{}_{}.png",
        std::process::id(),
        chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0)
    );
    let tmp_path = std::env::temp_dir().join(tmp_name);
    padded.save(&tmp_path).ok()?;
    Some((tmp_path, orig_w, orig_h, scaled_w as f32, scaled_h as f32, pad as f32))
}

static OCR_CONCURRENCY_GUARD: once_cell::sync::Lazy<std::sync::Mutex<()>> =
    once_cell::sync::Lazy::new(|| std::sync::Mutex::new(()));

#[cfg(windows)]
pub fn recognize_image_with_layout(image_path: &Path) -> Result<OcrResultData, String> {
    let _ocr_slot = OCR_CONCURRENCY_GUARD
        .lock()
        .unwrap_or_else(|e| e.into_inner());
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

    let prep = preprocess_image_for_ocr(image_path);
    let target_path = prep
        .as_ref()
        .map(|(p, _, _, _, _, _)| p.as_path())
        .unwrap_or(image_path);

    let abs = std::fs::canonicalize(target_path).unwrap_or_else(|_| target_path.to_path_buf());
    let raw_str = abs.to_string_lossy();
    let clean_path = raw_str.strip_prefix(r"\\?\").unwrap_or(&raw_str);

    let run_winrt = || -> Result<OcrResultData, String> {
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

        let bmp_w = ocr_bitmap.PixelWidth().unwrap_or(1).max(1) as f32;
        let bmp_h = ocr_bitmap.PixelHeight().unwrap_or(1).max(1) as f32;
        let (orig_w, orig_h, content_w, content_h, pad) = if let Some((_, ow, oh, sw, sh, p)) = prep {
            (ow, oh, sw.max(1.0), sh.max(1.0), p)
        } else {
            (bmp_w as u32, bmp_h as u32, bmp_w, bmp_h, 0.0)
        };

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
                                    // Map preprocessed padded coords accurately back to original image [0..1]
                                    let nx = ((rect.X - pad) / content_w).clamp(0.0, 1.0);
                                    let ny = ((rect.Y - pad) / content_h).clamp(0.0, 1.0);
                                    let nw = (rect.Width / content_w).clamp(0.0, 1.0 - nx);
                                    let nh = (rect.Height / content_h).clamp(0.0, 1.0 - ny);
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
                width: orig_w,
                height: orig_h,
                lines: line_boxes,
            },
        })
    };

    let out = run_winrt();
    if let Some((tmp_path, _, _, _, _, _)) = prep {
        let _ = std::fs::remove_file(tmp_path);
    }
    out
}

#[cfg(not(windows))]
pub fn recognize_image_with_layout(_image_path: &Path) -> Result<OcrResultData, String> {
    Err("当前系统不支持 Windows 离线 OCR".to_string())
}
