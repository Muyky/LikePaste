<div align="center">

<img src="docs/assets/img/icon.png" alt="LikePaste Logo" width="96" height="96" />

# LikePaste

**Paste the way you like.**

*A lightweight (< 6 MB installer), 100% local clipboard manager for Windows.*

[![Version](https://img.shields.io/badge/version-v2.4.2-3B82F6.svg)](https://github.com/Muyky/LikePaste/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078D6.svg)](#)
[![License](https://img.shields.io/badge/license-MIT-10B981.svg)](LICENSE)
[![Offline](https://img.shields.io/badge/privacy-100%25%20Local%20Offline-8B5CF6.svg)](#)

[Website](https://muyky.github.io/LikePaste/) | [Visual Showcase](#visual-showcase) | [English](#english) | [中文说明](#中文说明)

</div>

---

## Visual Showcase

Click any preview below to watch the Windows 11 demo or try the interactive sandboxes on [the project website](https://muyky.github.io/LikePaste/):

| 6 Panel Layouts (`Ctrl+L`) | Desktop Notes, Capsules & Edge Strips |
| :---: | :---: |
| [![6 Panel Layouts](docs/assets/media/demo-layouts-poster.jpg)](https://muyky.github.io/LikePaste/#sim-layouts) | [![Desktop Notes, Capsules & Edge Strips](docs/assets/media/demo-spatial-poster.jpg)](https://muyky.github.io/LikePaste/#sim-spatial) |
| **Screenshot Quick-Pin Overlay** | **Smart Link & Action Pill** |
| [![Screenshot Quick-Pin Overlay](docs/assets/media/demo-pin-image-poster.jpg)](https://muyky.github.io/LikePaste/#demo-pin) | [![Smart Link & Action Pill](docs/assets/media/demo-smart-link-poster.jpg)](https://muyky.github.io/LikePaste/#sim-labs) |

---

## English

Built with **Rust + Tauri v2 + React 19**, LikePaste keeps your clipboard history visual, fast, and strictly on your own machine. No accounts, no cloud sync, no background telemetry.

### What it actually does

1. **A card stream that fits your screen, not the other way around**
   Press `Alt+V` to bring up your copied text, images, code, links, colors, and files as color-coded cards. Switch between **6 layouts** (`Ctrl+L`)—Bottom/Top bar, Left/Right drawer, Spotlight, or Cursor Popover—and resize cards on the fly with `Ctrl+Wheel`.

2. **Pin any card onto your desktop**
   Need to keep a screenshot, checklist, or snippet visible while working in another window? Drag it out (`Ctrl+Drag`) or click Pin to turn it into a floating **Sticky Note**. When you need your screen back, fold it into a tiny **Capsule** or tuck it onto the screen edge as an **18px Edge Strip** that peeks out when you hover—and hides automatically when you're in a fullscreen game or video.

3. **Quiet helpers for screenshots and links**
   Take a screenshot or copy multiple images, and a small quick-access bar lets you pin them side-by-side without overlapping. Copy a URL, DOI, timestamp, or minified JSON, and a subtle pill offers to open, clean, or format it without stealing focus from what you're typing.

4. **Multi-format `Space` QuickLook & offline OCR**
   Hit `Space` on any card to open a clean preview window—zoom images up to **800%** to inspect pixel details, view syntax-highlighted code, rendered Markdown/KaTeX, or color swatches. Windows' built-in `Windows.Media.Ocr` indexes text inside images 100% offline so you can search screenshots by text or select words directly inside QuickLook (Live Text).

### Also built in

- **Markdown & math notes**: Edit rich Markdown cards with syntax highlighting and KaTeX math, or convert LaTeX into native editable Word equations in one click.
- **Paste Stack (`Alt+Shift+V`)**: Copy 3–5 fields in a row, then paste them one by one into a form in FIFO order.
- **Office format cleanup**: Keep native Word/Excel formatting when pasting into Office, or auto-strip it to plain text in code editors.
- **Safe & local**: Everything lives in SQLite and `%APPDATA%\com.likepaste.app\settings.json`. Single deletes are instant (no annoying confirmation dialogs), and `Ctrl+Z` brings deleted cards right back.

### What’s New in v2.4.2 & Next Phase

- **True Light/Dark Persistent Acrylic & Contrast**: Fixed Windows 11 persistent Acrylic blur (`accent_flags = 0`, `DWMSBT_AUTO`, theme-matched DWM dark mode), added live `system` theme native surface sync, and balanced `glass`/`frost` opacity for readable text.
- **Data Safety & ZIP Backup v2**: Added Markdown WYSIWYG auto-fallback to source mode for GFM tables/LaTeX display math, upgraded ZIP backup/restore to v2 (full `pinned_cards`, rich text, OCR layouts, board sort order, atomic write & size limits), and protected Scratchpad against save-failure loss.
- **6-Step Bilingual Onboarding & Unified Size Lock**: Added Step 0 language selection (`简体中文` / `English`), bundled the official app logo in Settings & Onboarding, and aligned the main-panel `Lock Panel Sizes` toggle across all 6 layouts' wheel/drag resize.
- **Keyboard, Win32 & Security Hardening**: Isolated ImageStudio/QuickLook/QR shortcuts, prioritized delete-confirmation keys, pre-allocated clipboard `HGLOBAL` before `EmptyClipboard`, minimized Tauri capabilities & release permissions, added PR CI, and cleaned up dead code.
- **v2.4.0–v2.4.1 Foundation**: Unified Markdown WYSIWYG & Proposal A desktop pinned cards, native multi-file `CF_HDROP`, dynamic Windows EcoQoS, `1600px` proxy Image Studio, and redesigned `780×600` Settings.
- **Next Phase (`v2.5+`)**: EcoPaste-inspired modular Rust/React architecture split & grouping/sync groundwork, plus a Dropover-inspired temporary desktop Drop Shelf.

### Quick Start

1. Download **`LikePaste_2.4.2_x64-setup.exe`** (installer) or **`LikePaste_portable.exe`** (portable, uses Windows built-in WebView2 and shares `%APPDATA%\com.likepaste.app`) from [GitHub Releases](https://github.com/Muyky/LikePaste/releases).
2. Run it—a standalone **6-step interactive guide** walks you through language selection, layouts, QuickLook, floating capsules, modules, and startup.
3. Press `Alt+V` anytime to open the panel, or `Ctrl+/` to view the full shortcut cheatsheet.

### Everyday Shortcuts

| Shortcut / Gesture | What it does |
| --- | --- |
| `Alt + V` | Show or hide LikePaste (customizable) |
| `Enter` / Double-Click | Paste into the previous window (`Shift + Enter` for plain text) |
| `Alt + 1~9` | Paste card #1–#9 immediately |
| `Alt + Shift + V` | Paste the next item in Paste Stack |
| `Space` | Open QuickLook preview (up to 800% zoom & Live Text) |
| `Ctrl + L` | Cycle through the 6 layouts |
| `Ctrl + Z` | Undo last delete |
| `Ctrl + /` | Open the one-page shortcut cheatsheet |

### Troubleshooting / FAQ

- **Windows SmartScreen warning ("Windows protected your PC")**: Click **More info** → **Run anyway**. Open-source community builds are currently unsigned; you can also build from source below.
- **App won't open after a crash or update (without losing your data)**:
  1. Check the system tray (`^`) or press `Alt+V` (in v2.2.3+, relaunching wakes the existing panel).
  2. If a previous process is stuck, end `likepaste.exe` in Task Manager and delete only the WebView2 cache at `%LOCALAPPDATA%\com.likepaste.app\EBWebView` (zero history loss).
  3. To reset only UI/window settings while keeping all history and images, rename `%APPDATA%\com.likepaste.app\settings.json` to `settings.json.bak` and relaunch.
- **Auto-paste doesn't work in Administrator windows**: Windows UIPI blocks non-elevated apps from sending keystrokes to Administrator windows. LikePaste still copies the item to your clipboard—just press `Ctrl+V` manually (or run LikePaste as Administrator).
- **`Alt+V` shortcut doesn't respond**: Another app or IME may already claim `Alt+V`. Right-click the tray icon → **Open Settings → Shortcuts** to bind a different key.
- **Portable vs. Installer data & logs**: Both share `%APPDATA%\com.likepaste.app` (`likepaste.db`, `images/`, `settings.json`) and rely on Windows' built-in WebView2, so upgrading keeps your history. If something goes wrong, check `%APPDATA%\com.likepaste.app\logs\likepaste.log`.

### Build from Source (Windows PowerShell 5.1)

Requires Node.js 20+, pnpm, Rust, and WebView2 (pre-installed on Windows 10/11).

```powershell
pnpm.cmd install
pnpm.cmd build
$env:PATH = "$env:USERPROFILE\.cargo\bin;" + $env:PATH
pnpm.cmd tauri build
```

### License

[MIT License](LICENSE). Third-party notices are in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).

---

## 中文说明

**LikePaste** 是一个安装包**不到 6 MB**、基于 **Rust + Tauri v2** 开发的 Windows 本地剪贴板工具。没有账号体系、不联网同步、不占多余内存——所有复制过的文字、图片、代码、链接和文件都只保存在你自己的电脑里。

### 它能帮你解决什么问题？

1. **找历史记录不用翻列表，一眼就能看清**
   按 `Alt+V` 呼出卡片流，按来源软件或内容类型自动配色。你可以用 `Ctrl+L` 随时切换 **6 种布局**（底部/顶部横栏、左右侧边抽屉、居中双栏 Spotlight、鼠标就近浮窗），还能用 `Ctrl+滚轮` 直接调卡片宽度。

2. **需要对照看的东西，直接钉到桌面上**
   写代码或写文档时经常要对照截图、命令行或待办清单？按住 `Ctrl` 把卡片拖出来（或点一下钉桌面），它就会变成一张悬浮**桌面便签**。嫌占地方时，可以一键折叠成小**胶囊**，或者拖到屏幕左右边缘收成一条 **18px 贴边微条**——鼠标划过去才滑出来看，打游戏或看全屏视频时会自动躲起来。

3. **截图和复制链接时，顺手帮你省一步**
   截图或一次复制多张图片后，角落会弹出小浮窗，点一下就能把图片**不重叠地并排贴在旁边**；复制网页链接、DOI、时间戳或压缩 JSON 时，会静默弹出一个不抢焦点的动作胶囊，一键直达浏览器、去追踪参数或格式化。

4. **按 `Space` 多格式空格预览 & 离线搜图文字（OCR）**
   选中任意卡片按一下 `Space`，就能弹出大图/大窗预览：图片支持最高 **800%** 无损放大看细节，代码自动高亮，Markdown/公式与色值一目了然。配合系统自带的 `Windows.Media.Ocr` 引擎（免下载模型、100% 离线），不仅能直接搜索图片里的文字，还能在预览窗里直接划选复制图中文字（Live Text）。

### 还有哪些顺手的小功能？

- **Markdown 与公式笔记**：内置编辑器支持代码高亮和 KaTeX 数学公式，写完的公式能一键转成 Word 原生可编辑公式。
- **顺序粘贴（`Alt+Shift+V`）**：填表时先连续复制姓名、邮箱、电话，再按顺序一条条往表单里贴。
- **Office 格式自适配**：从 Word / Excel 复制的内容，贴回 Office 时保留原格式，贴进代码编辑器自动变纯文本。
- **误删秒撤回**：删单条卡片不用反复弹窗确认，删错了按 `Ctrl+Z` 立刻恢复；API Key 等敏感内容会自动打码并支持定时自毁。

### v2.4.2 更新亮点与下阶段计划

- **浅/深色持久毛玻璃与对比度优化**：修复 Windows 11 持久 Acrylic（`accent_flags = 0`、`DWMSBT_AUTO`、同步 DWM 深浅色），新增 `system` 主题实时原生重涂，并平衡 `glass`/`frost` 透明度与文字可读性。
- **数据安全与全量 ZIP 备份 v2**：检测到 GFM 表格或 LaTeX 块级公式时自动回退源码模式避免静默丢失；ZIP 备份升级至 v2（完整导出/恢复贴图卡、富文本、OCR 版式、看板排序、原子写入与体积上限）；收集箱保存失败时保留未保存内容。
- **6 步双语引导与统一尺寸锁**：新手引导新增第 0 步语言选择（`简体中文` / `English`），设置页与引导页换用正式软件 Logo，统一「锁定面板尺寸」保护全部 6 种主面板形态的滚轮与边缘拖拽。
- **键盘、Win32 与安全加固**：隔离 ImageStudio / QuickLook / 二维码弹窗快捷键，前置删除确认键序，写剪贴板图片前先校验 48MP 并预分配 `HGLOBAL`，最小化权限与发布工作流，补齐 PR CI 并清理死代码。
- **v2.4.0–v2.4.1 核心底座**：统一 Markdown 所见即所得与方案 A 桌面卡片贴 UI、原生多文件 `CF_HDROP`、动态 EcoQoS、`1600px` 代理 Image Studio 与新版 `780×600` 设置窗。
- **下阶段计划（`v2.5+`）**：借鉴 EcoPaste 推进模块化代码架构拆分与分组同步底座，并规划对标 Dropover 的桌面临时拖放暂存架（Drop Shelf）。

### 快速上手

1. 前往 [GitHub Releases](https://github.com/Muyky/LikePaste/releases) 下载：
   - 安装版：`LikePaste_2.4.2_x64-setup.exe`（覆盖安装会保留全部历史与设置）
   - 绿色版：`LikePaste_portable.exe`（免安装便携版，依赖系统内置 WebView2，与安装版共用 `%APPDATA%\com.likepaste.app` 数据目录）
2. 打开后会弹出独立 **6 步交互式新手引导**（先选语言，再实操体验复制预览与动态胶囊），随时按 `Alt+V` 呼出主界面，按 `Ctrl+/` 查看完整快捷键速查卡。

### 常用快捷键

| 快捷键 / 手势 | 作用 |
| --- | --- |
| `Alt + V` | 呼出 / 隐藏主面板（可在设置里改） |
| `Enter` / 双击 | 粘贴到刚才的窗口（`Shift + Enter` 纯文本粘贴） |
| `Alt + 1~9` | 直接粘贴第 1~9 张卡片 |
| `Alt + Shift + V` | 按顺序粘贴队列里的下一条 |
| `Space` | 大图预览（支持最高 800% 缩放和划选图中文字） |
| `Ctrl + L` | 切换 6 种界面布局 |
| `Ctrl + Z` | 撤回刚才删除的卡片 |
| `Ctrl + /` | 打开一页式快捷键速查卡 |

### 常见问题与处理策略

- **Windows 弹出 SmartScreen 警告（“Windows 已保护你的电脑”）**：点击 **更多信息** → **仍要运行**。开源社区版暂未购买商业代码签名证书；如有顾虑也可按下方步骤自行从源码编译。
- **更新或异常退出后打不开软件（如何无损恢复、不丢数据）**：
  1. 先按 `Alt+V` 或点开右下角系统托盘 `^` 查看是否已在后台运行（v2.2.3 起再次双击 `.exe` 会自动唤起主面板）。
  2. 若旧进程残留卡住，打开任务管理器结束所有 `likepaste.exe` / `LikePaste_portable.exe` 后，只删除 WebView2 渲染缓存 `%LOCALAPPDATA%\com.likepaste.app\EBWebView` 再重启（**不会丢失任何剪贴板记录或图片**）。
  3. 若需仅重置界面/窗口配置而保留历史数据，将 `%APPDATA%\com.likepaste.app\settings.json` 改名为 `settings.json.bak` 后重启即可。
- **无法自动粘贴到管理员权限窗口**：受 Windows UIPI 安全隔离限制，普通权限软件无法向管理员窗口模拟 `Ctrl+V`。LikePaste 会自动退回为“仅复制到剪贴板”，此时手动按 `Ctrl+V` 即可（或以管理员身份运行 LikePaste）。
- **按 `Alt+V` 没反应**：可能与其他软件或输入法热键冲突，右键右下角托盘图标 → **打开设置 → 快捷键** 更换为其他组合键。
- **数据目录与异常日志**：安装版与便携版共用 `%APPDATA%\com.likepaste.app`（含 `likepaste.db`、`images/` 与 `settings.json`），覆盖升级会保留全部历史；排查问题可查看 `%APPDATA%\com.likepaste.app\logs\likepaste.log`。

### 从源码构建（Windows PowerShell 5.1）

需要 Node.js 20+、pnpm、Rust 工具链和 WebView2（Windows 10/11 自带）。

```powershell
pnpm.cmd install
pnpm.cmd build
$env:PATH = "$env:USERPROFILE\.cargo\bin;" + $env:PATH
pnpm.cmd tauri build
```

### 开源协议

基于 [MIT License](LICENSE) 开源，第三方依赖说明见 [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt)。
