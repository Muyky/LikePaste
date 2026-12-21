use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ContentType {
    Text,
    Code,
    Link,
    Color,
    Image,
    Files,
}

impl ContentType {
    pub fn as_str(&self) -> &'static str {
        match self {
            ContentType::Text => "text",
            ContentType::Code => "code",
            ContentType::Link => "link",
            ContentType::Color => "color",
            ContentType::Image => "image",
            ContentType::Files => "files",
        }
    }

    pub fn from_str(s: &str) -> Self {
        match s {
            "code" => ContentType::Code,
            "link" => ContentType::Link,
            "color" => ContentType::Color,
            "image" => ContentType::Image,
            "files" => ContentType::Files,
            _ => ContentType::Text,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardItem {
    pub id: i64,
    pub content_type: ContentType,
    pub text_content: String,
    pub alias: Option<String>,
    pub ocr_text: Option<String>,
    pub preview_title: Option<String>,
    pub metadata_json: Option<String>,
    pub source_app: String,
    pub source_color: String,
    pub source_icon: Option<String>,
    pub char_count: usize,
    pub content_hash: String,
    #[serde(default)]
    pub is_favorite: bool,
    #[serde(default)]
    pub sort_order: i64,
    #[serde(default)]
    pub is_sensitive: bool,
    #[serde(default)]
    pub has_rich_snapshot: bool,
    pub expires_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
    #[serde(default)]
    pub pinboard_ids: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SmartRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub match_type: String,
    pub match_app: String,
    pub match_keyword: String,
    pub action_pinboard_id: Option<i64>,
    pub action_strip_tracking: bool,
    pub action_favorite: bool,
    pub action_sensitive_ttl: Option<u32>,
}

impl Default for SmartRule {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            enabled: true,
            match_type: "any".to_string(),
            match_app: String::new(),
            match_keyword: String::new(),
            action_pinboard_id: None,
            action_strip_tracking: false,
            action_favorite: false,
            action_sensitive_ttl: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pinboard {
    pub id: i64,
    pub name: String,
    pub color: String,
    pub sort_order: i64,
    pub item_count: i64,
}

fn default_language() -> String {
    "zh-CN".to_string()
}

fn default_true() -> bool {
    true
}

fn default_capsule_width() -> u32 {
    220
}

fn default_pin_image_size_mode() -> String {
    "adaptive".to_string()
}

fn default_pin_image_scale_percent() -> u32 {
    100
}

fn default_card_markdown_mode() -> String {
    "source".to_string()
}

fn default_image_qa_max_cards() -> u32 {
    3
}

fn default_drawer_card_height() -> u32 {
    112
}

fn default_list_row_height() -> u32 {
    54
}

fn default_card_surface_style() -> String {
    "solid".to_string()
}

fn default_font_size() -> u32 {
    13
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub theme: String,
    #[serde(default = "default_card_surface_style")]
    pub card_surface_style: String, // "solid" | "glass" | "frost"
    #[serde(default)]
    pub font_family: String,
    #[serde(default)]
    pub code_font_family: String,
    #[serde(default = "default_font_size")]
    pub font_size: u32,
    #[serde(default = "default_language")]
    pub language: String, // "system" | "dark" | "light"
    pub card_color_mode: String, // "app" | "type"
    pub layout_mode: String, // "bottom" | "top" | "side-right" | "side-left" | "center-spotlight" | "cursor-popover"
    pub keep_open: bool,
    pub copy_toast_enabled: bool,
    pub copy_toast_position: String, // "top-center" | "bottom-center" | "bottom-right" | "near-cursor"
    pub smart_action_enabled: bool,
    pub smart_action_position: String, // "bottom-right" | "top-center" | "bottom-center" | "near-cursor"
    pub smart_action_duration_ms: u32,
    pub smart_action_categories: Vec<String>, // ["academic", "link", "dev", "path", "text"]
    pub sound_enabled: bool,
    pub shortcut: String,
    pub paste_next_shortcut: String,
    pub pause_shortcut: String,
    pub plain_text_shortcut: String,
    pub quick_look_shortcut: String,
    pub launch_at_startup: bool,
    #[serde(default = "default_true")]
    pub update_notify_enabled: bool,
    #[serde(default = "default_true")]
    pub eco_mode_enabled: bool,
    pub shelf_height: u32,
    pub shelf_width_percent: u32,
    pub side_drawer_width: u32,
    pub popover_width: u32,
    pub popover_height: u32,
    pub card_width: u32,
    #[serde(default = "default_drawer_card_height")]
    pub drawer_card_height: u32,
    #[serde(default = "default_list_row_height")]
    pub list_row_height: u32,
    #[serde(default)]
    pub card_width_locked: bool,
    pub quick_look_width: u32,
    pub quick_look_height: u32,
    pub max_history: usize,
    pub retention_days: u32, // 0 = never auto-delete by age
    pub plain_text_default: bool,
    pub rich_snapshot_enabled: bool,
    pub image_quick_access_enabled: bool,
    pub image_quick_access_position: String,
    pub image_quick_access_duration_ms: u32,
    #[serde(default)]
    pub image_quick_access_sync_timer: bool,
    #[serde(default = "default_image_qa_max_cards")]
    pub image_quick_access_max_cards: u32,
    #[serde(default)]
    pub image_save_dir: String,
    #[serde(default = "default_pin_image_size_mode")]
    pub pin_image_size_mode: String, // "adaptive" | "scale" | "match-floating"
    #[serde(default = "default_pin_image_scale_percent")]
    pub pin_image_scale_percent: u32,
    #[serde(default = "default_capsule_width")]
    pub capsule_default_width: u32,
    #[serde(default = "default_true")]
    pub markdown_preview_enabled: bool,
    #[serde(default = "default_card_markdown_mode")]
    pub card_markdown_mode: String, // "markdown" | "source"
    pub novice_mode: bool,
    #[serde(default)]
    pub onboarding_completed: bool,
    pub ocr_enabled: bool,
    #[serde(default)]
    pub auto_ocr_enabled: bool,
    #[serde(default)]
    pub image_editor_enabled: bool,
    #[serde(default)]
    pub qr_code_enabled: bool,
    #[serde(default)]
    pub paste_stack_enabled: bool,
    #[serde(default)]
    pub scratchpad_enabled: bool,
    #[serde(default)]
    pub new_card_enabled: bool,
    #[serde(default)]
    pub similar_image_search_enabled: bool,
    #[serde(default)]
    pub smart_rules_enabled: bool,
    #[serde(default = "default_true")]
    pub pin_cards_enabled: bool,
    #[serde(default = "default_true")]
    pub unified_overlay_enabled: bool,
    #[serde(default)]
    pub stats_enabled: bool,
    #[serde(default)]
    pub wysiwyg_markdown_enabled: bool,
    pub sensitive_protect_enabled: bool,
    pub sensitive_ttl_seconds: u32,
    pub smart_rules: Vec<SmartRule>,
    pub ignore_apps: Vec<String>,
    pub paused: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            card_surface_style: default_card_surface_style(),
            font_family: String::new(),
            code_font_family: String::new(),
            font_size: default_font_size(),
            language: default_language(),
            card_color_mode: "app".to_string(),
            layout_mode: "bottom".to_string(),
            keep_open: false,
            copy_toast_enabled: true,
            copy_toast_position: "top-center".to_string(),
            smart_action_enabled: true,
            smart_action_position: "bottom-right".to_string(),
            smart_action_duration_ms: 4000,
            smart_action_categories: vec![
                "academic".to_string(),
                "link".to_string(),
                "dev".to_string(),
                "path".to_string(),
                "text".to_string(),
            ],
            sound_enabled: false,
            shortcut: "Alt+V".to_string(),
            paste_next_shortcut: "Alt+Shift+V".to_string(),
            pause_shortcut: "".to_string(),
            plain_text_shortcut: "Shift+Enter".to_string(),
            quick_look_shortcut: "Space".to_string(),
            launch_at_startup: false,
            update_notify_enabled: true,
            eco_mode_enabled: true,
            shelf_height: 340,
            shelf_width_percent: 100,
            side_drawer_width: 396,
            popover_width: 340,
            popover_height: 420,
            card_width: 252,
            drawer_card_height: default_drawer_card_height(),
            list_row_height: default_list_row_height(),
            card_width_locked: false,
            quick_look_width: 760,
            quick_look_height: 520,
            max_history: 500,
            retention_days: 0,
            plain_text_default: false,
            rich_snapshot_enabled: false,
            image_quick_access_enabled: true,
            image_quick_access_position: "bottom-right".to_string(),
            image_quick_access_duration_ms: 5000,
            image_quick_access_sync_timer: false,
            image_quick_access_max_cards: default_image_qa_max_cards(),
            image_save_dir: String::new(),
            pin_image_size_mode: default_pin_image_size_mode(),
            pin_image_scale_percent: default_pin_image_scale_percent(),
            capsule_default_width: default_capsule_width(),
            markdown_preview_enabled: true,
            card_markdown_mode: default_card_markdown_mode(),
            novice_mode: true,
            onboarding_completed: false,
            ocr_enabled: true,
            auto_ocr_enabled: false,
            image_editor_enabled: false,
            qr_code_enabled: false,
            paste_stack_enabled: false,
            scratchpad_enabled: false,
            new_card_enabled: false,
            similar_image_search_enabled: false,
            smart_rules_enabled: false,
            pin_cards_enabled: true,
            unified_overlay_enabled: true,
            stats_enabled: false,
            wysiwyg_markdown_enabled: true,
            sensitive_protect_enabled: true,
            sensitive_ttl_seconds: 60,
            smart_rules: Vec::new(),
            ignore_apps: vec![
                "1password.exe".to_string(),
                "bitwarden.exe".to_string(),
                "keepass.exe".to_string(),
                "keepassxc.exe".to_string(),
            ],
            paused: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StackState {
    pub items: Vec<ClipboardItem>,
    pub auto_collect: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunningAppInfo {
    pub app_name: String,
    pub process_exe: String,
    pub window_title: String,
    pub icon_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TypeStat {
    pub content_type: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStat {
    pub source_app: String,
    pub source_color: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyStat {
    pub date: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardStats {
    pub total_items: i64,
    pub today_items: i64,
    pub week_items: i64,
    pub favorite_items: i64,
    pub pinned_items: i64,
    pub sensitive_items: i64,
    pub total_chars: i64,
    pub by_type: Vec<TypeStat>,
    pub top_apps: Vec<AppStat>,
    pub daily_last_7_days: Vec<DailyStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScratchpadState {
    pub content: String,
    pub auto_collect: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    pub db_size_bytes: u64,
    pub images_size_bytes: u64,
    pub image_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedCard {
    pub id: i64,
    pub item_id: Option<i64>,
    pub kind: String,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    pub capsule_w: i32,
    pub capsule_h: i32,
    pub opacity: f64,
    pub form: String, // "card" | "capsule" | "strip"
    pub dock_edge: Option<String>, // "left" | "right"
    pub always_on_top: bool,
    pub title: Option<String>,
    pub color: String, // "default" | "yellow" | "blue" | "green" | "pink" | "purple"
    #[serde(default)]
    pub extra_item_ids: Vec<i64>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedCardPatch {
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub w: Option<i32>,
    pub h: Option<i32>,
    pub capsule_w: Option<i32>,
    pub capsule_h: Option<i32>,
    pub opacity: Option<f64>,
    pub form: Option<String>,
    pub dock_edge: Option<String>,
    pub always_on_top: Option<bool>,
    pub title: Option<String>,
    pub color: Option<String>,
    pub extra_item_ids: Option<Vec<i64>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntryInfo {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub exists: bool,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub modified_ms: Option<i64>,
    pub text_preview: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupExportResult {
    pub file_path: String,
    pub item_count: usize,
    pub pinboard_count: usize,
    pub image_count: usize,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupImportResult {
    pub imported_items: usize,
    pub skipped_items: usize,
    pub imported_pinboards: usize,
    pub restored_images: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageQuickAccessPayload {
    pub item_id: i64,
    pub image_path: String,
    pub width: u32,
    pub height: u32,
    pub source_app: String,
    pub duration_ms: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewClipboardPayload {
    pub content_type: ContentType,
    pub text_content: String,
    pub preview_title: Option<String>,
    pub metadata_json: Option<String>,
    pub source_app: String,
    pub source_color: String,
    pub source_icon: Option<String>,
    #[serde(default)]
    pub is_favorite: bool,
    #[serde(default)]
    pub is_sensitive: bool,
    #[serde(default)]
    pub expires_at: Option<i64>,
    #[serde(default)]
    pub html_content: Option<String>,
    #[serde(default)]
    pub rtf_content: Option<String>,
}
