use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use once_cell::sync::Lazy;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};

use crate::db::Database;
use crate::models::{ContentType, NewClipboardPayload};
use crate::win32_helper::platform;

static SUPPRESS_NEXT_CLIPBOARD_EVENT: AtomicBool = AtomicBool::new(false);
static LAST_CLIPBOARD_SEQ: AtomicU32 = AtomicU32::new(0);
static LAST_PAYLOAD_SIG: Lazy<Mutex<String>> = Lazy::new(|| Mutex::new(String::new()));

pub fn suppress_next_event() {
    SUPPRESS_NEXT_CLIPBOARD_EVENT.store(true, Ordering::SeqCst);
}

pub fn classify_text(text: &str) -> (ContentType, Option<String>, Option<String>) {
    let trimmed = text.trim();

    // 1. Color detection (#RGB, #RRGGBB, #RRGGBBAA, rgb(...), hsl(...))
    if is_color_string(trimmed) {
        return (
            ContentType::Color,
            Some(trimmed.to_uppercase()),
            Some(serde_json::json!({ "hex": trimmed }).to_string()),
        );
    }

    // 2. Link detection
    if (trimmed.starts_with("http://") || trimmed.starts_with("https://"))
        && !trimmed.contains('\n')
        && !trimmed.contains(' ')
    {
        let host = trimmed
            .trim_start_matches("https://")
            .trim_start_matches("http://")
            .split('/')
            .next()
            .unwrap_or(trimmed)
            .to_string();
        return (
            ContentType::Link,
            Some(host.clone()),
            Some(serde_json::json!({ "host": host }).to_string()),
        );
    }

    // 3. Code heuristics
    if looks_like_code(trimmed) {
        let lang = detect_code_language(trimmed);
        return (
            ContentType::Code,
            Some(lang.to_string()),
            Some(serde_json::json!({ "language": lang }).to_string()),
        );
    }

    (ContentType::Text, None, None)
}

fn is_color_string(s: &str) -> bool {
    if let Some(hex) = s.strip_prefix('#') {
        return matches!(hex.len(), 3 | 6 | 8) && hex.chars().all(|c| c.is_ascii_hexdigit());
    }
    let lower = s.to_lowercase();
    (lower.starts_with("rgb(") || lower.starts_with("rgba(") || lower.starts_with("hsl("))
        && lower.ends_with(')')
        && lower.len() <= 40
}

fn looks_like_code(s: &str) -> bool {
    let lines = s.lines().count();
    let indicators = [
        "fn ", "pub fn ", "const ", "let ", "function ", "import ", "export ",
        "class ", "interface ", "def ", "return ", "=>", "SELECT ", "FROM ",
        "curl ", "docker ", "git ", "pnpm ", "npm ", "cargo ",
    ];
    let hit_count = indicators.iter().filter(|k| s.contains(**k)).count();
    (lines >= 2 && hit_count >= 1) || hit_count >= 2 || (s.starts_with('{') && s.ends_with('}') && s.contains(':'))
}

fn detect_code_language(s: &str) -> &'static str {
    if s.contains("fn ") || s.contains("impl ") || s.contains("let mut ") {
        "Rust"
    } else if s.contains("interface ") || s.contains(": string") || s.contains("tsx") {
        "TypeScript"
    } else if s.contains("function ") || s.contains("const ") || s.contains("=>") {
        "JavaScript"
    } else if s.contains("def ") || (s.contains("import ") && s.contains(':')) {
        "Python"
    } else if s.contains("SELECT ") && s.contains("FROM ") {
        "SQL"
    } else if s.starts_with('{') && s.ends_with('}') {
        "JSON"
    } else if s.contains("git ") || s.contains("cargo ") || s.contains("pnpm ") || s.contains("docker ") {
        "Shell"
    } else {
        "Code"
    }
}

fn is_supported_image_ext(ext: &str) -> bool {
    matches!(
        ext,
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "ico" | "tif" | "tiff" | "svg"
    )
}

fn cache_image_file(src_path: &std::path::Path, images_dir: &std::path::Path) -> Option<(String, String, Option<(u32, u32)>)> {
    let ext = src_path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())?;
    if !is_supported_image_ext(&ext) {
        return None;
    }
    let bytes = std::fs::read(src_path).ok()?;
    if bytes.is_empty() || bytes.len() > 30 * 1024 * 1024 {
        return None;
    }

    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    let hash = hex::encode(hasher.finalize());
    let out_ext = if ext == "jpeg" { "jpg" } else { ext.as_str() };
    let file_path = images_dir.join(format!("{}.{}", &hash[..24], out_ext));
    if !file_path.exists() {
        std::fs::write(&file_path, &bytes).ok()?;
    }

    let dims = if out_ext == "svg" {
        None
    } else {
        image::image_dimensions(&file_path).ok()
    };

    let format_label = out_ext.to_uppercase();
    let title = match dims {
        Some((w, h)) => format!("{} × {} · {}", w, h, format_label),
        None => format!("{} 图片", format_label),
    };
    Some((file_path.to_string_lossy().to_string(), title, dims))
}

fn save_raw_png(png_bytes: &[u8], images_dir: &std::path::Path) -> Option<(String, u32, u32)> {
    let img = image::load_from_memory_with_format(png_bytes, image::ImageFormat::Png).ok()?;
    let width = img.width();
    let height = img.height();

    let mut hasher = Sha256::new();
    hasher.update(png_bytes);
    let hash = hex::encode(hasher.finalize());
    let file_path = images_dir.join(format!("{}.png", &hash[..24]));

    if !file_path.exists() {
        std::fs::write(&file_path, png_bytes).ok()?;
    }
    Some((file_path.to_string_lossy().to_string(), width, height))
}

fn decode_dib_fallback(bmp_bytes: &[u8]) -> Option<image::DynamicImage> {
    if bmp_bytes.len() < 54 {
        return None;
    }
    let pixel_offset = u32::from_le_bytes([bmp_bytes[10], bmp_bytes[11], bmp_bytes[12], bmp_bytes[13]]) as usize;
    let dib = &bmp_bytes[14..];
    let width = i32::from_le_bytes([dib[4], dib[5], dib[6], dib[7]]);
    let height_raw = i32::from_le_bytes([dib[8], dib[9], dib[10], dib[11]]);
    let bpp = u16::from_le_bytes([dib[14], dib[15]]);
    if width <= 0 || height_raw == 0 || (bpp != 32 && bpp != 24) {
        return None;
    }
    let w = width as u32;
    let h = height_raw.unsigned_abs();
    let top_down = height_raw < 0;
    let bytes_per_pixel = (bpp / 8) as usize;
    let row_stride = ((w as usize * bytes_per_pixel) + 3) & !3;
    if pixel_offset + row_stride * (h as usize) > bmp_bytes.len() {
        return None;
    }
    let pixels = &bmp_bytes[pixel_offset..];
    let mut rgba = vec![0u8; (w * h * 4) as usize];
    for y in 0..(h as usize) {
        let src_y = if top_down { y } else { (h as usize) - 1 - y };
        let src_row = &pixels[src_y * row_stride..src_y * row_stride + (w as usize) * bytes_per_pixel];
        let dst_row = &mut rgba[y * (w as usize) * 4..(y + 1) * (w as usize) * 4];
        for x in 0..(w as usize) {
            let b = src_row[x * bytes_per_pixel];
            let g = src_row[x * bytes_per_pixel + 1];
            let r = src_row[x * bytes_per_pixel + 2];
            let a = if bytes_per_pixel == 4 {
                let raw_a = src_row[x * 4 + 3];
                if raw_a == 0 { 255 } else { raw_a }
            } else {
                255
            };
            dst_row[x * 4] = r;
            dst_row[x * 4 + 1] = g;
            dst_row[x * 4 + 2] = b;
            dst_row[x * 4 + 3] = a;
        }
    }
    image::RgbaImage::from_raw(w, h, rgba).map(image::DynamicImage::ImageRgba8)
}

fn save_bmp_to_png(bmp_bytes: &[u8], images_dir: &std::path::Path) -> Option<(String, u32, u32)> {
    let img = image::load_from_memory_with_format(bmp_bytes, image::ImageFormat::Bmp)
        .ok()
        .or_else(|| decode_dib_fallback(bmp_bytes))?;
    let width = img.width();
    let height = img.height();

    let mut hasher = Sha256::new();
    hasher.update(bmp_bytes);
    let hash = hex::encode(hasher.finalize());
    let file_path = images_dir.join(format!("{}.png", &hash[..24]));

    if !file_path.exists() {
        img.save_with_format(&file_path, image::ImageFormat::Png).ok()?;
    }

    Some((file_path.to_string_lossy().to_string(), width, height))
}

pub fn handle_clipboard_change(app: &AppHandle, db: &Arc<Database>) {
    let seq = platform::get_clipboard_sequence_number();
    if seq != 0 && LAST_CLIPBOARD_SEQ.swap(seq, Ordering::SeqCst) == seq {
        return;
    }

    if SUPPRESS_NEXT_CLIPBOARD_EVENT.swap(false, Ordering::SeqCst) {
        return;
    }

    let settings = db.get_settings();
    if settings.paused {
        return;
    }

    if platform::is_clipboard_private() {
        return;
    }

    let app_info = platform::get_clipboard_source_app_info(db.images_dir());
    let exe_lower = app_info.process_exe.to_lowercase();
    let exe_stem = exe_lower.trim_end_matches(".exe");
    let app_lower = app_info.app_name.to_lowercase();
    let is_ignored = settings.ignore_apps.iter().any(|raw| {
        let rule = raw.trim().to_lowercase();
        if rule.is_empty() {
            return false;
        }
        let rule_stem = rule.trim_end_matches(".exe");
        exe_lower == rule || exe_stem == rule_stem || app_lower == rule_stem
    });
    if is_ignored {
        return;
    }

    let payload = if let Some(files) = platform::read_clipboard_files() {
        // If user copied a single common image file in Explorer, render it as an Image card!
        if files.len() == 1 {
            if let Some((cached_path, title, dims)) =
                cache_image_file(std::path::Path::new(&files[0]), db.images_dir())
            {
                let meta = match dims {
                    Some((w, h)) => serde_json::json!({ "width": w, "height": h, "originalPath": files[0] }),
                    None => serde_json::json!({ "originalPath": files[0] }),
                };
                Some(NewClipboardPayload {
                    content_type: ContentType::Image,
                    text_content: cached_path,
                    preview_title: Some(title),
                    metadata_json: Some(meta.to_string()),
                    source_app: app_info.app_name,
                    source_color: app_info.accent_color,
                    source_icon: app_info.icon_path,
                })
            } else {
                let joined = files.join("\n");
                let meta = serde_json::json!({ "files": files, "count": 1 }).to_string();
                Some(NewClipboardPayload {
                    content_type: ContentType::Files,
                    text_content: joined,
                    preview_title: Some("1 个文件".to_string()),
                    metadata_json: Some(meta),
                    source_app: app_info.app_name,
                    source_color: app_info.accent_color,
                    source_icon: app_info.icon_path,
                })
            }
        } else {
            let count = files.len();
            let joined = files.join("\n");
            let title = format!("{} 个文件", count);
            let meta = serde_json::json!({ "files": files, "count": count }).to_string();
            Some(NewClipboardPayload {
                content_type: ContentType::Files,
                text_content: joined,
                preview_title: Some(title),
                metadata_json: Some(meta),
                source_app: app_info.app_name,
                source_color: app_info.accent_color,
                source_icon: app_info.icon_path,
            })
        }
    } else if let Some(png_bytes) = platform::read_clipboard_png() {
        save_raw_png(&png_bytes, db.images_dir()).map(|(path, width, height)| {
            NewClipboardPayload {
                content_type: ContentType::Image,
                text_content: path,
                preview_title: Some(format!("{} × {} · PNG", width, height)),
                metadata_json: Some(serde_json::json!({ "width": width, "height": height }).to_string()),
                source_app: app_info.app_name,
                source_color: app_info.accent_color,
                source_icon: app_info.icon_path,
            }
        })
    } else if let Some(bmp_bytes) = platform::read_clipboard_bmp() {
        save_bmp_to_png(&bmp_bytes, db.images_dir()).map(|(path, width, height)| {
            NewClipboardPayload {
                content_type: ContentType::Image,
                text_content: path,
                preview_title: Some(format!("{} × {} · PNG", width, height)),
                metadata_json: Some(serde_json::json!({ "width": width, "height": height }).to_string()),
                source_app: app_info.app_name,
                source_color: app_info.accent_color,
                source_icon: app_info.icon_path,
            }
        })
    } else if let Some(text) = platform::read_clipboard_text() {
        if text.trim().is_empty() {
            None
        } else {
            let (content_type, preview_title, metadata_json) = classify_text(&text);
            Some(NewClipboardPayload {
                content_type,
                text_content: text,
                preview_title,
                metadata_json,
                source_app: app_info.app_name,
                source_color: app_info.accent_color,
                source_icon: app_info.icon_path,
            })
        }
    } else {
        None
    };

    if let Some(p) = payload {
        // Ignore redundant delayed-rendering WM_CLIPBOARDUPDATE for identical content
        // so switching to another window never overwrites the original source app!
        let sig = format!("{}::{}", p.content_type.as_str(), p.text_content);
        if let Ok(mut last) = LAST_PAYLOAD_SIG.lock() {
            if *last == sig {
                return;
            }
            *last = sig;
        }
        if let Ok(item) = db.upsert_item(p, settings.max_history) {
            crate::on_item_copied_for_stack(&app, &item);
            let _ = app.emit("clipboard-updated", item.clone());
            if settings.copy_toast_enabled {
                crate::show_copy_toast(&app, item, &settings.copy_toast_position);
            }
        }
    }
}

/// Starts a background clipboard monitor thread using Win32 AddClipboardFormatListener.
pub fn spawn_clipboard_monitor(app: AppHandle, db: Arc<Database>) {
    std::thread::spawn(move || {
        #[cfg(windows)]
        {
            use windows::core::PCWSTR;
            use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
            use windows::Win32::System::DataExchange::{
                AddClipboardFormatListener, RemoveClipboardFormatListener,
            };
            use windows::Win32::UI::WindowsAndMessaging::{
                CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW,
                TranslateMessage, HWND_MESSAGE, MSG, WM_CLIPBOARDUPDATE, WNDCLASSW,
            };

            struct ListenerCtx {
                app: AppHandle,
                db: Arc<Database>,
            }

            static mut CTX_PTR: *const ListenerCtx = std::ptr::null();

            unsafe extern "system" fn wnd_proc(
                hwnd: HWND,
                msg: u32,
                wparam: WPARAM,
                lparam: LPARAM,
            ) -> LRESULT {
                if msg == WM_CLIPBOARDUPDATE && !CTX_PTR.is_null() {
                    let ctx = &*CTX_PTR;
                    handle_clipboard_change(&ctx.app, &ctx.db);
                    return LRESULT(0);
                }
                DefWindowProcW(hwnd, msg, wparam, lparam)
            }

            unsafe {
                let ctx = Box::new(ListenerCtx { app, db });
                CTX_PTR = Box::into_raw(ctx);

                let class_name: Vec<u16> = "LikePasteClipboardSink\0".encode_utf16().collect();
                let wc = WNDCLASSW {
                    lpfnWndProc: Some(wnd_proc),
                    lpszClassName: PCWSTR(class_name.as_ptr()),
                    ..Default::default()
                };
                RegisterClassW(&wc);

                if let Ok(hwnd) = CreateWindowExW(
                    Default::default(),
                    PCWSTR(class_name.as_ptr()),
                    PCWSTR::null(),
                    Default::default(),
                    0,
                    0,
                    0,
                    0,
                    HWND_MESSAGE,
                    None,
                    None,
                    None,
                ) {
                    let _ = AddClipboardFormatListener(hwnd);
                    let mut msg = MSG::default();
                    while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                        let _ = TranslateMessage(&msg);
                        DispatchMessageW(&msg);
                    }
                    let _ = RemoveClipboardFormatListener(hwnd);
                }
            }
        }
    });
}
