/// Pure-Rust plain-text conversion helpers retained in v1.7.0:
/// - CF_HTML framing for Word native editable MathML equations (paste_mathml_for_word)
/// - Tab-separated table text (Excel/TSV) -> GFM Markdown conversion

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

pub fn table_to_markdown(plain_text: &str) -> Option<String> {
    let lines: Vec<&str> = plain_text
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
