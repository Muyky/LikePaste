mod clipboard;
mod db;
mod image_meta;
mod img_protocol;
mod logger;
mod models;
mod ocr;
mod overlay;
mod rich_paste;
mod smart_detect;
mod win32_helper;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::db::Database;
use crate::models::{
    AppSettings, ClipboardItem, ClipboardStats, ContentType, ImageQuickAccessPayload,
    Pinboard, RunningAppInfo, ScratchpadState, StackState, StorageInfo,
};
use crate::smart_detect::{SmartActionButton, SmartActionPayload};
use crate::win32_helper::platform;

static TOAST_SEQ: AtomicU64 = AtomicU64::new(0);
static POPUP_MENU_SEQ: AtomicU64 = AtomicU64::new(1);
static CTRL_PIN_DRAG_ACTIVE: AtomicBool = AtomicBool::new(false);
static OVERLAY_COORD: std::sync::LazyLock<Mutex<overlay::OverlayCoordinator>> =
    std::sync::LazyLock::new(|| Mutex::new(overlay::OverlayCoordinator::new()));
static PENDING_OVERLAY_MODE: std::sync::LazyLock<Mutex<Option<serde_json::Value>>> =
    std::sync::LazyLock::new(|| Mutex::new(None));

fn set_pending_overlay_mode(val: Option<serde_json::Value>) {
    if let Ok(mut pending) = PENDING_OVERLAY_MODE.lock() {
        *pending = val;
    }
}

fn emit_unified_overlay_mode(win: &tauri::WebviewWindow, payload: serde_json::Value) {
    set_pending_overlay_mode(Some(payload.clone()));
    let _ = win.emit("overlay-mode", payload);
}

fn is_unified_overlay_enabled(app: &AppHandle) -> bool {
    app.try_state::<AppState>()
        .map(|st| st.db.get_settings().unified_overlay_enabled)
        .unwrap_or(true)
}

fn hide_unified_overlay(
    app: &AppHandle,
    expected_mode: overlay::OverlayMode,
    expected_gen: Option<u64>,
) {
    let Some(next_gen) = OVERLAY_COORD
        .lock()
        .ok()
        .and_then(|mut coord| coord.try_release(expected_mode, expected_gen))
    else {
        return;
    };
    set_pending_overlay_mode(None);
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.emit(
            "overlay-mode",
            serde_json::json!({ "mode": "idle", "gen": next_gen }),
        );
        // Re-check generation right before native hide so a concurrent try_acquire is never hidden
        let still_idle = OVERLAY_COORD
            .lock()
            .ok()
            .map(|c| c.gen() == next_gen)
            .unwrap_or(false);
        if !still_idle {
            return;
        }
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            platform::hide_window_direct(hwnd.0 as isize);
            platform::make_window_click_through_no_activate(hwnd.0 as isize);
        }
        let _ = win.hide();
        set_webview_low_memory(&win, true);
    }
}

fn force_hide_unified_overlay(app: &AppHandle) {
    let next_gen = OVERLAY_COORD
        .lock()
        .ok()
        .map(|mut coord| coord.force_idle())
        .unwrap_or(0);
    set_pending_overlay_mode(None);
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.emit(
            "overlay-mode",
            serde_json::json!({ "mode": "idle", "gen": next_gen }),
        );
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            platform::hide_window_direct(hwnd.0 as isize);
            platform::make_window_click_through_no_activate(hwnd.0 as isize);
        }
        let _ = win.hide();
        set_webview_low_memory(&win, true);
    }
}
static CAPSULE_PREVIEW_ANCHORS: std::sync::LazyLock<
    Mutex<std::collections::HashMap<i64, (i32, i32)>>,
> = std::sync::LazyLock::new(|| Mutex::new(std::collections::HashMap::new()));
static PENDING_POPUP_MENU: std::sync::LazyLock<Mutex<Option<PopupMenuPayload>>> =
    std::sync::LazyLock::new(|| Mutex::new(None));

#[derive(Clone, Copy, PartialEq, Eq)]
enum WindowStatus {
    Creating,
    Ready,
    Destroying,
}

struct WindowSlot {
    status: WindowStatus,
    gen: u64,
    instance_gen: u64,
}

static WINDOW_LIFECYCLE: std::sync::LazyLock<Mutex<std::collections::HashMap<String, WindowSlot>>> =
    std::sync::LazyLock::new(|| Mutex::new(std::collections::HashMap::new()));
static PENDING_SMART_ACTION: std::sync::LazyLock<Mutex<Option<(SmartActionPayload, String)>>> =
    std::sync::LazyLock::new(|| Mutex::new(None));
static PENDING_IMAGE_QA: std::sync::LazyLock<Mutex<Option<(Vec<ImageQuickAccessPayload>, String)>>> =
    std::sync::LazyLock::new(|| Mutex::new(None));
static PENDING_POPUP_BOUNDS: std::sync::LazyLock<Mutex<Option<(i32, i32, i32, i32)>>> =
    std::sync::LazyLock::new(|| Mutex::new(None));
static MAIN_SUSPEND_GEN: AtomicU64 = AtomicU64::new(0);
static IMAGE_QA_LAST_POS: std::sync::LazyLock<Mutex<String>> =
    std::sync::LazyLock::new(|| Mutex::new("bottom-right".to_string()));
static SMART_ACTION_LAST_POS: std::sync::LazyLock<Mutex<String>> =
    std::sync::LazyLock::new(|| Mutex::new("bottom-right".to_string()));

fn set_webview_low_memory(win: &tauri::WebviewWindow, low: bool) {
    #[cfg(target_os = "windows")]
    {
        let _ = win.with_webview(move |wv| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
            };
            use windows_core::Interface;
            if let Ok(core) = wv.controller().CoreWebView2() {
                if let Ok(core19) = core.cast::<ICoreWebView2_19>() {
                    let level = if low {
                        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                    } else {
                        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                    };
                    let _ = core19.SetMemoryUsageTargetLevel(level);
                }
            }
        });
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (win, low);
}

fn resume_webview(win: &tauri::WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        let _ = win.with_webview(|wv| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                ICoreWebView2_19, ICoreWebView2_3, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
            };
            use windows_core::Interface;
            if let Ok(core) = wv.controller().CoreWebView2() {
                if let Ok(core3) = core.cast::<ICoreWebView2_3>() {
                    let _ = core3.Resume();
                }
                if let Ok(core19) = core.cast::<ICoreWebView2_19>() {
                    let _ = core19
                        .SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL);
                }
            }
        });
    }
    #[cfg(not(target_os = "windows"))]
    let _ = win;
}

fn suspend_main_webview_guarded(app: &AppHandle, expected_gen: u64) {
    #[cfg(target_os = "windows")]
    {
        if let Some(win) = app.get_webview_window("main") {
            let app_c = app.clone();
            let _ = win.with_webview(move |wv| unsafe {
                use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
                use webview2_com::TrySuspendCompletedHandler;
                use windows_core::Interface;
                if let Ok(core) = wv.controller().CoreWebView2() {
                    if let Ok(core3) = core.cast::<ICoreWebView2_3>() {
                        let core3_resume = core3.clone();
                        let app_cb = app_c.clone();
                        let handler = TrySuspendCompletedHandler::create(Box::new(
                            move |_hr, _ok| {
                                let main_visible = app_cb
                                    .get_webview_window("main")
                                    .and_then(|w| w.is_visible().ok())
                                    .unwrap_or(false);
                                if MAIN_SUSPEND_GEN.load(Ordering::SeqCst) != expected_gen
                                    && main_visible
                                {
                                    let _ = core3_resume.Resume();
                                }
                                Ok(())
                            },
                        ));
                        let _ = core3.TrySuspend(&handler);
                    }
                }
            });
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, expected_gen);
}

fn get_window_status(label: &str) -> Option<WindowStatus> {
    WINDOW_LIFECYCLE
        .lock()
        .ok()
        .and_then(|m| m.get(label).map(|s| s.status))
}

fn mark_window_creating(label: &str) -> bool {
    let Ok(mut map) = WINDOW_LIFECYCLE.lock() else {
        return false;
    };
    if let Some(slot) = map.get(label) {
        if matches!(
            slot.status,
            WindowStatus::Creating | WindowStatus::Ready | WindowStatus::Destroying
        ) {
            return false;
        }
    }
    let next_gen = map.get(label).map(|s| s.gen.saturating_add(1)).unwrap_or(1);
    let next_inst = map
        .get(label)
        .map(|s| s.instance_gen.saturating_add(1))
        .unwrap_or(1);
    map.insert(
        label.to_string(),
        WindowSlot {
            status: WindowStatus::Creating,
            gen: next_gen,
            instance_gen: next_inst,
        },
    );
    true
}

fn clear_window_slot(label: &str) {
    if let Ok(mut map) = WINDOW_LIFECYCLE.lock() {
        map.remove(label);
    }
}

fn clear_window_slot_if_instance(label: &str, expected_instance_gen: u64) {
    if let Ok(mut map) = WINDOW_LIFECYCLE.lock() {
        let matches_inst = map
            .get(label)
            .map(|s| s.instance_gen == expected_instance_gen)
            .unwrap_or(false);
        if matches_inst {
            map.remove(label);
        }
    }
}

fn bump_window_gen(label: &str) -> u64 {
    let Ok(mut map) = WINDOW_LIFECYCLE.lock() else {
        return 1;
    };
    let entry = map.entry(label.to_string()).or_insert(WindowSlot {
        status: WindowStatus::Ready,
        gen: 0,
        instance_gen: 1,
    });
    entry.gen = entry.gen.saturating_add(1);
    entry.gen
}

fn is_window_ready(label: &str) -> bool {
    WINDOW_LIFECYCLE
        .lock()
        .ok()
        .and_then(|m| m.get(label).map(|s| s.status == WindowStatus::Ready))
        .unwrap_or(false)
}

fn destroy_window_now(app: &AppHandle, label: &str) {
    let destroy_inst = if let Ok(mut map) = WINDOW_LIFECYCLE.lock() {
        if let Some(slot) = map.get_mut(label) {
            if slot.status == WindowStatus::Destroying {
                return;
            }
            slot.status = WindowStatus::Destroying;
            slot.gen = slot.gen.saturating_add(1);
            Some(slot.instance_gen)
        } else {
            None
        }
    } else {
        None
    };
    if label == "quicklook" {
        if let Some(state) = app.try_state::<AppState>() {
            if let Ok(mut slot) = state.quicklook_item.lock() {
                *slot = None;
            }
        }
        let _ = app.emit_to("main", "quicklook-closed", ());
    }
    let app_c = app.clone();
    let lbl = label.to_string();
    tauri::async_runtime::spawn(async move {
        if let Some(w) = app_c.get_webview_window(&lbl) {
            let _ = w.destroy();
        }
        if let Some(inst) = destroy_inst {
            clear_window_slot_if_instance(&lbl, inst);
        } else {
            clear_window_slot(&lbl);
        }
        if lbl == "image_quick_access" {
            let taken = PENDING_IMAGE_QA
                .lock()
                .ok()
                .and_then(|mut guard| guard.take());
            if let Some((payloads, pos)) = taken {
                if !payloads.is_empty() {
                    show_image_quick_access_batch(&app_c, payloads, &pos);
                }
            }
        } else if lbl == "smart_action" {
            let taken = PENDING_SMART_ACTION
                .lock()
                .ok()
                .and_then(|mut guard| guard.take());
            if let Some((payload, pos)) = taken {
                show_smart_action(&app_c, payload, &pos);
            }
        }
    });
}

fn schedule_idle_reaper(app: &AppHandle, label: &str, delay_secs: u64) {
    let target_gen = bump_window_gen(label);
    let app_c = app.clone();
    let lbl = label.to_string();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(delay_secs));
        let should_destroy = {
            let Ok(map) = WINDOW_LIFECYCLE.lock() else {
                return;
            };
            match map.get(&lbl) {
                Some(slot) if slot.status == WindowStatus::Ready && slot.gen == target_gen => true,
                _ => false,
            }
        };
        if !should_destroy {
            return;
        }
        let still_hidden = app_c
            .get_webview_window(&lbl)
            .and_then(|w| w.is_visible().ok())
            .map(|vis| !vis)
            .unwrap_or(false);
        if still_hidden {
            destroy_window_now(&app_c, &lbl);
        }
    });
}

fn attach_flush_on_close(
    app: &AppHandle,
    win: &tauri::WebviewWindow,
    label: &'static str,
    needs_flush: bool,
) {
    let attached_instance_gen = WINDOW_LIFECYCLE
        .lock()
        .ok()
        .and_then(|m| m.get(label).map(|s| s.instance_gen))
        .unwrap_or(0);
    let app_h = app.clone();
    win.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            let already_destroying = WINDOW_LIFECYCLE
                .lock()
                .ok()
                .and_then(|m| m.get(label).map(|s| s.status == WindowStatus::Destroying))
                .unwrap_or(false);
            if already_destroying {
                return;
            }
            api.prevent_close();
            if needs_flush {
                let target_gen = bump_window_gen(label);
                let _ = app_h.emit_to(label, "flush-and-destroy", ());
                let app_fb = app_h.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(1500));
                    let still_alive = WINDOW_LIFECYCLE
                        .lock()
                        .ok()
                        .and_then(|m| {
                            m.get(label)
                                .map(|s| s.status != WindowStatus::Destroying && s.gen == target_gen)
                        })
                        .unwrap_or(false);
                    if still_alive {
                        destroy_window_now(&app_fb, label);
                    }
                });
            } else {
                destroy_window_now(&app_h, label);
            }
        } else if let WindowEvent::Destroyed = event {
            clear_window_slot_if_instance(label, attached_instance_gen);
        }
    });
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemCreatedPayload {
    pub item: ClipboardItem,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemUpdatedPayload {
    pub item: ClipboardItem,
    pub changed: Vec<String>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemDeletedPayload {
    pub ids: Vec<i64>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShelfRefreshPayload {
    pub reason: String,
}

pub fn emit_item_created(app: &AppHandle, item: ClipboardItem) {
    let _ = app.emit("item-created", ItemCreatedPayload { item });
}

pub fn emit_item_updated(app: &AppHandle, item: ClipboardItem, changed: &[&str]) {
    let _ = app.emit(
        "item-updated",
        ItemUpdatedPayload {
            item,
            changed: changed.iter().map(|s| (*s).to_string()).collect(),
        },
    );
}

pub fn emit_item_deleted(app: &AppHandle, ids: Vec<i64>) {
    if ids.is_empty() {
        return;
    }
    let _ = app.emit("item-deleted", ItemDeletedPayload { ids });
}

pub fn emit_shelf_refresh(app: &AppHandle, reason: &str) {
    let _ = app.emit(
        "shelf-refresh",
        ShelfRefreshPayload {
            reason: reason.to_string(),
        },
    );
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PopupMenuItemSpec {
    pub id: String,
    pub label: String,
    pub icon: Option<String>,
    pub checked: Option<bool>,
    pub danger: Option<bool>,
    pub separator_before: Option<bool>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PopupMenuPayload {
    pub seq: u64,
    pub menu_kind: String,
    pub target_id: Option<i64>,
    pub items: Vec<PopupMenuItemSpec>,
}

const TOAST_LOGICAL_WIDTH: f64 = 240.0;
const TOAST_LOGICAL_HEIGHT: f64 = 38.0;
const CTRL_GHOST_LOGICAL_WIDTH: f64 = 240.0;
const CTRL_GHOST_LOGICAL_HEIGHT: f64 = 44.0;
const STRIP_RETRACTED_W: f64 = 18.0;
const STRIP_RETRACTED_H: f64 = 72.0;
const STRIP_PEEK_W: f64 = 204.0;
const STRIP_PEEK_H: f64 = 56.0;
const SMART_ACTION_LOGICAL_WIDTH: f64 = 440.0;
const SMART_ACTION_LOGICAL_HEIGHT: f64 = 56.0;
const IMAGE_QA_LOGICAL_WIDTH: f64 = 280.0;
const IMAGE_QA_CARD_HEIGHT: f64 = 168.0;
const IMAGE_QA_CARD_GAP: f64 = 12.0;
const IMAGE_QA_SHADOW_PAD: f64 = 32.0;

fn compute_single_image_qa_card_size(img_w: u32, img_h: u32) -> (f64, f64) {
    if img_w == 0 || img_h == 0 {
        return (240.0, 152.0);
    }
    let max_w = 300.0;
    let max_h = 240.0;
    let min_w = 156.0;
    let min_h = 108.0;
    let iw = img_w as f64;
    let ih = img_h as f64;
    let fit = (max_w / iw).min(max_h / ih).min(1.0);
    let mut w = iw * fit;
    let mut h = ih * fit;
    if w < min_w && h < min_h {
        let up = (min_w / w).max(min_h / h).min((max_w / w).min(max_h / h));
        w *= up;
        h *= up;
    }
    (w.clamp(min_w, max_w), h.clamp(min_h, max_h))
}

fn position_image_qa_window(
    win: &tauri::WebviewWindow,
    card_count: usize,
    logical_w_override: Option<f64>,
    logical_h_override: Option<f64>,
    position: &str,
    anchor_to_current_monitor: bool,
) {
    let count = card_count.clamp(1, 8);
    let logical_w = logical_w_override
        .unwrap_or(IMAGE_QA_LOGICAL_WIDTH)
        .clamp(180.0, 360.0);
    let logical_h = logical_h_override.unwrap_or_else(|| {
        IMAGE_QA_SHADOW_PAD
            + (count as f64) * IMAGE_QA_CARD_HEIGHT
            + ((count.saturating_sub(1)) as f64) * IMAGE_QA_CARD_GAP
    });

    let current_rect = if anchor_to_current_monitor {
        win.outer_position().ok().zip(win.outer_size().ok()).map(|(p, s)| {
            (p.x, p.y, s.width as i32, s.height as i32)
        })
    } else {
        None
    };

    let work_opt = current_rect
        .and_then(|(cx, cy, cw, ch)| {
            platform::get_monitor_work_area_at_point(cx + cw / 2, cy + ch / 2)
        })
        .or_else(platform::get_cursor_monitor_work_area);

    if let Some(work) = work_opt {
        let sf = work.scale_factor.max(1.0);
        let max_w = ((work.width as f64) * 0.34).round() as i32;
        let max_h = ((work.height as f64) * 0.85).round() as i32;
        let w = ((logical_w * sf).round() as i32).min(max_w.max(180));
        let h = ((logical_h * sf).round() as i32).min(max_h.max(140));
        let margin = (10.0 * sf).round() as i32;

        let (x, y) = match position {
            "top-left" => (work.x + margin, work.y + margin),
            "top-right" => (work.x + work.width - w - margin, work.y + margin),
            "top-center" => (work.x + (work.width - w) / 2, work.y + margin),
            "bottom-left" => (work.x + margin, work.y + work.height - h - margin),
            "bottom-center" => (work.x + (work.width - w) / 2, work.y + work.height - h - margin),
            "near-cursor" => {
                if let Some((cur_x, cur_y, _, _)) = current_rect.filter(|_| anchor_to_current_monitor) {
                    (
                        cur_x.clamp(work.x + 8, (work.x + work.width - w - 8).max(work.x + 8)),
                        cur_y.clamp(work.y + 8, (work.y + work.height - h - 8).max(work.y + 8)),
                    )
                } else if let Some((cx, cy)) = platform::get_cursor_position() {
                    let offset = (16.0 * sf).round() as i32;
                    let raw_x = if cx + offset + w > work.x + work.width - margin {
                        cx - w - offset
                    } else {
                        cx + offset
                    };
                    let raw_y = if cy + offset + h > work.y + work.height - margin {
                        cy - h - offset
                    } else {
                        cy + offset
                    };
                    (
                        raw_x.clamp(work.x + 8, (work.x + work.width - w - 8).max(work.x + 8)),
                        raw_y.clamp(work.y + 8, (work.y + work.height - h - 8).max(work.y + 8)),
                    )
                } else {
                    (work.x + work.width - w - margin, work.y + work.height - h - margin)
                }
            }
            _ => (work.x + work.width - w - margin, work.y + work.height - h - margin),
        };

        #[cfg(target_os = "windows")]
        {
            if let Ok(hwnd) = win.hwnd() {
                platform::set_window_bounds_atomic(hwnd.0 as isize, x, y, w, h);
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = win.set_position(PhysicalPosition::new(x, y));
            let _ = win.set_size(PhysicalSize::new(w as u32, h as u32));
        }
    }
}

fn is_main_or_quicklook_visible(app: &AppHandle) -> bool {
    let main_vis = app
        .get_webview_window("main")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    let ql_vis = app
        .get_webview_window("quicklook")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    main_vis || ql_vis
}

pub fn show_image_quick_access_batch(
    app: &AppHandle,
    payloads: Vec<ImageQuickAccessPayload>,
    position: &str,
) {
    if payloads.is_empty() || is_main_or_quicklook_visible(app) {
        return;
    }
    logger::log_line("INFO", &format!("show_image_quick_access_batch count={} pos={}", payloads.len(), position));
    if let Some(smart) = app.get_webview_window("smart_action") {
        let _ = smart.hide();
        set_webview_low_memory(&smart, true);
        schedule_idle_reaper(app, "smart_action", 30);
    }
    if let Ok(mut p) = IMAGE_QA_LAST_POS.lock() {
        *p = position.to_string();
    }
    if is_unified_overlay_enabled(app) {
        let mut prev_mode = overlay::OverlayMode::Idle;
        let gen_opt = OVERLAY_COORD.lock().ok().and_then(|mut c| {
            prev_mode = c.mode();
            c.try_acquire(overlay::OverlayMode::ImageQuickAccess)
        });
        let Some(gen) = gen_opt else {
            return;
        };
        if let Some(win) = app.get_webview_window("overlay") {
            let already_in_qa = prev_mode == overlay::OverlayMode::ImageQuickAccess && win.is_visible().unwrap_or(false);
            if !already_in_qa {
                if let Ok(mut pending) = PENDING_IMAGE_QA.lock() {
                    let entry = pending.get_or_insert_with(|| (Vec::new(), position.to_string()));
                    entry.0.extend(payloads.clone());
                    entry.1 = position.to_string();
                }
            }
            set_webview_low_memory(&win, false);
            if !already_in_qa {
                let first = &payloads[0];
                let (cw, ch) = compute_single_image_qa_card_size(first.width, first.height);
                let (lw, lh) = if payloads.len() == 1 {
                    (Some(cw + IMAGE_QA_SHADOW_PAD), Some(ch + IMAGE_QA_SHADOW_PAD))
                } else {
                    (None, None)
                };
                position_image_qa_window(&win, payloads.len(), lw, lh, position, false);
            }
            emit_unified_overlay_mode(
                &win,
                serde_json::json!({ "mode": "image-quick-access", "gen": gen }),
            );
            if already_in_qa {
                let _ = win.emit("image-quick-access-show-batch", &payloads);
            }
            #[cfg(target_os = "windows")]
            if let Ok(hwnd) = win.hwnd() {
                let is_dark = resolve_is_dark_theme(&app.state::<AppState>().db.get_settings().theme);
                platform::clear_window_pill_region(hwnd.0 as isize);
                platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
                platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                platform::make_window_no_activate_clickable(hwnd.0 as isize);
                platform::show_window_no_activate(hwnd.0 as isize);
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = win.show();
            }
            return;
        }
    }
    if is_window_ready("image_quick_access") {
        if let Some(win) = app.get_webview_window("image_quick_access") {
            bump_window_gen("image_quick_access");
            set_webview_low_memory(&win, false);
            if !win.is_visible().unwrap_or(false) {
                let first = &payloads[0];
                let (cw, ch) = compute_single_image_qa_card_size(first.width, first.height);
                let (lw, lh) = if payloads.len() == 1 {
                    (Some(cw + IMAGE_QA_SHADOW_PAD), Some(ch + IMAGE_QA_SHADOW_PAD))
                } else {
                    (None, None)
                };
                position_image_qa_window(&win, payloads.len(), lw, lh, position, false);
            }
            let _ = win.emit("image-quick-access-show-batch", &payloads);
            #[cfg(target_os = "windows")]
            {
                if let Ok(hwnd) = win.hwnd() {
                    platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                    platform::make_window_no_activate_clickable(hwnd.0 as isize);
                    platform::show_window_no_activate(hwnd.0 as isize);
                }
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = win.show();
            }
            return;
        }
    }

    if let Ok(mut pending) = PENDING_IMAGE_QA.lock() {
        let entry = pending.get_or_insert_with(|| (Vec::new(), position.to_string()));
        entry.0.extend(payloads);
        entry.1 = position.to_string();
    }
    if mark_window_creating("image_quick_access") {
        let app_c = app.clone();
        tauri::async_runtime::spawn(async move {
            let res = tauri::WebviewWindowBuilder::new(
                &app_c,
                "image_quick_access",
                tauri::WebviewUrl::App("index.html?view=image-quick-access".into()),
            )
            .title("LikePaste Image Quick Access")
            .inner_size(292.0, 172.0)
            .resizable(false)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .visible(false)
            .shadow(false)
            .build();
            match res {
                Ok(win) => {
                    #[cfg(target_os = "windows")]
                    if let Ok(hwnd) = win.hwnd() {
                        platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                        platform::make_window_no_activate_clickable(hwnd.0 as isize);
                    }
                    attach_flush_on_close(&app_c, &win, "image_quick_access", false);
                }
                Err(_) => clear_window_slot("image_quick_access"),
            }
        });
    }
}

pub fn show_image_quick_access(app: &AppHandle, payload: ImageQuickAccessPayload, position: &str) {
    show_image_quick_access_batch(app, vec![payload], position);
}

pub fn show_smart_action(app: &AppHandle, payload: SmartActionPayload, position: &str) {
    if is_main_or_quicklook_visible(app) {
        return;
    }
    if let Some(qa) = app.get_webview_window("image_quick_access") {
        let _ = qa.emit("image-quick-access-clear", ());
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = qa.hwnd() {
            platform::hide_window_direct(hwnd.0 as isize);
        }
        let _ = qa.hide();
        destroy_window_now(app, "image_quick_access");
    }
    if let Ok(mut p) = SMART_ACTION_LAST_POS.lock() {
        *p = position.to_string();
    }
    if is_unified_overlay_enabled(app) {
        let mut prev_mode = overlay::OverlayMode::Idle;
        let gen_opt = OVERLAY_COORD.lock().ok().and_then(|mut c| {
            prev_mode = c.mode();
            c.try_acquire(overlay::OverlayMode::SmartAction)
        });
        let Some(gen) = gen_opt else {
            return;
        };
        if let Some(win) = app.get_webview_window("overlay") {
            let already_in_sa = prev_mode == overlay::OverlayMode::SmartAction && win.is_visible().unwrap_or(false);
            if !already_in_sa {
                if let Ok(mut pending) = PENDING_SMART_ACTION.lock() {
                    *pending = Some((payload.clone(), position.to_string()));
                }
            }
            set_webview_low_memory(&win, false);
            position_smart_action_window(&win, position);
            emit_unified_overlay_mode(
                &win,
                serde_json::json!({ "mode": "smart-action", "gen": gen }),
            );
            if already_in_sa {
                let _ = win.emit("smart-action-show", payload);
            }
            #[cfg(target_os = "windows")]
            if let Ok(hwnd) = win.hwnd() {
                platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                platform::make_window_no_activate_clickable(hwnd.0 as isize);
                platform::show_window_no_activate(hwnd.0 as isize);
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = win.show();
            }
            return;
        }
    }
    if is_window_ready("smart_action") {
        if let Some(win) = app.get_webview_window("smart_action") {
            bump_window_gen("smart_action");
            set_webview_low_memory(&win, false);
            position_smart_action_window(&win, position);
            let _ = win.emit("smart-action-show", payload);
            #[cfg(target_os = "windows")]
            {
                if let Ok(hwnd) = win.hwnd() {
                    platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                    platform::make_window_no_activate_clickable(hwnd.0 as isize);
                    platform::show_window_no_activate(hwnd.0 as isize);
                }
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = win.show();
            }
            return;
        }
    }

    if let Ok(mut pending) = PENDING_SMART_ACTION.lock() {
        *pending = Some((payload, position.to_string()));
    }
    if mark_window_creating("smart_action") {
        let app_c = app.clone();
        tauri::async_runtime::spawn(async move {
            let res = tauri::WebviewWindowBuilder::new(
                &app_c,
                "smart_action",
                tauri::WebviewUrl::App("index.html?view=smart-action".into()),
            )
            .title("LikePaste Smart Action")
            .inner_size(SMART_ACTION_LOGICAL_WIDTH, SMART_ACTION_LOGICAL_HEIGHT)
            .resizable(false)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .visible(false)
            .shadow(false)
            .build();
            match res {
                Ok(win) => {
                    #[cfg(target_os = "windows")]
                    if let Ok(hwnd) = win.hwnd() {
                        platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                        platform::make_window_no_activate_clickable(hwnd.0 as isize);
                    }
                    attach_flush_on_close(&app_c, &win, "smart_action", false);
                }
                Err(_) => clear_window_slot("smart_action"),
            }
        });
    }
}

fn position_smart_action_window_with_size(
    win: &tauri::WebviewWindow,
    position: &str,
    logical_w: f64,
    logical_h: f64,
) {
    if let Some(work) = platform::get_cursor_monitor_work_area() {
        let w = (logical_w * work.scale_factor).round() as i32;
        let h = (logical_h * work.scale_factor).round() as i32;
        let margin = (10.0 * work.scale_factor).round() as i32;

        let (x, y) = match position {
            "top-left" => (work.x + margin, work.y + margin),
            "top-right" => (work.x + work.width - w - margin, work.y + margin),
            "top-center" => (work.x + (work.width - w) / 2, work.y + margin),
            "bottom-left" => (work.x + margin, work.y + work.height - h - margin),
            "bottom-center" => (work.x + (work.width - w) / 2, work.y + work.height - h - margin),
            "near-cursor" => {
                if let Some((cx, cy)) = platform::get_cursor_position() {
                    let offset = (16.0 * work.scale_factor).round() as i32;
                    let raw_x = if cx + offset + w > work.x + work.width - margin {
                        cx - w - offset
                    } else {
                        cx + offset
                    };
                    let raw_y = if cy + offset + h > work.y + work.height - margin {
                        cy - h - offset
                    } else {
                        cy + offset
                    };
                    (
                        raw_x.clamp(work.x + 8, (work.x + work.width - w - 8).max(work.x + 8)),
                        raw_y.clamp(work.y + 8, (work.y + work.height - h - 8).max(work.y + 8)),
                    )
                } else {
                    (work.x + work.width - w - margin, work.y + work.height - h - margin)
                }
            }
            _ => (work.x + work.width - w - margin, work.y + work.height - h - margin),
        };

        let target_pos = PhysicalPosition::new(x, y);
        let target_size = PhysicalSize::new(w as u32, h as u32);
        let _ = win.set_position(target_pos);
        let _ = win.set_size(target_size);
        let _ = win.set_position(target_pos);
    }
}

fn position_smart_action_window(win: &tauri::WebviewWindow, position: &str) {
    position_smart_action_window_with_size(
        win,
        position,
        SMART_ACTION_LOGICAL_WIDTH,
        SMART_ACTION_LOGICAL_HEIGHT,
    );
}

pub fn show_copy_toast(app: &AppHandle, item: ClipboardItem, position: &str) {
    if CTRL_PIN_DRAG_ACTIVE.load(Ordering::SeqCst) {
        return;
    }
    let Some(toast) = app
        .get_webview_window("overlay")
        .or_else(|| app.get_webview_window("toast"))
    else {
        return;
    };
    let is_unified = toast.label() == "overlay";
    let overlay_gen = if is_unified {
        let Some(g) = OVERLAY_COORD
            .lock()
            .ok()
            .and_then(|mut c| c.try_acquire(overlay::OverlayMode::Toast))
        else {
            return;
        };
        Some(g)
    } else {
        None
    };

    if let Some(work) = platform::get_cursor_monitor_work_area() {
        let w = (TOAST_LOGICAL_WIDTH * work.scale_factor).round() as i32;
        let h = (TOAST_LOGICAL_HEIGHT * work.scale_factor).round() as i32;
        let margin = (24.0 * work.scale_factor).round() as i32;

        let (x, y) = match position {
            "bottom-center" => (work.x + (work.width - w) / 2, work.y + work.height - h - margin),
            "bottom-right" => (work.x + work.width - w - margin, work.y + work.height - h - margin),
            "near-cursor" => {
                if let Some((cx, cy)) = platform::get_cursor_position() {
                    let offset = (18.0 * work.scale_factor).round() as i32;
                    let raw_x = cx + offset;
                    let raw_y = cy + offset;
                    let clamped_x = raw_x.clamp(work.x + 8, work.x + work.width - w - 8);
                    let clamped_y = raw_y.clamp(work.y + 8, work.y + work.height - h - 8);
                    (clamped_x, clamped_y)
                } else {
                    (work.x + (work.width - w) / 2, work.y + margin)
                }
            }
            _ => (work.x + (work.width - w) / 2, work.y + margin), // "top-center"
        };

        let target_pos = PhysicalPosition::new(x, y);
        let target_size = PhysicalSize::new(w as u32, h as u32);
        let _ = toast.set_position(target_pos);
        let _ = toast.set_size(target_size);
        let _ = toast.set_position(target_pos);
    }

    if is_unified {
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = toast.hwnd() {
            let is_dark = resolve_is_dark_theme(&app.state::<AppState>().db.get_settings().theme);
            platform::clear_window_pill_region(hwnd.0 as isize);
            platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
            platform::remove_window_border_artifacts(hwnd.0 as isize, false);
        }
        emit_unified_overlay_mode(
            &toast,
            serde_json::json!({
                "mode": "toast",
                "gen": overlay_gen.unwrap_or(0),
                "payload": { "kind": "copy", "item": &item }
            }),
        );
    } else {
        let _ = toast.emit("copy-toast", item);
    }
    set_webview_low_memory(&toast, false);

    #[cfg(target_os = "windows")]
    {
        if let Ok(hwnd) = toast.hwnd() {
            platform::make_window_click_through_no_activate(hwnd.0 as isize);
            platform::show_window_no_activate(hwnd.0 as isize);
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = toast.show();
    }

    let seq = TOAST_SEQ.fetch_add(1, Ordering::SeqCst) + 1;
    let app_clone = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(860));
        if TOAST_SEQ.load(Ordering::SeqCst) == seq {
            if is_unified {
                hide_unified_overlay(&app_clone, overlay::OverlayMode::Toast, overlay_gen);
            } else if let Some(t) = app_clone.get_webview_window("toast") {
                #[cfg(target_os = "windows")]
                {
                    if let Ok(hwnd) = t.hwnd() {
                        platform::hide_window_direct(hwnd.0 as isize);
                    }
                }
                let _ = t.hide();
                set_webview_low_memory(&t, true);
            }
        }
    });
}

pub fn show_system_notice_toast(app: &AppHandle, message: &str) {
    let Some(toast) = app
        .get_webview_window("overlay")
        .or_else(|| app.get_webview_window("toast"))
    else {
        return;
    };
    let is_unified = toast.label() == "overlay";
    let overlay_gen = if is_unified {
        let Some(g) = OVERLAY_COORD
            .lock()
            .ok()
            .and_then(|mut c| c.try_acquire(overlay::OverlayMode::Toast))
        else {
            return;
        };
        Some(g)
    } else {
        None
    };
    if let Some(work) = platform::get_cursor_monitor_work_area() {
        let w = (360.0 * work.scale_factor).round() as i32;
        let h = (42.0 * work.scale_factor).round() as i32;
        let margin = (24.0 * work.scale_factor).round() as i32;
        let x = work.x + (work.width - w) / 2;
        let y = work.y + margin;
        let target_pos = PhysicalPosition::new(x, y);
        let target_size = PhysicalSize::new(w as u32, h as u32);
        let _ = toast.set_position(target_pos);
        let _ = toast.set_size(target_size);
        let _ = toast.set_position(target_pos);
    }
    if is_unified {
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = toast.hwnd() {
            let is_dark = resolve_is_dark_theme(&app.state::<AppState>().db.get_settings().theme);
            platform::clear_window_pill_region(hwnd.0 as isize);
            platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
            platform::remove_window_border_artifacts(hwnd.0 as isize, false);
        }
        emit_unified_overlay_mode(
            &toast,
            serde_json::json!({
                "mode": "toast",
                "gen": overlay_gen.unwrap_or(0),
                "payload": { "kind": "notice", "message": message }
            }),
        );
    } else {
        let _ = toast.emit("system-notice-toast", serde_json::json!({ "message": message }));
    }
    set_webview_low_memory(&toast, false);

    #[cfg(target_os = "windows")]
    {
        if let Ok(hwnd) = toast.hwnd() {
            platform::make_window_click_through_no_activate(hwnd.0 as isize);
            platform::show_window_no_activate(hwnd.0 as isize);
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = toast.show();
    }

    let seq = TOAST_SEQ.fetch_add(1, Ordering::SeqCst) + 1;
    let app_clone = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(2600));
        if TOAST_SEQ.load(Ordering::SeqCst) == seq {
            if is_unified {
                hide_unified_overlay(&app_clone, overlay::OverlayMode::Toast, overlay_gen);
            } else if let Some(t) = app_clone.get_webview_window("toast") {
                #[cfg(target_os = "windows")]
                {
                    if let Ok(hwnd) = t.hwnd() {
                        platform::hide_window_direct(hwnd.0 as isize);
                    }
                }
                let _ = t.hide();
                set_webview_low_memory(&t, true);
            }
        }
    });
}

fn elevated_paste_notice_text(app: &AppHandle) -> &'static str {
    let is_en = app
        .try_state::<AppState>()
        .map(|s| s.db.get_settings().language == "en-US")
        .unwrap_or(false);
    if is_en {
        "Target window runs as Administrator — copied, press Ctrl+V to paste"
    } else {
        "目标窗口为管理员权限，已复制到剪贴板，请按 Ctrl+V 手动粘贴"
    }
}

struct AppState {
    db: Arc<Database>,
    db_path: PathBuf,
    quicklook_item: Mutex<Option<ClipboardItem>>,
    quicklook_mode: Mutex<String>,
    keep_open: AtomicBool,
    stack_items: Mutex<Vec<ClipboardItem>>,
    stack_auto_collect: AtomicBool,
    scratchpad_auto_collect: AtomicBool,
    dragging_item: Mutex<Option<ClipboardItem>>,
}

const SETTINGS_LOGICAL_WIDTH: f64 = 780.0;
const SETTINGS_LOGICAL_HEIGHT: f64 = 600.0;
const ONBOARDING_LOGICAL_WIDTH: f64 = 660.0;
const ONBOARDING_LOGICAL_HEIGHT: f64 = 520.0;
const STACK_LOGICAL_WIDTH: f64 = 380.0;
const STACK_LOGICAL_HEIGHT: f64 = 520.0;
const SCRATCHPAD_LOGICAL_WIDTH: f64 = 440.0;
const SCRATCHPAD_LOGICAL_HEIGHT: f64 = 540.0;
const SPOTLIGHT_LOGICAL_WIDTH: f64 = 780.0;
const SPOTLIGHT_LOGICAL_HEIGHT: f64 = 500.0;

fn resolve_is_dark_theme(theme: &str) -> bool {
    match theme {
        "dark" => true,
        "light" => false,
        _ => platform::is_windows_dark_theme(),
    }
}

fn shelf_acrylic_tint(is_dark: bool, style: &str) -> Option<(u8, u8, u8, u8)> {
    match style {
        "glass" => Some(if is_dark { (18, 20, 26, 150) } else { (255, 255, 255, 165) }),
        "frost" => Some(if is_dark { (16, 18, 24, 95) } else { (255, 255, 255, 115) }),
        _ => None,
    }
}

fn aux_acrylic_tint(is_dark: bool, style: &str) -> Option<(u8, u8, u8, u8)> {
    match style {
        "glass" => Some(if is_dark { (18, 20, 26, 155) } else { (255, 255, 255, 170) }),
        "frost" => Some(if is_dark { (16, 18, 24, 100) } else { (255, 255, 255, 120) }),
        _ => None,
    }
}

fn pin_acrylic_tint(is_dark: bool, style: &str) -> Option<(u8, u8, u8, u8)> {
    match style {
        "glass" => Some(if is_dark { (18, 20, 26, 145) } else { (255, 255, 255, 160) }),
        "frost" => Some(if is_dark { (16, 18, 24, 90) } else { (255, 255, 255, 110) }),
        _ => None,
    }
}

fn apply_quicklook_surface(window: &tauri::WebviewWindow, style: &str, is_dark: bool) {
    #[cfg(target_os = "windows")]
    {
        if let Ok(hwnd) = window.hwnd() {
            platform::remove_window_border_artifacts(hwnd.0 as isize, true);
            if let Some(tint) = aux_acrylic_tint(is_dark, style) {
                platform::apply_persistent_acrylic(hwnd.0 as isize, tint, is_dark);
            } else {
                platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, style, is_dark);
    }
}

fn apply_frameless_polish(window: &tauri::WebviewWindow, round_corners: bool, style: &str, is_dark: bool) {
    #[cfg(target_os = "windows")]
    {
        if let Ok(hwnd) = window.hwnd() {
            platform::remove_window_border_artifacts(hwnd.0 as isize, round_corners);
            if let Some(tint) = shelf_acrylic_tint(is_dark, style) {
                platform::apply_persistent_acrylic(hwnd.0 as isize, tint, is_dark);
            } else {
                platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, round_corners, style, is_dark);
    }
}

fn is_pinned_card_image(db: &Database, card: &models::PinnedCard) -> bool {
    card.item_id
        .and_then(|id| db.get_item_by_id(id).ok().flatten())
        .map(|it| it.content_type == models::ContentType::Image)
        .unwrap_or(false)
}

fn apply_pin_card_surface(
    window: &tauri::WebviewWindow,
    is_image: bool,
    form: &str,
    style: &str,
    is_dark: bool,
) {
    #[cfg(target_os = "windows")]
    {
        if let Ok(hwnd) = window.hwnd() {
            let enable_blur = ((!is_image && form == "card") || form == "capsule")
                && matches!(style, "glass" | "frost");
            if enable_blur && form == "capsule" {
                platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                if let Some(tint) = pin_acrylic_tint(is_dark, style) {
                    platform::apply_persistent_acrylic(hwnd.0 as isize, tint, is_dark);
                }
                if let Ok(sz) = window.outer_size() {
                    platform::apply_window_pill_region(
                        hwnd.0 as isize,
                        sz.width as i32,
                        sz.height as i32,
                    );
                }
            } else {
                platform::clear_window_pill_region(hwnd.0 as isize);
                platform::remove_window_border_artifacts(hwnd.0 as isize, enable_blur);
                if enable_blur {
                    if let Some(tint) = pin_acrylic_tint(is_dark, style) {
                        platform::apply_persistent_acrylic(hwnd.0 as isize, tint, is_dark);
                    }
                } else {
                    platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
                }
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, is_image, form, style, is_dark);
    }
}

/// Re-applies native DWM dark mode & Acrylic surface across every currently open window
/// using a single JOIN query for all pinned cards.
fn reapply_all_window_surfaces(app: &AppHandle, db: &Database, settings: &models::AppSettings) {
    let is_dark = resolve_is_dark_theme(&settings.theme);
    if let Some(main) = app.get_webview_window("main") {
        let round_corners = matches!(
            settings.layout_mode.as_str(),
            "center-spotlight" | "cursor-popover"
        );
        apply_frameless_polish(&main, round_corners, &settings.card_surface_style, is_dark);
    }
    for label in ["quicklook", "settings", "onboarding"] {
        if let Some(win) = app.get_webview_window(label) {
            apply_quicklook_surface(&win, &settings.card_surface_style, is_dark);
        }
    }
    let pin_infos = db.list_pinned_card_surface_infos();
    if !pin_infos.is_empty() {
        let windows = app.webview_windows();
        for (cid, form, is_image) in pin_infos {
            let label = format!("pin_card_{cid}");
            if let Some(win) = windows.get(&label) {
                apply_pin_card_surface(win, is_image, &form, &settings.card_surface_style, is_dark);
            }
        }
    }
}

#[tauri::command]
fn sync_native_surfaces(app: AppHandle, state: State<'_, AppState>) {
    let settings = state.db.get_settings();
    reapply_all_window_surfaces(&app, &state.db, &settings);
}

#[tauri::command]
fn sync_smart_action_surface(
    app: AppHandle,
    state: State<'_, AppState>,
    logical_w: f64,
    logical_h: f64,
) {
    let settings = state.db.get_settings();
    let is_dark = resolve_is_dark_theme(&settings.theme);
    let style = settings.card_surface_style.as_str();
    let position = SMART_ACTION_LAST_POS
        .lock()
        .ok()
        .map(|p| p.clone())
        .filter(|p| !p.is_empty())
        .unwrap_or_else(|| settings.smart_action_position.clone());

    let in_overlay_sa = OVERLAY_COORD
        .lock()
        .ok()
        .map(|c| c.mode() == overlay::OverlayMode::SmartAction)
        .unwrap_or(false);
    let win_opt = if in_overlay_sa {
        app.get_webview_window("overlay")
    } else {
        app.get_webview_window("smart_action")
    };
    let Some(win) = win_opt else {
        return;
    };

    if matches!(style, "glass" | "frost") {
        let clamped_w = logical_w.clamp(220.0, SMART_ACTION_LOGICAL_WIDTH);
        let clamped_h = logical_h.clamp(38.0, 52.0);
        position_smart_action_window_with_size(&win, &position, clamped_w, clamped_h);
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            platform::remove_window_border_artifacts(hwnd.0 as isize, false);
            if let Some(tint) = pin_acrylic_tint(is_dark, style) {
                platform::apply_persistent_acrylic(hwnd.0 as isize, tint, is_dark);
            }
            let sf = platform::get_cursor_monitor_work_area()
                .map(|w| w.scale_factor)
                .unwrap_or(1.0)
                .max(1.0);
            let phys_w = (clamped_w * sf).round() as i32;
            let phys_h = (clamped_h * sf).round() as i32;
            platform::apply_window_pill_region(hwnd.0 as isize, phys_w, phys_h);
        }
    } else {
        position_smart_action_window_with_size(
            &win,
            &position,
            SMART_ACTION_LOGICAL_WIDTH,
            SMART_ACTION_LOGICAL_HEIGHT,
        );
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            platform::clear_window_pill_region(hwnd.0 as isize);
            platform::remove_window_border_artifacts(hwnd.0 as isize, false);
            platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
        }
    }
}

#[tauri::command]
fn list_system_fonts() -> Vec<String> {
    platform::list_system_fonts()
}

fn compute_main_geometry(work: &win32_helper::MonitorRect, settings: &AppSettings) -> (i32, i32, i32, i32, bool) {
    let scale = work.scale_factor.max(0.75);
    let work_w = work.width.max(320);
    let work_h = work.height.max(240);
    let (raw_x, raw_y, w, h, round_corners) = match settings.layout_mode.as_str() {
        "top" => {
            let logical_h = (settings.shelf_height.clamp(240, 560)) as f64;
            let width_pct = (settings.shelf_width_percent.clamp(55, 100)) as f64 / 100.0;
            let max_h = ((work_h as f64 * 0.72).round() as i32).clamp(180, work_h);
            let min_h = ((220.0 * scale).round() as i32).min(max_h);
            let shelf_h = ((logical_h * scale).round() as i32).clamp(min_h, max_h);
            let min_w = ((520.0 * scale).round() as i32).min(work_w);
            let shelf_w = ((work_w as f64 * width_pct).round() as i32).clamp(min_w, work_w);
            let x = work.x + (work_w - shelf_w) / 2;
            let y = work.y;
            (x, y, shelf_w, shelf_h, false)
        }
        "side-right" => {
            let logical_w = (settings.side_drawer_width.clamp(320, 520)) as f64;
            let max_w = ((work_w as f64 * 0.55).round() as i32).clamp(240.min(work_w), work_w);
            let min_w = ((300.0 * scale).round() as i32).min(max_w);
            let drawer_w = ((logical_w * scale).round() as i32).clamp(min_w, max_w);
            let x = work.x + work_w - drawer_w;
            let y = work.y;
            (x, y, drawer_w, work_h, false)
        }
        "side-left" => {
            let logical_w = (settings.side_drawer_width.clamp(320, 520)) as f64;
            let max_w = ((work_w as f64 * 0.55).round() as i32).clamp(240.min(work_w), work_w);
            let min_w = ((300.0 * scale).round() as i32).min(max_w);
            let drawer_w = ((logical_w * scale).round() as i32).clamp(min_w, max_w);
            (work.x, work.y, drawer_w, work_h, false)
        }
        "center-spotlight" => {
            let margin = ((24.0 * scale).round() as i32).min(work_w / 10).min(work_h / 10);
            let max_w = (work_w - margin * 2).max(320.min(work_w));
            let max_h = (work_h - margin * 2).max(240.min(work_h));
            let min_w = ((520.0 * scale).round() as i32).min(max_w);
            let min_h = ((360.0 * scale).round() as i32).min(max_h);
            let w = ((SPOTLIGHT_LOGICAL_WIDTH * scale).round() as i32).clamp(min_w, max_w);
            let h = ((SPOTLIGHT_LOGICAL_HEIGHT * scale).round() as i32).clamp(min_h, max_h);
            let x = work.x + (work_w - w) / 2;
            let y = work.y + (work_h - h) / 2;
            (x, y, w, h, true)
        }
        "cursor-popover" => {
            let margin = ((12.0 * scale).round() as i32).min(work_w / 12).min(work_h / 12);
            let max_w = (work_w - margin * 2).max(260.min(work_w));
            let max_h = (work_h - margin * 2).max(260.min(work_h));
            let logical_w = (settings.popover_width.clamp(280, 620)) as f64;
            let logical_h = (settings.popover_height.clamp(300, 780)) as f64;
            let min_w = ((280.0 * scale).round() as i32).min(max_w);
            let min_h = ((300.0 * scale).round() as i32).min(max_h);
            let w = ((logical_w * scale).round() as i32).clamp(min_w, max_w);
            let h = ((logical_h * scale).round() as i32).clamp(min_h, max_h);
            let offset = (12.0 * scale).round() as i32;
            let (x, y) = if let Some((cx, cy)) = platform::get_cursor_position() {
                let raw_x = if cx + offset + w > work.x + work_w - margin {
                    cx - w - offset
                } else {
                    cx + offset
                };
                let raw_y = if cy + offset + h > work.y + work_h - margin {
                    cy - h - offset
                } else {
                    cy + offset
                };
                let clamped_x = raw_x.clamp(work.x + margin, (work.x + work_w - w - margin).max(work.x + margin));
                let clamped_y = raw_y.clamp(work.y + margin, (work.y + work_h - h - margin).max(work.y + margin));
                (clamped_x, clamped_y)
            } else {
                (work.x + (work_w - w) / 2, work.y + (work_h - h) / 2)
            };
            (x, y, w, h, true)
        }
        _ => {
            // "bottom" (default)
            let logical_h = (settings.shelf_height.clamp(240, 560)) as f64;
            let width_pct = (settings.shelf_width_percent.clamp(55, 100)) as f64 / 100.0;
            let max_h = ((work_h as f64 * 0.72).round() as i32).clamp(180, work_h);
            let min_h = ((220.0 * scale).round() as i32).min(max_h);
            let shelf_h = ((logical_h * scale).round() as i32).clamp(min_h, max_h);
            let min_w = ((520.0 * scale).round() as i32).min(work_w);
            let shelf_w = ((work_w as f64 * width_pct).round() as i32).clamp(min_w, work_w);
            let x = work.x + (work_w - shelf_w) / 2;
            let y = work.y + work_h - shelf_h;
            (x, y, shelf_w, shelf_h, false)
        }
    };
    let clamped_x = raw_x.clamp(work.x, (work.x + work_w - w).max(work.x));
    let clamped_y = raw_y.clamp(work.y, (work.y + work_h - h).max(work.y));
    (clamped_x, clamped_y, w, h, round_corners)
}

fn apply_shelf_geometry(app: &AppHandle, settings: &AppSettings) {
    if let Some(window) = app.get_webview_window("main") {
        if let Some(work) = platform::get_cursor_monitor_work_area() {
            let (x, y, w, h, round_corners) = compute_main_geometry(&work, settings);
            #[cfg(target_os = "windows")]
            {
                if let Ok(hwnd) = window.hwnd() {
                    let hwnd_raw = hwnd.0 as isize;
                    platform::remove_window_border_artifacts(hwnd_raw, round_corners);
                    // Atomic single-pass SetWindowPos; re-apply once if cross-DPI WM_DPICHANGED shifted bounds
                    for _ in 0..2 {
                        platform::set_window_bounds_atomic(hwnd_raw, x, y, w, h);
                        let matched = match (window.outer_position(), window.outer_size()) {
                            (Ok(pos), Ok(sz)) => {
                                (pos.x - x).abs() <= 2
                                    && (pos.y - y).abs() <= 2
                                    && (sz.width as i32 - w).abs() <= 2
                                    && (sz.height as i32 - h).abs() <= 2
                            }
                            _ => true,
                        };
                        if matched {
                            break;
                        }
                    }
                    return;
                }
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = round_corners;
            }
            let target_pos = PhysicalPosition::new(x, y);
            let target_size = PhysicalSize::new(w as u32, h as u32);
            let _ = window.set_position(target_pos);
            let _ = window.set_size(target_size);
        }
    }
}

static SHELF_WATCHER_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static SHELF_CLOAK_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static LAST_SHELF_SHOW_MS: std::sync::atomic::AtomicI64 = std::sync::atomic::AtomicI64::new(0);
static NATIVE_FILE_DRAG_ACTIVE: AtomicBool = AtomicBool::new(false);

struct NativeFileDragGuard;
impl Drop for NativeFileDragGuard {
    fn drop(&mut self) {
        NATIVE_FILE_DRAG_ACTIVE.store(false, Ordering::SeqCst);
    }
}

#[cfg(target_os = "windows")]
fn cloak_main_with_fallback(hwnd_raw: isize, fallback_ms: u64) {
    let gen = SHELF_CLOAK_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    platform::set_window_cloaked(hwnd_raw, true);
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(fallback_ms));
        if SHELF_CLOAK_GEN.load(Ordering::SeqCst) == gen {
            platform::set_window_cloaked(hwnd_raw, false);
        }
    });
}

#[cfg(target_os = "windows")]
fn uncloak_main_now(hwnd_raw: isize) {
    SHELF_CLOAK_GEN.fetch_add(1, Ordering::SeqCst);
    platform::set_window_cloaked(hwnd_raw, false);
}

fn is_safe_local_path(raw: &str) -> bool {
    let p = raw.trim().trim_matches('"');
    if p.is_empty() {
        return false;
    }
    if p.starts_with("\\\\") || p.starts_with("//") {
        return false;
    }
    let lower = p.to_ascii_lowercase();
    if lower.starts_with("\\\\?\\unc\\") {
        return false;
    }
    true
}

fn start_shelf_outside_click_watcher(app: &AppHandle) {
    let gen = SHELF_WATCHER_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let app_handle = app.clone();
    std::thread::spawn(move || {
        // Settle grace period while show() + focus activation completes
        std::thread::sleep(std::time::Duration::from_millis(220));
        let mut saw_own_focus = platform::is_foreground_own_process();
        loop {
            if SHELF_WATCHER_GEN.load(Ordering::SeqCst) != gen {
                break;
            }
            let Some(state) = app_handle.try_state::<AppState>() else {
                break;
            };
            if state.keep_open.load(Ordering::SeqCst) {
                break;
            }
            let main_visible = app_handle
                .get_webview_window("main")
                .and_then(|w| w.is_visible().ok())
                .unwrap_or(false);
            if !main_visible {
                break;
            }
            let is_dragging = state
                .dragging_item
                .lock()
                .map(|g| g.is_some())
                .unwrap_or(false)
                || NATIVE_FILE_DRAG_ACTIVE.load(Ordering::SeqCst);
            if !is_dragging {
                let fg_own = platform::is_foreground_own_process();
                if fg_own {
                    saw_own_focus = true;
                } else if saw_own_focus {
                    hide_shelf_and_quicklook(&app_handle);
                    break;
                } else if platform::is_mouse_button_down() {
                    if let Some((cx, cy)) = platform::get_cursor_position() {
                        let inside_any_visible = app_handle.webview_windows().values().any(|w| {
                            if !w.is_visible().unwrap_or(false) {
                                return false;
                            }
                            if let (Ok(pos), Ok(sz)) = (w.outer_position(), w.outer_size()) {
                                cx >= pos.x
                                    && cx <= pos.x + sz.width as i32
                                    && cy >= pos.y
                                    && cy <= pos.y + sz.height as i32
                            } else {
                                false
                            }
                        });
                        if !inside_any_visible {
                            hide_shelf_and_quicklook(&app_handle);
                            break;
                        }
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(70));
        }
    });
}

static ECO_QOS_ACTIVE: AtomicBool = AtomicBool::new(false);
static ECO_QOS_BUSY_COUNT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

fn set_eco_qos(enabled: bool) {
    let prev = ECO_QOS_ACTIVE.swap(enabled, Ordering::SeqCst);
    if prev != enabled {
        let _ = platform::set_process_efficiency_mode(enabled);
    }
}

struct EcoQosBusyGuard;
impl EcoQosBusyGuard {
    fn new() -> Self {
        ECO_QOS_BUSY_COUNT.fetch_add(1, Ordering::SeqCst);
        set_eco_qos(false);
        Self
    }
}
impl Drop for EcoQosBusyGuard {
    fn drop(&mut self) {
        ECO_QOS_BUSY_COUNT.fetch_sub(1, Ordering::SeqCst);
    }
}

fn show_shelf_on_active_monitor(app: &AppHandle) {
    set_eco_qos(false);
    MAIN_SUSPEND_GEN.fetch_add(1, Ordering::SeqCst);
    LAST_SHELF_SHOW_MS.store(chrono::Utc::now().timestamp_millis(), Ordering::SeqCst);
    platform::capture_foreground_hwnd();
    let settings = app
        .try_state::<AppState>()
        .map(|s| s.db.get_settings())
        .unwrap_or_default();
    let target_bounds = platform::get_cursor_monitor_work_area()
        .map(|work| compute_main_geometry(&work, &settings));
    if let Some(window) = app.get_webview_window("main") {
        // Cloak at DWM level before show() with immediate generation-guarded fallback uncloak
        #[cfg(target_os = "windows")]
        let hwnd_raw_opt = window.hwnd().ok().map(|h| h.0 as isize);
        #[cfg(target_os = "windows")]
        if let Some(hwnd_raw) = hwnd_raw_opt {
            cloak_main_with_fallback(hwnd_raw, 140);
        }

        apply_shelf_geometry(app, &settings);
        resume_webview(&window);
        let _ = window.show();

        // Only re-apply if cross-DPI WM_DPICHANGED shifted actual window bounds away from target
        if let Some((tx, ty, tw, th, _)) = target_bounds {
            let needs_reapply = match (window.outer_position(), window.outer_size()) {
                (Ok(pos), Ok(sz)) => {
                    (pos.x - tx).abs() > 2
                        || (pos.y - ty).abs() > 2
                        || (sz.width as i32 - tw).abs() > 2
                        || (sz.height as i32 - th).abs() > 2
                }
                _ => true,
            };
            if needs_reapply {
                apply_shelf_geometry(app, &settings);
            }
        }
        let _ = window.set_focus();
        #[cfg(target_os = "windows")]
        if let Some(hwnd_raw) = hwnd_raw_opt {
            if !platform::is_foreground_own_process() {
                platform::force_foreground_window(hwnd_raw);
            }
        }
        let _ = app.emit("shelf-shown", &settings);
        if !settings.keep_open {
            start_shelf_outside_click_watcher(app);
        }
    }
}

#[tauri::command]
fn reveal_main_shelf(app: AppHandle) {
    set_eco_qos(false);
    #[cfg(target_os = "windows")]
    if let Some(window) = app.get_webview_window("main") {
        if let Ok(hwnd) = window.hwnd() {
            uncloak_main_now(hwnd.0 as isize);
        }
    }
}

fn position_settings_window(win: &tauri::WebviewWindow) {
    if let Some(work) = platform::get_cursor_monitor_work_area() {
        let scale = work.scale_factor.max(0.75);
        let max_w = ((work.width as f64 * 0.88).round() as i32).max(420);
        let max_h = ((work.height as f64 * 0.86).round() as i32).max(400);
        let w = ((SETTINGS_LOGICAL_WIDTH * scale).round() as i32)
            .max((560.0 * scale).round() as i32)
            .min(max_w);
        let h = ((SETTINGS_LOGICAL_HEIGHT * scale).round() as i32)
            .max((440.0 * scale).round() as i32)
            .min(max_h);
        let x = work.x + (work.width - w) / 2;
        let y = work.y + (work.height - h) / 2;
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            platform::set_window_bounds_atomic_z(hwnd.0 as isize, x, y, w, h, false);
            return;
        }
        let target_pos = PhysicalPosition::new(x, y);
        let target_size = PhysicalSize::new(w as u32, h as u32);
        let _ = win.set_position(target_pos);
        let _ = win.set_size(target_size);
    }
}

fn bring_normal_window_to_front(app: &AppHandle, win: &tauri::WebviewWindow) {
    let keep_open = app
        .try_state::<AppState>()
        .map(|s| s.keep_open.load(Ordering::SeqCst))
        .unwrap_or(false);
    if !keep_open {
        if let Some(main) = app.get_webview_window("main") {
            if main.is_visible().unwrap_or(false) {
                let _ = main.hide();
            }
        }
    }
    let _ = win.unminimize();
    let _ = win.show();
    #[cfg(target_os = "windows")]
    {
        let _ = win.set_always_on_top(true);
        let _ = win.set_always_on_top(false);
        if let Ok(hwnd) = win.hwnd() {
            platform::force_foreground_window(hwnd.0 as isize);
        }
    }
    let _ = win.set_focus();
}

fn show_settings_window(app: &AppHandle) {
    let (surface_style, is_dark) = app
        .try_state::<AppState>()
        .map(|st| {
            let s = st.db.get_settings();
            (s.card_surface_style, resolve_is_dark_theme(&s.theme))
        })
        .unwrap_or_else(|| ("solid".to_string(), false));
    match get_window_status("settings") {
        Some(WindowStatus::Ready) => {
            if let Some(win) = app.get_webview_window("settings") {
                apply_quicklook_surface(&win, &surface_style, is_dark);
                position_settings_window(&win);
                bring_normal_window_to_front(app, &win);
                position_settings_window(&win);
                return;
            }
        }
        Some(WindowStatus::Creating) => return,
        Some(WindowStatus::Destroying) => {
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                for _ in 0..20 {
                    std::thread::sleep(std::time::Duration::from_millis(25));
                    if get_window_status("settings").is_none() {
                        show_settings_window(&app_c);
                        return;
                    }
                }
            });
            return;
        }
        None => {}
    }
    if mark_window_creating("settings") {
        let app_c = app.clone();
        let style_c = surface_style;
        tauri::async_runtime::spawn(async move {
            let res = tauri::WebviewWindowBuilder::new(
                &app_c,
                "settings",
                tauri::WebviewUrl::App("index.html?view=settings".into()),
            )
            .title("LikePaste · 偏好设置")
            .inner_size(SETTINGS_LOGICAL_WIDTH, SETTINGS_LOGICAL_HEIGHT)
            .resizable(true)
            .decorations(false)
            .transparent(true)
            .always_on_top(false)
            .skip_taskbar(false)
            .visible(false)
            .shadow(false)
            .build();
            match res {
                Ok(win) => {
                    apply_quicklook_surface(&win, &style_c, is_dark);
                    attach_flush_on_close(&app_c, &win, "settings", true);
                }
                Err(_) => clear_window_slot("settings"),
            }
        });
    }
}

fn position_onboarding_window(win: &tauri::WebviewWindow) {
    if let Some(work) = platform::get_cursor_monitor_work_area() {
        let w = ((ONBOARDING_LOGICAL_WIDTH * work.scale_factor).round() as i32)
            .min(work.width - 32)
            .max((520.0 * work.scale_factor) as i32);
        let h = ((ONBOARDING_LOGICAL_HEIGHT * work.scale_factor).round() as i32)
            .min(work.height - 48)
            .max((420.0 * work.scale_factor) as i32);
        let x = work.x + (work.width - w) / 2;
        let y = work.y + (work.height - h) / 2;
        let _ = win.set_position(PhysicalPosition::new(x, y));
        let _ = win.set_size(PhysicalSize::new(w as u32, h as u32));
    }
}

fn show_onboarding_window(app: &AppHandle) {
    let (surface_style, is_dark) = app
        .try_state::<AppState>()
        .map(|st| {
            let s = st.db.get_settings();
            (s.card_surface_style, resolve_is_dark_theme(&s.theme))
        })
        .unwrap_or_else(|| ("solid".to_string(), false));
    match get_window_status("onboarding") {
        Some(WindowStatus::Ready) => {
            if let Some(win) = app.get_webview_window("onboarding") {
                apply_quicklook_surface(&win, &surface_style, is_dark);
                position_onboarding_window(&win);
                bring_normal_window_to_front(app, &win);
                position_onboarding_window(&win);
                return;
            }
        }
        Some(WindowStatus::Creating) => return,
        Some(WindowStatus::Destroying) => {
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                for _ in 0..20 {
                    std::thread::sleep(std::time::Duration::from_millis(25));
                    if get_window_status("onboarding").is_none() {
                        show_onboarding_window(&app_c);
                        return;
                    }
                }
            });
            return;
        }
        None => {}
    }
    if mark_window_creating("onboarding") {
        let app_c = app.clone();
        let style_c = surface_style;
        tauri::async_runtime::spawn(async move {
            let res = tauri::WebviewWindowBuilder::new(
                &app_c,
                "onboarding",
                tauri::WebviewUrl::App("index.html?view=onboarding".into()),
            )
            .title("LikePaste · 欢迎引导")
            .inner_size(ONBOARDING_LOGICAL_WIDTH, ONBOARDING_LOGICAL_HEIGHT)
            .resizable(false)
            .decorations(false)
            .transparent(true)
            .always_on_top(false)
            .skip_taskbar(false)
            .visible(false)
            .shadow(false)
            .build();
            match res {
                Ok(win) => {
                    apply_quicklook_surface(&win, &style_c, is_dark);
                    attach_flush_on_close(&app_c, &win, "onboarding", false);
                }
                Err(_) => clear_window_slot("onboarding"),
            }
        });
    }
}

fn position_stack_window(win: &tauri::WebviewWindow) {
    if let Some(work) = platform::get_cursor_monitor_work_area() {
        let w = ((STACK_LOGICAL_WIDTH * work.scale_factor).round() as i32)
            .min(work.width - 32)
            .max((320.0 * work.scale_factor) as i32);
        let h = ((STACK_LOGICAL_HEIGHT * work.scale_factor).round() as i32)
            .min(work.height - 48)
            .max((360.0 * work.scale_factor) as i32);
        let margin = (24.0 * work.scale_factor).round() as i32;
        let x = work.x + work.width - w - margin;
        let y = work.y + ((work.height - h) / 2).max(margin);
        let target_pos = PhysicalPosition::new(x, y);
        let target_size = PhysicalSize::new(w as u32, h as u32);
        let _ = win.set_position(target_pos);
        let _ = win.set_size(target_size);
        let _ = win.set_position(target_pos);
    }
}

fn show_stack_window(app: &AppHandle) {
    match get_window_status("stack") {
        Some(WindowStatus::Ready) => {
            if let Some(win) = app.get_webview_window("stack") {
                let already_visible = win.is_visible().unwrap_or(false);
                if !already_visible {
                    position_stack_window(&win);
                }
                let _ = win.show();
                let _ = win.set_focus();
                emit_stack_updated(app);
                return;
            }
        }
        Some(WindowStatus::Creating) => return,
        Some(WindowStatus::Destroying) => {
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                for _ in 0..20 {
                    std::thread::sleep(std::time::Duration::from_millis(25));
                    if get_window_status("stack").is_none() {
                        show_stack_window(&app_c);
                        return;
                    }
                }
            });
            return;
        }
        None => {}
    }
    if mark_window_creating("stack") {
        let app_c = app.clone();
        tauri::async_runtime::spawn(async move {
            let res = tauri::WebviewWindowBuilder::new(
                &app_c,
                "stack",
                tauri::WebviewUrl::App("index.html?view=stack".into()),
            )
            .title("LikePaste · 连续粘贴队列")
            .inner_size(STACK_LOGICAL_WIDTH, STACK_LOGICAL_HEIGHT)
            .resizable(true)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(false)
            .visible(false)
            .shadow(false)
            .disable_drag_drop_handler()
            .build();
            match res {
                Ok(win) => {
                    #[cfg(target_os = "windows")]
                    if let Ok(hwnd) = win.hwnd() {
                        platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                    }
                    attach_flush_on_close(&app_c, &win, "stack", false);
                }
                Err(_) => clear_window_slot("stack"),
            }
        });
    }
}

fn position_scratchpad_window(win: &tauri::WebviewWindow) {
    if let Some(work) = platform::get_cursor_monitor_work_area() {
        let w = ((SCRATCHPAD_LOGICAL_WIDTH * work.scale_factor).round() as i32)
            .min(work.width - 32)
            .max((340.0 * work.scale_factor) as i32);
        let h = ((SCRATCHPAD_LOGICAL_HEIGHT * work.scale_factor).round() as i32)
            .min(work.height - 48)
            .max((380.0 * work.scale_factor) as i32);
        let margin = (24.0 * work.scale_factor).round() as i32;
        let x = work.x + margin;
        let y = work.y + ((work.height - h) / 2).max(margin);
        let target_pos = PhysicalPosition::new(x, y);
        let target_size = PhysicalSize::new(w as u32, h as u32);
        let _ = win.set_position(target_pos);
        let _ = win.set_size(target_size);
        let _ = win.set_position(target_pos);
    }
}

fn show_scratchpad_window(app: &AppHandle) {
    match get_window_status("scratchpad") {
        Some(WindowStatus::Ready) => {
            if let Some(win) = app.get_webview_window("scratchpad") {
                let already_visible = win.is_visible().unwrap_or(false);
                if !already_visible {
                    position_scratchpad_window(&win);
                }
                let _ = win.show();
                let _ = win.set_focus();
                emit_scratchpad_updated(app);
                return;
            }
        }
        Some(WindowStatus::Creating) => return,
        Some(WindowStatus::Destroying) => {
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                for _ in 0..20 {
                    std::thread::sleep(std::time::Duration::from_millis(25));
                    if get_window_status("scratchpad").is_none() {
                        show_scratchpad_window(&app_c);
                        return;
                    }
                }
            });
            return;
        }
        None => {}
    }
    if mark_window_creating("scratchpad") {
        let app_c = app.clone();
        tauri::async_runtime::spawn(async move {
            let res = tauri::WebviewWindowBuilder::new(
                &app_c,
                "scratchpad",
                tauri::WebviewUrl::App("index.html?view=scratchpad".into()),
            )
            .title("LikePaste · 临时收集箱")
            .inner_size(SCRATCHPAD_LOGICAL_WIDTH, SCRATCHPAD_LOGICAL_HEIGHT)
            .resizable(true)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(false)
            .visible(false)
            .shadow(false)
            .disable_drag_drop_handler()
            .build();
            match res {
                Ok(win) => {
                    #[cfg(target_os = "windows")]
                    if let Ok(hwnd) = win.hwnd() {
                        platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                    }
                    attach_flush_on_close(&app_c, &win, "scratchpad", true);
                }
                Err(_) => clear_window_slot("scratchpad"),
            }
        });
    }
}

fn snapshot_scratchpad_state(state: &AppState) -> ScratchpadState {
    ScratchpadState {
        content: state.db.get_scratchpad_content(),
        auto_collect: state.scratchpad_auto_collect.load(Ordering::SeqCst),
    }
}

fn emit_scratchpad_updated(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        let snap = snapshot_scratchpad_state(&state);
        let _ = app.emit("scratchpad-updated", snap);
    }
}

fn format_item_as_markdown_note(item: &ClipboardItem) -> String {
    let time_str = chrono::Local::now().format("%H:%M:%S").to_string();
    let header = format!("> 来源：**{}** · {}", item.source_app, time_str);
    let body = match item.content_type {
        ContentType::Code => format!("```\n{}\n```", item.text_content.trim()),
        ContentType::Link => format!("[{}]({})", item.preview_title.as_deref().unwrap_or(&item.text_content), item.text_content.trim()),
        ContentType::Image => {
            if let Some(ref ocr) = item.ocr_text {
                format!("*(图片 OCR 识别)*\n\n{}", ocr.trim())
            } else {
                format!("*(图片: {})*", item.preview_title.as_deref().unwrap_or("剪贴板图片"))
            }
        }
        _ => item.text_content.trim().to_string(),
    };
    format!("{}\n\n{}\n", header, body)
}

pub fn on_item_copied_for_scratchpad(app: &AppHandle, item: &ClipboardItem) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    if !state.scratchpad_auto_collect.load(Ordering::SeqCst) || item.is_sensitive {
        return;
    }
    let existing = state.db.get_scratchpad_content();
    let entry = format_item_as_markdown_note(item);
    let next = if existing.trim().is_empty() {
        entry
    } else {
        format!("{}\n---\n\n{}", existing.trim_end(), entry)
    };
    if state.db.save_scratchpad_content(&next).is_ok() {
        emit_scratchpad_updated(app);
    }
}

fn snapshot_stack_state(state: &AppState) -> StackState {
    let items = state
        .stack_items
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let auto_collect = state.stack_auto_collect.load(Ordering::SeqCst);
    StackState { items, auto_collect }
}

fn emit_stack_updated(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        let snap = snapshot_stack_state(&state);
        let _ = app.emit("stack-updated", snap);
    }
}

pub fn on_item_copied_for_stack(app: &AppHandle, item: &ClipboardItem) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    if !state.stack_auto_collect.load(Ordering::SeqCst) {
        return;
    }
    let changed = if let Ok(mut guard) = state.stack_items.lock() {
        if !guard.iter().any(|it| it.id == item.id) {
            guard.push(item.clone());
            true
        } else {
            false
        }
    } else {
        false
    };
    if changed {
        emit_stack_updated(app);
    }
}

fn paste_clipboard_item_direct(app: &AppHandle, item: &ClipboardItem, hide_main_if_needed: bool) -> Result<(), String> {
    clipboard::suppress_next_event();
    if item.content_type == ContentType::Image {
        platform::write_clipboard_image_from_file(Path::new(&item.text_content))?;
    } else {
        platform::write_clipboard_text(&item.text_content)?;
    }

    if hide_main_if_needed {
        let keep_open = app
            .try_state::<AppState>()
            .map(|s| s.keep_open.load(Ordering::SeqCst))
            .unwrap_or(false);
        if !keep_open {
            hide_shelf_and_quicklook(app);
        }
    }

    if platform::is_foreground_elevated_above_self() {
        show_system_notice_toast(app, elevated_paste_notice_text(app));
        std::thread::spawn(|| {
            platform::restore_focus_only();
        });
    } else {
        std::thread::spawn(|| {
            platform::restore_focus_and_paste();
        });
    }
    Ok(())
}

fn paste_next_from_stack_direct(app: &AppHandle, hide_main_if_needed: bool) -> Result<bool, String> {
    let Some(state) = app.try_state::<AppState>() else {
        return Ok(false);
    };
    let next_item = {
        let mut guard = state.stack_items.lock().map_err(|e| e.to_string())?;
        if guard.is_empty() {
            None
        } else {
            Some(guard.remove(0))
        }
    };
    let Some(item) = next_item else {
        return Ok(false);
    };
    emit_stack_updated(app);
    paste_clipboard_item_direct(app, &item, hide_main_if_needed)?;
    Ok(true)
}

fn hide_quicklook(app: &AppHandle) {
    if let Some(ql) = app.get_webview_window("quicklook") {
        if ql.is_visible().unwrap_or(false) {
            let _ = ql.emit("quicklook-hide-flush", ());
            let _ = ql.hide();
            set_webview_low_memory(&ql, true);
            schedule_idle_reaper(app, "quicklook", 15);
        }
    }
}

fn hide_shelf_and_quicklook(app: &AppHandle) {
    let suspend_gen = MAIN_SUSPEND_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    hide_quicklook(app);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
        set_webview_low_memory(&window, true);
    }
    let _ = app.emit("shelf-hidden", ());
    let app_c = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(5));
        if MAIN_SUSPEND_GEN.load(Ordering::SeqCst) != suspend_gen {
            return;
        }
        let still_hidden = app_c
            .get_webview_window("main")
            .and_then(|w| w.is_visible().ok())
            .map(|vis| !vis)
            .unwrap_or(false);
        if still_hidden {
            suspend_main_webview_guarded(&app_c, suspend_gen);
        }
        // After an additional 10s (15s total idle), enter Windows EcoQoS if enabled and no heavy jobs are running.
        std::thread::sleep(std::time::Duration::from_secs(10));
        if MAIN_SUSPEND_GEN.load(Ordering::SeqCst) != suspend_gen {
            return;
        }
        let still_hidden_after_15s = app_c
            .get_webview_window("main")
            .and_then(|w| w.is_visible().ok())
            .map(|vis| !vis)
            .unwrap_or(false);
        let eco_enabled = app_c
            .try_state::<AppState>()
            .map(|s| s.db.get_settings().eco_mode_enabled)
            .unwrap_or(false);
        if still_hidden_after_15s
            && eco_enabled
            && ECO_QOS_BUSY_COUNT.load(Ordering::SeqCst) == 0
        {
            set_eco_qos(true);
        }
    });
}

fn toggle_shelf(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or(false);
        if visible {
            hide_shelf_and_quicklook(app);
        } else {
            show_shelf_on_active_monitor(app);
        }
    }
}

fn sync_global_shortcuts(app: &AppHandle, settings: &AppSettings) -> Result<(), String> {
    let _ = app.global_shortcut().unregister_all();

    let toggle_sc = settings.shortcut.trim();
    if !toggle_sc.is_empty() {
        let app_handle = app.clone();
        app.global_shortcut()
            .on_shortcut(toggle_sc, move |_app, _sc, event| {
                if event.state == ShortcutState::Pressed {
                    toggle_shelf(&app_handle);
                }
            })
            .map_err(|e| format!("呼出快捷键 '{toggle_sc}' 注册失败: {e}"))?;
    }

    let paste_next_sc = settings.paste_next_shortcut.trim();
    if settings.paste_stack_enabled && !paste_next_sc.is_empty() && paste_next_sc != toggle_sc {
        let app_handle = app.clone();
        app.global_shortcut()
            .on_shortcut(paste_next_sc, move |_app, _sc, event| {
                if event.state == ShortcutState::Pressed {
                    platform::capture_foreground_hwnd();
                    let _ = paste_next_from_stack_direct(&app_handle, true);
                }
            })
            .map_err(|e| format!("连续粘贴快捷键 '{paste_next_sc}' 注册失败: {e}"))?;
    }

    let pause_sc = settings.pause_shortcut.trim();
    if !pause_sc.is_empty() && pause_sc != toggle_sc && pause_sc != paste_next_sc {
        let app_handle = app.clone();
        app.global_shortcut()
            .on_shortcut(pause_sc, move |_app, _sc, event| {
                if event.state == ShortcutState::Pressed {
                    if let Some(state) = app_handle.try_state::<AppState>() {
                        let mut cur = state.db.get_settings();
                        cur.paused = !cur.paused;
                        let _ = state.db.save_settings(&cur);
                        let _ = app_handle.emit("settings-updated", cur);
                    }
                }
            })
            .map_err(|e| format!("暂停监听快捷键 '{pause_sc}' 注册失败: {e}"))?;
    }

    Ok(())
}

#[tauri::command]
async fn list_items(
    state: State<'_, AppState>,
    query: Option<String>,
    pinboard_id: Option<i64>,
    content_type: Option<String>,
    image_color: Option<String>,
    image_aspect: Option<String>,
    limit: Option<usize>,
    offset: Option<usize>,
    cursor_favorite: Option<bool>,
    cursor_sort_order: Option<i64>,
    cursor_updated_at: Option<i64>,
    cursor_id: Option<i64>,
) -> Result<Vec<ClipboardItem>, String> {
    let db = state.db.clone();
    let lim = limit.unwrap_or(50);
    let off = offset.unwrap_or(0);
    let cursor = match (cursor_favorite, cursor_sort_order, cursor_updated_at, cursor_id) {
        (Some(f), Some(s), Some(u), Some(id)) => Some((f, s, u, id)),
        _ => None,
    };
    tauri::async_runtime::spawn_blocking(move || {
        db.list_items(
            query,
            pinboard_id,
            content_type,
            image_color,
            image_aspect,
            lim,
            off,
            cursor,
        )
    })
    .await
    .map_err(|e| format!("查询列表失败: {e}"))?
}

#[tauri::command]
async fn find_similar_images(
    state: State<'_, AppState>,
    item_id: i64,
    max_distance: Option<u32>,
    limit: Option<usize>,
) -> Result<Vec<ClipboardItem>, String> {
    let db = state.db.clone();
    let dist = max_distance.unwrap_or(18);
    let lim = limit.unwrap_or(40);
    tauri::async_runtime::spawn_blocking(move || db.find_similar_images(item_id, dist, lim))
        .await
        .map_err(|e| format!("相似图检索失败: {e}"))?
}

#[tauri::command]
fn update_item_content(
    app: AppHandle,
    state: State<AppState>,
    id: i64,
    alias: Option<String>,
    text_content: Option<String>,
) -> Result<ClipboardItem, String> {
    let content_edited = text_content.is_some();
    let updated = state.db.update_item_content(id, alias, text_content)?;
    let _ = state
        .db
        .sync_pinned_cards_title_for_item(updated.id, updated.alias.as_deref());
    if content_edited
        && matches!(
            updated.content_type,
            ContentType::Text | ContentType::Code | ContentType::Link
        )
        && state.db.is_latest_item(updated.id)
    {
        clipboard::suppress_next_event();
        clipboard::record_self_text_sig(&updated.content_type, &updated.text_content);
        let _ = platform::write_clipboard_text(&updated.text_content);
    }
    if let Ok(mut guard) = state.quicklook_item.lock() {
        if guard.as_ref().map(|it| it.id) == Some(updated.id) {
            *guard = Some(updated.clone());
        }
    }
    emit_item_updated(&app, updated.clone(), &["alias", "content"]);
    Ok(updated)
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if trimmed.is_empty()
        || trimmed.len() > 4096
        || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return Err("链接包含非法空白或控制字符".to_string());
    }
    let rest = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .ok_or_else(|| "仅支持打开 http/https 链接".to_string())?;
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    if host.is_empty() || !host.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '[' | ']')) {
        return Err("无效的链接主机名".to_string());
    }
    platform::open_url_safe(trimmed)
}

#[tauri::command]
fn reveal_in_explorer(file_path: String) -> Result<(), String> {
    let first = file_path.lines().next().unwrap_or("").trim();
    if !is_safe_local_path(first) {
        return Err("无效或不安全的本地文件路径".to_string());
    }
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(format!("/select,{}", first))
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn close_pinned_card_windows(app: &AppHandle, card_ids: &[i64]) {
    if card_ids.is_empty() {
        return;
    }
    if let Ok(mut anchors) = CAPSULE_PREVIEW_ANCHORS.lock() {
        for cid in card_ids {
            anchors.remove(cid);
        }
    }
    let app_handle = app.clone();
    let ids = card_ids.to_vec();
    tauri::async_runtime::spawn(async move {
        for cid in ids {
            let label = format!("pin_card_{cid}");
            if let Some(win) = app_handle.get_webview_window(&label) {
                let _ = win.destroy();
            }
        }
    });
}

#[tauri::command]
fn test_copy_toast(app: AppHandle, position: String) {
    let sample = ClipboardItem {
        id: 0,
        content_type: crate::models::ContentType::Text,
        text_content: "复制轻提示位置预览".to_string(),
        alias: None,
        ocr_text: None,
        preview_title: None,
        metadata_json: None,
        source_app: "LikePaste".to_string(),
        source_color: "#3B82F6".to_string(),
        source_icon: None,
        char_count: 9,
        content_hash: String::new(),
        is_favorite: false,
        is_sensitive: false,
        has_rich_snapshot: false,
        expires_at: None,
        created_at: 0,
        updated_at: 0,
        sort_order: 0,
        pinboard_ids: vec![],
    };
    show_copy_toast(&app, sample, &position);
}

#[tauri::command]
async fn delete_item(app: AppHandle, state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let db = state.db.clone();
    let card_ids = tauri::async_runtime::spawn_blocking(move || db.delete_item(id))
        .await
        .map_err(|e| format!("删除记录异常: {e}"))??;
    close_pinned_card_windows(&app, &card_ids);
    emit_item_deleted(&app, vec![id]);
    Ok(())
}

#[tauri::command]
async fn undo_last_delete(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<ClipboardItem>, String> {
    let db = state.db.clone();
    let (restored, restored_cards) =
        tauri::async_runtime::spawn_blocking(move || db.undo_last_delete())
            .await
            .map_err(|e| format!("撤回删除异常: {e}"))??;
    for card in &restored_cards {
        let label = format!("pin_card_{}", card.id);
        if app.get_webview_window(&label).is_none() {
            let _ = spawn_pinned_card_window(&app, state.db.clone(), card, None, None);
        }
    }
    if !restored.is_empty() {
        emit_shelf_refresh(&app, "undo");
    }
    Ok(restored)
}

#[tauri::command]
async fn clear_unpinned(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.clear_unpinned())
        .await
        .map_err(|e| format!("清空历史失败: {e}"))??;
    emit_shelf_refresh(&app, "clear");
    Ok(())
}

#[tauri::command]
fn list_pinboards(state: State<AppState>) -> Result<Vec<Pinboard>, String> {
    state.db.list_pinboards()
}

#[tauri::command]
fn create_pinboard(state: State<AppState>, name: String, color: String) -> Result<Pinboard, String> {
    state.db.create_pinboard(name, color)
}

#[tauri::command]
fn delete_pinboard(state: State<AppState>, id: i64) -> Result<(), String> {
    state.db.delete_pinboard(id)
}

#[tauri::command]
fn update_pinboard(
    state: State<AppState>,
    id: i64,
    name: String,
    color: String,
) -> Result<Pinboard, String> {
    state.db.update_pinboard(id, name, color)
}

#[tauri::command]
fn reorder_pinboards(state: State<AppState>, ordered_ids: Vec<i64>) -> Result<(), String> {
    state.db.reorder_pinboards(ordered_ids)
}

#[tauri::command]
fn assign_item_to_pinboard(
    app: AppHandle,
    state: State<AppState>,
    item_id: i64,
    pinboard_id: i64,
) -> Result<Vec<i64>, String> {
    let ids = state.db.assign_item_to_pinboard(item_id, pinboard_id)?;
    if let Ok(Some(updated)) = state.db.get_item_by_id(item_id) {
        emit_item_updated(&app, updated, &["pinboard"]);
    }
    Ok(ids)
}

#[tauri::command]
fn toggle_item_pinboard(
    app: AppHandle,
    state: State<AppState>,
    item_id: i64,
    pinboard_id: i64,
) -> Result<Vec<i64>, String> {
    let ids = state.db.toggle_item_pinboard(item_id, pinboard_id)?;
    if let Ok(Some(updated)) = state.db.get_item_by_id(item_id) {
        emit_item_updated(&app, updated, &["pinboard"]);
    }
    Ok(ids)
}

#[tauri::command]
fn reorder_history_items(state: State<AppState>, ordered_item_ids: Vec<i64>) -> Result<(), String> {
    state.db.reorder_history_items(ordered_item_ids)
}

#[tauri::command]
fn reorder_pinboard_items(
    state: State<AppState>,
    pinboard_id: i64,
    ordered_item_ids: Vec<i64>,
) -> Result<(), String> {
    state.db.reorder_pinboard_items(pinboard_id, ordered_item_ids)
}

#[tauri::command]
fn list_running_apps(state: State<AppState>) -> Vec<RunningAppInfo> {
    platform::list_running_apps(state.db.images_dir())
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> AppSettings {
    let mut s = state.db.get_settings();
    s.launch_at_startup = platform::is_launch_at_startup_enabled();
    s
}

fn apply_language_to_native_ui(app: &AppHandle, lang: &str) {
    let is_en = lang.starts_with("en");
    let titles: [(&str, &str, &str); 6] = [
        ("main", "LikePaste", "LikePaste"),
        ("settings", "LikePaste Preferences", "LikePaste 偏好设置"),
        ("quicklook", "LikePaste Preview", "LikePaste 预览"),
        ("newcard", "New Card", "新建卡片"),
        ("stack", "Paste Stack", "连续粘贴队列"),
        ("scratchpad", "Scratchpad Inbox", "临时收集箱笔记"),
    ];
    for (label, en_t, zh_t) in titles {
        if let Some(win) = app.get_webview_window(label) {
            let _ = win.set_title(if is_en { en_t } else { zh_t });
        }
    }
}

#[tauri::command]
fn save_settings(
    app: AppHandle,
    state: State<AppState>,
    settings: AppSettings,
) -> Result<(), String> {
    let prev = state.db.get_settings();
    if prev.shortcut != settings.shortcut
        || prev.paste_next_shortcut != settings.paste_next_shortcut
        || prev.paste_stack_enabled != settings.paste_stack_enabled
        || prev.pause_shortcut != settings.pause_shortcut
    {
        if let Err(err) = sync_global_shortcuts(&app, &settings) {
            let _ = sync_global_shortcuts(&app, &prev);
            return Err(err);
        }
    }
    if prev.launch_at_startup != settings.launch_at_startup {
        platform::set_launch_at_startup(settings.launch_at_startup)?;
    }
    state.keep_open.store(settings.keep_open, Ordering::SeqCst);
    state.db.save_settings(&settings)?;
    if !settings.eco_mode_enabled {
        set_eco_qos(false);
    }
    if prev.unified_overlay_enabled && !settings.unified_overlay_enabled {
        force_hide_unified_overlay(&app);
    }
    if prev.keep_open && !settings.keep_open {
        if let Some(main) = app.get_webview_window("main") {
            if main.is_visible().unwrap_or(false) {
                start_shelf_outside_click_watcher(&app);
            }
        }
    }
    let surface_changed = prev.card_surface_style != settings.card_surface_style
        || prev.theme != settings.theme;
    if let Some(main) = app.get_webview_window("main") {
        if main.is_visible().unwrap_or(false) {
            let layout_changed = prev.layout_mode != settings.layout_mode;
            let size_changed = prev.shelf_height != settings.shelf_height
                || prev.shelf_width_percent != settings.shelf_width_percent
                || prev.side_drawer_width != settings.side_drawer_width;
            let popover_size_changed = prev.popover_width != settings.popover_width
                || prev.popover_height != settings.popover_height;
            if layout_changed {
                #[cfg(target_os = "windows")]
                let hwnd_opt = main.hwnd().ok().map(|h| h.0 as isize);
                #[cfg(target_os = "windows")]
                if let Some(hwnd_raw) = hwnd_opt {
                    // Cloak while resizing & letting React commit the new layout DOM (atomic anti-flash)
                    cloak_main_with_fallback(hwnd_raw, 160);
                }
                apply_shelf_geometry(&app, &settings);
            } else if size_changed && settings.layout_mode != "cursor-popover" {
                apply_shelf_geometry(&app, &settings);
            } else if popover_size_changed && settings.layout_mode == "cursor-popover" {
                apply_popover_size_in_place(&app, settings.popover_width, settings.popover_height);
            }
        }
    }
    if surface_changed {
        reapply_all_window_surfaces(&app, &state.db, &settings);
    }
    if prev.language != settings.language {
        apply_language_to_native_ui(&app, &settings.language);
    }
    let _ = app.emit("settings-updated", settings);
    Ok(())
}

#[tauri::command]
async fn apply_layout_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    layout_mode: String,
) -> Result<(), String> {
    let mut settings = state.db.get_settings();
    if settings.layout_mode == layout_mode {
        return Ok(());
    }
    settings.layout_mode = layout_mode;
    if let Some(main) = app.get_webview_window("main") {
        if main.is_visible().unwrap_or(false) {
            #[cfg(target_os = "windows")]
            if let Ok(hwnd) = main.hwnd() {
                cloak_main_with_fallback(hwnd.0 as isize, 160);
            }
            apply_shelf_geometry(&app, &settings);
        }
    }
    let settings_for_emit = settings.clone();
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.save_settings(&settings))
        .await
        .map_err(|e| format!("保存布局设置失败: {e}"))??;
    let _ = app.emit("settings-updated", settings_for_emit);
    Ok(())
}

#[tauri::command]
fn set_keep_open(
    app: AppHandle,
    state: State<AppState>,
    keep_open: bool,
) -> Result<(), String> {
    let mut settings = state.db.get_settings();
    let prev_keep = settings.keep_open;
    settings.keep_open = keep_open;
    state.keep_open.store(keep_open, Ordering::SeqCst);
    state.db.save_settings(&settings)?;
    if prev_keep && !keep_open {
        if let Some(main) = app.get_webview_window("main") {
            if main.is_visible().unwrap_or(false) {
                start_shelf_outside_click_watcher(&app);
            }
        }
    }
    let _ = app.emit("settings-updated", settings);
    Ok(())
}

#[tauri::command]
fn resize_shelf_height(
    app: AppHandle,
    state: State<AppState>,
    height: u32,
    persist: bool,
) -> Result<(), String> {
    let clamped = height.clamp(240, 560);
    let mut settings = state.db.get_settings();
    settings.shelf_height = clamped;
    apply_shelf_geometry(&app, &settings);
    if persist {
        state.db.save_settings(&settings)?;
        let _ = app.emit("settings-updated", settings);
    }
    Ok(())
}

#[tauri::command]
fn resize_side_width(
    app: AppHandle,
    state: State<AppState>,
    width: u32,
    persist: bool,
) -> Result<(), String> {
    let clamped = width.clamp(320, 520);
    let mut settings = state.db.get_settings();
    settings.side_drawer_width = clamped;
    apply_shelf_geometry(&app, &settings);
    if persist {
        state.db.save_settings(&settings)?;
        let _ = app.emit("settings-updated", settings);
    }
    Ok(())
}

fn apply_popover_size_in_place(app: &AppHandle, logical_w: u32, logical_h: u32) {
    if let Some(window) = app.get_webview_window("main") {
        let pos = window.outer_position().unwrap_or(PhysicalPosition::new(100, 100));
        let cur_sz = window.outer_size().unwrap_or(PhysicalSize::new(360, 420));
        let center_x = pos.x + (cur_sz.width as i32) / 2;
        let center_y = pos.y + (cur_sz.height as i32) / 2;
        let work_opt = platform::get_monitor_work_area_at_point(center_x, center_y)
            .or_else(platform::get_cursor_monitor_work_area);

        let (x, y, w, h) = if let Some(work) = work_opt {
            let scale = work.scale_factor.max(0.75);
            let work_w = work.width.max(320);
            let work_h = work.height.max(240);
            let margin = ((12.0 * scale).round() as i32).min(work_w / 12).min(work_h / 12);
            let max_w = (work_w - margin * 2).max(260.min(work_w));
            let max_h = (work_h - margin * 2).max(260.min(work_h));
            let min_w = ((280.0 * scale).round() as i32).min(max_w);
            let min_h = ((300.0 * scale).round() as i32).min(max_h);
            let w = ((logical_w.clamp(280, 620) as f64) * scale).round() as i32;
            let h = ((logical_h.clamp(300, 780) as f64) * scale).round() as i32;
            let final_w = w.clamp(min_w, max_w);
            let final_h = h.clamp(min_h, max_h);
            let cx = pos.x.clamp(work.x + margin, (work.x + work_w - final_w - margin).max(work.x + margin));
            let cy = pos.y.clamp(work.y + margin, (work.y + work_h - final_h - margin).max(work.y + margin));
            (cx, cy, final_w, final_h)
        } else {
            let scale = window.scale_factor().unwrap_or(1.0).max(0.75);
            let w = ((logical_w.clamp(280, 620) as f64) * scale).round() as i32;
            let h = ((logical_h.clamp(300, 780) as f64) * scale).round() as i32;
            (pos.x, pos.y, w, h)
        };
        #[cfg(target_os = "windows")]
        {
            if let Ok(hwnd) = window.hwnd() {
                platform::set_window_bounds_atomic(hwnd.0 as isize, x, y, w, h);
                return;
            }
        }
        let _ = window.set_position(PhysicalPosition::new(x, y));
        let _ = window.set_size(PhysicalSize::new(w as u32, h as u32));
    }
}

#[tauri::command]
fn resize_popover_size(
    app: AppHandle,
    state: State<AppState>,
    width: u32,
    height: u32,
    persist: bool,
) -> Result<(), String> {
    let clamped_w = width.clamp(280, 620);
    let clamped_h = height.clamp(300, 780);
    apply_popover_size_in_place(&app, clamped_w, clamped_h);
    if persist {
        let mut settings = state.db.get_settings();
        settings.popover_width = clamped_w;
        settings.popover_height = clamped_h;
        state.db.save_settings(&settings)?;
        let _ = app.emit("settings-updated", settings);
    }
    Ok(())
}

#[tauri::command]
fn get_settings_file_path(state: State<AppState>) -> String {
    state.db.settings_file_path().to_string_lossy().to_string()
}

#[tauri::command]
fn get_log_file_path() -> String {
    logger::log_file_path()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default()
}

#[tauri::command]
fn open_settings(app: AppHandle) {
    show_settings_window(&app);
}

#[tauri::command]
fn close_settings(app: AppHandle) {
    destroy_window_now(&app, "settings");
}

#[tauri::command]
fn open_onboarding_window(app: AppHandle) {
    show_onboarding_window(&app);
}

#[tauri::command]
fn close_onboarding_window(app: AppHandle) {
    destroy_window_now(&app, "onboarding");
}

fn compute_quicklook_bounds(
    work: &win32_helper::MonitorRect,
    shelf_h: i32,
    item: &ClipboardItem,
    mode: &str,
    settings: &AppSettings,
) -> (i32, i32, i32, i32) {
    let sf = work.scale_factor.max(1.0);
    let margin = (24.0 * sf).round() as i32;
    let work_lw = (work.width as f64) / sf;
    let avail_lh = ((work.height - shelf_h).max(320) as f64) / sf;

    let max_lw = (work_lw * 0.84).clamp(480.0, 1280.0);
    let max_lh = (avail_lh * 0.86).clamp(340.0, 880.0);

    let (target_lw, target_lh) = if mode == "edit" {
        ((960.0f64).min(max_lw).max(620.0), (640.0f64).min(max_lh).max(460.0))
    } else if mode == "extract" && item.content_type == ContentType::Image {
        ((960.0f64).min(max_lw).max(680.0), (600.0f64).min(max_lh).max(440.0))
    } else if item.content_type == ContentType::Image {
        let (iw, ih) = item
            .metadata_json
            .as_deref()
            .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
            .map(|v| {
                (
                    v.get("width").and_then(|n| n.as_f64()).unwrap_or(0.0),
                    v.get("height").and_then(|n| n.as_f64()).unwrap_or(0.0),
                )
            })
            .filter(|(w, h)| *w > 0.0 && *h > 0.0)
            .unwrap_or_else(|| {
                let (w, h) =
                    image::image_dimensions(Path::new(&item.text_content)).unwrap_or((760, 520));
                (w as f64, h as f64)
            });

        let chrome_w = 32.0;
        let chrome_h = 72.0; // compact top bar (44) + inner padding (28), no bottom footer
        let avail_img_w = (max_lw - chrome_w).max(360.0);
        let avail_img_h = (max_lh - chrome_h).max(220.0);

        // Treat image natural pixels at logical 1:1 (or scaled down cleanly to fit viewport)
        let fit = (avail_img_w / iw.max(1.0))
            .min(avail_img_h / ih.max(1.0))
            .min(1.0);
        let fitted_w = iw * fit;
        let fitted_h = ih * fit;

        // Keep window aspect ratio closely hugging the image while ensuring toolbar fits comfortably
        let lw = (fitted_w + chrome_w).clamp(480.0, max_lw);
        let lh = (fitted_h + chrome_h).clamp(320.0, max_lh);
        (lw, lh)
    } else {
        // Smart text/code/link sizing based on content length & line count
        let line_cnt = item.text_content.lines().count();
        let char_cnt = item.text_content.chars().count();
        if char_cnt < 180 && line_cnt <= 5 {
            (560.0f64.min(max_lw), 340.0f64.min(max_lh))
        } else if char_cnt < 900 && line_cnt <= 18 {
            (
                (settings.quick_look_width.max(680) as f64).min(max_lw),
                (settings.quick_look_height.max(440) as f64).min(max_lh),
            )
        } else {
            (
                (settings.quick_look_width.max(820) as f64).min(max_lw),
                (settings.quick_look_height.max(560) as f64).min(max_lh),
            )
        }
    };

    let w = (target_lw * sf).round() as i32;
    let h = (target_lh * sf).round() as i32;
    let max_w = (work.width - margin * 2).max(400);
    let max_h = (work.height - shelf_h - margin * 2).max(280);
    let final_w = w.min(max_w);
    let final_h = h.min(max_h);
    let x = work.x + (work.width - final_w) / 2;
    let y = work.y + ((work.height - shelf_h - final_h) / 2).max(margin / 2);
    (x, y, final_w, final_h)
}

fn apply_quicklook_bounds(app: &AppHandle, state: &State<AppState>, item: &ClipboardItem, mode: &str) {
    let Some(ql) = app.get_webview_window("quicklook") else {
        return;
    };
    let settings = state.db.get_settings();
    if let Some(work) = platform::get_cursor_monitor_work_area() {
        let sf = work.scale_factor.max(1.0);
        let main_visible = app
            .get_webview_window("main")
            .and_then(|m| m.is_visible().ok())
            .unwrap_or(false);
        let logical_shelf_h = if main_visible && settings.layout_mode == "bottom" {
            (settings.shelf_height.clamp(240, 560)) as f64
        } else {
            0.0
        };
        let shelf_h = if logical_shelf_h > 0.0 {
            ((logical_shelf_h * sf).round() as i32)
                .min((work.height as f64 * 0.60) as i32)
                .max(200)
        } else {
            0
        };
        let (x, y, w, h) = compute_quicklook_bounds(&work, shelf_h, item, mode, &settings);

        // No-jump window guard: when switching images while QuickLook is already visible in preview mode,
        // skip resizing the window if the target dimensions differ by less than 15%.
        if mode == "preview" && ql.is_visible().unwrap_or(false) {
            if let Ok(cur_sz) = ql.outer_size() {
                let cw = cur_sz.width as f64;
                let ch = cur_sz.height as f64;
                if cw > 100.0 && ch > 100.0 {
                    let dw = ((w as f64) - cw).abs() / cw;
                    let dh = ((h as f64) - ch).abs() / ch;
                    if dw < 0.15 && dh < 0.15 {
                        return;
                    }
                }
            }
        }

        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = ql.hwnd() {
            platform::set_window_bounds_atomic(hwnd.0 as isize, x, y, w, h);
            platform::remove_window_border_artifacts(hwnd.0 as isize, true);
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = ql.set_position(PhysicalPosition::new(x, y));
            let _ = ql.set_size(PhysicalSize::new(w as u32, h as u32));
        }
    }
}

fn show_quicklook_for_item(
    app: &AppHandle,
    state: &State<AppState>,
    item: ClipboardItem,
    mode: Option<String>,
) -> Result<(), String> {
    let mode_str = mode.unwrap_or_else(|| "preview".to_string());
    if let Ok(mut slot) = state.quicklook_item.lock() {
        *slot = Some(item.clone());
    }
    if let Ok(mut mslot) = state.quicklook_mode.lock() {
        *mslot = mode_str.clone();
    }
    let s_ql = state.db.get_settings();
    let surface_style = s_ql.card_surface_style;
    let is_dark = resolve_is_dark_theme(&s_ql.theme);
    if is_window_ready("quicklook") {
        if let Some(ql) = app.get_webview_window("quicklook") {
            bump_window_gen("quicklook");
            set_webview_low_memory(&ql, false);
            apply_quicklook_surface(&ql, &surface_style, is_dark);
            apply_quicklook_bounds(app, state, &item, &mode_str);
            let _ = ql.emit("quicklook-item", item.clone());
            let _ = ql.emit("quicklook-mode", mode_str.clone());
            let _ = ql.show();
            // Re-apply after show() to guarantee crisp cross-DPI bounds
            apply_quicklook_bounds(app, state, &item, &mode_str);
            let _ = ql.set_focus();
            return Ok(());
        }
    }
    if mark_window_creating("quicklook") {
        let app_c = app.clone();
        let style_c = surface_style.clone();
        tauri::async_runtime::spawn(async move {
            let res = tauri::WebviewWindowBuilder::new(
                &app_c,
                "quicklook",
                tauri::WebviewUrl::App("index.html?view=quicklook".into()),
            )
            .title("QuickLook 预览")
            .inner_size(720.0, 520.0)
            .resizable(true)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .visible(false)
            .shadow(false)
            .disable_drag_drop_handler()
            .build();
            match res {
                Ok(win) => {
                    apply_quicklook_surface(&win, &style_c, is_dark);
                    attach_flush_on_close(&app_c, &win, "quicklook", true);
                }
                Err(_) => clear_window_slot("quicklook"),
            }
        });
    }
    Ok(())
}

#[tauri::command]
fn open_quicklook(app: AppHandle, state: State<AppState>, item: ClipboardItem) -> Result<(), String> {
    show_quicklook_for_item(&app, &state, item, Some("preview".to_string()))
}

#[tauri::command]
fn open_quicklook_by_id(
    app: AppHandle,
    state: State<AppState>,
    item_id: i64,
    mode: Option<String>,
) -> Result<(), String> {
    let item = state
        .db
        .get_item_by_id(item_id)?
        .ok_or_else(|| "未找到该记录".to_string())?;
    show_quicklook_for_item(&app, &state, item, mode)
}

#[tauri::command]
fn get_quicklook_item(state: State<AppState>) -> Option<ClipboardItem> {
    state.quicklook_item.lock().ok().and_then(|s| s.clone())
}

#[tauri::command]
fn get_quicklook_mode(state: State<AppState>) -> String {
    state
        .quicklook_mode
        .lock()
        .ok()
        .map(|s| s.clone())
        .unwrap_or_else(|| "preview".to_string())
}

#[tauri::command]
fn update_quicklook_item(app: AppHandle, state: State<AppState>, item: ClipboardItem) {
    if let Ok(mut slot) = state.quicklook_item.lock() {
        *slot = Some(item.clone());
    }
    if let Some(ql) = app.get_webview_window("quicklook") {
        let _ = ql.emit("quicklook-item", item);
    }
}

#[tauri::command]
fn resize_quicklook_for_mode(app: AppHandle, state: State<AppState>, mode: String) {
    let item_opt = state.quicklook_item.lock().ok().and_then(|g| g.clone());
    if let Some(item) = item_opt {
        apply_quicklook_bounds(&app, &state, &item, &mode);
    }
}

#[tauri::command]
fn navigate_quicklook(app: AppHandle, delta: i32) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.emit("quicklook-navigate", delta);
    }
}

#[tauri::command]
fn close_quicklook(app: AppHandle) {
    hide_quicklook(&app);
    if let Some(main) = app.get_webview_window("main") {
        if main.is_visible().unwrap_or(false) {
            let _ = main.set_focus();
        }
    }
}

#[tauri::command]
fn paste_item(
    app: AppHandle,
    state: State<AppState>,
    item_id: Option<i64>,
    text: String,
    plain_text: bool,
    auto_paste: bool,
) -> Result<String, String> {
    clipboard::suppress_next_event();
    let mut mode = "plain";
    if !plain_text {
        if let Some(id) = item_id {
            if let Ok(Some(item)) = state.db.get_item_by_id(id) {
                if item.content_type == models::ContentType::Files {
                    let paths: Vec<PathBuf> = text
                        .lines()
                        .map(|s| s.trim())
                        .filter(|s| !s.is_empty())
                        .map(PathBuf::from)
                        .filter(|p| p.exists())
                        .collect();
                    if !paths.is_empty() && platform::write_clipboard_files(&paths).is_ok() {
                        mode = "files";
                    }
                }
            }
            if mode == "plain" {
                if let Ok(formats) = state.db.get_item_formats(id) {
                    if !formats.is_empty() {
                        if platform::write_clipboard_raw_formats(&text, &formats).is_ok() {
                            mode = "rich";
                        }
                    }
                }
            }
        }
    }
    if mode == "plain" {
        if let Err(e) = platform::write_clipboard_text(&text) {
            clipboard::clear_suppress_event();
            return Err(e);
        }
    }

    if state.keep_open.load(Ordering::SeqCst) {
        hide_quicklook(&app);
    } else {
        hide_shelf_and_quicklook(&app);
    }

    if auto_paste {
        if platform::is_foreground_elevated_above_self() {
            show_system_notice_toast(&app, elevated_paste_notice_text(&app));
            std::thread::spawn(|| {
                platform::restore_focus_only();
            });
        } else {
            std::thread::spawn(|| {
                platform::restore_focus_and_paste();
            });
        }
    }
    Ok(mode.to_string())
}

#[tauri::command]
async fn export_backup_to_desktop(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<models::BackupExportResult, String> {
    let desktop = app
        .path()
        .desktop_dir()
        .or_else(|_| app.path().download_dir())
        .map_err(|e| format!("无法定位桌面目录: {e}"))?;
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _eco = EcoQosBusyGuard::new();
        let ts = chrono::Local::now().format("%Y%m%d-%H%M%S");
        let file_path = desktop.join(format!("LikePaste-Backup-{ts}.zip"));
        let (item_count, pinboard_count, image_count, size_bytes) =
            db.export_backup_zip(&file_path)?;
        Ok(models::BackupExportResult {
            file_path: file_path.to_string_lossy().to_string(),
            item_count,
            pinboard_count,
            image_count,
            size_bytes,
        })
    })
    .await
    .map_err(|e| format!("导出备份任务异常: {e}"))?
}

#[tauri::command]
async fn pick_backup_file() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(platform::pick_backup_file_dialog)
        .await
        .map_err(|e| format!("打开文件选择框失败: {e}"))
}

#[tauri::command]
async fn import_backup_from_path(
    app: AppHandle,
    state: State<'_, AppState>,
    file_path: String,
    mode: String,
) -> Result<models::BackupImportResult, String> {
    if !is_safe_local_path(&file_path) {
        return Err("无效的备份文件路径".to_string());
    }
    let is_replace = mode == "replace";
    let db = state.db.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        let _eco = EcoQosBusyGuard::new();
        let p = std::path::Path::new(&file_path);
        if !p.exists() {
            return Err("备份文件不存在".to_string());
        }
        let is_zip = p
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.eq_ignore_ascii_case("zip"))
            .unwrap_or(false)
            || std::fs::File::open(p)
                .ok()
                .and_then(|mut f| {
                    use std::io::Read;
                    let mut magic = [0u8; 2];
                    f.read_exact(&mut magic).ok().map(|_| magic == *b"PK")
                })
                .unwrap_or(false);
        if is_zip {
            db.import_backup_zip(p, &mode)
        } else {
            let json = std::fs::read_to_string(p)
                .map_err(|e| format!("读取 JSON 备份失败: {e}"))?;
            db.import_backup_json(&json, &mode)
        }
    })
    .await
    .map_err(|e| format!("导入备份任务异常: {e}"))??;
    let settings = state.db.get_settings();
    state.keep_open.store(settings.keep_open, Ordering::SeqCst);
    let _ = sync_global_shortcuts(&app, &settings);
    apply_language_to_native_ui(&app, &settings.language);
    reapply_all_window_surfaces(&app, &state.db, &settings);
    if is_replace {
        for (label, win) in app.webview_windows() {
            if label.starts_with("pin_card_") {
                let _ = win.close();
            }
        }
        if let Ok(cards) = state.db.list_pinned_cards() {
            for card in cards.into_iter().take(MAX_PINNED_CARDS) {
                let _ = spawn_pinned_card_window(&app, state.db.clone(), &card, None, None);
            }
        }
    }
    let _ = app.emit("settings-updated", settings);
    emit_shelf_refresh(&app, "import");
    Ok(res)
}

#[tauri::command]
async fn import_backup_from_json(
    app: AppHandle,
    state: State<'_, AppState>,
    json_content: String,
    mode: String,
) -> Result<models::BackupImportResult, String> {
    let is_replace = mode == "replace";
    let db = state.db.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        db.import_backup_json(&json_content, &mode)
    })
    .await
    .map_err(|e| format!("导入备份任务异常: {e}"))??;
    let settings = state.db.get_settings();
    state.keep_open.store(settings.keep_open, Ordering::SeqCst);
    let _ = sync_global_shortcuts(&app, &settings);
    apply_language_to_native_ui(&app, &settings.language);
    reapply_all_window_surfaces(&app, &state.db, &settings);
    if is_replace {
        for (label, win) in app.webview_windows() {
            if label.starts_with("pin_card_") {
                let _ = win.close();
            }
        }
        if let Ok(cards) = state.db.list_pinned_cards() {
            for card in cards.into_iter().take(MAX_PINNED_CARDS) {
                let _ = spawn_pinned_card_window(&app, state.db.clone(), &card, None, None);
            }
        }
    }
    let _ = app.emit("settings-updated", settings);
    emit_shelf_refresh(&app, "import");
    Ok(res)
}

#[tauri::command]
fn paste_table_as_markdown(
    app: AppHandle,
    state: State<AppState>,
    text: String,
    auto_paste: bool,
) -> Result<String, String> {
    let md = rich_paste::table_to_markdown(&text)
        .ok_or_else(|| "未检测到可转换的表格结构（需含 Excel/TSV 制表符矩阵）".to_string())?;
    clipboard::suppress_next_event();
    platform::write_clipboard_text(&md)?;
    if !state.keep_open.load(Ordering::SeqCst) {
        hide_shelf_and_quicklook(&app);
    }
    if auto_paste {
        if platform::is_foreground_elevated_above_self() {
            show_system_notice_toast(&app, elevated_paste_notice_text(&app));
            std::thread::spawn(|| {
                platform::restore_focus_only();
            });
        } else {
            std::thread::spawn(|| {
                platform::restore_focus_and_paste();
            });
        }
    }
    Ok(md)
}

#[tauri::command]
fn paste_mathml_for_word(
    app: AppHandle,
    state: State<AppState>,
    plain_text: String,
    mathml_fragment: String,
    auto_paste: bool,
) -> Result<(), String> {
    let cf_html = rich_paste::build_cf_html(&mathml_fragment);
    clipboard::suppress_next_event();
    platform::write_clipboard_rich(&plain_text, Some(&cf_html), None)?;
    if !state.keep_open.load(Ordering::SeqCst) {
        hide_shelf_and_quicklook(&app);
    }
    if auto_paste {
        if platform::is_foreground_elevated_above_self() {
            show_system_notice_toast(&app, elevated_paste_notice_text(&app));
            std::thread::spawn(|| {
                platform::restore_focus_only();
            });
        } else {
            std::thread::spawn(|| {
                platform::restore_focus_and_paste();
            });
        }
    }
    Ok(())
}

#[tauri::command]
fn paste_image_item(
    app: AppHandle,
    state: State<AppState>,
    image_path: String,
    auto_paste: bool,
) -> Result<(), String> {
    clipboard::suppress_next_event();
    if let Err(err) = platform::write_clipboard_image_from_file(Path::new(&image_path)) {
        clipboard::clear_suppress_event();
        return Err(err);
    }

    if state.keep_open.load(Ordering::SeqCst) {
        hide_quicklook(&app);
    } else {
        hide_shelf_and_quicklook(&app);
    }

    if auto_paste {
        if platform::is_foreground_elevated_above_self() {
            show_system_notice_toast(&app, elevated_paste_notice_text(&app));
            std::thread::spawn(|| {
                platform::restore_focus_only();
            });
        } else {
            std::thread::spawn(|| {
                platform::restore_focus_and_paste();
            });
        }
    }
    Ok(())
}

#[tauri::command]
fn set_window_always_on_top(app: AppHandle, label: String, always_on_top: bool) -> Result<(), String> {
    if label != "stack" && label != "scratchpad" {
        return Err("unsupported window label".to_string());
    }
    if let Some(win) = app.get_webview_window(&label) {
        win.set_always_on_top(always_on_top).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn close_stack_window(app: AppHandle) {
    destroy_window_now(&app, "stack");
}

#[tauri::command]
fn toggle_stack_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("stack") {
        if win.is_visible().unwrap_or(false) {
            destroy_window_now(&app, "stack");
        } else {
            show_stack_window(&app);
        }
    } else {
        show_stack_window(&app);
    }
}

#[tauri::command]
fn get_stack_state(state: State<AppState>) -> StackState {
    snapshot_stack_state(&state)
}

#[tauri::command]
fn stack_toggle_item(app: AppHandle, state: State<AppState>, item: ClipboardItem) -> StackState {
    if let Ok(mut guard) = state.stack_items.lock() {
        if let Some(pos) = guard.iter().position(|it| it.id == item.id) {
            guard.remove(pos);
        } else {
            guard.push(item);
        }
    }
    let snap = snapshot_stack_state(&state);
    let _ = app.emit("stack-updated", snap.clone());
    snap
}

#[tauri::command]
fn stack_push_item(app: AppHandle, state: State<AppState>, item: ClipboardItem) -> StackState {
    if let Ok(mut guard) = state.stack_items.lock() {
        if !guard.iter().any(|it| it.id == item.id) {
            guard.push(item);
        }
    }
    let snap = snapshot_stack_state(&state);
    let _ = app.emit("stack-updated", snap.clone());
    snap
}

#[tauri::command]
fn stack_remove_at(app: AppHandle, state: State<AppState>, index: usize) -> StackState {
    if let Ok(mut guard) = state.stack_items.lock() {
        if index < guard.len() {
            guard.remove(index);
        }
    }
    let snap = snapshot_stack_state(&state);
    let _ = app.emit("stack-updated", snap.clone());
    snap
}

#[tauri::command]
fn stack_reorder(
    app: AppHandle,
    state: State<AppState>,
    from_index: usize,
    to_index: usize,
) -> StackState {
    if let Ok(mut guard) = state.stack_items.lock() {
        if from_index < guard.len() && to_index < guard.len() && from_index != to_index {
            let moved = guard.remove(from_index);
            guard.insert(to_index, moved);
        }
    }
    let snap = snapshot_stack_state(&state);
    let _ = app.emit("stack-updated", snap.clone());
    snap
}

#[tauri::command]
fn stack_reverse(app: AppHandle, state: State<AppState>) -> StackState {
    if let Ok(mut guard) = state.stack_items.lock() {
        guard.reverse();
    }
    let snap = snapshot_stack_state(&state);
    let _ = app.emit("stack-updated", snap.clone());
    snap
}

#[tauri::command]
fn stack_clear(app: AppHandle, state: State<AppState>) -> StackState {
    if let Ok(mut guard) = state.stack_items.lock() {
        guard.clear();
    }
    let snap = snapshot_stack_state(&state);
    let _ = app.emit("stack-updated", snap.clone());
    snap
}

#[tauri::command]
fn stack_set_auto_collect(app: AppHandle, state: State<AppState>, enabled: bool) -> StackState {
    state.stack_auto_collect.store(enabled, Ordering::SeqCst);
    let snap = snapshot_stack_state(&state);
    let _ = app.emit("stack-updated", snap.clone());
    snap
}

#[tauri::command]
fn stack_paste_next(app: AppHandle) -> Result<bool, String> {
    paste_next_from_stack_direct(&app, true)
}

#[tauri::command]
fn stack_paste_at(app: AppHandle, state: State<AppState>, index: usize) -> Result<bool, String> {
    let target = {
        let mut guard = state.stack_items.lock().map_err(|e| e.to_string())?;
        if index < guard.len() {
            Some(guard.remove(index))
        } else {
            None
        }
    };
    let Some(item) = target else {
        return Ok(false);
    };
    emit_stack_updated(&app);
    paste_clipboard_item_direct(&app, &item, true)?;
    Ok(true)
}

#[tauri::command]
fn stack_paste_merged(app: AppHandle, state: State<AppState>) -> Result<usize, String> {
    let text_items: Vec<ClipboardItem> = {
        let mut guard = state.stack_items.lock().map_err(|e| e.to_string())?;
        let filtered: Vec<ClipboardItem> = guard
            .iter()
            .filter(|it| it.content_type != ContentType::Image)
            .cloned()
            .collect();
        if !filtered.is_empty() {
            guard.clear();
        }
        filtered
    };
    if text_items.is_empty() {
        return Ok(0);
    }
    emit_stack_updated(&app);
    let merged = text_items
        .iter()
        .map(|it| it.text_content.as_str())
        .collect::<Vec<_>>()
        .join("\n");
    let mut synthetic = text_items[0].clone();
    synthetic.content_type = ContentType::Text;
    synthetic.text_content = merged;
    paste_clipboard_item_direct(&app, &synthetic, true)?;
    Ok(text_items.len())
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct OcrLayoutPayload {
    item: ClipboardItem,
    layout: Option<ocr::OcrLayout>,
}

#[tauri::command]
async fn run_item_ocr(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<OcrLayoutPayload, String> {
    let db = state.db.clone();
    let item = tauri::async_runtime::spawn_blocking(move || db.get_item_by_id(id))
        .await
        .map_err(|e| format!("查询记录异常: {e}"))??
        .ok_or_else(|| "未找到该图片记录".to_string())?;
    if item.content_type != ContentType::Image {
        return Err("仅支持对图片执行 OCR 文字识别".to_string());
    }
    let path_buf = PathBuf::from(&item.text_content);
    let res = tauri::async_runtime::spawn_blocking(move || {
        ocr::recognize_image_with_layout(&path_buf)
    })
    .await
    .map_err(|e| format!("OCR 后台任务异常: {e}"))??;

    // Sensitive images: return in-memory OCR result without persisting to SQLite
    if item.is_sensitive {
        let mut ephemeral = item;
        ephemeral.ocr_text = if res.text.trim().is_empty() {
            None
        } else {
            Some(res.text)
        };
        return Ok(OcrLayoutPayload {
            item: ephemeral,
            layout: Some(res.layout),
        });
    }

    let db2 = state.db.clone();
    let layout_clone = res.layout.clone();
    let updated = tauri::async_runtime::spawn_blocking(move || {
        db2.update_item_ocr_result(id, res.text, Some(&layout_clone))
    })
    .await
    .map_err(|e| format!("保存 OCR 结果异常: {e}"))??;
    emit_item_updated(&app, updated.clone(), &["ocr"]);
    Ok(OcrLayoutPayload {
        item: updated,
        layout: Some(res.layout),
    })
}

#[tauri::command]
async fn ensure_item_ocr_layout(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<OcrLayoutPayload, String> {
    let db = state.db.clone();
    let (item, existing_layout) = tauri::async_runtime::spawn_blocking(move || {
        let item = db.get_item_by_id(id)?;
        let layout = if item.is_some() {
            db.get_item_ocr_layout(id)?
        } else {
            None
        };
        Ok::<_, String>((item, layout))
    })
    .await
    .map_err(|e| format!("查询 OCR 缓存异常: {e}"))??;

    let item = item.ok_or_else(|| "未找到该图片记录".to_string())?;
    if item.content_type != ContentType::Image {
        return Ok(OcrLayoutPayload { item, layout: None });
    }
    if let Some(layout) = existing_layout {
        // Reuse existing layout (v1 legacy layouts still have valid word boxes; only re-run if empty)
        if !layout.lines.is_empty() || layout.version >= ocr::CURRENT_OCR_VERSION {
            return Ok(OcrLayoutPayload {
                item,
                layout: Some(layout),
            });
        }
    }

    let path_buf = PathBuf::from(&item.text_content);
    let res = tauri::async_runtime::spawn_blocking(move || {
        ocr::recognize_image_with_layout(&path_buf)
    })
    .await
    .map_err(|e| format!("OCR 后台任务异常: {e}"))??;

    // Sensitive images: return in-memory OCR layout without writing to SQLite
    if item.is_sensitive {
        let mut ephemeral = item;
        ephemeral.ocr_text = if res.text.trim().is_empty() {
            None
        } else {
            Some(res.text)
        };
        return Ok(OcrLayoutPayload {
            item: ephemeral,
            layout: Some(res.layout),
        });
    }

    let db2 = state.db.clone();
    let layout_clone = res.layout.clone();
    let updated = tauri::async_runtime::spawn_blocking(move || {
        db2.update_item_ocr_result(id, res.text, Some(&layout_clone))
    })
    .await
    .map_err(|e| format!("保存 OCR 布局异常: {e}"))??;
    emit_item_updated(&app, updated.clone(), &["ocr"]);
    Ok(OcrLayoutPayload {
        item: updated,
        layout: Some(res.layout),
    })
}

#[tauri::command]
fn get_item_by_id(state: State<AppState>, id: i64) -> Result<Option<ClipboardItem>, String> {
    state.db.get_item_by_id(id)
}

#[tauri::command]
fn copy_text_only(text: String) -> Result<(), String> {
    clipboard::suppress_next_event();
    platform::write_clipboard_text(&text)
}

#[tauri::command]
fn hide_image_quick_access(app: AppHandle) {
    clipboard::mark_image_qa_dismissed();
    logger::log_line("INFO", "hide_image_quick_access invoked");
    if let Ok(mut pending) = PENDING_IMAGE_QA.lock() {
        *pending = None;
    }
    hide_unified_overlay(&app, overlay::OverlayMode::ImageQuickAccess, None);
    if let Some(win) = app.get_webview_window("image_quick_access") {
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            platform::hide_window_direct(hwnd.0 as isize);
        }
        let _ = win.hide();
    }
    destroy_window_now(&app, "image_quick_access");
}

#[tauri::command]
fn resize_image_quick_access_stack(
    app: AppHandle,
    state: State<AppState>,
    count: usize,
    width: Option<f64>,
    height: Option<f64>,
) {
    if count == 0 {
        hide_image_quick_access(app);
        return;
    }
    let in_unified_qa = OVERLAY_COORD
        .lock()
        .ok()
        .map(|c| c.mode() == overlay::OverlayMode::ImageQuickAccess)
        .unwrap_or(false);
    if in_unified_qa {
        if let Some(win) = app.get_webview_window("overlay") {
            let pos = state.db.get_settings().image_quick_access_position;
            position_image_qa_window(&win, count, width, height, &pos, true);
            return;
        }
    }
    if get_window_status("image_quick_access") == Some(WindowStatus::Destroying) {
        return;
    }
    let Some(win) = app.get_webview_window("image_quick_access") else {
        return;
    };
    let pos = state.db.get_settings().image_quick_access_position;
    position_image_qa_window(&win, count, width, height, &pos, true);
}

#[tauri::command]
async fn start_native_file_drag(app: AppHandle, file_path: String) -> Result<(), String> {
    if !is_safe_local_path(&file_path) {
        return Err("无效或不安全的本地文件路径".to_string());
    }
    // Run Shell OLE drag-and-drop on main UI thread so Windows mouse capture cooperates cleanly
    let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
    let path_buf = PathBuf::from(file_path);
    NATIVE_FILE_DRAG_ACTIVE.store(true, Ordering::SeqCst);
    let _drag_guard = NativeFileDragGuard;
    app.run_on_main_thread(move || {
        let res = platform::start_native_file_drag(&path_buf);
        let _ = tx.send(res);
    })
    .map_err(|e| format!("调度拖拽失败: {e}"))?;
    rx.recv().map_err(|e| format!("拖拽中断: {e}"))?
}

#[tauri::command]
async fn start_native_files_drag(app: AppHandle, file_paths: Vec<String>) -> Result<(), String> {
    let safe_paths: Vec<PathBuf> = file_paths
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && is_safe_local_path(s))
        .map(PathBuf::from)
        .collect();
    if safe_paths.is_empty() {
        return Err("无效或不安全的本地文件路径".to_string());
    }
    let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
    NATIVE_FILE_DRAG_ACTIVE.store(true, Ordering::SeqCst);
    let _drag_guard = NativeFileDragGuard;
    app.run_on_main_thread(move || {
        let res = platform::start_native_files_drag(&safe_paths);
        let _ = tx.send(res);
    })
    .map_err(|e| format!("调度拖拽失败: {e}"))?;
    rx.recv().map_err(|e| format!("拖拽中断: {e}"))?
}

const MAX_PINNED_CARDS: usize = 10;
static PIN_OPEN_MUTEX: std::sync::LazyLock<Mutex<()>> =
    std::sync::LazyLock::new(|| Mutex::new(()));

fn spawn_pinned_card_window(
    app: &AppHandle,
    db: Arc<Database>,
    card: &models::PinnedCard,
    ratio_override: Option<f64>,
    img_dims: Option<(u32, u32)>,
) -> Result<(), String> {
    let label = format!("pin_card_{}", card.id);
    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let work_opt = platform::get_monitor_work_area_at_point(
        card.x + card.w.max(160) / 2,
        card.y + card.h.max(100) / 2,
    )
    .or_else(platform::get_cursor_monitor_work_area);
    let scale = work_opt
        .as_ref()
        .map(|w| w.scale_factor.max(1.0))
        .unwrap_or(1.0);
    let is_capsule = card.form == "capsule";
    let is_strip = card.form == "strip";
    let (target_pw, target_ph) = if is_strip {
        (
            (STRIP_RETRACTED_W * scale).round() as i32,
            (STRIP_RETRACTED_H * scale).round() as i32,
        )
    } else if is_capsule {
        (
            ((card.capsule_w as f64) * scale).round() as i32,
            ((card.capsule_h as f64) * scale).round() as i32,
        )
    } else {
        (card.w.max(160), card.h.max(100))
    };

    let init_log_w = if is_strip {
        STRIP_RETRACTED_W
    } else {
        ((target_pw as f64) / scale).max(140.0)
    };
    let init_log_h = if is_strip {
        STRIP_RETRACTED_H
    } else {
        ((target_ph as f64) / scale).max(32.0)
    };
    let ratio = ratio_override.unwrap_or_else(|| {
        ((card.w.max(1) as f64) / (card.h.max(1) as f64)).clamp(0.25, 4.0)
    });
    let (nw, nh) = img_dims.unwrap_or((0, 0));

    let url = format!(
        "index.html?view=pin&cardId={}&id={}&ratio={:.6}&nw={}&nh={}{}",
        card.id,
        card.item_id.unwrap_or(0),
        ratio,
        nw,
        nh,
        if is_strip {
            format!("&strip={}", card.dock_edge.as_deref().unwrap_or("right"))
        } else if is_capsule {
            "&collapsed=1".to_string()
        } else {
            String::new()
        }
    );

    let win = tauri::WebviewWindowBuilder::new(app, &label, tauri::WebviewUrl::App(url.into()))
        .title("LikePaste · 桌面卡片")
        .inner_size(init_log_w, init_log_h)
        .resizable(true)
        .maximizable(false)
        .decorations(false)
        .transparent(true)
        .always_on_top(card.always_on_top)
        .skip_taskbar(true)
        .visible(false)
        .shadow(false)
        .build()
        .map_err(|e| format!("创建桌面卡片窗口失败: {e}"))?;

    let (clamped_x, clamped_y) = if let Some(work) = work_opt {
        (
            card.x.clamp(work.x + 8, (work.x + work.width - target_pw - 8).max(work.x + 8)),
            card.y.clamp(work.y + 8, (work.y + work.height - target_ph - 8).max(work.y + 8)),
        )
    } else {
        (card.x, card.y)
    };

    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = win.hwnd() {
        platform::set_window_bounds_atomic_z(
            hwnd.0 as isize,
            clamped_x,
            clamped_y,
            target_pw,
            target_ph,
            card.always_on_top,
        );
        let pin_s = db.get_settings();
        apply_pin_card_surface(
            &win,
            is_pinned_card_image(&db, card),
            &card.form,
            &pin_s.card_surface_style,
            resolve_is_dark_theme(&pin_s.theme),
        );
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = win.set_position(PhysicalPosition::new(clamped_x, clamped_y));
    }

    // Persist position & size changes directly from native window events (debounced to avoid WAL storms during drag)
    let card_id = card.id;
    let db_evt = db.clone();
    let move_state = std::sync::Arc::new((
        std::sync::atomic::AtomicI32::new(clamped_x),
        std::sync::atomic::AtomicI32::new(clamped_y),
        std::sync::atomic::AtomicU64::new(0),
    ));
    win.on_window_event(move |event| match event {
        tauri::WindowEvent::Moved(pos) => {
            if let Ok(anchors) = CAPSULE_PREVIEW_ANCHORS.lock() {
                if anchors.contains_key(&card_id) {
                    return;
                }
            }
            move_state.0.store(pos.x, std::sync::atomic::Ordering::Relaxed);
            move_state.1.store(pos.y, std::sync::atomic::Ordering::Relaxed);
            let seq = move_state
                .2
                .fetch_add(1, std::sync::atomic::Ordering::SeqCst)
                + 1;
            let state_clone = move_state.clone();
            let db_moved = db_evt.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(160));
                if state_clone.2.load(std::sync::atomic::Ordering::SeqCst) != seq {
                    return;
                }
                if let Ok(anchors) = CAPSULE_PREVIEW_ANCHORS.lock() {
                    if anchors.contains_key(&card_id) {
                        return;
                    }
                }
                let final_x = state_clone.0.load(std::sync::atomic::Ordering::Relaxed);
                let final_y = state_clone.1.load(std::sync::atomic::Ordering::Relaxed);
                let _ = db_moved.update_pinned_card(
                    card_id,
                    models::PinnedCardPatch {
                        x: Some(final_x),
                        y: Some(final_y),
                        ..Default::default()
                    },
                );
            });
        }
        tauri::WindowEvent::Resized(sz) => {
            if let Ok(anchors) = CAPSULE_PREVIEW_ANCHORS.lock() {
                if anchors.contains_key(&card_id) {
                    return;
                }
            }
            if let Ok(Some(cur)) = db_evt.get_pinned_card(card_id) {
                if cur.form == "card" && sz.width >= 120 && sz.height >= 80 {
                    let _ = db_evt.update_pinned_card(
                        card_id,
                        models::PinnedCardPatch {
                            w: Some(sz.width as i32),
                            h: Some(sz.height as i32),
                            ..Default::default()
                        },
                    );
                } else if cur.form == "capsule" {
                    let sf = platform::get_cursor_monitor_work_area()
                        .map(|w| w.scale_factor.max(1.0))
                        .unwrap_or(1.0);
                    let lw = ((sz.width as f64) / sf).round() as i32;
                    let lh = ((sz.height as f64) / sf).round() as i32;
                    if (140..=420).contains(&lw) && (28..=68).contains(&lh) {
                        let _ = db_evt.update_pinned_card(
                            card_id,
                            models::PinnedCardPatch {
                                capsule_w: Some(lw),
                                capsule_h: Some(lh),
                                ..Default::default()
                            },
                        );
                    }
                }
            }
        }
        _ => {}
    });

    let _ = win.show();
    Ok(())
}

#[tauri::command]
async fn create_manual_item(
    app: AppHandle,
    state: State<'_, AppState>,
    content_type: String,
    title: Option<String>,
    text_content: String,
    pinboard_id: Option<i64>,
) -> Result<ClipboardItem, String> {
    if text_content.trim().is_empty() {
        return Err("卡片内容不能为空".to_string());
    }
    let ctype = ContentType::from_str(&content_type);
    let db = state.db.clone();
    let item = tauri::async_runtime::spawn_blocking(move || {
        db.create_manual_item(ctype, title, text_content, pinboard_id)
    })
    .await
    .map_err(|e| format!("创建卡片异常: {e}"))??;
    emit_item_created(&app, item.clone());
    Ok(item)
}

fn rects_overlap(
    ax: i32,
    ay: i32,
    aw: i32,
    ah: i32,
    bx: i32,
    by: i32,
    bw: i32,
    bh: i32,
    margin: i32,
) -> bool {
    ax < bx + bw + margin
        && ax + aw + margin > bx
        && ay < by + bh + margin
        && ay + ah + margin > by
}

fn compute_non_overlapping_pin_pos(
    work: (i32, i32, i32, i32),
    pw: i32,
    ph: i32,
    scale: f64,
    qa_rect: Option<(i32, i32, i32, i32)>,
    existing_pin_rects: &[(i32, i32, i32, i32)],
    anchor_y: Option<f64>,
    existing_count: usize,
) -> (i32, i32) {
    let (wx, wy, ww, wh) = work;
    let min_x = wx + 12;
    let max_x = (wx + ww - pw - 12).max(min_x);
    let min_y = wy + 12;
    let max_y = (wy + wh - ph - 12).max(min_y);
    let margin = (8.0 * scale).round() as i32;

    if let Some((qax, qay, qaw, qah)) = qa_rect {
        let qa_left = qax;
        let qa_right = qax + qaw;
        let qa_top = qay;
        let qa_bottom = qay + qah;
        let qa_vis_w = qaw.max(1);
        let qa_vis_h = qah.max(1);

        let gap = (12.0 * scale).round() as i32;
        let on_right_half = qa_left + qa_vis_w / 2 >= wx + ww / 2;
        let on_bottom_half = qa_top + qa_vis_h / 2 >= wy + wh / 2;
        let dir_x = if on_right_half { -1 } else { 1 };
        let dir_y = if on_bottom_half { -1 } else { 1 };

        let col0_x = if on_right_half {
            qa_left - pw - gap
        } else {
            qa_right + gap
        };
        let default_y = if on_bottom_half {
            (qa_bottom - ph).clamp(min_y, max_y)
        } else {
            qa_top.clamp(min_y, max_y)
        };
        let base_y = anchor_y
            .map(|ay| (qay + (ay * scale).round() as i32).clamp(min_y, max_y))
            .unwrap_or(default_y);

        for col in 0..6 {
            let raw_cx = col0_x + col * dir_x * (pw + gap);
            if col > 0 && (raw_cx < min_x || raw_cx > max_x) {
                continue;
            }
            let cx = raw_cx.clamp(min_x, max_x);
            let mut cy = if col == 0 { base_y } else { default_y };

            for _ in 0..10 {
                let hit_pin = existing_pin_rects
                    .iter()
                    .copied()
                    .find(|&(ex, ey, ew, eh)| rects_overlap(cx, cy, pw, ph, ex, ey, ew, eh, margin));
                let hit_qa =
                    rects_overlap(cx, cy, pw, ph, qa_left, qa_top, qa_vis_w, qa_vis_h, margin);

                if hit_pin.is_none() && !hit_qa {
                    return (cx, cy);
                }

                let next_y = if let Some((_, ey, _, eh)) = hit_pin {
                    if dir_y < 0 {
                        ey - ph - gap
                    } else {
                        ey + eh + gap
                    }
                } else if dir_y < 0 {
                    cy - (ph + gap)
                } else {
                    cy + (ph + gap)
                };

                if next_y < min_y || next_y > max_y || next_y == cy {
                    break;
                }
                cy = next_y;
            }
        }

        let step = (28.0 * scale).round() as i32;
        for pass in 0..2 {
            for k in 1..=12_i32 {
                let cx = (col0_x.clamp(min_x, max_x) + dir_x * (k * step)).clamp(min_x, max_x);
                let cy = (default_y + dir_y * (k * step)).clamp(min_y, max_y);
                let hit_qa =
                    rects_overlap(cx, cy, pw, ph, qa_left, qa_top, qa_vis_w, qa_vis_h, 0);
                if hit_qa {
                    continue;
                }
                if pass == 0 {
                    let hit_pin = existing_pin_rects
                        .iter()
                        .any(|&(ex, ey, ew, eh)| rects_overlap(cx, cy, pw, ph, ex, ey, ew, eh, margin));
                    if hit_pin {
                        continue;
                    }
                }
                return (cx, cy);
            }
        }

        let cascade = ((existing_count as i32) % 6 + 1) * step;
        (
            (col0_x.clamp(min_x, max_x) + dir_x * cascade).clamp(min_x, max_x),
            (default_y + dir_y * cascade).clamp(min_y, max_y),
        )
    } else {
        let offset = ((existing_count as i32) % 6) * (26.0 * scale).round() as i32;
        let mut cand_x = (wx + (ww - pw) / 2 + offset).clamp(min_x, max_x);
        let mut cand_y = (wy + (wh - ph) / 2 + offset).clamp(min_y, max_y);
        let step = (30.0 * scale).round() as i32;
        for _ in 0..8 {
            let collides = existing_pin_rects
                .iter()
                .any(|&(ex, ey, ew, eh)| rects_overlap(cand_x, cand_y, pw, ph, ex, ey, ew, eh, margin));
            if !collides {
                break;
            }
            let next_x = (cand_x + step).clamp(min_x, max_x);
            let next_y = (cand_y - step).clamp(min_y, max_y);
            if next_x == cand_x && next_y == cand_y {
                break;
            }
            cand_x = next_x;
            cand_y = next_y;
        }
        (cand_x, cand_y)
    }
}

fn open_pin_card_internal(
    app: &AppHandle,
    db: Arc<db::Database>,
    item_id: i64,
    start_as_capsule: bool,
    at_pos: Option<(i32, i32)>,
    floating_size: Option<(f64, f64)>,
    _anchor_x: Option<f64>,
    anchor_y: Option<f64>,
) -> Result<models::PinnedCard, String> {
    let _pin_guard = PIN_OPEN_MUTEX.lock().unwrap_or_else(|e| e.into_inner());
    let target_form = if start_as_capsule { "capsule" } else { "card" };
    let all_pins = db.list_pinned_cards()?;
    if let Some(existing) = all_pins.iter().find(|c| c.item_id == Some(item_id)).cloned() {
        if existing.form != target_form {
            let updated = db
                .update_pinned_card(
                    existing.id,
                    models::PinnedCardPatch {
                        form: Some(target_form.to_string()),
                        ..Default::default()
                    },
                )?
                .ok_or_else(|| "更新桌面卡片失败".to_string())?;
            let label = format!("pin_card_{}", updated.id);
            if let Some(w) = app.get_webview_window(&label) {
                let _ = w.destroy();
            }
            spawn_pinned_card_window(app, db, &updated, None, None)?;
            return Ok(updated);
        }
        spawn_pinned_card_window(app, db, &existing, None, None)?;
        return Ok(existing);
    }

    let count = all_pins.len();
    if count >= MAX_PINNED_CARDS {
        return Err(format!(
            "桌面最多同时钉住 {MAX_PINNED_CARDS} 张卡片，请先关闭部分卡片"
        ));
    }

    let item = db
        .get_item_by_id(item_id)?
        .ok_or_else(|| "未找到该记录".to_string())?;
    let settings = db.get_settings();

    let qa_rect = if item.content_type == ContentType::Image {
        let in_unified_qa = OVERLAY_COORD
            .lock()
            .ok()
            .map(|c| c.mode() == overlay::OverlayMode::ImageQuickAccess)
            .unwrap_or(false);
        let qa_label = if in_unified_qa { "overlay" } else { "image_quick_access" };
        app.get_webview_window(qa_label).and_then(|qa| {
            if qa.is_visible().unwrap_or(false) {
                let pos = qa.outer_position().ok()?;
                let sz = qa.outer_size().ok()?;
                if sz.width > 0 && sz.height > 0 {
                    return Some((pos.x, pos.y, sz.width as i32, sz.height as i32));
                }
            }
            None
        })
    } else {
        None
    };

    let work_opt = qa_rect
        .and_then(|(qx, qy, qw, qh)| platform::get_monitor_work_area_at_point(qx + qw / 2, qy + qh / 2))
        .or_else(|| {
            at_pos.and_then(|(px, py)| platform::get_monitor_work_area_at_point(px, py))
        })
        .or_else(platform::get_cursor_monitor_work_area);
    let scale = work_opt
        .as_ref()
        .map(|w| w.scale_factor.max(1.0))
        .unwrap_or(1.0);

    let (logical_w, logical_h, ratio, img_dims) = if item.content_type == ContentType::Image {
        let (img_w, img_h) = item
            .metadata_json
            .as_deref()
            .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
            .map(|v| {
                (
                    v.get("width").and_then(|n| n.as_f64()).unwrap_or(0.0),
                    v.get("height").and_then(|n| n.as_f64()).unwrap_or(0.0),
                )
            })
            .filter(|(w, h)| *w > 0.0 && *h > 0.0)
            .unwrap_or_else(|| {
                let (w, h) = image::image_dimensions(Path::new(&item.text_content))
                    .unwrap_or((420, 300));
                (w as f64, h as f64)
            });
        let ratio = (img_w / img_h.max(1.0)).clamp(0.25, 4.0);
        let (work_lw, work_lh) = if let Some(ref work) = work_opt {
            ((work.width as f64) / scale, (work.height as f64) / scale)
        } else {
            (1280.0, 800.0)
        };
        let (max_log_w, max_log_h) = (
            (work_lw * 0.62).min(760.0).max(260.0),
            (work_lh * 0.68).min(620.0).max(180.0),
        );

        let (lw, lh) = match settings.pin_image_size_mode.as_str() {
            "match-floating" => {
                if let Some((fw, fh)) = floating_size {
                    (fw.clamp(140.0, max_log_w), fh.clamp(96.0, max_log_h))
                } else {
                    compute_single_image_qa_card_size(img_w.round() as u32, img_h.round() as u32)
                }
            }
            "scale" => {
                let pct = (settings.pin_image_scale_percent.clamp(25, 200) as f64) / 100.0;
                let screen_max_w = (work_lw * 0.92).max(260.0);
                let screen_max_h = (work_lh * 0.92).max(180.0);
                let mut w = ((img_w / scale) * pct).max(140.0);
                let mut h = w / ratio;
                if w > screen_max_w {
                    w = screen_max_w;
                    h = w / ratio;
                }
                if h > screen_max_h {
                    h = screen_max_h;
                    w = (h * ratio).max(140.0);
                }
                if h < 90.0 {
                    h = 90.0;
                    w = (h * ratio).clamp(140.0, screen_max_w);
                }
                (w, h)
            }
            _ => {
                let mut lw = (img_w / scale).clamp(180.0, max_log_w);
                let mut lh = lw / ratio;
                if lh > max_log_h {
                    lh = max_log_h;
                    lw = (lh * ratio).clamp(160.0, max_log_w);
                } else if lh < 100.0 {
                    lh = 100.0;
                    lw = (lh * ratio).clamp(160.0, max_log_w);
                }
                (lw, lh)
            }
        };
        (lw, lh, ratio, Some((img_w.round() as u32, img_h.round() as u32)))
    } else {
        let (lw, lh) = match item.content_type {
            ContentType::Color => (260.0, 210.0),
            ContentType::Files => (340.0, 250.0),
            ContentType::Link => (340.0, 220.0),
            ContentType::Code => (400.0, 320.0),
            _ => (340.0, 280.0),
        };
        (lw, lh, lw / lh, None)
    };

    let pw = (logical_w * scale).round() as i32;
    let ph = (logical_h * scale).round() as i32;

    let (x, y) = if let Some((px, py)) = at_pos {
        let raw_x = px - pw / 2;
        let raw_y = py - ph / 2;
        if let Some(ref work) = work_opt {
            (
                raw_x.clamp(work.x + 12, (work.x + work.width - pw - 12).max(work.x + 12)),
                raw_y.clamp(work.y + 12, (work.y + work.height - ph - 12).max(work.y + 12)),
            )
        } else {
            (raw_x, raw_y)
        }
    } else if let Some(ref work) = work_opt {
        let mut seen_pin_ids = std::collections::HashSet::new();
        let mut existing_pin_rects: Vec<(i32, i32, i32, i32)> = app
            .webview_windows()
            .into_iter()
            .filter(|(label, w)| label.starts_with("pin_card_") && w.is_visible().unwrap_or(false))
            .filter_map(|(label, w)| {
                if let Ok(cid) = label.trim_start_matches("pin_card_").parse::<i64>() {
                    seen_pin_ids.insert(cid);
                }
                let p = w.outer_position().ok()?;
                let s = w.outer_size().ok()?;
                Some((p.x, p.y, s.width as i32, s.height as i32))
            })
            .collect();

        for c in &all_pins {
            if seen_pin_ids.contains(&c.id) {
                continue;
            }
            let (cw, ch) = if c.form == "strip" {
                (
                    (STRIP_RETRACTED_W * scale).round() as i32,
                    (STRIP_RETRACTED_H * scale).round() as i32,
                )
            } else if c.form == "capsule" {
                (
                    ((c.capsule_w as f64) * scale).round() as i32,
                    ((c.capsule_h as f64) * scale).round() as i32,
                )
            } else {
                (c.w.max(160), c.h.max(100))
            };
            existing_pin_rects.push((c.x, c.y, cw, ch));
        }

        compute_non_overlapping_pin_pos(
            (work.x, work.y, work.width, work.height),
            pw,
            ph,
            scale,
            qa_rect,
            &existing_pin_rects,
            anchor_y,
            count,
        )
    } else {
        (120, 120)
    };

    let form = if start_as_capsule { "capsule" } else { "card" };
    let default_title = item.alias.clone().filter(|s| !s.trim().is_empty());
    let default_cap_w = settings.capsule_default_width.clamp(152, 380) as i32;
    let card = db.create_pinned_card(
        Some(item.id),
        item.content_type.as_str(),
        x,
        y,
        pw,
        ph,
        default_cap_w,
        form,
        default_title,
        "default",
    )?;

    spawn_pinned_card_window(app, db, &card, Some(ratio), img_dims)?;
    Ok(card)
}

#[tauri::command]
async fn open_pin_card(
    app: AppHandle,
    state: State<'_, AppState>,
    item_id: i64,
    start_collapsed: Option<bool>,
    at_x: Option<i32>,
    at_y: Option<i32>,
) -> Result<models::PinnedCard, String> {
    let at_pos = at_x.zip(at_y);
    open_pin_card_internal(&app, state.db.clone(), item_id, start_collapsed.unwrap_or(false), at_pos, None, None, None)
}

#[tauri::command]
async fn open_pin_image_window(
    app: AppHandle,
    state: State<'_, AppState>,
    item_id: i64,
    start_collapsed: Option<bool>,
    floating_w: Option<f64>,
    floating_h: Option<f64>,
    anchor_x: Option<f64>,
    anchor_y: Option<f64>,
) -> Result<(), String> {
    let floating_size = floating_w.zip(floating_h);
    let _ = open_pin_card_internal(
        &app,
        state.db.clone(),
        item_id,
        start_collapsed.unwrap_or(false),
        None,
        floating_size,
        anchor_x,
        anchor_y,
    )?;
    Ok(())
}

struct CtrlDragGuard {
    app: AppHandle,
    drag_gen: Option<u64>,
}

impl Drop for CtrlDragGuard {
    fn drop(&mut self) {
        CTRL_PIN_DRAG_ACTIVE.store(false, Ordering::SeqCst);
        if let Some(g) = self.drag_gen {
            let _ = self.app.emit_to(
                "overlay",
                "ctrl-drag-ghost",
                serde_json::json!({ "active": false }),
            );
            hide_unified_overlay(&self.app, overlay::OverlayMode::DragGhost, Some(g));
        }
        if let Some(t) = self.app.get_webview_window("toast") {
            #[cfg(target_os = "windows")]
            if let Ok(hwnd) = t.hwnd() {
                platform::hide_window_direct(hwnd.0 as isize);
            }
            let _ = t.hide();
            set_webview_low_memory(&t, true);
        }
    }
}

#[tauri::command]
fn start_ctrl_pin_drag(app: AppHandle, state: State<AppState>, item_id: i64) -> Result<(), String> {
    if CTRL_PIN_DRAG_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Ok(());
    }
    TOAST_SEQ.fetch_add(1, Ordering::SeqCst);
    let drag_gen = OVERLAY_COORD
        .lock()
        .ok()
        .and_then(|mut c| c.try_acquire(overlay::OverlayMode::DragGhost));

    let (summary, ctype) = match state.db.get_item_by_id(item_id).ok().flatten() {
        Some(it) => {
            let label = it
                .alias
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToString::to_string)
                .unwrap_or_else(|| {
                    if it.content_type == ContentType::Image {
                        it.preview_title.clone().unwrap_or_else(|| "图片".to_string())
                    } else {
                        it.text_content
                            .lines()
                            .map(str::trim)
                            .find(|l| !l.is_empty())
                            .unwrap_or("卡片")
                            .chars()
                            .take(24)
                            .collect()
                    }
                });
            (label, it.content_type.as_str().to_string())
        }
        None => ("桌面卡片".to_string(), "text".to_string()),
    };

    let app_bg = app.clone();
    let db_bg = state.db.clone();
    std::thread::spawn(move || {
        let _guard = CtrlDragGuard { app: app_bg.clone(), drag_gen };
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(20);
        // Brief grace so the initial click is registered
        std::thread::sleep(std::time::Duration::from_millis(40));

        let mut ghost_shown = false;
        let mut last_inside: Option<bool> = None;

        loop {
            if std::time::Instant::now() > deadline {
                let _ = app_bg.emit("ctrl-pin-drag-ended", serde_json::json!({ "status": "cancelled" }));
                break;
            }
            if platform::is_vk_pressed(0x1B) {
                // VK_ESCAPE cancels
                let _ = app_bg.emit("ctrl-pin-drag-ended", serde_json::json!({ "status": "cancelled" }));
                break;
            }

            let cursor_opt = platform::get_cursor_position();
            let inside_main = cursor_opt
                .and_then(|(cx, cy)| {
                    app_bg.get_webview_window("main").and_then(|m| {
                        if !m.is_visible().unwrap_or(false) {
                            return Some(false);
                        }
                        let p = m.outer_position().ok()?;
                        let s = m.outer_size().ok()?;
                        Some(
                            cx >= p.x
                                && cx <= p.x + (s.width as i32)
                                && cy >= p.y
                                && cy <= p.y + (s.height as i32),
                        )
                    })
                })
                .unwrap_or(false);

            if !platform::is_vk_pressed(0x01) {
                // Left mouse button released: evaluate drop target
                let Some((cx, cy)) = cursor_opt else {
                    let _ = app_bg.emit("ctrl-pin-drag-ended", serde_json::json!({ "status": "cancelled" }));
                    break;
                };
                if inside_main {
                    let _ = app_bg.emit("ctrl-pin-drag-ended", serde_json::json!({ "status": "cancelled" }));
                    break;
                }
                match open_pin_card_internal(&app_bg, db_bg.clone(), item_id, false, Some((cx, cy)), None, None, None) {
                    Ok(card) => {
                        let _ = app_bg.emit("ctrl-pin-drag-ended", serde_json::json!({ "status": "pinned", "cardId": card.id }));
                    }
                    Err(err) => {
                        let _ = app_bg.emit("ctrl-pin-drag-ended", serde_json::json!({ "status": "error", "message": err }));
                    }
                }
                break;
            }

            if let Some((cx, cy)) = cursor_opt {
                let can_use_overlay = drag_gen
                    .map(|g| OVERLAY_COORD.lock().ok().map(|c| c.gen() == g).unwrap_or(false))
                    .unwrap_or(false);
                if let Some(toast) = can_use_overlay
                    .then(|| app_bg.get_webview_window("overlay"))
                    .flatten()
                    .or_else(|| app_bg.get_webview_window("toast"))
                {
                    if let Some(work) = platform::get_cursor_monitor_work_area() {
                        let sf = work.scale_factor.max(1.0);
                        let gw = (CTRL_GHOST_LOGICAL_WIDTH * sf).round() as i32;
                        let gh = (CTRL_GHOST_LOGICAL_HEIGHT * sf).round() as i32;
                        let off = (16.0 * sf).round() as i32;
                        let gx = if cx + off + gw > work.x + work.width - 8 {
                            cx - gw - off
                        } else {
                            cx + off
                        }
                        .clamp(work.x + 4, (work.x + work.width - gw - 4).max(work.x + 4));
                        let gy = if cy + off + gh > work.y + work.height - 8 {
                            cy - gh - off
                        } else {
                            cy + off
                        }
                        .clamp(work.y + 4, (work.y + work.height - gh - 4).max(work.y + 4));

                        #[cfg(target_os = "windows")]
                        if let Ok(hwnd) = toast.hwnd() {
                            platform::set_window_bounds_fast(hwnd.0 as isize, gx, gy, gw, gh);
                            if !ghost_shown {
                                set_webview_low_memory(&toast, false);
                                platform::make_window_click_through_no_activate(hwnd.0 as isize);
                                platform::show_window_no_activate(hwnd.0 as isize);
                                ghost_shown = true;
                            }
                        }
                    }
                    if last_inside != Some(inside_main) {
                        last_inside = Some(inside_main);
                        let payload = serde_json::json!({
                            "active": true,
                            "title": summary,
                            "contentType": ctype,
                            "insideMain": inside_main,
                        });
                        if toast.label() == "overlay" {
                            if let Some(g) = drag_gen {
                                emit_unified_overlay_mode(
                                    &toast,
                                    serde_json::json!({
                                        "mode": "drag-ghost",
                                        "gen": g,
                                        "payload": payload,
                                    }),
                                );
                            }
                        } else {
                            let _ = app_bg.emit_to(toast.label(), "ctrl-drag-ghost", payload);
                        }
                    }
                }
            }

            std::thread::sleep(std::time::Duration::from_millis(16));
        }
    });
    Ok(())
}

#[tauri::command]
fn get_pinned_card(state: State<AppState>, card_id: i64) -> Result<Option<models::PinnedCard>, String> {
    state.db.get_pinned_card(card_id)
}

#[tauri::command]
fn update_pinned_card(
    app: AppHandle,
    state: State<AppState>,
    card_id: i64,
    patch: models::PinnedCardPatch,
) -> Result<Option<models::PinnedCard>, String> {
    let next_topmost = patch.always_on_top;
    let form_changed = patch.form.is_some();
    let capsule_size_changed = patch.capsule_w.is_some() || patch.capsule_h.is_some();
    let title_changed = patch.title.is_some();
    let updated = state.db.update_pinned_card(card_id, patch)?;
    let label = format!("pin_card_{card_id}");
    if let Some(topmost) = next_topmost {
        if let Some(win) = app.get_webview_window(&label) {
            let _ = win.set_always_on_top(topmost);
        }
    }
    if form_changed || capsule_size_changed {
        if let Some(ref card) = updated {
            if let Some(win) = app.get_webview_window(&label) {
                let pin_s = state.db.get_settings();
                apply_pin_card_surface(
                    &win,
                    is_pinned_card_image(&state.db, card),
                    &card.form,
                    &pin_s.card_surface_style,
                    resolve_is_dark_theme(&pin_s.theme),
                );
            }
        }
    }
    if title_changed {
        if let Some(ref card) = updated {
            if let Some(item_id) = card.item_id {
                if let Ok(Some(updated_item)) =
                    state.db.update_item_alias(item_id, card.title.clone())
                {
                    if let Ok(mut guard) = state.quicklook_item.lock() {
                        if guard.as_ref().map(|it| it.id) == Some(updated_item.id) {
                            *guard = Some(updated_item.clone());
                        }
                    }
                    emit_item_updated(&app, updated_item, &["alias"]);
                }
            }
        }
    }
    Ok(updated)
}

fn open_custom_popup_menu(
    app: &AppHandle,
    mut payload: PopupMenuPayload,
    cursor_phys_x: i32,
    cursor_phys_y: i32,
    anchor_above: bool,
) -> Result<(), String> {
    payload.seq = POPUP_MENU_SEQ.fetch_add(1, Ordering::SeqCst);
    if let Ok(mut pending) = PENDING_POPUP_MENU.lock() {
        *pending = Some(payload.clone());
    }

    let sep_count = payload
        .items
        .iter()
        .filter(|it| it.separator_before.unwrap_or(false))
        .count();
    let logical_w = 232.0_f64;
    let logical_h = (payload.items.len() as f64 * 32.0 + sep_count as f64 * 9.0 + 32.0).max(64.0);

    let work_opt = platform::get_cursor_monitor_work_area();
    let sf = work_opt.map(|w| w.scale_factor).unwrap_or(1.0).max(1.0);
    let phys_w = (logical_w * sf).round() as i32;
    let phys_h = (logical_h * sf).round() as i32;
    let offset = (6.0 * sf).round() as i32;

    let mut x = cursor_phys_x - offset;
    let mut y = if anchor_above {
        cursor_phys_y - phys_h + offset
    } else {
        cursor_phys_y - offset
    };

    if let Some(work) = work_opt {
        let min_x = work.x + 4;
        let max_x = work.x + work.width - phys_w - 4;
        let min_y = work.y + 4;
        let max_y = work.y + work.height - phys_h - 4;
        if x > max_x {
            x = (cursor_phys_x - phys_w + offset).max(min_x);
        }
        if x < min_x {
            x = min_x;
        }
        if y > max_y {
            y = (cursor_phys_y - phys_h + offset).max(min_y);
        }
        if y < min_y {
            y = min_y;
        }
    }

    if let Ok(mut b) = PENDING_POPUP_BOUNDS.lock() {
        *b = Some((x, y, phys_w, phys_h));
    }

    if is_unified_overlay_enabled(app) {
        if let Some(gen) = OVERLAY_COORD
            .lock()
            .ok()
            .and_then(|mut c| c.try_acquire(overlay::OverlayMode::PopupMenu))
        {
            if let Some(win) = app.get_webview_window("overlay") {
                set_webview_low_memory(&win, false);
                if let Ok(hwnd) = win.hwnd() {
                    let is_dark = resolve_is_dark_theme(&app.state::<AppState>().db.get_settings().theme);
                    platform::clear_window_pill_region(hwnd.0 as isize);
                    platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
                    platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                    platform::make_window_focusable_popup(hwnd.0 as isize);
                    platform::set_window_bounds_atomic(hwnd.0 as isize, x, y, phys_w, phys_h);
                }
                emit_unified_overlay_mode(
                    &win,
                    serde_json::json!({ "mode": "popup-menu", "gen": gen }),
                );
                let _ = app.emit_to("overlay", "popup-menu-open", payload);
                let _ = win.show();
                let _ = win.set_focus();
                return Ok(());
            }
        }
    }

    if is_window_ready("popup_menu") {
        if let Some(win) = app.get_webview_window("popup_menu") {
            bump_window_gen("popup_menu");
            set_webview_low_memory(&win, false);
            if let Ok(hwnd) = win.hwnd() {
                platform::set_window_bounds_atomic(hwnd.0 as isize, x, y, phys_w, phys_h);
            }
            let _ = win.emit("popup-menu-open", &payload);
            let _ = app.emit_to("popup_menu", "popup-menu-open", payload);
            let _ = win.show();
            let _ = win.set_focus();
            return Ok(());
        }
    }

    if mark_window_creating("popup_menu") {
        let app_c = app.clone();
        tauri::async_runtime::spawn(async move {
            let res = tauri::WebviewWindowBuilder::new(
                &app_c,
                "popup_menu",
                tauri::WebviewUrl::App("index.html?view=popup-menu".into()),
            )
            .title("LikePaste Menu")
            .inner_size(logical_w, logical_h)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .resizable(false)
            .visible(false)
            .build();
            match res {
                Ok(win) => {
                    attach_flush_on_close(&app_c, &win, "popup_menu", false);
                }
                Err(_) => clear_window_slot("popup_menu"),
            }
        });
    }
    Ok(())
}

#[tauri::command]
fn get_pending_popup_menu() -> Option<PopupMenuPayload> {
    PENDING_POPUP_MENU.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
fn hide_popup_menu(app: AppHandle) {
    if let Ok(mut pending) = PENDING_POPUP_MENU.lock() {
        *pending = None;
    }
    hide_unified_overlay(&app, overlay::OverlayMode::PopupMenu, None);
    if let Some(win) = app.get_webview_window("popup_menu") {
        let _ = win.hide();
        set_webview_low_memory(&win, true);
        schedule_idle_reaper(&app, "popup_menu", 60);
    }
}

#[tauri::command]
fn execute_popup_menu_action(
    app: AppHandle,
    menu_kind: String,
    target_id: Option<i64>,
    action: String,
) {
    if let Ok(mut pending) = PENDING_POPUP_MENU.lock() {
        *pending = None;
    }
    hide_unified_overlay(&app, overlay::OverlayMode::PopupMenu, None);
    if let Some(win) = app.get_webview_window("popup_menu") {
        let _ = win.hide();
        set_webview_low_memory(&win, true);
        schedule_idle_reaper(&app, "popup_menu", 60);
    }
    if menu_kind == "pin" {
        if let Some(cid) = target_id {
            let _ = app.emit_to(&format!("pin_card_{cid}"), "pin-menu-action", action);
        }
        return;
    }
    if menu_kind == "tray" {
        match action.as_str() {
            "show" => show_shelf_on_active_monitor(&app),
            "stack" => show_stack_window(&app),
            "scratchpad" => show_scratchpad_window(&app),
            "show_pins" => {
                if let Some(st) = app.try_state::<AppState>() {
                    if let Ok(cards) = st.db.list_pinned_cards() {
                        for card in cards {
                            let label = format!("pin_card_{}", card.id);
                            if let Some(w) = app.get_webview_window(&label) {
                                let _ = w.show();
                            } else {
                                let _ = spawn_pinned_card_window(&app, st.db.clone(), &card, None, None);
                            }
                        }
                    }
                }
            }
            "hide_pins" => {
                for (label, w) in app.webview_windows() {
                    if label.starts_with("pin_card_") {
                        let _ = w.hide();
                    }
                }
            }
            "settings" => show_settings_window(&app),
            "quit" => app.exit(0),
            _ => {}
        }
    }
}

#[tauri::command]
async fn show_pin_context_menu(
    app: AppHandle,
    state: State<'_, AppState>,
    card_id: i64,
    is_image: bool,
    is_editable_md: bool,
    collapsed: bool,
    strip_edge: Option<String>,
    always_on_top: bool,
    live_text: bool,
    md_render: bool,
    opacity: f64,
) -> Result<(), String> {
    let pin_settings = state.db.get_settings();
    let is_en = pin_settings.language.starts_with("en");
    let mk = |id: &str, label: &str, icon: &str, checked: Option<bool>, danger: bool, sep: bool| {
        PopupMenuItemSpec {
            id: id.to_string(),
            label: label.to_string(),
            icon: Some(icon.to_string()),
            checked,
            danger: if danger { Some(true) } else { None },
            separator_before: if sep { Some(true) } else { None },
        }
    };

    let mut items: Vec<PopupMenuItemSpec> = Vec::new();
    if collapsed || strip_edge.is_some() {
        items.push(mk(
            "expand",
            if is_en { "Expand to Card" } else { "展开为完整卡片" },
            "maximize",
            None,
            false,
            false,
        ));
    }
    if !collapsed || strip_edge.is_some() {
        items.push(mk(
            "capsule",
            if is_en { "Collapse to Capsule" } else { "折叠为桌面胶囊" },
            "minimize",
            None,
            false,
            false,
        ));
    }
    if card_id > 0 && strip_edge.as_deref() != Some("left") {
        items.push(mk(
            "dock_left",
            if is_en { "Dock to Left Edge" } else { "贴靠屏幕左边" },
            "arrow-left-to-line",
            None,
            false,
            false,
        ));
    }
    if card_id > 0 && strip_edge.as_deref() != Some("right") {
        items.push(mk(
            "dock_right",
            if is_en { "Dock to Right Edge" } else { "贴靠屏幕右边" },
            "arrow-right-to-line",
            None,
            false,
            false,
        ));
    }

    let mut next_sep = !items.is_empty();
    if is_image {
        if pin_settings.ocr_enabled {
            items.push(mk(
                "live_text",
                if is_en { "Live Text Selection" } else { "图片选字模式" },
                "scan-text",
                Some(live_text),
                false,
                next_sep,
            ));
            next_sep = false;
        }
        items.push(mk(
            "native_size",
            if is_en { "Reset 1:1 Size (0)" } else { "恢复 1:1 原始像素 (0)" },
            "maximize-2",
            None,
            false,
            next_sep,
        ));
        next_sep = false;
    } else if is_editable_md && pin_settings.markdown_preview_enabled {
        items.push(mk(
            "md_render",
            if is_en { "Markdown WYSIWYG" } else { "Markdown 所见即所得" },
            "code",
            Some(md_render),
            false,
            next_sep,
        ));
        next_sep = false;
    }

    items.push(mk(
        "rename_title",
        if is_en { "Rename Title" } else { "修改标题" },
        "pencil",
        None,
        false,
        next_sep,
    ));
    if !is_image || pin_settings.image_editor_enabled {
        items.push(mk(
            "edit",
            if is_en { "Edit" } else { "编辑" },
            "pencil",
            None,
            false,
            false,
        ));
    }
    items.push(mk(
        "copy",
        if is_en { "Copy" } else { "复制" },
        "copy",
        None,
        false,
        false,
    ));

    items.push(mk(
        "topmost",
        if is_en { "Always on Top" } else { "窗口置顶（悬浮层）" },
        "pin",
        Some(always_on_top),
        false,
        true,
    ));
    if opacity < 0.99 {
        items.push(mk(
            "reset_opacity",
            if is_en { "Reset 100% Opacity" } else { "恢复 100% 透明度" },
            "eye",
            None,
            false,
            false,
        ));
    }

    items.push(mk(
        "close",
        if is_en { "Close Card (Esc)" } else { "关闭卡片 (Esc)" },
        "x",
        None,
        true,
        true,
    ));

    let (cx, cy) = platform::get_cursor_position().unwrap_or((300, 300));
    open_custom_popup_menu(
        &app,
        PopupMenuPayload {
            seq: 0,
            menu_kind: "pin".to_string(),
            target_id: Some(card_id),
            items,
        },
        cx,
        cy,
        false,
    )
}

#[tauri::command]
async fn close_pinned_card(
    app: AppHandle,
    state: State<'_, AppState>,
    card_id: i64,
) -> Result<(), String> {
    let db = state.db.clone();
    let _ = tauri::async_runtime::spawn_blocking(move || db.delete_pinned_card(card_id)).await;
    close_pinned_card_windows(&app, &[card_id]);
    Ok(())
}

#[tauri::command]
async fn open_new_card_window(
    app: AppHandle,
    pinboard_id: Option<i64>,
) -> Result<(), String> {
    if is_window_ready("newcard") {
        if let Some(existing) = app.get_webview_window("newcard") {
            position_newcard_window(&existing);
            let _ = existing.show();
            let _ = existing.set_focus();
            let _ = app.emit_to("newcard", "newcard-init", serde_json::json!({ "pinboardId": pinboard_id }));
            return Ok(());
        }
    }
    if !mark_window_creating("newcard") {
        return Ok(());
    }

    let url = if let Some(pid) = pinboard_id {
        format!("index.html?view=newcard&pinboardId={pid}")
    } else {
        "index.html?view=newcard".to_string()
    };

    let res = tauri::WebviewWindowBuilder::new(&app, "newcard", tauri::WebviewUrl::App(url.into()))
        .title("LikePaste · 新建卡片")
        .inner_size(500.0, 480.0)
        .resizable(true)
        .decorations(false)
        .transparent(true)
        .always_on_top(false)
        .skip_taskbar(false)
        .visible(false)
        .shadow(false)
        .build();

    let win = match res {
        Ok(w) => w,
        Err(e) => {
            clear_window_slot("newcard");
            return Err(format!("创建新建卡片窗口失败: {e}"));
        }
    };

    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = win.hwnd() {
        platform::remove_window_border_artifacts(hwnd.0 as isize, false);
    }
    attach_flush_on_close(&app, &win, "newcard", false);
    Ok(())
}

fn position_newcard_window(win: &tauri::WebviewWindow) {
    if let Some(work) = platform::get_cursor_monitor_work_area() {
        let sf = work.scale_factor.max(1.0);
        let pw = (500.0 * sf).round() as i32;
        let ph = (480.0 * sf).round() as i32;
        let x = work.x + (work.width - pw) / 2;
        let y = work.y + (work.height - ph) / 2;
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            platform::set_window_bounds_atomic_z(hwnd.0 as isize, x, y, pw, ph, true);
            platform::remove_window_border_artifacts(hwnd.0 as isize, false);
        }
    }
}

fn compute_non_overlapping_strip_y(
    db: &db::Database,
    work: &win32_helper::MonitorRect,
    edge: &str,
    card_id: i64,
    desired_y: i32,
    strip_h: i32,
) -> i32 {
    let min_y = work.y + 16;
    let max_y = (work.y + work.height - strip_h - 16).max(min_y);
    let base = desired_y.clamp(min_y, max_y);
    let existing: Vec<i32> = db
        .list_pinned_cards()
        .unwrap_or_default()
        .into_iter()
        .filter(|c| {
            c.id != card_id
                && c.form == "strip"
                && c.dock_edge.as_deref() == Some(edge)
        })
        .map(|c| c.y)
        .collect();
    if existing.is_empty() {
        return base;
    }
    let gap = strip_h + 8;
    let collides = |y: i32| existing.iter().any(|&oy| (oy - y).abs() < strip_h + 8);
    if !collides(base) {
        return base;
    }
    for k in 1..=20 {
        let down = base + k * gap;
        if down <= max_y && !collides(down) {
            return down;
        }
        let up = base - k * gap;
        if up >= min_y && !collides(up) {
            return up;
        }
    }
    base
}

#[tauri::command]
fn dock_pinned_card_strip(
    app: AppHandle,
    state: State<AppState>,
    card_id: i64,
    edge: String,
) -> Result<String, String> {
    let work = platform::get_cursor_monitor_work_area().ok_or("无法获取屏幕区域")?;
    let sf = work.scale_factor.max(1.0);
    let strip_w = (STRIP_RETRACTED_W * sf).round() as i32;
    let strip_h = (STRIP_RETRACTED_H * sf).round() as i32;
    let label = format!("pin_card_{card_id}");
    let cur_win = app.get_webview_window(&label);
    let cur_pos = cur_win.as_ref().and_then(|w| w.outer_position().ok());
    let cur_sz = cur_win.as_ref().and_then(|w| w.outer_size().ok());
    let edge_clean = if edge == "left" {
        "left"
    } else if edge == "right" {
        "right"
    } else {
        // "auto": pick whichever side is closer to the window center
        let center_x = cur_pos
            .map(|p| p.x + cur_sz.map(|s| s.width as i32 / 2).unwrap_or(0))
            .unwrap_or(work.x + work.width / 2);
        if center_x < work.x + work.width / 2 {
            "left"
        } else {
            "right"
        }
    };
    let cur_y = cur_pos
        .map(|p| p.y)
        .unwrap_or(work.y + work.height / 2 - strip_h / 2);
    let sx = if edge_clean == "left" {
        work.x
    } else {
        work.x + work.width - strip_w
    };
    let sy = compute_non_overlapping_strip_y(&state.db, &work, edge_clean, card_id, cur_y, strip_h);
    let _ = state.db.update_pinned_card(
        card_id,
        models::PinnedCardPatch {
            x: Some(sx),
            y: Some(sy),
            form: Some("strip".to_string()),
            dock_edge: Some(edge_clean.to_string()),
            ..Default::default()
        },
    );
    if let Some(w) = cur_win {
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = w.hwnd() {
            platform::set_window_bounds_fast(hwnd.0 as isize, sx, sy, strip_w, strip_h);
            let is_dark = resolve_is_dark_theme(&state.db.get_settings().theme);
            apply_pin_card_surface(&w, false, "strip", "solid", is_dark);
        }
        let _ = app.emit_to(
            &label,
            "pin-strip-changed",
            serde_json::json!({ "cardId": card_id, "form": "strip", "edge": edge_clean }),
        );
    }
    Ok(edge_clean.to_string())
}

#[tauri::command]
fn undock_pinned_card(
    app: AppHandle,
    state: State<AppState>,
    card_id: i64,
    to_form: String,
) -> Result<Option<models::PinnedCard>, String> {
    let Some(card) = state.db.get_pinned_card(card_id)? else {
        return Ok(None);
    };
    let work = platform::get_cursor_monitor_work_area().ok_or("无法获取屏幕区域")?;
    let sf = work.scale_factor.max(1.0);
    let label = format!("pin_card_{card_id}");
    let target_form = if to_form == "card" { "card" } else { "capsule" };
    let (w, h) = if target_form == "card" {
        (
            card.w.max((220.0 * sf).round() as i32),
            card.h.max((140.0 * sf).round() as i32),
        )
    } else {
        (
            ((card.capsule_w.clamp(152, 380) as f64) * sf).round() as i32,
            ((card.capsule_h.clamp(32, 56) as f64) * sf).round() as i32,
        )
    };

    // Place safely inside the work area (with 52px hysteresis away from edges for capsules so it won't immediately re-dock)
    let margin = if target_form == "capsule" {
        (52.0 * sf).round() as i32
    } else {
        (16.0 * sf).round() as i32
    };
    let cur_pos = app
        .get_webview_window(&label)
        .and_then(|win| win.outer_position().ok());
    let base_x = cur_pos.map(|p| p.x).unwrap_or(card.x);
    let base_y = cur_pos.map(|p| p.y).unwrap_or(card.y);

    let min_x = work.x + margin;
    let max_x = (work.x + work.width - w - margin).max(min_x);
    let nx = if card.dock_edge.as_deref() == Some("left") {
        min_x
    } else if card.dock_edge.as_deref() == Some("right") {
        max_x
    } else {
        base_x.clamp(min_x, max_x)
    };
    let min_y = work.y + (16.0 * sf).round() as i32;
    let max_y = (work.y + work.height - h - (16.0 * sf).round() as i32).max(min_y);
    let ny = base_y.clamp(min_y, max_y);

    let updated = state.db.update_pinned_card(
        card_id,
        models::PinnedCardPatch {
            x: Some(nx),
            y: Some(ny),
            form: Some(target_form.to_string()),
            dock_edge: Some(String::new()),
            ..Default::default()
        },
    )?;

    if let Some(win) = app.get_webview_window(&label) {
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            platform::set_window_bounds_fast(hwnd.0 as isize, nx, ny, w, h);
            let pin_s = state.db.get_settings();
            apply_pin_card_surface(
                &win,
                is_pinned_card_image(&state.db, &card),
                target_form,
                &pin_s.card_surface_style,
                resolve_is_dark_theme(&pin_s.theme),
            );
        }
        let _ = app.emit_to(
            &label,
            "pin-strip-changed",
            serde_json::json!({ "cardId": card_id, "form": target_form, "edge": null }),
        );
    }
    Ok(updated)
}

#[tauri::command]
fn peek_pinned_strip(
    app: AppHandle,
    state: State<AppState>,
    card_id: i64,
    peeking: bool,
) -> Result<(), String> {
    let Some(card) = state.db.get_pinned_card(card_id)? else {
        return Ok(());
    };
    if card.form != "strip" {
        return Ok(());
    }
    let work = platform::get_cursor_monitor_work_area().ok_or("无法获取屏幕区域")?;
    let sf = work.scale_factor.max(1.0);
    let edge = card.dock_edge.as_deref().unwrap_or("right");
    let label = format!("pin_card_{card_id}");
    let Some(win) = app.get_webview_window(&label) else {
        return Ok(());
    };
    let (w, h) = if peeking {
        ((STRIP_PEEK_W * sf).round() as i32, (STRIP_PEEK_H * sf).round() as i32)
    } else {
        ((STRIP_RETRACTED_W * sf).round() as i32, (STRIP_RETRACTED_H * sf).round() as i32)
    };
    let x = if edge == "left" {
        work.x
    } else {
        work.x + work.width - w
    };
    let retracted_h = (STRIP_RETRACTED_H * sf).round() as i32;
    let target_y = if peeking {
        card.y + (retracted_h - h) / 2
    } else {
        card.y
    };
    let y = target_y.clamp(work.y + 8, (work.y + work.height - h - 8).max(work.y + 8));
    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = win.hwnd() {
        platform::set_window_bounds_fast(hwnd.0 as isize, x, y, w, h);
        platform::remove_window_border_artifacts(hwnd.0 as isize, false);
    }
    Ok(())
}

#[tauri::command]
fn is_ctrl_pressed() -> bool {
    platform::is_vk_pressed(0x11)
}

#[tauri::command]
fn set_capsule_preview_mode(
    app: AppHandle,
    state: State<AppState>,
    card_id: i64,
    open: bool,
    preview_w: f64,
    preview_h: f64,
) -> Result<String, String> {
    let label = format!("pin_card_{card_id}");
    let Some(win) = app.get_webview_window(&label) else {
        if !open {
            if let Ok(mut anchors) = CAPSULE_PREVIEW_ANCHORS.lock() {
                anchors.remove(&card_id);
            }
        }
        return Ok("closed".to_string());
    };
    let Some(card) = state.db.get_pinned_card(card_id)? else {
        return Ok("closed".to_string());
    };
    let work = platform::get_cursor_monitor_work_area().ok_or("无法获取屏幕区域")?;
    let sf = work.scale_factor.max(1.0);
    let cap_w = (card.capsule_w.clamp(152, 380) as f64).max(152.0);
    let cap_h = (card.capsule_h.clamp(32, 56) as f64).max(32.0);

    if open {
        let cur_pos = win.outer_position().ok();
        let (orig_x, orig_y) = {
            let mut anchors = CAPSULE_PREVIEW_ANCHORS.lock().map_err(|e| e.to_string())?;
            *anchors.entry(card_id).or_insert_with(|| {
                cur_pos.map(|p| (p.x, p.y)).unwrap_or((card.x, card.y))
            })
        };
        let total_w = ((cap_w.max(preview_w)) * sf).round() as i32;
        let total_h = ((cap_h + 8.0 + preview_h) * sf).round() as i32;
        let target_x = orig_x.clamp(work.x + 8, (work.x + work.width - total_w - 8).max(work.x + 8));
        let (target_y, placement) = if orig_y + total_h <= work.y + work.height - 8 {
            (orig_y, "below")
        } else {
            let above_y = (orig_y - ((preview_h + 8.0) * sf).round() as i32).max(work.y + 8);
            (above_y, "above")
        };
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            let is_dark = resolve_is_dark_theme(&state.db.get_settings().theme);
            platform::clear_window_pill_region(hwnd.0 as isize);
            platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
            platform::remove_window_border_artifacts(hwnd.0 as isize, false);
            platform::set_window_bounds_fast(hwnd.0 as isize, target_x, target_y, total_w, total_h);
        }
        Ok(placement.to_string())
    } else {
        let orig_opt = CAPSULE_PREVIEW_ANCHORS
            .lock()
            .ok()
            .and_then(|mut anchors| anchors.remove(&card_id));
        let (orig_x, orig_y) = orig_opt
            .or_else(|| win.outer_position().ok().map(|p| (p.x, p.y)))
            .unwrap_or((card.x, card.y));
        let cap_pw = (cap_w * sf).round() as i32;
        let cap_ph = (cap_h * sf).round() as i32;
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            platform::set_window_bounds_fast(hwnd.0 as isize, orig_x, orig_y, cap_pw, cap_ph);
            let settings = state.db.get_settings();
            let is_dark = resolve_is_dark_theme(&settings.theme);
            let is_image = is_pinned_card_image(&state.db, &card);
            apply_pin_card_surface(
                &win,
                is_image,
                "capsule",
                &settings.card_surface_style,
                is_dark,
            );
        }
        Ok("closed".to_string())
    }
}

#[tauri::command]
fn resize_pin_window(window: tauri::WebviewWindow, factor: f64, ratio: f64) -> Result<(u32, u32), String> {
    let cur_pos = window.outer_position().map_err(|e| e.to_string())?;
    let cur_size = window.outer_size().map_err(|e| e.to_string())?;
    let safe_ratio = ratio.clamp(0.25, 4.0);
    let work_opt = platform::get_cursor_monitor_work_area();

    let (min_w, max_w, max_h) = if let Some(ref work) = work_opt {
        let sf = work.scale_factor.max(1.0);
        (
            (160.0 * sf).round() as i32,
            ((work.width as f64) * 0.85).round() as i32,
            ((work.height as f64) * 0.85).round() as i32,
        )
    } else {
        (160, 1400, 900)
    };

    let mut next_w = ((cur_size.width as f64) * factor).round() as i32;
    next_w = next_w.clamp(min_w, max_w.max(min_w));
    let mut next_h = ((next_w as f64) / safe_ratio).round() as i32;
    if next_h > max_h {
        next_h = max_h;
        next_w = ((next_h as f64) * safe_ratio).round().max(min_w as f64) as i32;
    } else if next_h < 90 {
        next_h = 90;
        next_w = ((next_h as f64) * safe_ratio).round().max(min_w as f64) as i32;
    }

    // Zoom anchored around current window center so it feels rock-solid like CleanShot
    let cx = cur_pos.x + (cur_size.width as i32) / 2;
    let cy = cur_pos.y + (cur_size.height as i32) / 2;
    let mut nx = cx - next_w / 2;
    let mut ny = cy - next_h / 2;
    if let Some(work) = work_opt {
        nx = nx.clamp(work.x + 6, (work.x + work.width - next_w - 6).max(work.x + 6));
        ny = ny.clamp(work.y + 6, (work.y + work.height - next_h - 6).max(work.y + 6));
    }

    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = window.hwnd() {
        platform::set_window_bounds_fast(hwnd.0 as isize, nx, ny, next_w, next_h);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = window.set_position(PhysicalPosition::new(nx, ny));
        let _ = window.set_size(PhysicalSize::new(next_w as u32, next_h as u32));
    }
    Ok((next_w as u32, next_h as u32))
}

fn decode_base64_standard(input: &str) -> Result<Vec<u8>, String> {
    let clean = input
        .split_once(",")
        .map(|(_, b)| b)
        .unwrap_or(input);
    let mut out = Vec::with_capacity(clean.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in clean.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return Err("无效的 Base64 图片数据".to_string()),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

#[tauri::command]
async fn save_edited_image(
    app: AppHandle,
    state: State<'_, AppState>,
    base64_png: String,
    mode: String,
    item_id: Option<i64>,
) -> Result<String, String> {
    const MAX_EDITED_BASE64_BYTES: usize = 48 * 1024 * 1024;
    if base64_png.len() > MAX_EDITED_BASE64_BYTES {
        return Err("导出图片体积过大".to_string());
    }

    let db = state.db.clone();
    let app_c = app.clone();

    let (result_path, ql_updated) = tauri::async_runtime::spawn_blocking(
        move || -> Result<(String, Option<ClipboardItem>), String> {
            let bytes = decode_base64_standard(&base64_png)?;
            if bytes.is_empty() {
                return Err("导出图片数据为空".to_string());
            }

            if mode == "save_file" {
                let settings = db.get_settings();
                let custom_dir = settings.image_save_dir.trim();
                let (target_dir, silent_custom) = if !custom_dir.is_empty() {
                    let p = PathBuf::from(custom_dir);
                    if p.exists() && p.is_dir() {
                        (p, true)
                    } else {
                        let desktop = std::env::var("USERPROFILE")
                            .map(|u| PathBuf::from(u).join("Desktop"))
                            .unwrap_or_else(|_| db.images_dir().to_path_buf());
                        (
                            if desktop.exists() {
                                desktop
                            } else {
                                db.images_dir().to_path_buf()
                            },
                            false,
                        )
                    }
                } else {
                    let desktop = std::env::var("USERPROFILE")
                        .map(|u| PathBuf::from(u).join("Desktop"))
                        .unwrap_or_else(|_| db.images_dir().to_path_buf());
                    (
                        if desktop.exists() {
                            desktop
                        } else {
                            db.images_dir().to_path_buf()
                        },
                        false,
                    )
                };
                let fname =
                    format!("LikePaste_{}.png", chrono::Local::now().format("%Y%m%d_%H%M%S"));
                let out_path = target_dir.join(fname);
                std::fs::write(&out_path, &bytes).map_err(|e| format!("保存图片失败: {e}"))?;
                let out_str = out_path.to_string_lossy().to_string();
                if !silent_custom {
                    let _ = reveal_in_explorer(out_str.clone());
                }
                return Ok((out_str, None));
            }

            let fname = format!("studio_{}.png", chrono::Utc::now().timestamp_millis());
            let img_path = db.images_dir().join(fname);
            std::fs::write(&img_path, &bytes).map_err(|e| format!("写入图片缓存失败: {e}"))?;

            let (w, h) = image::image_dimensions(&img_path).unwrap_or((0, 0));
            let mut meta = serde_json::json!({ "width": w, "height": h }).to_string();
            if let Some(analysis) = image_meta::analyze_image_file(&img_path) {
                meta = image_meta::merge_analysis_into_metadata(Some(&meta), &analysis);
            }

            let path_str = img_path.to_string_lossy().to_string();
            clipboard::suppress_next_event();
            if let Err(err) = platform::write_clipboard_image_from_file(&img_path) {
                clipboard::clear_suppress_event();
                db.remove_managed_image(&path_str);
                return Err(err);
            }

            if mode == "overwrite" {
                if let Some(target_id) = item_id {
                    let title = if w > 0 && h > 0 {
                        Some(format!("{} × {} · PNG", w, h))
                    } else {
                        None
                    };
                    let (updated, old_path) =
                        db.overwrite_image_item(target_id, &path_str, title, Some(meta))?;
                    if let Some(old_p) = old_path {
                        if old_p != path_str {
                            db.remove_managed_image(&old_p);
                        }
                    }
                    return Ok((path_str, Some(updated)));
                }
            }

            let payload = crate::models::NewClipboardPayload {
                content_type: ContentType::Image,
                text_content: path_str.clone(),
                preview_title: Some(format!("{} × {} · 编辑导出", w, h)),
                metadata_json: Some(meta),
                source_app: "LikePaste Studio".to_string(),
                source_color: "#8B5CF6".to_string(),
                source_icon: None,
                is_favorite: false,
                is_sensitive: false,
                expires_at: None,
                html_content: None,
                rtf_content: None,
            };
            if let Ok((saved, is_new)) =
                db.upsert_item_with_status(payload, db.get_settings().max_history)
            {
                if is_new {
                    emit_item_created(&app_c, saved);
                } else {
                    emit_item_updated(&app_c, saved, &["recopy"]);
                }
            }
            Ok((path_str, None))
        },
    )
    .await
    .map_err(|e| format!("保存图片失败: {e}"))??;

    if let Some(updated) = ql_updated {
        if let Ok(mut guard) = state.quicklook_item.lock() {
            if guard.as_ref().map(|it| it.id) == Some(updated.id) {
                *guard = Some(updated.clone());
            }
        }
        emit_item_updated(&app, updated, &["image", "metadata"]);
    }
    Ok(result_path)
}

#[tauri::command]
fn save_item_image_to_desktop(state: State<AppState>, item_id: i64) -> Result<String, String> {
    let item = state
        .db
        .get_item_by_id(item_id)?
        .ok_or_else(|| "未找到该图片记录".to_string())?;
    if item.content_type != ContentType::Image {
        return Err("仅支持保存图片".to_string());
    }
    if !is_safe_local_path(&item.text_content) || !state.db.is_managed_image_path(&item.text_content) {
        return Err("仅支持导出受管缓存图片".to_string());
    }
    let src = Path::new(&item.text_content);
    if !src.exists() {
        return Err("源图片文件不存在".to_string());
    }
    let settings = state.db.get_settings();
    let custom_dir = settings.image_save_dir.trim();
    let target_dir = if !custom_dir.is_empty() {
        let p = PathBuf::from(custom_dir);
        let _ = std::fs::create_dir_all(&p);
        if p.is_dir() {
            p
        } else {
            return Err(format!("自定义保存目录无效或无法创建: {custom_dir}"));
        }
    } else {
        let desktop = std::env::var("USERPROFILE")
            .map(|u| PathBuf::from(u).join("Desktop"))
            .unwrap_or_else(|_| state.db.images_dir().to_path_buf());
        if desktop.exists() {
            desktop
        } else {
            state.db.images_dir().to_path_buf()
        }
    };
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .filter(|e| !e.is_empty())
        .unwrap_or("png");
    let fname = format!(
        "LikePaste_{}.{}",
        chrono::Local::now().format("%Y%m%d_%H%M%S"),
        ext
    );
    let out_path = target_dir.join(fname);
    std::fs::copy(src, &out_path).map_err(|e| format!("保存图片失败: {e}"))?;
    Ok(out_path.to_string_lossy().to_string())
}

#[tauri::command]
async fn inspect_file_paths(paths: Vec<String>) -> Result<Vec<models::FileEntryInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = Vec::with_capacity(paths.len().min(50));
        for raw in paths.into_iter().take(50) {
            let trimmed = raw.trim().trim_matches('"').to_string();
            if !is_safe_local_path(&trimmed) {
                continue;
            }
            let p = Path::new(&trimmed);
            let name = p
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or(&trimmed)
                .to_string();
            let ext = p
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            if let Ok(meta) = std::fs::metadata(p) {
                let is_dir = meta.is_dir();
                let size_bytes = if is_dir { 0 } else { meta.len() };
                let modified_ms = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as i64);
                let is_text_ext = matches!(
                    ext.as_str(),
                    "txt"
                        | "md"
                        | "markdown"
                        | "json"
                        | "yaml"
                        | "yml"
                        | "toml"
                        | "ini"
                        | "log"
                        | "csv"
                        | "ts"
                        | "tsx"
                        | "js"
                        | "jsx"
                        | "py"
                        | "rs"
                        | "go"
                        | "java"
                        | "c"
                        | "cpp"
                        | "h"
                        | "css"
                        | "html"
                        | "xml"
                        | "sql"
                        | "sh"
                        | "ps1"
                );
                let text_preview = if !is_dir && is_text_ext && size_bytes > 0 && size_bytes <= 65536
                {
                    std::fs::read(p).ok().and_then(|bytes| {
                        let slice = &bytes[..bytes.len().min(8192)];
                        String::from_utf8(slice.to_vec()).ok()
                    })
                } else {
                    None
                };
                out.push(models::FileEntryInfo {
                    path: trimmed,
                    name,
                    ext,
                    exists: true,
                    is_dir,
                    size_bytes,
                    modified_ms,
                    text_preview,
                });
            } else {
                out.push(models::FileEntryInfo {
                    path: trimmed,
                    name,
                    ext,
                    exists: false,
                    is_dir: false,
                    size_bytes: 0,
                    modified_ms: None,
                    text_preview: None,
                });
            }
        }
        out
    })
    .await
    .map_err(|e| format!("读取文件信息异常: {e}"))
}

#[tauri::command]
fn toggle_item_favorite(
    app: AppHandle,
    state: State<AppState>,
    id: i64,
) -> Result<ClipboardItem, String> {
    let updated = state.db.toggle_item_favorite(id)?;
    emit_item_updated(&app, updated.clone(), &["favorite"]);
    Ok(updated)
}

#[tauri::command]
fn set_item_sensitive(
    app: AppHandle,
    state: State<AppState>,
    id: i64,
    is_sensitive: bool,
    ttl_seconds: Option<u32>,
) -> Result<ClipboardItem, String> {
    let expires_at = if is_sensitive {
        ttl_seconds.filter(|&s| s > 0).map(|s| {
            chrono::Utc::now().timestamp_millis() + (s as i64) * 1000
        })
    } else {
        None
    };
    let updated = state.db.set_item_sensitive(id, is_sensitive, expires_at)?;
    emit_item_updated(&app, updated.clone(), &["sensitive"]);
    Ok(updated)
}

#[tauri::command]
async fn delete_items_batch(
    app: AppHandle,
    state: State<'_, AppState>,
    ids: Vec<i64>,
) -> Result<usize, String> {
    if let Ok(mut guard) = state.stack_items.lock() {
        guard.retain(|it| !ids.contains(&it.id));
    }
    let ids_for_event = ids.clone();
    let db = state.db.clone();
    let (n, card_ids) = tauri::async_runtime::spawn_blocking(move || db.delete_items_batch(ids))
        .await
        .map_err(|e| format!("批量删除异常: {e}"))??;
    close_pinned_card_windows(&app, &card_ids);
    emit_stack_updated(&app);
    emit_item_deleted(&app, ids_for_event);
    Ok(n)
}

#[tauri::command]
fn assign_items_to_pinboard_batch(
    state: State<AppState>,
    item_ids: Vec<i64>,
    pinboard_id: i64,
) -> Result<usize, String> {
    state.db.assign_items_to_pinboard_batch(item_ids, pinboard_id)
}

#[tauri::command]
async fn get_clipboard_stats(state: State<'_, AppState>) -> Result<ClipboardStats, String> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.get_clipboard_stats())
        .await
        .map_err(|e| format!("统计查询异常: {e}"))?
}

#[tauri::command]
fn set_dragging_item(state: State<AppState>, item: Option<ClipboardItem>) {
    if let Ok(mut slot) = state.dragging_item.lock() {
        *slot = item;
    }
}

#[tauri::command]
fn stack_push_dragging_item(
    app: AppHandle,
    state: State<AppState>,
    fallback_text: Option<String>,
) -> StackState {
    let dragged = state.dragging_item.lock().ok().and_then(|mut s| s.take());
    if let Some(item) = dragged {
        if let Ok(mut guard) = state.stack_items.lock() {
            if !guard.iter().any(|it| it.id == item.id) {
                guard.push(item);
            }
        }
    } else if let Some(txt) = fallback_text.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        // Fallback if dragged text came from external app or without dragging_item
        if let Ok(items) = state.db.list_items(Some(txt.clone()), None, None, None, None, 5, 0, None) {
            if let Some(found) = items.into_iter().find(|it| it.text_content == txt) {
                if let Ok(mut guard) = state.stack_items.lock() {
                    if !guard.iter().any(|it| it.id == found.id) {
                        guard.push(found);
                    }
                }
            }
        }
    }
    let snap = snapshot_stack_state(&state);
    let _ = app.emit("stack-updated", snap.clone());
    snap
}

#[tauri::command]
fn stack_push_items_batch(
    app: AppHandle,
    state: State<AppState>,
    items: Vec<ClipboardItem>,
) -> StackState {
    if let Ok(mut guard) = state.stack_items.lock() {
        for item in items {
            if !guard.iter().any(|it| it.id == item.id) {
                guard.push(item);
            }
        }
    }
    let snap = snapshot_stack_state(&state);
    let _ = app.emit("stack-updated", snap.clone());
    snap
}

#[tauri::command]
fn hide_smart_action(app: AppHandle, state: State<'_, AppState>) {
    if let Ok(mut pending) = PENDING_SMART_ACTION.lock() {
        *pending = None;
    }
    let is_dark = resolve_is_dark_theme(&state.db.get_settings().theme);
    #[cfg(target_os = "windows")]
    if let Some(ov) = app.get_webview_window("overlay") {
        let in_sa = OVERLAY_COORD
            .lock()
            .ok()
            .map(|c| c.mode() == overlay::OverlayMode::SmartAction)
            .unwrap_or(false);
        if in_sa {
            if let Ok(hwnd) = ov.hwnd() {
                platform::clear_window_pill_region(hwnd.0 as isize);
                platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
                platform::remove_window_border_artifacts(hwnd.0 as isize, false);
            }
        }
    }
    hide_unified_overlay(&app, overlay::OverlayMode::SmartAction, None);
    if let Some(win) = app.get_webview_window("smart_action") {
        #[cfg(target_os = "windows")]
        {
            if let Ok(hwnd) = win.hwnd() {
                platform::clear_window_pill_region(hwnd.0 as isize);
                platform::clear_persistent_acrylic(hwnd.0 as isize, is_dark);
                platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                platform::hide_window_direct(hwnd.0 as isize);
            }
        }
        let _ = win.hide();
        set_webview_low_memory(&win, true);
        schedule_idle_reaper(&app, "smart_action", 30);
    }
}

#[tauri::command]
fn execute_smart_action(kind: String, value: String) -> Result<(), String> {
    match kind.as_str() {
        "open-url" => {
            let trimmed = value.trim();
            if trimmed.is_empty()
                || trimmed.len() > 4096
                || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
            {
                return Err("链接包含非法空白或控制字符".to_string());
            }
            if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
                let rest = trimmed
                    .strip_prefix("https://")
                    .or_else(|| trimmed.strip_prefix("http://"))
                    .unwrap_or("");
                let host = rest.split(['/', '?', '#']).next().unwrap_or("");
                if host.is_empty()
                    || !host
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '[' | ']'))
                {
                    return Err("无效的链接主机名".to_string());
                }
            } else if !trimmed.starts_with("mailto:") {
                return Err("不支持的链接协议".to_string());
            }
            platform::open_url_safe(trimmed)
        }
        "copy-text" => {
            clipboard::suppress_next_event();
            platform::write_clipboard_text(&value)
        }
        "reveal-file" => reveal_in_explorer(value),
        "open-file" => {
            let trimmed = value.trim();
            if trimmed.is_empty() || trimmed.chars().any(|c| c.is_control()) {
                return Err("无效路径".to_string());
            }
            let path = std::path::Path::new(trimmed);
            let canon = path.canonicalize().map_err(|_| "文件不存在或无法访问".to_string())?;
            if canon.is_dir() {
                return reveal_in_explorer(canon.to_string_lossy().to_string());
            }
            let ext = canon
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if matches!(
                ext.as_str(),
                "exe" | "bat" | "cmd" | "ps1" | "vbs" | "vbe" | "js" | "jse" | "wsf" | "wsh"
                    | "msi" | "msp" | "scr" | "com" | "pif" | "lnk" | "hta" | "cpl" | "reg"
                    | "url" | "scf" | "appref-ms" | "iso" | "img" | "vhd" | "vhdx" | "jar"
                    | "chm" | "msc" | "inf" | "docm" | "xlsm" | "pptm" | "svg" | "application"
            ) {
                return Err("出于安全考虑，禁止直接运行可执行文件".to_string());
            }
            platform::open_url_safe(&canon.to_string_lossy())
        }
        _ => Err("未知动作类型".to_string()),
    }
}

#[tauri::command]
fn test_smart_action(app: AppHandle, position: String) {
    let sample = SmartActionPayload {
        category: "doi".to_string(),
        badge: "文献 DOI".to_string(),
        accent: "#6366F1".to_string(),
        title: "10.1038/s41586-021-03819-2".to_string(),
        subtitle: "智能浮窗预览：不抢焦点 · 悬停暂停 · 定时淡出".to_string(),
        actions: vec![
            SmartActionButton {
                id: "open-doi".to_string(),
                label: "打开 doi.org".to_string(),
                kind: "open-url".to_string(),
                value: "https://doi.org/10.1038/s41586-021-03819-2".to_string(),
                primary: true,
            },
            SmartActionButton {
                id: "copy-doi".to_string(),
                label: "复制 DOI".to_string(),
                kind: "copy-text".to_string(),
                value: "10.1038/s41586-021-03819-2".to_string(),
                primary: false,
            },
        ],
        duration_ms: 4000,
    };
    show_smart_action(&app, sample, &position);
}

#[tauri::command]
fn close_scratchpad_window(app: AppHandle) {
    destroy_window_now(&app, "scratchpad");
}

#[tauri::command]
fn toggle_scratchpad_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("scratchpad") {
        if win.is_visible().unwrap_or(false) {
            destroy_window_now(&app, "scratchpad");
        } else {
            show_scratchpad_window(&app);
        }
    } else {
        show_scratchpad_window(&app);
    }
}

#[tauri::command]
fn window_ready(app: AppHandle, label: String) {
    let Some(win) = app.get_webview_window(&label) else {
        return;
    };
    if let Ok(mut map) = WINDOW_LIFECYCLE.lock() {
        let entry = map.entry(label.clone()).or_insert(WindowSlot {
            status: WindowStatus::Ready,
            gen: 0,
            instance_gen: 1,
        });
        if entry.status == WindowStatus::Destroying {
            return;
        }
        entry.status = WindowStatus::Ready;
        entry.gen = entry.gen.saturating_add(1);
    }
    set_webview_low_memory(&win, false);
    match label.as_str() {
        "settings" => {
            position_settings_window(&win);
            bring_normal_window_to_front(&app, &win);
            position_settings_window(&win);
        }
        "stack" => {
            position_stack_window(&win);
            let _ = win.show();
            let _ = win.set_focus();
            emit_stack_updated(&app);
        }
        "scratchpad" => {
            position_scratchpad_window(&win);
            let _ = win.show();
            let _ = win.set_focus();
            emit_scratchpad_updated(&app);
        }
        "newcard" => {
            position_newcard_window(&win);
            bring_normal_window_to_front(&app, &win);
        }
        "onboarding" => {
            position_onboarding_window(&win);
            bring_normal_window_to_front(&app, &win);
        }
        "quicklook" => {
            if let Some(state) = app.try_state::<AppState>() {
                let item_opt = state.quicklook_item.lock().ok().and_then(|g| g.clone());
                let mode_str = state
                    .quicklook_mode
                    .lock()
                    .ok()
                    .map(|g| g.clone())
                    .unwrap_or_else(|| "preview".to_string());
                if let Some(item) = item_opt {
                    apply_quicklook_bounds(&app, &state, &item, &mode_str);
                    let _ = win.show();
                    apply_quicklook_bounds(&app, &state, &item, &mode_str);
                    let _ = win.set_focus();
                }
            }
        }
        "smart_action" => {
            let pos = SMART_ACTION_LAST_POS
                .lock()
                .ok()
                .map(|g| g.clone())
                .unwrap_or_else(|| "bottom-right".to_string());
            position_smart_action_window(&win, &pos);
            #[cfg(target_os = "windows")]
            if let Ok(hwnd) = win.hwnd() {
                platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                platform::make_window_no_activate_clickable(hwnd.0 as isize);
                platform::show_window_no_activate(hwnd.0 as isize);
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = win.show();
            }
        }
        "image_quick_access" => {
            if is_main_or_quicklook_visible(&app) {
                let _ = win.hide();
                return;
            }
            #[cfg(target_os = "windows")]
            if let Ok(hwnd) = win.hwnd() {
                platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                platform::make_window_no_activate_clickable(hwnd.0 as isize);
                platform::show_window_no_activate(hwnd.0 as isize);
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = win.show();
            }
        }
        "popup_menu" => {
            if let Some((x, y, phys_w, phys_h)) = PENDING_POPUP_BOUNDS.lock().ok().and_then(|g| *g) {
                if let Ok(hwnd) = win.hwnd() {
                    platform::set_window_bounds_atomic(hwnd.0 as isize, x, y, phys_w, phys_h);
                }
            }
            let _ = win.show();
            let _ = win.set_focus();
        }
        _ => {}
    }
}

#[tauri::command]
fn confirm_window_destroy(app: AppHandle, label: String) {
    destroy_window_now(&app, &label);
}

#[tauri::command]
fn take_pending_overlay_mode() -> Option<serde_json::Value> {
    PENDING_OVERLAY_MODE.lock().ok().and_then(|mut g| g.take())
}

#[tauri::command]
fn take_pending_smart_action() -> Option<SmartActionPayload> {
    PENDING_SMART_ACTION
        .lock()
        .ok()
        .and_then(|mut g| g.take().map(|(p, _)| p))
}

#[tauri::command]
fn take_pending_image_qa() -> Vec<ImageQuickAccessPayload> {
    PENDING_IMAGE_QA
        .lock()
        .ok()
        .and_then(|mut g| g.take().map(|(v, _)| v))
        .unwrap_or_default()
}

#[tauri::command]
fn get_scratchpad_state(state: State<AppState>) -> ScratchpadState {
    snapshot_scratchpad_state(&state)
}

#[tauri::command]
fn save_scratchpad_content(
    app: AppHandle,
    state: State<AppState>,
    content: String,
) -> Result<ScratchpadState, String> {
    state.db.save_scratchpad_content(&content)?;
    let snap = snapshot_scratchpad_state(&state);
    let _ = app.emit("scratchpad-updated", snap.clone());
    Ok(snap)
}

#[tauri::command]
fn set_scratchpad_auto_collect(
    app: AppHandle,
    state: State<AppState>,
    enabled: bool,
) -> ScratchpadState {
    state.scratchpad_auto_collect.store(enabled, Ordering::SeqCst);
    let snap = snapshot_scratchpad_state(&state);
    let _ = app.emit("scratchpad-updated", snap.clone());
    snap
}

#[tauri::command]
fn append_to_scratchpad(
    app: AppHandle,
    state: State<AppState>,
    item: ClipboardItem,
) -> Result<ScratchpadState, String> {
    let existing = state.db.get_scratchpad_content();
    let entry = format_item_as_markdown_note(&item);
    let next = if existing.trim().is_empty() {
        entry
    } else {
        format!("{}\n---\n\n{}", existing.trim_end(), entry)
    };
    state.db.save_scratchpad_content(&next)?;
    let snap = snapshot_scratchpad_state(&state);
    let _ = app.emit("scratchpad-updated", snap.clone());
    Ok(snap)
}

#[tauri::command]
fn append_batch_to_scratchpad(
    app: AppHandle,
    state: State<AppState>,
    items: Vec<ClipboardItem>,
) -> Result<ScratchpadState, String> {
    if items.is_empty() {
        return Ok(snapshot_scratchpad_state(&state));
    }
    let existing = state.db.get_scratchpad_content();
    let entries: Vec<String> = items.iter().map(format_item_as_markdown_note).collect();
    let joined = entries.join("\n---\n\n");
    let next = if existing.trim().is_empty() {
        joined
    } else {
        format!("{}\n---\n\n{}", existing.trim_end(), joined)
    };
    state.db.save_scratchpad_content(&next)?;
    let snap = snapshot_scratchpad_state(&state);
    let _ = app.emit("scratchpad-updated", snap.clone());
    Ok(snap)
}

#[tauri::command]
async fn run_history_cleanup(app: AppHandle, state: State<'_, AppState>) -> Result<usize, String> {
    let db = state.db.clone();
    let removed = tauri::async_runtime::spawn_blocking(move || {
        let settings = db.get_settings();
        db.cleanup_old_history(settings.retention_days)
    })
    .await
    .map_err(|e| format!("清理历史异常: {e}"))??;
    if removed > 0 {
        emit_shelf_refresh(&app, "cleanup");
    }
    Ok(removed)
}

#[tauri::command]
async fn get_storage_info(state: State<'_, AppState>) -> Result<StorageInfo, String> {
    let db = state.db.clone();
    let db_path = state.db_path.clone();
    tauri::async_runtime::spawn_blocking(move || db.get_storage_info(&db_path))
        .await
        .map_err(|e| format!("获取存储信息异常: {e}"))
}

#[tauri::command]
fn hide_shelf(app: AppHandle) {
    hide_shelf_and_quicklook(&app);
}

fn guess_image_mime(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("bmp") => "image/bmp",
        Some("ico") => "image/x-icon",
        Some("svg") => "image/svg+xml",
        Some("tif") | Some("tiff") => "image/tiff",
        _ => "image/png",
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if !platform::acquire_single_instance_lock() {
        platform::signal_existing_instance();
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .register_asynchronous_uri_scheme_protocol("likepaste-img", |ctx, request, responder| {
            static PREVIEW_CACHE: std::sync::LazyLock<img_protocol::PreviewCache> =
                std::sync::LazyLock::new(img_protocol::PreviewCache::default);

            let raw_path = request.uri().path().trim_start_matches('/');
            // Sanitize to basename only so it cannot escape images_dir
            let file_name = Path::new(raw_path)
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string();

            // Optional `?max=2048` lightweight preview scaling for huge/long screenshots
            let max_dim: Option<u32> = request.uri().query().and_then(|q| {
                q.split('&').find_map(|pair| {
                    let (k, v) = pair.split_once('=')?;
                    if k == "max" {
                        v.parse::<u32>().ok().map(|n| n.clamp(256, 4096))
                    } else {
                        None
                    }
                })
            });

            let img_path_opt = if !file_name.is_empty() {
                ctx.app_handle()
                    .path()
                    .app_data_dir()
                    .ok()
                    .map(|d| d.join("images").join(&file_name))
            } else {
                None
            };

            tauri::async_runtime::spawn_blocking(move || {
                let outcome = match img_path_opt {
                    Some(p) => img_protocol::load_protocol_image(
                        &PREVIEW_CACHE,
                        &p,
                        &file_name,
                        max_dim,
                        guess_image_mime,
                    ),
                    None => img_protocol::ImgResponse::NotFound,
                };

                let resp = match outcome {
                    img_protocol::ImgResponse::Ok(cached) => tauri::http::Response::builder()
                        .status(200)
                        .header("Content-Type", cached.mime)
                        .header("Cache-Control", "no-cache")
                        .header("Access-Control-Allow-Origin", "*")
                        .body((*cached.bytes).clone())
                        .unwrap(),
                    img_protocol::ImgResponse::PayloadTooLarge => tauri::http::Response::builder()
                        .status(413)
                        .body(Vec::new())
                        .unwrap(),
                    img_protocol::ImgResponse::NotFound => tauri::http::Response::builder()
                        .status(404)
                        .body(Vec::new())
                        .unwrap(),
                };
                responder.respond(resp);
            });
        })
        .setup(|app| {
            let app_data = match app.path().app_data_dir() {
                Ok(d) => d,
                Err(e) => {
                    let msg = format!("无法定位应用数据目录: {e}");
                    platform::show_startup_error_box("LikePaste 启动失败", &msg);
                    return Err(msg.into());
                }
            };
            logger::init(&app_data);
            let db_path = app_data.join("likepaste.db");
            let images_dir = app_data.join("images");
            let db = match Database::open(&db_path, images_dir.clone()) {
                Ok(d) => Arc::new(d),
                Err(err) => {
                    logger::log_line("ERROR", &format!("Database::open failed: {err}"));
                    let prompt = format!(
                        "无法打开剪贴板数据库（可能被占用或已损坏）：\n{err}\n\n数据库路径：{}\n\n是否将旧数据库备份为 .corrupt 文件并重建空白数据库？（选择「否」将退出应用）",
                        db_path.display()
                    );
                    if platform::ask_yes_no_box("LikePaste 数据库异常 / Database Error", &prompt) {
                        let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
                        let backup_base = db_path.with_extension(format!("db.corrupt.{ts}"));
                        if let Err(rename_err) = std::fs::rename(&db_path, &backup_base) {
                            logger::log_line("ERROR", &format!("Failed to backup corrupt DB: {rename_err}"));
                            platform::show_startup_error_box(
                                "LikePaste 启动失败",
                                &format!("备份损坏数据库失败（文件可能仍被占用）：{rename_err}"),
                            );
                            return Err(rename_err.into());
                        }
                        for suffix in ["-wal", "-shm"] {
                            let side = PathBuf::from(format!("{}{}", db_path.display(), suffix));
                            if side.exists() {
                                let side_bak = PathBuf::from(format!("{}{}", backup_base.display(), suffix));
                                let _ = std::fs::rename(&side, &side_bak);
                            }
                        }
                        match Database::open(&db_path, images_dir) {
                            Ok(d) => Arc::new(d),
                            Err(e2) => {
                                logger::log_line("ERROR", &format!("Database recovery failed: {e2}"));
                                platform::show_startup_error_box(
                                    "LikePaste 启动失败",
                                    &format!("重建数据库失败：{e2}"),
                                );
                                return Err(e2.into());
                            }
                        }
                    } else {
                        return Err(err.into());
                    }
                }
            };

            let initial_settings = db.get_settings();
            if !db.settings_file_path().exists() {
                let _ = db.save_settings(&initial_settings);
            }
            let initial_keep_open = initial_settings.keep_open;
            if initial_settings.retention_days > 0 {
                let _ = db.cleanup_old_history(initial_settings.retention_days);
            }
            app.manage(AppState {
                db: db.clone(),
                db_path: db_path.clone(),
                quicklook_item: Mutex::new(None),
                quicklook_mode: Mutex::new("preview".to_string()),
                keep_open: AtomicBool::new(initial_keep_open),
                stack_items: Mutex::new(Vec::new()),
                stack_auto_collect: AtomicBool::new(false),
                scratchpad_auto_collect: AtomicBool::new(false),
                dragging_item: Mutex::new(None),
            });

            let wake_app = app.handle().clone();
            platform::spawn_wake_event_listener(move || {
                show_shelf_on_active_monitor(&wake_app);
            });

            if let Some(window) = app.get_webview_window("main") {
                let initial_round = matches!(
                    initial_settings.layout_mode.as_str(),
                    "center-spotlight" | "cursor-popover"
                );
                apply_frameless_polish(
                    &window,
                    initial_round,
                    &initial_settings.card_surface_style,
                    resolve_is_dark_theme(&initial_settings.theme),
                );

                let app_handle = app.handle().clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::Focused(false) = event {
                        platform::capture_foreground_hwnd();
                        let keep_open = app_handle
                            .try_state::<AppState>()
                            .map(|s| s.keep_open.load(Ordering::SeqCst))
                            .unwrap_or(false);
                        if keep_open {
                            return;
                        }
                        let app_bg = app_handle.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(std::time::Duration::from_millis(55));
                            if chrono::Utc::now().timestamp_millis()
                                - LAST_SHELF_SHOW_MS.load(Ordering::SeqCst)
                                < 220
                            {
                                return;
                            }
                            let Some(state) = app_bg.try_state::<AppState>() else {
                                return;
                            };
                            if state.keep_open.load(Ordering::SeqCst) {
                                return;
                            }
                            let main_visible = app_bg
                                .get_webview_window("main")
                                .and_then(|w| w.is_visible().ok())
                                .unwrap_or(false);
                            if !main_visible {
                                return;
                            }
                            let is_dragging = state
                                .dragging_item
                                .lock()
                                .map(|g| g.is_some())
                                .unwrap_or(false);
                            if !is_dragging && !platform::is_foreground_own_process() {
                                hide_shelf_and_quicklook(&app_bg);
                            }
                        });
                    }
                });
            }

            if let Some(overlay_win) = app
                .get_webview_window("overlay")
                .or_else(|| app.get_webview_window("toast"))
            {
                #[cfg(target_os = "windows")]
                {
                    if let Ok(hwnd) = overlay_win.hwnd() {
                        platform::remove_window_border_artifacts(hwnd.0 as isize, false);
                        platform::make_window_click_through_no_activate(hwnd.0 as isize);
                    }
                }
            }

            let _ = sync_global_shortcuts(app.handle(), &initial_settings);

            // Windows System Tray (custom modern glassmorphic popup menu)
            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .show_menu_on_left_click(false)
                .tooltip(format!("LikePaste v{}", env!("CARGO_PKG_VERSION")))
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button,
                        button_state: MouseButtonState::Up,
                        position,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        match button {
                            MouseButton::Left => {
                                show_shelf_on_active_monitor(app);
                            }
                            MouseButton::Right => {
                                let tray_settings = app
                                    .try_state::<AppState>()
                                    .map(|st| st.db.get_settings())
                                    .unwrap_or_default();
                                let is_en = tray_settings.language.starts_with("en");
                                let mk = |id: &str, label: &str, icon: &str, danger: bool, sep: bool| {
                                    PopupMenuItemSpec {
                                        id: id.to_string(),
                                        label: label.to_string(),
                                        icon: Some(icon.to_string()),
                                        checked: None,
                                        danger: if danger { Some(true) } else { None },
                                        separator_before: if sep { Some(true) } else { None },
                                    }
                                };
                                let mut items = vec![
                                    mk("show", if is_en { "Open LikePaste" } else { "打开 LikePaste" }, "layout-grid", false, false),
                                ];
                                if tray_settings.paste_stack_enabled {
                                    items.push(mk("stack", if is_en { "Paste Stack..." } else { "连续粘贴队列..." }, "layers", false, false));
                                }
                                if tray_settings.scratchpad_enabled {
                                    items.push(mk("scratchpad", if is_en { "Scratchpad Inbox..." } else { "临时收集箱笔记..." }, "notebook-pen", false, false));
                                }
                                if tray_settings.pin_cards_enabled {
                                    items.push(mk("show_pins", if is_en { "Show Desktop Cards" } else { "显示所有桌面卡片" }, "eye", false, true));
                                    items.push(mk("hide_pins", if is_en { "Hide Desktop Cards" } else { "收起所有桌面卡片" }, "eye-off", false, false));
                                }
                                items.push(mk("settings", if is_en { "Preferences..." } else { "偏好设置..." }, "settings", false, true));
                                items.push(mk("quit", if is_en { "Quit" } else { "退出 LikePaste" }, "power", true, true));
                                let (cx, cy) = platform::get_cursor_position()
                                    .unwrap_or((position.x as i32, position.y as i32));
                                let _ = open_custom_popup_menu(
                                    app,
                                    PopupMenuPayload {
                                        seq: 0,
                                        menu_kind: "tray".to_string(),
                                        target_id: None,
                                        items,
                                    },
                                    cx,
                                    cy,
                                    true,
                                );
                            }
                            _ => {}
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _tray = tray_builder.build(app)?;

            // Background sweeper for auto-expiring sensitive items (every 5s) and age-based history cleanup (every 10 min)
            let db_sweeper = db.clone();
            let app_sweeper = app.handle().clone();
            std::thread::spawn(move || {
                let mut tick: u32 = 0;
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(5));
                    tick = tick.wrapping_add(1);
                    if let Ok(purged) = db_sweeper.purge_expired_items() {
                        if purged > 0 {
                            emit_shelf_refresh(&app_sweeper, "expired");
                        }
                    }
                    if tick % 120 == 0 {
                        let days = db_sweeper.get_settings().retention_days;
                        if days > 0 {
                            if let Ok(cleaned) = db_sweeper.cleanup_old_history(days) {
                                if cleaned > 0 {
                                    emit_shelf_refresh(&app_sweeper, "cleanup");
                                }
                            }
                        }
                    }
                }
            });

            // Low-priority background backfill for existing images & OCR CJK spacing cleanup
            let db_img_backfill = db.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(2));
                let _ = db_img_backfill.normalize_existing_ocr_texts();
                if let Ok(pending) = db_img_backfill.list_images_missing_analysis(200) {
                    for (id, path, existing_meta) in pending {
                        if let Some(analysis) =
                            crate::image_meta::analyze_image_file(std::path::Path::new(&path))
                        {
                            let merged = crate::image_meta::merge_analysis_into_metadata(
                                existing_meta.as_deref(),
                                &analysis,
                            );
                            let _ = db_img_backfill.update_item_metadata_json(id, merged);
                        }
                    }
                }
            });

            // Fullscreen app watcher: auto-hide pinned desktop cards during games/fullscreen video, restore after
            let app_fs = app.handle().clone();
            std::thread::spawn(move || {
                let mut hidden_for_fs: Vec<String> = Vec::new();
                loop {
                    std::thread::sleep(std::time::Duration::from_millis(1500));
                    let is_fs = platform::is_foreground_fullscreen();
                    if is_fs && hidden_for_fs.is_empty() {
                        for (label, w) in app_fs.webview_windows() {
                            if label.starts_with("pin_card_") && w.is_visible().unwrap_or(false) {
                                let _ = w.hide();
                                hidden_for_fs.push(label);
                            }
                        }
                    } else if !is_fs && !hidden_for_fs.is_empty() {
                        for label in hidden_for_fs.drain(..) {
                            if let Some(w) = app_fs.get_webview_window(&label) {
                                let _ = w.show();
                            }
                        }
                    }
                }
            });

            // Restore persistent desktop pinned cards after startup settles
            let db_restore = db.clone();
            let app_restore = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(450));
                if let Ok(cards) = db_restore.list_pinned_cards() {
                    for card in cards.into_iter().take(MAX_PINNED_CARDS) {
                        let _ = spawn_pinned_card_window(&app_restore, db_restore.clone(), &card, None, None);
                    }
                }
            });

            if !initial_settings.onboarding_completed {
                let app_onboarding = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(600));
                    show_onboarding_window(&app_onboarding);
                });
            }

            clipboard::spawn_clipboard_monitor(app.handle().clone(), db);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            sync_native_surfaces,
            sync_smart_action_surface,
            list_system_fonts,
            list_items,
            find_similar_images,
            update_item_content,
            open_external_url,
            reveal_in_explorer,
            test_copy_toast,
            delete_item,
            undo_last_delete,
            clear_unpinned,
            list_pinboards,
            create_pinboard,
            update_pinboard,
            delete_pinboard,
            reorder_pinboards,
            assign_item_to_pinboard,
            toggle_item_pinboard,
            reorder_history_items,
            reorder_pinboard_items,
            list_running_apps,
            get_settings,
            get_settings_file_path,
            get_log_file_path,
            save_settings,
            apply_layout_mode,
            set_keep_open,
            resize_shelf_height,
            resize_side_width,
            resize_popover_size,
            open_settings,
            close_settings,
            open_onboarding_window,
            close_onboarding_window,
            open_quicklook,
            open_quicklook_by_id,
            get_quicklook_item,
            get_quicklook_mode,
            update_quicklook_item,
            resize_quicklook_for_mode,
            navigate_quicklook,
            close_quicklook,
            paste_item,
            export_backup_to_desktop,
            import_backup_from_json,
            paste_table_as_markdown,
            paste_mathml_for_word,
            paste_image_item,
            close_stack_window,
            set_window_always_on_top,
            toggle_stack_window,
            get_stack_state,
            stack_toggle_item,
            stack_push_item,
            stack_remove_at,
            stack_reorder,
            stack_reverse,
            stack_clear,
            stack_set_auto_collect,
            stack_paste_next,
            stack_paste_at,
            stack_paste_merged,
            run_item_ocr,
            ensure_item_ocr_layout,
            get_item_by_id,
            copy_text_only,
            hide_image_quick_access,
            resize_image_quick_access_stack,
            start_native_file_drag,
            start_native_files_drag,
            create_manual_item,
            open_new_card_window,
            open_pin_card,
            open_pin_image_window,
            get_pinned_card,
            update_pinned_card,
            close_pinned_card,
            dock_pinned_card_strip,
            undock_pinned_card,
            peek_pinned_strip,
            show_pin_context_menu,
            get_pending_popup_menu,
            hide_popup_menu,
            execute_popup_menu_action,
            is_ctrl_pressed,
            set_capsule_preview_mode,
            start_ctrl_pin_drag,
            resize_pin_window,
            save_edited_image,
            save_item_image_to_desktop,
            inspect_file_paths,
            pick_backup_file,
            import_backup_from_path,
            toggle_item_favorite,
            set_item_sensitive,
            delete_items_batch,
            assign_items_to_pinboard_batch,
            get_clipboard_stats,
            set_dragging_item,
            stack_push_dragging_item,
            stack_push_items_batch,
            hide_smart_action,
            execute_smart_action,
            test_smart_action,
            close_scratchpad_window,
            toggle_scratchpad_window,
            get_scratchpad_state,
            save_scratchpad_content,
            set_scratchpad_auto_collect,
            window_ready,
            confirm_window_destroy,
            take_pending_overlay_mode,
            take_pending_smart_action,
            take_pending_image_qa,
            append_to_scratchpad,
            append_batch_to_scratchpad,
            run_history_cleanup,
            get_storage_info,
            hide_shelf,
            reveal_main_shelf,
        ])
        .run(tauri::generate_context!())
        .expect("error while running LikePaste");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compute_main_geometry_fits_all_layouts_across_dpis() {
        let monitors = [
            win32_helper::MonitorRect { x: 0, y: 0, width: 1920, height: 1040, scale_factor: 1.0 },
            win32_helper::MonitorRect { x: 1920, y: 0, width: 1920, height: 1040, scale_factor: 1.5 },
            win32_helper::MonitorRect { x: -3840, y: 0, width: 3840, height: 2100, scale_factor: 2.0 },
            win32_helper::MonitorRect { x: 0, y: 1080, width: 1080, height: 1860, scale_factor: 1.25 },
        ];
        let modes = [
            "bottom",
            "top",
            "side-right",
            "side-left",
            "center-spotlight",
            "cursor-popover",
        ];

        for mon in &monitors {
            for mode in &modes {
                let mut s = AppSettings::default();
                s.layout_mode = (*mode).to_string();
                let (x, y, w, h, _) = compute_main_geometry(mon, &s);
                assert!(w > 0 && w <= mon.width, "width {w} out of bounds for {mode} on {mon:?}");
                assert!(h > 0 && h <= mon.height, "height {h} out of bounds for {mode} on {mon:?}");
                assert!(x >= mon.x && x + w <= mon.x + mon.width, "x {x}..{} out of bounds for {mode}", x + w);
                assert!(y >= mon.y && y + h <= mon.y + mon.height, "y {y}..{} out of bounds for {mode}", y + h);
            }
        }
    }

    #[test]
    fn pin_placement_avoids_overlay_and_existing_pins_for_multi_image_batch() {
        let work = (0, 0, 1920, 1040);
        let qa_rect = (1600, 520, 300, 500);
        let (pw, ph) = (240, 160);
        let mut placed: Vec<(i32, i32, i32, i32)> = Vec::new();

        for i in 0..5 {
            let (px, py) = compute_non_overlapping_pin_pos(
                work,
                pw,
                ph,
                1.0,
                Some(qa_rect),
                &placed,
                Some((i as f64) * 90.0),
                placed.len(),
            );
            assert!(px >= 12 && px + pw <= 1908, "pin {i} x={px} out of bounds");
            assert!(py >= 12 && py + ph <= 1028, "pin {i} y={py} out of bounds");
            // Must not overlap full outer overlay rect (transparent Win32 window eats mouse events)
            assert!(
                !rects_overlap(px, py, pw, ph, qa_rect.0, qa_rect.1, qa_rect.2, qa_rect.3, 0),
                "pin {i} ({px},{py}) overlaps outer overlay {qa_rect:?}"
            );
            for (j, &(ex, ey, ew, eh)) in placed.iter().enumerate() {
                assert!(
                    !rects_overlap(px, py, pw, ph, ex, ey, ew, eh, 4),
                    "pin {i} ({px},{py}) overlaps pin {j} ({ex},{ey})"
                );
            }
            placed.push((px, py, pw, ph));
        }
    }

    #[test]
    fn pin_placement_cramped_and_hidpi_never_overlaps_qa_outer_rect() {
        let work = (1920, 0, 1920, 1040);
        let qa_rect = (3360, 320, 460, 700);
        let (pw, ph) = (360, 240);
        let mut placed: Vec<(i32, i32, i32, i32)> = Vec::new();

        for i in 0..10 {
            let (px, py) = compute_non_overlapping_pin_pos(
                work,
                pw,
                ph,
                1.5,
                Some(qa_rect),
                &placed,
                None,
                placed.len(),
            );
            assert!(px >= work.0 + 12 && px + pw <= work.0 + work.2 - 12);
            assert!(py >= work.1 + 12 && py + ph <= work.1 + work.3 - 12);
            assert!(
                !rects_overlap(px, py, pw, ph, qa_rect.0, qa_rect.1, qa_rect.2, qa_rect.3, 0),
                "cramped hidpi pin {i} ({px},{py}) overlaps outer overlay {qa_rect:?}"
            );
            placed.push((px, py, pw, ph));
        }
    }
}
