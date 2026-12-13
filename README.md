<div align="center">

<img src="docs/assets/img/icon.png" alt="LikePaste Logo" width="96" height="96" />

# LikePaste

**Local-First Windows Clipboard & Multi-Spatial Desktop Cards Workspace**

[![Version](https://img.shields.io/badge/version-v2.2.1-3B82F6.svg)](https://github.com/Muyky/LikePaste/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078D6.svg)](#)
[![License](https://img.shields.io/badge/license-MIT-10B981.svg)](LICENSE)
[![Offline](https://img.shields.io/badge/privacy-100%25%20Local%20Offline-8B5CF6.svg)](#)

[Website](https://muyky.github.io/LikePaste/) | [Visual Showcase](#visual-showcase) | [English](#english) | [中文](#中文文档)

</div>

---

## Visual Showcase / 实机演示

Click any CleanShot-styled preview below to watch the real Windows 11 capture or try the interactive simulator on the [LikePaste Website](https://muyky.github.io/LikePaste/)：

| 6 Panel Layouts (`Ctrl+L`) · 6 种面板布局 | Multi-Spatial Forms (`Card ⇄ Capsule ⇄ Strip`) · 多空间形态 |
| :---: | :---: |
| [![6 Panel Layouts](docs/assets/media/demo-layouts-poster.jpg)](https://muyky.github.io/LikePaste/#sim-layouts) | [![Multi-Spatial Forms](docs/assets/media/demo-spatial-poster.jpg)](https://muyky.github.io/LikePaste/#sim-spatial) |
| **Screenshot Quick Access & Desktop Pin · 截图贴图** | **Zero-Focus Smart Action Pill · 网页链接识别** |
| [![Screenshot Quick Access & Pin](docs/assets/media/demo-pin-image-poster.jpg)](https://muyky.github.io/LikePaste/#demo-pin) | [![Smart Action Pill](docs/assets/media/demo-smart-link-poster.jpg)](https://muyky.github.io/LikePaste/#sim-labs) |

---

## English

**LikePaste** is a lightweight, local-first clipboard manager and multi-spatial desktop card workspace for Windows built with **Tauri v2 + Rust + React 19**. Browse history in a high-contrast card stream, then pin any card straight onto your desktop as a sticky note, collapse it into a floating capsule, or tuck it into an auto-peeking edge strip—all stored 100% offline on your machine.

### Key Highlights

- **Card-First Interface (6 Adaptive Layouts)**: Bottom/Top horizontal shelves, Left/Right full-height drawers, Center Spotlight dual-pane, and Cursor Popover (`Ctrl+L` to cycle). Color cards by source app accent or content type, and adjust card width live with `Ctrl+Wheel` (with lock support) across multi-monitor & Per-Monitor DPI setups.
- **Multi-Spatial Desktop Forms & Fluid Conversion**: Pin any card type (Image, Markdown, Text, Code, Link, Color, Files) to the desktop as a sticky note (6 soft tones, 4-corner resize), fold it into a floating capsule, or tuck it to the left/right screen edge as an unobtrusive **Edge Strip** that peeks on hover and auto-hides during fullscreen video/games. Everything persists across restarts.
- **Offline Bilingual OCR & Live Text**: Powered by native `Windows.Media.Ocr` for background image text indexing and word-level Live Text selection inside the `Space` QuickLook viewer (with up to 800% anchored zoom).
- **WYSIWYG Markdown & Math**: TipTap v2 editor with KaTeX math rendering, `highlight.js` syntax highlighting, standalone New Card window (`Ctrl+N`), and one-click LaTeX → Word native MathML conversion.
- **Smart Action Pill & Paste Stack**: Quiet no-focus floating actions for URLs, DOI/arXiv/PMID, timestamps, JSON, colors, paths, and math; sequential FIFO Paste Stack (`Alt+Shift+V`) and persistent Scratchpad Inbox.
- **Office Raw Format Snapshot**: Optional binary format preservation for Word, Excel, and PowerPoint with per-app paste strategies.
- **3-Step Onboarding & `Ctrl+/` Cheatsheet**: Guided first-launch setup plus an instant one-page shortcut & gesture cheatsheet synced with your custom hotkeys.
- **100% Local-First Privacy**: Stored locally in SQLite WAL and `%APPDATA%\com.likepaste.app\settings.json` (atomic writes + resilient merging). Zero telemetry, zero background network traffic (update checks run only on manual click).

### Installation

Download `LikePaste_2.2.1_x64-setup.exe` (NSIS installer) or `likepaste.exe` (portable executable) from [GitHub Releases](https://github.com/Muyky/LikePaste/releases).

### Common Shortcuts

| Shortcut / Gesture | Action |
| --- | --- |
| `Alt + V` | Show / hide LikePaste main panel (customizable) |
| `Ctrl + /` | Open one-page shortcuts & gestures cheatsheet |
| `Enter` / Double-Click | Paste to previous active window (`Shift + Enter` for plain text) |
| `Alt + 1~9` | Instant paste #1–#9 card |
| `Alt + Shift + V` | Paste next item from Paste Stack |
| `Space` | Open QuickLook preview (800% zoom & Live Text selection) |
| `Ctrl + F` / Type directly | Search history (including aliases & OCR image text) |
| `Ctrl + N` | Open standalone New Card window |
| `Ctrl + L` | Cycle 6 display layout modes |
| `Ctrl + Wheel` | Resize horizontal card width |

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

---

## 中文文档

**LikePaste** 是一款基于 **Tauri v2 + Rust + React 19** 构建的轻量级、本地优先的 Windows 剪贴板增强与多空间桌面卡片工作台。平时以高辨识卡片流静默收纳；需要对照时一键钉到桌面、折叠为悬浮胶囊，或收起为贴边微条（悬停即看）——所有历史、图片与 OCR 索引均 100% 离线存储在本地。

### 核心特性

- **高辨识卡片界面（6 种灵动布局）**：支持底部横向流、顶部横向流、左/右侧边抽屉、居中双栏 Spotlight 与鼠标就近浮窗（`Ctrl+L` 一键轮换）；支持按来源应用主色或内容类型配色、`Ctrl+滚轮` 实时调宽与多显示器 Per-Monitor DPI 自适应。
- **多空间桌面形态与自由转换**：任意卡片（图片 / Markdown / 文本 / 代码 / 链接 / 颜色 / 文件）均可一键钉到桌面成为便签（6 色底纸、四角调大小）、折叠为悬浮胶囊，或拖近屏幕左/右边缘收起为 **贴边微条（悬停即看）**，全屏游戏/视频时自动隐藏，重启后自动恢复。
- **Windows 离线双语 OCR & Live Text**：调用系统原生 `Windows.Media.Ocr` 引擎后台静默建索引，支持按图中文字搜索；`Space` 空格预览支持最高 800% 缩放与词级 Live Text 直接划选复制。
- **所见即所得 Markdown 与公式编辑**：内置 TipTap v2 单画布编辑器、KaTeX 数学公式与 `highlight.js` 代码高亮，支持独立窗口新建卡片（`Ctrl+N`）与 LaTeX → Word 原生 MathML 转换。
- **智能内容动作浮窗 & 连续粘贴队列**：复制链接、DOI / arXiv / PMID、时间戳、JSON、色值、本地路径或算式时弹出不抢焦点的动作胶囊；`Alt+Shift+V` 支持 FIFO 连续顺序粘贴，另有独立临时收集箱笔记（Scratchpad）。
- **Office 无损快照与格式清洗**：支持捕获 Word / Excel / PowerPoint 底层二进制快照，并可按目标应用配置智能合并格式、保留原样或纯文本粘贴。
- **首次启动 3 步引导 & 一页式快捷键速查**：新用户首次打开自动展示 3 步极简引导；随时按 `Ctrl+/` 打开动态同步自定义热键的一页式快捷键与手势速查卡。
- **100% 本地隐私与无损升级**：SQLite WAL + `%APPDATA%\com.likepaste.app\settings.json` 原子双写持久化，覆盖升级不丢配置；支持进程屏蔽、敏感凭据自动脱敏自毁、本地日志轮转及一键完整 JSON 备份恢复；仅在用户手动点击「检查更新」时访问 GitHub Releases API。

### 安装与使用

1. 前往 [GitHub Releases](https://github.com/Muyky/LikePaste/releases) 下载最新安装包或绿色版：
   - 安装包：`LikePaste_2.2.1_x64-setup.exe`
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

### 开源许可

基于 [MIT License](LICENSE) 开源，第三方依赖许可详见 [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt)。
