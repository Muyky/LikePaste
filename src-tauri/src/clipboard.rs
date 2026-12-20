use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex};
use sha2::{Digest, Sha256};
use tauri::AppHandle;

use crate::db::Database;
use crate::models::{AppSettings, ContentType, NewClipboardPayload};
use crate::win32_helper::platform;

/// Deadline (unix millis) until which the next self-written clipboard event is ignored.
/// 0 = no suppression. A deadline (instead of a sticky bool) guarantees that a failed
/// self-write can never swallow the user's next genuine copy.
static SUPPRESS_UNTIL_MS: AtomicU64 = AtomicU64::new(0);
const SUPPRESS_WINDOW_MS: u64 = 1500;
static LAST_QA_HIDE_MS: AtomicU64 = AtomicU64::new(0);
const QA_POST_DISMISS_COOLDOWN_MS: u64 = 5000;
struct ImageBgJob {
    db: Arc<Database>,
    app: AppHandle,
    item_id: i64,
    img_path: String,
    existing_meta: Option<String>,
    need_ocr: bool,
    include_dhash: bool,
}

static IMAGE_BG_WORKER_TX: LazyLock<std::sync::mpsc::Sender<ImageBgJob>> = LazyLock::new(|| {
    let (tx, rx) = std::sync::mpsc::channel::<ImageBgJob>();
    std::thread::spawn(move || {
        while let Ok(job) = rx.recv() {
            let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                if let Some(analysis) = crate::image_meta::analyze_image_file_with_options(
                    std::path::Path::new(&job.img_path),
                    job.include_dhash,
                ) {
                    let merged = crate::image_meta::merge_analysis_into_metadata(
                        job.existing_meta.as_deref(),
                        &analysis,
                    );
                    if let Ok(updated) = job.db.update_item_metadata_json(job.item_id, merged) {
                        crate::emit_item_updated(&job.app, updated, &["metadata"]);
                    }
                }
                if job.need_ocr {
                    if let Ok(ocr_res) =
                        crate::ocr::recognize_image_with_layout(std::path::Path::new(&job.img_path))
                    {
                        if !ocr_res.text.trim().is_empty() || !ocr_res.layout.lines.is_empty() {
                            if let Ok(updated) = job.db.update_item_ocr_result(
                                job.item_id,
                                ocr_res.text,
                                Some(&ocr_res.layout),
                            ) {
                                crate::emit_item_updated(&job.app, updated, &["ocr"]);
                            }
                        }
                    }
                }
            }));
        }
    });
    tx
});

static LAST_CLIPBOARD_SEQ: AtomicU32 = AtomicU32::new(0);
const PAYLOAD_DEDUP_WINDOW_MS: u64 = 800;
static LAST_PAYLOAD_SIG: LazyLock<Mutex<(String, u64)>> =
    LazyLock::new(|| Mutex::new((String::new(), 0)));

fn now_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn is_recent_duplicate_sig(sig: &str) -> bool {
    if let Ok(last) = LAST_PAYLOAD_SIG.lock() {
        return last.0 == sig && now_millis().saturating_sub(last.1) < PAYLOAD_DEDUP_WINDOW_MS;
    }
    false
}

fn should_allow_recopy_overlay(is_new: bool, external_owner: bool) -> bool {
    is_new || external_owner
}

pub fn mark_image_qa_dismissed() {
    LAST_QA_HIDE_MS.store(now_millis(), Ordering::SeqCst);
}

fn should_show_image_qa_item(
    is_new: bool,
    external_owner: bool,
    already_pinned: bool,
    ms_since_qa_hide: u64,
) -> bool {
    if is_new {
        return true;
    }
    if already_pinned {
        return false;
    }
    if !external_owner {
        return false;
    }
    ms_since_qa_hide >= QA_POST_DISMISS_COOLDOWN_MS
}

fn record_payload_sig(sig: String) {
    if let Ok(mut last) = LAST_PAYLOAD_SIG.lock() {
        *last = (sig, now_millis());
    }
}

pub fn record_self_text_sig(content_type: &ContentType, text: &str) {
    record_payload_sig(format!("{}::{}", content_type.as_str(), text));
}

fn is_office_process(exe: &str) -> bool {
    let lower = exe.trim().to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "powerpnt.exe" | "winword.exe" | "excel.exe" | "wps.exe" | "wpp.exe" | "et.exe"
    )
}

pub fn suppress_next_event() {
    SUPPRESS_UNTIL_MS.store(now_millis() + SUPPRESS_WINDOW_MS, Ordering::SeqCst);
}

pub fn clear_suppress_event() {
    SUPPRESS_UNTIL_MS.store(0, Ordering::SeqCst);
}

/// Consume a pending suppression if it has not expired yet.
fn take_suppression() -> bool {
    let until = SUPPRESS_UNTIL_MS.swap(0, Ordering::SeqCst);
    until != 0 && now_millis() <= until
}

/// Forget the last captured payload signature so that re-copying the same content after
/// clearing / deleting history is recorded again.
pub fn reset_payload_signature() {
    if let Ok(mut last) = LAST_PAYLOAD_SIG.lock() {
        last.0.clear();
        last.1 = 0;
    }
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

    // 3. Markdown documents (including prose + fenced code blocks) should stay Text
    if looks_like_markdown_document(trimmed) {
        return (ContentType::Text, None, None);
    }

    // 4. Code heuristics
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

fn has_cjk(s: &str) -> bool {
    s.chars().any(|c| ('\u{4E00}'..='\u{9FFF}').contains(&c))
}

fn is_cjk_prose_line(line: &str) -> bool {
    let t = line.trim();
    if t.is_empty() {
        return false;
    }
    if t.starts_with("//")
        || t.starts_with("/*")
        || t.starts_with('*')
        || t.starts_with("--")
        || t.starts_with('#')
    {
        return false;
    }
    if !has_cjk(t) {
        return false;
    }
    let has_zh_punct = ['，', '。', '！', '？', '；', '：', '、', '（', '）']
        .iter()
        .any(|ch| t.contains(*ch));
    let has_code_syntax = t.ends_with(';')
        || t.ends_with('{')
        || t.ends_with('}')
        || t.contains("=>")
        || t.contains("::")
        || t.contains("->")
        || t.contains(":=")
        || t.contains("</")
        || t.contains("/>")
        || (t.contains('=') && (t.contains('(') || t.contains('[') || t.contains('"') || t.contains('\'')));
    has_zh_punct || !has_code_syntax
}

fn is_markdown_heading(line: &str) -> bool {
    let t = line.trim_start();
    if !t.starts_with('#') {
        return false;
    }
    let hashes = t.bytes().take_while(|&b| b == b'#').count();
    (1..=6).contains(&hashes) && t.as_bytes().get(hashes) == Some(&b' ')
}

fn is_markdown_table_sep(line: &str) -> bool {
    let t = line.trim();
    t.contains('|') && t.contains("---") && t.chars().all(|c| matches!(c, '|' | '-' | ':' | ' '))
}

fn looks_like_markdown_document(s: &str) -> bool {
    let lines: Vec<&str> = s.lines().collect();
    if lines.is_empty() {
        return false;
    }

    let mut has_fence = false;
    let mut in_fence = false;
    let mut prose_outside_fence = 0usize;
    let mut md_struct_lines = 0usize;
    let mut strong_md_struct = false;
    let mut code_like_count = 0usize;

    for raw in &lines {
        let t = raw.trim();
        if t.starts_with("```") || t.starts_with("~~~") {
            has_fence = true;
            in_fence = !in_fence;
            continue;
        }
        if in_fence || t.is_empty() {
            continue;
        }

        if is_code_like_line(t) {
            code_like_count += 1;
            continue;
        }

        if is_markdown_heading(t) {
            if t.starts_with("## ") || t.starts_with("### ") || t.starts_with("#### ") {
                strong_md_struct = true;
            }
            md_struct_lines += 1;
            prose_outside_fence += 1;
            continue;
        }

        if t.starts_with("- [ ] ")
            || t.starts_with("- [x] ")
            || t.starts_with("- [X] ")
            || t.starts_with("> ")
            || is_markdown_table_sep(t)
        {
            strong_md_struct = true;
            md_struct_lines += 1;
            prose_outside_fence += 1;
            continue;
        }

        if is_cjk_prose_line(t)
            || ((t.starts_with("- ") || t.starts_with("* ") || t.starts_with("+ ")) && has_cjk(t))
            || (!t.ends_with(';') && !t.ends_with('{') && !t.ends_with('}') && t.split_whitespace().count() >= 3)
        {
            prose_outside_fence += 1;
        }
    }

    if has_fence && prose_outside_fence >= 1 {
        return true;
    }
    if md_struct_lines >= 1 && prose_outside_fence >= 2 {
        if strong_md_struct || code_like_count < 2 {
            return true;
        }
    }

    let has_inline_md = (s.contains("**") && s.matches("**").count() >= 2)
        || (s.contains("](") && s.contains('[') && s.contains(')'));
    let prose_lines = lines.iter().filter(|l| is_cjk_prose_line(l)).count();
    has_inline_md && prose_lines >= 1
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

fn is_html_or_xml_tag_line(t: &str) -> bool {
    if !t.starts_with('<') || !t.contains('>') {
        return false;
    }
    let bytes = t.as_bytes();
    bytes.get(1).map(|b| b.is_ascii_alphabetic() || *b == b'/' || *b == b'!' || *b == b'?').unwrap_or(false)
}

fn is_css_decl_line(t: &str) -> bool {
    if !t.ends_with(';') || t.contains(' ') && t.split_whitespace().count() > 8 {
        return false;
    }
    if let Some((k, v)) = t.split_once(':') {
        let key = k.trim();
        let val = v.trim();
        return !key.is_empty()
            && !val.is_empty()
            && key.bytes().all(|b| b.is_ascii_lowercase() || b == b'-' || b == b'_');
    }
    false
}

fn is_code_like_line(line: &str) -> bool {
    let t = line.trim();
    if t.is_empty() {
        return false;
    }
    let code_prefixes = [
        "fn ", "pub ", "const ", "let ", "var ", "function ", "import ", "export ", "from ",
        "class ", "interface ", "type ", "struct ", "enum ", "impl ", "def ", "async ", "await ",
        "return ", "if ", "if(", "elif ", "else:", "else {", "for ", "for(", "while ", "while(",
        "switch ", "case ", "try:", "try {", "catch ", "except ", "finally:", "with ", "func ",
        "SELECT ", "INSERT ", "UPDATE ", "DELETE ", "CREATE ", "ALTER ", "DROP ", "WHERE ",
        "JOIN ", "FROM ", "RUN ", "COPY ", "CMD ", "ENV ", "EXPOSE ", "WORKDIR ", "ARG ",
        "package ", "namespace ", "public ", "private ", "protected ", "static ", "void ",
        "int ", "float ", "double ", "bool ", "string ", "#include", "#define", "#pragma",
        "#!/", "using ", "echo ", "$env:", "print(", "console.", "println!(", "fmt.", "std::",
    ];
    if code_prefixes.iter().any(|p| t.starts_with(p)) {
        return true;
    }
    if is_html_or_xml_tag_line(t) || is_css_decl_line(t) {
        return true;
    }
    if t.starts_with('@') && t.len() > 2 && t.as_bytes()[1].is_ascii_alphabetic() {
        return true;
    }
    if t.contains("=>")
        || t.contains("::")
        || t.contains("->")
        || t.contains(":=")
        || t.contains("===")
        || t.contains("!==")
        || t.contains("&&")
        || t.contains("||")
        || t.ends_with(';')
        || t.ends_with('{')
        || t.ends_with("):")
        || t == "}"
        || t == "};"
        || t == "});"
        || t == "])"
    {
        return true;
    }
    // Assignment with call/index/literal (e.g., `x = foo(1)` or `data = [1, 2]`)
    if let Some((lhs, rhs)) = t.split_once('=') {
        let lhs = lhs.trim();
        let rhs = rhs.trim();
        let ident_like = !lhs.is_empty()
            && !lhs.contains(' ')
            && lhs.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'$' | b'[' | b']'));
        if ident_like && !rhs.is_empty() && !has_cjk(lhs) {
            return true;
        }
    }
    false
}

fn looks_like_code(s: &str) -> bool {
    let non_empty: Vec<&str> = s.lines().map(|l| l.trim()).filter(|l| !l.is_empty()).collect();
    if non_empty.is_empty() {
        return false;
    }

    // Shebang script
    if non_empty[0].starts_with("#!") {
        return true;
    }

    // Pure JSON object / array literal
    if (s.starts_with('{') && s.ends_with('}') && s.contains(':'))
        || (s.starts_with('[') && s.ends_with(']') && s.contains('{'))
    {
        return true;
    }

    // Pure HTML / XML / SVG / JSX markup
    let lower_start = s.trim_start().to_ascii_lowercase();
    if (lower_start.starts_with("<!doctype html")
        || lower_start.starts_with("<html")
        || lower_start.starts_with("<svg")
        || lower_start.starts_with("<?xml")
        || lower_start.starts_with("<template")
        || lower_start.starts_with("<div")
        || lower_start.starts_with("<section")
        || lower_start.starts_with("<form"))
        && (s.contains("</") || s.contains("/>"))
    {
        return true;
    }

    // Natural-language CJK prose guard (>40% prose lines => text)
    let prose_count = non_empty.iter().filter(|l| is_cjk_prose_line(l)).count();
    if prose_count * 100 / non_empty.len() > 40 {
        return false;
    }

    let has_zh_punct = ['，', '。', '！', '？', '；', '：'].iter().any(|c| s.contains(*c));

    // Single-line CLI command or code statement
    if non_empty.len() == 1 {
        let line = non_empty[0];
        let cli_prefixes = [
            "git ", "docker ", "curl ", "pnpm ", "npm ", "yarn ", "cargo ", "pip ", "python ",
            "kubectl ", "winget ", "ssh ", "scp ", "pwsh ", "powershell ",
        ];
        if cli_prefixes.iter().any(|p| line.starts_with(p)) && !has_zh_punct {
            return true;
        }
        let stmt_prefixes = [
            "const ", "let ", "var ", "import ", "export ", "from ", "fn ", "pub fn ",
            "def ", "func ", "SELECT ", "INSERT ", "UPDATE ", "DELETE ", "CREATE ",
            "#include", "return ", "console.", "print(", "std::", "fmt.",
        ];
        return stmt_prefixes.iter().any(|p| line.starts_with(p)) && !has_zh_punct;
    }

    let indicators = [
        "fn ", "pub fn ", "const ", "let ", "var ", "function ", "import ", "export ",
        "class ", "interface ", "def ", "func ", "return ", "=>", "SELECT ", "FROM ",
        "INSERT ", "UPDATE ", "DELETE ", "CREATE ", "curl ", "docker ", "git ",
        "pnpm ", "npm ", "cargo ", "::", "->", ":=", "#include", "console.", "print(",
        "fmt.", "std::", "</", "/>",
    ];
    let hit_count = indicators.iter().filter(|k| s.contains(**k)).count();
    let code_lines = non_empty.iter().filter(|l| is_code_like_line(l)).count();
    (code_lines >= 2 && code_lines * 100 / non_empty.len() >= 45)
        || (hit_count >= 1 && code_lines * 100 / non_empty.len() >= 35)
}

fn detect_code_language(s: &str) -> &'static str {
    let lower = s.to_ascii_lowercase();
    if s.contains("fn ") || s.contains("impl ") || s.contains("let mut ") || s.contains("println!(") {
        "Rust"
    } else if s.contains("#include") || s.contains("std::") {
        "C/C++"
    } else if s.contains("func ") || (s.contains("package ") && s.contains(":=")) {
        "Go"
    } else if s.contains("interface ") || s.contains(": string") || s.contains(": number") || s.contains("tsx") {
        "TypeScript"
    } else if s.contains("function ") || s.contains("const ") || s.contains("=>") || s.contains("console.") {
        "JavaScript"
    } else if s.contains("def ") || s.contains("elif ") || s.contains("print(") || (s.contains("import ") && s.contains(':') && !s.contains(';')) {
        "Python"
    } else if (lower.contains("select ") && lower.contains("from "))
        || lower.contains("insert into ")
        || lower.contains("update ") && lower.contains(" set ")
        || lower.contains("create table ")
    {
        "SQL"
    } else if lower.contains("<!doctype html") || lower.contains("<html") || (s.contains("</") && s.contains('<')) {
        "HTML"
    } else if s.lines().filter(|l| is_css_decl_line(l.trim())).count() >= 2 {
        "CSS"
    } else if s.trim_start().starts_with('{') && s.trim_end().ends_with('}') && s.contains(':') {
        "JSON"
    } else if s.contains("FROM ") && (s.contains("RUN ") || s.contains("COPY ") || s.contains("CMD ")) {
        "Dockerfile"
    } else if s.starts_with("#!") || s.contains("git ") || s.contains("cargo ") || s.contains("pnpm ") || s.contains("docker ") || s.contains("$env:") {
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

fn is_supported_image_file(path: &std::path::Path) -> bool {
    if !path.is_file() {
        return false;
    }
    path.extension()
        .and_then(|s| s.to_str())
        .map(|s| is_supported_image_ext(&s.to_ascii_lowercase()))
        .unwrap_or(false)
}

pub fn build_files_metadata(files: &[String]) -> serde_json::Value {
    let mut file_count = 0usize;
    let mut dir_count = 0usize;
    let mut total_bytes = 0u64;
    for path in files {
        if let Ok(meta) = std::fs::metadata(path) {
            if meta.is_dir() {
                dir_count += 1;
            } else {
                file_count += 1;
                total_bytes = total_bytes.saturating_add(meta.len());
            }
        }
    }
    serde_json::json!({
        "files": files,
        "count": files.len(),
        "fileCount": file_count,
        "dirCount": dir_count,
        "totalBytes": total_bytes,
    })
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
    let (width, height) = image::ImageReader::with_format(
        std::io::Cursor::new(png_bytes),
        image::ImageFormat::Png,
    )
    .into_dimensions()
    .ok()?;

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

pub fn detect_sensitive_text(text: &str) -> bool {
    let full = text.trim();
    if full.len() < 8 {
        return false;
    }
    // Long texts (.env files, key files) are scanned too, bounded to the first 256 KB.
    let mut cut = full.len().min(256 * 1024);
    while cut > 0 && !full.is_char_boundary(cut) {
        cut -= 1;
    }
    let trimmed = &full[..cut];
    // ASCII lowercase keeps byte offsets identical, so `pos` can safely slice `trimmed`.
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains("-----begin") && lower.contains("private key-----") {
        return true;
    }
    // Case-sensitive cloud provider token prefixes
    for p in ["AKIA", "AIza"] {
        for (pos, _) in trimmed.match_indices(p) {
            let left_ok = pos == 0
                || trimmed[..pos]
                    .chars()
                    .next_back()
                    .map(|c| !c.is_ascii_alphanumeric() && c != '_' && c != '-' && c != '/')
                    .unwrap_or(true);
            if !left_ok {
                continue;
            }
            let rest = &trimmed[pos + p.len()..];
            let body_len = rest
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
                .count();
            if (p == "AKIA" && body_len >= 16) || (p == "AIza" && body_len >= 30) {
                return true;
            }
        }
    }
    let token_prefixes: &[(&str, usize)] = &[
        ("sk-", 20),
        ("sk_live_", 16),
        ("sk_test_", 16),
        ("ghp_", 16),
        ("gho_", 16),
        ("ghu_", 16),
        ("github_pat_", 20),
        ("xoxb-", 16),
        ("xoxp-", 16),
        ("xoxa-", 16),
        ("bearer eyj", 24),
    ];
    for &(p, min_len) in token_prefixes {
        for (pos, _) in lower.match_indices(p) {
            let left_ok = pos == 0
                || trimmed[..pos]
                    .chars()
                    .next_back()
                    .map(|c| !c.is_ascii_alphanumeric() && c != '_' && c != '-' && c != '/')
                    .unwrap_or(true);
            if !left_ok {
                continue;
            }
            let rest = &trimmed[pos..];
            let token_len = rest
                .chars()
                .take_while(|c| !c.is_whitespace())
                .count();
            if token_len >= min_len {
                return true;
            }
        }
    }
    // JWT token detection (header.payload.signature)
    if trimmed.starts_with("eyJ") && trimmed.matches('.').count() == 2 && !trimmed.contains(char::is_whitespace) && trimmed.len() >= 40 {
        return true;
    }
    // Explicit secret / password key-value pairs
    for line in lower.lines().take(400) {
        let l = line.trim();
        for key in [
            "password=", "password:", "passwd=", "api_key=", "apikey=", "secret_key=",
            "access_token=", "client_secret=", "private_key=", "auth_token=", "db_password=",
        ] {
            if let Some(idx) = l.find(key) {
                let val = l[idx + key.len()..].trim().trim_matches('"').trim_matches('\'');
                if val.len() >= 4 {
                    return true;
                }
            }
        }
    }
    false
}

pub fn strip_url_tracking_params(raw_url: &str) -> String {
    let trimmed = raw_url.trim();
    let Some(q_idx) = trimmed.find('?') else {
        return trimmed.to_string();
    };
    let (base, rest) = trimmed.split_at(q_idx);
    let (query_str, hash_part) = match rest[1..].find('#') {
        Some(h_idx) => (&rest[1..1 + h_idx], &rest[1 + h_idx..]),
        None => (&rest[1..], ""),
    };
    let kept: Vec<&str> = query_str
        .split('&')
        .filter(|pair| {
            let key = pair.split('=').next().unwrap_or("").to_lowercase();
            if key.is_empty() {
                return false;
            }
            if key.starts_with("utm_") {
                return false;
            }
            !matches!(
                key.as_str(),
                "fbclid"
                    | "gclid"
                    | "spm_id_from"
                    | "vd_source"
                    | "share_source"
                    | "share_medium"
                    | "share_plat"
                    | "share_session_id"
                    | "igshid"
                    | "si"
                    | "mc_cid"
                    | "mc_eid"
                    | "yclid"
                    | "_hsenc"
                    | "_hsmi"
            )
        })
        .collect();
    if kept.is_empty() {
        format!("{}{}", base, hash_part)
    } else {
        format!("{}?{}{}", base, kept.join("&"), hash_part)
    }
}

fn apply_smart_rules(
    payload: &mut NewClipboardPayload,
    process_exe: &str,
    settings: &AppSettings,
) -> Vec<i64> {
    if !settings.smart_rules_enabled || settings.smart_rules.is_empty() {
        return Vec::new();
    }
    let mut target_pinboards = Vec::new();
    let exe_lower = process_exe.to_lowercase();
    let app_lower = payload.source_app.to_lowercase();
    let now = chrono::Utc::now().timestamp_millis();

    for rule in &settings.smart_rules {
        if !rule.enabled {
            continue;
        }
        if rule.match_type != "any" && rule.match_type != payload.content_type.as_str() {
            continue;
        }
        let app_filter = rule.match_app.trim();
        if !app_filter.is_empty() {
            let matched_app = app_filter.split(',').any(|tok| {
                let t = tok.trim().to_lowercase();
                !t.is_empty() && (exe_lower.contains(&t) || app_lower.contains(&t))
            });
            if !matched_app {
                continue;
            }
        }
        let kw_filter = rule.match_keyword.trim();
        if !kw_filter.is_empty() {
            let text_lower = payload.text_content.to_lowercase();
            let title_lower = payload
                .preview_title
                .as_deref()
                .unwrap_or("")
                .to_lowercase();
            let matched_kw = kw_filter.split(',').any(|tok| {
                let t = tok.trim().to_lowercase();
                !t.is_empty() && (text_lower.contains(&t) || title_lower.contains(&t))
            });
            if !matched_kw {
                continue;
            }
        }

        // Rule matched! Apply actions
        if rule.action_strip_tracking && payload.content_type == ContentType::Link {
            payload.text_content = strip_url_tracking_params(&payload.text_content);
        }
        if rule.action_favorite {
            payload.is_favorite = true;
        }
        if let Some(ttl) = rule.action_sensitive_ttl {
            payload.is_sensitive = true;
            if ttl > 0 {
                payload.expires_at = Some(now + (ttl as i64) * 1000);
            }
        }
        if let Some(pid) = rule.action_pinboard_id {
            if !target_pinboards.contains(&pid) {
                target_pinboards.push(pid);
            }
        }
    }

    target_pinboards
}

pub fn handle_clipboard_change(app: &AppHandle, db: &Arc<Database>) {
    let seq = platform::get_clipboard_sequence_number();
    if seq != 0 && LAST_CLIPBOARD_SEQ.swap(seq, Ordering::SeqCst) == seq {
        return;
    }

    if take_suppression() {
        return;
    }

    let settings = db.get_settings();
    if settings.paused {
        return;
    }

    if platform::is_clipboard_private() {
        return;
    }

    let external_owner = platform::is_clipboard_event_from_external_owner();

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

    // Build payload with smart priority & resilient fallback:
    // 1. Files (HDROP) -> single image file becomes Image, else Files
    // 2. Non-empty Text (including Office rich text / Excel tables / Word composite text+image)
    //    so Office copies with companion PNG/DIB previews are NEVER silently dropped or misclassified!
    // 3. Pure Image (PNG -> BMP fallback) when no text is present on the clipboard
    let mut payloads: Vec<NewClipboardPayload> = Vec::new();
    let mut batch_sig: Option<String> = None;

    if let Some(files) = platform::read_clipboard_files() {
        // If user copied a single common image file in Explorer, render it as an Image card!
        if files.len() == 1 {
            if let Some((cached_path, title, dims)) =
                cache_image_file(std::path::Path::new(&files[0]), db.images_dir())
            {
                let meta = match dims {
                    Some((w, h)) => serde_json::json!({ "width": w, "height": h, "originalPath": files[0] }),
                    None => serde_json::json!({ "originalPath": files[0] }),
                };
                payloads.push(NewClipboardPayload {
                    content_type: ContentType::Image,
                    text_content: cached_path,
                    preview_title: Some(title),
                    metadata_json: Some(meta.to_string()),
                    source_app: app_info.app_name.clone(),
                    source_color: app_info.accent_color.clone(),
                    source_icon: app_info.icon_path.clone(),
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                });
            } else {
                let joined = files.join("\n");
                let meta = build_files_metadata(&files).to_string();
                payloads.push(NewClipboardPayload {
                    content_type: ContentType::Files,
                    text_content: joined,
                    preview_title: Some("1 个文件".to_string()),
                    metadata_json: Some(meta),
                    source_app: app_info.app_name.clone(),
                    source_color: app_info.accent_color.clone(),
                    source_icon: app_info.icon_path.clone(),
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                });
            }
        } else if files.len() > 1
            && files.len() <= 10
            && files.iter().all(|f| is_supported_image_file(std::path::Path::new(f)))
        {
            let sig = format!("images-batch::{}", files.join("\n"));
            if is_recent_duplicate_sig(&sig) {
                return;
            }
            batch_sig = Some(sig);

            for file in &files {
                if let Some((cached_path, title, dims)) =
                    cache_image_file(std::path::Path::new(file), db.images_dir())
                {
                    let meta = match dims {
                        Some((w, h)) => serde_json::json!({ "width": w, "height": h, "originalPath": file }),
                        None => serde_json::json!({ "originalPath": file }),
                    };
                    payloads.push(NewClipboardPayload {
                        content_type: ContentType::Image,
                        text_content: cached_path,
                        preview_title: Some(title),
                        metadata_json: Some(meta.to_string()),
                        source_app: app_info.app_name.clone(),
                        source_color: app_info.accent_color.clone(),
                        source_icon: app_info.icon_path.clone(),
                        is_favorite: false,
                        is_sensitive: false,
                        expires_at: None,
                        html_content: None,
                        rtf_content: None,
                    });
                }
            }

            if payloads.is_empty() {
                batch_sig = None;
                let count = files.len();
                let joined = files.join("\n");
                let title = format!("{} 个文件", count);
                let meta = build_files_metadata(&files).to_string();
                payloads.push(NewClipboardPayload {
                    content_type: ContentType::Files,
                    text_content: joined,
                    preview_title: Some(title),
                    metadata_json: Some(meta),
                    source_app: app_info.app_name.clone(),
                    source_color: app_info.accent_color.clone(),
                    source_icon: app_info.icon_path.clone(),
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                });
            }
        } else {
            let count = files.len();
            let joined = files.join("\n");
            let title = format!("{} 个文件", count);
            let meta = serde_json::json!({ "files": files, "count": count }).to_string();
            payloads.push(NewClipboardPayload {
                content_type: ContentType::Files,
                text_content: joined,
                preview_title: Some(title),
                metadata_json: Some(meta),
                source_app: app_info.app_name.clone(),
                source_color: app_info.accent_color.clone(),
                source_icon: app_info.icon_path.clone(),
                is_favorite: false,
                is_sensitive: false,
                expires_at: None,
                html_content: None,
                rtf_content: None,
            });
        }
    }

    if payloads.is_empty() {
        if let Some(text) = platform::read_clipboard_text() {
            if !text.trim().is_empty() {
                let (content_type, preview_title, metadata_json) = classify_text(&text);
                let is_sensitive = settings.sensitive_protect_enabled && detect_sensitive_text(&text);
                let expires_at = if is_sensitive && settings.sensitive_ttl_seconds > 0 {
                    Some(chrono::Utc::now().timestamp_millis() + (settings.sensitive_ttl_seconds as i64) * 1000)
                } else {
                    None
                };
                payloads.push(NewClipboardPayload {
                    content_type,
                    text_content: text,
                    preview_title,
                    metadata_json,
                    source_app: app_info.app_name.clone(),
                    source_color: app_info.accent_color.clone(),
                    source_icon: app_info.icon_path.clone(),
                    is_favorite: false,
                    is_sensitive,
                    expires_at,
                    html_content: None,
                    rtf_content: None,
                });
            }
        }
    }

    if payloads.is_empty() {
        if let Some(png_bytes) = platform::read_clipboard_png() {
            if let Some((path, width, height)) = save_raw_png(&png_bytes, db.images_dir()) {
                payloads.push(NewClipboardPayload {
                    content_type: ContentType::Image,
                    text_content: path,
                    preview_title: Some(format!("{} × {} · PNG", width, height)),
                    metadata_json: Some(serde_json::json!({ "width": width, "height": height }).to_string()),
                    source_app: app_info.app_name.clone(),
                    source_color: app_info.accent_color.clone(),
                    source_icon: app_info.icon_path.clone(),
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                });
            }
        }
    }

    if payloads.is_empty() {
        if let Some(bmp_bytes) = platform::read_clipboard_bmp() {
            if let Some((path, width, height)) = save_bmp_to_png(&bmp_bytes, db.images_dir()) {
                payloads.push(NewClipboardPayload {
                    content_type: ContentType::Image,
                    text_content: path,
                    preview_title: Some(format!("{} × {} · PNG", width, height)),
                    metadata_json: Some(serde_json::json!({ "width": width, "height": height }).to_string()),
                    source_app: app_info.app_name.clone(),
                    source_color: app_info.accent_color.clone(),
                    source_icon: app_info.icon_path.clone(),
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                });
            }
        }
    }

    let total_payloads = payloads.len();
    if total_payloads == 0 {
        return;
    }
    let is_office_shape_copy =
        is_office_process(&app_info.process_exe) && platform::has_office_object_clipboard_format();

    let mut stored_batch_sig = false;
    let mut qa_batch: Vec<crate::models::ImageQuickAccessPayload> = Vec::new();
    for (idx, mut p) in payloads.into_iter().enumerate() {
        // Ignore redundant delayed-rendering WM_CLIPBOARDUPDATE for identical content
        // within the short dedup window so switching windows never overwrites source app,
        // while intentional re-copy after the window refreshes & re-opens overlays.
        let sig = if total_payloads == 1 {
            let s = format!("{}::{}", p.content_type.as_str(), p.text_content);
            if is_recent_duplicate_sig(&s) {
                return;
            }
            Some(s)
        } else {
            None
        };

        // Apply Smart Rules Engine (auto-clean URLs, auto-favorite, auto-TTL, auto-pinboard)
        let rule_pinboards = apply_smart_rules(&mut p, &app_info.process_exe, &settings);

        // Optional v1.8.0 Raw Format Snapshot for Office / Rich Text (captured while clipboard still holds source data)
        let raw_formats: Vec<(String, Vec<u8>)> = if total_payloads == 1
            && settings.rich_snapshot_enabled
            && matches!(p.content_type, ContentType::Text | ContentType::Code | ContentType::Link)
        {
            // Short settle wait so Office delayed-rendering formats are ready before enumeration
            std::thread::sleep(std::time::Duration::from_millis(60));
            let captured = platform::capture_clipboard_raw_formats(10 * 1024 * 1024);
            // Only keep snapshot if at least one genuine rich/Office format was captured (ignore PNG-only)
            let has_office_rich = captured.iter().any(|(name, _)| name != "PNG");
            if has_office_rich {
                captured
            } else {
                Vec::new()
            }
        } else {
            Vec::new()
        };

        if let Ok((mut item, is_new)) = db.upsert_item_with_status(p, settings.max_history) {
            if let Some(s) = sig {
                record_payload_sig(s);
            } else if !stored_batch_sig {
                if let Some(ref bs) = batch_sig {
                    record_payload_sig(bs.clone());
                }
                stored_batch_sig = true;
            }

            if !raw_formats.is_empty() {
                if db.save_item_formats(item.id, &raw_formats).is_ok() {
                    item.has_rich_snapshot = true;
                }
            }
            for pid in rule_pinboards {
                if let Ok(next_pids) = db.assign_item_to_pinboard(item.id, pid) {
                    item.pinboard_ids = next_pids;
                }
            }
            if settings.paste_stack_enabled {
                crate::on_item_copied_for_stack(&app, &item);
            }
            if settings.scratchpad_enabled {
                crate::on_item_copied_for_scratchpad(&app, &item);
            }
            if is_new {
                crate::emit_item_created(&app, item.clone());
            } else {
                crate::emit_item_updated(&app, item.clone(), &["recopy"]);
            }

            // Background Image Analysis (dominant colors + aspect ratio + optional 64-bit dHash) & Windows Offline OCR
            if item.content_type == ContentType::Image {
                // Guard: skip persisting background OCR for sensitive images (they can still be OCR'd in-memory on preview)
                let need_ocr =
                    settings.ocr_enabled && settings.auto_ocr_enabled && item.ocr_text.is_none() && !item.is_sensitive;
                let include_dhash = settings.similar_image_search_enabled;
                let _ = IMAGE_BG_WORKER_TX.send(ImageBgJob {
                    db: db.clone(),
                    app: app.clone(),
                    item_id: item.id,
                    img_path: item.text_content.clone(),
                    existing_meta: item.metadata_json.clone(),
                    need_ocr,
                    include_dhash,
                });
            }

            // Image Quick Access Overlay (CleanShot-style) or Text Smart Action Pill
            // Suppress phantom overlay popups on identical recopy without an external clipboard owner
            let allow_overlay = should_allow_recopy_overlay(is_new, external_owner);
            let mut smart_shown = false;
            if allow_overlay
                && !is_office_shape_copy
                && item.content_type == ContentType::Image
                && settings.image_quick_access_enabled
            {
                let already_pinned = !is_new
                    && db
                        .list_pinned_cards()
                        .unwrap_or_default()
                        .iter()
                        .any(|c| c.item_id == Some(item.id));
                let last_hide = LAST_QA_HIDE_MS.load(Ordering::SeqCst);
                let ms_since_qa_hide = if last_hide == 0 {
                    QA_POST_DISMISS_COOLDOWN_MS
                } else {
                    now_millis().saturating_sub(last_hide)
                };
                if should_show_image_qa_item(is_new, external_owner, already_pinned, ms_since_qa_hide) {
                    let qa_cap = (settings.image_quick_access_max_cards as usize).clamp(1, 8);
                    if total_payloads == 1 || idx + qa_cap >= total_payloads {
                        let (w, h) = item
                            .metadata_json
                            .as_deref()
                            .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
                            .map(|v| {
                                (
                                    v.get("width").and_then(|n| n.as_u64()).unwrap_or(0) as u32,
                                    v.get("height").and_then(|n| n.as_u64()).unwrap_or(0) as u32,
                                )
                            })
                            .unwrap_or((0, 0));
                        let qa_payload = crate::models::ImageQuickAccessPayload {
                            item_id: item.id,
                            image_path: item.text_content.clone(),
                            width: w,
                            height: h,
                            source_app: item.source_app.clone(),
                            duration_ms: settings.image_quick_access_duration_ms.clamp(2000, 15000),
                        };
                        qa_batch.push(qa_payload);
                        smart_shown = true;
                    }
                }
            } else if allow_overlay
                && settings.smart_action_enabled
                && !item.is_sensitive
                && item.content_type != ContentType::Image
                && item.content_type != ContentType::Files
            {
                if let Some(smart_payload) =
                    crate::smart_detect::detect_smart_action(&item.text_content, &settings)
                {
                    crate::show_smart_action(&app, smart_payload, &settings.smart_action_position);
                    smart_shown = true;
                }
            }

            if allow_overlay && total_payloads == 1 && !smart_shown && settings.copy_toast_enabled {
                crate::show_copy_toast(&app, item, &settings.copy_toast_position);
            }
        }
    }

    if !qa_batch.is_empty() {
        crate::show_image_quick_access_batch(
            &app,
            qa_batch,
            &settings.image_quick_access_position,
        );
    }
}

/// Starts a background clipboard monitor thread using Win32 AddClipboardFormatListener.
/// `wnd_proc` only sends a lightweight signal over a bounded channel (never blocks message pump or
/// causes Office delayed-rendering deadlocks); actual capture runs on a dedicated worker thread
/// with debounce + `catch_unwind` isolation.
pub fn spawn_clipboard_monitor(app: AppHandle, db: Arc<Database>) {
    let (tx, rx) = std::sync::mpsc::sync_channel::<u32>(32);

    // Worker thread: debounces bursts and isolates panics so listener never aborts
    let worker_app = app.clone();
    let worker_db = db.clone();
    std::thread::spawn(move || {
        while let Ok(_seq) = rx.recv() {
            // Brief coalesce window to absorb multi-event delayed-rendering bursts
            std::thread::sleep(std::time::Duration::from_millis(45));
            while rx.try_recv().is_ok() {}
            let app_ref = worker_app.clone();
            let db_ref = worker_db.clone();
            let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(move || {
                handle_clipboard_change(&app_ref, &db_ref);
            }));
        }
    });

    // Win32 message-pump thread: ultra-thin wnd_proc, zero I/O or clipboard locks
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
                tx: std::sync::mpsc::SyncSender<u32>,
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
                    let seq = platform::get_clipboard_sequence_number();
                    let _ = ctx.tx.try_send(seq);
                    return LRESULT(0);
                }
                DefWindowProcW(hwnd, msg, wparam, lparam)
            }

            unsafe {
                let ctx = Box::new(ListenerCtx { tx });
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

#[cfg(test)]
mod tests {
    use super::classify_text;
    use crate::models::ContentType;

    #[test]
    fn markdown_with_code_block_is_classified_as_text() {
        let md = "# 部署说明\n\n请先运行以下命令：\n\n```ts\nconst x = 1;\nexport function run() { return x; }\n```\n\n完成后检查日志。";
        let (ct, _, _) = classify_text(md);
        assert_eq!(ct, ContentType::Text);
    }

    #[test]
    fn chinese_prose_mentioning_code_keywords_stays_text() {
        let text = "今天我们讨论一下 git commit 规范，以及 => 箭头函数在项目中的使用注意。\n记得在提交前跑一遍测试。";
        let (ct, _, _) = classify_text(text);
        assert_eq!(ct, ContentType::Text);
    }

    #[test]
    fn real_code_and_json_and_cli_remain_code() {
        let ts_code = "import { useState } from 'react';\nexport function Counter() {\n  const [n, setN] = useState(0);\n  return n;\n}";
        assert_eq!(classify_text(ts_code).0, ContentType::Code);

        let json_str = "{\"name\": \"likepaste\", \"version\": \"2.1.1\"}";
        assert_eq!(classify_text(json_str).0, ContentType::Code);

        let cli = "git commit -m \"fix: update\"";
        assert_eq!(classify_text(cli).0, ContentType::Code);

        let py_with_comment = "# 初始化配置\nimport os\ndef load_cfg(path):\n    return os.path.exists(path)";
        assert_eq!(classify_text(py_with_comment).0, ContentType::Code);

        let html = "<div class=\"card\">\n  <span>Hello</span>\n</div>";
        assert_eq!(classify_text(html).0, ContentType::Code);

        let css = ".card {\n  display: flex;\n  padding: 12px;\n}";
        assert_eq!(classify_text(css).0, ContentType::Code);

        let go_code = "package main\nfunc main() {\n    x := 42\n    fmt.Println(x)\n}";
        assert_eq!(classify_text(go_code).0, ContentType::Code);

        let one_liner = "const total = items.reduce((a, b) => a + b, 0);";
        assert_eq!(classify_text(one_liner).0, ContentType::Code);

        let sql_one = "SELECT id, name FROM users WHERE active = 1;";
        assert_eq!(classify_text(sql_one).0, ContentType::Code);
    }

    #[test]
    fn build_files_metadata_counts_files_dirs_and_bytes() {
        let dir = std::env::temp_dir().join(format!("likepaste-files-meta-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let file_a = dir.join("sample.bin");
        std::fs::write(&file_a, vec![1u8; 42]).unwrap();
        let missing = dir.join("gone.txt");
        let list = vec![
            file_a.to_string_lossy().to_string(),
            dir.to_string_lossy().to_string(),
            missing.to_string_lossy().to_string(),
        ];
        let meta = super::build_files_metadata(&list);
        assert_eq!(meta["count"], 3);
        assert_eq!(meta["fileCount"], 1);
        assert_eq!(meta["dirCount"], 1);
        assert_eq!(meta["totalBytes"], 42);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn office_process_detection_matches_known_apps() {
        assert!(super::is_office_process("POWERPNT.EXE"));
        assert!(super::is_office_process("winword.exe"));
        assert!(super::is_office_process("EXCEL.EXE"));
        assert!(super::is_office_process("wpp.exe"));
        assert!(!super::is_office_process("Code.exe"));
        assert!(!super::is_office_process("explorer.exe"));
    }

    #[test]
    fn sensitive_detection_avoids_url_and_word_substring_false_positives() {
        assert!(!super::detect_sensitive_text(
            "https://jira.corp/browse/task-management-platform"
        ));
        assert!(!super::detect_sensitive_text(
            "Check out task-runner-documentation for details"
        ));
        assert!(!super::detect_sensitive_text(
            "https://example.com/path/sk-not-a-secret-key-at-all"
        ));
        assert!(super::detect_sensitive_text(
            "OPENAI_API_KEY=sk-proj-1234567890abcdef12345678"
        ));
        assert!(super::detect_sensitive_text("AKIAIOSFODNN7EXAMPLE"));
    }

    #[test]
    fn duplicate_payload_blocks_phantom_replays_but_allows_intentional_external_recopy() {
        // New items always allow overlay regardless of owner (e.g. CLI / NULL-owner tools)
        assert!(super::should_allow_recopy_overlay(true, false));
        // Identical recopy without external owner (delayed render / desktop / cbdhsvc) suppresses phantom overlay
        assert!(!super::should_allow_recopy_overlay(false, false));
        // Identical recopy with genuine external owner allows overlay
        assert!(super::should_allow_recopy_overlay(false, true));

        // Image QA specific guards:
        assert!(super::should_show_image_qa_item(true, false, false, 0));
        assert!(!super::should_show_image_qa_item(false, true, true, 10_000));
        assert!(!super::should_show_image_qa_item(false, false, false, 10_000));
        assert!(!super::should_show_image_qa_item(false, true, false, 1_500));
        assert!(super::should_show_image_qa_item(false, true, false, 6_000));
    }
}
