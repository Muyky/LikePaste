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
    pub preview_title: Option<String>,
    pub metadata_json: Option<String>,
    pub source_app: String,
    pub source_color: String,
    pub source_icon: Option<String>,
    pub char_count: usize,
    pub content_hash: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub pinboard_ids: Vec<i64>,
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub theme: String, // "system" | "dark" | "light"
    pub card_color_mode: String, // "app" | "type"
    pub layout_mode: String, // "bottom" | "top" | "side-right" | "side-left" | "center-spotlight" | "cursor-popover"
    pub keep_open: bool,
    pub copy_toast_enabled: bool,
    pub copy_toast_position: String, // "top-center" | "bottom-center" | "bottom-right" | "near-cursor"
    pub sound_enabled: bool,
    pub shortcut: String,
    pub paste_next_shortcut: String,
    pub pause_shortcut: String,
    pub plain_text_shortcut: String,
    pub quick_look_shortcut: String,
    pub launch_at_startup: bool,
    pub shelf_height: u32,
    pub shelf_width_percent: u32,
    pub side_drawer_width: u32,
    pub card_width: u32,
    pub quick_look_width: u32,
    pub quick_look_height: u32,
    pub max_history: usize,
    pub plain_text_default: bool,
    pub ignore_apps: Vec<String>,
    pub paused: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            card_color_mode: "app".to_string(),
            layout_mode: "bottom".to_string(),
            keep_open: false,
            copy_toast_enabled: true,
            copy_toast_position: "top-center".to_string(),
            sound_enabled: false,
            shortcut: "Alt+V".to_string(),
            paste_next_shortcut: "Alt+Shift+V".to_string(),
            pause_shortcut: "".to_string(),
            plain_text_shortcut: "Shift+Enter".to_string(),
            quick_look_shortcut: "Space".to_string(),
            launch_at_startup: false,
            shelf_height: 340,
            shelf_width_percent: 100,
            side_drawer_width: 396,
            card_width: 252,
            quick_look_width: 760,
            quick_look_height: 520,
            max_history: 500,
            plain_text_default: false,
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
pub struct BackupData {
    pub version: String,
    pub exported_at: i64,
    pub settings: AppSettings,
    pub pinboards: Vec<Pinboard>,
    pub pinned_items: Vec<ClipboardItem>,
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
}
