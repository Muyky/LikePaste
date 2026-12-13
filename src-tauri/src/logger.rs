use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use chrono::Local;

const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024;

static LOG_DIR: OnceLock<PathBuf> = OnceLock::new();
static LOG_WRITE_LOCK: Mutex<()> = Mutex::new(());

pub fn init(app_data_dir: &Path) {
    let dir = app_data_dir.join("logs");
    let _ = fs::create_dir_all(&dir);
    let _ = LOG_DIR.set(dir);

    let prev_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let loc = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "unknown".to_string());
        let payload = if let Some(s) = info.payload().downcast_ref::<&str>() {
            (*s).to_string()
        } else if let Some(s) = info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "non-string panic payload".to_string()
        };
        log_line("PANIC", &format!("at {loc}: {payload}"));
        prev_hook(info);
    }));

    log_line("INFO", &format!("LikePaste v{} started", env!("CARGO_PKG_VERSION")));
}

pub fn log_file_path() -> Option<PathBuf> {
    LOG_DIR.get().map(|d| d.join("likepaste.log"))
}

pub fn log_line(level: &str, msg: &str) {
    let Some(path) = log_file_path() else {
        return;
    };
    let Ok(_guard) = LOG_WRITE_LOCK.lock() else {
        return;
    };
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > MAX_LOG_BYTES {
            if let Some(dir) = path.parent() {
                let old_path = dir.join("likepaste.log.old");
                let _ = fs::remove_file(&old_path);
                let _ = fs::rename(&path, &old_path);
            }
        }
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&path) {
        let ts = Local::now().format("%Y-%m-%d %H:%M:%S%.3f");
        let _ = writeln!(file, "[{ts}] [{level}] {msg}");
    }
}
