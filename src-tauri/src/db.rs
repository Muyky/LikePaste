use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::{Duration, Local, TimeZone, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest, Sha256};

use crate::models::{
    AppSettings, AppStat, ClipboardItem, ClipboardStats, ContentType, DailyStat,
    NewClipboardPayload, Pinboard, StorageInfo, TypeStat,
};

struct DeletedItemSnapshot {
    item: ClipboardItem,
    html_content: Option<String>,
    rtf_content: Option<String>,
    raw_formats: Vec<(String, Vec<u8>)>,
    ocr_layout_json: Option<String>,
    trashed_image: Option<(String, String)>,
    pinned_cards: Vec<crate::models::PinnedCard>,
}

pub struct Database {
    conn: Mutex<Connection>,
    images_dir: PathBuf,
    trash_dir: PathBuf,
    trash_seq: std::sync::atomic::AtomicU64,
    settings_backup_path: PathBuf,
    undo_stack: Mutex<Vec<Vec<DeletedItemSnapshot>>>,
}

fn parse_settings_resilient(raw: &str) -> Option<AppSettings> {
    let apply_legacy_migrations = |mut parsed: AppSettings, incoming: &serde_json::Map<String, serde_json::Value>| -> AppSettings {
        // Legacy upgrade compatibility: preserve existing Paste Stack / Smart Rules workflows
        // when upgrading from pre-2.3.1 configs that did not have explicit module flags.
        if !incoming.contains_key("smartRulesEnabled")
            && incoming
                .get("smartRules")
                .and_then(|v| v.as_array())
                .map(|arr| !arr.is_empty())
                .unwrap_or(false)
        {
            parsed.smart_rules_enabled = true;
        }
        if !incoming.contains_key("pasteStackEnabled") {
            if let Some(sc) = incoming.get("pasteNextShortcut").and_then(|v| v.as_str()) {
                let trimmed = sc.trim();
                if !trimmed.is_empty() && trimmed != "Alt+Shift+V" {
                    parsed.paste_stack_enabled = true;
                }
            }
        }
        parsed
    };

    let incoming_obj = serde_json::from_str::<serde_json::Value>(raw)
        .ok()
        .and_then(|v| match v {
            serde_json::Value::Object(map) => Some(map),
            _ => None,
        });

    if let Ok(parsed) = serde_json::from_str::<AppSettings>(raw) {
        return Some(if let Some(ref obj) = incoming_obj {
            apply_legacy_migrations(parsed, obj)
        } else {
            parsed
        });
    }
    let incoming = incoming_obj?;
    let Ok(serde_json::Value::Object(mut base)) = serde_json::to_value(AppSettings::default()) else {
        return None;
    };
    for (k, v) in &incoming {
        if v.is_null() {
            continue;
        }
        if let Some(default_val) = base.get(k).cloned() {
            // Only overwrite if type family matches (or test-deserialize candidate)
            let mut candidate = base.clone();
            candidate.insert(k.clone(), v.clone());
            if serde_json::from_value::<AppSettings>(serde_json::Value::Object(candidate)).is_ok() {
                base.insert(k.clone(), v.clone());
            } else {
                base.insert(k.clone(), default_val);
            }
        }
    }
    let parsed = serde_json::from_value::<AppSettings>(serde_json::Value::Object(base)).ok()?;
    Some(apply_legacy_migrations(parsed, &incoming))
}

impl Database {
    pub fn open(db_path: &Path, images_dir: PathBuf) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        std::fs::create_dir_all(&images_dir).map_err(|e| e.to_string())?;

        let conn = Connection::open(db_path).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA busy_timeout = 5000;
            PRAGMA foreign_keys = ON;
            PRAGMA cache_size = -4000;
            PRAGMA temp_store = MEMORY;

            CREATE TABLE IF NOT EXISTS items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                content_type TEXT NOT NULL,
                text_content TEXT NOT NULL,
                alias TEXT,
                ocr_text TEXT,
                preview_title TEXT,
                metadata_json TEXT,
                source_app TEXT NOT NULL,
                source_color TEXT NOT NULL,
                source_icon TEXT,
                char_count INTEGER NOT NULL,
                content_hash TEXT NOT NULL UNIQUE,
                is_favorite INTEGER NOT NULL DEFAULT 0,
                is_sensitive INTEGER NOT NULL DEFAULT 0,
                expires_at INTEGER,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
                text_content,
                preview_title,
                source_app,
                content='items',
                content_rowid='id'
            );

            CREATE TRIGGER IF NOT EXISTS items_ai AFTER INSERT ON items BEGIN
                INSERT INTO items_fts(rowid, text_content, preview_title, source_app)
                VALUES (new.id, new.text_content, COALESCE(new.preview_title, ''), new.source_app);
            END;

            CREATE TRIGGER IF NOT EXISTS items_ad AFTER DELETE ON items BEGIN
                INSERT INTO items_fts(items_fts, rowid, text_content, preview_title, source_app)
                VALUES ('delete', old.id, old.text_content, COALESCE(old.preview_title, ''), old.source_app);
            END;

            CREATE TRIGGER IF NOT EXISTS items_au AFTER UPDATE ON items BEGIN
                INSERT INTO items_fts(items_fts, rowid, text_content, preview_title, source_app)
                VALUES ('delete', old.id, old.text_content, COALESCE(old.preview_title, ''), old.source_app);
                INSERT INTO items_fts(rowid, text_content, preview_title, source_app)
                VALUES (new.id, new.text_content, COALESCE(new.preview_title, ''), new.source_app);
            END;

            CREATE TABLE IF NOT EXISTS pinboards (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                color TEXT NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS item_pinboards (
                item_id INTEGER NOT NULL,
                pinboard_id INTEGER NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (item_id, pinboard_id),
                FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE,
                FOREIGN KEY (pinboard_id) REFERENCES pinboards(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS kv_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS item_formats (
                item_id INTEGER NOT NULL,
                format_name TEXT NOT NULL,
                data BLOB NOT NULL,
                PRIMARY KEY (item_id, format_name),
                FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
            );
            ",
        )
        .map_err(|e| e.to_string())?;

        // Schema versioned migrations + performance indexes (avoid re-running 11 ALTER TABLEs every launch)
        let user_ver: i64 = conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .unwrap_or(0);
        if user_ver < 2 {
            let add_col = |sql: &str| -> Result<(), String> {
                match conn.execute(sql, []) {
                    Ok(_) => Ok(()),
                    Err(e) if e.to_string().contains("duplicate column name") => Ok(()),
                    Err(e) => Err(format!("数据库迁移失败 ({sql}): {e}")),
                }
            };
            add_col("ALTER TABLE item_pinboards ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0")?;
            add_col("ALTER TABLE items ADD COLUMN source_icon TEXT")?;
            add_col("ALTER TABLE items ADD COLUMN alias TEXT")?;
            add_col("ALTER TABLE items ADD COLUMN ocr_text TEXT")?;
            add_col("ALTER TABLE items ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0")?;
            add_col("ALTER TABLE items ADD COLUMN is_sensitive INTEGER NOT NULL DEFAULT 0")?;
            add_col("ALTER TABLE items ADD COLUMN expires_at INTEGER")?;
            add_col("ALTER TABLE items ADD COLUMN html_content TEXT")?;
            add_col("ALTER TABLE items ADD COLUMN has_rich_snapshot INTEGER NOT NULL DEFAULT 0")?;
            add_col("ALTER TABLE items ADD COLUMN rtf_content TEXT")?;
            add_col("ALTER TABLE items ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0")?;
            conn.execute(
                "UPDATE items SET sort_order = updated_at WHERE sort_order = 0",
                [],
            )
            .map_err(|e| format!("数据库迁移失败 (sort_order backfill): {e}"))?;
            conn.execute_batch(
                "
                CREATE INDEX IF NOT EXISTS idx_items_feed
                    ON items(is_favorite DESC, sort_order DESC, updated_at DESC);
                CREATE INDEX IF NOT EXISTS idx_items_expires
                    ON items(expires_at) WHERE expires_at IS NOT NULL;
                CREATE INDEX IF NOT EXISTS idx_items_updated
                    ON items(updated_at);
                CREATE INDEX IF NOT EXISTS idx_item_pinboards_rev
                    ON item_pinboards(pinboard_id, sort_order);
                PRAGMA user_version = 2;
                ",
            )
            .map_err(|e| format!("数据库迁移索引创建失败: {e}"))?;
        }
        if user_ver < 3 {
            let _ = conn.execute_batch(
                "
                CREATE TABLE IF NOT EXISTS item_ocr_layouts (
                    item_id INTEGER PRIMARY KEY,
                    layout_json TEXT NOT NULL,
                    ocr_version INTEGER NOT NULL DEFAULT 2,
                    updated_at INTEGER NOT NULL,
                    FOREIGN KEY(item_id) REFERENCES items(id) ON DELETE CASCADE
                );
                PRAGMA user_version = 3;
                ",
            );
        }
        if user_ver < 4 {
            let _ = conn.execute_batch(
                "
                CREATE TABLE IF NOT EXISTS pinned_cards (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    item_id INTEGER,
                    kind TEXT NOT NULL,
                    x INTEGER NOT NULL,
                    y INTEGER NOT NULL,
                    w INTEGER NOT NULL,
                    h INTEGER NOT NULL,
                    capsule_w INTEGER NOT NULL DEFAULT 220,
                    capsule_h INTEGER NOT NULL DEFAULT 38,
                    opacity REAL NOT NULL DEFAULT 1.0,
                    form TEXT NOT NULL DEFAULT 'card',
                    always_on_top INTEGER NOT NULL DEFAULT 1,
                    title TEXT,
                    color TEXT NOT NULL DEFAULT 'default',
                    content_override TEXT,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_pinned_cards_item ON pinned_cards(item_id);
                PRAGMA user_version = 4;
                ",
            );
        }
        if user_ver < 5 {
            let _ = conn.execute("ALTER TABLE pinned_cards ADD COLUMN dock_edge TEXT", []);
            let _ = conn.execute("PRAGMA user_version = 5", []);
        }
        if user_ver < 6 {
            let _ = conn.execute("ALTER TABLE pinned_cards ADD COLUMN extra_item_ids TEXT", []);
            let _ = conn.execute("PRAGMA user_version = 6", []);
        }

        // One-time migration: switch legacy Ctrl+Shift+V default to Alt+Shift+V to avoid app conflicts
        let migrated_paste_next: bool = conn
            .query_row(
                "SELECT value FROM kv_settings WHERE key = 'migrated_paste_next_v120'",
                [],
                |r| r.get::<_, String>(0),
            )
            .optional()
            .unwrap_or(None)
            .is_some();
        if !migrated_paste_next {
            if let Ok(Some(raw)) = conn
                .query_row(
                    "SELECT value FROM kv_settings WHERE key = 'app_settings'",
                    [],
                    |r| r.get::<_, String>(0),
                )
                .optional()
            {
                if let Ok(mut parsed) = serde_json::from_str::<AppSettings>(&raw) {
                    if parsed.paste_next_shortcut == "Ctrl+Shift+V" {
                        parsed.paste_next_shortcut = "Alt+Shift+V".to_string();
                        if let Ok(next_json) = serde_json::to_string(&parsed) {
                            let _ = conn.execute(
                                "UPDATE kv_settings SET value = ?1 WHERE key = 'app_settings'",
                                params![next_json],
                            );
                        }
                    }
                }
            }
            let _ = conn.execute(
                "INSERT OR REPLACE INTO kv_settings (key, value) VALUES ('migrated_paste_next_v120', '1')",
                [],
            );
        }

        // Seed default Pinboards ONLY once on first-ever launch (never re-seed if user deletes them all)
        let already_seeded: bool = conn
            .query_row(
                "SELECT value FROM kv_settings WHERE key = 'pinboards_seeded'",
                [],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .unwrap_or(None)
            .is_some();

        if !already_seeded {
            let board_count: i64 = conn
                .query_row("SELECT COUNT(*) FROM pinboards", [], |row| row.get(0))
                .unwrap_or(0);
            if board_count == 0 {
                let defaults = [
                    ("常用代码", "#3B82F6", 1),
                    ("工作模板", "#10B981", 2),
                    ("设计色板", "#EC4899", 3),
                ];
                for (name, color, order) in defaults {
                    let _ = conn.execute(
                        "INSERT INTO pinboards (name, color, sort_order) VALUES (?1, ?2, ?3)",
                        params![name, color, order],
                    );
                }
            }
            let _ = conn.execute(
                "INSERT OR REPLACE INTO kv_settings (key, value) VALUES ('pinboards_seeded', '1')",
                [],
            );
        }

        let settings_backup_path = db_path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("settings.json");

        let trash_dir = db_path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("trash");
        let _ = std::fs::create_dir_all(&trash_dir);
        if let Ok(entries) = std::fs::read_dir(&trash_dir) {
            for entry in entries.flatten() {
                if entry.path().is_file() {
                    let _ = std::fs::remove_file(entry.path());
                }
            }
        }

        Ok(Self {
            conn: Mutex::new(conn),
            images_dir,
            trash_dir,
            trash_seq: std::sync::atomic::AtomicU64::new(0),
            settings_backup_path,
            undo_stack: Mutex::new(Vec::new()),
        })
    }

    pub fn images_dir(&self) -> &Path {
        &self.images_dir
    }

    pub fn upsert_item(&self, payload: NewClipboardPayload, max_history: usize) -> Result<ClipboardItem, String> {
        self.upsert_item_with_status(payload, max_history)
            .map(|(item, _)| item)
    }

    pub fn upsert_item_with_status(
        &self,
        payload: NewClipboardPayload,
        max_history: usize,
    ) -> Result<(ClipboardItem, bool), String> {
        let mut hasher = Sha256::new();
        hasher.update(payload.content_type.as_str().as_bytes());
        hasher.update(b"::");
        hasher.update(payload.text_content.as_bytes());
        let content_hash = hex::encode(hasher.finalize());
        let now = Utc::now().timestamp_millis();
        let char_count = payload.text_content.chars().count();

        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let existing_id: Option<i64> = conn
            .query_row(
                "SELECT id FROM items WHERE content_hash = ?1",
                params![content_hash],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let max_sort: i64 = conn
            .query_row("SELECT COALESCE(MAX(sort_order), 0) FROM items", [], |r| r.get(0))
            .unwrap_or(0);
        let next_sort = now.max(max_sort + 1);

        let id = if let Some(id) = existing_id {
            conn.execute(
                "UPDATE items SET updated_at = ?1, sort_order = ?2, source_app = ?3, source_color = ?4, source_icon = ?5,
                        is_favorite = CASE WHEN ?6 = 1 THEN 1 ELSE is_favorite END,
                        is_sensitive = CASE WHEN ?7 = 1 THEN 1 ELSE is_sensitive END,
                        expires_at = COALESCE(?8, expires_at),
                        html_content = COALESCE(?9, html_content),
                        rtf_content = COALESCE(?10, rtf_content)
                 WHERE id = ?11",
                params![
                    now,
                    next_sort,
                    payload.source_app,
                    payload.source_color,
                    payload.source_icon,
                    if payload.is_favorite { 1i64 } else { 0i64 },
                    if payload.is_sensitive { 1i64 } else { 0i64 },
                    payload.expires_at,
                    payload.html_content,
                    payload.rtf_content,
                    id
                ],
            )
            .map_err(|e| e.to_string())?;
            id
        } else {
            conn.execute(
                "INSERT INTO items (content_type, text_content, preview_title, metadata_json, source_app, source_color, source_icon, char_count, content_hash, is_favorite, is_sensitive, expires_at, html_content, rtf_content, created_at, updated_at, sort_order)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
                params![
                    payload.content_type.as_str(),
                    payload.text_content,
                    payload.preview_title,
                    payload.metadata_json,
                    payload.source_app,
                    payload.source_color,
                    payload.source_icon,
                    char_count as i64,
                    content_hash,
                    if payload.is_favorite { 1i64 } else { 0i64 },
                    if payload.is_sensitive { 1i64 } else { 0i64 },
                    payload.expires_at,
                    payload.html_content,
                    payload.rtf_content,
                    now,
                    now,
                    next_sort
                ],
            )
            .map_err(|e| e.to_string())?;
            conn.last_insert_rowid()
        };

        // Prune unpinned, non-favorite, and non-desktop-pinned oldest items beyond max_history
        let mut prune_stmt = conn
            .prepare(
                "SELECT i.id, i.content_type, i.text_content FROM items i
                 LEFT JOIN item_pinboards ip ON i.id = ip.item_id
                 LEFT JOIN pinned_cards pc ON i.id = pc.item_id
                 WHERE ip.item_id IS NULL AND pc.item_id IS NULL AND i.is_favorite = 0
                 ORDER BY i.updated_at DESC
                 LIMIT -1 OFFSET ?1",
            )
            .map_err(|e| e.to_string())?;
        let to_prune: Vec<(i64, String, String)> = prune_stmt
            .query_map(params![max_history as i64], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        drop(prune_stmt);

        let mut orphan_paths = Vec::new();
        if !to_prune.is_empty() {
            let _ = conn.execute("BEGIN IMMEDIATE", []);
            let mut del_ok = true;
            for (old_id, ctype, path_str) in to_prune {
                if conn.execute("DELETE FROM items WHERE id = ?1", params![old_id]).is_err() {
                    del_ok = false;
                    break;
                }
                if ctype == "image" {
                    orphan_paths.push(path_str);
                }
            }
            if del_ok {
                let _ = conn.execute("COMMIT", []);
            } else {
                let _ = conn.execute("ROLLBACK", []);
                orphan_paths.clear();
            }
        }

        let item = Self::get_item_by_id_locked(&conn, id)?
            .ok_or_else(|| "Item not found after insert".to_string())?;
        drop(conn);
        for p in orphan_paths {
            self.remove_managed_image(&p);
        }
        Ok((item, existing_id.is_none()))
    }

    fn build_fts_query(q: &str) -> Option<String> {
        if q.chars().count() < 2
            || !q
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c.is_ascii_whitespace() || c == '_' || c == '-')
        {
            return None;
        }
        let tokens: Vec<String> = q
            .split_whitespace()
            .filter(|t| t.chars().any(|c| c.is_ascii_alphanumeric()))
            .map(|t| format!("\"{}\"*", t.replace('"', "")))
            .collect();
        if tokens.is_empty() {
            None
        } else {
            Some(tokens.join(" "))
        }
    }

    pub fn list_items(
        &self,
        query: Option<String>,
        pinboard_id: Option<i64>,
        content_type: Option<String>,
        image_color: Option<String>,
        image_aspect: Option<String>,
        limit: usize,
        offset: usize,
        cursor: Option<(bool, i64, i64, i64)>,
    ) -> Result<Vec<ClipboardItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let now = Utc::now().timestamp_millis();
        let mut sql = String::from(
            "SELECT DISTINCT i.id, i.content_type, i.text_content, i.alias, i.ocr_text, i.preview_title, i.metadata_json,
                    i.source_app, i.source_color, i.source_icon, i.char_count, i.content_hash,
                    i.is_favorite, i.is_sensitive, i.has_rich_snapshot, i.expires_at, i.created_at, i.updated_at, i.sort_order
             FROM items i ",
        );
        let mut conditions: Vec<String> = Vec::new();
        let mut bind_values: Vec<rusqlite::types::Value> = Vec::new();

        conditions.push("(i.expires_at IS NULL OR i.expires_at > ?)".to_string());
        bind_values.push(rusqlite::types::Value::Integer(now));

        if let Some(pid) = pinboard_id {
            sql.push_str("INNER JOIN item_pinboards ip ON i.id = ip.item_id ");
            conditions.push("ip.pinboard_id = ?".to_string());
            bind_values.push(rusqlite::types::Value::Integer(pid));
        }

        if let Some(q) = query.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
            let like = format!("%{}%", q);
            if let Some(fts_q) = Self::build_fts_query(q) {
                conditions.push(
                    "(i.id IN (SELECT rowid FROM items_fts WHERE items_fts MATCH ?) OR COALESCE(i.alias, '') LIKE ? OR COALESCE(i.ocr_text, '') LIKE ?)".to_string(),
                );
                bind_values.push(rusqlite::types::Value::Text(fts_q));
                bind_values.push(rusqlite::types::Value::Text(like.clone()));
                bind_values.push(rusqlite::types::Value::Text(like));
            } else {
                let q_compact: String = q.chars().filter(|c| !c.is_whitespace()).collect();
                let like_compact = format!("%{}%", q_compact);
                conditions.push(
                    "(i.text_content LIKE ? OR COALESCE(i.alias, '') LIKE ? OR COALESCE(i.ocr_text, '') LIKE ? OR REPLACE(REPLACE(COALESCE(i.ocr_text, ''), ' ', ''), '\n', '') LIKE ? OR COALESCE(i.preview_title, '') LIKE ? OR i.source_app LIKE ?)".to_string(),
                );
                bind_values.push(rusqlite::types::Value::Text(like.clone()));
                bind_values.push(rusqlite::types::Value::Text(like.clone()));
                bind_values.push(rusqlite::types::Value::Text(like.clone()));
                bind_values.push(rusqlite::types::Value::Text(like_compact));
                bind_values.push(rusqlite::types::Value::Text(like.clone()));
                bind_values.push(rusqlite::types::Value::Text(like));
            }
        }

        if let Some(ct) = content_type.filter(|s| !s.is_empty() && s != "all") {
            if ct == "favorite" {
                conditions.push("i.is_favorite = 1".to_string());
            } else {
                conditions.push("i.content_type = ?".to_string());
                bind_values.push(rusqlite::types::Value::Text(ct));
            }
        }

        if let Some(color) = image_color.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty() && *s != "all") {
            conditions.push("i.content_type = 'image'".to_string());
            conditions.push("COALESCE(i.metadata_json, '') LIKE ?".to_string());
            bind_values.push(rusqlite::types::Value::Text(format!("%\"{}\"%", color)));
        }

        if let Some(aspect) = image_aspect.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty() && *s != "all") {
            conditions.push("i.content_type = 'image'".to_string());
            conditions.push("COALESCE(i.metadata_json, '') LIKE ?".to_string());
            bind_values.push(rusqlite::types::Value::Text(format!("%\"aspect\":\"{}\"%", aspect)));
        }

        let use_keyset = pinboard_id.is_none() && cursor.is_some();
        if let (true, Some((cfav, csort, cupd, cid))) = (pinboard_id.is_none(), cursor) {
            let fav_int: i64 = if cfav { 1 } else { 0 };
            conditions.push(
                "(i.is_favorite < ? OR (i.is_favorite = ? AND (i.sort_order < ? OR (i.sort_order = ? AND (i.updated_at < ? OR (i.updated_at = ? AND i.id < ?))))))".to_string(),
            );
            bind_values.push(rusqlite::types::Value::Integer(fav_int));
            bind_values.push(rusqlite::types::Value::Integer(fav_int));
            bind_values.push(rusqlite::types::Value::Integer(csort));
            bind_values.push(rusqlite::types::Value::Integer(csort));
            bind_values.push(rusqlite::types::Value::Integer(cupd));
            bind_values.push(rusqlite::types::Value::Integer(cupd));
            bind_values.push(rusqlite::types::Value::Integer(cid));
        }

        if !conditions.is_empty() {
            sql.push_str("WHERE ");
            sql.push_str(&conditions.join(" AND "));
            sql.push(' ');
        }

        if pinboard_id.is_some() {
            sql.push_str("ORDER BY ip.sort_order ASC, i.updated_at DESC LIMIT ? OFFSET ?");
            bind_values.push(rusqlite::types::Value::Integer(limit as i64));
            bind_values.push(rusqlite::types::Value::Integer(offset as i64));
        } else if use_keyset {
            sql.push_str("ORDER BY i.is_favorite DESC, i.sort_order DESC, i.updated_at DESC, i.id DESC LIMIT ?");
            bind_values.push(rusqlite::types::Value::Integer(limit as i64));
        } else {
            sql.push_str("ORDER BY i.is_favorite DESC, i.sort_order DESC, i.updated_at DESC, i.id DESC LIMIT ? OFFSET ?");
            bind_values.push(rusqlite::types::Value::Integer(limit as i64));
            bind_values.push(rusqlite::types::Value::Integer(offset as i64));
        }

        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(rusqlite::params_from_iter(bind_values.iter()), |row| {
                Ok(ClipboardItem {
                    id: row.get(0)?,
                    content_type: ContentType::from_str(&row.get::<_, String>(1)?),
                    text_content: row.get(2)?,
                    alias: row.get(3)?,
                    ocr_text: row.get(4)?,
                    preview_title: row.get(5)?,
                    metadata_json: row.get(6)?,
                    source_app: row.get(7)?,
                    source_color: row.get(8)?,
                    source_icon: row.get(9)?,
                    char_count: row.get::<_, i64>(10)? as usize,
                    content_hash: row.get(11)?,
                    is_favorite: row.get::<_, i64>(12).unwrap_or(0) != 0,
                    is_sensitive: row.get::<_, i64>(13).unwrap_or(0) != 0,
                    has_rich_snapshot: row.get::<_, i64>(14).unwrap_or(0) != 0,
                    expires_at: row.get(15)?,
                    created_at: row.get(16)?,
                    updated_at: row.get(17)?,
                    sort_order: row.get::<_, i64>(18).unwrap_or(0),
                    pinboard_ids: vec![],
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for r in rows {
            items.push(r.map_err(|e| e.to_string())?);
        }
        Self::attach_pinboard_ids_batch(&conn, &mut items)?;
        Ok(items)
    }

    pub fn update_item_content(
        &self,
        id: i64,
        alias: Option<String>,
        text_content: Option<String>,
    ) -> Result<ClipboardItem, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let clean_alias = alias.and_then(|s| {
            let t = s.trim().to_string();
            if t.is_empty() { None } else { Some(t) }
        });

        let now = Utc::now().timestamp_millis();
        if let Some(new_text) = text_content {
            let char_count = new_text.chars().count() as i64;
            let content_type: String = conn
                .query_row(
                    "SELECT content_type FROM items WHERE id = ?1",
                    params![id],
                    |r| r.get(0),
                )
                .unwrap_or_else(|_| "text".to_string());
            let mut hasher = Sha256::new();
            hasher.update(content_type.as_bytes());
            hasher.update(b"::");
            hasher.update(new_text.as_bytes());
            let new_hash = hex::encode(hasher.finalize());
            let hash_conflict: bool = conn
                .query_row(
                    "SELECT 1 FROM items WHERE content_hash = ?1 AND id != ?2",
                    params![new_hash, id],
                    |_| Ok(true),
                )
                .optional()
                .unwrap_or(None)
                .unwrap_or(false);
            let _ = conn.execute("DELETE FROM item_formats WHERE item_id = ?1", params![id]);
            if hash_conflict {
                conn.execute(
                    "UPDATE items SET alias = ?1, text_content = ?2, char_count = ?3, updated_at = ?4, has_rich_snapshot = 0, html_content = NULL, rtf_content = NULL WHERE id = ?5",
                    params![clean_alias, new_text, char_count, now, id],
                )
                .map_err(|e| e.to_string())?;
            } else {
                conn.execute(
                    "UPDATE items SET alias = ?1, text_content = ?2, char_count = ?3, content_hash = ?4, updated_at = ?5, has_rich_snapshot = 0, html_content = NULL, rtf_content = NULL WHERE id = ?6",
                    params![clean_alias, new_text, char_count, new_hash, now, id],
                )
                .map_err(|e| e.to_string())?;
            }
        } else {
            conn.execute(
                "UPDATE items SET alias = ?1, updated_at = ?2 WHERE id = ?3",
                params![clean_alias, now, id],
            )
            .map_err(|e| e.to_string())?;
        }

        Self::get_item_by_id_locked(&conn, id)?.ok_or_else(|| "Item not found".to_string())
    }

    pub fn is_latest_item(&self, id: i64) -> bool {
        let Ok(conn) = self.conn.lock() else {
            return false;
        };
        conn.query_row(
            "SELECT id FROM items ORDER BY updated_at DESC, id DESC LIMIT 1",
            [],
            |r| r.get::<_, i64>(0),
        )
        .ok()
        .map(|latest_id| latest_id == id)
        .unwrap_or(false)
    }

    fn snapshot_item_in_tx(
        &self,
        tx: &rusqlite::Transaction<'_>,
        id: i64,
    ) -> Option<DeletedItemSnapshot> {
        let row = tx
            .query_row(
                "SELECT id, content_type, text_content, alias, ocr_text, preview_title, metadata_json,
                        source_app, source_color, source_icon, char_count, content_hash,
                        is_favorite, is_sensitive, has_rich_snapshot, expires_at, created_at, updated_at, sort_order,
                        html_content, rtf_content
                 FROM items WHERE id = ?1",
                params![id],
                |r| {
                    Ok((
                        ClipboardItem {
                            id: r.get(0)?,
                            content_type: ContentType::from_str(&r.get::<_, String>(1)?),
                            text_content: r.get(2)?,
                            alias: r.get(3)?,
                            ocr_text: r.get(4)?,
                            preview_title: r.get(5)?,
                            metadata_json: r.get(6)?,
                            source_app: r.get(7)?,
                            source_color: r.get(8)?,
                            source_icon: r.get(9)?,
                            char_count: r.get::<_, i64>(10)? as usize,
                            content_hash: r.get(11)?,
                            is_favorite: r.get::<_, i64>(12).unwrap_or(0) != 0,
                            is_sensitive: r.get::<_, i64>(13).unwrap_or(0) != 0,
                            has_rich_snapshot: r.get::<_, i64>(14).unwrap_or(0) != 0,
                            expires_at: r.get(15)?,
                            created_at: r.get(16)?,
                            updated_at: r.get(17)?,
                            sort_order: r.get::<_, i64>(18).unwrap_or(0),
                            pinboard_ids: vec![],
                        },
                        r.get::<_, Option<String>>(19)?,
                        r.get::<_, Option<String>>(20)?,
                    ))
                },
            )
            .optional()
            .ok()??;

        let (mut item, html_content, rtf_content) = row;
        if let Ok(mut stmt) = tx.prepare("SELECT pinboard_id FROM item_pinboards WHERE item_id = ?1") {
            if let Ok(rows) = stmt.query_map(params![id], |r| r.get::<_, i64>(0)) {
                item.pinboard_ids = rows.flatten().collect();
            }
        }

        let mut raw_formats = Vec::new();
        if let Ok(mut stmt) = tx.prepare("SELECT format_name, data FROM item_formats WHERE item_id = ?1") {
            if let Ok(rows) = stmt.query_map(params![id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Vec<u8>>(1)?))) {
                raw_formats = rows.flatten().collect();
            }
        }

        let ocr_layout_json: Option<String> = tx
            .query_row(
                "SELECT layout_json FROM item_ocr_layouts WHERE item_id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .unwrap_or(None);

        let mut pinned_cards = Vec::new();
        if let Ok(mut stmt) = tx.prepare(
            "SELECT id, item_id, kind, x, y, w, h, capsule_w, capsule_h, opacity, form, dock_edge, always_on_top, title, color, extra_item_ids, created_at, updated_at
             FROM pinned_cards WHERE item_id = ?1",
        ) {
            if let Ok(rows) = stmt.query_map(params![id], |r| {
                let extra_raw: Option<String> = r.get(15)?;
                Ok(crate::models::PinnedCard {
                    id: r.get(0)?,
                    item_id: r.get(1)?,
                    kind: r.get(2)?,
                    x: r.get(3)?,
                    y: r.get(4)?,
                    w: r.get(5)?,
                    h: r.get(6)?,
                    capsule_w: r.get(7)?,
                    capsule_h: r.get(8)?,
                    opacity: r.get(9)?,
                    form: r.get(10)?,
                    dock_edge: r.get(11)?,
                    always_on_top: r.get::<_, i64>(12)? != 0,
                    title: r.get(13)?,
                    color: r.get(14)?,
                    extra_item_ids: Self::parse_extra_ids(extra_raw),
                    created_at: r.get(16)?,
                    updated_at: r.get(17)?,
                })
            }) {
                pinned_cards = rows.flatten().collect();
            }
        }

        Some(DeletedItemSnapshot {
            item,
            html_content,
            rtf_content,
            raw_formats,
            ocr_layout_json,
            trashed_image: None,
            pinned_cards,
        })
    }

    fn move_managed_image_to_trash(&self, orig_path: &str) -> Option<(String, String)> {
        if !self.is_managed_image_path(orig_path) {
            return None;
        }
        let _ = std::fs::create_dir_all(&self.trash_dir);
        let seq = self
            .trash_seq
            .fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let base = Path::new(orig_path)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("img.png");
        let trash_path = self
            .trash_dir
            .join(format!("{}_{}_{}", Utc::now().timestamp_millis(), seq, base));
        if std::fs::rename(orig_path, &trash_path).is_ok() {
            return Some((orig_path.to_string(), trash_path.to_string_lossy().to_string()));
        }
        if std::fs::copy(orig_path, &trash_path).is_ok() {
            let _ = std::fs::remove_file(orig_path);
            return Some((orig_path.to_string(), trash_path.to_string_lossy().to_string()));
        }
        None
    }

    fn restore_trashed_image(orig_path: &str, trash_path: &str) -> bool {
        let orig = Path::new(orig_path);
        let trash = Path::new(trash_path);
        if orig.exists() {
            let _ = std::fs::remove_file(trash);
            return true;
        }
        if !trash.exists() {
            return false;
        }
        if let Some(parent) = orig.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if std::fs::rename(trash, orig).is_ok() {
            return true;
        }
        if std::fs::copy(trash, orig).is_ok() {
            let _ = std::fs::remove_file(trash);
            return true;
        }
        false
    }

    fn purge_batch_trash(batch: &[DeletedItemSnapshot]) {
        for snap in batch {
            if let Some((_, ref trash_path)) = snap.trashed_image {
                let _ = std::fs::remove_file(trash_path);
            }
        }
    }

    pub fn clear_undo_stack(&self) {
        if let Ok(mut stack) = self.undo_stack.lock() {
            for batch in stack.drain(..) {
                Self::purge_batch_trash(&batch);
            }
        }
    }

    fn prune_undo_stack_for_ids(&self, deleted_ids: &std::collections::HashSet<i64>) {
        if deleted_ids.is_empty() {
            return;
        }
        if let Ok(mut stack) = self.undo_stack.lock() {
            stack.retain_mut(|batch| {
                batch.retain(|snap| {
                    if deleted_ids.contains(&snap.item.id) {
                        if let Some((_, ref trash_path)) = snap.trashed_image {
                            let _ = std::fs::remove_file(trash_path);
                        }
                        false
                    } else {
                        true
                    }
                });
                !batch.is_empty()
            });
        }
    }

    fn push_undo_batch(&self, batch: Vec<DeletedItemSnapshot>) {
        if batch.is_empty() {
            return;
        }
        if let Ok(mut stack) = self.undo_stack.lock() {
            stack.push(batch);
            if stack.len() > 15 {
                let overflow = stack.len() - 15;
                for evicted in stack.drain(0..overflow) {
                    Self::purge_batch_trash(&evicted);
                }
            }
        }
    }

    pub fn delete_item(&self, id: i64) -> Result<Vec<i64>, String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let snapshot = self.snapshot_item_in_tx(&tx, id);
        let img_path: Option<String> = tx
            .query_row(
                "SELECT text_content FROM items WHERE id = ?1 AND content_type = 'image'",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .unwrap_or(None);

        let mut deleted_card_ids = Vec::new();
        {
            let mut stmt = tx
                .prepare("SELECT id FROM pinned_cards WHERE item_id = ?1")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![id], |r| r.get::<_, i64>(0))
                .map_err(|e| e.to_string())?;
            for cid in rows.flatten() {
                deleted_card_ids.push(cid);
            }
        }
        tx.execute("DELETE FROM pinned_cards WHERE item_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM items WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        let _ = tx.execute("DELETE FROM item_ocr_layouts WHERE item_id = ?1", params![id]);
        tx.commit().map_err(|e| e.to_string())?;
        drop(conn);
        crate::clipboard::reset_payload_signature();

        if let Some(mut snap) = snapshot {
            if snap.item.content_type == ContentType::Image {
                snap.trashed_image = self.move_managed_image_to_trash(&snap.item.text_content);
            } else if let Some(p) = img_path {
                self.remove_managed_image(&p);
            }
            self.push_undo_batch(vec![snap]);
        } else if let Some(p) = img_path {
            self.remove_managed_image(&p);
        }
        Ok(deleted_card_ids)
    }

    /// True only when `p` resolves to an existing file directly inside our images dir.
    pub fn is_managed_image_path(&self, p: &str) -> bool {
        if p.trim().is_empty() {
            return false;
        }
        let canon_dir = self
            .images_dir
            .canonicalize()
            .unwrap_or_else(|_| self.images_dir.clone());
        match Path::new(p).canonicalize() {
            Ok(c) => c.is_file() && c.parent().map(|pp| pp == canon_dir).unwrap_or(false),
            Err(_) => false,
        }
    }

    /// Delete an image file only if it is managed by LikePaste (never touches arbitrary paths).
    pub fn remove_managed_image(&self, p: &str) {
        if self.is_managed_image_path(p) {
            let _ = std::fs::remove_file(p);
        }
    }

    pub fn clear_unpinned(&self) -> Result<(), String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        // Same invariant as prune: keep favorites, pinboard items AND desktop-pinned cards.
        const KEEP: &str = "is_favorite = 0
                 AND id NOT IN (SELECT item_id FROM item_pinboards)
                 AND id NOT IN (SELECT item_id FROM pinned_cards WHERE item_id IS NOT NULL)";
        let paths: Vec<String> = {
            let mut stmt = conn
                .prepare(&format!(
                    "SELECT text_content FROM items WHERE content_type = 'image' AND {KEEP}"
                ))
                .map_err(|e| e.to_string())?;
            let v = stmt
                .query_map([], |r| r.get(0))
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            v
        };

        let tx = conn.transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "DELETE FROM item_ocr_layouts WHERE item_id IN (SELECT id FROM items WHERE is_favorite = 0
                 AND id NOT IN (SELECT item_id FROM item_pinboards)
                 AND id NOT IN (SELECT item_id FROM pinned_cards WHERE item_id IS NOT NULL))",
            [],
        )
        .map_err(|e| e.to_string())?;
        tx.execute(&format!("DELETE FROM items WHERE {KEEP}"), [])
            .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        drop(conn);
        crate::clipboard::reset_payload_signature();
        self.clear_undo_stack();

        for p in paths {
            self.remove_managed_image(&p);
        }
        Ok(())
    }

    pub fn list_pinboards(&self) -> Result<Vec<Pinboard>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT p.id, p.name, p.color, p.sort_order, COUNT(ip.item_id)
                 FROM pinboards p
                 LEFT JOIN item_pinboards ip ON p.id = ip.pinboard_id
                 GROUP BY p.id
                 ORDER BY p.sort_order ASC, p.id ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(Pinboard {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    color: row.get(2)?,
                    sort_order: row.get(3)?,
                    item_count: row.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn create_pinboard(&self, name: String, color: String) -> Result<Pinboard, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let max_order: i64 = conn
            .query_row("SELECT COALESCE(MAX(sort_order), 0) FROM pinboards", [], |r| r.get(0))
            .unwrap_or(0);
        conn.execute(
            "INSERT INTO pinboards (name, color, sort_order) VALUES (?1, ?2, ?3)",
            params![name, color, max_order + 1],
        )
        .map_err(|e| e.to_string())?;
        let id = conn.last_insert_rowid();
        Ok(Pinboard {
            id,
            name,
            color,
            sort_order: max_order + 1,
            item_count: 0,
        })
    }

    pub fn delete_pinboard(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM pinboards WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_pinboard(&self, id: i64, name: String, color: String) -> Result<Pinboard, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE pinboards SET name = ?1, color = ?2 WHERE id = ?3",
            params![name, color, id],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT p.id, p.name, p.color, p.sort_order, COUNT(ip.item_id)
             FROM pinboards p
             LEFT JOIN item_pinboards ip ON p.id = ip.pinboard_id
             WHERE p.id = ?1
             GROUP BY p.id",
            params![id],
            |row| {
                Ok(Pinboard {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    color: row.get(2)?,
                    sort_order: row.get(3)?,
                    item_count: row.get(4)?,
                })
            },
        )
        .map_err(|e| e.to_string())
    }

    pub fn reorder_pinboards(&self, ordered_ids: Vec<i64>) -> Result<(), String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        for (idx, id) in ordered_ids.iter().enumerate() {
            tx.execute(
                "UPDATE pinboards SET sort_order = ?1 WHERE id = ?2",
                params![idx as i64, id],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn assign_item_to_pinboard(&self, item_id: i64, pinboard_id: i64) -> Result<Vec<i64>, String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let exists: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM item_pinboards WHERE item_id = ?1 AND pinboard_id = ?2",
                params![item_id, pinboard_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists == 0 {
            tx.execute(
                "UPDATE item_pinboards SET sort_order = sort_order + 1 WHERE pinboard_id = ?1",
                params![pinboard_id],
            )
            .map_err(|e| e.to_string())?;
            tx.execute(
                "INSERT OR IGNORE INTO item_pinboards (item_id, pinboard_id, sort_order) VALUES (?1, ?2, 0)",
                params![item_id, pinboard_id],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Self::get_pinboard_ids_locked(&conn, item_id)
    }

    pub fn toggle_item_pinboard(&self, item_id: i64, pinboard_id: i64) -> Result<Vec<i64>, String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let exists: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM item_pinboards WHERE item_id = ?1 AND pinboard_id = ?2",
                params![item_id, pinboard_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists > 0 {
            tx.execute(
                "DELETE FROM item_pinboards WHERE item_id = ?1 AND pinboard_id = ?2",
                params![item_id, pinboard_id],
            )
            .map_err(|e| e.to_string())?;
        } else {
            tx.execute(
                "UPDATE item_pinboards SET sort_order = sort_order + 1 WHERE pinboard_id = ?1",
                params![pinboard_id],
            )
            .map_err(|e| e.to_string())?;
            tx.execute(
                "INSERT OR IGNORE INTO item_pinboards (item_id, pinboard_id, sort_order) VALUES (?1, ?2, 0)",
                params![item_id, pinboard_id],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Self::get_pinboard_ids_locked(&conn, item_id)
    }

    pub fn reorder_history_items(&self, ordered_item_ids: Vec<i64>) -> Result<(), String> {
        if ordered_item_ids.len() < 2 {
            return Ok(());
        }
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        let mut sort_values: Vec<i64> = Vec::with_capacity(ordered_item_ids.len());
        for id in &ordered_item_ids {
            if let Ok(val) = tx.query_row(
                "SELECT CASE WHEN sort_order > 0 THEN sort_order ELSE updated_at END FROM items WHERE id = ?1",
                params![id],
                |r| r.get::<_, i64>(0),
            ) {
                sort_values.push(val);
            }
        }
        if sort_values.len() != ordered_item_ids.len() {
            return Ok(());
        }

        // Sort descending and ensure strictly decreasing values within this slice
        sort_values.sort_unstable_by(|a, b| b.cmp(a));
        for i in 1..sort_values.len() {
            if sort_values[i] >= sort_values[i - 1] {
                sort_values[i] = sort_values[i - 1] - 1;
            }
        }

        for (id, new_sort) in ordered_item_ids.iter().zip(sort_values.iter()) {
            tx.execute(
                "UPDATE items SET sort_order = ?1 WHERE id = ?2",
                params![new_sort, id],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn reorder_pinboard_items(&self, pinboard_id: i64, ordered_item_ids: Vec<i64>) -> Result<(), String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        for (idx, item_id) in ordered_item_ids.iter().enumerate() {
            tx.execute(
                "UPDATE item_pinboards SET sort_order = ?1 WHERE pinboard_id = ?2 AND item_id = ?3",
                params![idx as i64, pinboard_id, item_id],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn settings_file_path(&self) -> PathBuf {
        self.settings_backup_path.clone()
    }

    fn write_settings_file_atomic(&self, json: &str) -> Result<(), String> {
        use std::io::Write;
        if let Some(parent) = self.settings_backup_path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let tmp_path = self.settings_backup_path.with_extension("json.tmp");
        let mut file = std::fs::File::create(&tmp_path).map_err(|e| e.to_string())?;
        file.write_all(json.as_bytes()).map_err(|e| e.to_string())?;
        let _ = file.sync_all();
        drop(file);
        std::fs::rename(&tmp_path, &self.settings_backup_path).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_settings(&self) -> AppSettings {
        // 1. Primary Source of Truth: standalone %APPDATA%/com.likepaste.app/settings.json
        if let Ok(file_raw) = std::fs::read_to_string(&self.settings_backup_path) {
            if let Some(parsed) = parse_settings_resilient(&file_raw) {
                return parsed;
            }
        }
        // 2. Fallback: SQLite kv_settings (migrate into settings.json automatically)
        if let Ok(conn) = self.conn.lock() {
            let raw: Option<String> = conn
                .query_row("SELECT value FROM kv_settings WHERE key = 'app_settings'", [], |r| {
                    r.get(0)
                })
                .optional()
                .unwrap_or(None);
            if let Some(ref s) = raw {
                if let Some(parsed) = parse_settings_resilient(s) {
                    if let Ok(pretty) = serde_json::to_string_pretty(&parsed) {
                        let _ = self.write_settings_file_atomic(&pretty);
                    }
                    return parsed;
                }
            }
        }
        AppSettings::default()
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let pretty = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
        // Write standalone settings.json atomically FIRST so upgrades/crashes never lose preferences
        self.write_settings_file_atomic(&pretty)?;
        let compact = serde_json::to_string(settings).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO kv_settings (key, value) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![compact],
        )
        .map_err(|e| e.to_string())?;
        let _ = conn.execute_batch("PRAGMA wal_checkpoint(PASSIVE);");
        Ok(())
    }

    fn get_pinboard_ids_locked(conn: &Connection, item_id: i64) -> Result<Vec<i64>, String> {
        let mut stmt = conn
            .prepare("SELECT pinboard_id FROM item_pinboards WHERE item_id = ?1")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![item_id], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    /// Batch-fetch pinboard_ids for a slice of items in a single SQL query (eliminates N+1).
    fn attach_pinboard_ids_batch(conn: &Connection, items: &mut [ClipboardItem]) -> Result<(), String> {
        if items.is_empty() {
            return Ok(());
        }
        let placeholders = vec!["?"; items.len()].join(",");
        let sql = format!(
            "SELECT item_id, pinboard_id FROM item_pinboards WHERE item_id IN ({placeholders})"
        );
        let bind_vals: Vec<rusqlite::types::Value> = items
            .iter()
            .map(|it| rusqlite::types::Value::Integer(it.id))
            .collect();
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(rusqlite::params_from_iter(bind_vals.iter()), |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))
            })
            .map_err(|e| e.to_string())?;
        let mut map: std::collections::HashMap<i64, Vec<i64>> = std::collections::HashMap::new();
        for r in rows {
            let (iid, pid) = r.map_err(|e| e.to_string())?;
            map.entry(iid).or_default().push(pid);
        }
        for it in items.iter_mut() {
            if let Some(pids) = map.remove(&it.id) {
                it.pinboard_ids = pids;
            }
        }
        Ok(())
    }

    pub fn get_item_by_id(&self, id: i64) -> Result<Option<ClipboardItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        Self::get_item_by_id_locked(&conn, id)
    }

    pub fn update_item_ocr_result(
        &self,
        id: i64,
        ocr_text: String,
        layout: Option<&crate::ocr::OcrLayout>,
    ) -> Result<ClipboardItem, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let clean = ocr_text.trim().to_string();
        let val = if clean.is_empty() { None } else { Some(clean) };

        if let Some(l) = layout {
            let layout_json = serde_json::to_string(l).map_err(|e| e.to_string())?;
            let now = chrono::Utc::now().timestamp_millis();
            conn.execute(
                "INSERT OR REPLACE INTO item_ocr_layouts (item_id, layout_json, ocr_version, updated_at) VALUES (?1, ?2, ?3, ?4)",
                params![id, layout_json, l.version as i64, now],
            )
            .map_err(|e| e.to_string())?;

            // Strip any legacy embedded `ocrLayout` out of metadata_json so list queries stay tiny
            let existing_meta: Option<String> = conn
                .query_row(
                    "SELECT metadata_json FROM items WHERE id = ?1",
                    params![id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?
                .flatten();
            if existing_meta
                .as_deref()
                .map(|s| s.contains("ocrLayout"))
                .unwrap_or(false)
            {
                let stripped = crate::ocr::strip_ocr_layout_from_metadata(existing_meta.as_deref());
                conn.execute(
                    "UPDATE items SET ocr_text = ?1, metadata_json = ?2 WHERE id = ?3",
                    params![val, stripped, id],
                )
                .map_err(|e| e.to_string())?;
            } else {
                conn.execute(
                    "UPDATE items SET ocr_text = ?1 WHERE id = ?2",
                    params![val, id],
                )
                .map_err(|e| e.to_string())?;
            }
        } else {
            conn.execute(
                "UPDATE items SET ocr_text = ?1 WHERE id = ?2",
                params![val, id],
            )
            .map_err(|e| e.to_string())?;
        }
        Self::get_item_by_id_locked(&conn, id)?.ok_or_else(|| "Item not found".to_string())
    }

    pub fn get_item_ocr_layout(&self, id: i64) -> Result<Option<crate::ocr::OcrLayout>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let row: Option<(String, i64)> = conn
            .query_row(
                "SELECT layout_json, ocr_version FROM item_ocr_layouts WHERE item_id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some((json_str, ver)) = row {
            if let Ok(mut layout) = serde_json::from_str::<crate::ocr::OcrLayout>(&json_str) {
                if layout.version == 0 && ver > 0 {
                    layout.version = ver as u32;
                }
                return Ok(Some(layout));
            }
        }

        // Transparent lazy migration from legacy metadata_json.ocrLayout
        let existing_meta: Option<String> = conn
            .query_row(
                "SELECT metadata_json FROM items WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .flatten();
        if let Some(legacy_layout) = crate::ocr::extract_legacy_ocr_layout(existing_meta.as_deref())
        {
            if let Ok(layout_json) = serde_json::to_string(&legacy_layout) {
                let now = chrono::Utc::now().timestamp_millis();
                let _ = conn.execute(
                    "INSERT OR REPLACE INTO item_ocr_layouts (item_id, layout_json, ocr_version, updated_at) VALUES (?1, ?2, ?3, ?4)",
                    params![id, layout_json, legacy_layout.version as i64, now],
                );
            }
            let stripped = crate::ocr::strip_ocr_layout_from_metadata(existing_meta.as_deref());
            let _ = conn.execute(
                "UPDATE items SET metadata_json = ?1 WHERE id = ?2",
                params![stripped, id],
            );
            return Ok(Some(legacy_layout));
        }

        Ok(None)
    }

    pub fn toggle_item_favorite(&self, id: i64) -> Result<ClipboardItem, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE items SET is_favorite = CASE WHEN is_favorite = 0 THEN 1 ELSE 0 END WHERE id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;
        Self::get_item_by_id_locked(&conn, id)?.ok_or_else(|| "Item not found".to_string())
    }

    pub fn set_item_sensitive(
        &self,
        id: i64,
        is_sensitive: bool,
        expires_at: Option<i64>,
    ) -> Result<ClipboardItem, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE items SET is_sensitive = ?1, expires_at = ?2 WHERE id = ?3",
            params![if is_sensitive { 1i64 } else { 0i64 }, expires_at, id],
        )
        .map_err(|e| e.to_string())?;
        Self::get_item_by_id_locked(&conn, id)?.ok_or_else(|| "Item not found".to_string())
    }

    pub fn delete_items_batch(&self, ids: Vec<i64>) -> Result<(usize, Vec<i64>), String> {
        if ids.is_empty() {
            return Ok((0, Vec::new()));
        }
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut img_paths = Vec::new();
        let mut deleted_card_ids = Vec::new();
        let mut snapshots = Vec::new();
        let mut deleted = 0usize;
        for id in ids {
            if let Some(snap) = self.snapshot_item_in_tx(&tx, id) {
                snapshots.push(snap);
            }
            let img: Option<String> = tx
                .query_row(
                    "SELECT text_content FROM items WHERE id = ?1 AND content_type = 'image'",
                    params![id],
                    |r| r.get::<_, String>(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            {
                let mut stmt = tx
                    .prepare("SELECT id FROM pinned_cards WHERE item_id = ?1")
                    .map_err(|e| e.to_string())?;
                let rows = stmt
                    .query_map(params![id], |r| r.get::<_, i64>(0))
                    .map_err(|e| e.to_string())?;
                for cid in rows.flatten() {
                    deleted_card_ids.push(cid);
                }
            }
            tx.execute("DELETE FROM pinned_cards WHERE item_id = ?1", params![id])
                .map_err(|e| e.to_string())?;
            // Any failure aborts the whole transaction (tx drop = rollback) before files are touched.
            deleted += tx
                .execute("DELETE FROM items WHERE id = ?1", params![id])
                .map_err(|e| e.to_string())?;
            let _ = tx.execute("DELETE FROM item_ocr_layouts WHERE item_id = ?1", params![id]);
            if let Some(p) = img {
                img_paths.push(p);
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        drop(conn);
        crate::clipboard::reset_payload_signature();
        let mut trashed_paths = std::collections::HashSet::new();
        for snap in snapshots.iter_mut() {
            if snap.item.content_type == ContentType::Image {
                if let Some((orig, trash)) = self.move_managed_image_to_trash(&snap.item.text_content) {
                    trashed_paths.insert(orig.clone());
                    snap.trashed_image = Some((orig, trash));
                }
            }
        }
        for p in img_paths {
            if !trashed_paths.contains(&p) {
                self.remove_managed_image(&p);
            }
        }
        self.push_undo_batch(snapshots);
        Ok((deleted, deleted_card_ids))
    }

    pub fn undo_last_delete(&self) -> Result<(Vec<ClipboardItem>, Vec<crate::models::PinnedCard>), String> {
        let mut batch = {
            let mut stack = self.undo_stack.lock().map_err(|e| e.to_string())?;
            let Some(b) = stack.pop() else {
                return Ok((Vec::new(), Vec::new()));
            };
            b
        };

        let now = Utc::now().timestamp_millis();
        // Restore trashed image files to disk before acquiring the SQLite lock.
        for snap in &batch {
            let expired = snap
                .item
                .expires_at
                .map(|exp| exp <= now)
                .unwrap_or(false);
            if expired {
                if let Some((_, ref trash)) = snap.trashed_image {
                    let _ = std::fs::remove_file(trash);
                }
                continue;
            }
            if let Some((ref orig, ref trash)) = snap.trashed_image {
                Self::restore_trashed_image(orig, trash);
            }
        }

        let db_res: Result<(Vec<ClipboardItem>, Vec<crate::models::PinnedCard>), String> = (|| {
            let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
            let tx = conn.transaction().map_err(|e| e.to_string())?;
            let mut restored = Vec::new();
            let mut restored_cards = Vec::new();
            let mut old_to_new_id: std::collections::HashMap<i64, i64> = std::collections::HashMap::new();
            let mut pending_cards: Vec<(i64, crate::models::PinnedCard)> = Vec::new();

            // Pass 1: restore items and record old_id -> new_id mapping
            for snap in &batch {
                let old_id = snap.item.id;
                let mut item = snap.item.clone();
                if item.expires_at.map(|exp| exp <= now).unwrap_or(false) {
                    continue;
                }
                if item.content_type == ContentType::Image
                    && self.is_managed_image_path(&item.text_content)
                    && !Path::new(&item.text_content).exists()
                {
                    continue;
                }
                let existing_id: Option<i64> = tx
                    .query_row(
                        "SELECT id FROM items WHERE content_hash = ?1",
                        params![item.content_hash],
                        |r| r.get(0),
                    )
                    .optional()
                    .map_err(|e| e.to_string())?;

                let new_id = if let Some(eid) = existing_id {
                    eid
                } else {
                    tx.execute(
                        "INSERT INTO items (
                            content_type, text_content, alias, ocr_text, preview_title, metadata_json,
                            source_app, source_color, source_icon, char_count, content_hash,
                            is_favorite, is_sensitive, has_rich_snapshot, expires_at,
                            html_content, rtf_content, created_at, updated_at, sort_order
                         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)",
                        params![
                            item.content_type.as_str(),
                            item.text_content,
                            item.alias,
                            item.ocr_text,
                            item.preview_title,
                            item.metadata_json,
                            item.source_app,
                            item.source_color,
                            item.source_icon,
                            item.char_count as i64,
                            item.content_hash,
                            if item.is_favorite { 1i64 } else { 0i64 },
                            if item.is_sensitive { 1i64 } else { 0i64 },
                            if item.has_rich_snapshot { 1i64 } else { 0i64 },
                            item.expires_at,
                            snap.html_content,
                            snap.rtf_content,
                            item.created_at,
                            item.updated_at,
                            item.sort_order,
                        ],
                    )
                    .map_err(|e| e.to_string())?;
                    tx.last_insert_rowid()
                };

                old_to_new_id.insert(old_id, new_id);
                item.id = new_id;
                for &pid in &item.pinboard_ids {
                    let _ = tx.execute(
                        "INSERT OR IGNORE INTO item_pinboards (item_id, pinboard_id) VALUES (?1, ?2)",
                        params![new_id, pid],
                    );
                }
                for (fmt, data) in &snap.raw_formats {
                    let _ = tx.execute(
                        "INSERT OR REPLACE INTO item_formats (item_id, format_name, data) VALUES (?1, ?2, ?3)",
                        params![new_id, fmt, data],
                    );
                }
                if let Some(ref layout_json) = snap.ocr_layout_json {
                    let _ = tx.execute(
                        "INSERT OR REPLACE INTO item_ocr_layouts (item_id, layout_json, ocr_version, updated_at) VALUES (?1, ?2, ?3, ?4)",
                        params![new_id, layout_json, crate::ocr::CURRENT_OCR_VERSION, item.updated_at],
                    );
                }
                for card_snap in &snap.pinned_cards {
                    pending_cards.push((new_id, card_snap.clone()));
                }
                restored.push(item);
            }

            // Pass 2: restore pinned_cards with remapped extra_item_ids; fail transaction on error
            let mut inserted_card_ids: std::collections::HashSet<i64> =
                std::collections::HashSet::new();
            for (new_primary_id, card_snap) in pending_cards {
                let remapped_extras: Vec<i64> = card_snap
                    .extra_item_ids
                    .iter()
                    .map(|eid| old_to_new_id.get(eid).copied().unwrap_or(*eid))
                    .collect();
                let extra_json = if remapped_extras.is_empty() {
                    None
                } else {
                    Some(serde_json::to_string(&remapped_extras).map_err(|e| e.to_string())?)
                };
                tx.execute(
                    "INSERT INTO pinned_cards (
                        item_id, kind, x, y, w, h, capsule_w, capsule_h, opacity,
                        form, dock_edge, always_on_top, title, color, extra_item_ids,
                        created_at, updated_at
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
                    params![
                        new_primary_id,
                        card_snap.kind,
                        card_snap.x,
                        card_snap.y,
                        card_snap.w,
                        card_snap.h,
                        card_snap.capsule_w,
                        card_snap.capsule_h,
                        card_snap.opacity,
                        card_snap.form,
                        card_snap.dock_edge,
                        if card_snap.always_on_top { 1i64 } else { 0i64 },
                        card_snap.title,
                        card_snap.color,
                        extra_json,
                        card_snap.created_at,
                        card_snap.updated_at,
                    ],
                )
                .map_err(|e| format!("恢复桌面贴卡失败: {e}"))?;
                let new_card_id = tx.last_insert_rowid();
                inserted_card_ids.insert(new_card_id);
                let mut restored_card = card_snap;
                restored_card.id = new_card_id;
                restored_card.item_id = Some(new_primary_id);
                restored_card.extra_item_ids = remapped_extras;
                restored_cards.push(restored_card);
            }

            // Pass 3: remap extra_item_ids on any live multi-image cards referencing restored items
            if !old_to_new_id.is_empty() {
                let live_updates: Vec<(i64, Vec<i64>)> = {
                    let mut stmt = tx
                        .prepare(
                            "SELECT id, extra_item_ids FROM pinned_cards
                             WHERE extra_item_ids IS NOT NULL AND extra_item_ids != ''",
                        )
                        .map_err(|e| e.to_string())?;
                    let rows = stmt
                        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                        .map_err(|e| e.to_string())?;
                    let mut updates = Vec::new();
                    for row in rows.flatten() {
                        let (cid, raw) = row;
                        if inserted_card_ids.contains(&cid) {
                            continue;
                        }
                        let parsed = Self::parse_extra_ids(Some(raw));
                        if parsed.iter().any(|eid| old_to_new_id.contains_key(eid)) {
                            let remapped: Vec<i64> = parsed
                                .into_iter()
                                .map(|eid| old_to_new_id.get(&eid).copied().unwrap_or(eid))
                                .collect();
                            updates.push((cid, remapped));
                        }
                    }
                    updates
                };
                for (cid, remapped) in live_updates {
                    let extra_json =
                        serde_json::to_string(&remapped).map_err(|e| e.to_string())?;
                    tx.execute(
                        "UPDATE pinned_cards SET extra_item_ids = ?1 WHERE id = ?2",
                        params![extra_json, cid],
                    )
                    .map_err(|e| format!("更新多图贴卡关联失败: {e}"))?;
                }
            }

            tx.commit().map_err(|e| e.to_string())?;
            Ok((restored, restored_cards))
        })();

        match db_res {
            Ok(restored) => Ok(restored),
            Err(err) => {
                for snap in batch.iter_mut() {
                    if let Some((ref orig, ref mut trash)) = snap.trashed_image {
                        if Path::new(orig).exists() && !Path::new(trash).exists() {
                            if let Some((_, new_trash)) = self.move_managed_image_to_trash(orig) {
                                *trash = new_trash;
                            }
                        }
                    }
                }
                if let Ok(mut stack) = self.undo_stack.lock() {
                    stack.push(batch);
                }
                Err(err)
            }
        }
    }

    pub fn assign_items_to_pinboard_batch(
        &self,
        item_ids: Vec<i64>,
        pinboard_id: i64,
    ) -> Result<usize, String> {
        if item_ids.is_empty() {
            return Ok(0);
        }
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut to_add: Vec<i64> = Vec::new();
        for id in item_ids {
            let exists: i64 = tx
                .query_row(
                    "SELECT COUNT(*) FROM item_pinboards WHERE item_id = ?1 AND pinboard_id = ?2",
                    params![id, pinboard_id],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if exists == 0 && !to_add.contains(&id) {
                to_add.push(id);
            }
        }
        if to_add.is_empty() {
            return Ok(0);
        }
        tx.execute(
            "UPDATE item_pinboards SET sort_order = sort_order + ?1 WHERE pinboard_id = ?2",
            params![to_add.len() as i64, pinboard_id],
        )
        .map_err(|e| e.to_string())?;
        let mut added = 0usize;
        for (idx, id) in to_add.into_iter().enumerate() {
            if let Ok(n) = tx.execute(
                "INSERT OR IGNORE INTO item_pinboards (item_id, pinboard_id, sort_order) VALUES (?1, ?2, ?3)",
                params![id, pinboard_id, idx as i64],
            ) {
                if n > 0 {
                    added += 1;
                }
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(added)
    }

    pub fn cleanup_old_history(&self, retention_days: u32) -> Result<usize, String> {
        if retention_days == 0 {
            return Ok(0);
        }
        let cutoff = Utc::now().timestamp_millis() - (retention_days as i64) * 86_400_000;
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let old_rows: Vec<(i64, String, String)> = {
            let mut stmt = conn
                .prepare(
                    "SELECT i.id, i.content_type, i.text_content FROM items i
                     LEFT JOIN item_pinboards ip ON i.id = ip.item_id
                     LEFT JOIN pinned_cards pc ON i.id = pc.item_id
                     WHERE ip.item_id IS NULL AND pc.item_id IS NULL
                       AND i.is_favorite = 0 AND i.updated_at < ?1",
                )
                .map_err(|e| e.to_string())?;
            let v = stmt
                .query_map(params![cutoff], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            v
        };

        if old_rows.is_empty() {
            return Ok(0);
        }
        let count = old_rows.len();
        let mut img_paths = Vec::new();
        let mut deleted_ids = std::collections::HashSet::with_capacity(count);
        {
            let tx = conn.transaction().map_err(|e| e.to_string())?;
            for (id, ctype, path) in old_rows {
                tx.execute("DELETE FROM items WHERE id = ?1", params![id])
                    .map_err(|e| e.to_string())?;
                let _ = tx.execute("DELETE FROM item_ocr_layouts WHERE item_id = ?1", params![id]);
                deleted_ids.insert(id);
                if ctype == "image" {
                    img_paths.push(path);
                }
            }
            tx.commit().map_err(|e| e.to_string())?;
        }
        let _ = conn.execute_batch("PRAGMA optimize;");
        drop(conn);
        crate::clipboard::reset_payload_signature();
        self.prune_undo_stack_for_ids(&deleted_ids);
        for path in img_paths {
            self.remove_managed_image(&path);
        }
        Ok(count)
    }

    pub fn get_storage_info(&self, db_path: &Path) -> StorageInfo {
        let db_size_bytes = std::fs::metadata(db_path).map(|m| m.len()).unwrap_or(0);
        let mut images_size_bytes = 0u64;
        let mut image_count = 0usize;
        if let Ok(entries) = std::fs::read_dir(&self.images_dir) {
            for entry in entries.flatten() {
                if let Ok(meta) = entry.metadata() {
                    if meta.is_file() {
                        images_size_bytes += meta.len();
                        image_count += 1;
                    }
                }
            }
        }
        StorageInfo {
            db_size_bytes,
            images_size_bytes,
            image_count,
        }
    }

    pub fn get_scratchpad_content(&self) -> String {
        let Ok(conn) = self.conn.lock() else {
            return String::new();
        };
        conn.query_row(
            "SELECT value FROM kv_settings WHERE key = 'scratchpad_content'",
            [],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .unwrap_or(None)
        .unwrap_or_default()
    }

    pub fn save_scratchpad_content(&self, content: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO kv_settings (key, value) VALUES ('scratchpad_content', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![content],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn purge_expired_items(&self) -> Result<usize, String> {
        let now = Utc::now().timestamp_millis();
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT i.id, i.content_type, i.text_content FROM items i
                 LEFT JOIN pinned_cards pc ON i.id = pc.item_id
                 WHERE i.expires_at IS NOT NULL AND i.expires_at <= ?1 AND pc.item_id IS NULL",
            )
            .map_err(|e| e.to_string())?;
        let expired: Vec<(i64, String, String)> = stmt
            .query_map(params![now], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        drop(stmt);

        if expired.is_empty() {
            return Ok(0);
        }
        let count = expired.len();
        let mut img_paths = Vec::new();
        let mut deleted_ids = std::collections::HashSet::with_capacity(count);
        let _ = conn.execute("BEGIN IMMEDIATE", []);
        let mut ok = true;
        for (id, ctype, path) in expired {
            if conn.execute("DELETE FROM items WHERE id = ?1", params![id]).is_err() {
                ok = false;
                break;
            }
            let _ = conn.execute("DELETE FROM item_ocr_layouts WHERE item_id = ?1", params![id]);
            deleted_ids.insert(id);
            if ctype == "image" {
                img_paths.push(path);
            }
        }
        if ok && conn.execute("COMMIT", []).is_ok() {
            drop(conn);
            crate::clipboard::reset_payload_signature();
            self.prune_undo_stack_for_ids(&deleted_ids);
            for path in img_paths {
                self.remove_managed_image(&path);
            }
            Ok(count)
        } else {
            let _ = conn.execute("ROLLBACK", []);
            Err("清理过期条目失败".to_string())
        }
    }

    pub fn get_clipboard_stats(&self) -> Result<ClipboardStats, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now_local = Local::now();
        let today_start = Local
            .from_local_datetime(&now_local.date_naive().and_hms_opt(0, 0, 0).unwrap())
            .single()
            .map(|dt| dt.timestamp_millis())
            .unwrap_or(0);
        let week_start = (now_local - Duration::days(6))
            .date_naive()
            .and_hms_opt(0, 0, 0)
            .and_then(|dt| Local.from_local_datetime(&dt).single())
            .map(|dt| dt.timestamp_millis())
            .unwrap_or(0);

        // Single-pass summary aggregate (replaces 6 separate full-table scans)
        let (total_items, today_items, week_items, favorite_items, sensitive_items, total_chars): (
            i64, i64, i64, i64, i64, i64,
        ) = conn
            .query_row(
                "SELECT
                    COUNT(*),
                    COALESCE(SUM(CASE WHEN updated_at >= ?1 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN updated_at >= ?2 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN is_favorite = 1 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN is_sensitive = 1 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(char_count), 0)
                 FROM items",
                params![today_start, week_start],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                    ))
                },
            )
            .unwrap_or((0, 0, 0, 0, 0, 0));
        let pinned_items: i64 = conn
            .query_row(
                "SELECT COUNT(DISTINCT item_id) FROM item_pinboards",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);

        let mut type_stmt = conn
            .prepare("SELECT content_type, COUNT(*) as cnt FROM items GROUP BY content_type ORDER BY cnt DESC")
            .map_err(|e| e.to_string())?;
        let by_type: Vec<TypeStat> = type_stmt
            .query_map([], |r| {
                Ok(TypeStat {
                    content_type: r.get(0)?,
                    count: r.get(1)?,
                })
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        drop(type_stmt);

        let mut app_stmt = conn
            .prepare(
                "SELECT source_app, MAX(source_color), COUNT(*) as cnt
                 FROM items
                 GROUP BY source_app
                 ORDER BY cnt DESC
                 LIMIT 6",
            )
            .map_err(|e| e.to_string())?;
        let top_apps: Vec<AppStat> = app_stmt
            .query_map([], |r| {
                Ok(AppStat {
                    source_app: r.get(0)?,
                    source_color: r.get(1)?,
                    count: r.get(2)?,
                })
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        drop(app_stmt);

        // Single indexed range scan for last 7 days (replaces 7 sequential COUNT queries)
        let mut day_buckets: Vec<(i64, i64, String, i64)> = Vec::with_capacity(7);
        for offset in (0..7).rev() {
            let day_date = (now_local - Duration::days(offset)).date_naive();
            let start_ms = Local
                .from_local_datetime(&day_date.and_hms_opt(0, 0, 0).unwrap())
                .single()
                .map(|dt| dt.timestamp_millis())
                .unwrap_or(0);
            day_buckets.push((start_ms, start_ms + 86_400_000, day_date.format("%m/%d").to_string(), 0));
        }
        if let Ok(mut day_stmt) =
            conn.prepare("SELECT updated_at FROM items WHERE updated_at >= ?1")
        {
            if let Ok(ts_rows) = day_stmt.query_map(params![week_start], |r| r.get::<_, i64>(0)) {
                for ts in ts_rows.flatten() {
                    for bucket in &mut day_buckets {
                        if ts >= bucket.0 && ts < bucket.1 {
                            bucket.3 += 1;
                            break;
                        }
                    }
                }
            }
        }
        let daily_last_7_days: Vec<DailyStat> = day_buckets
            .into_iter()
            .map(|(_, _, date, count)| DailyStat { date, count })
            .collect();

        Ok(ClipboardStats {
            total_items,
            today_items,
            week_items,
            favorite_items,
            pinned_items,
            sensitive_items,
            total_chars,
            by_type,
            top_apps,
            daily_last_7_days,
        })
    }

    pub fn normalize_existing_ocr_texts(&self) -> Result<usize, String> {
        let rows: Vec<(i64, String)> = {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            let mut stmt = conn
                .prepare("SELECT id, ocr_text FROM items WHERE ocr_text IS NOT NULL AND ocr_text LIKE '% %'")
                .map_err(|e| e.to_string())?;
            let iter = stmt
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                .map_err(|e| e.to_string())?;
            iter.filter_map(Result::ok).collect()
        };

        let mut updated = 0usize;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        for (id, raw) in rows {
            let cleaned = crate::ocr::normalize_ocr_text(&raw);
            if cleaned != raw {
                if conn
                    .execute("UPDATE items SET ocr_text = ?1 WHERE id = ?2", params![cleaned, id])
                    .is_ok()
                {
                    updated += 1;
                }
            }
        }
        Ok(updated)
    }

    pub fn update_item_metadata_json(
        &self,
        id: i64,
        metadata_json: String,
    ) -> Result<ClipboardItem, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE items SET metadata_json = ?1 WHERE id = ?2",
            params![metadata_json, id],
        )
        .map_err(|e| e.to_string())?;
        Self::get_item_by_id_locked(&conn, id)?.ok_or_else(|| "Item not found".to_string())
    }

    pub fn list_images_missing_analysis(&self, limit: usize) -> Result<Vec<(i64, String, Option<String>)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, text_content, metadata_json FROM items
                 WHERE content_type = 'image'
                   AND (metadata_json IS NULL OR metadata_json NOT LIKE '%\"dhash\"%')
                 ORDER BY updated_at DESC LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![limit as i64], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?))
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn find_similar_images(
        &self,
        target_id: i64,
        max_distance: u32,
        limit: usize,
    ) -> Result<Vec<ClipboardItem>, String> {
        // Fetch all image items first (outside heavy file I/O while holding lock briefly)
        let all_images: Vec<ClipboardItem> = {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            let now = Utc::now().timestamp_millis();
            let mut stmt = conn
                .prepare(
                    "SELECT id, content_type, text_content, alias, ocr_text, preview_title, metadata_json,
                            source_app, source_color, source_icon, char_count, content_hash,
                            is_favorite, is_sensitive, has_rich_snapshot, expires_at, created_at, updated_at
                     FROM items
                     WHERE content_type = 'image' AND (expires_at IS NULL OR expires_at > ?1)
                     ORDER BY updated_at DESC LIMIT 400",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![now], |row| {
                    Ok(ClipboardItem {
                        id: row.get(0)?,
                        content_type: ContentType::from_str(&row.get::<_, String>(1)?),
                        text_content: row.get(2)?,
                        alias: row.get(3)?,
                        ocr_text: row.get(4)?,
                        preview_title: row.get(5)?,
                        metadata_json: row.get(6)?,
                        source_app: row.get(7)?,
                        source_color: row.get(8)?,
                        source_icon: row.get(9)?,
                        char_count: row.get::<_, i64>(10)? as usize,
                        content_hash: row.get(11)?,
                        is_favorite: row.get::<_, i64>(12).unwrap_or(0) != 0,
                        is_sensitive: row.get::<_, i64>(13).unwrap_or(0) != 0,
                        has_rich_snapshot: row.get::<_, i64>(14).unwrap_or(0) != 0,
                        expires_at: row.get(15)?,
                        created_at: row.get(16)?,
                        updated_at: row.get(17)?,
                        sort_order: 0,
                        pinboard_ids: vec![],
                    })
                })
                .map_err(|e| e.to_string())?;
            let mut list = Vec::new();
            for r in rows {
                let mut item = r.map_err(|e| e.to_string())?;
                item.pinboard_ids = Self::get_pinboard_ids_locked(&conn, item.id)?;
                list.push(item);
            }
            list
        };

        let mut target_hash: Option<String> = None;
        let mut candidates: Vec<(ClipboardItem, String)> = Vec::new();

        for mut it in all_images {
            let hash = if let Some(h) =
                crate::image_meta::extract_dhash_from_metadata(it.metadata_json.as_deref())
            {
                h
            } else if let Some(analysis) =
                crate::image_meta::analyze_image_file(std::path::Path::new(&it.text_content))
            {
                let merged = crate::image_meta::merge_analysis_into_metadata(
                    it.metadata_json.as_deref(),
                    &analysis,
                );
                let _ = self.update_item_metadata_json(it.id, merged.clone());
                it.metadata_json = Some(merged);
                analysis.dhash
            } else {
                continue;
            };

            if it.id == target_id {
                target_hash = Some(hash.clone());
            }
            candidates.push((it, hash));
        }

        let Some(ref t_hash) = target_hash else {
            return Ok(Vec::new());
        };

        let mut scored: Vec<(u32, ClipboardItem)> = Vec::new();
        for (it, h) in candidates {
            if let Some(dist) = crate::image_meta::hamming_distance_hex(t_hash, &h) {
                if it.id == target_id || dist <= max_distance {
                    scored.push((if it.id == target_id { 0 } else { dist + 1 }, it));
                }
            }
        }
        scored.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| b.1.updated_at.cmp(&a.1.updated_at)));
        Ok(scored.into_iter().take(limit).map(|(_, it)| it).collect())
    }

    fn get_item_by_id_locked(conn: &Connection, id: i64) -> Result<Option<ClipboardItem>, String> {
        let item = conn
            .query_row(
                "SELECT id, content_type, text_content, alias, ocr_text, preview_title, metadata_json,
                        source_app, source_color, source_icon, char_count, content_hash,
                        is_favorite, is_sensitive, has_rich_snapshot, expires_at, created_at, updated_at, sort_order
                 FROM items WHERE id = ?1",
                params![id],
                |row| {
                    Ok(ClipboardItem {
                        id: row.get(0)?,
                        content_type: ContentType::from_str(&row.get::<_, String>(1)?),
                        text_content: row.get(2)?,
                        alias: row.get(3)?,
                        ocr_text: row.get(4)?,
                        preview_title: row.get(5)?,
                        metadata_json: row.get(6)?,
                        source_app: row.get(7)?,
                        source_color: row.get(8)?,
                        source_icon: row.get(9)?,
                        char_count: row.get::<_, i64>(10)? as usize,
                        content_hash: row.get(11)?,
                        is_favorite: row.get::<_, i64>(12).unwrap_or(0) != 0,
                        is_sensitive: row.get::<_, i64>(13).unwrap_or(0) != 0,
                        has_rich_snapshot: row.get::<_, i64>(14).unwrap_or(0) != 0,
                        expires_at: row.get(15)?,
                        created_at: row.get(16)?,
                        updated_at: row.get(17)?,
                        sort_order: row.get::<_, i64>(18).unwrap_or(0),
                        pinboard_ids: vec![],
                    })
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some(mut it) = item {
            it.pinboard_ids = Self::get_pinboard_ids_locked(conn, it.id)?;
            Ok(Some(it))
        } else {
            Ok(None)
        }
    }

    // --- v1.8.0: Raw Format Snapshot Storage ---

    pub fn save_item_formats(
        &self,
        item_id: i64,
        formats: &[(String, Vec<u8>)],
    ) -> Result<(), String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM item_formats WHERE item_id = ?1", params![item_id])
            .map_err(|e| e.to_string())?;
        for (name, bytes) in formats {
            tx.execute(
                "INSERT OR REPLACE INTO item_formats (item_id, format_name, data) VALUES (?1, ?2, ?3)",
                params![item_id, name, bytes],
            )
            .map_err(|e| e.to_string())?;
        }
        let flag = if formats.is_empty() { 0 } else { 1 };
        tx.execute(
            "UPDATE items SET has_rich_snapshot = ?1 WHERE id = ?2",
            params![flag, item_id],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_item_formats(&self, item_id: i64) -> Result<Vec<(String, Vec<u8>)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT format_name, data FROM item_formats WHERE item_id = ?1")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![item_id], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, Vec<u8>>(1)?))
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    // --- v1.8.0: Full Backup Export / Import ---

    pub fn import_backup_json(
        &self,
        json_str: &str,
        mode: &str,
    ) -> Result<crate::models::BackupImportResult, String> {
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct BackupPinboard {
            name: String,
            color: String,
            #[serde(default)]
            sort_order: i64,
        }
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct BackupItem {
            content_type: String,
            text_content: String,
            alias: Option<String>,
            ocr_text: Option<String>,
            preview_title: Option<String>,
            metadata_json: Option<String>,
            source_app: String,
            source_color: String,
            #[serde(default)]
            char_count: usize,
            content_hash: String,
            #[serde(default)]
            is_favorite: bool,
            #[serde(default)]
            is_sensitive: bool,
            expires_at: Option<i64>,
            created_at: i64,
            updated_at: i64,
            #[serde(default)]
            pinboard_names: Vec<String>,
            image_base64: Option<String>,
            image_ext: Option<String>,
        }
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct BackupArchive {
            #[serde(default)]
            settings: Option<AppSettings>,
            #[serde(default)]
            pinboards: Vec<BackupPinboard>,
            #[serde(default)]
            items: Vec<BackupItem>,
        }

        let archive: BackupArchive =
            serde_json::from_str(json_str).map_err(|e| format!("备份文件格式无效: {e}"))?;

        let replace_mode = mode == "replace";
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;

        // Old managed images that may become orphaned in replace mode (removed after commit).
        let mut old_image_paths: Vec<String> = Vec::new();
        if replace_mode {
            if let Some(data_dir) = self.settings_backup_path.parent() {
                let auto_dir = data_dir.join("auto_backups");
                std::fs::create_dir_all(&auto_dir)
                    .map_err(|e| format!("创建覆盖前自动备份目录失败: {e}"))?;
                let stamp = Local::now().format("%Y%m%d_%H%M%S_%3f");
                let snap_path = auto_dir.join(format!("pre_replace_{stamp}.db"));
                let snap_str = snap_path.to_string_lossy().to_string();
                conn.execute("VACUUM INTO ?1", params![snap_str])
                    .map_err(|e| format!("覆盖前自动快照失败: {e}"))?;

                if let Ok(entries) = std::fs::read_dir(&auto_dir) {
                    let mut snaps: Vec<(String, PathBuf)> = entries
                        .filter_map(Result::ok)
                        .filter_map(|e| {
                            let name = e.file_name().to_string_lossy().to_string();
                            if name.starts_with("pre_replace_") && name.ends_with(".db") {
                                Some((name, e.path()))
                            } else {
                                None
                            }
                        })
                        .collect();
                    snaps.sort_by(|a, b| b.0.cmp(&a.0));
                    for (_, old_path) in snaps.into_iter().skip(5) {
                        let _ = std::fs::remove_file(old_path);
                    }
                }
            }

            let mut stmt = conn
                .prepare("SELECT text_content FROM items WHERE content_type = 'image'")
                .map_err(|e| e.to_string())?;
            old_image_paths = stmt
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
        }

        let tx = conn.transaction().map_err(|e| e.to_string())?;

        if replace_mode {
            tx.execute("DELETE FROM item_formats", [])
                .map_err(|e| e.to_string())?;
            tx.execute("DELETE FROM item_pinboards", [])
                .map_err(|e| e.to_string())?;
            let _ = tx.execute("DELETE FROM item_ocr_layouts", []);
            // Desktop cards bound to wiped items would become permanent blank windows.
            let _ = tx.execute("DELETE FROM pinned_cards WHERE item_id IS NOT NULL", []);
            tx.execute("DELETE FROM items", [])
                .map_err(|e| e.to_string())?;
            tx.execute("DELETE FROM pinboards", [])
                .map_err(|e| e.to_string())?;
        }

        let imported_settings = if replace_mode {
            archive.settings.clone()
        } else {
            None
        };
        if let Some(ref s) = imported_settings {
            let s_json = serde_json::to_string(s).map_err(|e| e.to_string())?;
            tx.execute(
                "INSERT INTO kv_settings (key, value) VALUES ('app_settings', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![s_json],
            )
            .map_err(|e| e.to_string())?;
        }

        // Map existing pinboards by name
        let mut name_to_pid: std::collections::HashMap<String, i64> =
            std::collections::HashMap::new();
        {
            let mut stmt = tx
                .prepare("SELECT id, name FROM pinboards")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                .map_err(|e| e.to_string())?;
            for r in rows {
                let (id, name) = r.map_err(|e| e.to_string())?;
                name_to_pid.insert(name, id);
            }
        }

        let mut imported_pinboards = 0usize;
        for pb in archive.pinboards {
            if !name_to_pid.contains_key(&pb.name) {
                tx.execute(
                    "INSERT INTO pinboards (name, color, sort_order) VALUES (?1, ?2, ?3)",
                    params![pb.name, pb.color, pb.sort_order],
                )
                .map_err(|e| e.to_string())?;
                let id = tx.last_insert_rowid();
                name_to_pid.insert(pb.name, id);
                imported_pinboards += 1;
            }
        }

        let mut imported_items = 0usize;
        let mut skipped_items = 0usize;
        let mut restored_images = 0usize;

        let canon_images_dir = self
            .images_dir
            .canonicalize()
            .unwrap_or_else(|_| self.images_dir.clone());

        for mut it in archive.items {
            if it.content_type == "image" {
                let mut restored = false;
                if let Some(ref b64) = it.image_base64 {
                    if let Ok(bytes) = b64_decode(b64) {
                        if !bytes.is_empty() && bytes.len() <= 15 * 1024 * 1024 {
                            // Strictly whitelist image extension to prevent path traversal
                            let raw_ext = it
                                .image_ext
                                .as_deref()
                                .unwrap_or("png")
                                .to_ascii_lowercase();
                            let safe_ext = match raw_ext.as_str() {
                                "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "ico" | "tif"
                                | "tiff" => raw_ext.as_str(),
                                _ => "png",
                            };
                            // Derive filename strictly from SHA-256 of decoded bytes (never trust JSON path/hash)
                            let mut hasher = Sha256::new();
                            hasher.update(&bytes);
                            let digest_hex = hex::encode(hasher.finalize());
                            let fname = format!("{}.{}", &digest_hex[..24], safe_ext);
                            let target = self.images_dir.join(&fname);
                            let target_parent_ok = target
                                .parent()
                                .and_then(|p| p.canonicalize().ok())
                                .map(|p| p == canon_images_dir)
                                .unwrap_or(false);
                            if target_parent_ok {
                                let write_ok = if target.exists() {
                                    true
                                } else {
                                    std::fs::write(&target, &bytes).is_ok()
                                };
                                if write_ok {
                                    it.text_content = target.to_string_lossy().to_string();
                                    restored_images += 1;
                                    restored = true;
                                }
                            }
                        }
                    }
                }
                // Image rows MUST point to a file we just restored inside images_dir.
                // Otherwise skip: an attacker-controlled path would later be deleted by cleanup.
                if !restored {
                    skipped_items += 1;
                    continue;
                }
            }

            let existing_id: Option<i64> = tx
                .query_row(
                    "SELECT id FROM items WHERE content_hash = ?1",
                    params![it.content_hash],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;

            let item_id = if let Some(eid) = existing_id {
                skipped_items += 1;
                eid
            } else {
                tx.execute(
                    "INSERT INTO items (
                        content_type, text_content, alias, ocr_text, preview_title, metadata_json,
                        source_app, source_color, char_count, content_hash,
                        is_favorite, is_sensitive, expires_at, created_at, updated_at
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
                    params![
                        it.content_type,
                        it.text_content,
                        it.alias,
                        it.ocr_text,
                        it.preview_title,
                        it.metadata_json,
                        it.source_app,
                        it.source_color,
                        it.char_count as i64,
                        it.content_hash,
                        if it.is_favorite { 1 } else { 0 },
                        if it.is_sensitive { 1 } else { 0 },
                        it.expires_at,
                        it.created_at,
                        it.updated_at,
                    ],
                )
                .map_err(|e| e.to_string())?;
                imported_items += 1;
                tx.last_insert_rowid()
            };

            for pname in it.pinboard_names {
                if let Some(&pid) = name_to_pid.get(&pname) {
                    let _ = tx.execute(
                        "INSERT OR IGNORE INTO item_pinboards (item_id, pinboard_id, sort_order) VALUES (?1, ?2, 0)",
                        params![item_id, pid],
                    );
                }
            }
        }

        tx.commit().map_err(|e| e.to_string())?;

        // Remove old images no longer referenced after a replace import.
        if replace_mode && !old_image_paths.is_empty() {
            let still_used: std::collections::HashSet<String> = {
                let mut stmt = conn
                    .prepare("SELECT text_content FROM items WHERE content_type = 'image'")
                    .map_err(|e| e.to_string())?;
                let v = stmt
                    .query_map([], |r| r.get::<_, String>(0))
                    .map_err(|e| e.to_string())?
                    .filter_map(Result::ok)
                    .collect();
                v
            };
            drop(conn);
            for p in old_image_paths {
                if !still_used.contains(&p) {
                    self.remove_managed_image(&p);
                }
            }
        } else {
            drop(conn);
        }
        if replace_mode {
            self.clear_undo_stack();
            if let Some(ref s) = imported_settings {
                if let Ok(pretty) = serde_json::to_string_pretty(s) {
                    let _ = self.write_settings_file_atomic(&pretty);
                }
            }
        }
        crate::clipboard::reset_payload_signature();
        Ok(crate::models::BackupImportResult {
            imported_items,
            skipped_items,
            imported_pinboards,
            restored_images,
        })
    }

    pub fn export_backup_zip(&self, zip_path: &Path) -> Result<(usize, usize, usize, u64), String> {
        #[derive(serde::Serialize)]
        #[serde(rename_all = "camelCase")]
        struct BackupPinboard {
            name: String,
            color: String,
            sort_order: i64,
        }
        #[derive(serde::Serialize)]
        #[serde(rename_all = "camelCase")]
        struct BackupPinnedCard {
            item_content_hash: Option<String>,
            kind: String,
            title: Option<String>,
            color: String,
            form: String,
            dock_edge: Option<String>,
            x: i32,
            y: i32,
            w: i32,
            h: i32,
            capsule_w: i32,
            capsule_h: i32,
            opacity: f64,
            always_on_top: bool,
            created_at: i64,
            updated_at: i64,
        }
        #[derive(serde::Serialize)]
        #[serde(rename_all = "camelCase")]
        struct ZipBackupItem {
            content_type: String,
            text_content: String,
            alias: Option<String>,
            ocr_text: Option<String>,
            preview_title: Option<String>,
            metadata_json: Option<String>,
            html_content: Option<String>,
            rtf_content: Option<String>,
            ocr_layout_json: Option<String>,
            source_app: String,
            source_color: String,
            char_count: usize,
            content_hash: String,
            is_favorite: bool,
            is_sensitive: bool,
            expires_at: Option<i64>,
            created_at: i64,
            updated_at: i64,
            pinboard_names: Vec<String>,
            pinboard_sort_orders: Vec<(String, i64)>,
            image_entry: Option<String>,
            image_ext: Option<String>,
        }

        let settings = self.get_settings();
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut pb_map: std::collections::HashMap<i64, String> = std::collections::HashMap::new();
        let mut pinboards = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, name, color, sort_order FROM pinboards ORDER BY sort_order ASC, id ASC")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, i64>(3)?,
                    ))
                })
                .map_err(|e| e.to_string())?;
            for r in rows {
                let (id, name, color, sort_order) = r.map_err(|e| e.to_string())?;
                pb_map.insert(id, name.clone());
                pinboards.push(BackupPinboard { name, color, sort_order });
            }
        }
        let pinboard_count = pinboards.len();
        let now = Utc::now().timestamp_millis();

        // Collect pinned cards (only non-sensitive linked items or standalone cards)
        let mut pinned_cards = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT i.content_hash, p.kind, p.title, p.color, p.form, p.dock_edge,
                            p.x, p.y, p.w, p.h, p.capsule_w, p.capsule_h, p.opacity, p.always_on_top,
                            p.created_at, p.updated_at
                     FROM pinned_cards p
                     LEFT JOIN items i ON i.id = p.item_id
                     WHERE p.item_id IS NULL OR (i.id IS NOT NULL AND i.is_sensitive = 0)",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(BackupPinnedCard {
                        item_content_hash: r.get(0)?,
                        kind: r.get(1)?,
                        title: r.get(2)?,
                        color: r.get(3)?,
                        form: r.get(4)?,
                        dock_edge: r.get(5)?,
                        x: r.get(6)?,
                        y: r.get(7)?,
                        w: r.get(8)?,
                        h: r.get(9)?,
                        capsule_w: r.get(10)?,
                        capsule_h: r.get(11)?,
                        opacity: r.get(12)?,
                        always_on_top: r.get::<_, i64>(13).unwrap_or(1) != 0,
                        created_at: r.get(14)?,
                        updated_at: r.get(15)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for r in rows {
                pinned_cards.push(r.map_err(|e| e.to_string())?);
            }
        }

        // Write atomically via .tmp file, rename only after finish() succeeds
        let tmp_path = zip_path.with_extension("zip.tmp");
        let write_result: Result<(usize, usize, usize, u64), String> = (|| {
            let mut image_count = 0usize;
            let mut to_copy: Vec<(PathBuf, String)> = Vec::new();
            let file = std::fs::File::create(&tmp_path)
                .map_err(|e| format!("创建临时备份 ZIP 文件失败: {e}"))?;
            let mut zip = zip::ZipWriter::new(file);
            let deflated = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);
            let stored = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Stored);

            zip.start_file("settings.json", deflated)
                .map_err(|e| e.to_string())?;
            serde_json::to_writer_pretty(&mut zip, &settings).map_err(|e| e.to_string())?;

            zip.start_file("pinboards.json", deflated)
                .map_err(|e| e.to_string())?;
            serde_json::to_writer(&mut zip, &pinboards).map_err(|e| e.to_string())?;

            zip.start_file("pinned_cards.json", deflated)
                .map_err(|e| e.to_string())?;
            serde_json::to_writer(&mut zip, &pinned_cards).map_err(|e| e.to_string())?;

            zip.start_file("items.jsonl", deflated)
                .map_err(|e| e.to_string())?;
            let mut item_count = 0usize;
            {
                use std::io::Write;
                let mut stmt = conn
                    .prepare(
                        "SELECT i.id, i.content_type, i.text_content, i.alias, i.ocr_text, i.preview_title, i.metadata_json,
                                i.source_app, i.source_color, i.char_count, i.content_hash,
                                i.is_favorite, i.is_sensitive, i.expires_at, i.created_at, i.updated_at,
                                i.html_content, i.rtf_content, o.layout_json
                         FROM items i
                         LEFT JOIN item_ocr_layouts o ON o.item_id = i.id
                         WHERE (i.expires_at IS NULL OR i.expires_at > ?1) AND i.is_sensitive = 0
                         ORDER BY i.updated_at DESC",
                    )
                    .map_err(|e| e.to_string())?;
                let rows = stmt
                    .query_map(params![now], |r| {
                        Ok((
                            r.get::<_, i64>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                            r.get::<_, Option<String>>(3)?,
                            r.get::<_, Option<String>>(4)?,
                            r.get::<_, Option<String>>(5)?,
                            r.get::<_, Option<String>>(6)?,
                            r.get::<_, String>(7)?,
                            r.get::<_, String>(8)?,
                            r.get::<_, i64>(9)? as usize,
                            r.get::<_, String>(10)?,
                            r.get::<_, i64>(11).unwrap_or(0) != 0,
                            r.get::<_, i64>(12).unwrap_or(0) != 0,
                            r.get::<_, Option<i64>>(13)?,
                            r.get::<_, i64>(14)?,
                            r.get::<_, i64>(15)?,
                            r.get::<_, Option<String>>(16)?,
                            r.get::<_, Option<String>>(17)?,
                            r.get::<_, Option<String>>(18)?,
                        ))
                    })
                    .map_err(|e| e.to_string())?;

                for r in rows {
                    let (
                        id, content_type, text_content, alias, ocr_text, preview_title, metadata_json,
                        source_app, source_color, char_count, content_hash,
                        is_favorite, is_sensitive, expires_at, created_at, updated_at,
                        html_content, rtf_content, ocr_layout_json,
                    ) = r.map_err(|e| e.to_string())?;

                    let mut pinboard_names = Vec::new();
                    let mut pinboard_sort_orders = Vec::new();
                    {
                        let mut p_stmt = conn
                            .prepare("SELECT pinboard_id, sort_order FROM item_pinboards WHERE item_id = ?1")
                            .map_err(|e| e.to_string())?;
                        let p_rows = p_stmt
                            .query_map(params![id], |pr| {
                                Ok((pr.get::<_, i64>(0)?, pr.get::<_, i64>(1).unwrap_or(0)))
                            })
                            .map_err(|e| e.to_string())?;
                        for pr in p_rows {
                            if let Ok((pid, sort_order)) = pr {
                                if let Some(pname) = pb_map.get(&pid) {
                                    pinboard_names.push(pname.clone());
                                    pinboard_sort_orders.push((pname.clone(), sort_order));
                                }
                            }
                        }
                    }

                    let mut image_entry: Option<String> = None;
                    let mut image_ext: Option<String> = None;
                    if content_type == "image" && self.is_managed_image_path(&text_content) {
                        let img_path = PathBuf::from(&text_content);
                        if let Ok(meta) = std::fs::metadata(&img_path) {
                            if meta.is_file() && meta.len() > 0 && meta.len() <= 32 * 1024 * 1024 {
                                let ext = img_path
                                    .extension()
                                    .and_then(|s| s.to_str())
                                    .unwrap_or("png")
                                    .to_ascii_lowercase();
                                let entry = format!(
                                    "images/{}_{}.{}",
                                    item_count,
                                    &content_hash.chars().take(12).collect::<String>(),
                                    ext
                                );
                                to_copy.push((img_path, entry.clone()));
                                image_entry = Some(entry);
                                image_ext = Some(ext);
                                image_count += 1;
                            }
                        }
                    }

                    let rec = ZipBackupItem {
                        content_type,
                        text_content,
                        alias,
                        ocr_text,
                        preview_title,
                        metadata_json,
                        html_content,
                        rtf_content,
                        ocr_layout_json,
                        source_app,
                        source_color,
                        char_count,
                        content_hash,
                        is_favorite,
                        is_sensitive,
                        expires_at,
                        created_at,
                        updated_at,
                        pinboard_names,
                        pinboard_sort_orders,
                        image_entry,
                        image_ext,
                    };
                    serde_json::to_writer(&mut zip, &rec).map_err(|e| e.to_string())?;
                    zip.write_all(b"\n").map_err(|e| e.to_string())?;
                    item_count += 1;
                }
            }
            // Release DB lock before streaming image files into ZIP.
            drop(conn);

            for (local_path, entry_name) in to_copy {
                let mut src = std::fs::File::open(&local_path)
                    .map_err(|e| format!("读取图片文件失败 ({entry_name}): {e}"))?;
                zip.start_file(&entry_name, stored)
                    .map_err(|e| e.to_string())?;
                std::io::copy(&mut src, &mut zip)
                    .map_err(|e| format!("写入图片到 ZIP 失败 ({entry_name}): {e}"))?;
            }

            let manifest = serde_json::json!({
                "version": 2,
                "format": "likepaste-zip-v2",
                "appVersion": env!("CARGO_PKG_VERSION"),
                "exportedAt": now,
                "itemCount": item_count,
                "pinboardCount": pinboard_count,
                "pinnedCardCount": pinned_cards.len(),
                "imageCount": image_count,
            });
            zip.start_file("manifest.json", deflated)
                .map_err(|e| e.to_string())?;
            serde_json::to_writer_pretty(&mut zip, &manifest).map_err(|e| e.to_string())?;

            zip.finish().map_err(|e| format!("完成 ZIP 写入失败: {e}"))?;
            std::fs::rename(&tmp_path, zip_path)
                .map_err(|e| format!("提交备份 ZIP 文件失败: {e}"))?;
            let size_bytes = std::fs::metadata(zip_path).map(|m| m.len()).unwrap_or(0);
            Ok((item_count, pinboard_count, image_count, size_bytes))
        })();

        if write_result.is_err() {
            let _ = std::fs::remove_file(&tmp_path);
        }
        write_result
    }

    pub fn import_backup_zip(
        &self,
        zip_path: &Path,
        mode: &str,
    ) -> Result<crate::models::BackupImportResult, String> {
        use std::io::{BufRead, BufReader, Read};

        const MAX_ITEMS: usize = 50_000;
        const MAX_JSONL_BYTES: u64 = 128 * 1024 * 1024;
        const MAX_SINGLE_IMAGE_BYTES: u64 = 32 * 1024 * 1024;
        const MAX_TOTAL_IMAGE_BYTES: u64 = 512 * 1024 * 1024;

        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct BackupPinboard {
            name: String,
            color: String,
            #[serde(default)]
            sort_order: i64,
        }
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct BackupPinnedCard {
            item_content_hash: Option<String>,
            #[serde(default = "default_card_kind")]
            kind: String,
            title: Option<String>,
            #[serde(default = "default_card_color")]
            color: String,
            #[serde(default = "default_card_form")]
            form: String,
            dock_edge: Option<String>,
            x: i32,
            y: i32,
            w: i32,
            h: i32,
            #[serde(default = "default_capsule_w")]
            capsule_w: i32,
            #[serde(default = "default_capsule_h")]
            capsule_h: i32,
            #[serde(default = "default_card_opacity")]
            opacity: f64,
            #[serde(default = "default_true_b")]
            always_on_top: bool,
            created_at: i64,
            updated_at: i64,
        }
        fn default_card_kind() -> String { "note".to_string() }
        fn default_card_color() -> String { "default".to_string() }
        fn default_card_form() -> String { "card".to_string() }
        fn default_capsule_w() -> i32 { 220 }
        fn default_capsule_h() -> i32 { 38 }
        fn default_card_opacity() -> f64 { 1.0 }
        fn default_true_b() -> bool { true }

        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct ZipBackupItem {
            content_type: String,
            text_content: String,
            alias: Option<String>,
            ocr_text: Option<String>,
            preview_title: Option<String>,
            metadata_json: Option<String>,
            #[serde(default)]
            html_content: Option<String>,
            #[serde(default)]
            rtf_content: Option<String>,
            #[serde(default)]
            ocr_layout_json: Option<String>,
            source_app: String,
            source_color: String,
            #[serde(default)]
            char_count: usize,
            content_hash: String,
            #[serde(default)]
            is_favorite: bool,
            #[serde(default)]
            is_sensitive: bool,
            expires_at: Option<i64>,
            created_at: i64,
            updated_at: i64,
            #[serde(default)]
            pinboard_names: Vec<String>,
            #[serde(default)]
            pinboard_sort_orders: Vec<(String, i64)>,
            image_entry: Option<String>,
            image_ext: Option<String>,
        }

        let file = std::fs::File::open(zip_path)
            .map_err(|e| format!("打开备份 ZIP 失败: {e}"))?;
        let mut archive = zip::ZipArchive::new(file)
            .map_err(|e| format!("无效的 ZIP 备份文件: {e}"))?;

        // Validate manifest strictly if present
        if let Ok(mf) = archive.by_name("manifest.json") {
            let v: serde_json::Value = serde_json::from_reader(mf)
                .map_err(|e| format!("备份 manifest.json 损坏: {e}"))?;
            let ver = v.get("version").and_then(|x| x.as_u64()).unwrap_or(1);
            if ver > 2 {
                return Err(format!("不支持的备份格式版本: v{ver}"));
            }
        }

        // Strict settings & pinboards parsing: abort instead of wiping DB on corrupt JSON
        let settings_opt: Option<AppSettings> = match archive.by_name("settings.json") {
            Ok(f) => Some(
                serde_json::from_reader(f)
                    .map_err(|e| format!("备份 settings.json 损坏: {e}"))?,
            ),
            Err(zip::result::ZipError::FileNotFound) => None,
            Err(e) => return Err(format!("读取 settings.json 失败: {e}")),
        };
        let pinboards: Vec<BackupPinboard> = match archive.by_name("pinboards.json") {
            Ok(f) => serde_json::from_reader(f)
                .map_err(|e| format!("备份 pinboards.json 损坏: {e}"))?,
            Err(zip::result::ZipError::FileNotFound) => Vec::new(),
            Err(e) => return Err(format!("读取 pinboards.json 失败: {e}")),
        };
        let pinned_cards: Vec<BackupPinnedCard> = match archive.by_name("pinned_cards.json") {
            Ok(f) => serde_json::from_reader(f)
                .map_err(|e| format!("备份 pinned_cards.json 损坏: {e}"))?,
            Err(zip::result::ZipError::FileNotFound) => Vec::new(),
            Err(e) => return Err(format!("读取 pinned_cards.json 失败: {e}")),
        };

        let mut items_meta: Vec<(ZipBackupItem, Option<String>)> = Vec::new();
        {
            let items_file = archive
                .by_name("items.jsonl")
                .map_err(|_| "ZIP 备份缺少 items.jsonl".to_string())?;
            let reader = BufReader::new(items_file.take(MAX_JSONL_BYTES + 1));
            let mut total_bytes = 0u64;
            for line in reader.lines() {
                let line = line.map_err(|e| e.to_string())?;
                total_bytes = total_bytes.saturating_add(line.len() as u64 + 1);
                if total_bytes > MAX_JSONL_BYTES {
                    return Err("备份 items.jsonl 超过安全大小上限 (128MB)".to_string());
                }
                if line.trim().is_empty() {
                    continue;
                }
                if items_meta.len() >= MAX_ITEMS {
                    return Err(format!("备份条目数超过安全上限 ({MAX_ITEMS})"));
                }
                let rec: ZipBackupItem = serde_json::from_str(&line)
                    .map_err(|e| format!("备份记录解析失败: {e}"))?;
                let entry_opt = rec.image_entry.clone();
                items_meta.push((rec, entry_opt));
            }
        }

        // Pre-query existing content hashes in merge mode so we skip redundant image extraction
        let replace_mode = mode == "replace";
        let existing_hashes: std::collections::HashSet<String> = if replace_mode {
            std::collections::HashSet::new()
        } else {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            let mut stmt = conn.prepare("SELECT content_hash FROM items").map_err(|e| e.to_string())?;
            let v = stmt
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            v
        };

        // Extract images into a temporary staging dir inside images_dir
        let staging_dir = self
            .images_dir
            .join(format!(".import_staging_{}", Utc::now().timestamp_nanos_opt().unwrap_or(0)));
        std::fs::create_dir_all(&staging_dir)
            .map_err(|e| format!("创建导入临时目录失败: {e}"))?;
        let canon_staging = staging_dir
            .canonicalize()
            .unwrap_or_else(|_| staging_dir.clone());

        let mut parsed_items: Vec<ZipBackupItem> = Vec::new();
        let mut staged_moves: Vec<(PathBuf, PathBuf)> = Vec::new();
        let mut restored_images = 0usize;
        let mut skipped_items = 0usize;
        let mut total_img_bytes = 0u64;

        let extract_res: Result<(), String> = (|| {
            for (mut rec, entry_opt) in items_meta {
                if rec.content_type == "image" {
                    if !replace_mode && existing_hashes.contains(&rec.content_hash) {
                        // Already present in DB; keep record for pinboard linking without duplicating image file
                        parsed_items.push(rec);
                        continue;
                    }
                    let mut restored = false;
                    if let Some(entry_name) = entry_opt {
                        let safe_entry = entry_name.starts_with("images/")
                            && !entry_name.contains("..")
                            && !entry_name.contains('\\');
                        if safe_entry {
                            if let Ok(img_entry) = archive.by_name(&entry_name) {
                                let raw_ext = rec
                                    .image_ext
                                    .as_deref()
                                    .unwrap_or("png")
                                    .to_ascii_lowercase();
                                let safe_ext = match raw_ext.as_str() {
                                    "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "ico"
                                    | "tif" | "tiff" => raw_ext.as_str(),
                                    _ => "png",
                                };
                                let fname = format!(
                                    "zip_{}_{}.{}",
                                    Utc::now().timestamp_nanos_opt().unwrap_or(0),
                                    parsed_items.len(),
                                    safe_ext
                                );
                                let staged_path = staging_dir.join(&fname);
                                let final_path = self.images_dir.join(&fname);
                                let parent_ok = staged_path
                                    .parent()
                                    .and_then(|p| p.canonicalize().ok())
                                    .map(|p| p == canon_staging)
                                    .unwrap_or(false);
                                if parent_ok {
                                    let mut out = std::fs::File::create(&staged_path)
                                        .map_err(|e| format!("写入临时图片失败: {e}"))?;
                                    let mut limited = img_entry.take(MAX_SINGLE_IMAGE_BYTES + 1);
                                    let copied = std::io::copy(&mut limited, &mut out)
                                        .map_err(|e| format!("解压图片失败: {e}"))?;
                                    if copied > MAX_SINGLE_IMAGE_BYTES {
                                        return Err("备份包含超过 32MB 的异常图片".to_string());
                                    }
                                    total_img_bytes = total_img_bytes.saturating_add(copied);
                                    if total_img_bytes > MAX_TOTAL_IMAGE_BYTES {
                                        return Err("备份图片总解压量超过 512MB 上限".to_string());
                                    }
                                    rec.text_content = final_path.to_string_lossy().to_string();
                                    staged_moves.push((staged_path, final_path));
                                    restored_images += 1;
                                    restored = true;
                                }
                            }
                        }
                    }
                    if !restored {
                        skipped_items += 1;
                        continue;
                    }
                }
                parsed_items.push(rec);
            }
            Ok(())
        })();

        if let Err(err) = extract_res {
            let _ = std::fs::remove_dir_all(&staging_dir);
            return Err(err);
        }

        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut old_image_paths: Vec<String> = Vec::new();
        if replace_mode {
            if let Some(data_dir) = self.settings_backup_path.parent() {
                let auto_dir = data_dir.join("auto_backups");
                std::fs::create_dir_all(&auto_dir)
                    .map_err(|e| format!("创建覆盖前自动备份目录失败: {e}"))?;
                let stamp = Local::now().format("%Y%m%d_%H%M%S_%3f");
                let snap_path = auto_dir.join(format!("pre_replace_{stamp}.db"));
                let snap_str = snap_path.to_string_lossy().to_string();
                conn.execute("VACUUM INTO ?1", params![snap_str])
                    .map_err(|e| format!("覆盖前自动快照失败: {e}"))?;

                if let Ok(entries) = std::fs::read_dir(&auto_dir) {
                    let mut snaps: Vec<(String, PathBuf)> = entries
                        .filter_map(Result::ok)
                        .filter_map(|e| {
                            let name = e.file_name().to_string_lossy().to_string();
                            if name.starts_with("pre_replace_") && name.ends_with(".db") {
                                Some((name, e.path()))
                            } else {
                                None
                            }
                        })
                        .collect();
                    snaps.sort_by(|a, b| b.0.cmp(&a.0));
                    for (_, old_path) in snaps.into_iter().skip(5) {
                        let _ = std::fs::remove_file(old_path);
                    }
                }
            }
            let mut stmt = conn
                .prepare("SELECT text_content FROM items WHERE content_type = 'image'")
                .map_err(|e| e.to_string())?;
            old_image_paths = stmt
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
        }

        let tx_res: Result<(usize, usize, Option<AppSettings>), String> = (|| {
            let tx = conn.transaction().map_err(|e| e.to_string())?;
            if replace_mode {
                tx.execute("DELETE FROM item_formats", []).map_err(|e| e.to_string())?;
                tx.execute("DELETE FROM item_pinboards", []).map_err(|e| e.to_string())?;
                let _ = tx.execute("DELETE FROM item_ocr_layouts", []);
                let _ = tx.execute("DELETE FROM pinned_cards", []);
                tx.execute("DELETE FROM items", []).map_err(|e| e.to_string())?;
                tx.execute("DELETE FROM pinboards", []).map_err(|e| e.to_string())?;
            }

            let imported_settings = if replace_mode { settings_opt } else { None };
            if let Some(ref s) = imported_settings {
                let s_json = serde_json::to_string(s).map_err(|e| e.to_string())?;
                tx.execute(
                    "INSERT INTO kv_settings (key, value) VALUES ('app_settings', ?1)
                     ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    params![s_json],
                )
                .map_err(|e| e.to_string())?;
            }

            let mut name_to_pid: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
            {
                let mut stmt = tx.prepare("SELECT id, name FROM pinboards").map_err(|e| e.to_string())?;
                let rows = stmt
                    .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                    .map_err(|e| e.to_string())?;
                for r in rows {
                    let (id, name) = r.map_err(|e| e.to_string())?;
                    name_to_pid.insert(name, id);
                }
            }
            let mut imported_pinboards = 0usize;
            for pb in pinboards {
                if !name_to_pid.contains_key(&pb.name) {
                    tx.execute(
                        "INSERT INTO pinboards (name, color, sort_order) VALUES (?1, ?2, ?3)",
                        params![pb.name, pb.color, pb.sort_order],
                    )
                    .map_err(|e| e.to_string())?;
                    name_to_pid.insert(pb.name, tx.last_insert_rowid());
                    imported_pinboards += 1;
                }
            }

            let mut imported_items = 0usize;
            let mut hash_to_id: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
            for it in parsed_items {
                let existing_id: Option<i64> = tx
                    .query_row(
                        "SELECT id FROM items WHERE content_hash = ?1",
                        params![it.content_hash],
                        |r| r.get(0),
                    )
                    .optional()
                    .map_err(|e| e.to_string())?;
                let item_id = if let Some(eid) = existing_id {
                    skipped_items += 1;
                    eid
                } else {
                    tx.execute(
                        "INSERT INTO items (
                            content_type, text_content, alias, ocr_text, preview_title, metadata_json,
                            source_app, source_color, char_count, content_hash,
                            is_favorite, is_sensitive, expires_at, created_at, updated_at,
                            html_content, rtf_content
                        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
                        params![
                            it.content_type,
                            it.text_content,
                            it.alias,
                            it.ocr_text,
                            it.preview_title,
                            it.metadata_json,
                            it.source_app,
                            it.source_color,
                            it.char_count as i64,
                            it.content_hash,
                            if it.is_favorite { 1 } else { 0 },
                            if it.is_sensitive { 1 } else { 0 },
                            it.expires_at,
                            it.created_at,
                            it.updated_at,
                            it.html_content,
                            it.rtf_content,
                        ],
                    )
                    .map_err(|e| e.to_string())?;
                    imported_items += 1;
                    let new_id = tx.last_insert_rowid();
                    if let Some(ref layout_json) = it.ocr_layout_json {
                        let _ = tx.execute(
                            "INSERT OR REPLACE INTO item_ocr_layouts (item_id, layout_json) VALUES (?1, ?2)",
                            params![new_id, layout_json],
                        );
                    }
                    new_id
                };
                hash_to_id.insert(it.content_hash, item_id);

                let sort_map: std::collections::HashMap<String, i64> =
                    it.pinboard_sort_orders.into_iter().collect();
                for pname in it.pinboard_names {
                    if let Some(&pid) = name_to_pid.get(&pname) {
                        let so = sort_map.get(&pname).copied().unwrap_or(0);
                        let _ = tx.execute(
                            "INSERT OR IGNORE INTO item_pinboards (item_id, pinboard_id, sort_order) VALUES (?1, ?2, ?3)",
                            params![item_id, pid, so],
                        );
                    }
                }
            }

            if replace_mode && !pinned_cards.is_empty() {
                for pc in pinned_cards {
                    let mapped_item_id = match pc.item_content_hash {
                        Some(ref h) => match hash_to_id.get(h) {
                            Some(&id) => Some(id),
                            None => continue, // item excluded/expired
                        },
                        None => None,
                    };
                    let _ = tx.execute(
                        "INSERT INTO pinned_cards (
                            item_id, kind, title, color, form, dock_edge,
                            x, y, w, h, capsule_w, capsule_h, opacity, always_on_top,
                            created_at, updated_at
                        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
                        params![
                            mapped_item_id,
                            pc.kind,
                            pc.title,
                            pc.color,
                            pc.form,
                            pc.dock_edge,
                            pc.x,
                            pc.y,
                            pc.w,
                            pc.h,
                            pc.capsule_w,
                            pc.capsule_h,
                            pc.opacity,
                            if pc.always_on_top { 1 } else { 0 },
                            pc.created_at,
                            pc.updated_at,
                        ],
                    );
                }
            }

            tx.commit().map_err(|e| e.to_string())?;
            Ok((imported_items, imported_pinboards, imported_settings))
        })();

        let (imported_items, imported_pinboards, imported_settings) = match tx_res {
            Ok(v) => v,
            Err(e) => {
                drop(conn);
                let _ = std::fs::remove_dir_all(&staging_dir);
                return Err(e);
            }
        };

        // Move staged images into images_dir after DB commit succeeded
        for (staged, final_path) in staged_moves {
            if std::fs::rename(&staged, &final_path).is_err() {
                let _ = std::fs::copy(&staged, &final_path);
                let _ = std::fs::remove_file(&staged);
            }
        }
        let _ = std::fs::remove_dir_all(&staging_dir);

        if replace_mode && !old_image_paths.is_empty() {
            let still_used: std::collections::HashSet<String> = {
                let mut stmt = conn
                    .prepare("SELECT text_content FROM items WHERE content_type = 'image'")
                    .map_err(|e| e.to_string())?;
                let v = stmt
                    .query_map([], |r| r.get::<_, String>(0))
                    .map_err(|e| e.to_string())?
                    .filter_map(Result::ok)
                    .collect();
                v
            };
            drop(conn);
            for p in old_image_paths {
                if !still_used.contains(&p) {
                    self.remove_managed_image(&p);
                }
            }
        } else {
            drop(conn);
        }
        if replace_mode {
            self.clear_undo_stack();
            if let Some(ref s) = imported_settings {
                if let Ok(pretty) = serde_json::to_string_pretty(s) {
                    let _ = self.write_settings_file_atomic(&pretty);
                }
            }
        }
        crate::clipboard::reset_payload_signature();
        Ok(crate::models::BackupImportResult {
            imported_items,
            skipped_items,
            imported_pinboards,
            restored_images,
        })
    }

    /// Creates a user-authored custom card (Markdown/Text/Code/Link/Color) directly in SQLite.
    pub fn create_manual_item(
        &self,
        content_type: ContentType,
        title: Option<String>,
        text_content: String,
        pinboard_id: Option<i64>,
    ) -> Result<ClipboardItem, String> {
        let now = Utc::now().timestamp_millis();
        let clean_title = title.and_then(|s| {
            let t = s.trim().to_string();
            if t.is_empty() { None } else { Some(t) }
        });
        let char_count = text_content.chars().count();
        let mut hasher = Sha256::new();
        hasher.update(format!("manual::{}::{}::{}", content_type.as_str(), now, text_content).as_bytes());
        let content_hash = hex::encode(hasher.finalize());

        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO items (content_type, text_content, alias, source_app, source_color, char_count, content_hash, is_favorite, is_sensitive, sort_order, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, 0, ?8, ?9, ?10)",
            params![
                content_type.as_str(),
                text_content,
                clean_title,
                "LikePaste",
                "#3B82F6",
                char_count as i64,
                content_hash,
                now,
                now,
                now,
            ],
        )
        .map_err(|e| e.to_string())?;
        let new_id = conn.last_insert_rowid();
        if let Some(pid) = pinboard_id {
            let _ = conn.execute(
                "UPDATE item_pinboards SET sort_order = sort_order + 1 WHERE pinboard_id = ?1",
                params![pid],
            );
            let _ = conn.execute(
                "INSERT OR IGNORE INTO item_pinboards (item_id, pinboard_id, sort_order) VALUES (?1, ?2, 0)",
                params![new_id, pid],
            );
        }
        Self::get_item_by_id_locked(&conn, new_id)?.ok_or_else(|| "创建卡片失败".to_string())
    }

    /// Single JOIN query returning (card_id, form, is_image) for bulk native surface syncing.
    pub fn list_pinned_card_surface_infos(&self) -> Vec<(i64, String, bool)> {
        let Ok(conn) = self.conn.lock() else {
            return Vec::new();
        };
        let Ok(mut stmt) = conn.prepare(
            "SELECT p.id, p.form, COALESCE(i.content_type = 'image', 0)
             FROM pinned_cards p
             LEFT JOIN items i ON i.id = p.item_id",
        ) else {
            return Vec::new();
        };
        stmt.query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2).unwrap_or(0) != 0,
            ))
        })
        .map(|rows| rows.filter_map(Result::ok).collect())
        .unwrap_or_default()
    }

    pub fn create_pinned_card(
        &self,
        item_id: Option<i64>,
        kind: &str,
        x: i32,
        y: i32,
        w: i32,
        h: i32,
        capsule_w: i32,
        form: &str,
        title: Option<String>,
        color: &str,
    ) -> Result<crate::models::PinnedCard, String> {
        let now = Utc::now().timestamp_millis();
        let cap_w = capsule_w.clamp(152, 380);
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO pinned_cards (item_id, kind, x, y, w, h, capsule_w, capsule_h, opacity, form, always_on_top, title, color, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 38, 1.0, ?8, 1, ?9, ?10, ?11, ?12)",
            params![item_id, kind, x, y, w, h, cap_w, form, title, color, now, now],
        )
        .map_err(|e| e.to_string())?;
        let id = conn.last_insert_rowid();
        Self::get_pinned_card_locked(&conn, id)?.ok_or_else(|| "创建桌面卡片失败".to_string())
    }

    fn parse_extra_ids(raw: Option<String>) -> Vec<i64> {
        raw.and_then(|s| serde_json::from_str::<Vec<i64>>(&s).ok())
            .unwrap_or_default()
    }

    pub fn overwrite_image_item(
        &self,
        id: i64,
        new_path: &str,
        preview_title: Option<String>,
        metadata_json: Option<String>,
    ) -> Result<(ClipboardItem, Option<String>), String> {
        let now = Utc::now().timestamp_millis();
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let old_path: Option<String> = tx
            .query_row(
                "SELECT text_content FROM items WHERE id = ?1 AND content_type = 'image'",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if old_path.is_none() {
            return Err("原图片记录不存在".to_string());
        }
        let mut hasher = Sha256::new();
        hasher.update(b"image::");
        hasher.update(new_path.as_bytes());
        let new_hash = hex::encode(hasher.finalize());

        tx.execute(
            "UPDATE items
             SET text_content = ?1, preview_title = COALESCE(?2, preview_title), metadata_json = ?3,
                 ocr_text = NULL, content_hash = ?4, updated_at = ?5
             WHERE id = ?6",
            params![new_path, preview_title, metadata_json, new_hash, now, id],
        )
        .map_err(|e| e.to_string())?;
        let _ = tx.execute("DELETE FROM item_ocr_layouts WHERE item_id = ?1", params![id]);
        tx.commit().map_err(|e| e.to_string())?;
        let updated =
            Self::get_item_by_id_locked(&conn, id)?.ok_or_else(|| "更新原图失败".to_string())?;
        Ok((updated, old_path))
    }

    fn get_pinned_card_locked(
        conn: &Connection,
        id: i64,
    ) -> Result<Option<crate::models::PinnedCard>, String> {
        conn.query_row(
            "SELECT id, item_id, kind, x, y, w, h, capsule_w, capsule_h, opacity, form, dock_edge, always_on_top, title, color, extra_item_ids, created_at, updated_at
             FROM pinned_cards WHERE id = ?1",
            params![id],
            |r| {
                let extra_raw: Option<String> = r.get(15)?;
                Ok(crate::models::PinnedCard {
                    id: r.get(0)?,
                    item_id: r.get(1)?,
                    kind: r.get(2)?,
                    x: r.get(3)?,
                    y: r.get(4)?,
                    w: r.get(5)?,
                    h: r.get(6)?,
                    capsule_w: r.get(7)?,
                    capsule_h: r.get(8)?,
                    opacity: r.get(9)?,
                    form: r.get(10)?,
                    dock_edge: r.get(11)?,
                    always_on_top: r.get::<_, i64>(12)? != 0,
                    title: r.get(13)?,
                    color: r.get(14)?,
                    extra_item_ids: Self::parse_extra_ids(extra_raw),
                    created_at: r.get(16)?,
                    updated_at: r.get(17)?,
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn get_pinned_card(&self, id: i64) -> Result<Option<crate::models::PinnedCard>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        Self::get_pinned_card_locked(&conn, id)
    }

    pub fn list_pinned_cards(&self) -> Result<Vec<crate::models::PinnedCard>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, item_id, kind, x, y, w, h, capsule_w, capsule_h, opacity, form, dock_edge, always_on_top, title, color, extra_item_ids, created_at, updated_at
                 FROM pinned_cards ORDER BY updated_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let extra_raw: Option<String> = r.get(15)?;
                Ok(crate::models::PinnedCard {
                    id: r.get(0)?,
                    item_id: r.get(1)?,
                    kind: r.get(2)?,
                    x: r.get(3)?,
                    y: r.get(4)?,
                    w: r.get(5)?,
                    h: r.get(6)?,
                    capsule_w: r.get(7)?,
                    capsule_h: r.get(8)?,
                    opacity: r.get(9)?,
                    form: r.get(10)?,
                    dock_edge: r.get(11)?,
                    always_on_top: r.get::<_, i64>(12)? != 0,
                    title: r.get(13)?,
                    color: r.get(14)?,
                    extra_item_ids: Self::parse_extra_ids(extra_raw),
                    created_at: r.get(16)?,
                    updated_at: r.get(17)?,
                })
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(rows)
    }

    pub fn update_pinned_card(
        &self,
        id: i64,
        patch: crate::models::PinnedCardPatch,
    ) -> Result<Option<crate::models::PinnedCard>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let Some(mut card) = Self::get_pinned_card_locked(&conn, id)? else {
            return Ok(None);
        };
        if let Some(v) = patch.x { card.x = v; }
        if let Some(v) = patch.y { card.y = v; }
        if let Some(v) = patch.w { card.w = v.max(120); }
        if let Some(v) = patch.h { card.h = v.max(32); }
        if let Some(v) = patch.capsule_w { card.capsule_w = v.clamp(140, 420); }
        if let Some(v) = patch.capsule_h { card.capsule_h = v.clamp(30, 64); }
        if let Some(v) = patch.opacity { card.opacity = v.clamp(0.25, 1.0); }
        if let Some(v) = patch.form { card.form = v; }
        if let Some(v) = patch.dock_edge {
            card.dock_edge = if v.trim().is_empty() { None } else { Some(v) };
        }
        if let Some(v) = patch.always_on_top { card.always_on_top = v; }
        if let Some(v) = patch.title {
            let trimmed = v.trim().to_string();
            card.title = if trimmed.is_empty() { None } else { Some(trimmed) };
        }
        if let Some(v) = patch.color { card.color = v; }
        if let Some(v) = patch.extra_item_ids { card.extra_item_ids = v; }
        card.updated_at = Utc::now().timestamp_millis();

        let extra_json = if card.extra_item_ids.is_empty() {
            None
        } else {
            serde_json::to_string(&card.extra_item_ids).ok()
        };

        conn.execute(
            "UPDATE pinned_cards
             SET x=?1, y=?2, w=?3, h=?4, capsule_w=?5, capsule_h=?6, opacity=?7, form=?8, dock_edge=?9, always_on_top=?10, title=?11, color=?12, extra_item_ids=?13, updated_at=?14
             WHERE id=?15",
            params![
                card.x,
                card.y,
                card.w,
                card.h,
                card.capsule_w,
                card.capsule_h,
                card.opacity,
                card.form,
                card.dock_edge,
                if card.always_on_top { 1 } else { 0 },
                card.title,
                card.color,
                extra_json,
                card.updated_at,
                id,
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(Some(card))
    }

    pub fn sync_pinned_cards_title_for_item(
        &self,
        item_id: i64,
        alias: Option<&str>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let clean = alias
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let now = Utc::now().timestamp_millis();
        conn.execute(
            "UPDATE pinned_cards SET title = ?1, updated_at = ?2 WHERE item_id = ?3",
            params![clean, now, item_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_item_alias(
        &self,
        item_id: i64,
        alias: Option<String>,
    ) -> Result<Option<ClipboardItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let clean = alias
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let now = Utc::now().timestamp_millis();
        conn.execute(
            "UPDATE items SET alias = ?1, updated_at = ?2 WHERE id = ?3",
            params![clean, now, item_id],
        )
        .map_err(|e| e.to_string())?;
        Self::get_item_by_id_locked(&conn, item_id)
    }

    pub fn delete_pinned_card(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM pinned_cards WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

fn b64_decode(input: &str) -> Result<Vec<u8>, String> {
    let val = |b: u8| -> Option<u32> {
        match b {
            b'A'..=b'Z' => Some((b - b'A') as u32),
            b'a'..=b'z' => Some((b - b'a' + 26) as u32),
            b'0'..=b'9' => Some((b - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    };
    let clean: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if clean.len() % 4 != 0 {
        return Err("invalid base64 length".to_string());
    }
    let mut out = Vec::with_capacity((clean.len() / 4) * 3);
    for chunk in clean.chunks(4) {
        let v0 = val(chunk[0]).ok_or("invalid base64 char")?;
        let v1 = val(chunk[1]).ok_or("invalid base64 char")?;
        let pad2 = chunk[2] == b'=';
        let pad3 = chunk[3] == b'=';
        let v2 = if pad2 { 0 } else { val(chunk[2]).ok_or("invalid base64 char")? };
        let v3 = if pad3 { 0 } else { val(chunk[3]).ok_or("invalid base64 char")? };
        let triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
        out.push(((triple >> 16) & 0xFF) as u8);
        if !pad2 {
            out.push(((triple >> 8) & 0xFF) as u8);
        }
        if !pad3 {
            out.push((triple & 0xFF) as u8);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pinboard_newly_assigned_items_appear_first() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_test_pb_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();

        let pb = db.create_pinboard("TestBoard".into(), "#3B82F6".into()).unwrap();
        let a = db
            .create_manual_item(ContentType::Text, None, "First".into(), None)
            .unwrap();
        let b = db
            .create_manual_item(ContentType::Text, None, "Second".into(), None)
            .unwrap();
        let c = db
            .create_manual_item(ContentType::Text, None, "Third".into(), Some(pb.id))
            .unwrap();

        db.assign_item_to_pinboard(a.id, pb.id).unwrap();
        db.toggle_item_pinboard(b.id, pb.id).unwrap();

        // Expected order: b (last toggled in) -> a (assigned before b) -> c (created first in pb)
        let listed = db
            .list_items(None, Some(pb.id), None, None, None, 20, 0, None)
            .unwrap();
        let ids: Vec<i64> = listed.into_iter().map(|it| it.id).collect();
        assert_eq!(ids, vec![b.id, a.id, c.id]);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pinned_card_preserves_custom_capsule_size_across_form_toggles() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_test_pin_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();

        let card = db
            .create_pinned_card(None, "text", 100, 100, 340, 280, 296, "capsule", None, "default")
            .unwrap();
        assert_eq!(card.capsule_w, 296);

        let resized = db
            .update_pinned_card(
                card.id,
                crate::models::PinnedCardPatch {
                    capsule_w: Some(336),
                    capsule_h: Some(44),
                    ..Default::default()
                },
            )
            .unwrap()
            .unwrap();
        assert_eq!(resized.capsule_w, 336);
        assert_eq!(resized.capsule_h, 44);

        let expanded = db
            .update_pinned_card(
                card.id,
                crate::models::PinnedCardPatch {
                    form: Some("card".to_string()),
                    ..Default::default()
                },
            )
            .unwrap()
            .unwrap();
        assert_eq!(expanded.form, "card");
        assert_eq!(expanded.capsule_w, 336);
        assert_eq!(expanded.capsule_h, 44);

        let collapsed_again = db
            .update_pinned_card(
                card.id,
                crate::models::PinnedCardPatch {
                    form: Some("capsule".to_string()),
                    ..Default::default()
                },
            )
            .unwrap()
            .unwrap();
        assert_eq!(collapsed_again.form, "capsule");
        assert_eq!(collapsed_again.capsule_w, 336);
        assert_eq!(collapsed_again.capsule_h, 44);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn delete_item_cascades_pinned_cards() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_test_cascade_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();

        let item = db
            .create_manual_item(ContentType::Text, None, "Pinned Note".into(), None)
            .unwrap();
        let card = db
            .create_pinned_card(Some(item.id), "text", 50, 50, 300, 200, 220, "card", None, "default")
            .unwrap();

        let removed_cards = db.delete_item(item.id).unwrap();
        assert_eq!(removed_cards, vec![card.id]);
        assert!(db.get_pinned_card(card.id).unwrap().is_none());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pinned_card_title_syncs_with_item_alias() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_test_title_sync_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();

        let item = db
            .create_manual_item(ContentType::Text, None, "Body content".into(), None)
            .unwrap();
        let card = db
            .create_pinned_card(Some(item.id), "text", 50, 50, 300, 200, 220, "card", None, "default")
            .unwrap();

        let updated_item = db
            .update_item_alias(item.id, Some("Capsule Title".into()))
            .unwrap()
            .unwrap();
        assert_eq!(updated_item.alias.as_deref(), Some("Capsule Title"));

        db.sync_pinned_cards_title_for_item(item.id, Some("Synced From Panel"))
            .unwrap();
        let synced_card = db.get_pinned_card(card.id).unwrap().unwrap();
        assert_eq!(synced_card.title.as_deref(), Some("Synced From Panel"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn list_items_fts5_and_keyset_cursor_pagination() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_test_fts_cursor_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();

        let i1 = db
            .create_manual_item(ContentType::Text, None, "hello rustacean alpha".into(), None)
            .unwrap();
        let i2 = db
            .create_manual_item(ContentType::Text, None, "second note beta".into(), None)
            .unwrap();
        let i3 = db
            .create_manual_item(ContentType::Text, None, "third rustacean gamma".into(), None)
            .unwrap();

        // FTS5 ASCII search
        let found = db
            .list_items(Some("rustacean".into()), None, None, None, None, 10, 0, None)
            .unwrap();
        assert_eq!(found.len(), 2);

        // Keyset cursor pagination
        let page1 = db
            .list_items(None, None, None, None, None, 2, 0, None)
            .unwrap();
        assert_eq!(page1.len(), 2);
        let last = &page1[1];
        let page2 = db
            .list_items(
                None,
                None,
                None,
                None,
                None,
                2,
                0,
                Some((last.is_favorite, last.sort_order, last.updated_at, last.id)),
            )
            .unwrap();
        assert_eq!(page2.len(), 1);
        assert!(page1.iter().all(|x| x.id != page2[0].id));
        assert!([i1.id, i2.id, i3.id].contains(&page2[0].id));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn settings_resilient_parse_preserves_custom_values_on_null_or_unknown_fields() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_settings_test_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();

        let partial = r#"{
            "language": "en-US",
            "noviceMode": false,
            "capsuleDefaultWidth": 300,
            "cardMarkdownMode": null,
            "shelfHeight": "invalid-string-type",
            "legacyRemovedKey": 42
        }"#;
        let parsed = super::parse_settings_resilient(partial).unwrap();
        assert_eq!(parsed.language, "en-US");
        assert!(!parsed.novice_mode);
        assert!(!parsed.onboarding_completed);
        assert_eq!(parsed.capsule_default_width, 300);
        assert_eq!(parsed.card_markdown_mode, "source");
        assert_eq!(parsed.shelf_height, 340);

        // Save and verify settings.json is Primary Source of Truth even if SQLite diverges
        let mut persisted_settings = parsed;
        persisted_settings.onboarding_completed = true;
        db.save_settings(&persisted_settings).unwrap();
        assert!(dir.join("settings.json").exists());
        {
            let conn = db.conn.lock().unwrap();
            let stale_json = serde_json::to_string(&AppSettings::default()).unwrap();
            conn.execute(
                "INSERT INTO kv_settings (key, value) VALUES ('app_settings', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![stale_json],
            )
            .unwrap();
        }
        let recovered = db.get_settings();
        assert_eq!(recovered.language, "en-US");
        assert_eq!(recovered.capsule_default_width, 300);
        assert!(recovered.onboarding_completed);

        // Also verify SQLite fallback populates settings.json when settings.json is missing
        std::fs::remove_file(dir.join("settings.json")).unwrap();
        let from_db = db.get_settings();
        assert_eq!(from_db.language, "zh-CN");
        assert!(dir.join("settings.json").exists());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn new_install_defaults_are_lightweight() {
        let d = AppSettings::default();
        assert!(d.smart_action_enabled);
        assert!(d.image_quick_access_enabled);
        assert!(!d.auto_ocr_enabled);
        assert!(d.ocr_enabled);
        assert!(d.markdown_preview_enabled);
        assert!(d.wysiwyg_markdown_enabled);
        assert!(d.pin_cards_enabled);
        assert!(!d.image_editor_enabled);
        assert!(!d.qr_code_enabled);
        assert!(!d.paste_stack_enabled);
        assert!(!d.scratchpad_enabled);
        assert!(!d.new_card_enabled);
        assert!(!d.similar_image_search_enabled);
        assert!(!d.smart_rules_enabled);
        assert!(!d.stats_enabled);
    }

    #[test]
    fn legacy_settings_migration_preserves_existing_user_prefs() {
        let legacy = r#"{
            "smartActionEnabled": true,
            "imageQuickAccessEnabled": true,
            "ocrEnabled": true,
            "markdownPreviewEnabled": true,
            "pasteNextShortcut": "Ctrl+Shift+V",
            "smartRules": [{
                "id": "r1",
                "name": "Clean",
                "enabled": true,
                "matchType": "link",
                "matchApp": "",
                "matchKeyword": "",
                "actionPinboardId": null,
                "actionStripTracking": true,
                "actionFavorite": false,
                "actionSensitiveTtl": null
            }]
        }"#;
        let parsed = super::parse_settings_resilient(legacy).unwrap();
        assert!(parsed.smart_action_enabled);
        assert!(parsed.image_quick_access_enabled);
        assert!(parsed.ocr_enabled);
        assert!(parsed.markdown_preview_enabled);
        assert!(parsed.paste_stack_enabled);
        assert!(parsed.smart_rules_enabled);
        assert!(!parsed.auto_ocr_enabled);
        assert!(!parsed.image_editor_enabled);
    }

    #[test]
    fn delete_and_undo_restores_item_and_pinboard() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_undo_test_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();
        let item = db
            .upsert_item(
                NewClipboardPayload {
                    content_type: ContentType::Text,
                    text_content: "undoable clipboard item".to_string(),
                    preview_title: None,
                    metadata_json: None,
                    source_app: "Notepad".to_string(),
                    source_color: "#3B82F6".to_string(),
                    source_icon: None,
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                },
                100,
            )
            .unwrap();
        let boards = db.list_pinboards().unwrap();
        let pid = boards[0].id;
        db.assign_item_to_pinboard(item.id, pid).unwrap();

        db.delete_item(item.id).unwrap();
        assert!(db.get_item_by_id(item.id).unwrap().is_none());

        let (restored, _cards) = db.undo_last_delete().unwrap();
        assert_eq!(restored.len(), 1);
        assert_eq!(restored[0].text_content, "undoable clipboard item");
        assert!(restored[0].pinboard_ids.contains(&pid));

        let fetched = db.get_item_by_id(restored[0].id).unwrap().unwrap();
        assert!(fetched.pinboard_ids.contains(&pid));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn delete_and_undo_preserves_managed_image_via_trash() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_trash_undo_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let images_dir = dir.join("images");
        let db = Database::open(&dir.join("test.db"), images_dir.clone()).unwrap();
        let img_path = images_dir.join("sample_large.png");
        let payload_bytes = vec![0x89u8, 0x50, 0x4E, 0x47, 1, 2, 3, 4];
        std::fs::write(&img_path, &payload_bytes).unwrap();

        let item = db
            .upsert_item(
                NewClipboardPayload {
                    content_type: ContentType::Image,
                    text_content: img_path.to_string_lossy().to_string(),
                    preview_title: Some("100x100".to_string()),
                    metadata_json: None,
                    source_app: "SnippingTool".to_string(),
                    source_color: "#10B981".to_string(),
                    source_icon: None,
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                },
                100,
            )
            .unwrap();

        db.delete_item(item.id).unwrap();
        assert!(!img_path.exists());

        let (restored, _cards) = db.undo_last_delete().unwrap();
        assert_eq!(restored.len(), 1);
        assert!(img_path.exists());
        assert_eq!(std::fs::read(&img_path).unwrap(), payload_bytes);

        // clear_unpinned should invalidate undo stack
        db.delete_item(restored[0].id).unwrap();
        db.clear_unpinned().unwrap();
        assert!(db.undo_last_delete().unwrap().0.is_empty());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn delete_and_undo_restores_pinned_cards() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_undo_pin_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();
        let item = db
            .upsert_item(
                NewClipboardPayload {
                    content_type: ContentType::Text,
                    text_content: "pinned note".to_string(),
                    preview_title: None,
                    metadata_json: None,
                    source_app: "Notepad".to_string(),
                    source_color: "#3B82F6".to_string(),
                    source_icon: None,
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                },
                100,
            )
            .unwrap();
        let card = db
            .create_pinned_card(
                Some(item.id),
                "text",
                120,
                220,
                320,
                240,
                240,
                "capsule",
                Some("My Pin".to_string()),
                "blue",
            )
            .unwrap();
        db.update_pinned_card(
            card.id,
            crate::models::PinnedCardPatch {
                opacity: Some(0.85),
                always_on_top: Some(false),
                ..Default::default()
            },
        )
        .unwrap();

        let deleted_cards = db.delete_item(item.id).unwrap();
        assert_eq!(deleted_cards, vec![card.id]);
        assert!(db.list_pinned_cards().unwrap().is_empty());

        let (restored, restored_cards) = db.undo_last_delete().unwrap();
        assert_eq!(restored.len(), 1);
        assert_eq!(restored_cards.len(), 1);
        assert_eq!(restored_cards[0].item_id, Some(restored[0].id));
        assert_eq!(restored_cards[0].form, "capsule");
        assert_eq!(restored_cards[0].color, "blue");
        assert_eq!(restored_cards[0].title.as_deref(), Some("My Pin"));
        assert!(!restored_cards[0].always_on_top);
        assert!((restored_cards[0].opacity - 0.85).abs() < 0.01);

        let db_cards = db.list_pinned_cards().unwrap();
        assert_eq!(db_cards.len(), 1);
        assert_eq!(db_cards[0].item_id, Some(restored[0].id));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn replace_import_writes_settings_json() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_import_settings_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();
        let mut initial = AppSettings::default();
        initial.language = "zh-CN".to_string();
        db.save_settings(&initial).unwrap();

        let mut backup_settings = AppSettings::default();
        backup_settings.language = "en-US".to_string();
        backup_settings.image_quick_access_max_cards = 5;
        let raw_json = serde_json::json!({
            "version": 1,
            "exportedAt": Utc::now().timestamp_millis(),
            "settings": backup_settings,
            "pinboards": [],
            "items": [],
        })
        .to_string();
        db.import_backup_json(&raw_json, "replace").unwrap();

        let reloaded = db.get_settings();
        assert_eq!(reloaded.language, "en-US");
        assert_eq!(reloaded.image_quick_access_max_cards, 5);
        let on_disk = std::fs::read_to_string(dir.join("settings.json")).unwrap();
        assert!(on_disk.contains("\"en-US\""));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn delete_and_undo_remaps_multi_image_extra_item_ids() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_undo_extra_ids_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();
        let item1 = db
            .upsert_item(
                NewClipboardPayload {
                    content_type: ContentType::Text,
                    text_content: "primary-img-item".to_string(),
                    preview_title: None,
                    metadata_json: None,
                    source_app: "Test".to_string(),
                    source_color: "#000000".to_string(),
                    source_icon: None,
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                },
                50,
            )
            .unwrap();
        let item2 = db
            .upsert_item(
                NewClipboardPayload {
                    content_type: ContentType::Text,
                    text_content: "secondary-img-item".to_string(),
                    preview_title: None,
                    metadata_json: None,
                    source_app: "Test".to_string(),
                    source_color: "#000000".to_string(),
                    source_icon: None,
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                },
                50,
            )
            .unwrap();
        let card = db
            .create_pinned_card(
                Some(item1.id),
                "image",
                10,
                20,
                300,
                200,
                220,
                "card",
                None,
                "default",
            )
            .unwrap();
        db.update_pinned_card(
            card.id,
            crate::models::PinnedCardPatch {
                extra_item_ids: Some(vec![item2.id]),
                ..Default::default()
            },
        )
        .unwrap();

        // Case A: delete only secondary item while live card remains, then undo -> live card extra_item_ids remapped
        db.delete_item(item2.id).unwrap();
        let (restored2, _) = db.undo_last_delete().unwrap();
        assert_eq!(restored2.len(), 1);
        let new_item2_id = restored2[0].id;
        assert_ne!(new_item2_id, item2.id);
        let live_card = db.get_pinned_card(card.id).unwrap().unwrap();
        assert_eq!(live_card.extra_item_ids, vec![new_item2_id]);

        // Case B: batch delete both items -> undo restores card with remapped primary + extra_item_ids
        let (del_count, deleted_cids) = db.delete_items_batch(vec![item1.id, new_item2_id]).unwrap();
        assert_eq!(del_count, 2);
        assert_eq!(deleted_cids, vec![card.id]);
        let (restored_both, restored_cards) = db.undo_last_delete().unwrap();
        assert_eq!(restored_both.len(), 2);
        assert_eq!(restored_cards.len(), 1);
        let restored_primary = restored_both
            .iter()
            .find(|it| it.text_content == "primary-img-item")
            .unwrap();
        let restored_secondary = restored_both
            .iter()
            .find(|it| it.text_content == "secondary-img-item")
            .unwrap();
        assert_eq!(restored_cards[0].item_id, Some(restored_primary.id));
        assert_eq!(restored_cards[0].extra_item_ids, vec![restored_secondary.id]);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn undo_rolls_back_on_pinned_card_insert_failure() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_undo_rollback_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();
        let item = db
            .upsert_item(
                NewClipboardPayload {
                    content_type: ContentType::Text,
                    text_content: "rollback-pin-test".to_string(),
                    preview_title: None,
                    metadata_json: None,
                    source_app: "Test".to_string(),
                    source_color: "#000000".to_string(),
                    source_icon: None,
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                },
                50,
            )
            .unwrap();
        db.create_pinned_card(
            Some(item.id),
            "text",
            50,
            50,
            240,
            180,
            200,
            "card",
            None,
            "default",
        )
        .unwrap();
        db.delete_item(item.id).unwrap();

        {
            let conn = db.conn.lock().unwrap();
            conn.execute_batch(
                "CREATE TRIGGER fail_pinned_insert BEFORE INSERT ON pinned_cards
                 BEGIN
                   SELECT RAISE(ABORT, 'forced fail');
                 END;",
            )
            .unwrap();
        }

        let err = db.undo_last_delete().unwrap_err();
        assert!(err.contains("forced fail"));
        // Item must not have been committed into items table
        assert!(db
            .list_items(None, None, None, None, None, 50, 0, None)
            .unwrap()
            .is_empty());

        {
            let conn = db.conn.lock().unwrap();
            conn.execute_batch("DROP TRIGGER fail_pinned_insert;").unwrap();
        }

        // Batch must still be on undo_stack and succeed once trigger is gone
        let (restored, restored_cards) = db.undo_last_delete().unwrap();
        assert_eq!(restored.len(), 1);
        assert_eq!(restored_cards.len(), 1);
        assert_eq!(restored_cards[0].item_id, Some(restored[0].id));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn purge_expired_items_preserves_unrelated_undo_stack() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_purge_undo_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();

        let kept = db
            .upsert_item(
                NewClipboardPayload {
                    content_type: ContentType::Text,
                    text_content: "user-deleted-undoable".to_string(),
                    preview_title: None,
                    metadata_json: None,
                    source_app: "Test".to_string(),
                    source_color: "#000000".to_string(),
                    source_icon: None,
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                },
                50,
            )
            .unwrap();
        db.delete_item(kept.id).unwrap();

        db.upsert_item(
            NewClipboardPayload {
                content_type: ContentType::Text,
                text_content: "expired-secret".to_string(),
                preview_title: None,
                metadata_json: None,
                source_app: "Test".to_string(),
                source_color: "#000000".to_string(),
                source_icon: None,
                is_favorite: false,
                is_sensitive: true,
                expires_at: Some(Utc::now().timestamp_millis() - 1000),
                html_content: None,
                rtf_content: None,
            },
            50,
        )
        .unwrap();

        let purged = db.purge_expired_items().unwrap();
        assert_eq!(purged, 1);

        // Unrelated user delete must still be undoable after expired sweeper runs
        let (restored, _) = db.undo_last_delete().unwrap();
        assert_eq!(restored.len(), 1);
        assert_eq!(restored[0].text_content, "user-deleted-undoable");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn import_backup_replace_creates_pre_replace_snapshot() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_replace_snap_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();

        let item = db
            .upsert_item(
                NewClipboardPayload {
                    content_type: ContentType::Text,
                    text_content: "keep-in-snapshot".to_string(),
                    preview_title: None,
                    metadata_json: None,
                    source_app: "Test".to_string(),
                    source_color: "#000000".to_string(),
                    source_icon: None,
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                },
                50,
            )
            .unwrap();
        db.create_pinned_card(
            Some(item.id),
            "text",
            10,
            10,
            200,
            160,
            160,
            "card",
            None,
            "default",
        )
        .unwrap();

        let res = db
            .import_backup_json(r#"{"pinboards":[],"items":[]}"#, "replace")
            .unwrap();
        assert_eq!(res.imported_items, 0);

        let auto_dir = dir.join("auto_backups");
        let snaps: Vec<PathBuf> = std::fs::read_dir(&auto_dir)
            .unwrap()
            .filter_map(Result::ok)
            .map(|e| e.path())
            .filter(|p| {
                p.file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.starts_with("pre_replace_") && n.ends_with(".db"))
                    .unwrap_or(false)
            })
            .collect();
        assert_eq!(snaps.len(), 1);

        let snap_conn = Connection::open(&snaps[0]).unwrap();
        let item_count: i64 = snap_conn
            .query_row("SELECT COUNT(*) FROM items WHERE text_content = 'keep-in-snapshot'", [], |r| r.get(0))
            .unwrap();
        let pin_count: i64 = snap_conn
            .query_row("SELECT COUNT(*) FROM pinned_cards", [], |r| r.get(0))
            .unwrap();
        assert_eq!(item_count, 1);
        assert_eq!(pin_count, 1);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_and_import_backup_zip_roundtrip_merge_and_replace() {
        let dir = std::env::temp_dir().join(format!(
            "likepaste_zip_roundtrip_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let db = Database::open(&dir.join("test.db"), dir.join("images")).unwrap();
        let pb = db.create_pinboard("Docs".to_string(), "#3B82F6".to_string()).unwrap();

        let img_path = db.images_dir().join("sample.png");
        std::fs::write(&img_path, b"\x89PNG\r\n\x1a\nfakeimagebytes").unwrap();

        let saved_text = db
            .upsert_item(
                NewClipboardPayload {
                    content_type: ContentType::Text,
                    text_content: "zip-roundtrip-text".to_string(),
                    preview_title: None,
                    metadata_json: None,
                    source_app: "Test".to_string(),
                    source_color: "#000000".to_string(),
                    source_icon: None,
                    is_favorite: false,
                    is_sensitive: false,
                    expires_at: None,
                    html_content: None,
                    rtf_content: None,
                },
                100,
            )
            .unwrap();
        db.assign_item_to_pinboard(saved_text.id, pb.id).unwrap();

        db.upsert_item(
            NewClipboardPayload {
                content_type: ContentType::Image,
                text_content: img_path.to_string_lossy().to_string(),
                preview_title: None,
                metadata_json: None,
                source_app: "Test".to_string(),
                source_color: "#000000".to_string(),
                source_icon: None,
                is_favorite: false,
                is_sensitive: false,
                expires_at: None,
                html_content: None,
                rtf_content: None,
            },
            100,
        )
        .unwrap();

        let zip_path = dir.join("backup.zip");
        let (items_n, pbs_n, imgs_n, size_b) = db.export_backup_zip(&zip_path).unwrap();
        assert_eq!(items_n, 2);
        assert!(pbs_n >= 1);
        assert_eq!(imgs_n, 1);
        assert!(size_b > 0);

        // Merge into same DB should skip duplicates AND skip redundant image extraction (no orphan files)
        let merge_res = db.import_backup_zip(&zip_path, "merge").unwrap();
        assert_eq!(merge_res.imported_items, 0);
        assert_eq!(merge_res.restored_images, 0);

        // Replace into a fresh DB should restore both items, pinboards, and image bytes
        let dir2 = std::env::temp_dir().join(format!(
            "likepaste_zip_roundtrip_target_{}_{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let db2 = Database::open(&dir2.join("test.db"), dir2.join("images")).unwrap();
        let rep_res = db2.import_backup_zip(&zip_path, "replace").unwrap();
        assert_eq!(rep_res.imported_items, 2);
        assert_eq!(rep_res.imported_pinboards, pbs_n);
        assert_eq!(rep_res.restored_images, 1);

        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&dir2);
    }
}
