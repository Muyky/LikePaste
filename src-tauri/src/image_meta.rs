use image::imageops::FilterType;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageAnalysis {
    pub width: u32,
    pub height: u32,
    /// "landscape" | "portrait" | "square" | "tall"
    pub aspect: String,
    /// Top dominant color buckets: "red" | "orange" | "yellow" | "green" | "cyan" | "blue" | "purple" | "mono"
    pub colors: Vec<String>,
    pub dominant_hex: String,
    /// 64-bit difference hash as 16-char lowercase hex
    pub dhash: String,
}

fn rgb_to_hsl(r: u8, g: u8, b: u8) -> (f32, f32, f32) {
    let rf = r as f32 / 255.0;
    let gf = g as f32 / 255.0;
    let bf = b as f32 / 255.0;
    let max = rf.max(gf).max(bf);
    let min = rf.min(gf).min(bf);
    let l = (max + min) * 0.5;
    let d = max - min;
    if d < 1e-5 {
        return (0.0, 0.0, l);
    }
    let s = if l > 0.5 {
        d / (2.0 - max - min)
    } else {
        d / (max + min)
    };
    let mut h = if (max - rf).abs() < 1e-5 {
        (gf - bf) / d + if gf < bf { 6.0 } else { 0.0 }
    } else if (max - gf).abs() < 1e-5 {
        (bf - rf) / d + 2.0
    } else {
        (rf - gf) / d + 4.0
    };
    h *= 60.0;
    (h, s, l)
}

fn classify_color_bucket(r: u8, g: u8, b: u8) -> &'static str {
    let (h, s, l) = rgb_to_hsl(r, g, b);
    if s < 0.14 || l < 0.11 || l > 0.92 {
        return "mono";
    }
    if h < 18.0 || h >= 338.0 {
        "red"
    } else if h < 45.0 {
        "orange"
    } else if h < 72.0 {
        "yellow"
    } else if h < 162.0 {
        "green"
    } else if h < 200.0 {
        "cyan"
    } else if h < 260.0 {
        "blue"
    } else {
        "purple"
    }
}

fn classify_aspect(w: u32, h: u32) -> &'static str {
    if w == 0 || h == 0 {
        return "square";
    }
    let ratio = w as f64 / h as f64;
    if ratio >= 1.25 {
        "landscape"
    } else if ratio <= 0.46 {
        "tall"
    } else if ratio <= 0.80 {
        "portrait"
    } else {
        "square"
    }
}

/// Computes a 64-bit difference hash (dHash) from a 9x8 grayscale thumbnail.
fn compute_dhash(img: &image::DynamicImage) -> String {
    let gray = img.resize_exact(9, 8, FilterType::Triangle).to_luma8();
    let mut bits: u64 = 0;
    for y in 0..8 {
        for x in 0..8 {
            let left = gray.get_pixel(x, y)[0];
            let right = gray.get_pixel(x + 1, y)[0];
            if left > right {
                bits |= 1u64 << (y * 8 + x);
            }
        }
    }
    format!("{:016x}", bits)
}

pub fn hamming_distance_hex(a: &str, b: &str) -> Option<u32> {
    let va = u64::from_str_radix(a.trim(), 16).ok()?;
    let vb = u64::from_str_radix(b.trim(), 16).ok()?;
    Some((va ^ vb).count_ones())
}

pub fn analyze_image_file(path: &Path) -> Option<ImageAnalysis> {
    analyze_image_file_with_options(path, true)
}

pub fn analyze_image_file_with_options(path: &Path, include_dhash: bool) -> Option<ImageAnalysis> {
    if !path.exists() || !crate::img_protocol::image_within_pixel_limit(path) {
        return None;
    }
    let (width, height, dhash, thumb) = {
        let _permit = crate::img_protocol::DecodePermit::acquire();
        let img = image::open(path).ok()?;
        let w = img.width();
        let h = img.height();
        let dh = if include_dhash {
            compute_dhash(&img)
        } else {
            String::new()
        };
        let t = img.resize_exact(32, 32, FilterType::Nearest).to_rgba8();
        (w, h, dh, t)
    };
    let aspect = classify_aspect(width, height).to_string();
    let mut bucket_counts: HashMap<&'static str, (u64, u64, u64, u64)> = HashMap::new();
    let mut total_pixels: u64 = 0;

    for px in thumb.pixels() {
        if px[3] < 32 {
            continue;
        }
        let bucket = classify_color_bucket(px[0], px[1], px[2]);
        let entry = bucket_counts.entry(bucket).or_insert((0, 0, 0, 0));
        entry.0 += 1;
        entry.1 += px[0] as u64;
        entry.2 += px[1] as u64;
        entry.3 += px[2] as u64;
        total_pixels += 1;
    }

    if total_pixels == 0 {
        return Some(ImageAnalysis {
            width,
            height,
            aspect,
            colors: vec!["mono".to_string()],
            dominant_hex: "#94A3B8".to_string(),
            dhash,
        });
    }

    let mut ranked: Vec<(&'static str, (u64, u64, u64, u64))> = bucket_counts.into_iter().collect();
    ranked.sort_by(|a, b| b.1 .0.cmp(&a.1 .0));

    let mut colors: Vec<String> = Vec::new();
    for (bucket, (cnt, _, _, _)) in &ranked {
        let ratio = *cnt as f64 / total_pixels as f64;
        if colors.is_empty() || (colors.len() < 3 && ratio >= 0.11) {
            colors.push((*bucket).to_string());
        }
    }

    // Prefer top chromatic bucket for dominant_hex if it has >= 12% presence, else top overall
    let hex_source = ranked
        .iter()
        .find(|(b, (cnt, _, _, _))| *b != "mono" && (*cnt as f64 / total_pixels as f64) >= 0.12)
        .or_else(|| ranked.first());

    let dominant_hex = if let Some((_, (cnt, r, g, b))) = hex_source {
        let c = (*cnt).max(1);
        format!("#{:02X}{:02X}{:02X}", (r / c) as u8, (g / c) as u8, (b / c) as u8)
    } else {
        "#64748B".to_string()
    };

    Some(ImageAnalysis {
        width,
        height,
        aspect,
        colors,
        dominant_hex,
        dhash,
    })
}

pub fn extract_dhash_from_metadata(metadata_json: Option<&str>) -> Option<String> {
    let raw = metadata_json?;
    let val: serde_json::Value = serde_json::from_str(raw).ok()?;
    val.get("dhash")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

pub fn merge_analysis_into_metadata(
    existing_json: Option<&str>,
    analysis: &ImageAnalysis,
) -> String {
    let mut map = existing_json
        .and_then(|raw| serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(raw).ok())
        .unwrap_or_default();
    map.insert("width".to_string(), serde_json::json!(analysis.width));
    map.insert("height".to_string(), serde_json::json!(analysis.height));
    map.insert("aspect".to_string(), serde_json::json!(analysis.aspect));
    map.insert("colors".to_string(), serde_json::json!(analysis.colors));
    map.insert(
        "dominantHex".to_string(),
        serde_json::json!(analysis.dominant_hex),
    );
    if !analysis.dhash.is_empty() {
        map.insert("dhash".to_string(), serde_json::json!(analysis.dhash));
    }
    serde_json::Value::Object(map).to_string()
}
