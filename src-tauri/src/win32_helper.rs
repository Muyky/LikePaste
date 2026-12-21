use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicIsize, Ordering};
use std::sync::{LazyLock, Mutex};
use sha2::{Digest, Sha256};

static LAST_FOREGROUND_HWND: AtomicIsize = AtomicIsize::new(0);
static APP_ICON_CACHE: LazyLock<Mutex<HashMap<String, (Option<String>, String)>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Debug, Clone)]
pub struct ForegroundAppInfo {
    pub app_name: String,
    pub process_exe: String,
    pub accent_color: String,
    pub icon_path: Option<String>,
}

#[derive(Debug, Clone, Copy)]
pub struct MonitorRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub scale_factor: f64,
}

pub fn app_accent_color(process_exe: &str) -> String {
    let lower = process_exe.to_lowercase();
    if lower.contains("code") || lower.contains("cursor") || lower.contains("windsurf") {
        "#007ACC".to_string()
    } else if lower.contains("chrome") {
        "#EA4335".to_string()
    } else if lower.contains("msedge") {
        "#0078D7".to_string()
    } else if lower.contains("firefox") {
        "#FF7139".to_string()
    } else if lower.contains("figma") {
        "#A259FF".to_string()
    } else if lower.contains("wechat") || lower.contains("weixin") {
        "#07C160".to_string()
    } else if lower.contains("feishu") || lower.contains("lark") {
        "#3370FF".to_string()
    } else if lower.contains("notion") || lower.contains("obsidian") {
        "#6366F1".to_string()
    } else if lower.contains("terminal") || lower.contains("powershell") || lower.contains("cmd") || lower.contains("wezterm") {
        "#10B981".to_string()
    } else if lower.contains("explorer") {
        "#F59E0B".to_string()
    } else {
        "#64748B".to_string()
    }
}

pub fn normalize_win32_path(raw: &str) -> String {
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        raw.to_string()
    }
}

pub fn build_dropfiles_bytes(paths: &[String]) -> Vec<u8> {
    // Win32 DROPFILES header: pFiles (u32=20), pt.x (i32=0), pt.y (i32=0), fNC (i32=0), fWide (i32=1)
    let mut buf = Vec::with_capacity(20 + paths.iter().map(|p| p.len() * 2 + 2).sum::<usize>() + 2);
    buf.extend_from_slice(&20u32.to_le_bytes());
    buf.extend_from_slice(&0i32.to_le_bytes());
    buf.extend_from_slice(&0i32.to_le_bytes());
    buf.extend_from_slice(&0i32.to_le_bytes());
    buf.extend_from_slice(&1i32.to_le_bytes());
    for raw in paths {
        let clean = normalize_win32_path(raw);
        for unit in clean.encode_utf16() {
            buf.extend_from_slice(&unit.to_le_bytes());
        }
        buf.extend_from_slice(&0u16.to_le_bytes());
    }
    buf.extend_from_slice(&0u16.to_le_bytes());
    buf
}

#[cfg(windows)]
pub mod platform {
    use super::*;
    use crate::models::RunningAppInfo;
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows::core::{w, PWSTR};
    use windows::Win32::Foundation::{
        CloseHandle, GetLastError, BOOL, ERROR_ACCESS_DENIED, ERROR_ALREADY_EXISTS, GlobalFree,
        HANDLE, HGLOBAL, HWND, LPARAM, POINT,
    };
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_CLOAK, DWMWA_COLOR_NONE,
        DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND, DWMWCP_ROUND, DWMWINDOWATTRIBUTE,
    };
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetMonitorInfoW,
        MonitorFromPoint, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData,
        GetClipboardFormatNameW, GetClipboardOwner, GetClipboardSequenceNumber,
        IsClipboardFormatAvailable, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
    };
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE};
    use windows::Win32::System::Ole::{CF_DIB, CF_UNICODETEXT};
    use windows::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
        HKEY, HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_SZ,
    };
    use windows::Win32::System::Threading::{
        AttachThreadInput, CreateEventW, CreateMutexW, GetCurrentProcess, GetCurrentProcessId,
        GetCurrentThreadId, OpenEventW, OpenProcess, OpenProcessToken, QueryFullProcessImageNameW,
        SetEvent, WaitForSingleObject, EVENT_MODIFY_STATE, INFINITE, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
    use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP,
        VK_CONTROL, VK_LMENU, VK_LSHIFT, VK_MENU, VK_RMENU, VK_RSHIFT, VK_SHIFT, VK_V,
    };
    use windows::Win32::UI::Shell::{DragQueryFileW, ExtractIconExW, ShellExecuteW, HDROP};
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, DestroyIcon, DrawIconEx, EnumWindows, GetClassNameW, GetCursorPos, GetForegroundWindow,
        GetWindowLongW, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
        IsWindowVisible, MessageBoxW, SetForegroundWindow, SetWindowLongW, ShowWindow, DI_NORMAL,
        GWL_EXSTYLE, HICON, IDYES, MB_ICONERROR, MB_ICONWARNING, MB_OK, MB_YESNO, SW_HIDE,
        SW_SHOWNOACTIVATE, SW_SHOWNORMAL, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
    };

    const CF_HDROP_ID: u32 = 15;
    const RUN_REG_PATH: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run\0";
    const RUN_VALUE_NAME: &str = "LikePaste\0";

    /// Makes a floating toast window 100% click-through and non-activating so it never steals focus.
    pub fn make_window_click_through_no_activate(hwnd_raw: isize) {
        unsafe {
            use windows::Win32::UI::WindowsAndMessaging::{
                SetWindowPos, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
                SWP_NOZORDER,
            };
            let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
            let ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
            let next = ex
                | (WS_EX_NOACTIVATE.0 as i32)
                | (WS_EX_TRANSPARENT.0 as i32)
                | (WS_EX_TOOLWINDOW.0 as i32);
            SetWindowLongW(hwnd, GWL_EXSTYLE, next);
            let _ = SetWindowPos(
                hwnd,
                None,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }

    /// Makes a floating Smart Action window non-activating (never steals focus) while remaining clickable.
    pub fn make_window_no_activate_clickable(hwnd_raw: isize) {
        unsafe {
            use windows::Win32::UI::WindowsAndMessaging::{
                SetWindowPos, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
                SWP_NOZORDER,
            };
            let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
            let ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
            let next = (ex | (WS_EX_NOACTIVATE.0 as i32) | (WS_EX_TOOLWINDOW.0 as i32))
                & !(WS_EX_TRANSPARENT.0 as i32);
            SetWindowLongW(hwnd, GWL_EXSTYLE, next);
            let _ = SetWindowPos(
                hwnd,
                None,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }

    /// Makes a reused overlay window focusable for keyboard navigation and outside-click blur dismissal.
    pub fn make_window_focusable_popup(hwnd_raw: isize) {
        unsafe {
            use windows::Win32::UI::WindowsAndMessaging::{
                SetWindowPos, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
                SWP_NOZORDER,
            };
            let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
            let ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
            let next = (ex | (WS_EX_TOOLWINDOW.0 as i32))
                & !(WS_EX_NOACTIVATE.0 as i32)
                & !(WS_EX_TRANSPARENT.0 as i32);
            SetWindowLongW(hwnd, GWL_EXSTYLE, next);
            let _ = SetWindowPos(
                hwnd,
                None,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }

    pub fn show_window_no_activate(hwnd_raw: isize) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        }
    }

    pub fn hide_window_direct(hwnd_raw: isize) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
            let _ = ShowWindow(hwnd, SW_HIDE);
        }
    }

    pub fn get_cursor_position() -> Option<(i32, i32)> {
        unsafe {
            let mut pt = POINT::default();
            if GetCursorPos(&mut pt).is_ok() {
                Some((pt.x, pt.y))
            } else {
                None
            }
        }
    }

    /// Removes Windows 11 DWM 1px white border artifacts on frameless transparent windows.
    /// Cloak/uncloak a window at the DWM compositor level so cross-DPI resize & WebView2
    /// first-frame rasterization happen completely invisibly (zero flash / zero stale frame).
    pub fn set_window_cloaked(hwnd_raw: isize, cloaked: bool) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
            let val: u32 = if cloaked { 1 } else { 0 };
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_CLOAK,
                &val as *const u32 as *const core::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }

    pub fn remove_window_border_artifacts(hwnd_raw: isize, round_corners: bool) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
            let border_none: u32 = DWMWA_COLOR_NONE;
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_BORDER_COLOR,
                &border_none as *const u32 as *const core::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
            let corner_pref = if round_corners {
                DWMWCP_ROUND.0 as u32
            } else {
                DWMWCP_DONOTROUND.0 as u32
            };
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &corner_pref as *const u32 as *const core::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }

    #[repr(C)]
    struct AccentPolicy {
        accent_state: u32,
        accent_flags: u32,
        gradient_color: u32,
        animation_id: u32,
    }

    #[repr(C)]
    struct WindowCompositionAttribData {
        attrib: u32,
        pv_data: *mut core::ffi::c_void,
        cb_data: usize,
    }

    type SetWindowCompositionAttributeFn =
        unsafe extern "system" fn(HWND, *mut WindowCompositionAttribData) -> BOOL;

    extern "system" {
        fn GetModuleHandleW(lp_module_name: *const u16) -> *mut core::ffi::c_void;
        fn GetProcAddress(
            h_module: *mut core::ffi::c_void,
            lp_proc_name: *const u8,
        ) -> *mut core::ffi::c_void;
    }

    unsafe fn set_window_accent(hwnd: HWND, policy: &mut AccentPolicy) {
        let user32: Vec<u16> = "user32.dll\0".encode_utf16().collect();
        let hmod = GetModuleHandleW(user32.as_ptr());
        if hmod.is_null() {
            return;
        }
        let proc = GetProcAddress(hmod, b"SetWindowCompositionAttribute\0".as_ptr());
        if proc.is_null() {
            return;
        }
        let func: SetWindowCompositionAttributeFn = std::mem::transmute(proc);
        let mut data = WindowCompositionAttribData {
            attrib: 19, // WCA_ACCENT_POLICY
            pv_data: policy as *mut AccentPolicy as *mut core::ffi::c_void,
            cb_data: std::mem::size_of::<AccentPolicy>(),
        };
        let _ = func(hwnd, &mut data);
    }

    /// Applies Win32 Acrylic via SetWindowCompositionAttribute so the frosted glass
    /// remains active even when the window loses focus (e.g. when QuickLook opens).
    pub fn apply_persistent_acrylic(hwnd_raw: isize, tint: (u8, u8, u8, u8), is_dark: bool) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
            // Sync DWMWA_USE_IMMERSIVE_DARK_MODE (20) so Win11 luminosity matches app theme
            let dark_val: u32 = if is_dark { 1 } else { 0 };
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWINDOWATTRIBUTE(20),
                &dark_val as *const u32 as *const core::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
            // Reset DWMWA_SYSTEMBACKDROP_TYPE (38) = DWMSBT_AUTO (0), NOT DISABLE (1),
            // so Win11 22H2+ does not suppress SWCA Acrylic blur
            let backdrop_auto: u32 = 0;
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWINDOWATTRIBUTE(38),
                &backdrop_auto as *const u32 as *const core::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
            let (r, g, b, a) = tint;
            let gradient_color = ((a.max(1) as u32) << 24)
                | ((b as u32) << 16)
                | ((g as u32) << 8)
                | (r as u32);
            let mut policy = AccentPolicy {
                accent_state: 4, // ACCENT_ENABLE_ACRYLICBLURBEHIND
                accent_flags: 0, // MUST be 0 for Acrylic (matches window-vibrancy 0.6)
                gradient_color,
                animation_id: 0,
            };
            set_window_accent(hwnd, &mut policy);
        }
    }

    /// Clears persistent Win32 Acrylic applied via SetWindowCompositionAttribute.
    pub fn clear_persistent_acrylic(hwnd_raw: isize, is_dark: bool) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
            let dark_val: u32 = if is_dark { 1 } else { 0 };
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWINDOWATTRIBUTE(20),
                &dark_val as *const u32 as *const core::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
            let backdrop_disable: u32 = 1; // DWMSBT_DISABLE
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWINDOWATTRIBUTE(38),
                &backdrop_disable as *const u32 as *const core::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
            let mut policy = AccentPolicy {
                accent_state: 0, // ACCENT_DISABLED
                accent_flags: 0,
                gradient_color: 0,
                animation_id: 0,
            };
            set_window_accent(hwnd, &mut policy);
        }
    }

    /// Reads Windows HKCU AppsUseLightTheme DWORD; returns true when OS is in dark mode.
    pub fn is_windows_dark_theme() -> bool {
        unsafe {
            let subkey: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\0"
                .encode_utf16()
                .collect();
            let val_name: Vec<u16> = "AppsUseLightTheme\0".encode_utf16().collect();
            let mut hkey = HKEY::default();
            if RegOpenKeyExW(
                HKEY_CURRENT_USER,
                windows::core::PCWSTR(subkey.as_ptr()),
                0,
                KEY_READ,
                &mut hkey,
            )
            .is_err()
            {
                return false;
            }
            let mut data: u32 = 1;
            let mut data_len: u32 = std::mem::size_of::<u32>() as u32;
            let res = RegQueryValueExW(
                hkey,
                windows::core::PCWSTR(val_name.as_ptr()),
                None,
                None,
                Some(&mut data as *mut u32 as *mut u8),
                Some(&mut data_len),
            );
            let _ = RegCloseKey(hkey);
            res.is_ok() && data == 0
        }
    }

    /// Clips a window to a full-pill rounded rectangle matching its physical pixel bounds.
    pub fn apply_window_pill_region(hwnd_raw: isize, width: i32, height: i32) {
        if width <= 0 || height <= 0 {
            return;
        }
        unsafe {
            use windows::Win32::Graphics::Gdi::{CreateRoundRectRgn, SetWindowRgn};
            let hrgn = CreateRoundRectRgn(0, 0, width + 1, height + 1, height, height);
            if !hrgn.is_invalid() {
                let res = SetWindowRgn(HWND(hwnd_raw as *mut _), hrgn, true);
                if res == 0 {
                    let _ = DeleteObject(hrgn);
                }
            }
        }
    }

    /// Clears any custom window region, restoring the default rectangular/DWM frame.
    pub fn clear_window_pill_region(hwnd_raw: isize) {
        unsafe {
            use windows::Win32::Graphics::Gdi::{SetWindowRgn, HRGN};
            let _ = SetWindowRgn(HWND(hwnd_raw as *mut _), HRGN::default(), true);
        }
    }

    pub fn list_system_fonts() -> Vec<String> {
        use std::collections::HashSet;
        use windows::Win32::Graphics::Gdi::{
            EnumFontFamiliesExW, GetDC, ReleaseDC, DEFAULT_CHARSET, LOGFONTW, TEXTMETRICW,
        };

        unsafe extern "system" fn enum_font_proc(
            lpelfe: *const LOGFONTW,
            _lpntme: *const TEXTMETRICW,
            _font_type: u32,
            lparam: LPARAM,
        ) -> i32 {
            if lpelfe.is_null() || lparam.0 == 0 {
                return 1;
            }
            let set = &mut *(lparam.0 as *mut HashSet<String>);
            let face = &(*lpelfe).lfFaceName;
            let len = face.iter().position(|&c| c == 0).unwrap_or(face.len());
            if len == 0 {
                return 1;
            }
            let name = String::from_utf16_lossy(&face[..len]).trim().to_string();
            if !name.is_empty() && !name.starts_with('@') {
                set.insert(name);
            }
            1
        }

        let mut names: HashSet<String> = HashSet::new();
        unsafe {
            let hdc = GetDC(HWND::default());
            if !hdc.is_invalid() {
                let mut lf = LOGFONTW::default();
                lf.lfCharSet = DEFAULT_CHARSET;
                let _ = EnumFontFamiliesExW(
                    hdc,
                    &lf,
                    Some(enum_font_proc),
                    LPARAM(&mut names as *mut HashSet<String> as isize),
                    0,
                );
                let _ = ReleaseDC(HWND::default(), hdc);
            }
        }
        let mut sorted: Vec<String> = names.into_iter().collect();
        sorted.sort_by_key(|a| a.to_lowercase());
        sorted
    }

    pub fn is_launch_at_startup_enabled() -> bool {
        unsafe {
            let subkey: Vec<u16> = RUN_REG_PATH.encode_utf16().collect();
            let val_name: Vec<u16> = RUN_VALUE_NAME.encode_utf16().collect();
            let mut hkey = HKEY::default();
            if RegOpenKeyExW(
                HKEY_CURRENT_USER,
                windows::core::PCWSTR(subkey.as_ptr()),
                0,
                KEY_READ,
                &mut hkey,
            )
            .is_err()
            {
                return false;
            }
            let exists = RegQueryValueExW(
                hkey,
                windows::core::PCWSTR(val_name.as_ptr()),
                None,
                None,
                None,
                None,
            )
            .is_ok();
            let _ = RegCloseKey(hkey);
            exists
        }
    }

    pub fn set_launch_at_startup(enabled: bool) -> Result<(), String> {
        unsafe {
            let subkey: Vec<u16> = RUN_REG_PATH.encode_utf16().collect();
            let val_name: Vec<u16> = RUN_VALUE_NAME.encode_utf16().collect();
            let mut hkey = HKEY::default();
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                windows::core::PCWSTR(subkey.as_ptr()),
                0,
                KEY_WRITE,
                &mut hkey,
            )
            .ok()
            .map_err(|e| format!("Failed to open HKCU Run key: {e}"))?;

            let res = if enabled {
                let exe_path = std::env::current_exe().map_err(|e| e.to_string())?;
                let quoted = format!("\"{}\"\0", exe_path.to_string_lossy());
                let utf16: Vec<u16> = quoted.encode_utf16().collect();
                let bytes = std::slice::from_raw_parts(
                    utf16.as_ptr() as *const u8,
                    utf16.len() * std::mem::size_of::<u16>(),
                );
                RegSetValueExW(
                    hkey,
                    windows::core::PCWSTR(val_name.as_ptr()),
                    0,
                    REG_SZ,
                    Some(bytes),
                )
                .ok()
                .map_err(|e| format!("Failed to set autostart registry value: {e}"))
            } else {
                let _ = RegDeleteValueW(hkey, windows::core::PCWSTR(val_name.as_ptr()));
                Ok(())
            };
            let _ = RegCloseKey(hkey);
            res
        }
    }

    pub fn capture_foreground_hwnd() {
        unsafe {
            let hwnd = GetForegroundWindow();
            if !hwnd.0.is_null() {
                let mut pid: u32 = 0;
                GetWindowThreadProcessId(hwnd, Some(&mut pid));
                if pid != 0 && pid != GetCurrentProcessId() {
                    LAST_FOREGROUND_HWND.store(hwnd.0 as isize, Ordering::SeqCst);
                }
            }
        }
    }

    fn rgb_to_hsl(r: f32, g: f32, b: f32) -> (f32, f32, f32) {
        let max = r.max(g).max(b);
        let min = r.min(g).min(b);
        let l = (max + min) * 0.5;
        let d = max - min;
        if d < 1e-5 {
            return (0.0, 0.0, l);
        }
        let s = if l > 0.5 { d / (2.0 - max - min) } else { d / (max + min) };
        let h = if (max - r).abs() < 1e-5 {
            ((g - b) / d + if g < b { 6.0 } else { 0.0 }) / 6.0
        } else if (max - g).abs() < 1e-5 {
            ((b - r) / d + 2.0) / 6.0
        } else {
            ((r - g) / d + 4.0) / 6.0
        };
        (h, s, l)
    }

    fn hsl_to_rgb(h: f32, s: f32, l: f32) -> (u8, u8, u8) {
        if s < 1e-5 {
            let v = (l * 255.0).round().clamp(0.0, 255.0) as u8;
            return (v, v, v);
        }
        let q = if l < 0.5 { l * (1.0 + s) } else { l + s - l * s };
        let p = 2.0 * l - q;
        let hue2rgb = |mut t: f32| -> f32 {
            if t < 0.0 { t += 1.0; }
            if t > 1.0 { t -= 1.0; }
            if t < 1.0 / 6.0 { return p + (q - p) * 6.0 * t; }
            if t < 0.5 { return q; }
            if t < 2.0 / 3.0 { return p + (q - p) * (2.0 / 3.0 - t) * 6.0; }
            p
        };
        (
            (hue2rgb(h + 1.0 / 3.0) * 255.0).round().clamp(0.0, 255.0) as u8,
            (hue2rgb(h) * 255.0).round().clamp(0.0, 255.0) as u8,
            (hue2rgb(h - 1.0 / 3.0) * 255.0).round().clamp(0.0, 255.0) as u8,
        )
    }

    fn extract_dominant_color(rgba: &[u8]) -> Option<String> {
        // 12 hue buckets weighted by saturation & alpha so brand colors stand out
        let mut buckets = [(0.0f32, 0.0f32, 0.0f32, 0.0f32); 12];
        for px in rgba.chunks_exact(4) {
            let a = px[3] as f32 / 255.0;
            if a < 0.45 {
                continue;
            }
            let r = px[0] as f32 / 255.0;
            let g = px[1] as f32 / 255.0;
            let b = px[2] as f32 / 255.0;
            let (h, s, l) = rgb_to_hsl(r, g, b);
            // Skip near-white, near-black, and dull grayscale pixels
            if s < 0.22 || l < 0.12 || l > 0.88 {
                continue;
            }
            let idx = ((h * 12.0).floor() as usize).min(11);
            let weight = a * (0.4 + s * 1.6);
            buckets[idx].0 += r * weight;
            buckets[idx].1 += g * weight;
            buckets[idx].2 += b * weight;
            buckets[idx].3 += weight;
        }

        let best = buckets
            .iter()
            .max_by(|a, b| a.3.partial_cmp(&b.3).unwrap_or(std::cmp::Ordering::Equal))?;
        if best.3 < 2.0 {
            return None;
        }
        let r = best.0 / best.3;
        let g = best.1 / best.3;
        let b = best.2 / best.3;
        let (h, s, l) = rgb_to_hsl(r, g, b);
        // Clamp lightness into [0.34, 0.50] so white card header text always has crisp contrast
        let norm_s = s.clamp(0.45, 0.86);
        let norm_l = l.clamp(0.34, 0.50);
        let (rr, gg, bb) = hsl_to_rgb(h, norm_s, norm_l);
        Some(format!("#{:02X}{:02X}{:02X}", rr, gg, bb))
    }

    fn extract_exe_icon_and_color(exe_path: &str, icons_dir: &Path) -> Option<(String, Option<String>)> {
        unsafe {
            let wide: Vec<u16> = exe_path.encode_utf16().chain(std::iter::once(0)).collect();
            let mut large_icon = HICON::default();
            let count = ExtractIconExW(
                windows::core::PCWSTR(wide.as_ptr()),
                0,
                Some(&mut large_icon),
                None,
                1,
            );
            if count == 0 || large_icon.0.is_null() {
                return None;
            }

            let size = 32i32;
            let hdc = CreateCompatibleDC(None);
            let bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: size,
                    biHeight: -size, // top-down DIB
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };

            let mut bits: *mut core::ffi::c_void = std::ptr::null_mut();
            let hbm = CreateDIBSection(hdc, &bmi, DIB_RGB_COLORS, &mut bits, None, 0).ok();
            let result = if let Some(hbm) = hbm {
                if !bits.is_null() {
                    let old = SelectObject(hdc, hbm);
                    std::ptr::write_bytes(bits as *mut u8, 0, (size * size * 4) as usize);
                    let _ = DrawIconEx(hdc, 0, 0, large_icon, size, size, 0, None, DI_NORMAL);
                    let bgra = std::slice::from_raw_parts(bits as *const u8, (size * size * 4) as usize);
                    let mut rgba = vec![0u8; (size * size * 4) as usize];
                    for i in (0..rgba.len()).step_by(4) {
                        rgba[i] = bgra[i + 2];
                        rgba[i + 1] = bgra[i + 1];
                        rgba[i + 2] = bgra[i];
                        rgba[i + 3] = bgra[i + 3];
                    }
                    SelectObject(hdc, old);
                    let _ = DeleteObject(hbm);

                    let dom_color = extract_dominant_color(&rgba);
                    let mut hasher = Sha256::new();
                    hasher.update(exe_path.to_lowercase().as_bytes());
                    let hash = hex::encode(hasher.finalize());
                    let file_path = icons_dir.join(format!("app_{}.png", &hash[..16]));
                    if !file_path.exists() {
                        if let Some(img) = image::RgbaImage::from_raw(size as u32, size as u32, rgba) {
                            let _ = img.save_with_format(&file_path, image::ImageFormat::Png);
                        }
                    }
                    if file_path.exists() {
                        Some((file_path.to_string_lossy().to_string(), dom_color))
                    } else {
                        None
                    }
                } else {
                    let _ = DeleteObject(hbm);
                    None
                }
            } else {
                None
            };

            let _ = DeleteDC(hdc);
            let _ = DestroyIcon(large_icon);
            result
        }
    }

    pub fn get_clipboard_sequence_number() -> u32 {
        unsafe { GetClipboardSequenceNumber() }
    }

    /// Resolves the app that placed the current data on the clipboard.
    /// Prefers Win32 GetClipboardOwner() so switching to another window after copying
    /// never misattributes the source app; falls back to GetForegroundWindow() when owner is null.
    pub fn get_clipboard_source_app_info(icons_dir: &Path) -> ForegroundAppInfo {
        unsafe {
            let owner = GetClipboardOwner().unwrap_or_default();
            let hwnd = if !owner.0.is_null() {
                owner
            } else {
                GetForegroundWindow()
            };
            if hwnd.0.is_null() {
                return ForegroundAppInfo {
                    app_name: "Windows".to_string(),
                    process_exe: "windows.exe".to_string(),
                    accent_color: "#64748B".to_string(),
                    icon_path: None,
                };
            }
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let mut exe_name = "Unknown".to_string();
            let mut full_path: Option<String> = None;
            if pid != 0 {
                if let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                    let mut buf = vec![0u16; 512];
                    let mut size = buf.len() as u32;
                    if QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut size).is_ok() {
                        let path = OsString::from_wide(&buf[..size as usize]).to_string_lossy().to_string();
                        if let Some(name) = Path::new(&path).file_name().and_then(|s| s.to_str()) {
                            exe_name = name.to_string();
                        }
                        full_path = Some(path);
                    }
                    let _ = windows::Win32::Foundation::CloseHandle(handle);
                }
            }
            let display_name = exe_name
                .trim_end_matches(".exe")
                .trim_end_matches(".EXE")
                .to_string();

            let (icon_path, accent_color) = if let Some(ref p) = full_path {
                let cache_key = p.to_lowercase();
                if let Some(cached) = APP_ICON_CACHE.lock().ok().and_then(|c| c.get(&cache_key).cloned()) {
                    cached
                } else {
                    let extracted = extract_exe_icon_and_color(p, icons_dir);
                    let fallback = app_accent_color(&exe_name);
                    let entry = match extracted {
                        Some((icon_file, Some(dom_hex))) => (Some(icon_file), dom_hex),
                        Some((icon_file, None)) => (Some(icon_file), fallback),
                        None => (None, fallback),
                    };
                    if let Ok(mut cache) = APP_ICON_CACHE.lock() {
                        if cache.len() >= 64 {
                            cache.clear();
                        }
                        cache.insert(cache_key, entry.clone());
                    }
                    entry
                }
            } else {
                (None, app_accent_color(&exe_name))
            };

            ForegroundAppInfo {
                app_name: if display_name.is_empty() { "Windows".to_string() } else { display_name },
                process_exe: exe_name,
                accent_color,
                icon_path,
            }
        }
    }

    /// Lists currently running visible desktop applications (deduplicated by exe name)
    /// with their extracted icons so users can one-click block/ignore any app.
    pub fn list_running_apps(icons_dir: &Path) -> Vec<RunningAppInfo> {
        unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
            let entries = &mut *(lparam.0 as *mut Vec<(HWND, String)>);
            if IsWindowVisible(hwnd).as_bool() {
                let len = GetWindowTextLengthW(hwnd);
                if len > 0 {
                    let mut buf = vec![0u16; (len + 1) as usize];
                    let copied = GetWindowTextW(hwnd, &mut buf);
                    if copied > 0 {
                        let title = OsString::from_wide(&buf[..copied as usize])
                            .to_string_lossy()
                            .trim()
                            .to_string();
                        if !title.is_empty() {
                            entries.push((hwnd, title));
                        }
                    }
                }
            }
            BOOL(1)
        }

        let mut windows_found: Vec<(HWND, String)> = Vec::new();
        unsafe {
            let _ = EnumWindows(
                Some(enum_proc),
                LPARAM(&mut windows_found as *mut Vec<(HWND, String)> as isize),
            );
        }

        let self_pid = unsafe { GetCurrentProcessId() };
        let mut seen = std::collections::HashSet::<String>::new();
        let mut result: Vec<RunningAppInfo> = Vec::new();

        for (hwnd, title) in windows_found {
            unsafe {
                let mut pid: u32 = 0;
                GetWindowThreadProcessId(hwnd, Some(&mut pid));
                if pid == 0 || pid == self_pid {
                    continue;
                }
                let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
                    continue;
                };
                let mut buf = vec![0u16; 512];
                let mut size = buf.len() as u32;
                let full_path = if QueryFullProcessImageNameW(
                    handle,
                    PROCESS_NAME_WIN32,
                    PWSTR(buf.as_mut_ptr()),
                    &mut size,
                )
                .is_ok()
                {
                    Some(
                        OsString::from_wide(&buf[..size as usize])
                            .to_string_lossy()
                            .to_string(),
                    )
                } else {
                    None
                };
                let _ = windows::Win32::Foundation::CloseHandle(handle);

                let Some(path) = full_path else {
                    continue;
                };
                let Some(exe_name) = Path::new(&path).file_name().and_then(|s| s.to_str()) else {
                    continue;
                };
                let exe_lower = exe_name.to_lowercase();
                if matches!(
                    exe_lower.as_str(),
                    "applicationframehost.exe"
                        | "textinputhost.exe"
                        | "systemsettings.exe"
                        | "shellexperiencehost.exe"
                        | "searchhost.exe"
                ) {
                    continue;
                }
                if !seen.insert(exe_lower.clone()) {
                    continue;
                }

                let cache_key = path.to_lowercase();
                let icon_path = if let Some(cached) =
                    APP_ICON_CACHE.lock().ok().and_then(|c| c.get(&cache_key).cloned())
                {
                    cached.0
                } else {
                    let extracted = extract_exe_icon_and_color(&path, icons_dir);
                    let fallback = app_accent_color(exe_name);
                    let entry = match extracted {
                        Some((icon_file, Some(dom_hex))) => (Some(icon_file), dom_hex),
                        Some((icon_file, None)) => (Some(icon_file), fallback),
                        None => (None, fallback),
                    };
                    if let Ok(mut cache) = APP_ICON_CACHE.lock() {
                        if cache.len() >= 64 {
                            cache.clear();
                        }
                        cache.insert(cache_key, entry.clone());
                    }
                    entry.0
                };

                let app_name = exe_name
                    .trim_end_matches(".exe")
                    .trim_end_matches(".EXE")
                    .to_string();

                result.push(RunningAppInfo {
                    app_name,
                    process_exe: exe_name.to_string(),
                    window_title: title,
                    icon_path,
                });
            }
        }

        result.sort_by(|a, b| a.app_name.to_lowercase().cmp(&b.app_name.to_lowercase()));
        result
    }

    pub fn set_window_bounds_atomic_z(
        hwnd_raw: isize,
        x: i32,
        y: i32,
        w: i32,
        h: i32,
        topmost: bool,
    ) {
        unsafe {
            use windows::Win32::Graphics::Gdi::{MonitorFromWindow, MONITOR_DEFAULTTONEAREST};
            use windows::Win32::UI::WindowsAndMessaging::{
                SetWindowPos, HWND_NOTOPMOST, HWND_TOPMOST, SWP_FRAMECHANGED, SWP_NOACTIVATE,
                SWP_NOOWNERZORDER,
            };
            let hwnd = HWND(hwnd_raw as *mut std::ffi::c_void);
            let z_after = if topmost { HWND_TOPMOST } else { HWND_NOTOPMOST };
            let cur_mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
            let dst_mon = MonitorFromPoint(
                POINT {
                    x: x + w / 2,
                    y: y + h / 2,
                },
                MONITOR_DEFAULTTONEAREST,
            );
            let _ = SetWindowPos(
                hwnd,
                z_after,
                x,
                y,
                w,
                h,
                SWP_NOACTIVATE | SWP_NOOWNERZORDER,
            );
            if cur_mon != dst_mon {
                let _ = SetWindowPos(
                    hwnd,
                    z_after,
                    x,
                    y,
                    w,
                    h,
                    SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_FRAMECHANGED,
                );
            }
        }
    }

    pub fn set_window_bounds_atomic(hwnd_raw: isize, x: i32, y: i32, w: i32, h: i32) {
        set_window_bounds_atomic_z(hwnd_raw, x, y, w, h, true);
    }

    /// Ultra-lightweight pure-geometry resize/move without Z-order churn, monitor probing, or old-bits copy.
    /// Used for 60fps smooth wheel zooming of pinned image windows.
    pub fn set_window_bounds_fast(hwnd_raw: isize, x: i32, y: i32, w: i32, h: i32) {
        unsafe {
            use windows::Win32::UI::WindowsAndMessaging::{
                SetWindowPos, SWP_NOACTIVATE, SWP_NOCOPYBITS, SWP_NOOWNERZORDER, SWP_NOZORDER,
            };
            let hwnd = HWND(hwnd_raw as *mut std::ffi::c_void);
            let _ = SetWindowPos(
                hwnd,
                HWND::default(),
                x,
                y,
                w,
                h,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOCOPYBITS,
            );
        }
    }

    /// Returns true if a third-party foreground window covers its entire monitor (games, fullscreen video, PPT slideshow).
    pub fn is_foreground_fullscreen() -> bool {
        unsafe {
            use windows::Win32::Foundation::RECT;
            use windows::Win32::Graphics::Gdi::{
                GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
            };
            use windows::Win32::UI::WindowsAndMessaging::{
                GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId,
            };
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() {
                return false;
            }
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == 0 || pid == std::process::id() {
                return false;
            }
            let mut cls_buf = [0u16; 64];
            let cls_len = GetClassNameW(hwnd, &mut cls_buf) as usize;
            let cls = String::from_utf16_lossy(&cls_buf[..cls_len]);
            if matches!(
                cls.as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
            ) {
                return false;
            }
            let mut wr = RECT::default();
            if GetWindowRect(hwnd, &mut wr).is_err() {
                return false;
            }
            let mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
            let mut mi = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if !GetMonitorInfoW(mon, &mut mi).as_bool() {
                return false;
            }
            let mr = mi.rcMonitor;
            wr.left <= mr.left + 2
                && wr.top <= mr.top + 2
                && wr.right >= mr.right - 2
                && wr.bottom >= mr.bottom - 2
        }
    }

    /// Starts a native Windows OLE/Shell file drag-and-drop (CF_HDROP) so the user can drag
    /// a clipboard image directly into WeChat, Word, PowerPoint, browsers, or Explorer.
    pub fn start_native_file_drag(file_path: &Path) -> Result<(), String> {
        use windows::core::PCWSTR;
        use windows::Win32::System::Com::IDataObject;
        use windows::Win32::System::Ole::{OleInitialize, OleUninitialize, DROPEFFECT_COPY};
        use windows::Win32::UI::Shell::{
            ILFree, IShellFolder, SHBindToParent, SHDoDragDrop, SHParseDisplayName,
        };

        if !file_path.exists() {
            return Err("图片文件不存在".to_string());
        }
        let abs = std::fs::canonicalize(file_path).unwrap_or_else(|_| file_path.to_path_buf());
        let raw = abs.to_string_lossy();
        let clean = raw.strip_prefix(r"\\?\").unwrap_or(&raw);
        let wide: Vec<u16> = clean.encode_utf16().chain(std::iter::once(0)).collect();

        unsafe {
            let ole_ok = OleInitialize(None).is_ok();
            let mut pidl = std::ptr::null_mut();
            let parse_res = SHParseDisplayName(
                PCWSTR(wide.as_ptr()),
                None,
                &mut pidl,
                0,
                None,
            );
            if let Err(e) = parse_res {
                if ole_ok {
                    OleUninitialize();
                }
                return Err(format!("无法解析文件路径: {e}"));
            }

            let mut child_pidl: *mut windows::Win32::UI::Shell::Common::ITEMIDLIST =
                std::ptr::null_mut();
            let folder_res: Result<IShellFolder, _> =
                SHBindToParent(pidl, Some(&mut child_pidl));
            let drag_res = match folder_res {
                Ok(folder) => {
                    let children = [child_pidl as *const windows::Win32::UI::Shell::Common::ITEMIDLIST];
                    match folder.GetUIObjectOf::<_, IDataObject>(HWND::default(), &children, None) {
                        Ok(data_obj) => {
                            let _ = SHDoDragDrop(
                                HWND::default(),
                                &data_obj,
                                None,
                                DROPEFFECT_COPY,
                            );
                            Ok(())
                        }
                        Err(e) => Err(format!("创建拖拽对象失败: {e}")),
                    }
                }
                Err(e) => Err(format!("绑定父目录失败: {e}")),
            };

            ILFree(Some(pidl));
            if ole_ok {
                OleUninitialize();
            }
            drag_res
        }
    }

    /// Writes one or more local file paths to the Windows clipboard as CF_HDROP
    /// so Ctrl+V / paste inserts actual files into Explorer, WeChat, Word, etc.
    pub fn write_clipboard_files(paths: &[std::path::PathBuf]) -> Result<(), String> {
        let clean_paths: Vec<String> = paths
            .iter()
            .filter(|p| p.exists())
            .map(|p| {
                let abs = std::fs::canonicalize(p).unwrap_or_else(|_| p.clone());
                let raw = abs.to_string_lossy();
                raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_string()
            })
            .collect();
        if clean_paths.is_empty() {
            return Err("没有可用的本地文件".to_string());
        }
        let drop_bytes = super::build_dropfiles_bytes(&clean_paths);
        let effect_bytes = 1u32.to_le_bytes(); // DROPEFFECT_COPY

        unsafe {
            let hdrop_global = alloc_hglobal_bytes(&drop_bytes)?;
            let effect_global = match alloc_hglobal_bytes(&effect_bytes) {
                Ok(h) => h,
                Err(e) => {
                    let _ = GlobalFree(hdrop_global);
                    return Err(e);
                }
            };
            let _guard = match open_clipboard_guard() {
                Ok(g) => g,
                Err(e) => {
                    let _ = GlobalFree(hdrop_global);
                    let _ = GlobalFree(effect_global);
                    return Err(e);
                }
            };
            let _ = EmptyClipboard();
            if SetClipboardData(CF_HDROP_ID, HANDLE(hdrop_global.0)).is_err() {
                let _ = GlobalFree(hdrop_global);
                let _ = GlobalFree(effect_global);
                return Err("SetClipboardData(CF_HDROP) failed".to_string());
            }
            let fmt_name: Vec<u16> = "Preferred DropEffect\0".encode_utf16().collect();
            let fmt_effect = RegisterClipboardFormatW(windows::core::PCWSTR(fmt_name.as_ptr()));
            if fmt_effect != 0 {
                if SetClipboardData(fmt_effect, HANDLE(effect_global.0)).is_err() {
                    let _ = GlobalFree(effect_global);
                }
            } else {
                let _ = GlobalFree(effect_global);
            }
            Ok(())
        }
    }

    /// Starts a native Windows OLE/Shell multi-file drag-and-drop (CF_HDROP).
    pub fn start_native_files_drag(file_paths: &[std::path::PathBuf]) -> Result<(), String> {
        use windows::core::PCWSTR;
        use windows::Win32::System::Com::IDataObject;
        use windows::Win32::System::Ole::{OleInitialize, OleUninitialize, DROPEFFECT_COPY};
        use windows::Win32::UI::Shell::Common::ITEMIDLIST;
        use windows::Win32::UI::Shell::{
            ILFindLastID, ILFree, IShellFolder, SHBindToParent, SHDoDragDrop, SHParseDisplayName,
        };

        let existing: Vec<std::path::PathBuf> = file_paths
            .iter()
            .filter(|p| p.exists())
            .map(|p| std::fs::canonicalize(p).unwrap_or_else(|_| p.clone()))
            .collect();
        if existing.is_empty() {
            return Err("文件不存在".to_string());
        }
        if existing.len() == 1 {
            return start_native_file_drag(&existing[0]);
        }

        let target_parent = existing[0].parent().map(|p| p.to_path_buf());
        let same_dir: Vec<std::path::PathBuf> = existing
            .iter()
            .filter(|p| p.parent().map(|par| par.to_path_buf()) == target_parent)
            .cloned()
            .collect();
        if same_dir.len() <= 1 {
            return start_native_file_drag(&existing[0]);
        }

        unsafe {
            let ole_ok = OleInitialize(None).is_ok();
            let mut pidls: Vec<*mut ITEMIDLIST> = Vec::with_capacity(same_dir.len());
            for path in &same_dir {
                let raw = path.to_string_lossy();
                let clean = raw.strip_prefix(r"\\?\").unwrap_or(&raw);
                let wide: Vec<u16> = clean.encode_utf16().chain(std::iter::once(0)).collect();
                let mut pidl = std::ptr::null_mut();
                if SHParseDisplayName(PCWSTR(wide.as_ptr()), None, &mut pidl, 0, None).is_ok()
                    && !pidl.is_null()
                {
                    pidls.push(pidl);
                }
            }

            let drag_res = if pidls.is_empty() {
                Err("无法解析文件路径".to_string())
            } else {
                let mut first_child: *mut ITEMIDLIST = std::ptr::null_mut();
                let folder_res: Result<IShellFolder, _> =
                    SHBindToParent(pidls[0], Some(&mut first_child));
                match folder_res {
                    Ok(folder) => {
                        let children: Vec<*const ITEMIDLIST> = pidls
                            .iter()
                            .enumerate()
                            .map(|(i, p)| {
                                if i == 0 && !first_child.is_null() {
                                    first_child as *const ITEMIDLIST
                                } else {
                                    ILFindLastID(*p) as *const ITEMIDLIST
                                }
                            })
                            .collect();
                        match folder.GetUIObjectOf::<_, IDataObject>(
                            HWND::default(),
                            &children,
                            None,
                        ) {
                            Ok(data_obj) => {
                                let _ = SHDoDragDrop(
                                    HWND::default(),
                                    &data_obj,
                                    None,
                                    DROPEFFECT_COPY,
                                );
                                Ok(())
                            }
                            Err(e) => Err(format!("创建多文件拖拽对象失败: {e}")),
                        }
                    }
                    Err(e) => Err(format!("绑定父目录失败: {e}")),
                }
            };

            for pidl in pidls {
                ILFree(Some(pidl));
            }
            if ole_ok {
                OleUninitialize();
            }
            drag_res
        }
    }

    pub fn get_monitor_work_area_at_point(x: i32, y: i32) -> Option<MonitorRect> {
        unsafe {
            let pt = POINT { x, y };
            let hmon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if GetMonitorInfoW(hmon, &mut info).as_bool() {
                let rc = info.rcWork;
                let mut dpi_x: u32 = 96;
                let mut dpi_y: u32 = 96;
                let scale_factor = if GetDpiForMonitor(hmon, MDT_EFFECTIVE_DPI, &mut dpi_x, &mut dpi_y).is_ok() && dpi_x > 0 {
                    dpi_x as f64 / 96.0
                } else {
                    1.0
                };
                return Some(MonitorRect {
                    x: rc.left,
                    y: rc.top,
                    width: rc.right - rc.left,
                    height: rc.bottom - rc.top,
                    scale_factor,
                });
            }
            None
        }
    }

    pub fn get_cursor_monitor_work_area() -> Option<MonitorRect> {
        unsafe {
            let mut pt = POINT::default();
            if GetCursorPos(&mut pt).is_err() {
                return None;
            }
            get_monitor_work_area_at_point(pt.x, pt.y)
        }
    }

    /// RAII guard ensuring CloseClipboard is always called on every exit path.
    struct ClipboardGuard;
    impl Drop for ClipboardGuard {
        fn drop(&mut self) {
            unsafe {
                let _ = CloseClipboard();
            }
        }
    }

    fn open_clipboard_guard() -> Result<ClipboardGuard, String> {
        open_clipboard_with_retry()?;
        Ok(ClipboardGuard)
    }

    /// Unified, bounded, retry-safe HGLOBAL clipboard reader (eliminates OOB reads & inconsistent retries).
    fn with_clipboard_bytes<T>(
        fmt: u32,
        max_bytes: usize,
        f: impl FnOnce(&[u8]) -> Option<T>,
    ) -> Option<T> {
        unsafe {
            if IsClipboardFormatAvailable(fmt).is_err() {
                return None;
            }
            let _guard = open_clipboard_guard().ok()?;
            let handle = GetClipboardData(fmt).ok()?;
            let hglobal = HGLOBAL(handle.0);
            let size = GlobalSize(hglobal);
            if size == 0 || size > max_bytes {
                return None;
            }
            let ptr = GlobalLock(hglobal) as *const u8;
            if ptr.is_null() {
                return None;
            }
            let slice = std::slice::from_raw_parts(ptr, size);
            let res = f(slice);
            let _ = GlobalUnlock(hglobal);
            res
        }
    }

    /// Safely open an http/https URL via Win32 ShellExecuteW without invoking cmd.exe (zero command injection).
    pub fn open_url_safe(url: &str) -> Result<(), String> {
        unsafe {
            let mut verb: Vec<u16> = "open\0".encode_utf16().collect();
            let mut target: Vec<u16> = url.encode_utf16().collect();
            target.push(0);
            let hinst = ShellExecuteW(
                HWND::default(),
                windows::core::PCWSTR(verb.as_mut_ptr()),
                windows::core::PCWSTR(target.as_mut_ptr()),
                windows::core::PCWSTR::null(),
                windows::core::PCWSTR::null(),
                SW_SHOWNORMAL,
            );
            if (hinst.0 as isize) <= 32 {
                return Err(format!("打开链接失败 (code={})", hinst.0 as isize));
            }
            Ok(())
        }
    }

    /// Returns true only when the clipboard currently has an external non-desktop owner window
    /// (blocks delayed-rendering / cbdhsvc / desktop / self-triggered phantom WM_CLIPBOARDUPDATE replays).
    pub fn is_clipboard_event_from_external_owner() -> bool {
        unsafe {
            let owner = GetClipboardOwner().unwrap_or_default();
            if owner.0.is_null() {
                return false;
            }
            let mut owner_pid: u32 = 0;
            GetWindowThreadProcessId(owner, Some(&mut owner_pid));
            if owner_pid == 0 || owner_pid == std::process::id() {
                return false;
            }
            let fg = GetForegroundWindow();
            if !fg.0.is_null() {
                let mut cls_buf = [0u16; 64];
                let len = GetClassNameW(fg, &mut cls_buf);
                if len > 0 {
                    let cls = String::from_utf16_lossy(&cls_buf[..len as usize]);
                    if cls == "Progman"
                        || cls == "WorkerW"
                        || cls == "Shell_TrayWnd"
                        || cls == "Shell_SecondaryTrayWnd"
                    {
                        return false;
                    }
                }
            }
            true
        }
    }

    /// Returns true only when the current clipboard owner belongs to the active foreground
    /// non-desktop process. Used to suppress delayed-rendering / app-switch phantom replays
    /// of identical payloads after switching to the desktop or opening another application.
    pub fn is_clipboard_owner_foreground() -> bool {
        unsafe {
            let owner = GetClipboardOwner().unwrap_or_default();
            if owner.0.is_null() {
                return false;
            }
            let mut owner_pid: u32 = 0;
            GetWindowThreadProcessId(owner, Some(&mut owner_pid));
            if owner_pid == 0 || owner_pid == std::process::id() {
                return false;
            }
            let fg = GetForegroundWindow();
            if fg.0.is_null() {
                return false;
            }
            let mut cls_buf = [0u16; 64];
            let len = GetClassNameW(fg, &mut cls_buf);
            if len > 0 {
                let cls = String::from_utf16_lossy(&cls_buf[..len as usize]);
                if cls == "Progman"
                    || cls == "WorkerW"
                    || cls == "Shell_TrayWnd"
                    || cls == "Shell_SecondaryTrayWnd"
                {
                    return false;
                }
            }
            let mut fg_pid: u32 = 0;
            GetWindowThreadProcessId(fg, Some(&mut fg_pid));
            fg_pid != 0 && fg_pid == owner_pid
        }
    }

    pub fn is_clipboard_private() -> bool {
        unsafe {
            let exclude_name: Vec<u16> = "ExcludeClipboardContentFromMonitorProcessing\0"
                .encode_utf16()
                .collect();
            let fmt_exclude = RegisterClipboardFormatW(windows::core::PCWSTR(exclude_name.as_ptr()));
            if fmt_exclude != 0 && IsClipboardFormatAvailable(fmt_exclude).is_ok() {
                return true;
            }
            let can_cloud_name: Vec<u16> = "CanIncludeInClipboardHistory\0".encode_utf16().collect();
            let fmt_hist = RegisterClipboardFormatW(windows::core::PCWSTR(can_cloud_name.as_ptr()));
            if fmt_hist != 0 && IsClipboardFormatAvailable(fmt_hist).is_ok() {
                if let Some(allow) = with_clipboard_bytes(fmt_hist, 16, |b| {
                    if b.len() >= 4 {
                        Some(u32::from_le_bytes([b[0], b[1], b[2], b[3]]) != 0)
                    } else {
                        None
                    }
                }) {
                    if !allow {
                        return true;
                    }
                }
            }
            false
        }
    }

    pub fn read_clipboard_files() -> Option<Vec<String>> {
        unsafe {
            if IsClipboardFormatAvailable(CF_HDROP_ID).is_err() {
                return None;
            }
            let _guard = open_clipboard_guard().ok()?;
            let mut files = Vec::new();
            if let Ok(handle) = GetClipboardData(CF_HDROP_ID) {
                let hdrop = HDROP(handle.0);
                let count = DragQueryFileW(hdrop, 0xFFFFFFFF, None);
                for i in 0..count {
                    let len = DragQueryFileW(hdrop, i, None);
                    if len > 0 {
                        let mut buf = vec![0u16; (len + 1) as usize];
                        DragQueryFileW(hdrop, i, Some(&mut buf));
                        let path = OsString::from_wide(&buf[..len as usize]).to_string_lossy().to_string();
                        files.push(path);
                    }
                }
            }
            if files.is_empty() { None } else { Some(files) }
        }
    }

    /// Reads raw PNG bytes if the source app placed the registered "PNG" format on the clipboard.
    pub fn read_clipboard_png() -> Option<Vec<u8>> {
        unsafe {
            let png_name: Vec<u16> = "PNG\0".encode_utf16().collect();
            let fmt_png = RegisterClipboardFormatW(windows::core::PCWSTR(png_name.as_ptr()));
            if fmt_png == 0 {
                return None;
            }
            with_clipboard_bytes(fmt_png, 32 * 1024 * 1024, |slice| {
                if slice.len() > 8 {
                    Some(slice.to_vec())
                } else {
                    None
                }
            })
        }
    }

    /// Reads CF_DIB (8) or CF_DIBV5 (17) from Windows clipboard and wraps it into a valid BMP buffer.
    pub fn read_clipboard_bmp() -> Option<Vec<u8>> {
        const CF_DIBV5_ID: u32 = 17;
        unsafe {
            let fmt = if IsClipboardFormatAvailable(CF_DIBV5_ID).is_ok() {
                CF_DIBV5_ID
            } else if IsClipboardFormatAvailable(CF_DIB.0 as u32).is_ok() {
                CF_DIB.0 as u32
            } else {
                return None;
            };
            with_clipboard_bytes(fmt, 64 * 1024 * 1024, |dib| {
                if dib.len() < 40 {
                    return None;
                }
                let dib_size = dib.len();
                let header_size = u32::from_le_bytes([dib[0], dib[1], dib[2], dib[3]]);
                let bpp = u16::from_le_bytes([dib[14], dib[15]]);
                let compression = u32::from_le_bytes([dib[16], dib[17], dib[18], dib[19]]);
                let clr_used = u32::from_le_bytes([dib[32], dib[33], dib[34], dib[35]]);
                let mask_bytes = if header_size == 40 && compression == 3 {
                    12u32
                } else if header_size == 40 && compression == 6 {
                    16u32
                } else {
                    0u32
                };
                let palette_bytes = if clr_used > 0 {
                    clr_used.saturating_mul(4)
                } else if bpp <= 8 {
                    (1u32 << bpp).saturating_mul(4)
                } else {
                    0
                };
                let pixel_offset = 14u32
                    .saturating_add(header_size)
                    .saturating_add(mask_bytes)
                    .saturating_add(palette_bytes);
                let file_size = (14 + dib_size) as u32;
                let mut bmp = Vec::with_capacity(14 + dib_size);
                bmp.extend_from_slice(b"BM");
                bmp.extend_from_slice(&file_size.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&pixel_offset.to_le_bytes());
                bmp.extend_from_slice(dib);
                Some(bmp)
            })
        }
    }

    pub fn write_clipboard_image_from_file(png_path: &Path) -> Result<(), String> {
        if !crate::img_protocol::image_within_pixel_limit(png_path) {
            return Err("Image exceeds 48MP safety limit".to_string());
        }
        let img = image::open(png_path).map_err(|e| format!("Failed to open image: {e}"))?;
        let mut bmp_buf = std::io::Cursor::new(Vec::new());
        img.write_to(&mut bmp_buf, image::ImageFormat::Bmp)
            .map_err(|e| format!("Failed to encode BMP: {e}"))?;
        let bmp_bytes = bmp_buf.into_inner();
        if bmp_bytes.len() <= 14 {
            return Err("Invalid BMP buffer".to_string());
        }
        let dib_slice = &bmp_bytes[14..];

        unsafe {
            // Pre-allocate HGLOBAL BEFORE calling EmptyClipboard so allocation failure never wipes clipboard
            let hglobal = GlobalAlloc(GMEM_MOVEABLE, dib_slice.len())
                .map_err(|e| format!("GlobalAlloc failed: {e}"))?;
            let ptr = GlobalLock(hglobal) as *mut u8;
            if ptr.is_null() {
                let _ = GlobalFree(hglobal);
                return Err("GlobalLock failed".to_string());
            }
            std::ptr::copy_nonoverlapping(dib_slice.as_ptr(), ptr, dib_slice.len());
            let _ = GlobalUnlock(hglobal);

            let mut opened = false;
            for attempt in 0..5 {
                if OpenClipboard(HWND::default()).is_ok() {
                    opened = true;
                    break;
                }
                if attempt < 4 {
                    std::thread::sleep(std::time::Duration::from_millis(20));
                }
            }
            if !opened {
                let _ = GlobalFree(hglobal);
                return Err("OpenClipboard failed after retries".to_string());
            }
            let _ = EmptyClipboard();

            if SetClipboardData(CF_DIB.0 as u32, HANDLE(hglobal.0)).is_err() {
                let _ = GlobalFree(hglobal);
                let _ = CloseClipboard();
                return Err("SetClipboardData(CF_DIB) failed".to_string());
            }
            let _ = CloseClipboard();
            Ok(())
        }
    }

    fn open_clipboard_with_retry() -> Result<(), String> {
        unsafe {
            for attempt in 0..10 {
                if OpenClipboard(HWND::default()).is_ok() {
                    return Ok(());
                }
                if attempt < 9 {
                    std::thread::sleep(std::time::Duration::from_millis(15));
                }
            }
            Err("OpenClipboard failed after retries".to_string())
        }
    }

    pub fn write_clipboard_rich(
        plain_text: &str,
        html: Option<&str>,
        rtf: Option<&str>,
    ) -> Result<(), String> {
        unsafe {
            open_clipboard_with_retry()?;
            let _ = EmptyClipboard();

            let utf16: Vec<u16> = plain_text.encode_utf16().chain(std::iter::once(0)).collect();
            let bytes = utf16.len() * std::mem::size_of::<u16>();
            if let Ok(hglobal) = GlobalAlloc(GMEM_MOVEABLE, bytes) {
                let ptr = GlobalLock(hglobal) as *mut u16;
                if !ptr.is_null() {
                    std::ptr::copy_nonoverlapping(utf16.as_ptr(), ptr, utf16.len());
                    let _ = GlobalUnlock(hglobal);
                    if SetClipboardData(CF_UNICODETEXT.0 as u32, HANDLE(hglobal.0)).is_err() {
                        let _ = GlobalFree(hglobal);
                    }
                } else {
                    let _ = GlobalFree(hglobal);
                }
            }

            let write_reg = |fmt_name: &str, data: &str| {
                let mut wide: Vec<u16> = fmt_name.encode_utf16().collect();
                wide.push(0);
                let fmt = RegisterClipboardFormatW(windows::core::PCWSTR(wide.as_ptr()));
                if fmt == 0 {
                    return;
                }
                let raw = data.as_bytes();
                let mut buf = Vec::with_capacity(raw.len() + 1);
                buf.extend_from_slice(raw);
                buf.push(0);
                if let Ok(hg) = GlobalAlloc(GMEM_MOVEABLE, buf.len()) {
                    let ptr = GlobalLock(hg) as *mut u8;
                    if !ptr.is_null() {
                        std::ptr::copy_nonoverlapping(buf.as_ptr(), ptr, buf.len());
                        let _ = GlobalUnlock(hg);
                        if SetClipboardData(fmt, HANDLE(hg.0)).is_err() {
                            let _ = GlobalFree(hg);
                        }
                    } else {
                        let _ = GlobalFree(hg);
                    }
                }
            };

            if let Some(h) = html {
                if !h.trim().is_empty() {
                    write_reg("HTML Format", h);
                }
            }
            if let Some(r) = rtf {
                if !r.trim().is_empty() {
                    write_reg("Rich Text Format", r);
                }
            }

            let _ = CloseClipboard();
            Ok(())
        }
    }

    /// Checks whether the clipboard currently contains Office internal shape/slide/OLE formats
    /// (e.g., PowerPoint text box or drawing shape copies that include a companion PNG/DIB preview).
    pub fn has_office_object_clipboard_format() -> bool {
        const OFFICE_OBJECT_FORMATS: &[&str] = &[
            "PowerPoint 12.0 Internal Slides",
            "PowerPoint 14.0 Slides Package",
            "PowerPoint 12.0 Internal Theme",
            "Art::GVML ClipFormat",
            "Office Drawing Shape Format",
            "Object Descriptor",
            "Embed Source",
            "Link Source",
        ];
        unsafe {
            OFFICE_OBJECT_FORMATS.iter().any(|name| {
                let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
                let fmt = RegisterClipboardFormatW(windows::core::PCWSTR(wide.as_ptr()));
                fmt != 0 && IsClipboardFormatAvailable(fmt).is_ok()
            })
        }
    }

    /// Whitelist of safe, HGLOBAL-backed rich/Office clipboard formats that preserve
    /// Word/Excel/PowerPoint/WPS styling, formulas, tables, and vector shapes across copies.
    fn is_whitelisted_rich_format(name: &str) -> bool {
        matches!(
            name,
            "Rich Text Format"
                | "Rich Text Format Without Objects"
                | "HTML Format"
                | "XML Spreadsheet"
                | "Biff12"
                | "Biff8"
                | "Csv"
                | "Art::GVML ClipFormat"
                | "PowerPoint 12.0 Internal Slides"
                | "PowerPoint 14.0 Slides Package"
                | "PowerPoint 12.0 Internal Theme"
                | "Office Drawing Shape Format"
                | "Object Descriptor"
                | "PNG"
        )
    }

    /// Capture raw binary HGLOBAL snapshots using per-format short critical sections +
    /// sequence-number verification so Office delayed-rendering never deadlocks.
    pub fn capture_clipboard_raw_formats(max_total_bytes: usize) -> Vec<(String, Vec<u8>)> {
        const MAX_SINGLE_FORMAT_BYTES: usize = 6 * 1024 * 1024;
        let initial_seq = get_clipboard_sequence_number();

        // Phase 1: short critical section to enumerate whitelisted format IDs & names only
        let mut target_formats: Vec<(u32, String)> = Vec::new();
        unsafe {
            if let Ok(_guard) = open_clipboard_guard() {
                let mut fmt = EnumClipboardFormats(0);
                let mut name_buf = [0u16; 256];
                while fmt != 0 {
                    if fmt >= 0xC000 {
                        let len = GetClipboardFormatNameW(fmt, &mut name_buf);
                        if len > 0 {
                            let name = String::from_utf16_lossy(&name_buf[..len as usize]);
                            if is_whitelisted_rich_format(&name) {
                                target_formats.push((fmt, name));
                            }
                        }
                    }
                    fmt = EnumClipboardFormats(fmt);
                }
            }
        }

        // Phase 2: read each format in its own short critical section, aborting if clipboard changed
        let mut results: Vec<(String, Vec<u8>)> = Vec::new();
        let mut total_bytes: usize = 0;
        for (fmt, name) in target_formats {
            if initial_seq != 0 && get_clipboard_sequence_number() != initial_seq {
                results.clear();
                break;
            }
            let remaining = max_total_bytes.saturating_sub(total_bytes);
            if remaining == 0 {
                break;
            }
            let cap = MAX_SINGLE_FORMAT_BYTES.min(remaining);
            if let Some(bytes) = with_clipboard_bytes(fmt, cap, |slice| Some(slice.to_vec())) {
                total_bytes += bytes.len();
                results.push((name, bytes));
            }
        }
        results
    }

    fn alloc_hglobal_bytes(bytes: &[u8]) -> Result<HGLOBAL, String> {
        unsafe {
            let hg = GlobalAlloc(GMEM_MOVEABLE, bytes.len())
                .map_err(|e| format!("GlobalAlloc failed: {e}"))?;
            let ptr = GlobalLock(hg) as *mut u8;
            if ptr.is_null() {
                let _ = GlobalFree(hg);
                return Err("GlobalLock failed".to_string());
            }
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), ptr, bytes.len());
            let _ = GlobalUnlock(hg);
            Ok(hg)
        }
    }

    /// Replay a previously captured raw format snapshot verbatim alongside CF_UNICODETEXT fallback.
    /// Pre-allocates all HGLOBAL buffers BEFORE calling EmptyClipboard so allocation failures never wipe clipboard.
    pub fn write_clipboard_raw_formats(
        plain_text: &str,
        formats: &[(String, Vec<u8>)],
    ) -> Result<(), String> {
        unsafe {
            let utf16: Vec<u16> = plain_text.encode_utf16().chain(std::iter::once(0)).collect();
            let text_bytes = std::slice::from_raw_parts(
                utf16.as_ptr() as *const u8,
                utf16.len() * std::mem::size_of::<u16>(),
            );
            let mut prepared: Vec<(u32, HGLOBAL)> = Vec::with_capacity(formats.len() + 1);
            let text_hg = alloc_hglobal_bytes(text_bytes)?;
            prepared.push((CF_UNICODETEXT.0 as u32, text_hg));

            for (fmt_name, bytes) in formats {
                if bytes.is_empty() {
                    continue;
                }
                let mut wide: Vec<u16> = fmt_name.encode_utf16().collect();
                wide.push(0);
                let fmt_id = RegisterClipboardFormatW(windows::core::PCWSTR(wide.as_ptr()));
                if fmt_id == 0 {
                    continue;
                }
                if let Ok(hg) = alloc_hglobal_bytes(bytes) {
                    prepared.push((fmt_id, hg));
                }
            }

            let _guard = match open_clipboard_guard() {
                Ok(g) => g,
                Err(e) => {
                    for (_, hg) in prepared {
                        let _ = GlobalFree(hg);
                    }
                    return Err(e);
                }
            };
            let _ = EmptyClipboard();
            let mut any_ok = false;
            for (fmt_id, hg) in prepared {
                if SetClipboardData(fmt_id, HANDLE(hg.0)).is_ok() {
                    any_ok = true;
                } else {
                    let _ = GlobalFree(hg);
                }
            }
            if !any_ok {
                return Err("SetClipboardData failed for all formats".to_string());
            }
            Ok(())
        }
    }

    /// Bounded UTF-16 clipboard text reader using GlobalSize cap (eliminates OOB heap scan).
    pub fn read_clipboard_text() -> Option<String> {
        with_clipboard_bytes(CF_UNICODETEXT.0 as u32, 32 * 1024 * 1024, |bytes| {
            let u16_cap = bytes.len() / 2;
            if u16_cap == 0 {
                return None;
            }
            let mut utf16 = Vec::with_capacity(u16_cap.min(4096));
            for i in 0..u16_cap {
                let code = u16::from_le_bytes([bytes[i * 2], bytes[i * 2 + 1]]);
                if code == 0 {
                    break;
                }
                utf16.push(code);
            }
            Some(String::from_utf16_lossy(&utf16))
        })
    }

    pub fn write_clipboard_text(text: &str) -> Result<(), String> {
        unsafe {
            let utf16: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
            let bytes = std::slice::from_raw_parts(
                utf16.as_ptr() as *const u8,
                utf16.len() * std::mem::size_of::<u16>(),
            );
            let hglobal = alloc_hglobal_bytes(bytes)?;
            let _guard = match open_clipboard_guard() {
                Ok(g) => g,
                Err(e) => {
                    let _ = GlobalFree(hglobal);
                    return Err(e);
                }
            };
            let _ = EmptyClipboard();
            if SetClipboardData(CF_UNICODETEXT.0 as u32, HANDLE(hglobal.0)).is_err() {
                let _ = GlobalFree(hglobal);
                return Err("SetClipboardData failed".to_string());
            }
            Ok(())
        }
    }

    pub fn acquire_single_instance_lock() -> bool {
        unsafe {
            let Ok(handle) = CreateMutexW(None, false, w!("Local\\LikePaste_SingleInstance_Mutex_v2"))
            else {
                return true;
            };
            if GetLastError() == ERROR_ALREADY_EXISTS {
                let _ = CloseHandle(handle);
                return false;
            }
            // Intentionally leak the mutex handle for the lifetime of the process
            let _ = handle;
            true
        }
    }

    fn is_process_token_elevated(process_handle: HANDLE) -> Option<bool> {
        unsafe {
            let mut token = HANDLE::default();
            if OpenProcessToken(process_handle, TOKEN_QUERY, &mut token).is_err() {
                return None;
            }
            let mut elevation = TOKEN_ELEVATION::default();
            let mut ret_len = 0u32;
            let ok = GetTokenInformation(
                token,
                TokenElevation,
                Some(&mut elevation as *mut TOKEN_ELEVATION as *mut core::ffi::c_void),
                std::mem::size_of::<TOKEN_ELEVATION>() as u32,
                &mut ret_len,
            )
            .is_ok();
            let _ = CloseHandle(token);
            if ok {
                Some(elevation.TokenIsElevated != 0)
            } else {
                None
            }
        }
    }

    pub fn is_foreground_elevated_above_self() -> bool {
        unsafe {
            let raw = LAST_FOREGROUND_HWND.load(Ordering::SeqCst);
            let hwnd = if raw != 0 {
                HWND(raw as *mut core::ffi::c_void)
            } else {
                GetForegroundWindow()
            };
            if hwnd.0.is_null() {
                return false;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == 0 || pid == GetCurrentProcessId() {
                return false;
            }
            let self_elevated = is_process_token_elevated(GetCurrentProcess()).unwrap_or(false);
            if self_elevated {
                return false;
            }
            match OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                Ok(proc_handle) => {
                    let target_elevated = is_process_token_elevated(proc_handle).unwrap_or(false);
                    let _ = CloseHandle(proc_handle);
                    target_elevated
                }
                Err(_) => GetLastError() == ERROR_ACCESS_DENIED,
            }
        }
    }

    pub fn restore_focus_only() {
        let raw = LAST_FOREGROUND_HWND.load(Ordering::SeqCst);
        if raw != 0 {
            unsafe {
                let hwnd = HWND(raw as *mut core::ffi::c_void);
                let _ = SetForegroundWindow(hwnd);
            }
        }
    }

    pub fn restore_focus_and_paste() {
        let raw = LAST_FOREGROUND_HWND.load(Ordering::SeqCst);
        if raw != 0 {
            unsafe {
                let hwnd = HWND(raw as *mut core::ffi::c_void);
                let _ = SetForegroundWindow(hwnd);
                // Wait up to 180ms for heavy apps (Word/PPT/Excel) to finish foreground activation
                for _ in 0..12 {
                    std::thread::sleep(std::time::Duration::from_millis(15));
                    if GetForegroundWindow() == hwnd {
                        break;
                    }
                }
            }
        } else {
            std::thread::sleep(std::time::Duration::from_millis(60));
        }

        // Extra brief settle for Office document canvas focus
        std::thread::sleep(std::time::Duration::from_millis(35));

        unsafe {
            // ONLY release modifier keys that are ACTUALLY physically held down right now.
            // Sending a phantom VK_MENU (Alt) keyup when Alt is NOT pressed triggers
            // Microsoft Office Ribbon KeyTips mode and steals focus away from the document!
            let candidates = [
                VK_MENU, VK_LMENU, VK_RMENU, VK_SHIFT, VK_LSHIFT, VK_RSHIFT, VK_CONTROL,
            ];
            let mut release_mods: Vec<INPUT> = Vec::new();
            for vk in candidates {
                let state = GetAsyncKeyState(vk.0 as i32) as u16;
                if (state & 0x8000) != 0 {
                    release_mods.push(INPUT {
                        r#type: INPUT_KEYBOARD,
                        Anonymous: INPUT_0 {
                            ki: KEYBDINPUT {
                                wVk: vk,
                                dwFlags: KEYEVENTF_KEYUP,
                                ..Default::default()
                            },
                        },
                    });
                }
            }
            if !release_mods.is_empty() {
                SendInput(&release_mods, std::mem::size_of::<INPUT>() as i32);
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
        }
        unsafe {
            let inputs = [
                INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 {
                        ki: KEYBDINPUT {
                            wVk: VK_CONTROL,
                            ..Default::default()
                        },
                    },
                },
                INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 {
                        ki: KEYBDINPUT {
                            wVk: VK_V,
                            ..Default::default()
                        },
                    },
                },
                INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 {
                        ki: KEYBDINPUT {
                            wVk: VK_V,
                            dwFlags: KEYEVENTF_KEYUP,
                            ..Default::default()
                        },
                    },
                },
                INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 {
                        ki: KEYBDINPUT {
                            wVk: VK_CONTROL,
                            dwFlags: KEYEVENTF_KEYUP,
                            ..Default::default()
                        },
                    },
                },
            ];
            SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        }
    }

    pub fn is_vk_pressed(vk: i32) -> bool {
        unsafe { (GetAsyncKeyState(vk) as u16) & 0x8000 != 0 }
    }

    pub fn is_foreground_own_process() -> bool {
        unsafe {
            let fg = GetForegroundWindow();
            if fg.0.is_null() {
                return false;
            }
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(fg, Some(&mut pid));
            pid == GetCurrentProcessId()
        }
    }

    pub fn is_mouse_button_down() -> bool {
        unsafe {
            ((GetAsyncKeyState(0x01) as u16) & 0x8000 != 0)
                || ((GetAsyncKeyState(0x02) as u16) & 0x8000 != 0)
        }
    }

    const WAKE_EVENT_NAME: &str = "Local\\LikePaste_WakeEvent_v1\0";

    pub fn signal_existing_instance() {
        unsafe {
            let wide: Vec<u16> = WAKE_EVENT_NAME.encode_utf16().collect();
            if let Ok(h) = OpenEventW(EVENT_MODIFY_STATE, false, windows::core::PCWSTR(wide.as_ptr())) {
                let _ = SetEvent(h);
                let _ = CloseHandle(h);
            }
        }
    }

    pub fn spawn_wake_event_listener<F>(on_wake: F)
    where
        F: Fn() + Send + 'static,
    {
        std::thread::spawn(move || unsafe {
            let wide: Vec<u16> = WAKE_EVENT_NAME.encode_utf16().collect();
            let Ok(h) = CreateEventW(None, false, false, windows::core::PCWSTR(wide.as_ptr())) else {
                return;
            };
            loop {
                let wait = WaitForSingleObject(h, INFINITE);
                if wait.0 == 0 {
                    on_wake();
                } else {
                    break;
                }
            }
            let _ = CloseHandle(h);
        });
    }

    pub fn force_foreground_window(hwnd_raw: isize) {
        if hwnd_raw == 0 {
            return;
        }
        unsafe {
            let target = HWND(hwnd_raw as *mut core::ffi::c_void);
            let fg = GetForegroundWindow();
            let fg_tid = if !fg.0.is_null() {
                GetWindowThreadProcessId(fg, None)
            } else {
                0
            };
            let cur_tid = GetCurrentThreadId();
            let attached = fg_tid != 0 && fg_tid != cur_tid && AttachThreadInput(cur_tid, fg_tid, true).as_bool();
            let _ = BringWindowToTop(target);
            let _ = SetForegroundWindow(target);
            if attached {
                let _ = AttachThreadInput(cur_tid, fg_tid, false);
            }
        }
    }

    pub fn show_startup_error_box(title: &str, message: &str) {
        let title_w: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
        let msg_w: Vec<u16> = message.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let _ = MessageBoxW(
                HWND(std::ptr::null_mut()),
                windows::core::PCWSTR(msg_w.as_ptr()),
                windows::core::PCWSTR(title_w.as_ptr()),
                MB_OK | MB_ICONERROR,
            );
        }
    }

    pub fn ask_yes_no_box(title: &str, message: &str) -> bool {
        let title_w: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
        let msg_w: Vec<u16> = message.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            MessageBoxW(
                HWND(std::ptr::null_mut()),
                windows::core::PCWSTR(msg_w.as_ptr()),
                windows::core::PCWSTR(title_w.as_ptr()),
                MB_YESNO | MB_ICONWARNING,
            ) == IDYES
        }
    }

    /// Toggles Windows Efficiency Mode (EcoQoS) for the current process via SetProcessInformation.
    pub fn set_process_efficiency_mode(enabled: bool) -> bool {
        use windows::Win32::System::Threading::{
            ProcessPowerThrottling, SetProcessInformation, PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            PROCESS_POWER_THROTTLING_EXECUTION_SPEED, PROCESS_POWER_THROTTLING_STATE,
        };
        let state = PROCESS_POWER_THROTTLING_STATE {
            Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
            StateMask: if enabled {
                PROCESS_POWER_THROTTLING_EXECUTION_SPEED
            } else {
                0
            },
        };
        unsafe {
            SetProcessInformation(
                GetCurrentProcess(),
                ProcessPowerThrottling,
                &state as *const _ as *const core::ffi::c_void,
                std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32,
            )
            .is_ok()
        }
    }

    /// Opens a native Windows file dialog filtered to LikePaste backups (.zip / .json).
    pub fn pick_backup_file_dialog() -> Option<String> {
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize,
            CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
        };
        use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
        use windows::Win32::UI::Shell::{FileOpenDialog, IFileOpenDialog, SIGDN_FILESYSPATH};

        unsafe {
            let com_ok = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
            let result = (|| -> Option<String> {
                let dialog: IFileOpenDialog =
                    CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).ok()?;
                let name: Vec<u16> = "LikePaste 备份 (*.zip; *.json)\0".encode_utf16().collect();
                let spec: Vec<u16> = "*.zip;*.json\0".encode_utf16().collect();
                let filters = [COMDLG_FILTERSPEC {
                    pszName: windows::core::PCWSTR(name.as_ptr()),
                    pszSpec: windows::core::PCWSTR(spec.as_ptr()),
                }];
                let _ = dialog.SetFileTypes(&filters);
                let _ = dialog.SetFileTypeIndex(1);
                if dialog.Show(None).is_err() {
                    return None;
                }
                let item = dialog.GetResult().ok()?;
                let raw_pwstr = item.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
                let path_str = raw_pwstr.to_string().ok();
                CoTaskMemFree(Some(raw_pwstr.0 as *const core::ffi::c_void));
                path_str
            })();
            if com_ok {
                CoUninitialize();
            }
            result
        }
    }
}

#[cfg(not(windows))]
pub mod platform {
    use super::*;
    use crate::models::RunningAppInfo;
    pub fn is_vk_pressed(_vk: i32) -> bool { false }
    pub fn is_foreground_own_process() -> bool { false }
    pub fn is_mouse_button_down() -> bool { false }
    pub fn signal_existing_instance() {}
    pub fn spawn_wake_event_listener<F>(_on_wake: F)
    where
        F: Fn() + Send + 'static,
    {}
    pub fn force_foreground_window(_hwnd_raw: isize) {}
    pub fn list_running_apps(_icons_dir: &Path) -> Vec<RunningAppInfo> { Vec::new() }
    pub fn make_window_click_through_no_activate(_hwnd_raw: isize) {}
    pub fn make_window_no_activate_clickable(_hwnd_raw: isize) {}
    pub fn make_window_focusable_popup(_hwnd_raw: isize) {}
    pub fn show_window_no_activate(_hwnd_raw: isize) {}
    pub fn hide_window_direct(_hwnd_raw: isize) {}
    pub fn get_cursor_position() -> Option<(i32, i32)> { None }
    pub fn set_window_cloaked(_hwnd_raw: isize, _cloaked: bool) {}
    pub fn remove_window_border_artifacts(_hwnd_raw: isize, _round_corners: bool) {}
    pub fn apply_persistent_acrylic(_hwnd_raw: isize, _tint: (u8, u8, u8, u8), _is_dark: bool) {}
    pub fn clear_persistent_acrylic(_hwnd_raw: isize, _is_dark: bool) {}
    pub fn is_windows_dark_theme() -> bool { false }
    pub fn apply_window_pill_region(_hwnd_raw: isize, _width: i32, _height: i32) {}
    pub fn clear_window_pill_region(_hwnd_raw: isize) {}
    pub fn list_system_fonts() -> Vec<String> { Vec::new() }
    pub fn is_launch_at_startup_enabled() -> bool { false }
    pub fn set_launch_at_startup(_enabled: bool) -> Result<(), String> { Ok(()) }
    pub fn trim_working_set() {}
    pub fn capture_foreground_hwnd() {}
    pub fn get_clipboard_sequence_number() -> u32 { 0 }
    pub fn get_clipboard_source_app_info(_icons_dir: &Path) -> ForegroundAppInfo {
        ForegroundAppInfo {
            app_name: "System".to_string(),
            process_exe: "system".to_string(),
            accent_color: "#64748B".to_string(),
            icon_path: None,
        }
    }
    pub fn set_window_bounds_atomic_z(_hwnd_raw: isize, _x: i32, _y: i32, _w: i32, _h: i32, _topmost: bool) {}
    pub fn set_window_bounds_atomic(_hwnd_raw: isize, _x: i32, _y: i32, _w: i32, _h: i32) {}
    pub fn set_window_bounds_fast(_hwnd_raw: isize, _x: i32, _y: i32, _w: i32, _h: i32) {}
    pub fn is_foreground_fullscreen() -> bool { false }
    pub fn show_startup_error_box(_title: &str, _message: &str) {}
    pub fn ask_yes_no_box(_title: &str, _message: &str) -> bool { false }
    pub fn start_native_file_drag(_file_path: &Path) -> Result<(), String> { Ok(()) }
    pub fn write_clipboard_files(_paths: &[std::path::PathBuf]) -> Result<(), String> { Ok(()) }
    pub fn start_native_files_drag(_file_paths: &[std::path::PathBuf]) -> Result<(), String> { Ok(()) }
    pub fn set_process_efficiency_mode(_enabled: bool) -> bool { false }
    pub fn pick_backup_file_dialog() -> Option<String> { None }
    pub fn get_monitor_work_area_at_point(_x: i32, _y: i32) -> Option<MonitorRect> { None }
    pub fn get_cursor_monitor_work_area() -> Option<MonitorRect> { None }
    pub fn is_clipboard_event_from_external_owner() -> bool { true }
    pub fn is_clipboard_owner_foreground() -> bool { true }
    pub fn is_clipboard_private() -> bool { false }
    pub fn has_office_object_clipboard_format() -> bool { false }
    pub fn read_clipboard_files() -> Option<Vec<String>> { None }
    pub fn read_clipboard_png() -> Option<Vec<u8>> { None }
    pub fn read_clipboard_bmp() -> Option<Vec<u8>> { None }
    pub fn write_clipboard_image_from_file(_png_path: &Path) -> Result<(), String> { Ok(()) }
    pub fn open_url_safe(_url: &str) -> Result<(), String> { Ok(()) }
    pub fn write_clipboard_rich(_plain_text: &str, _html: Option<&str>, _rtf: Option<&str>) -> Result<(), String> { Ok(()) }
    pub fn capture_clipboard_raw_formats(_max_total_bytes: usize) -> Vec<(String, Vec<u8>)> { Vec::new() }
    pub fn write_clipboard_raw_formats(_plain_text: &str, _formats: &[(String, Vec<u8>)]) -> Result<(), String> { Ok(()) }
    pub fn read_clipboard_text() -> Option<String> { None }
    pub fn write_clipboard_text(_text: &str) -> Result<(), String> { Ok(()) }
    pub fn acquire_single_instance_lock() -> bool { true }
    pub fn is_foreground_elevated_above_self() -> bool { false }
    pub fn restore_focus_only() {}
    pub fn restore_focus_and_paste() {}
}

#[cfg(test)]
mod tests {
    use super::{build_dropfiles_bytes, normalize_win32_path};

    #[test]
    fn normalize_win32_path_handles_extended_and_unc_prefixes() {
        assert_eq!(normalize_win32_path(r"\\?\C:\Temp\a.txt"), r"C:\Temp\a.txt");
        assert_eq!(normalize_win32_path(r"\\?\UNC\server\share\a.txt"), r"\\server\share\a.txt");
        assert_eq!(normalize_win32_path(r"C:\plain.png"), r"C:\plain.png");
    }

    #[test]
    fn dropfiles_bytes_has_valid_header_and_double_null_utf16() {
        let paths = vec![
            r"\\?\C:\Temp\alpha.txt".to_string(),
            r"C:\Temp\中文.png".to_string(),
        ];
        let bytes = build_dropfiles_bytes(&paths);
        assert!(bytes.len() >= 20 + 2);
        let p_files = u32::from_le_bytes(bytes[0..4].try_into().unwrap());
        let f_wide = u32::from_le_bytes(bytes[16..20].try_into().unwrap());
        assert_eq!(p_files, 20);
        assert_eq!(f_wide, 1);

        let payload_u16: Vec<u16> = bytes[20..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        let expected: Vec<u16> = "C:\\Temp\\alpha.txt\0C:\\Temp\\中文.png\0\0"
            .encode_utf16()
            .collect();
        assert_eq!(payload_u16, expected);
    }

    #[cfg(windows)]
    #[test]
    fn list_system_fonts_returns_sorted_non_empty_without_at_prefix() {
        let fonts = super::platform::list_system_fonts();
        assert!(!fonts.is_empty(), "expected at least one system font on Windows");
        assert!(fonts.iter().all(|f| !f.is_empty() && !f.starts_with('@')));
        let mut sorted = fonts.clone();
        sorted.sort_by_key(|a| a.to_lowercase());
        assert_eq!(fonts, sorted);
    }
}
