use std::path::Path;
use chrono::{Local, TimeZone};
use serde::{Deserialize, Serialize};

use crate::clipboard::strip_url_tracking_params;
use crate::models::AppSettings;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartActionButton {
    pub id: String,
    pub label: String,
    pub kind: String, // "open-url" | "copy-text" | "reveal-file" | "open-file"
    pub value: String,
    pub primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartActionPayload {
    pub category: String,
    pub badge: String,
    pub accent: String,
    pub title: String,
    pub subtitle: String,
    pub actions: Vec<SmartActionButton>,
    pub duration_ms: u32,
}

fn category_enabled(settings: &AppSettings, group: &str) -> bool {
    if !settings.smart_action_enabled {
        return false;
    }
    if settings.smart_action_categories.is_empty() {
        return true;
    }
    settings.smart_action_categories.iter().any(|c| c == group)
}

fn trim_trailing_punct(s: &str) -> &str {
    s.trim_end_matches(|c: char| matches!(c, '.' | ',' | ';' | ':' | ')' | ']' | '}' | '>' | '"' | '\'' | '。' | '，' | '；'))
}

fn extract_doi(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut i = 0;
    while i + 7 < bytes.len() {
        if bytes[i] == b'1' && bytes[i + 1] == b'0' && bytes[i + 2] == b'.' {
            // Ensure start boundary (start of string or non-alphanumeric or after "doi.org/" / "doi:")
            let valid_start = i == 0
                || !bytes[i - 1].is_ascii_alphanumeric();
            if valid_start {
                // Expect 4..9 digits followed by '/'
                let mut j = i + 3;
                while j < bytes.len() && bytes[j].is_ascii_digit() {
                    j += 1;
                }
                let digit_count = j - (i + 3);
                if digit_count >= 4 && digit_count <= 9 && j < bytes.len() && bytes[j] == b'/' {
                    let mut k = j + 1;
                    while k < bytes.len() && !bytes[k].is_ascii_whitespace() && bytes[k] != b'"' && bytes[k] != b'\'' && bytes[k] != b'<' && bytes[k] != b'>' {
                        k += 1;
                    }
                    if k > j + 2 {
                        let candidate = trim_trailing_punct(&text[i..k]);
                        if candidate.len() >= 10 {
                            return Some(candidate.to_string());
                        }
                    }
                }
            }
        }
        i += 1;
    }
    None
}

fn find_ascii_case_insensitive(haystack: &str, needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    haystack
        .as_bytes()
        .windows(needle.len())
        .position(|w| w.eq_ignore_ascii_case(needle))
}

fn extract_arxiv_id(text: &str) -> Option<String> {
    // Case 1: explicit "arxiv:YYMM.NNNNN(vN)" (byte-safe ASCII case-insensitive search)
    if let Some(pos) = find_ascii_case_insensitive(text, b"arxiv:") {
        let rest = text[pos + 6..].trim_start();
        let token: String = rest
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '/')
            .collect();
        let clean = trim_trailing_punct(&token);
        if clean.len() >= 9 {
            return Some(clean.to_string());
        }
    }
    // Case 2: standalone YYMM.NNNNN(vN)
    let trimmed = text.trim();
    if trimmed.len() >= 9 && trimmed.len() <= 14 {
        let parts: Vec<&str> = trimmed.split('.').collect();
        if parts.len() == 2
            && parts[0].len() == 4
            && parts[0].chars().all(|c| c.is_ascii_digit())
        {
            let suffix = parts[1];
            let digits = suffix.chars().take_while(|c| c.is_ascii_digit()).count();
            if (digits == 4 || digits == 5) && (digits == suffix.len() || suffix[digits..].starts_with('v')) {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

fn extract_pmid(text: &str) -> Option<String> {
    if let Some(pos) = find_ascii_case_insensitive(text, b"pmid") {
        let rest = &text[pos + 4..];
        let trimmed = rest.trim_start_matches(|c: char| c == ':' || c == ' ' || c == '\t');
        let digits: String = trimmed.chars().take_while(|c| c.is_ascii_digit()).collect();
        if digits.len() >= 6 && digits.len() <= 10 {
            return Some(digits);
        }
    }
    None
}

fn extract_first_url(text: &str) -> Option<String> {
    for prefix in ["https://", "http://"] {
        if let Some(pos) = text.find(prefix) {
            let rest = &text[pos..];
            let raw: String = rest
                .chars()
                .take_while(|c| !c.is_whitespace() && !matches!(c, '"' | '\'' | '<' | '>' | '`' | '）' | '】' | '」'))
                .collect();
            let clean = trim_trailing_punct(&raw);
            if clean.len() > prefix.len() + 3 {
                return Some(clean.to_string());
            }
        }
    }
    None
}

fn extract_email(text: &str) -> Option<String> {
    let trimmed = text.trim();
    if trimmed.len() > 120 || trimmed.contains('\n') {
        return None;
    }
    for word in trimmed.split_whitespace() {
        let w = trim_trailing_punct(word).trim_start_matches(|c: char| matches!(c, '<' | '(' | '[' | '"' | '\''));
        if let Some(at) = w.find('@') {
            let user = &w[..at];
            let domain = &w[at + 1..];
            if !user.is_empty()
                && domain.contains('.')
                && !domain.starts_with('.')
                && !domain.ends_with('.')
                && w.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '@' | '.' | '_' | '-' | '+'))
            {
                return Some(w.to_string());
            }
        }
    }
    None
}

fn try_parse_unix_timestamp(text: &str) -> Option<(i64, String)> {
    let trimmed = text.trim();
    if !(trimmed.len() == 10 || trimmed.len() == 13) || !trimmed.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let val: i64 = trimmed.parse().ok()?;
    let secs = if trimmed.len() == 13 { val / 1000 } else { val };
    // Reasonable range: 2001-01-01 to 2099-12-31
    if !(978_307_200..=4_102_444_800).contains(&secs) {
        return None;
    }
    let dt = Local.timestamp_opt(secs, 0).single()?;
    Some((val, dt.format("%Y-%m-%d %H:%M:%S").to_string()))
}

fn try_convert_color(text: &str) -> Option<(String, String, String)> {
    let trimmed = text.trim();
    if let Some(hex) = trimmed.strip_prefix('#') {
        if (hex.len() == 6 || hex.len() == 3) && hex.chars().all(|c| c.is_ascii_hexdigit()) {
            let full = if hex.len() == 3 {
                hex.chars().flat_map(|c| [c, c]).collect::<String>()
            } else {
                hex.to_string()
            };
            let r = u8::from_str_radix(&full[0..2], 16).ok()?;
            let g = u8::from_str_radix(&full[2..4], 16).ok()?;
            let b = u8::from_str_radix(&full[4..6], 16).ok()?;
            let rgb = format!("rgb({}, {}, {})", r, g, b);
            return Some((format!("#{}", full.to_uppercase()), rgb, format!("#{}", full)));
        }
    }
    let lower = trimmed.to_lowercase();
    if lower.starts_with("rgb(") && lower.ends_with(')') {
        let inner = &lower[4..lower.len() - 1];
        let nums: Vec<u8> = inner
            .split(',')
            .filter_map(|p| p.trim().parse::<u8>().ok())
            .collect();
        if nums.len() == 3 {
            let hex = format!("#{:02X}{:02X}{:02X}", nums[0], nums[1], nums[2]);
            return Some((trimmed.to_string(), hex.clone(), hex));
        }
    }
    None
}

fn try_decode_percent_encoded(text: &str) -> Option<String> {
    let trimmed = text.trim();
    if trimmed.len() < 6 || trimmed.len() > 2000 || !trimmed.contains('%') {
        return None;
    }
    let bytes = trimmed.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    let mut decoded_count = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h1 = (bytes[i + 1] as char).to_digit(16);
            let h2 = (bytes[i + 2] as char).to_digit(16);
            if let (Some(a), Some(b)) = (h1, h2) {
                out.push(((a << 4) | b) as u8);
                decoded_count += 1;
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    if decoded_count < 2 {
        return None;
    }
    let decoded = String::from_utf8(out).ok()?;
    if decoded == trimmed {
        return None;
    }
    Some(decoded)
}

// Safe recursive-descent arithmetic evaluator for quick math expressions
struct ExprParser<'a> {
    chars: &'a [u8],
    pos: usize,
}

impl<'a> ExprParser<'a> {
    fn skip_ws(&mut self) {
        while self.pos < self.chars.len() && self.chars[self.pos].is_ascii_whitespace() {
            self.pos += 1;
        }
    }

    fn parse_expr(&mut self) -> Option<f64> {
        let mut val = self.parse_term()?;
        loop {
            self.skip_ws();
            if self.pos >= self.chars.len() {
                break;
            }
            match self.chars[self.pos] {
                b'+' => {
                    self.pos += 1;
                    val += self.parse_term()?;
                }
                b'-' => {
                    self.pos += 1;
                    val -= self.parse_term()?;
                }
                _ => break,
            }
        }
        Some(val)
    }

    fn parse_term(&mut self) -> Option<f64> {
        let mut val = self.parse_factor()?;
        loop {
            self.skip_ws();
            if self.pos >= self.chars.len() {
                break;
            }
            match self.chars[self.pos] {
                b'*' => {
                    self.pos += 1;
                    val *= self.parse_factor()?;
                }
                b'/' => {
                    self.pos += 1;
                    let rhs = self.parse_factor()?;
                    if rhs.abs() < 1e-12 {
                        return None;
                    }
                    val /= rhs;
                }
                _ => break,
            }
        }
        Some(val)
    }

    fn parse_factor(&mut self) -> Option<f64> {
        self.skip_ws();
        if self.pos >= self.chars.len() {
            return None;
        }
        if self.chars[self.pos] == b'-' {
            self.pos += 1;
            return Some(-self.parse_factor()?);
        }
        if self.chars[self.pos] == b'+' {
            self.pos += 1;
            return self.parse_factor();
        }
        if self.chars[self.pos] == b'(' {
            self.pos += 1;
            let val = self.parse_expr()?;
            self.skip_ws();
            if self.pos >= self.chars.len() || self.chars[self.pos] != b')' {
                return None;
            }
            self.pos += 1;
            return Some(val);
        }
        let start = self.pos;
        let mut saw_dot = false;
        while self.pos < self.chars.len() {
            let c = self.chars[self.pos];
            if c.is_ascii_digit() {
                self.pos += 1;
            } else if c == b'.' && !saw_dot {
                saw_dot = true;
                self.pos += 1;
            } else {
                break;
            }
        }
        if self.pos == start {
            return None;
        }
        std::str::from_utf8(&self.chars[start..self.pos]).ok()?.parse::<f64>().ok()
    }
}

fn try_eval_math(text: &str) -> Option<String> {
    let trimmed = text.trim().trim_end_matches('=').trim();
    if trimmed.len() < 3 || trimmed.len() > 80 || trimmed.contains('\n') {
        return None;
    }
    // Must contain at least one arithmetic operator
    if !trimmed.chars().any(|c| matches!(c, '+' | '-' | '*' | '/')) {
        return None;
    }
    // Avoid date strings like 2026-12-04 or phone numbers
    if trimmed.matches('-').count() >= 2 && !trimmed.contains(' ') && !trimmed.contains('(') {
        return None;
    }
    if !trimmed.chars().all(|c| c.is_ascii_digit() || matches!(c, '+' | '-' | '*' | '/' | '(' | ')' | '.' | ' ')) {
        return None;
    }
    let mut parser = ExprParser {
        chars: trimmed.as_bytes(),
        pos: 0,
    };
    let res = parser.parse_expr()?;
    parser.skip_ws();
    if parser.pos != parser.chars.len() || !res.is_finite() {
        return None;
    }
    if (res.fract()).abs() < 1e-9 {
        Some(format!("{}", res.round() as i64))
    } else {
        let s = format!("{:.6}", res);
        Some(s.trim_end_matches('0').trim_end_matches('.').to_string())
    }
}

fn looks_like_pdf_broken_lines(text: &str) -> bool {
    let lines: Vec<&str> = text.lines().map(|l| l.trim()).filter(|l| !l.is_empty()).collect();
    if lines.len() < 3 || lines.len() > 60 || text.len() > 4000 {
        return false;
    }
    // Skip file path lists or URL lists (e.g. multi-file copy)
    let path_or_url_count = lines
        .iter()
        .filter(|l| {
            l.contains(":\\")
                || l.contains(":/")
                || l.starts_with("\\\\")
                || l.starts_with('/')
                || l.starts_with("http://")
                || l.starts_with("https://")
        })
        .count();
    if path_or_url_count * 2 >= lines.len() {
        return false;
    }
    // Skip code-like blocks
    if text.contains("```") || text.contains("fn ") || text.contains("const ") || text.contains("import ") || text.contains('{') {
        return false;
    }
    let broken_ends = lines[..lines.len() - 1]
        .iter()
        .filter(|l| {
            let last = l.chars().last().unwrap_or('.');
            !matches!(last, '.' | '!' | '?' | ':' | ';' | '。' | '！' | '？' | '：' | '；')
        })
        .count();
    broken_ends * 2 >= lines.len() - 1
}

pub fn detect_smart_action(text: &str, settings: &AppSettings) -> Option<SmartActionPayload> {
    if !settings.smart_action_enabled {
        return None;
    }
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return None;
    }
    let duration_ms = settings.smart_action_duration_ms.clamp(2000, 10000);

    // 1. Academic: DOI
    if category_enabled(settings, "academic") {
        if let Some(doi) = extract_doi(trimmed) {
            return Some(SmartActionPayload {
                category: "doi".to_string(),
                badge: "文献 DOI".to_string(),
                accent: "#6366F1".to_string(),
                title: doi.clone(),
                subtitle: "识别到学术文献 DOI，可直达原文或检索".to_string(),
                actions: vec![
                    SmartActionButton {
                        id: "open-doi".to_string(),
                        label: "打开 doi.org".to_string(),
                        kind: "open-url".to_string(),
                        value: format!("https://doi.org/{}", doi),
                        primary: true,
                    },
                    SmartActionButton {
                        id: "open-scholar".to_string(),
                        label: "Scholar 检索".to_string(),
                        kind: "open-url".to_string(),
                        value: format!("https://scholar.google.com/scholar?q={}", doi),
                        primary: false,
                    },
                ],
                duration_ms,
            });
        }
        if let Some(arxiv) = extract_arxiv_id(trimmed) {
            return Some(SmartActionPayload {
                category: "arxiv".to_string(),
                badge: "arXiv 论文".to_string(),
                accent: "#B91C1C".to_string(),
                title: format!("arXiv:{}", arxiv),
                subtitle: "识别到 arXiv 预印本编号".to_string(),
                actions: vec![
                    SmartActionButton {
                        id: "open-abs".to_string(),
                        label: "打开摘要页".to_string(),
                        kind: "open-url".to_string(),
                        value: format!("https://arxiv.org/abs/{}", arxiv),
                        primary: true,
                    },
                    SmartActionButton {
                        id: "open-pdf".to_string(),
                        label: "直达 PDF".to_string(),
                        kind: "open-url".to_string(),
                        value: format!("https://arxiv.org/pdf/{}.pdf", arxiv),
                        primary: false,
                    },
                ],
                duration_ms,
            });
        }
        if let Some(pmid) = extract_pmid(trimmed) {
            return Some(SmartActionPayload {
                category: "pmid".to_string(),
                badge: "PubMed 文献".to_string(),
                accent: "#0284C7".to_string(),
                title: format!("PMID: {}", pmid),
                subtitle: "识别到 PubMed 文献编号".to_string(),
                actions: vec![SmartActionButton {
                    id: "open-pubmed".to_string(),
                    label: "在 PubMed 打开".to_string(),
                    kind: "open-url".to_string(),
                    value: format!("https://pubmed.ncbi.nlm.nih.gov/{}/", pmid),
                    primary: true,
                }],
                duration_ms,
            });
        }
    }

    // 2. Link (pure URL or short snippet containing a URL)
    if category_enabled(settings, "link") {
        if let Some(url) = extract_first_url(trimmed) {
            if trimmed == url || (trimmed.len() <= 320 && trimmed.lines().count() <= 3) {
            let cleaned = strip_url_tracking_params(&url);
            let has_tracking = cleaned != url;
            let host = url
                .trim_start_matches("https://")
                .trim_start_matches("http://")
                .split('/')
                .next()
                .unwrap_or(&url)
                .to_string();
            let mut actions = vec![SmartActionButton {
                id: "open-url".to_string(),
                label: "浏览器打开".to_string(),
                kind: "open-url".to_string(),
                value: url.clone(),
                primary: true,
            }];
            if has_tracking {
                actions.push(SmartActionButton {
                    id: "clean-url".to_string(),
                    label: "净化链接复制".to_string(),
                    kind: "copy-text".to_string(),
                    value: cleaned,
                    primary: false,
                });
            } else if trimmed != url {
                actions.push(SmartActionButton {
                    id: "copy-url".to_string(),
                    label: "仅复制链接".to_string(),
                    kind: "copy-text".to_string(),
                    value: url.clone(),
                    primary: false,
                });
            }
            return Some(SmartActionPayload {
                category: "url".to_string(),
                badge: if trimmed == url { "网页链接" } else { "内容含链接" }.to_string(),
                accent: "#0EA5E9".to_string(),
                title: host,
                subtitle: url,
                actions,
                duration_ms,
            });
            }
        }
        if let Some(email) = extract_email(trimmed) {
            return Some(SmartActionPayload {
                category: "email".to_string(),
                badge: "电子邮箱".to_string(),
                accent: "#2563EB".to_string(),
                title: email.clone(),
                subtitle: "识别到邮箱地址".to_string(),
                actions: vec![
                    SmartActionButton {
                        id: "mailto".to_string(),
                        label: "发送邮件".to_string(),
                        kind: "open-url".to_string(),
                        value: format!("mailto:{}", email),
                        primary: true,
                    },
                    SmartActionButton {
                        id: "copy-email".to_string(),
                        label: "仅复制邮箱".to_string(),
                        kind: "copy-text".to_string(),
                        value: email,
                        primary: false,
                    },
                ],
                duration_ms,
            });
        }
    }

    // 3. Developer utilities (Timestamp, Color, JSON, URL-decoded)
    if category_enabled(settings, "dev") {
        if let Some((_ts, formatted)) = try_parse_unix_timestamp(trimmed) {
            return Some(SmartActionPayload {
                category: "timestamp".to_string(),
                badge: "Unix 时间戳".to_string(),
                accent: "#10B981".to_string(),
                title: formatted.clone(),
                subtitle: format!("原始值: {}", trimmed),
                actions: vec![SmartActionButton {
                    id: "copy-time".to_string(),
                    label: "复制可读时间".to_string(),
                    kind: "copy-text".to_string(),
                    value: formatted,
                    primary: true,
                }],
                duration_ms,
            });
        }
        if let Some((orig, converted, swatch_hex)) = try_convert_color(trimmed) {
            return Some(SmartActionPayload {
                category: "color".to_string(),
                badge: "颜色色值".to_string(),
                accent: swatch_hex,
                title: orig,
                subtitle: format!("转换格式: {}", converted),
                actions: vec![SmartActionButton {
                    id: "copy-color".to_string(),
                    label: format!("复制 {}", if converted.starts_with('#') { "HEX" } else { "RGB" }),
                    kind: "copy-text".to_string(),
                    value: converted,
                    primary: true,
                }],
                duration_ms,
            });
        }
        if ((trimmed.starts_with('{') && trimmed.ends_with('}'))
            || (trimmed.starts_with('[') && trimmed.ends_with(']')))
            && trimmed.len() >= 12
            && trimmed.len() <= 20000
        {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(trimmed) {
                if let (Ok(pretty), Ok(compact)) =
                    (serde_json::to_string_pretty(&val), serde_json::to_string(&val))
                {
                    let is_minified = !trimmed.contains('\n');
                    return Some(SmartActionPayload {
                        category: "json".to_string(),
                        badge: "JSON 数据".to_string(),
                        accent: "#8B5CF6".to_string(),
                        title: if is_minified { "检测到压缩 JSON" } else { "检测到 JSON 对象" }.to_string(),
                        subtitle: format!("共 {} 字符", trimmed.len()),
                        actions: vec![
                            SmartActionButton {
                                id: "json-pretty".to_string(),
                                label: "格式化复制".to_string(),
                                kind: "copy-text".to_string(),
                                value: pretty,
                                primary: is_minified,
                            },
                            SmartActionButton {
                                id: "json-compact".to_string(),
                                label: "压缩单行".to_string(),
                                kind: "copy-text".to_string(),
                                value: compact,
                                primary: !is_minified,
                            },
                        ],
                        duration_ms,
                    });
                }
            }
        }
        if let Some(decoded) = try_decode_percent_encoded(trimmed) {
            return Some(SmartActionPayload {
                category: "urldecode".to_string(),
                badge: "URL 编码".to_string(),
                accent: "#06B6D4".to_string(),
                title: decoded.chars().take(48).collect(),
                subtitle: "已自动预览 URL 解码明文".to_string(),
                actions: vec![SmartActionButton {
                    id: "copy-decoded".to_string(),
                    label: "复制解码文本".to_string(),
                    kind: "copy-text".to_string(),
                    value: decoded,
                    primary: true,
                }],
                duration_ms,
            });
        }
    }

    // 4. Local file/folder path
    if category_enabled(settings, "path") && !trimmed.contains('\n') && trimmed.len() >= 3 && trimmed.len() <= 260 {
        let cleaned_path = trimmed.trim_matches('"').trim_matches('\'');
        let bytes = cleaned_path.as_bytes();
        let looks_win_path = bytes.len() >= 3
            && bytes[0].is_ascii_alphabetic()
            && bytes[1] == b':'
            && (bytes[2] == b'\\' || bytes[2] == b'/');
        if looks_win_path && Path::new(cleaned_path).exists() {
            let name = Path::new(cleaned_path)
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or(cleaned_path)
                .to_string();
            return Some(SmartActionPayload {
                category: "path".to_string(),
                badge: "本地路径".to_string(),
                accent: "#F59E0B".to_string(),
                title: name,
                subtitle: cleaned_path.to_string(),
                actions: vec![
                    SmartActionButton {
                        id: "reveal-path".to_string(),
                        label: "资源管理器定位".to_string(),
                        kind: "reveal-file".to_string(),
                        value: cleaned_path.to_string(),
                        primary: true,
                    },
                    SmartActionButton {
                        id: "open-path".to_string(),
                        label: "直接打开".to_string(),
                        kind: "open-file".to_string(),
                        value: cleaned_path.to_string(),
                        primary: false,
                    },
                ],
                duration_ms,
            });
        }
    }

    // 5. Math & PDF line-break repair
    if category_enabled(settings, "text") {
        if let Some(ans) = try_eval_math(trimmed) {
            return Some(SmartActionPayload {
                category: "math".to_string(),
                badge: "算式计算".to_string(),
                accent: "#EC4899".to_string(),
                title: format!("= {}", ans),
                subtitle: trimmed.to_string(),
                actions: vec![SmartActionButton {
                    id: "copy-math".to_string(),
                    label: "复制结果".to_string(),
                    kind: "copy-text".to_string(),
                    value: ans,
                    primary: true,
                }],
                duration_ms,
            });
        }
        if looks_like_pdf_broken_lines(trimmed) {
            let merged = trimmed
                .lines()
                .map(|l| l.trim())
                .filter(|l| !l.is_empty())
                .collect::<Vec<_>>()
                .join(" ");
            return Some(SmartActionPayload {
                category: "pdf".to_string(),
                badge: "PDF 断行修复".to_string(),
                accent: "#3B82F6".to_string(),
                title: "检测到多行硬换行文本".to_string(),
                subtitle: format!("共 {} 行，可一键合并为连贯段落", trimmed.lines().count()),
                actions: vec![SmartActionButton {
                    id: "merge-pdf".to_string(),
                    label: "合并断行并复制".to_string(),
                    kind: "copy-text".to_string(),
                    value: merged,
                    primary: true,
                }],
                duration_ms,
            });
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn turkish_dotted_i_does_not_panic_in_arxiv_or_pmid() {
        let text_arxiv = "İstanbul İİİ arXiv:2401.12345v2 paper";
        assert_eq!(extract_arxiv_id(text_arxiv).as_deref(), Some("2401.12345v2"));

        let text_pmid = "İİİ PMID: 38123456";
        assert_eq!(extract_pmid(text_pmid).as_deref(), Some("38123456"));
    }

    #[test]
    fn detects_doi_and_url() {
        let mut settings = AppSettings::default();
        settings.smart_action_enabled = true;
        let doi_res = detect_smart_action("10.1038/s41586-021-03819-2", &settings);
        assert!(doi_res.is_some());
        assert_eq!(doi_res.unwrap().category, "doi");

        let url_res = detect_smart_action("https://example.com/docs", &settings);
        assert!(url_res.is_some());
        assert_eq!(url_res.unwrap().category, "url");
    }

    #[test]
    fn does_not_trigger_url_action_for_long_multiline_block() {
        let mut settings = AppSettings::default();
        settings.smart_action_enabled = true;
        let long_code = "fn main() {\n    let a = 1;\n    let b = 2;\n    // see https://example.com/docs\n    println!(\"{}\", a + b);\n}";
        assert_ne!(
            detect_smart_action(long_code, &settings).map(|p| p.category),
            Some("url".to_string())
        );
    }

    #[test]
    fn does_not_treat_file_path_list_as_pdf_broken_lines() {
        let mut settings = AppSettings::default();
        settings.smart_action_enabled = true;
        let paths = "C:\\Users\\test\\img1.png\nC:\\Users\\test\\img2.png\nC:\\Users\\test\\img3.png";
        assert!(detect_smart_action(paths, &settings).is_none());
    }
}
