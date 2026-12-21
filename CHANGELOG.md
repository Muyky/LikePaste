# Changelog

All notable changes to **LikePaste** will be documented in this file.

## [2.4.5] - 2026-12-21

### Fixed
- **Capsule Square Border & Drag White Flash**: Removed Win32 `SetWindowRgn` clipping on Desktop Pinned Capsules and Smart Action Capsules (which forced Windows 11 DWM off hardware composition, causing outer square borders and white background flashes while dragging under `glass`/`frost`).

### Improved
- **Unified Native DWM `8px` Glass Capsules & Floating Image Overlay**: Standardized Desktop Pinned Capsules (`36px` height), Smart Action Capsules (`40px` height), and Image Quick-Access floating cards & multi-card batch bar to Windows 11 native `DWMWCP_ROUND` (`8px`) smooth corners with persistent Acrylic blur and soft 1px inner specular highlights in `glass`/`frost` modes (`solid` keeps `rounded-full` / `rounded-2xl`).

## [2.4.3] - 2026-12-21

### Added
- **Global Display Font & Optional Code Monospace Font**: Added curated font presets plus automatic Windows installed-font enumeration (via GDI `EnumFontFamiliesExW`), live dual-line preview, instant reset, and live cross-window sync (`--app-font-ui` / `--app-font-mono`).
- **Display Font Size with Multi-Resolution Adaptation**: Added 4 quick presets (`Compact` / `Standard` / `Comfortable` / `Large`) plus an `11–18px` slider in Settings → General → Appearance. Scales card/preview/sticky-note content cleanly while gently scaling UI and applying tighter clamps on compact displays (`< 1400px` wide or `< 820px` tall).

### Improved
- **Full-Pill Acrylic Capsules**: Desktop Pinned Capsules and Smart Action Capsules now use Win32 `CreateRoundRectRgn` / `SetWindowRgn` full-pill clipping with persistent Acrylic blur (`glass`/`frost`) and a soft 1px inner specular highlight border, automatically clearing the region when expanding previews, switching to `solid`, or reusing the unified overlay window.
- **Adaptive Context Menu Layout**: Replaced fixed `grid-cols-5` / `grid-cols-2` rows in `ContextMenu` with `grid-flow-col auto-cols-fr` so disabling optional modules never leaves empty gaps.

## [2.4.2] - 2026-12-21

### Added
- **Onboarding Step 0 Language Selector**: Expanded the standalone onboarding window to 6 steps, adding an initial `简体中文` / `English` language picker card step plus a header quick-switch pill.
- **Official App Logo in System Windows**: Replaced the placeholder `L` badge in Settings and Onboarding headers with the bundled `LikePaste` app icon.
- **PR CI Workflow**: Added `.github/workflows/ci.yml` to run `check:i18n`, Vitest, `tsc && vite build`, and `cargo test --lib` on pushes and pull requests to `main`.
- **Live System Theme Native Sync**: Added `sync_native_surfaces` command so switching Windows light/dark theme under `system` mode repaints native Acrylic and DWM attributes immediately.

### Improved
- **True Windows 11 Persistent Acrylic (Light & Dark)**: Fixed `ACCENT_ENABLE_ACRYLICBLURBEHIND` (`accent_flags = 0`, `DWMWA_SYSTEMBACKDROP_TYPE = DWMSBT_AUTO`, theme-matched `DWMWA_USE_IMMERSIVE_DARK_MODE`) for crisp blur without gray wash, balanced `glass`/`frost` opacity & text contrast, and unified non-image pin card corner radius (`rounded-[8px]` when Acrylic is active).
- **Unified Panel Size Lock Scope**: Consolidated the Settings header lock toggle to protect all 6 main-panel layouts' `Ctrl+Wheel`, `Ctrl+Shift+Wheel`, and edge/popover drag resizing while keeping QuickLook & Capsule sliders independently adjustable.
- **Full ZIP Backup v2**: Upgraded streaming `.zip` backup/restore to include `pinned_cards`, `html_content`, `rtf_content`, `item_ocr_layouts`, and `item_pinboards.sort_order`, with atomic `.zip.tmp` rename, strict manifest/JSON validation, resource limits, staging-dir restore, duplicate-hash extraction skip on merge, and auto-backup pruning to the 5 latest snapshots.
- **Win32 Image & Path Hardening**: Applied 48MP pixel-limit guards and pre-allocated `HGLOBAL` before `EmptyClipboard()` when writing clipboard images, and unified `\\?\UNC\` / extended-length path normalization.
- **Security & Dead-Code Cleanup**: Minimized Tauri window capabilities and GitHub release workflow permissions (`contents: read` default, `persist-credentials: false`), updated privacy FAQ copy for the optional daily update check, deleted unused `OnboardingModal.tsx`, removed unused direct `window-vibrancy` dependency, and removed dead Rust helpers (`export_backup_json`, `count_pinned_cards`, `b64_encode`, `OverlayMode::as_str`).

### Fixed
- **Markdown Table & Math Data-Loss Guard**: Automatically falls back to source mode with a toast when GFM tables or LaTeX display math (`$$`, `\[`, `\begin{`) are detected in QuickLook, Spotlight, and Pinned Cards before TipTap WYSIWYG re-serializes them.
- **ImageStudio & QuickLook Key Isolation**: Stopped event propagation in `ImageStudioWindow`, early-returned from QuickLook keydown when `imageEditMode` or `qrOpen` is active (Esc closes QR only).
- **Scratchpad Save-Failure Safety**: Kept `dirtyRef = true` and blocked window close on save failure with inline error feedback, and prevented external reloads from overwriting unsaved edits.
- **Delete Confirmation Key Order & Selection Consistency**: Prioritized `pendingDeleteConfirm` at the top of `onKeyDown`, cleared `selectedIds` on unmodified arrow navigation, and aligned single-selection `Delete` target with the visual selection.
- **Race Conditions & Polish**: Fixed wheel-sizing debounce stale-settings overwrite (now merges into `settingsRef.current` with unmount cleanup), `hasExtraImageFilter` guard in `itemListReducer`, `similarSourceItem` reset on board/type change, `dock_pinned_card_strip` dark-mode surface flag, ImageStudio auto-redact functional state & export re-entrancy guard, NewCard retry deduplication, keyboard `focus-within`/`focus-visible` visibility on hover toolbars, and SQLite `ALTER TABLE` error filtering.

## [2.4.1] - 2026-12-21

### Improved
- **Unified Markdown WYSIWYG Editing**: Consolidated Markdown preview and TipTap WYSIWYG into the single `markdownPreviewEnabled` toggle (default ON, TipTap still lazy-loaded only on edit), auto-focused inline WYSIWYG in QuickLook, Spotlight, and Pinned Cards, and removed the duplicate module toggle from Settings.
- **Desktop Pinned Card UI Unification (Proposal A)**: Redesigned non-image desktop sticky cards (Text / Markdown / Code / Link / Files), capsules, and edge-strip peeks to match Image Pin Cards — borderless minimal header, top-right standalone frosted-glass Pin & Close orbs, bottom-center frosted-glass pill dock (`Copy / Capsule / Dock / Markdown WYSIWYG / More`), and synced `solid` / `glass` / `frost` surface styles.

### Fixed
- **QuickLook & Edit Mode Dark Boxes**: Removed dark/mismatched background boxes from `ReadOnlyTextPreview`, `LazyMarkdownView` Suspense fallback, pure-text edit `textarea`, Markdown source editor, and Spotlight preview pane for seamless view-to-edit transitions.
- **Main Panel Frosted Glass on QuickLook Focus**: Replaced Windows 11 focus-dependent System Acrylic with persistent Win32 `SetWindowCompositionAttribute` (`ACCENT_ENABLE_ACRYLICBLURBEHIND`) so the main panel keeps its frosted glass when QuickLook opens and takes focus.

## [2.4.0] - 2026-12-21

### Added
- **Standalone 5-Step Interactive Onboarding Window**: Replaced the cramped in-shelf modal with a centered `660×520` standalone window (`I. Layout & Appearance` with `Alt+V` callout, `II. Core Features & QuickLook Demo` with selectable Markdown sample and desktop multi-form guidance, `III. Quick Capsule & Overlays` with fresh dynamic URL demo & `New Link` button, `IV. Advanced Modules & Shortcuts`, `V. Updates & Startup`). Smart Action & Image Quick-Access are now enabled by default for new installs.
- **Update Notification Toggle**: Added opt-in/out `updateNotifyEnabled` (default ON) inside `Help & Updates`, with a 4.5s startup delay, 24-hour throttle, and a restrained frosted-glass top banner (Download / Skip / Dismiss — no silent auto-download).
- **Native Multi-File Copy, Paste & Drag (`CF_HDROP`)**: Full Windows `CF_HDROP` + `Preferred DropEffect` clipboard write and OLE/Shell drag-out across `row`, `drawer`, `card`, and preview panes, with file/folder/total-size metadata and missing-path warning badges.
- **Dynamic Windows Efficiency Mode (EcoQoS)**: Added `ecoModeEnabled` (default ON), automatically entering EcoQoS 15s after the shelf/QuickLook hides when idle and waking instantly on summon or active tasks.
- **Streaming ZIP Backup & Restore**: Default backup exports now stream `.zip` archives (`settings.json`, `pinboards.json`, `items.jsonl`, `manifest.json`, and raw `Stored` images) with a native Windows file picker that supports both `.zip` and legacy `.json` restores.
- **Image Studio Proxy Resolution**: Large images (`>1600px`) edit smoothly at a `<=1600px` proxy resolution with a subtle `代理预览 · 导出原图` indicator and lossless native-resolution export.
- **3-Tier Card Surface Style**: Added `cardSurfaceStyle` (`solid` / `glass` / `frost`, default `solid`) in Settings → General across all 6 main shelf layouts, QuickLook, Settings, and Onboarding, synced with native Windows Acrylic opacity.
- **Stack & Scratchpad Topmost Pin Toggle**: Added compact `Pin` / `PinOff` header buttons to `PasteStackWindow` and `ScratchpadWindow` via `set_window_always_on_top`.

### Improved
- **Redesigned Settings Window & Cleaner IA**: Rebuilt as an edge-to-edge `780×600` native rounded window with a full-height side-rail nav, restrained neutral-pill active states, hairline grouped cards, instant auto-save pill, cleaner naming (`常规` / `形态与尺寸` / `浮窗与提醒` / `帮助与更新`), Update Notifications moved to `Help & Updates`, Keep Open moved to `Layouts & Size`, Unified Overlay moved to `Overlays & Alerts`, and layout-scoped size sliders.
- **CleanShot X-Inspired QuickLook & PopClip Capsule**: Simplified QuickLook header with a neutral frosted bar, `···` overflow menu, edge-to-edge native Windows 11 `DWMWCP_ROUND` corners (no outer gutter/rim); refined Smart Action into a `42px` single-row frosted-glass capsule with tighter URL detection, unclipped borderless shadow, and corner-hugging alignment (`10px` margin).
- **Unified 6-Layout Focus & Code Detection**: Unified card selection/multi-selection glow and search box focus ring across all 6 layouts, and improved multi-language code vs Markdown/CJK prose classification.
- **Tiered Window Z-Order Hierarchy**: `settings`, `newcard`, and `onboarding` now open as normal foreground windows (forced cleanly to the front on open without staying permanently topmost).

### Fixed
- **Settings Layout Reset Bug**: Emitted `settings-updated` from `apply_layout_mode` and synced runtime/layout/size fields on window focus so editing other settings never reverts the active layout.
- **Spotlight & Cursor Popover Native Image Drag**: Fixed image file drag-out from Spotlight and Cursor Popover modes.
- **QuickLook Edit Sync & Office QA Guard**: Kept the system clipboard in sync after QuickLook edits while stripping stale rich formats, and suppressed false Image Quick-Access popups on Office OLE shape copies.
- **Transparent Pinned Images**: Preserved `CF_DIBV5` alpha transparency when pasting/pinning transparent PNGs.
- **Phantom Image Recopy Suppression**: Added `is_clipboard_owner_foreground()` to drop identical delayed-rendering clipboard replays when switching to the desktop or opening another app.
- **Multi-Image File Copy Logic**: Single image files remain Image cards (preview/pin capable), while `≥2` Explorer files (even if all are images) always collapse into a single `Files` card without triggering Image Quick-Access.

## [2.3.4] - 2026-12-15

### Fixed
- **Spotlight & Cursor Popover Corner Alignment**: Aligned Tauri container corner radius (`rounded-lg`, `8px`) with Windows 11 DWM `DWMWCP_ROUND` to eliminate the double-layer corner color artifact in `center-spotlight` and `cursor-popover` layouts.
- **OCR Character Count i18n**: Fixed English switching for OCR selected/copied/extracted character counts across `LiveTextImage`, `QuickLookWindow`, and `PinImageWindow`.

## [2.3.3] - 2026-12-15

### Improved
- **Image Quick-Access Toolbar Refinement**: Enlarged top corner frosted-glass orbs to `30×30`, replaced the top-left Preview button with a `Download` orb (clicking the image itself previews) using a comfortable `12px` inward corner offset, separated `Delete` and the countdown `Close` ring into two crisp top-right orbs, and simplified the bottom frosted-glass Dock to `Pin` and `Capsule` with bilingual labels (`贴图`/`胶囊` ↔ `Pin`/`Capsule`) that auto-collapse on narrow cards.

## [2.3.2] - 2026-12-15

### Improved
- **Markdown Preview Direction**: Switched main list card default (`cardMarkdownMode`) to raw plain-text source (`source`) while rendering Markdown by default in Spacebar QuickLook (`QuickLookWindow`) with lazy-loaded `MarkdownView`, one-click Source/Markdown toggle, and double-click editing.
- **Frosted-Glass Floating Toolbars**:
  - Redesigned Pinned Image controls (`PinImageWindow`) into a top-left frosted-glass Pin orb, top-right Close orb, and bottom-center frosted-glass Dock ordered by priority (`Copy → Capsule → Dock → Edit → LiveText`) with an automatic `···` overflow menu on narrow images.
  - Redesigned Image Quick-Access (`ImageQuickAccessWindow`) with a top-left Preview orb, top-right Delete + countdown Close pill, monochrome bottom frosted-glass Dock (`Pin / Capsule / Save`), and unified multi-card batch bar.

## [2.3.1] - 2026-12-14

### Added & Improved
- **Unified Overlay Window**: Consolidated Toast, Image Quick-Access, Smart Action, and Custom Popup Menu into a single reusable `overlay` window (`OverlayCoordinator`) with priority/generation control and a Settings fallback toggle (`unifiedOverlayEnabled`).
- **Modular Feature Toggles & Lightweight Defaults**: Added optional feature switches with lightweight new-install defaults (preserving existing user preferences on upgrade), rebuilt the Settings Modules tab with Minimal/Full presets, and hid disabled module icons/buttons across main cards, QuickLook, Spotlight, Pinned Cards, and Image Quick-Access.
- **Layout-Aware Card Sizing**: Added `drawerCardHeight` and `listRowHeight` alongside `cardWidth`; `Ctrl+Wheel` now adjusts the primary card dimension for each layout while `Ctrl+Shift+Wheel` adjusts panel/column width, and the card-size lock scopes strictly to card dimensions.

### Fixed
- **Direct Native Image File Drag**: Dragging an image thumbnail/preview out of the main panel now initiates a native Windows `CF_HDROP` file drag without requiring `Alt` (and without falling back to `xxx × xxx · PNG` text), while guarding the outside-click auto-hide watcher during active native file drags.
- **Narrow Pinned-Card Toolbar & Multi-Image QA**: Wrapped the top hover toolbar on narrow pinned image cards so buttons no longer clip, fixed the single-image phantom scrollbar in Image Quick-Access, and prevented dismissed multi-image quick-access overlays from reappearing when returning to the desktop.

## [2.3.0] - 2026-12-14

### Added & Improved
- **Memory & Startup Footprint**:
  - Converted 8 auxiliary windows (`quicklook`, `settings`, `newcard`, `stack`, `scratchpad`, `smart_action`, `image_quick_access`, `popup_menu`) from always-resident startup WebViews to on-demand creation with single-flight guards, ready handshakes, `flush-and-destroy` lifecycle cleanup, and generation-guarded idle reapers (reducing resident WebView2 processes from 10 to 2 and settled Private Memory by ~72%).
  - Added `ICoreWebView2_19::SetMemoryUsageTargetLevel(LOW/NORMAL)` and delayed `ICoreWebView2_3::TrySuspend`/`Resume` for hidden windows, unmounted main-panel card lists while hidden, coalesced `Ctrl+L` layout switching, and lazy-loaded KaTeX & TipTap `WysiwygMarkdownEditor` chunks only when Markdown preview/editing is entered.
  - Graded `?max=` thumbnail sizes across card/popover/Spotlight/QuickLook views and capped `APP_ICON_CACHE` at 64 entries.
- **Real-Time Event Semantics & Zero-Jitter UX**:
  - Replaced coarse `clipboard-updated` / `clipboard-cleared` broadcasts with semantic `item-created`, `item-updated` (`changed` field tags), `item-deleted` (batched `ids`), and `shelf-refresh` events backed by a pure, unit-tested `itemListReducer`.
  - Stabilized main-panel event subscriptions (`filterCtxRef` / `refreshDataRef`) and switched self-triggered actions (rename, delete, favorite, OCR, sensitive toggle, pinboard assignment) to local incremental patching without full-table reloads.
- **ImageStage & Async Image Protocol**:
  - Added unified `ImageStage` (`Ctrl+0` fit / `Ctrl+1` 100% native pixels / clamped pan / progressive thumbnail-first loading) for QuickLook and Spotlight, and kept QuickLook window bounds steady across `←/→` navigation.
  - Upgraded `likepaste-img` to `register_asynchronous_uri_scheme_protocol` with `spawn_blocking` background decode, `SingleFlight` deduplication, an `mtime`-keyed 64-entry / 16 MB LRU cache, and `Cache-Control: no-cache`.
- **Data Integrity & Architecture**:
  - Replaced startup `Database::open` `.expect()` with a native recovery prompt (`.db.corrupt.<timestamp>` backup + clean DB recreation).
  - `undo_last_delete` now restores desktop `pinned_cards` inside the SQLite transaction, remaps multi-image `extra_item_ids` across restored and live cards, and rolls back atomically on card insert failure.
  - Unified `ClipboardCard` across `'card' | 'drawer' | 'row'` variants, aligned single-source default settings across Rust and frontend, and added edit-sequence save protection in `SettingsWindow`.
  - Added automatic SQLite pre-replace snapshot (`auto_backups/pre_replace_*.db`) before Replace-mode backup restore, plus explicit data-scope warning.
- **Multi-Image Overlay, Bounded Decode Pipeline & Layout Polish**:
  - Batched multi-image quick-access delivery (`image-quick-access-show-batch`), immediate Win32 hide + window destroy on dismiss (eliminating ghost overlay regions), outer-rect non-overlapping side-grid pin placement, same-item dedup with form sync, and 800ms repeat-copy debounce.
  - Shared `DecodePermit(2)` + 48MP pixel guard across protocol/metadata/OCR, sequential background image/OCR worker, `4096px` zoom cap, sequential thumb→full QuickLook loading, header-only `save_raw_png`, and async `spawn_blocking` `save_edited_image`.
  - Fixed `LayoutSwitcherMenu` clipping with viewport-clamped 2-column grid positioning and unified `Ctrl+Wheel` width adjustment & lock across all 6 layout modes.

### Next Phase (`v2.3.1+`)
- Continued focus on **experience polish, lightweight footprint, simplicity, and high efficiency**: dynamic Windows Efficiency Mode (EcoQoS) for idle/background OCR, streaming ZIP backup & path-based restore, proxy-resolution Image Studio, and ongoing UX refinement.

## [2.2.3] - 2026-12-14

### Added
- **QuickLook Format-Aware Right-Click Context Menu**: Right-clicking inside QuickLook opens a unified context menu tailored to the active content format (copy selection, paste/plain paste, edit/Markdown WYSIWYG toggle, in-page find, OCR text extraction, image annotation, QR code, rename title, and prev/next navigation).
- **Customizable Multi-Image Quick-Access Card Limit**: Added a Settings slider (`1–8`, default `3`, with a warning above `5`) respected by both the Rust clipboard emitter and the floating overlay stack.
- **Second-Instance Auto-Wake**: Launching LikePaste again while already running in the tray now wakes and focuses the existing main panel instead of exiting silently.
- **Backup Overwrite Confirmation**: Choosing Replace mode on JSON backup import now requires explicit confirmation before clearing current data.

### Fixed & Improved
- **Data-Safety & Undo Hardening**:
  - Moved deleted managed images to a dedicated `trash/` directory instead of bounded in-memory buffers so large/4K screenshots undo losslessly; added `peek → commit → pop` rollback safety and invalidated `undo_stack` on `clear_unpinned`, `cleanup_old_history`, `purge_expired_items`, and replace-mode imports.
  - Replace-mode backup import now persists imported settings atomically to `settings.json` (primary source of truth) and broadcasts `settings-updated`.
  - Tightened sensitive-token prefix detection with word/delimiter left boundaries and case-sensitive cloud key prefixes (`AKIA`, `AIza`) so normal URLs like `.../task-management-platform` are never misclassified and auto-purged.
- **Batch Delete & Window Lifecycle Stability**:
  - Converted `delete_items_batch`, `delete_item`, `undo_last_delete`, `close_pinned_card`, and `show_all_pinned_cards` to async commands with `spawn_blocking` and off-lock file handling, eliminating WebView2 COM re-entrancy freezes.
  - Added generation-guarded DWM cloaking (`SHELF_CLOAK_GEN`) with immediate uncloak fallback, hotkey registration rollback on failure, and Win32 outside-click + foreground-process auto-hide detection for the unpinned main panel.
- **Markdown Sync, Multi-Select Layout, QR Modal & i18n Gate**:
  - Fixed WYSIWYG ↔ Markdown source / plain-text synchronization across `WysiwygMarkdownEditor`, `QuickLookWindow`, and `SpotlightPreviewPane`.
  - Redesigned the multi-select floating action bar for narrow layouts (`side-left`, `side-right`, `cursor-popover`) and prevented `QrCodeModal` and popovers from clipping against window edges.
  - Hardened `scripts/check-i18n.mjs` to catch interpolated JSX Chinese fragments and validate English bridge values.

## [2.2.2] - 2026-12-13

### Added
- **Main Panel Right-Click Context Menu**: Right-clicking blank areas of the main panel opens a unified context menu for New Card, New Pinboard, 6-layout switching, Keep Open, Pause/Resume monitoring, Paste Stack, Scratchpad, Shortcut Cheatsheet, and Settings.
- **Desktop Sticky Card & Image Pin Title Editing with Bidirectional Sync**: Rename sticky cards and pinned images inline or from the pin context menu, with real-time title/alias synchronization across desktop pins, floating capsules, and the main panel.
- **Optional Synchronized Countdown for Multi-Image Quick Access**: Added a Settings toggle (`Sync multi-image overlay countdown`) while defaulting to independent per-card countdown timers.

### Improved
- **Atomic Layout Switching (Zero Ghosting)**: Switching across the 6 panel layouts now keeps the window DWM-cloaked until React commits the new layout DOM and reveals after paint, eliminating transitional ghost frames and gray flicker.
- **Multi-DPI & Multi-Monitor Geometry Adaptation**: Unified monitor-at-point work-area clamping and 2-pass cross-DPI (`WM_DPICHANGED`) bounds verification across side drawers, Spotlight, and Cursor Popover when moving between displays with different resolutions or scaling factors (e.g., 100% ↔ 150%/200%).
- **In-Place Image Quick-Access Pinning & Stationary Siblings**: Pinning a card from the multi-image quick-access overlay now replaces the clicked overlay card in place, while vacated slots hold their geometry so sibling overlay cards stay stationary.
- **Unified Portable Release Asset Name & Bilingual Coverage**: Standardized the portable Windows binary release asset name to `LikePaste_portable.exe` and added complete English translations for all new UI elements.

## [2.2.1] - 2026-12-13

### Added
- **全量中英双语（i18n）自动构建门禁**：新增 [check-i18n.mjs](scripts/check-i18n.mjs) 并接入 `pnpm build`，自动扫描前端所有组件、Toast、属性及 Rust 智能动作文案，阻断未翻译的中文 UI 字符串与重复词条（`766 exact + 115 pattern rules, 0 leaks`）。
- **删除防误触优化与 `Ctrl+Z` 无损撤回**：
  - 统一 `Del`、卡片右下角删除按钮与右键删除逻辑：单次删除免二次确认，批量多选删除或 4 秒内连续快速删除（>2 条）自动弹出底部确认条。
  - 新增 `Ctrl+Z` 撤回删除（后端保留最近 15 批完整快照，含图片缓存文件、看板归属、OCR 布局与 Office 富格式数据）。

### Improved
- **彻底重构中英切换底层**：修复 React 复用节点、卡片标题/相对时间、设置页图片存储统计等拆分文本节点在切换布局或语言后的漏翻问题。
- **多图 / 多链接快捷浮窗交互升级**：在资源管理器一次复制 `2~10` 张图片文件时自动拆分为多张图片卡片并弹出图片快捷浮窗（不再误触发 PDF 断行修复）；图片浮窗新增统一悬停暂停与「全部贴图 / 全部关闭」操作，智能动作浮窗支持多条去重轮播切换。
- **贴图位置紧邻浮窗且互不重叠**：从图片快捷浮窗点击贴图或胶囊时，采用 2D AABB 避让算法紧邻所点击卡片的外侧生成桌面贴图，不再覆盖原浮窗或彼此重叠。

## [2.2.0] - 2026-12-13

### Added
- **一页式快捷键与手势速查卡（`Ctrl+/`）**：主面板内按 `Ctrl+/` 或点击底栏「Ctrl+/ 速查」即可弹出三栏响应式速查卡，动态读取你在设置中自定义的呼出、纯文本、预览、顺序粘贴与暂停快捷键，完整覆盖键盘操作与鼠标手势。
- **首次启动 3 步极简引导**：全新安装首次启动时自动弹出主面板与 3 步引导（随时呼出与布局预览、核心效率特性、100% 本地隐私与开机自启开关），状态 `onboardingCompleted` 持久化至 `settings.json`；设置页「帮助与更新」支持一键重置并重新查看引导。
- **开源发布文档与许可清单**：根目录新增 MIT `LICENSE`、`THIRD_PARTY_LICENSES.txt` 及中英双语 `README.md`。

### Improved
- **全面接入 `v2.1.x` 稳定性基建**：包含 `settings.json` 第一真相源（原子写入 + 容错合并 + SQLite 双写）、本地异常/Panic 轮转日志、单实例互斥锁、高权限目标窗口粘贴降级提示、多窗口防打扰静音、贴图/胶囊/边条防闪过渡，以及「帮助与更新」手动 GitHub Releases 检查更新。
- **清理元数据与界面文案**：统一 `package.json`、`Cargo.toml`、`tauri.conf.json` 版本号至 `2.2.0`，移除外部产品参照描述，统一中英双语表达。

## [1.6.0] - 2026-12-06

### Added
- **Office（Word / PowerPoint / Excel）富文本精准粘贴引擎**：
  - **多格式伴生捕获**：Win32 监听剪贴板时同步捕获 `HTML Format (CF_HTML)` 与 `Rich Text Format (CF_RTF)` 并压缩入库（敏感信息自动跳过），卡片顶部展示「富文本」标识。
  - **三档确定性洗格式粘贴**：支持 **智能合并格式**（纯 Rust 清洗 `font-family` / `font-size` / 底色 / `mso-*` 等脏样式，仅保留加粗、斜体、上下标、超链接、列表与表格骨架，粘入 Word/PPT 自动继承目标字体）、**保留源格式**（原样写回 RTF/HTML）与 **仅纯文本**。
  - **按目标 Office 软件自动适配策略**：粘贴前自动识别前景目标进程，在设置页「通用与外观」可为 `WINWORD.EXE`（默认智能合并）、`POWERPNT.EXE`（默认智能合并）、`EXCEL.EXE`（默认纯文本/仅数值）分别配置默认粘贴策略。
  - **Excel / HTML 表格转 Markdown**：右键含表格或制表符矩阵的卡片，一键转为标准 GFM Markdown 表格并粘贴。
  - **LaTeX 公式一键转 Word 原生可编辑公式**：右键含 LaTeX 数学公式的卡片，自动经 KaTeX 生成标准 W3C MathML 写入 `CF_HTML`，粘入 Microsoft Word 直接变为原生可编辑公式对象。

### Fixed
- **彻底修复 Windows 离线 OCR 中文字间多余空格导致搜索失效的问题**：
  - 在 [ocr.rs](src-tauri/src/ocr.rs) 入库阶段自动清洗汉字与中文标点/数字间的多余空格（同时完整保留英文单词间空格与换行），并在启动后自动后台清洗历史已有 OCR 记录。
  - SQLite 检索与前端图片卡片 OCR 命中片段高亮均升级为**无空格容错匹配**，彻底杜绝因 OCR 空格导致的搜不到或不高亮问题。

## [1.5.0] - 2026-12-06

### Added
- **零负担内置图片搜索套件**：
  - **OCR 命中片段高亮**：搜索命中图片内 OCR 文字时，图片卡片底部自动浮现高亮片段条，一眼定位命中关键词。
  - **主色调「以色搜图」与视觉比例筛选**：入库时纯 Rust 自动提取图片 Top 3 主色调（红/橙/黄/绿/青/蓝/紫/黑白灰 8 色系）与画面比例（横图/竖图/方图/长截图），并对历史已有图片在后台静默补算索引；切换到「图片」筛选即出现色块与比例快捷筛选条。
  - **64-bit dHash 视觉相似图片查找**：右键任意图片卡片或在居中双栏预览点击「查找相似图片」，按汉明距离毫秒匹配构图相近的截图与图片。
- **KaTeX LaTeX 数学公式渲染**：QuickLook 独立预览窗、居中双栏预览与临时收集箱笔记全面支持 LaTeX 数学公式离线渲染，自动识别并支持行内公式（`$...$`、`\(...\)`）与块级公式（`$$...$$`、`\[...\]`、`\begin{equation|align|matrix|cases}` 等环境）。
- **文本预览模式实时编辑**：在 QuickLook 大窗预览与居中双栏右侧预览中，文本、代码与链接支持直接点击实时编辑，450ms 防抖自动保存并跨窗实时同步主面板，支持 `Ctrl+S` 立即保存与 `Ctrl+Enter` 直接粘贴最新内容。

### Fixed
- **修复独立 QuickLook 预览左右键跨视图错位 Bug**：消除切换内容筛选或布局模式时异步事件监听泄漏导致的旧索引跳转，打开预览时强制同步当前列表索引，并新增支持 `↑/↓` 上下切换。

### Improved
- **Alt+V 呼出动画与多分辨率 / 高 DPI 适配全面优化**：
  - 修复 `focus` 与 `shelf-shown` 双重触发导致入场动画中途卡顿重启的问题，并将数据刷新延后至 200ms GPU 动画结束后执行；去除 Tauri 下与原生 Win32 Acrylic 叠加的双重 CSS 模糊，大幅提升 2K/4K 帧率。
  - Windows 窗口几何定位改用单次原子 `SetWindowPos`，并修正全模式下的 `.max().min()` 边界钳位顺序，确保在 720p/1080p/2K/4K 及 125%/150%/200% DPI 屏幕下均不溢出、不跳闪。
- **主面板极简化**：剪贴板统计与暗黑模式归入设置页（新增「数据统计」标签页），布局切换按钮精简为纯图标，全 4 种界面模式功能图标完整不缺失。

## [1.4.0] - 2026-12-04

### Added
- **智能内容动作浮窗（Smart Action Pill）**：复制内容后自动在后台做零延迟纯本地实体识别，弹出毛玻璃胶囊动作条，一键触发上下文快捷操作，覆盖 12 类高频真实场景：
  - **学术文献**：DOI（浏览器打开 `doi.org` / 复制标准 DOI 链接）、arXiv（打开摘要页 / 直达 PDF）、PubMed PMID（打开 PubMed）。
  - **链接与邮箱**：独立链接或文本内嵌链接（浏览器打开 / 净化追踪参数并复制）、邮箱地址（写邮件 / 复制邮箱）。
  - **开发调试**：Unix 10/13 位时间戳（一键转为本地标准时间）、颜色色值（HEX/RGB 互转）、JSON（一键美化格式化）、URL 编码文本（一键解码）。
  - **本地路径与文本**：已存在的本地文件/文件夹路径（资源管理器定位）、纯算术表达式（自动计算结果并一键复制）、PDF 碎片换行文本（一键智能合并段落）。
- **交互防打扰设计**：动作浮窗采用 Win32 `WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW` 样式，**完全不抢当前窗口焦点**但支持直接点击；底部带平滑倒计时进度条，定时自动柔和淡出（支持 2.5s / 4s / 6s / 8s 配置），**鼠标悬停自动暂停倒计时**；触发智能动作浮窗时自动抑制普通复制提示，避免双弹窗冲突；支持在设置页按场景大类（学术/链接/开发/路径/文本）自由开关及一键预览。
- **临时笔记本收集箱模式（Scratchpad / Collector Inbox）**：独立可调大小常驻浮窗（支持顶栏按钮与托盘菜单一键打开），开启「自动收集」后，复制的每一段文本/链接/代码/OCR 文字都会自动追加为 Markdown 笔记块；支持「编辑 / Markdown 渲染预览」一键切换、SQLite 自动持久化防丢失、右键单卡或批量多选摘录、全文一键复制以及导出 `.md` 文件。
- **剪贴板历史自动清理策略优化**：设置页「隐私与数据」新增按保留天数自动清理策略（`永久保留 / 7 天 / 30 天 / 90 天 / 180 天`），启动时及后台每 10 分钟定时清理过期普通历史，并严格保护星标置顶与看板收藏条目永不误删；新增实时存储占用统计（SQLite 数据库体积、图片缓存数量与大小）及「立即清理」手动按钮。

### Improved
- **右键菜单与暗黑模式细节**：精简优化右键菜单分组并新增「摘录到收集箱笔记」快捷项；全面适配暗黑模式滚动条配色。

## [1.3.0] - 2026-12-03

### Added
- **Windows 本地离线图片 OCR 文字识别**：直接调用系统原生 `Windows.Media.Ocr` 引擎（零联网、零外部依赖），复制图片后后台自动识别文字并建索引，支持按图中文字直接搜索；同时支持在右键菜单、QuickLook 大窗与居中双栏预览中一键「提取图中文字 (OCR)」并粘贴。
- **智能规则引擎（Smart Rules）**：设置页新增「智能规则」可视化配置页，支持按内容类型 / 来源程序 / 关键词（逗号分隔多词「或」匹配，多条件「且」匹配）自动归类到指定看板、自动净化链接追踪参数（`utm_*`、`spm_id_from`、`fbclid` 等）、自动星标置顶或设置敏感自毁。
- **Markdown 格式渲染**：QuickLook 大窗与居中双栏预览内置安全 Markdown 渲染器（支持标题、粗斜体、代码块、列表、引用、链接与 GFM 表格），自动识别 Markdown 内容并支持一键切换「MD 渲染 / 源码」。
- **一键生成二维码（传手机）**：右键任意文本/链接/代码/颜色卡片，或在 QuickLook / 居中双栏预览中点击二维码按钮，立即弹出高对比度二维码弹窗并支持保存 PNG，手机扫码即传。
- **敏感信息自动脱敏与定时自毁**：自动识别 API Key（`sk-` / `ghp_` / `AKIA` / `AIza` / JWT / 私钥 / 密码键值对），卡片默认打码脱敏隐藏（可点眼睛临时查看），支持设置 30 秒 / 60 秒 / 5 分钟到期后后台自动销毁。
- **卡片星标置顶（Favorite）**：支持卡片右上角点星、右键或按 `F` 键置顶，星标条目永久固定在历史最前且不被历史上限或一键清空误删；顶栏新增「★ 置顶」快捷筛选。
- **多选批量操作**：支持 `Ctrl+点击` 多选、`Shift+点击` 连续范围选择，底部弹出批量操作条，一键「批量加入队列 / 批量合并粘贴 / 批量归类看板 / 批量删除」。
- **剪贴板数据统计小面板**：顶栏新增统计入口，展示今日/近 7 天/总计/累计字符数、近 7 天趋势柱状图、内容类型占比与高频来源软件 Top 6。
- **跨窗拖拽入队与拖拽交互全面优化**：支持将主面板卡片直接拖拽落入打开的独立连续粘贴队列窗口（基于 Rust 跨窗拖拽状态中转，100% 稳定），全视图卡片拖拽交换位置，并升级独立队列窗默认快捷键为 `Alt+Shift+V`（Rust 直接出队粘贴 + 主动释放修饰键）。

### Improved
- **屏蔽进程 / 指定程序管理全面升级**：支持 Win32 枚举当前正在运行的桌面程序并带真实图标一键勾选屏蔽、胶囊标签管理、常见隐私软件预设，以及右键任意卡片一键屏蔽该来源程序。

## [1.2.0] - 2026-12-03

### Added
- **4 种可切换的显示与排列模式**：支持在设置页「窗口与尺寸」可视化切换，或通过主面板右上角布局按钮 / 快捷键 `Ctrl+L` 随时快速切换：
  - **底部 / 顶部横向卡片流**（`bottom` / `top`）：经典 macOS Paste 风格，支持底部或顶部停靠与边缘拖拽调高。
  - **左 / 右侧边抽屉**（`side-left` / `side-right`）：全高竖向抽屉，紧凑竖向卡片流与垂直虚拟滚动，支持边缘拖拽调宽，适合带鱼屏、双屏与编码对照。
  - **居中双栏聚焦面板**（`center-spotlight`）：屏幕居中圆角浮窗（`780×500px`），左栏高密列表（`↑/↓` 极速切换）+ 右栏实时大图/全文/代码/链接/文件/色块预览。
  - **鼠标就近紧凑浮窗**（`cursor-popover`）：直接在鼠标指针旁弹出紧凑竖向浮窗（`340×420px`），智能防出界定位，大屏/多屏零眼球移动。
- **常驻钉住窗口（Keep Open / Pin Window）**：面板右上角新增图钉开关（及设置页开关），开启后点击外部软件或粘贴时主面板不自动收起，并智能追踪最新外部目标窗口句柄，方便连续拖拽或参照粘贴多条内容。

### Improved
- **分方向丝滑显示动画**：为底部上滑、顶部下滑、右侧左滑、左侧右滑、居中/鼠标浮窗弹性缩放淡入以及 Spotlight 预览切换定制 GPU 加速入场动画，结合隐藏态零闪帧控制，呼出与切换流畅无闪烁。
- **独立 QuickLook 窗口定位优化**：非底部模式呼出 QuickLook 时居中显示，释放更多可用预览空间。

## [1.1.0] - 2026-12-03

### Added
- **复制轻提示（Copy Toast）**：按 `Ctrl+C` 复制时弹出极简毛玻璃胶囊提示，采用 Win32 `WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW` 实现完全不抢焦点、鼠标穿透、零打扰；支持在设置页自由开关及切换位置（顶部居中 / 底部居中 / 右下角 / 跟随鼠标）并一键预览。
- **卡片自定义别名与正文编辑**：右键任意卡片可编辑自定义别名（清晰展示在卡片顶部标题）及正文内容，并支持按别名实时搜索。
- **右键快捷动作（Open & Transform）**：链接卡片支持「在浏览器中打开」，文件卡片支持「在资源管理器中定位」，文本/代码卡片支持一键「去换行合并 / JSON 格式化 / 全转大写 / 全转小写」并直接粘贴。
- **极简复制/粘贴轻音效**：基于 Web Audio API 零体积合成柔和微提示音，可在设置页自由开关。
- **一键备份与恢复（JSON）**：支持在设置页「隐私与存储」导出固定看板、已收藏卡片与偏好设置，并一键导入恢复。

## [1.0.0] - 2026-12-02

### Added
- **macOS Paste 风格底部横向卡片流**：原生 Windows 11 Acrylic 毛玻璃、暗黑/浅色/跟随系统主题、零 DWM 白边优化。
- **多显示器 Per-Monitor DPI 自适应**：在鼠标所在显示器底部精准呼出，支持顶部边缘拖拽调高及设置页预设/滑块自由调节面板、卡片与预览窗尺寸。
- **自动提取来源应用真实图标与品牌主色**：调用 Win32 `ExtractIconExW` 缓存应用图标并提取主色，支持切换「按来源应用主色 / 按内容类型配色」。
- **多格式内容与图片预览**：支持文本、代码、链接、颜色色块、文件列表及 PNG/JPG/WebP/GIF/BMP/ICO/TIFF/SVG 图片采集与原生 `likepaste-img://` 低内存流式预览。
- **独立居中 QuickLook 大窗预览**：按 `Space` 弹出独立预览窗，支持 `← / →` 方向键实时切换条目并与底部卡片流联动。
- **固定看板（Pinboards）与卡片拖拽**：支持新建、右键编辑（改名/换色）、删除、拖拽排序看板，以及卡片拖拽归类、看板内拖拽排序与跨应用拖出内容。
- **全键盘流与快捷键自定义**：直接打字即搜索、`Alt+1~9` 秒贴、Paste Stack 连续粘贴队列、设置页可视化录制并热更新快捷键。
- **隐私保护与系统集成**：支持密码管理器忽略列表、`ExcludeClipboardContentFromMonitorProcessing` 隐私标记、Windows 系统托盘右键菜单与开机自动启动。
- **多层内存优化**：前端水平虚拟列表、分页懒加载、SQLite 2 MB 缓存限流，以及隐藏时 Win32 `EmptyWorkingSet` 物理内存回收。
