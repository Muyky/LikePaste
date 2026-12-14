use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Condvar, LazyLock, Mutex};
use std::time::UNIX_EPOCH;

pub(crate) const MAX_IMAGE_DECODE_PIXELS: u64 = 48_000_000;
const MAX_CONCURRENT_DECODES: usize = 2;
static DECODE_SEMAPHORE: LazyLock<(Mutex<usize>, Condvar)> =
    LazyLock::new(|| (Mutex::new(0), Condvar::new()));

pub(crate) struct DecodePermit;

impl DecodePermit {
    pub(crate) fn acquire() -> Self {
        let (lock, cvar) = &*DECODE_SEMAPHORE;
        let mut active = lock.lock().unwrap_or_else(|e| e.into_inner());
        while *active >= MAX_CONCURRENT_DECODES {
            active = cvar.wait(active).unwrap_or_else(|e| e.into_inner());
        }
        *active += 1;
        Self
    }
}

pub(crate) fn image_within_pixel_limit(path: &Path) -> bool {
    image::image_dimensions(path)
        .map(|(iw, ih)| (iw as u64).saturating_mul(ih as u64) <= MAX_IMAGE_DECODE_PIXELS)
        .unwrap_or(false)
}

impl Drop for DecodePermit {
    fn drop(&mut self) {
        let (lock, cvar) = &*DECODE_SEMAPHORE;
        if let Ok(mut active) = lock.lock() {
            *active = active.saturating_sub(1);
            cvar.notify_one();
        }
    }
}

#[derive(Clone)]
pub struct CachedImage {
    pub mime: &'static str,
    pub bytes: Arc<Vec<u8>>,
}

pub enum ImgResponse {
    Ok(CachedImage),
    PayloadTooLarge,
    NotFound,
}

type InFlightSlot = Arc<(Mutex<Option<Option<CachedImage>>>, Condvar)>;

pub struct PreviewCache {
    max_entries: usize,
    max_bytes: usize,
    cache: Mutex<Vec<(String, CachedImage)>>,
    in_flight: Mutex<HashMap<String, InFlightSlot>>,
}

impl Default for PreviewCache {
    fn default() -> Self {
        Self::new(64, 16 * 1024 * 1024)
    }
}

struct InFlightGuard<'a> {
    key: String,
    slot: InFlightSlot,
    in_flight: &'a Mutex<HashMap<String, InFlightSlot>>,
    finished: bool,
}

impl<'a> Drop for InFlightGuard<'a> {
    fn drop(&mut self) {
        if let Ok(mut map) = self.in_flight.lock() {
            map.remove(&self.key);
        }
        if !self.finished {
            if let Ok(mut val) = self.slot.0.lock() {
                if val.is_none() {
                    *val = Some(None);
                }
            }
            self.slot.1.notify_all();
        }
    }
}

impl PreviewCache {
    pub fn new(max_entries: usize, max_bytes: usize) -> Self {
        Self {
            max_entries,
            max_bytes,
            cache: Mutex::new(Vec::new()),
            in_flight: Mutex::new(HashMap::new()),
        }
    }

    pub fn get(&self, key: &str) -> Option<CachedImage> {
        let mut cache = self.cache.lock().ok()?;
        let pos = cache.iter().position(|(k, _)| k == key)?;
        let entry = cache.remove(pos);
        let cloned = entry.1.clone();
        cache.push(entry);
        Some(cloned)
    }

    pub fn insert(&self, key: String, val: CachedImage) {
        if val.bytes.len() > self.max_bytes || self.max_entries == 0 {
            return;
        }
        if let Ok(mut cache) = self.cache.lock() {
            cache.retain(|(k, _)| k != &key);
            let mut total_bytes: usize = cache.iter().map(|(_, v)| v.bytes.len()).sum();
            while !cache.is_empty()
                && (cache.len() >= self.max_entries
                    || total_bytes + val.bytes.len() > self.max_bytes)
            {
                let evicted = cache.remove(0);
                total_bytes = total_bytes.saturating_sub(evicted.1.bytes.len());
            }
            cache.push((key, val));
        }
    }

    pub fn get_or_decode<F>(&self, key: &str, decode: F) -> Option<CachedImage>
    where
        F: FnOnce() -> Option<(&'static str, Vec<u8>)>,
    {
        if let Some(hit) = self.get(key) {
            return Some(hit);
        }

        let slot = {
            let mut map = self.in_flight.lock().ok()?;
            if let Some(existing) = map.get(key).cloned() {
                drop(map);
                let mut guard = existing.0.lock().ok()?;
                while guard.is_none() {
                    guard = existing.1.wait(guard).ok()?;
                }
                return guard.clone().flatten();
            }
            let slot: InFlightSlot = Arc::new((Mutex::new(None), Condvar::new()));
            map.insert(key.to_string(), slot.clone());
            slot
        };

        let mut guard = InFlightGuard {
            key: key.to_string(),
            slot: slot.clone(),
            in_flight: &self.in_flight,
            finished: false,
        };

        let decoded = decode().map(|(mime, bytes)| CachedImage {
            mime,
            bytes: Arc::new(bytes),
        });

        if let Some(ref cached) = decoded {
            self.insert(key.to_string(), cached.clone());
        }

        if let Ok(mut val) = slot.0.lock() {
            *val = Some(decoded.clone());
        }
        slot.1.notify_all();
        guard.finished = true;
        drop(guard);

        decoded
    }
}

pub fn load_protocol_image(
    cache: &PreviewCache,
    path: &Path,
    file_name: &str,
    max_dim: Option<u32>,
    guess_mime: fn(&Path) -> &'static str,
) -> ImgResponse {
    let Ok(meta) = std::fs::metadata(path) else {
        return ImgResponse::NotFound;
    };
    if meta.len() > 32 * 1024 * 1024 {
        return ImgResponse::PayloadTooLarge;
    }

    let mtime_ms: u128 = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis())
        .unwrap_or(0);

    let dims_opt = image::image_dimensions(path).ok();
    if dims_opt
        .map(|(iw, ih)| (iw as u64).saturating_mul(ih as u64) > MAX_IMAGE_DECODE_PIXELS)
        .unwrap_or(false)
    {
        return ImgResponse::PayloadTooLarge;
    }

    if let Some(limit) = max_dim {
        if dims_opt.map(|(iw, ih)| iw.max(ih) > limit).unwrap_or(false) {
            let cache_key = format!("{file_name}@{mtime_ms}@{limit}");
            if let Some(cached) = cache.get_or_decode(&cache_key, || {
                let _permit = DecodePermit::acquire();
                let dyn_img = image::open(path).ok()?;
                let scaled = dyn_img.resize(limit, limit, image::imageops::FilterType::Triangle);
                let has_alpha = scaled.color().has_alpha();
                let mut buf = std::io::Cursor::new(Vec::new());
                if has_alpha {
                    scaled
                        .write_to(&mut buf, image::ImageFormat::Png)
                        .ok()
                        .map(|_| ("image/png", buf.into_inner()))
                } else {
                    scaled
                        .to_rgb8()
                        .write_to(&mut buf, image::ImageFormat::Jpeg)
                        .ok()
                        .map(|_| ("image/jpeg", buf.into_inner()))
                }
            }) {
                return ImgResponse::Ok(cached);
            }
        }
    }

    match std::fs::read(path) {
        Ok(bytes) => ImgResponse::Ok(CachedImage {
            mime: guess_mime(path),
            bytes: Arc::new(bytes),
        }),
        Err(_) => ImgResponse::NotFound,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Barrier;
    use std::time::Duration;

    #[test]
    fn single_flight_deduplicates_concurrent_decodes() {
        let cache = Arc::new(PreviewCache::default());
        let decode_calls = Arc::new(AtomicUsize::new(0));
        let barrier = Arc::new(Barrier::new(4));
        let mut handles = Vec::new();

        for _ in 0..4 {
            let cache_c = cache.clone();
            let calls_c = decode_calls.clone();
            let barrier_c = barrier.clone();
            handles.push(std::thread::spawn(move || {
                barrier_c.wait();
                cache_c
                    .get_or_decode("same-key", || {
                        calls_c.fetch_add(1, Ordering::SeqCst);
                        std::thread::sleep(Duration::from_millis(40));
                        Some(("image/png", vec![1, 2, 3, 4]))
                    })
                    .unwrap()
            }));
        }

        let results: Vec<CachedImage> = handles.into_iter().map(|h| h.join().unwrap()).collect();
        assert_eq!(decode_calls.load(Ordering::SeqCst), 1);
        for res in results {
            assert_eq!(res.mime, "image/png");
            assert_eq!(*res.bytes, vec![1, 2, 3, 4]);
        }
    }

    #[test]
    fn preview_cache_skips_oversized_and_evicts_lru() {
        let cache = PreviewCache::new(2, 10);
        cache.insert("a".to_string(), CachedImage { mime: "image/png", bytes: Arc::new(vec![1; 4]) });
        cache.insert("b".to_string(), CachedImage { mime: "image/png", bytes: Arc::new(vec![2; 4]) });

        // Promote "a" via LRU get; inserting "c" must evict "b", not "a"
        assert!(cache.get("a").is_some());
        cache.insert("c".to_string(), CachedImage { mime: "image/png", bytes: Arc::new(vec![3; 4]) });
        assert!(cache.get("b").is_none());
        assert!(cache.get("a").is_some());
        assert!(cache.get("c").is_some());

        // Oversized entry (> 10B) must be skipped without evicting "a" or "c"
        cache.insert("huge".to_string(), CachedImage { mime: "image/png", bytes: Arc::new(vec![9; 12]) });
        assert!(cache.get("huge").is_none());
        assert!(cache.get("a").is_some());
        assert!(cache.get("c").is_some());
    }

    #[test]
    fn load_protocol_image_invalidates_on_real_mtime_change() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_img_mtime_{}",
            std::process::id()
        ));
        let _ = std::fs::create_dir_all(&dir);
        let img_path = dir.join("test.png");

        let red = image::RgbaImage::from_pixel(300, 300, image::Rgba([255, 0, 0, 255]));
        red.save(&img_path).unwrap();

        let cache = PreviewCache::default();
        let bytes1 = match load_protocol_image(&cache, &img_path, "test.png", Some(128), |_| "image/png") {
            ImgResponse::Ok(c) => c.bytes,
            _ => panic!("expected Ok on first load"),
        };

        std::thread::sleep(Duration::from_millis(30));
        let blue = image::RgbaImage::from_pixel(300, 300, image::Rgba([0, 0, 255, 255]));
        blue.save(&img_path).unwrap();

        let bytes2 = match load_protocol_image(&cache, &img_path, "test.png", Some(128), |_| "image/png") {
            ImgResponse::Ok(c) => c.bytes,
            _ => panic!("expected Ok on second load"),
        };

        assert_ne!(*bytes1, *bytes2);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn decode_permit_caps_concurrency() {
        let active = Arc::new(AtomicUsize::new(0));
        let max_seen = Arc::new(AtomicUsize::new(0));
        let mut handles = Vec::new();

        for _ in 0..6 {
            let active_c = active.clone();
            let max_c = max_seen.clone();
            handles.push(std::thread::spawn(move || {
                let _permit = DecodePermit::acquire();
                let cur = active_c.fetch_add(1, Ordering::SeqCst) + 1;
                max_c.fetch_max(cur, Ordering::SeqCst);
                std::thread::sleep(Duration::from_millis(25));
                active_c.fetch_sub(1, Ordering::SeqCst);
            }));
        }

        for h in handles {
            h.join().unwrap();
        }

        assert!(max_seen.load(Ordering::SeqCst) <= MAX_CONCURRENT_DECODES);
    }

    #[test]
    fn load_protocol_image_rejects_over_pixel_limit() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_img_pixlim_{}",
            std::process::id()
        ));
        let _ = std::fs::create_dir_all(&dir);
        let img_path = dir.join("huge_header.png");

        // Create a valid 1x1 PNG and patch IHDR width/height to 10000x6000 (60MP > 48MP)
        let tiny = image::RgbaImage::from_pixel(1, 1, image::Rgba([0, 0, 0, 255]));
        tiny.save(&img_path).unwrap();
        let mut bytes = std::fs::read(&img_path).unwrap();
        // PNG IHDR starts at byte 16: width (4 bytes BE), height (4 bytes BE)
        bytes[16..20].copy_from_slice(&10000u32.to_be_bytes());
        bytes[20..24].copy_from_slice(&6000u32.to_be_bytes());
        // Recompute CRC32 over IHDR chunk type + data (bytes 12..29)
        let mut crc: u32 = 0xFFFF_FFFF;
        for &b in &bytes[12..29] {
            crc ^= b as u32;
            for _ in 0..8 {
                crc = if (crc & 1) != 0 {
                    (crc >> 1) ^ 0xEDB8_8320
                } else {
                    crc >> 1
                };
            }
        }
        bytes[29..33].copy_from_slice(&(!crc).to_be_bytes());
        std::fs::write(&img_path, &bytes).unwrap();

        assert!(!image_within_pixel_limit(&img_path));
        let cache = PreviewCache::default();
        assert!(matches!(
            load_protocol_image(&cache, &img_path, "huge_header.png", Some(480), |_| "image/png"),
            ImgResponse::PayloadTooLarge
        ));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
