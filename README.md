<div align="center">

# LikePaste

**Local-First, Modern Windows Clipboard Manager & Desktop Sticky Cards Workspace**

[![Version](https://img.shields.io/badge/version-v2.2.0-3B82F6.svg)](https://github.com/Muyky/LikePaste/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078D6.svg)](#)
[![License](https://img.shields.io/badge/license-MIT-10B981.svg)](LICENSE)
[![Offline](https://img.shields.io/badge/privacy-100%25%20Local%20Offline-8B5CF6.svg)](#)

[官网 / Website](https://muyky.github.io/LikePaste/) | [中文](#中文文档) | [English](#english-documentation)

</div>

---

## 中文文档

**LikePaste** 是一款基于 **Tauri v2 + Rust + React 19** 构建的轻量级、本地优先的 Windows 剪贴板增强与桌面便签工作台。所有剪贴板历史、图片缓存、OCR 文字索引与偏好设置均 100% 离线存储在本地，兼顾原生级响应速度与流畅的视觉体验。

### 核心特性

- **6 种灵动显示布局**：支持底部横向流、顶部横向流、左/右侧边抽屉、居中双栏 Spotlight 与鼠标就近浮窗（`Ctrl+L` 一键轮换），完整适配多显示器与 Per-Monitor DPI。
- **Windows 离线双语 OCR & Live Text**：调用系统原生 `Windows.Media.Ocr` 引擎后台静默建索引，支持按图中文字搜索；`Space` 空格预览支持最高 800% 缩放与词级 Live Text 直接划选复制。
- **全类型桌面便签、胶囊与贴边微条**：任意卡片（图片 / Markdown / 文本 / 代码 / 链接 / 颜色 / 文件）均可一键钉到桌面或转为紧凑胶囊，拖近屏幕左/右边缘自动收起为不遮挡画面的贴边微条（悬停即看，全屏游戏/视频自动隐藏）。
- **所见即所得 Markdown 与公式编辑**：内置 TipTap v2 单画布编辑器、KaTeX 数学公式与 `highlight.js` 代码高亮，支持独立窗口新建卡片（`Ctrl+N`）与 LaTeX → Word 原生 MathML 转换。
- **智能内容动作浮窗 & 连续粘贴队列**：复制链接、DOI / arXiv / PMID、时间戳、JSON、色值、本地路径或算式时弹出不抢焦点的动作胶囊；`Alt+Shift+V` 支持 FIFO 连续顺序粘贴，另有独立临时收集箱笔记（Scratchpad）。
- **Office 无损快照与格式清洗**：支持捕获 Word / Excel / PowerPoint 底层二进制快照，并可按目标应用配置智能合并格式、保留原样或纯文本粘贴。
- **首次启动 3 步引导 & 一页式快捷键速查**：新用户首次打开自动展示 3 步极简引导；随时按 `Ctrl+/` 打开动态同步自定义热键的一页式快捷键与手势速查卡。
- **100% 本地隐私与无损升级**：SQLite WAL + `%APPDATA%\com.likepaste.app\settings.json` 原子双写持久化，覆盖升级不丢配置；支持进程屏蔽、敏感凭据自动脱敏自毁、本地日志轮转及一键完整 JSON 备份恢复；仅在用户手动点击「检查更新」时访问 GitHub Releases API。

### 安装与使用

1. 前往 [GitHub Releases](https://github.com/Muyky/LikePaste/releases) 下载最新安装包或绿色版：
   - 安装包：`LikePaste_2.2.0_x64-setup.exe`
   - 绿色单文件：`likepaste.exe`
2. 首次启动会自动弹出主面板与 3 步引导，之后可随时按 `Alt+V` 呼出。

### 常用快捷键

| 快捷键 / 手势 | 功能说明 |
| --- | --- |
| `Alt + V` | 全局呼出 / 隐藏 LikePaste 主面板（可自定义） |
| `Ctrl + /` | 打开一页式快捷键与手势速查卡 |
| `Enter` / 双击 | 立即粘贴到上一个活动窗口（`Shift + Enter` 纯文本粘贴） |
| `Alt + 1~9` | 秒贴当前列表第 1~9 张卡片 |
| `Alt + Shift + V` | 连续粘贴队列（Paste Stack）下一条 |
| `Space` | 打开独立 QuickLook 大窗预览（支持缩放与 Live Text 选字） |
| `Ctrl + F` / 直接打字 | 搜索历史记录（含自定义别名与图内 OCR 文字） |
| `Ctrl + N` | 打开独立「新建卡片」窗口 |
| `Ctrl + L` | 轮换 6 种界面布局模式 |
| `Ctrl + 滚轮` | 调节横向卡片宽度（支持在顶栏锁定） |

### 从源码构建（Windows PowerShell 5.1）

环境要求：Node.js 20+、pnpm、Rust 工具链、WebView2（Windows 10/11 自带）。

```powershell
pnpm.cmd install
pnpm.cmd build
$env:PATH = "$env:USERPROFILE\.cargo\bin;" + $env:PATH
pnpm.cmd tauri build
```

---

## English Documentation

**LikePaste** is a lightweight, local-first clipboard manager and desktop sticky-card workspace for Windows built with **Tauri v2 + Rust + React 19**. All clipboard history, images, OCR indexes, and preferences stay 100% offline on your machine.

### Key Highlights

- **6 Flexible Layouts**: Bottom/Top horizontal shelves, Left/Right full-height drawers, Center Spotlight dual-pane, and Cursor Popover (`Ctrl+L` to cycle), with full multi-monitor & Per-Monitor DPI awareness.
- **Offline Bilingual OCR & Live Text**: Powered by native `Windows.Media.Ocr` for background image text indexing and word-level Live Text selection inside the `Space` QuickLook viewer (with up to 800% anchored zoom).
- **Desktop Sticky Cards, Capsules & Auto-Peeking Edge Strips**: Pin any card type to the desktop, collapse into a floating capsule, or tuck to the left/right screen edge as an unobtrusive strip that peeks on hover (auto-hides during fullscreen apps/games).
- **WYSIWYG Markdown & Math**: TipTap v2 editor with KaTeX math rendering, `highlight.js` syntax highlighting, standalone New Card window (`Ctrl+N`), and LaTeX → Word native MathML conversion.
- **Smart Action Pill & Paste Stack**: Non-intrusive floating actions for URLs, DOI/arXiv/PMID, timestamps, JSON, colors, paths, and math; sequential Paste Stack (`Alt+Shift+V`) and persistent Scratchpad Inbox.
- **Office Raw Snapshot**: Optional binary format preservation for Word, Excel, and PowerPoint with per-app paste strategies.
- **3-Step Onboarding & `Ctrl+/` Cheatsheet**: Guided first-launch setup plus an instant one-page shortcut & gesture cheatsheet synced with your custom hotkeys.
- **Local-First Privacy**: Stored locally in SQLite WAL and `%APPDATA%\com.likepaste.app\settings.json`. Zero telemetry, zero background network traffic (update checks run only on manual click).

### Installation

Download `LikePaste_2.2.0_x64-setup.exe` (NSIS installer) or `likepaste.exe` (portable executable) from [GitHub Releases](https://github.com/Muyky/LikePaste/releases).

### Build from Source (Windows PowerShell 5.1)

Prerequisites: Node.js 20+, pnpm, Rust toolchain, WebView2.

```powershell
pnpm.cmd install
pnpm.cmd build
$env:PATH = "$env:USERPROFILE\.cargo\bin;" + $env:PATH
pnpm.cmd tauri build
```

### License

Released under the [MIT License](LICENSE). Third-party dependency notices are documented in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
