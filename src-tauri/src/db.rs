use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest, Sha256};

use crate::models::{AppSettings, BackupData, ClipboardItem, ContentType, NewClipboardPayload, Pinboard};

pub struct Database {
    conn: Mutex<Connection>,
    images_dir: PathBuf,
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
            PRAGMA foreign_keys = ON;
            PRAGMA cache_size = -2000;
            PRAGMA temp_store = MEMORY;

            CREATE TABLE IF NOT EXISTS items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                content_type TEXT NOT NULL,
                text_content TEXT NOT NULL,
                alias TEXT,
                preview_title TEXT,
                metadata_json TEXT,
                source_app TEXT NOT NULL,
                source_color TEXT NOT NULL,
                source_icon TEXT,
                char_count INTEGER NOT NULL,
                content_hash TEXT NOT NULL UNIQUE,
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
            ",
        )
        .map_err(|e| e.to_string())?;

        // Backward-compatible migrations
        let _ = conn.execute(
            "ALTER TABLE item_pinboards ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0",
            [],
        );
        let _ = conn.execute("ALTER TABLE items ADD COLUMN source_icon TEXT", []);
        let _ = conn.execute("ALTER TABLE items ADD COLUMN alias TEXT", []);
        let _ = conn.execute(
            "ALTER TABLE items ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0",
            [],
        );
        let _ = conn.execute(
            "UPDATE items SET sort_order = updated_at WHERE sort_order = 0",
            [],
        );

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

        Ok(Self {
            conn: Mutex::new(conn),
            images_dir,
        })
    }

    pub fn images_dir(&self) -> &Path {
        &self.images_dir
    }

    pub fn upsert_item(&self, payload: NewClipboardPayload, max_history: usize) -> Result<ClipboardItem, String> {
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
                "UPDATE items SET updated_at = ?1, sort_order = ?2, source_app = ?3, source_color = ?4, source_icon = ?5 WHERE id = ?6",
                params![now, next_sort, payload.source_app, payload.source_color, payload.source_icon, id],
            )
            .map_err(|e| e.to_string())?;
            id
        } else {
            conn.execute(
                "INSERT INTO items (content_type, text_content, preview_title, metadata_json, source_app, source_color, source_icon, char_count, content_hash, created_at, updated_at, sort_order)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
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
                    now,
                    now,
                    next_sort
                ],
            )
            .map_err(|e| e.to_string())?;
            conn.last_insert_rowid()
        };

        // Prune unpinned oldest items beyond max_history and remove orphan image files
        let mut prune_stmt = conn
            .prepare(
                "SELECT i.id, i.content_type, i.text_content FROM items i
                 LEFT JOIN item_pinboards ip ON i.id = ip.item_id
                 WHERE ip.item_id IS NULL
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

        for (old_id, ctype, path_str) in to_prune {
            let _ = conn.execute("DELETE FROM items WHERE id = ?1", params![old_id]);
            if ctype == "image" {
                let _ = std::fs::remove_file(path_str);
            }
        }

        Self::get_item_by_id_locked(&conn, id)?.ok_or_else(|| "Item not found after insert".to_string())
    }

    pub fn list_items(
        &self,
        query: Option<String>,
        pinboard_id: Option<i64>,
        content_type: Option<String>,
        limit: usize,
        offset: usize,
    ) -> Result<Vec<ClipboardItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let mut sql = String::from(
            "SELECT DISTINCT i.id, i.content_type, i.text_content, i.alias, i.preview_title, i.metadata_json,
                    i.source_app, i.source_color, i.source_icon, i.char_count, i.content_hash, i.created_at, i.updated_at
             FROM items i ",
        );
        let mut conditions: Vec<String> = Vec::new();
        let mut bind_values: Vec<rusqlite::types::Value> = Vec::new();

        if let Some(pid) = pinboard_id {
            sql.push_str("INNER JOIN item_pinboards ip ON i.id = ip.item_id ");
            conditions.push("ip.pinboard_id = ?".to_string());
            bind_values.push(rusqlite::types::Value::Integer(pid));
        }

        if let Some(q) = query.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
            let like = format!("%{}%", q);
            conditions.push(
                "(i.text_content LIKE ? OR COALESCE(i.alias, '') LIKE ? OR COALESCE(i.preview_title, '') LIKE ? OR i.source_app LIKE ?)".to_string(),
            );
            bind_values.push(rusqlite::types::Value::Text(like.clone()));
            bind_values.push(rusqlite::types::Value::Text(like.clone()));
            bind_values.push(rusqlite::types::Value::Text(like.clone()));
            bind_values.push(rusqlite::types::Value::Text(like));
        }

        if let Some(ct) = content_type.filter(|s| !s.is_empty() && s != "all") {
            conditions.push("i.content_type = ?".to_string());
            bind_values.push(rusqlite::types::Value::Text(ct));
        }

        if !conditions.is_empty() {
            sql.push_str("WHERE ");
            sql.push_str(&conditions.join(" AND "));
            sql.push(' ');
        }

        if pinboard_id.is_some() {
            sql.push_str("ORDER BY ip.sort_order ASC, i.updated_at DESC LIMIT ? OFFSET ?");
        } else {
            sql.push_str("ORDER BY i.sort_order DESC, i.updated_at DESC LIMIT ? OFFSET ?");
        }
        bind_values.push(rusqlite::types::Value::Integer(limit as i64));
        bind_values.push(rusqlite::types::Value::Integer(offset as i64));

        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(rusqlite::params_from_iter(bind_values.iter()), |row| {
                Ok(ClipboardItem {
                    id: row.get(0)?,
                    content_type: ContentType::from_str(&row.get::<_, String>(1)?),
                    text_content: row.get(2)?,
                    alias: row.get(3)?,
                    preview_title: row.get(4)?,
                    metadata_json: row.get(5)?,
                    source_app: row.get(6)?,
                    source_color: row.get(7)?,
                    source_icon: row.get(8)?,
                    char_count: row.get::<_, i64>(9)? as usize,
                    content_hash: row.get(10)?,
                    created_at: row.get(11)?,
                    updated_at: row.get(12)?,
                    pinboard_ids: vec![],
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for r in rows {
            let mut item = r.map_err(|e| e.to_string())?;
            item.pinboard_ids = Self::get_pinboard_ids_locked(&conn, item.id)?;
            items.push(item);
        }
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

        if let Some(new_text) = text_content {
            let char_count = new_text.chars().count() as i64;
            conn.execute(
                "UPDATE items SET alias = ?1, text_content = ?2, char_count = ?3 WHERE id = ?4",
                params![clean_alias, new_text, char_count, id],
            )
            .map_err(|e| e.to_string())?;
        } else {
            conn.execute(
                "UPDATE items SET alias = ?1 WHERE id = ?2",
                params![clean_alias, id],
            )
            .map_err(|e| e.to_string())?;
        }

        Self::get_item_by_id_locked(&conn, id)?.ok_or_else(|| "Item not found".to_string())
    }

    pub fn export_backup(&self) -> Result<BackupData, String> {
        let settings = self.get_settings();
        let pinboards = self.list_pinboards()?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let mut stmt = conn
            .prepare(
                "SELECT DISTINCT i.id, i.content_type, i.text_content, i.alias, i.preview_title, i.metadata_json,
                        i.source_app, i.source_color, i.source_icon, i.char_count, i.content_hash, i.created_at, i.updated_at
                 FROM items i
                 INNER JOIN item_pinboards ip ON i.id = ip.item_id
                 ORDER BY i.updated_at DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(ClipboardItem {
                    id: row.get(0)?,
                    content_type: ContentType::from_str(&row.get::<_, String>(1)?),
                    text_content: row.get(2)?,
                    alias: row.get(3)?,
                    preview_title: row.get(4)?,
                    metadata_json: row.get(5)?,
                    source_app: row.get(6)?,
                    source_color: row.get(7)?,
                    source_icon: row.get(8)?,
                    char_count: row.get::<_, i64>(9)? as usize,
                    content_hash: row.get(10)?,
                    created_at: row.get(11)?,
                    updated_at: row.get(12)?,
                    pinboard_ids: vec![],
                })
            })
            .map_err(|e| e.to_string())?;

        let mut pinned_items = Vec::new();
        for r in rows {
            let mut it = r.map_err(|e| e.to_string())?;
            it.pinboard_ids = Self::get_pinboard_ids_locked(&conn, it.id)?;
            pinned_items.push(it);
        }

        Ok(BackupData {
            version: "1.2.0".to_string(),
            exported_at: Utc::now().timestamp_millis(),
            settings,
            pinboards,
            pinned_items,
        })
    }

    pub fn import_backup(&self, backup: BackupData) -> Result<(usize, usize), String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        // Map old pinboard id -> local pinboard id (match by name or insert new)
        let mut board_map = std::collections::HashMap::<i64, i64>::new();
        let mut boards_added = 0usize;
        for pb in &backup.pinboards {
            let existing: Option<i64> = tx
                .query_row(
                    "SELECT id FROM pinboards WHERE name = ?1",
                    params![pb.name],
                    |r| r.get(0),
                )
                .optional()
                .unwrap_or(None);
            let local_id = if let Some(eid) = existing {
                eid
            } else {
                tx.execute(
                    "INSERT INTO pinboards (name, color, sort_order) VALUES (?1, ?2, ?3)",
                    params![pb.name, pb.color, pb.sort_order],
                )
                .map_err(|e| e.to_string())?;
                boards_added += 1;
                tx.last_insert_rowid()
            };
            board_map.insert(pb.id, local_id);
        }

        let mut items_added = 0usize;
        for it in &backup.pinned_items {
            let existing: Option<i64> = tx
                .query_row(
                    "SELECT id FROM items WHERE content_hash = ?1",
                    params![it.content_hash],
                    |r| r.get(0),
                )
                .optional()
                .unwrap_or(None);

            let local_item_id = if let Some(eid) = existing {
                if it.alias.is_some() {
                    let _ = tx.execute(
                        "UPDATE items SET alias = COALESCE(alias, ?1) WHERE id = ?2",
                        params![it.alias, eid],
                    );
                }
                eid
            } else {
                tx.execute(
                    "INSERT INTO items (content_type, text_content, alias, preview_title, metadata_json, source_app, source_color, source_icon, char_count, content_hash, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                    params![
                        it.content_type.as_str(),
                        it.text_content,
                        it.alias,
                        it.preview_title,
                        it.metadata_json,
                        it.source_app,
                        it.source_color,
                        it.source_icon,
                        it.char_count as i64,
                        it.content_hash,
                        it.created_at,
                        it.updated_at,
                    ],
                )
                .map_err(|e| e.to_string())?;
                items_added += 1;
                tx.last_insert_rowid()
            };

            for old_pid in &it.pinboard_ids {
                if let Some(&new_pid) = board_map.get(old_pid) {
                    let _ = tx.execute(
                        "INSERT OR IGNORE INTO item_pinboards (item_id, pinboard_id, sort_order) VALUES (?1, ?2, 0)",
                        params![local_item_id, new_pid],
                    );
                }
            }
        }

        let json = serde_json::to_string(&backup.settings).map_err(|e| e.to_string())?;
        tx.execute(
            "INSERT INTO kv_settings (key, value) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )
        .map_err(|e| e.to_string())?;

        tx.commit().map_err(|e| e.to_string())?;
        Ok((boards_added, items_added))
    }

    pub fn delete_item(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let img_path: Option<String> = conn
            .query_row(
                "SELECT text_content FROM items WHERE id = ?1 AND content_type = 'image'",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .unwrap_or(None);

        conn.execute("DELETE FROM items WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;

        if let Some(p) = img_path {
            let _ = std::fs::remove_file(p);
        }
        Ok(())
    }

    pub fn clear_unpinned(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT text_content FROM items
                 WHERE content_type = 'image'
                 AND id NOT IN (SELECT item_id FROM item_pinboards)",
            )
            .map_err(|e| e.to_string())?;
        let paths: Vec<String> = stmt
            .query_map([], |r| r.get(0))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        drop(stmt);

        conn.execute(
            "DELETE FROM items WHERE id NOT IN (SELECT item_id FROM item_pinboards)",
            [],
        )
        .map_err(|e| e.to_string())?;

        for p in paths {
            let _ = std::fs::remove_file(p);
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
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let next_order: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM item_pinboards WHERE pinboard_id = ?1",
                params![pinboard_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        conn.execute(
            "INSERT OR IGNORE INTO item_pinboards (item_id, pinboard_id, sort_order) VALUES (?1, ?2, ?3)",
            params![item_id, pinboard_id, next_order],
        )
        .map_err(|e| e.to_string())?;
        Self::get_pinboard_ids_locked(&conn, item_id)
    }

    pub fn toggle_item_pinboard(&self, item_id: i64, pinboard_id: i64) -> Result<Vec<i64>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM item_pinboards WHERE item_id = ?1 AND pinboard_id = ?2",
                params![item_id, pinboard_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists > 0 {
            conn.execute(
                "DELETE FROM item_pinboards WHERE item_id = ?1 AND pinboard_id = ?2",
                params![item_id, pinboard_id],
            )
            .map_err(|e| e.to_string())?;
        } else {
            let next_order: i64 = conn
                .query_row(
                    "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM item_pinboards WHERE pinboard_id = ?1",
                    params![pinboard_id],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            conn.execute(
                "INSERT OR IGNORE INTO item_pinboards (item_id, pinboard_id, sort_order) VALUES (?1, ?2, ?3)",
                params![item_id, pinboard_id, next_order],
            )
            .map_err(|e| e.to_string())?;
        }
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

    pub fn get_settings(&self) -> AppSettings {
        let Ok(conn) = self.conn.lock() else {
            return AppSettings::default();
        };
        let raw: Option<String> = conn
            .query_row("SELECT value FROM kv_settings WHERE key = 'app_settings'", [], |r| r.get(0))
            .optional()
            .unwrap_or(None);
        raw.and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let json = serde_json::to_string(settings).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO kv_settings (key, value) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )
        .map_err(|e| e.to_string())?;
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

    fn get_item_by_id_locked(conn: &Connection, id: i64) -> Result<Option<ClipboardItem>, String> {
        let item = conn
            .query_row(
                "SELECT id, content_type, text_content, alias, preview_title, metadata_json,
                        source_app, source_color, source_icon, char_count, content_hash, created_at, updated_at
                 FROM items WHERE id = ?1",
                params![id],
                |row| {
                    Ok(ClipboardItem {
                        id: row.get(0)?,
                        content_type: ContentType::from_str(&row.get::<_, String>(1)?),
                        text_content: row.get(2)?,
                        alias: row.get(3)?,
                        preview_title: row.get(4)?,
                        metadata_json: row.get(5)?,
                        source_app: row.get(6)?,
                        source_color: row.get(7)?,
                        source_icon: row.get(8)?,
                        char_count: row.get::<_, i64>(9)? as usize,
                        content_hash: row.get(10)?,
                        created_at: row.get(11)?,
                        updated_at: row.get(12)?,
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
}
