# Changelog

All notable changes to **LikePaste** will be documented in this file.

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
