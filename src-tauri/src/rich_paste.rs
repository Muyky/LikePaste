/// Pure-Rust Windows CF_HTML / RTF / Office Smart Paste Engine
/// Supports:
/// - Spec-compliant Windows CF_HTML framing (exact UTF-8 byte offsets)
/// - "Smart Merge" HTML sanitization (strips font/size/color/bg/mso-* while keeping bold/italic/lists/links/tables)
/// - HTML / Excel TSV Table -> GFM Markdown conversion

pub fn build_cf_html(fragment: &str) -> String {
    let prefix = "<html>\r\n<head><meta http-equiv=\"Content-Type\" content=\"text/html; charset=utf-8\"></head>\r\n<body>\r\n<!--StartFragment-->";
    let suffix = "<!--EndFragment-->\r\n</body>\r\n</html>";
    let header_template = "Version:0.9\r\nStartHTML:0000000000\r\nEndHTML:0000000000\r\nStartFragment:0000000000\r\nEndFragment:0000000000\r\n";
    let start_html = header_template.len();
    let start_fragment = start_html + prefix.len();
    let end_fragment = start_fragment + fragment.len();
    let end_html = end_fragment + suffix.len();
    format!(
        "Version:0.9\r\nStartHTML:{:010}\r\nEndHTML:{:010}\r\nStartFragment:{:010}\r\nEndFragment:{:010}\r\n{}{}{}",
        start_html, start_fragment, end_fragment, end_html, prefix, fragment, suffix
    )
}

/// Re-frames any captured CF_HTML while PRESERVING the full HTML document (including Word/PPT <head><style> stylesheets!)
/// and recalculating exact 10-digit UTF-8 byte offsets so Office never rejects the payload.
pub fn normalize_cf_html(raw_cf_html: &str) -> String {
    let lower = raw_cf_html.to_ascii_lowercase();
    if let Some(html_pos) = lower.find("<html") {
        let html_doc = &raw_cf_html[html_pos..];
        if let (Some(sf_rel), Some(ef_rel)) = (
            html_doc.find("<!--StartFragment-->"),
            html_doc.find("<!--EndFragment-->"),
        ) {
            let header_template = "Version:0.9\r\nStartHTML:0000000000\r\nEndHTML:0000000000\r\nStartFragment:0000000000\r\nEndFragment:0000000000\r\n";
            let start_html = header_template.len();
            let start_fragment = start_html + sf_rel + "<!--StartFragment-->".len();
            let end_fragment = start_html + ef_rel;
            let end_html = start_html + html_doc.len();
            if start_fragment <= end_fragment && end_fragment <= end_html {
                return format!(
                    "Version:0.9\r\nStartHTML:{:010}\r\nEndHTML:{:010}\r\nStartFragment:{:010}\r\nEndFragment:{:010}\r\n{}",
                    start_html, start_fragment, end_fragment, end_html, html_doc
                );
            }
        }
    }
    let frag = extract_html_fragment(raw_cf_html);
    build_cf_html(frag.trim())
}

pub fn extract_html_fragment(raw: &str) -> String {
    if let (Some(s), Some(e)) = (raw.find("<!--StartFragment-->"), raw.find("<!--EndFragment-->")) {
        let start = s + "<!--StartFragment-->".len();
        if start <= e {
            return raw[start..e].to_string();
        }
    }
    let lower = raw.to_ascii_lowercase();
    if let (Some(bs), Some(be)) = (lower.find("<body"), lower.rfind("</body>")) {
        if let Some(gt) = raw[bs..].find('>') {
            let start = bs + gt + 1;
            if start <= be {
                return raw[start..be].to_string();
            }
        }
    }
    raw.to_string()
}

fn strip_tag_block(input: &str, tag: &str) -> String {
    let open = format!("<{}", tag);
    let close = format!("</{}>", tag);
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    loop {
        let lower = rest.to_ascii_lowercase();
        let Some(pos) = lower.find(&open) else {
            out.push_str(rest);
            break;
        };
        out.push_str(&rest[..pos]);
        let after = &rest[pos..];
        let after_lower = after.to_ascii_lowercase();
        if let Some(end_pos) = after_lower.find(&close) {
            rest = &after[end_pos + close.len()..];
        } else {
            break;
        }
    }
    out
}

fn sanitize_style_attr(style_val: &str) -> String {
    let mut kept = Vec::new();
    for decl in style_val.split(';') {
        let d = decl.trim();
        if d.is_empty() {
            continue;
        }
        let Some((k, v)) = d.split_once(':') else {
            continue;
        };
        let key = k.trim().to_ascii_lowercase();
        let val = v.trim().to_ascii_lowercase();
        // Keep only structural emphasis / alignment, strip fonts, colors, backgrounds, sizes, mso-*
        if key == "font-weight" && (val == "bold" || val == "700" || val == "600" || val == "800") {
            kept.push("font-weight:bold".to_string());
        } else if key == "font-style" && val == "italic" {
            kept.push("font-style:italic".to_string());
        } else if key == "text-decoration" && (val.contains("underline") || val.contains("line-through")) {
            kept.push(format!("text-decoration:{}", val));
        } else if key == "vertical-align" && (val == "super" || val == "sub") {
            kept.push(format!("vertical-align:{}", val));
        } else if key == "border-collapse" {
            kept.push("border-collapse:collapse".to_string());
        }
    }
    kept.join(";")
}

fn strip_html_comments(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(start) = rest.find("<!--") {
        out.push_str(&rest[..start]);
        let after = &rest[start + 4..];
        if let Some(end) = after.find("-->") {
            rest = &after[end + 3..];
        } else {
            rest = "";
            break;
        }
    }
    out.push_str(rest);
    out
}

/// Cleans an HTML fragment for "Smart Merge Format" pasting into Word/PowerPoint/etc.:
/// Strips dirty fonts, sizes, background colors, line heights, class/mso-* attributes
/// while preserving bold, italic, underline, lists, links, headings, images, and tables.
/// Returns None if the cleaned fragment has no visible content (caller should fall back to plain text).
pub fn clean_html_for_merge(raw_cf_html: &str) -> Option<String> {
    let mut frag = extract_html_fragment(raw_cf_html);
    frag = strip_tag_block(&frag, "style");
    frag = strip_tag_block(&frag, "script");
    frag = strip_tag_block(&frag, "xml");
    frag = strip_html_comments(&frag);

    // Process tags cleanly character-by-character so attributes are sanitized safely
    let mut out = String::with_capacity(frag.len());
    let chars: Vec<char> = frag.chars().collect();
    let n = chars.len();
    let mut i = 0;

    while i < n {
        if chars[i] == '<' {
            // Find matching '>'
            let mut j = i + 1;
            let mut in_quote: Option<char> = None;
            while j < n {
                let c = chars[j];
                if let Some(q) = in_quote {
                    if c == q {
                        in_quote = None;
                    }
                } else if c == '"' || c == '\'' {
                    in_quote = Some(c);
                } else if c == '>' {
                    break;
                }
                j += 1;
            }
            if j >= n {
                out.push(chars[i]);
                i += 1;
                continue;
            }

            let tag_inner: String = chars[i + 1..j].iter().collect();
            let trimmed = tag_inner.trim();
            i = j + 1;

            // Drop HTML comments, meta, link, font wrapper tags
            if trimmed.starts_with("!--") {
                continue;
            }
            let lower_trim = trimmed.to_ascii_lowercase();
            if lower_trim.starts_with("meta")
                || lower_trim.starts_with("link")
                || lower_trim.starts_with("font")
                || lower_trim == "/font"
                || lower_trim.starts_with("o:")
                || lower_trim.starts_with("/o:")
            {
                continue;
            }

            if trimmed.starts_with('/') {
                out.push('<');
                out.push_str(trimmed);
                out.push('>');
                continue;
            }

            // Split tag name and attributes
            let mut split_idx = trimmed.len();
            for (idx, ch) in trimmed.char_indices() {
                if ch.is_whitespace() || ch == '/' {
                    split_idx = idx;
                    break;
                }
            }
            let tag_name = &trimmed[..split_idx];
            let rest_attrs = trimmed[split_idx..].trim();
            let self_closing = rest_attrs.ends_with('/');
            let attrs_str = rest_attrs.trim_end_matches('/').trim();

            if attrs_str.is_empty() {
                out.push('<');
                out.push_str(tag_name);
                if self_closing {
                    out.push_str(" /");
                }
                out.push('>');
                continue;
            }

            // Parse attributes and keep only href, colspan, rowspan, and sanitized style
            let mut clean_attrs = Vec::new();
            let abytes: Vec<char> = attrs_str.chars().collect();
            let mut k = 0;
            while k < abytes.len() {
                while k < abytes.len() && abytes[k].is_whitespace() {
                    k += 1;
                }
                let name_start = k;
                while k < abytes.len() && abytes[k] != '=' && !abytes[k].is_whitespace() {
                    k += 1;
                }
                let attr_name: String = abytes[name_start..k].iter().collect();
                while k < abytes.len() && abytes[k].is_whitespace() {
                    k += 1;
                }
                let mut attr_val = String::new();
                if k < abytes.len() && abytes[k] == '=' {
                    k += 1;
                    while k < abytes.len() && abytes[k].is_whitespace() {
                        k += 1;
                    }
                    if k < abytes.len() && (abytes[k] == '"' || abytes[k] == '\'') {
                        let q = abytes[k];
                        k += 1;
                        let vs = k;
                        while k < abytes.len() && abytes[k] != q {
                            k += 1;
                        }
                        attr_val = abytes[vs..k].iter().collect();
                        if k < abytes.len() {
                            k += 1;
                        }
                    } else {
                        let vs = k;
                        while k < abytes.len() && !abytes[k].is_whitespace() {
                            k += 1;
                        }
                        attr_val = abytes[vs..k].iter().collect();
                    }
                }

                let name_low = attr_name.to_ascii_lowercase();
                if matches!(name_low.as_str(), "href" | "src" | "alt" | "colspan" | "rowspan") && !attr_val.is_empty() {
                    clean_attrs.push(format!("{}=\"{}\"", name_low, attr_val));
                } else if name_low == "style" {
                    let s = sanitize_style_attr(&attr_val);
                    if !s.is_empty() {
                        clean_attrs.push(format!("style=\"{}\"", s));
                    }
                }
            }

            out.push('<');
            out.push_str(tag_name);
            for a in clean_attrs {
                out.push(' ');
                out.push_str(&a);
            }
            if self_closing {
                out.push_str(" /");
            }
            out.push('>');
        } else {
            out.push(chars[i]);
            i += 1;
        }
    }

    let cleaned_frag = out.trim();
    let has_img = cleaned_frag.to_ascii_lowercase().contains("<img");
    let visible_text = strip_all_tags(cleaned_frag);
    if visible_text.is_empty() && !has_img {
        return None;
    }
    Some(build_cf_html(cleaned_frag))
}

fn decode_html_entities(s: &str) -> String {
    s.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
}

fn strip_all_tags(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_tag = false;
    for c in s.chars() {
        match c {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(c),
            _ => {}
        }
    }
    decode_html_entities(&out)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn html_table_to_markdown(html: &str) -> Option<String> {
    let lower = html.to_ascii_lowercase();
    let t_start = lower.find("<table")?;
    let t_end = lower[t_start..].find("</table>").map(|p| t_start + p + 8)?;
    let table_slice = &html[t_start..t_end];

    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut rest = table_slice;
    loop {
        let rl = rest.to_ascii_lowercase();
        let Some(rs) = rl.find("<tr") else { break };
        let after_rs = &rest[rs..];
        let Some(gt) = after_rs.find('>') else { break };
        let row_body = &after_rs[gt + 1..];
        let row_low = row_body.to_ascii_lowercase();
        let re = row_low.find("</tr>").unwrap_or(row_body.len());
        let row_inner = &row_body[..re];

        let mut cells = Vec::new();
        let mut c_rest = row_inner;
        loop {
            let cl = c_rest.to_ascii_lowercase();
            let td_pos = cl.find("<td");
            let th_pos = cl.find("<th");
            let next_pos = match (td_pos, th_pos) {
                (Some(a), Some(b)) => Some((a.min(b), if a <= b { "</td>" } else { "</th>" })),
                (Some(a), None) => Some((a, "</td>")),
                (None, Some(b)) => Some((b, "</th>")),
                (None, None) => None,
            };
            let Some((cs, close_tag)) = next_pos else { break };
            let after_cs = &c_rest[cs..];
            let Some(cgt) = after_cs.find('>') else { break };
            let c_body = &after_cs[cgt + 1..];
            let c_low = c_body.to_ascii_lowercase();
            let ce = c_low.find(close_tag).unwrap_or(c_body.len());
            let text = strip_all_tags(&c_body[..ce]).replace('|', "\\|");
            cells.push(text);
            c_rest = &c_body[(ce + close_tag.len()).min(c_body.len())..];
        }
        if !cells.is_empty() {
            rows.push(cells);
        }
        rest = &row_body[(re + 5).min(row_body.len())..];
    }

    format_rows_as_markdown(&rows)
}

fn tsv_to_markdown(text: &str) -> Option<String> {
    let lines: Vec<&str> = text
        .lines()
        .map(|l| l.trim_end_matches('\r'))
        .filter(|l| !l.trim().is_empty())
        .collect();
    if lines.len() < 2 {
        return None;
    }
    let tab_lines = lines.iter().filter(|l| l.contains('\t')).count();
    if tab_lines < 2 {
        return None;
    }
    let rows: Vec<Vec<String>> = lines
        .iter()
        .map(|l| {
            l.split('\t')
                .map(|cell| cell.trim().replace('|', "\\|"))
                .collect()
        })
        .collect();
    format_rows_as_markdown(&rows)
}

fn format_rows_as_markdown(rows: &[Vec<String>]) -> Option<String> {
    if rows.is_empty() {
        return None;
    }
    let cols = rows.iter().map(|r| r.len()).max().unwrap_or(0);
    if cols < 2 {
        return None;
    }
    let mut out = String::new();
    for (r_idx, row) in rows.iter().enumerate() {
        out.push('|');
        for c in 0..cols {
            let val = row.get(c).map(|s| s.as_str()).unwrap_or("");
            out.push(' ');
            out.push_str(val);
            out.push_str(" |");
        }
        out.push('\n');
        if r_idx == 0 {
            out.push('|');
            for _ in 0..cols {
                out.push_str(" --- |");
            }
            out.push('\n');
        }
    }
    Some(out.trim_end().to_string())
}

pub fn table_to_markdown(plain_text: &str, html_opt: Option<&str>) -> Option<String> {
    if let Some(html) = html_opt {
        if let Some(md) = html_table_to_markdown(html) {
            return Some(md);
        }
    }
    tsv_to_markdown(plain_text)
}
