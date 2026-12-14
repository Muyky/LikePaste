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

pub const CURRENT_OCR_VERSION: u32 = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrLayout {
    pub width: u32,
    pub height: u32,
    #[serde(default)]
    pub version: u32,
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
            // Merge hyphenated Latin line wraps (e.g. "exam-\nple" -> "example")
            if let Some(prev_line) = out_lines.last_mut() {
                let ends_with_latin_hyphen = prev_line.ends_with('-')
                    && prev_line
                        .chars()
                        .rev()
                        .nth(1)
                        .map(|c| c.is_ascii_alphabetic())
                        .unwrap_or(false);
                let starts_with_lower_latin = cleaned
                    .chars()
                    .next()
                    .map(|c| c.is_ascii_lowercase())
                    .unwrap_or(false);
                if ends_with_latin_hyphen && starts_with_lower_latin {
                    prev_line.pop();
                    prev_line.push_str(&cleaned);
                    continue;
                }
            }
            out_lines.push(cleaned);
        }
    }
    out_lines.join("\n")
}

/// Removes legacy embedded `ocrLayout` from `metadata_json` so list queries stay lightweight.
pub fn strip_ocr_layout_from_metadata(existing: Option<&str>) -> Option<String> {
    let raw = existing?;
    if !raw.contains("ocrLayout") {
        return Some(raw.to_string());
    }
    let mut obj = serde_json::from_str::<serde_json::Value>(raw)
        .ok()
        .and_then(|v| v.as_object().cloned())?;
    obj.remove("ocrLayout");
    if obj.is_empty() {
        None
    } else {
        Some(serde_json::Value::Object(obj).to_string())
    }
}

/// Extracts legacy embedded `ocrLayout` from `metadata_json` for transparent lazy migration.
pub fn extract_legacy_ocr_layout(existing: Option<&str>) -> Option<OcrLayout> {
    let raw = existing?;
    if !raw.contains("ocrLayout") {
        return None;
    }
    let val = serde_json::from_str::<serde_json::Value>(raw).ok()?;
    let layout_val = val.get("ocrLayout")?;
    serde_json::from_value::<OcrLayout>(layout_val.clone()).ok()
}

/// High-ROI pure-Rust OCR image preprocessing (zero disk I/O):
/// 1. Dark-mode auto-inversion (WinRT OCR is trained on dark-text-on-light-bg; dark themes drop accuracy sharply)
/// 2. Auto-levels contrast stretch (sharpens anti-aliased strokes)
/// 3. Smart scaling (downscale >2600px, upscale small screenshots up to 2x capped at 2600px)
/// 4. 24px white safety padding around all edges (prevents edge-clipped characters)
/// Returns in-memory Gray8 buffer + geometry metadata:
/// (gray_bytes, padded_w, padded_h, orig_w, orig_h, scaled_w, scaled_h, pad_px).
#[cfg(windows)]
fn preprocess_image_for_ocr(
    image_path: &Path,
) -> Option<(Vec<u8>, u32, u32, u32, u32, f32, f32, f32)> {
    use image::{imageops, GrayImage, Luma};

    if !crate::img_protocol::image_within_pixel_limit(image_path) {
        return None;
    }

    let (orig_w, orig_h, mut gray) = {
        let _permit = crate::img_protocol::DecodePermit::acquire();
        let dyn_img = image::open(image_path).ok()?;
        let w = dyn_img.width().max(1);
        let h = dyn_img.height().max(1);
        (w, h, dyn_img.to_luma8())
    };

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
        // Gentle S-curve contrast boost (blended 35% so thin Latin strokes like i/l/1/. stay intact)
        let s_curve = norm * norm * (3.0 - 2.0 * norm);
        let boosted = (0.65 * norm + 0.35 * s_curve).clamp(0.0, 1.0);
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

    // 4. Add 24px white safety padding around all edges (in-memory Gray8 buffer, zero temp files)
    let pad: u32 = 24;
    let padded_w = scaled_w + pad * 2;
    let padded_h = scaled_h + pad * 2;
    let mut padded = GrayImage::from_pixel(padded_w, padded_h, Luma([255u8]));
    imageops::overlay(&mut padded, &resized, pad as i64, pad as i64);

    Some((
        padded.into_raw(),
        padded_w,
        padded_h,
        orig_w,
        orig_h,
        scaled_w as f32,
        scaled_h as f32,
        pad as f32,
    ))
}

static OCR_CONCURRENCY_GUARD: std::sync::LazyLock<std::sync::Mutex<()>> =
    std::sync::LazyLock::new(|| std::sync::Mutex::new(()));

/// Determines whether a primary OCR result looks like non-CJK (English / code / numbers)
/// or empty, warranting a secondary pass with the `en-US` WinRT OCR engine on CJK systems.
pub fn should_retry_english_ocr(text: &str) -> bool {
    let mut total = 0usize;
    let mut cjk = 0usize;
    for c in text.chars() {
        if c.is_whitespace() {
            continue;
        }
        total += 1;
        if is_cjk_char(c) {
            cjk += 1;
        }
    }
    if total == 0 {
        return true;
    }
    total >= 4 && (cjk as f32) / (total as f32) < 0.08
}

/// Determines whether a layout has mixed Latin/English lines worth running a secondary `en-US` pass for.
pub fn has_mixed_latin_lines(layout: &OcrLayout) -> bool {
    let mut total_non_ws = 0usize;
    let mut total_ascii_alpha = 0usize;
    for line in &layout.lines {
        let mut line_cjk = 0usize;
        let mut line_ascii = 0usize;
        for c in line.text.chars() {
            if c.is_whitespace() {
                continue;
            }
            total_non_ws += 1;
            if is_cjk_char(c) {
                line_cjk += 1;
            } else if c.is_ascii_alphabetic() {
                line_ascii += 1;
                total_ascii_alpha += 1;
            }
        }
        if line_cjk == 0 && line_ascii >= 3 {
            return true;
        }
    }
    total_ascii_alpha >= 4 && total_ascii_alpha * 100 >= total_non_ws.max(1) * 15
}

/// Merges primary (typically CJK) OCR results with an `en-US` secondary pass:
/// - If the whole image is predominantly non-CJK and `en-US` scores higher, uses `en-US` entirely.
/// - Otherwise upgrades individual non-CJK lines where `en-US` produces cleaner word boxes & text.
pub fn merge_bilingual_results(mut primary: OcrResultData, en_res: OcrResultData) -> OcrResultData {
    if en_res.text.trim().is_empty() {
        return primary;
    }
    if should_retry_english_ocr(&primary.text) {
        let primary_words: usize = primary.layout.lines.iter().map(|l| l.words.len()).sum();
        let en_words: usize = en_res.layout.lines.iter().map(|l| l.words.len()).sum();
        let primary_score = ocr_english_quality_score(&primary.text, primary_words);
        let en_score = ocr_english_quality_score(&en_res.text, en_words);
        if primary.text.trim().is_empty() || en_score > primary_score {
            return en_res;
        }
        return primary;
    }

    let mut changed = false;
    for line in &mut primary.layout.lines {
        let mut non_ws = 0usize;
        let mut cjk = 0usize;
        let mut ascii_alpha = 0usize;
        for c in line.text.chars() {
            if c.is_whitespace() {
                continue;
            }
            non_ws += 1;
            if is_cjk_char(c) {
                cjk += 1;
            } else if c.is_ascii_alphabetic() {
                ascii_alpha += 1;
            }
        }
        if non_ws == 0 || ascii_alpha < 2 || (cjk > 0 && cjk * 10 >= non_ws) {
            continue;
        }

        let mut best_match: Option<(&OcrLineBox, f32)> = None;
        for en_line in &en_res.layout.lines {
            let v_inter = (line.y + line.h).min(en_line.y + en_line.h) - line.y.max(en_line.y);
            if v_inter <= 0.0 {
                continue;
            }
            let v_union = (line.y + line.h).max(en_line.y + en_line.h) - line.y.min(en_line.y);
            let v_iou = v_inter / v_union.max(1e-5);
            let v_min_cov = v_inter / line.h.min(en_line.h).max(1e-5);
            if v_iou < 0.45 && v_min_cov < 0.55 {
                continue;
            }
            let h_inter = (line.x + line.w).min(en_line.x + en_line.x * 0.0 + en_line.w) - line.x.max(en_line.x);
            let h_ratio = h_inter / line.w.max(1e-5);
            if h_ratio < 0.5 {
                continue;
            }
            if best_match.map(|(_, best_h)| h_inter > best_h).unwrap_or(true) {
                best_match = Some((en_line, h_inter));
            }
        }

        if let Some((en_line, _)) = best_match {
            let p_score = ocr_english_quality_score(&line.text, line.words.len());
            let e_score = ocr_english_quality_score(&en_line.text, en_line.words.len());
            if !en_line.text.trim().is_empty() && e_score > p_score {
                *line = en_line.clone();
                changed = true;
            }
        }
    }

    if changed {
        let joined = primary
            .layout
            .lines
            .iter()
            .map(|l| l.text.as_str())
            .collect::<Vec<_>>()
            .join("\n");
        primary.text = normalize_ocr_text(&joined);
    }
    primary
}

/// Heuristic quality score for comparing two OCR passes on predominantly Latin/code screenshots.
pub fn ocr_english_quality_score(text: &str, word_count: usize) -> i32 {
    let mut ascii_alnum = 0i32;
    let mut cjk_noise = 0i32;
    for c in text.chars() {
        if c.is_ascii_alphanumeric() {
            ascii_alnum += 1;
        } else if is_cjk_char(c) {
            cjk_noise += 1;
        }
    }
    let multi_char_tokens = text
        .split_whitespace()
        .filter(|tok| tok.chars().filter(|c| c.is_ascii_alphanumeric()).count() >= 2)
        .count() as i32;
    let single_char_tokens = text
        .split_whitespace()
        .filter(|tok| tok.chars().count() == 1 && tok.chars().all(|c| c.is_ascii_alphabetic()))
        .count() as i32;
    ascii_alnum + multi_char_tokens * 3 + (word_count as i32) - single_char_tokens * 2 - cjk_noise * 2
}

#[cfg(windows)]
fn run_ocr_engine_on_bitmap(
    engine: &windows::Media::Ocr::OcrEngine,
    ocr_bitmap: &windows::Graphics::Imaging::SoftwareBitmap,
    orig_w: u32,
    orig_h: u32,
    content_w: f32,
    content_h: f32,
    pad: f32,
) -> Result<OcrResultData, String> {
    let result = engine
        .RecognizeAsync(ocr_bitmap)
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
                    word_boxes.sort_by(|a, b| a.x.total_cmp(&b.x));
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
        normalize_ocr_text(&lines_text.join("\n"))
    };

    Ok(OcrResultData {
        text,
        layout: OcrLayout {
            width: orig_w,
            height: orig_h,
            version: CURRENT_OCR_VERSION,
            lines: line_boxes,
        },
    })
}

#[cfg(windows)]
pub fn recognize_image_with_layout(image_path: &Path) -> Result<OcrResultData, String> {
    let _ocr_slot = OCR_CONCURRENCY_GUARD
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    use windows::core::HSTRING;
    use windows::Globalization::Language;
    use windows::Graphics::Imaging::{BitmapDecoder, BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;
    use windows::Storage::{FileAccessMode, StorageFile};
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

    if !image_path.exists() {
        return Err("图片文件不存在".to_string());
    }

    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let prep = preprocess_image_for_ocr(image_path);

    let (ocr_bitmap, orig_w, orig_h, content_w, content_h, pad) =
        if let Some((gray_bytes, padded_w, padded_h, ow, oh, sw, sh, p)) = prep {
            let writer = DataWriter::new().map_err(|e| format!("创建位图缓冲区失败: {e}"))?;
            writer
                .WriteBytes(&gray_bytes)
                .map_err(|e| format!("写入位图字节失败: {e}"))?;
            let ibuffer = writer
                .DetachBuffer()
                .map_err(|e| format!("分离位图缓冲区失败: {e}"))?;
            let gray_bmp = SoftwareBitmap::CreateCopyFromBuffer(
                &ibuffer,
                BitmapPixelFormat::Gray8,
                padded_w as i32,
                padded_h as i32,
            )
            .map_err(|e| format!("创建内存位图失败: {e}"))?;
            let bgra_bmp = SoftwareBitmap::Convert(&gray_bmp, BitmapPixelFormat::Bgra8)
                .map_err(|e| format!("转换 OCR 位图格式失败: {e}"))?;
            (bgra_bmp, ow, oh, sw.max(1.0), sh.max(1.0), p)
        } else {
            // Fallback path if image crate cannot decode exotic format: decode directly via WinRT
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
            let bgra_bmp = if bitmap.BitmapPixelFormat().ok() == Some(BitmapPixelFormat::Bgra8) {
                bitmap
            } else {
                SoftwareBitmap::Convert(&bitmap, BitmapPixelFormat::Bgra8)
                    .map_err(|e| format!("转换 OCR 位图格式失败: {e}"))?
            };
            let bw = bgra_bmp.PixelWidth().unwrap_or(1).max(1) as f32;
            let bh = bgra_bmp.PixelHeight().unwrap_or(1).max(1) as f32;
            (bgra_bmp, bw as u32, bh as u32, bw, bh, 0.0)
        };

    let engine = OcrEngine::TryCreateFromUserProfileLanguages()
        .map_err(|e| format!("无法初始化 Windows 离线 OCR 引擎（请确认系统已安装语言包）: {e}"))?;

    let primary = run_ocr_engine_on_bitmap(
        &engine,
        &ocr_bitmap,
        orig_w,
        orig_h,
        content_w,
        content_h,
        pad,
    )?;

    // Bilingual smart re-verification (#10):
    // On Chinese/CJK Windows systems, if the primary pass found almost no CJK characters
    // OR contains mixed Latin/English lines, re-verify the same in-memory bitmap with `en-US`
    // and merge/upgrade either the whole result or individual non-CJK lines.
    let primary_lang = engine
        .RecognizerLanguage()
        .and_then(|l| l.LanguageTag())
        .map(|s| s.to_string().to_lowercase())
        .unwrap_or_default();
    if !primary_lang.starts_with("en")
        && (should_retry_english_ocr(&primary.text) || has_mixed_latin_lines(&primary.layout))
    {
        if let Ok(en_lang) = Language::CreateLanguage(&HSTRING::from("en-US")) {
            if let Ok(en_engine) = OcrEngine::TryCreateFromLanguage(&en_lang) {
                if let Ok(en_res) = run_ocr_engine_on_bitmap(
                    &en_engine,
                    &ocr_bitmap,
                    orig_w,
                    orig_h,
                    content_w,
                    content_h,
                    pad,
                ) {
                    return Ok(merge_bilingual_results(primary, en_res));
                }
            }
        }
    }

    Ok(primary)
}

#[cfg(not(windows))]
pub fn recognize_image_with_layout(_image_path: &Path) -> Result<OcrResultData, String> {
    Err("当前系统不支持 Windows 离线 OCR".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_ocr_text_handles_cjk_latin_and_hyphen_wraps() {
        let raw = "你 好 世 界 123\nHello   world exam-\nple text";
        let got = normalize_ocr_text(raw);
        assert_eq!(got, "你好世界123\nHello world example text");
    }

    #[test]
    fn strip_ocr_layout_preserves_image_meta() {
        let meta = r#"{"width":800,"height":600,"ocrLayout":{"width":800,"height":600,"lines":[]}}"#;
        let stripped = strip_ocr_layout_from_metadata(Some(meta)).unwrap();
        assert!(!stripped.contains("ocrLayout"));
        assert!(stripped.contains("\"width\":800"));
        assert!(stripped.contains("\"height\":600"));
    }

    #[test]
    fn bilingual_retry_detects_english_and_scores_clean_code_higher() {
        assert!(should_retry_english_ocr("const total = items.length;"));
        assert!(should_retry_english_ocr(""));
        assert!(!should_retry_english_ocr("这是一段包含 English 单词的中文句子"));

        let clean_en = ocr_english_quality_score("fn main() { println!(\"hello\"); }", 4);
        let noisy_cjk = ocr_english_quality_score("f n m a i n 日 本", 8);
        assert!(clean_en > noisy_cjk);
    }

    #[test]
    fn merge_bilingual_results_upgrades_english_lines_and_keeps_cjk() {
        let mk_word = |text: &str, x: f32, y: f32, w: f32, h: f32| OcrWordBox {
            text: text.to_string(),
            x,
            y,
            w,
            h,
        };
        let primary = OcrResultData {
            text: "这是一段中文标题\ni m p o r t R e a c t".to_string(),
            layout: OcrLayout {
                width: 800,
                height: 200,
                version: CURRENT_OCR_VERSION,
                lines: vec![
                    OcrLineBox {
                        text: "这是一段中文标题".to_string(),
                        x: 0.05,
                        y: 0.1,
                        w: 0.4,
                        h: 0.15,
                        words: vec![mk_word("这是一段中文标题", 0.05, 0.1, 0.4, 0.15)],
                    },
                    OcrLineBox {
                        text: "i m p o r t R e a c t".to_string(),
                        x: 0.05,
                        y: 0.4,
                        w: 0.5,
                        h: 0.15,
                        words: vec![
                            mk_word("i", 0.05, 0.4, 0.03, 0.15),
                            mk_word("m", 0.09, 0.4, 0.03, 0.15),
                        ],
                    },
                ],
            },
        };
        let en_res = OcrResultData {
            text: "zhe shi\nimport React".to_string(),
            layout: OcrLayout {
                width: 800,
                height: 200,
                version: CURRENT_OCR_VERSION,
                lines: vec![
                    OcrLineBox {
                        text: "zhe shi".to_string(),
                        x: 0.05,
                        y: 0.1,
                        w: 0.4,
                        h: 0.15,
                        words: vec![mk_word("zhe", 0.05, 0.1, 0.15, 0.15)],
                    },
                    OcrLineBox {
                        text: "import React".to_string(),
                        x: 0.05,
                        y: 0.4,
                        w: 0.5,
                        h: 0.15,
                        words: vec![
                            mk_word("import", 0.05, 0.4, 0.2, 0.15),
                            mk_word("React", 0.27, 0.4, 0.28, 0.15),
                        ],
                    },
                ],
            },
        };
        assert!(has_mixed_latin_lines(&primary.layout));
        let merged = merge_bilingual_results(primary, en_res);
        assert_eq!(merged.layout.lines[0].text, "这是一段中文标题");
        assert_eq!(merged.layout.lines[1].text, "import React");
        assert_eq!(merged.layout.lines[1].words.len(), 2);
        assert_eq!(merged.text, "这是一段中文标题\nimport React");
    }
}
