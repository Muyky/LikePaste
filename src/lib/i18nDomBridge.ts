import { getSettings, subscribeSettingsUpdated } from './api';
import type { AppLanguage } from '../types';

let currentLang: AppLanguage = 'zh-CN';

export function isEnglishLanguage(): boolean {
  return currentLang.toLowerCase().startsWith('en');
}

const ZH_TO_EN_EXACT: Record<string, string> = {
  // Core navigation, buttons, actions
  '剪贴板历史': 'History',
  '偏好设置': 'Preferences',
  '保存': 'Save',
  '保存设置': 'Save Settings',
  '保存修改': 'Save Changes',
  '取消': 'Cancel',
  '确定': 'OK',
  '关闭': 'Close',
  '创建': 'Create',
  '添加': 'Add',
  '删除': 'Delete',
  '编辑': 'Edit',
  '完成': 'Done',
  '刷新': 'Refresh',
  '清空': 'Clear',
  '立即清空': 'Clear Now',
  '应用': 'Apply',
  '恢复默认': 'Reset Default',
  '恢复默认桌面': 'Reset to Desktop',
  '复制': 'Copy',
  '已复制': 'Copied',
  '已复制 ✓': 'Copied ✓',
  '复制全部': 'Copy All',
  '复制源码': 'Copy Code',
  '复制路径': 'Copy Path',
  '复制全部路径': 'Copy All Paths',
  '复制原链接': 'Copy Original URL',
  '复制成品': 'Copy Result',
  '去追踪参数复制': 'Copy Clean URL',
  '粘贴': 'Paste',
  '纯文本粘贴': 'Paste Plain Text',
  '纯文本': 'Plain Text',
  '合并粘贴': 'Merge & Paste',
  '合并粘贴全部': 'Merge & Paste All',
  '粘贴下一条': 'Paste Next',
  '依次粘贴': 'Paste Next',
  '预览': 'Preview',
  '返回预览': 'Back to Preview',
  '返回图片预览': 'Back to Image Preview',
  '预览效果': 'Preview',
  '渲染预览': 'Rendered',
  '编辑 Markdown': 'Edit Markdown',
  '打开链接': 'Open Link',
  '在浏览器打开': 'Open in Browser',
  '在浏览器中打开': 'Open in Browser',
  '在资源管理器中定位': 'Reveal in Explorer',
  '在资源管理器中显示原图': 'Show Image in Explorer',
  '在文件夹中定位最近备份': 'Reveal Latest Backup',
  '二维码': 'QR Code',
  '生成二维码': 'QR Code',
  '保存二维码 PNG': 'Save QR PNG',
  '手机扫码获取内容': 'Scan QR to Transfer',
  '手机扫码传输': 'Scan QR to Transfer',
  '星标': 'Star',
  '已星标': 'Starred',
  '星标置顶': 'Starred',
  '队列': 'Stack',
  '入队': 'Queue',
  '加入队列': 'Add to Stack',
  '移出队列': 'Remove from Stack',
  '倒序': 'Reverse',
  '看板': 'Pinboard',
  '归类看板': 'Pinboard',
  '归类到固定看板': 'Assign to Pinboard',
  '暂无看板': 'No Pinboards',
  '新建固定看板': 'New Pinboard',
  '编辑固定看板': 'Edit Pinboard',
  '删除看板': 'Delete Pinboard',
  '编辑名称与颜色': 'Edit Name & Color',
  '向左移动': 'Move Left',
  '向右移动': 'Move Right',
  '默认': 'Default',
  '全部': 'All',
  '全部类型': 'All Types',
  '全部颜色': 'All Colors',
  '全部比例': 'All Ratios',
  '文本': 'Text',
  '代码': 'Code',
  '链接': 'Link',
  '图片': 'Image',
  '颜色': 'Color',
  '文件': 'Files',
  '网页链接': 'Link',
  'PNG 图片': 'PNG Image',
  '富格式': 'Rich',
  '无损回放': 'Lossless',
  '追踪': 'Tracking',
  '锁定': 'Lock',
  '已锁定': 'Locked',
  '屏蔽': 'Ignore',
  '已屏蔽': 'Ignored',
  '收集': 'Collect',
  '自动收集': 'Auto-Collect',
  '自动收集中': 'Collecting',
  '自动摘录': 'Auto-Capture',
  '自动摘录中': 'Capturing',
  '摘录笔记': 'Inbox Note',
  '导出 .md': 'Export .md',
  '清空收集箱': 'Clear Inbox',
  '清空整个队列': 'Clear Stack',
  '反转队列顺序': 'Reverse Stack',
  '提字': 'Extract',
  '提取中': 'Extracting',
  '文字提取': 'Text Extract',
  '还原图片排版': 'Keep Layout',
  '智能合并断行': 'Smart Merge',
  '识别文字中...': 'Recognizing text...',
  '正在本地离线提取文字...': 'Extracting text offline...',
  '未提取到文字': 'No text extracted',
  '未在图片中识别到文字': 'No text detected in image',
  '正在加载预览...': 'Loading preview...',
  '正在加载图片...': 'Loading image...',
  '正在生成...': 'Generating...',
  '正在统计...': 'Calculating...',
  '正在保存 PNG...': 'Saving PNG...',
  '正在写入剪贴板...': 'Writing to clipboard...',
  '正在分析图内敏感信息...': 'Scanning sensitive info...',
  '正在按视觉指纹匹配相似图片...': 'Finding visually similar images...',
  '正在离线识别图片文字...': 'Running offline OCR...',
  '保存中': 'Saving',
  '· 保存中...': '· Saving...',
  '已保存': 'Saved',
  '刚刚': 'Just now',
  '永久': 'Never',
  '7天': '7d',
  '30天': '30d',
  '90天': '90d',
  '180天': '180d',
  '30 秒': '30s',
  '60 秒': '60s',
  '5 分钟': '5m',
  '仅脱敏不销毁': 'Mask Only',
  '未设置': 'Not set',
  '点击录制': 'Click to record',
  '请按下快捷键...': 'Press shortcut...',
  '点击后按下组合键': 'Click & press keys',
  '清除快捷键': 'Clear shortcut',
  '临时查看': 'Reveal',
  '临时查看原文': 'Reveal Original',
  '点击临时查看原文': 'Click to Reveal',
  '重新隐藏敏感内容': 'Hide Sensitive',
  '隐藏敏感原文': 'Hide Original',
  '临时显示敏感原文': 'Temporarily Reveal',
  '已自动脱敏隐藏敏感内容': 'Sensitive content automatically masked',
  '敏感信息已自动脱敏隐藏': 'Sensitive content masked',
  '••••••••••••（敏感内容已脱敏）': '•••••••••••• (Sensitive Masked)',
  '••••••••••••（敏感内容）': '•••••••••••• (Sensitive)',
  '退出相似搜索': 'Exit Similar Search',
  '没有匹配的剪贴板记录': 'No matching clipboard items',
  '复制任意文本、代码、图片、链接、颜色或文件，将自动出现在这里':
    'Copy any text, code, image, link, color, or file to see it here',
  '复制文本、代码、图片或文件后将自动出现在这里':
    'Copy text, code, images, or files to get started',
  '选择左侧条目查看实时预览': 'Select an item on the left to preview',
  '队列当前为空': 'Paste stack is empty',
  '队列暂无条目': 'No items in stack',
  '松开卡片即可加入连续粘贴队列': 'Drop card here to add to Paste Stack',
  '收集箱为空，开启「自动摘录」或输入 Markdown 笔记':
    'Inbox is empty. Enable Auto-Capture or write Markdown notes.',
  '自动保存 · 重启不丢失': 'Auto-saved · Persists across restarts',
  '已移动或删除': 'Moved or deleted',
  '空白便签': 'Empty Note',
  '桌面卡片': 'Desktop Card',
  '悬浮图片': 'Pinned Image',
  '悬浮贴图': 'Pin Image',
  '悬浮胶囊': 'Pin Capsule',
  '剪贴板图片': 'Clipboard Image',
  '简体中文': '简体中文',
  '默认中文界面': 'Default Chinese UI',

  // Settings sections, labels & descriptions
  '外观主题': 'Appearance Theme',
  '跟随系统': 'System',
  '浅色模式': 'Light',
  '暗黑模式': 'Dark',
  '窗口置顶': 'Pin Window on Top',
  '取消窗口置顶': 'Unpin Window from Top',
  '外观与显示': 'Appearance & Display',
  '粘贴与反馈': 'Paste & Feedback',
  '系统与节能': 'System & Efficiency',
  '面板交互与尺寸': 'Panel Behavior & Size',
  '底层性能': 'Under the Hood',
  '卡片顶部配色': 'Card Header Color',
  '来源应用': 'Source App',
  '内容类型': 'Content Type',
  '当前布局尺寸': 'Active Layout Size',
  '也可直接拖拽面板边缘调整': 'You can also drag panel edges directly',
  '预览窗与桌面胶囊尺寸': 'QuickLook & Desktop Capsule Sizes',
  '横向面板高度': 'Shelf Height',
  '横向面板宽度占比': 'Shelf Width Ratio',
  '侧边抽屉卡片高度': 'Drawer Card Height',
  '鼠标就近窗口宽度': 'Popover Width',
  '鼠标就近窗口高度': 'Popover Height',
  '紧凑列表卡片高度': 'Compact Row Height',
  '100% 本地离线 · 即时自动保存': '100% Offline · Auto-Saved',
  '已打开欢迎引导窗口。': 'Welcome guide window opened.',
  '先记住这个快捷键，再挑选顺手的形态与质感。': 'Remember this hotkey first, then pick your preferred layout and surface.',
  '实操体验：复制示例并预览': 'Copy Sample & Try QuickLook',
  '仅下方区域可选中复制': 'Selectable sample only',
  '选中下方链接按 Ctrl+C，体验角落弹出的动态动作胶囊：': 'Try selecting & copying this link to see the Smart Action capsule:',
  '# LikePaste 快速体验\n- 按 Alt+V 呼出剪贴板面板\n- 选中本卡片按 Space 预览 Markdown 渲染':
    '# LikePaste Quick Demo\n- Press Alt+V to open your clipboard\n- Select this card and press Space to preview Markdown',
  '呼出 / 隐藏主面板': 'to open or hide LikePaste',
  '已触发': 'Copied!',
  '2. 按住 Ctrl 拖出卡片（或右键「钉到桌面」），可转为桌面便签、悬浮胶囊或 18px 贴边微条。':
    '2. Hold Ctrl and drag a card out (or right-click → Pin) to turn it into a Desktop Note, Capsule, or 18px Edge Strip.',
  '3. 在桌面贴图/胶囊形态下按住 Ctrl 拖动，可直接作为文件拖入其他软件。':
    '3. In desktop pinned modes, holding Ctrl while dragging also drags it out as a real file.',
  '换一条': 'New Link',
  '提示：多次复制同一链接可能不重复触发，点「换一条」或删除原有记录即可再次体验。':
    'Tip: Repeatedly copying the exact same link skips the popup — click "New Link" or delete the old entry to replay.',
  'I. 形态与外观样式': 'I. Layout & Appearance',
  'II. 核心功能与空格预览演示': 'II. Core Features & QuickLook Demo',
  'III. 快捷提示胶囊 / 浮窗设置': 'III. Quick Capsule & Overlays',
  'IV. 高级功能与快捷键': 'IV. Advanced Modules & Shortcuts',
  'V. 更新提醒与开机自启': 'V. Updates & Startup',
  '按来源应用/类型自动配色，Ctrl+L 秒切 6 种形态。': 'Color-coded by app or type. Press Ctrl+L to cycle 6 layouts.',
  '卡片可钉桌面置顶对照，或折叠成胶囊与贴边微条。': 'Pin screenshots on desktop or tuck into 18px auto-peeking edge strips.',
  '免下载模型，直接搜索截图内文字并在预览窗划选。': 'Built-in Windows.Media.Ocr lets you search and copy image text offline.',
  '按一下空格键（Space）或点击按钮，体验预览效果。': 'Press Space or click the button to preview a sample Markdown note.',
  '主列表卡片保持简洁源码，按 Space 随时打开渲染视图、最高 800% 缩放看图或离线划选文字。': 'Cards stay compact in plain source text. Hit Space anytime to read rendered Markdown, zoom images up to 800%, or extract text offline.',
  '快捷浮窗与提示胶囊已默认开启，复制后可在角落一键处理且不抢焦点。': 'Quick floating helpers are enabled by default for instant actions without stealing focus.',
  '复制链接、DOI、时间戳或 JSON 时，在角落弹出轻量单行胶囊。': 'Copy a URL, DOI, timestamp, or JSON to open/clean/format in one click.',
  '截图或复制单张图片后，提供一键贴图、胶囊与下载圆钮。': 'After taking a screenshot or copying one image, quickly pin, capsule, or save it.',
  '复制文本后显示极简完成反馈提示。': 'Subtle feedback pill confirming clipboard capture.',
  '核心剪贴板、OCR、贴图与快捷浮窗，极致轻快。': 'Core clipboard, OCR, pins, capsule & image overlay.',
  '同时开启图片编辑、粘贴栈、收集箱与智能规则。': 'Also enables Image Studio, Paste Stack, Scratchpad & Rules.',
  '每日最多静默检查一次，仅顶部轻提示，不自动后台下载。': 'Silently check GitHub Releases at most once a day (no auto-download).',
  '所有剪贴板历史、图片与设置均 100% 保存在本地 SQLite 与 settings.json 中，无云端上传。': 'All history, images, and settings stay 100% local in SQLite & settings.json. Zero cloud uploads.',
  '界面语言': 'Display Language',
  '切换主面板、浮窗与预览窗的显示语言': 'Applies to the main panel, overlays, and previews',
  '跟随 Windows 系统深浅色或手动指定': 'Follow Windows appearance or choose manually',
  '覆盖 6 种主面板形态卡片与空格预览': 'Applies to all 6 panel layouts and QuickLook',
  '按来源应用主色或按内容类型区分': 'Color headers by source app or content type',
  '浅色': 'Light',
  '暗黑': 'Dark',
  '保留 Word / Excel / PowerPoint 原生格式（RTF / Biff12 / HTML），按 Shift+Enter 仍可纯文本粘贴':
    'Preserve native Word / Excel / PowerPoint formats (RTF / Biff12 / HTML); Shift+Enter still pastes plain text',
  '空格预览直接渲染 Markdown 并支持编辑；关闭后保持纯文本':
    'QuickLook renders Markdown with inline editing; turn off for pure plain text',
  '已开启统一浮层窗口': 'Unified overlay window ON',
  '已关闭统一浮层窗口': 'Unified overlay window OFF',
  '仅手动检查或开启更新提醒时查询 GitHub Releases，日常运行 100% 离线':
    'Only connects to GitHub Releases when checking for updates — daily use stays 100% offline',
  '卡片质感': 'Card Surface',
  '实色清晰': 'Solid Clear',
  '高对比度实色卡片，阅读最清晰': 'High-contrast solid cards for crisp reading',
  '轻盈毛玻璃': 'Light Glass',
  '柔和半透明与高光边框': 'Soft translucency with subtle edge highlights',
  '深度磨砂': 'Deep Frost',
  '更强背景透视与磨砂层次': 'Stronger backdrop blur and layered depth',
  '卡片顶部配色逻辑': 'Card Header Color Mode',
  '按来源应用主色（推荐）': 'By Source App Color (Recommended)',
  '自动提取软件真实图标主色，卡片视觉更具辨识度':
    'Automatically extracts accent colors from source app icons',
  '按内容类型配色': 'By Content Type',
  '文本/代码/链接/图片/文件使用统一类型色':
    'Uses consistent colors per content type (text, code, link, image, files)',
  '极简复制 / 粘贴提示音': 'Subtle Copy / Paste Sound',
  '复制与粘贴时播放轻柔微音效反馈': 'Play a gentle audio cue on copy and paste',
  '开机自动启动': 'Launch at Startup',
  '登录 Windows 时自动在后台静默启动并监听剪贴板':
    'Start silently in the background when signing into Windows',
  '常驻钉住主面板（Keep Open）': 'Keep Main Panel Open',
  '开启后点击外部软件时面板不自动收起，方便连续拖拽或参照粘贴':
    'Keep panel visible when clicking other apps for drag & reference',
  '默认以纯文本粘贴': 'Paste as Plain Text by Default',
  '双击或按 Enter 粘贴时自动去除富文本格式':
    'Strip rich formatting automatically on Enter or double-click',
  '保留 Office / 富文本原始格式快照': 'Preserve Office / Rich Raw Format Snapshot',
  '开启后在 Word / Excel / PowerPoint 中连续多次复制时，原样保存底层二进制格式（RTF / Biff12 / GVML / HTML），回放时完整保留公式、表格与排版；按 Shift+Enter 仍可纯文本粘贴。':
    'Saves native Office binary formats (RTF/Biff12/GVML/HTML) so repeated copies replay with full tables & equations. Shift+Enter still pastes plain text.',
  '智能内容动作浮窗（Smart Action Pill）': 'Smart Action Floating Pill',
  '复制链接/DOI/arXiv/时间戳/算式/JSON/PDF断行时弹出防抢焦浮窗，悬停暂停、定时淡出':
    'Shows a non-intrusive action pill for URLs, DOI/arXiv, JSON, timestamps, and math',
  '识别场景：': 'Categories:',
  '学术 DOI/arXiv/PMID': 'Academic DOI/arXiv/PMID',
  '链接与邮箱': 'Links & Emails',
  '时间戳/JSON/色值/解码': 'Time/JSON/Color/Decode',
  '本地路径': 'Local Paths',
  '算式与 PDF 断行': 'Math & PDF Line Fix',
  '弹出位置：': 'Position:',
  '右下角': 'Bottom Right',
  '左下角': 'Bottom Left',
  '右上角': 'Top Right',
  '左上角': 'Top Left',
  '顶部居中': 'Top Center',
  '底部居中': 'Bottom Center',
  '跟随鼠标': 'Near Cursor',
  '停留时长（滚轮可调）': 'Duration (Scrollable)',
  '拖动滑块或在此处滚动鼠标滚轮微调停留时长': 'Drag slider or scroll mouse wheel to adjust duration',
  '图片快捷悬浮窗（复制/截图后）': 'Image Quick Access Overlay',
  '复制或截图进入剪贴板时，在角落弹出无焦点缩略图卡片，一键贴图、编辑或保存 PNG':
    'Shows a corner thumbnail overlay after copying images for instant preview, pin, or save',
  '静默保存目录（保存时不自动弹出文件夹）': 'Silent Save Directory (No Explorer Popup)',
  '留空默认保存到桌面，如 D:\\Pictures\\LikePaste': 'Leave empty for Desktop, e.g. D:\\Pictures\\LikePaste',
  '复制轻提示（Copy Toast）': 'Copy Toast Notification',
  '按 Ctrl+C 复制时弹出极简穿透胶囊提示，不抢焦点、不打断输入':
    'Shows a click-through confirmation pill on Ctrl+C without stealing focus',
  '图片本地离线 OCR 自动建索引': 'Offline Background OCR Indexing',
  '复制图片时调用 Windows 内置离线引擎后台识别文字，直接支持按图中文字搜索':
    'Uses Windows offline OCR in the background so you can search text inside screenshots',
  '预览浮窗': 'Test Overlay',

  // Layout & Size settings
  '显示与排列模式': 'Display & Layout Mode',
  '显示与排列模式（面板内按 Ctrl+L 快速轮换）': 'Display & Layout Mode (Ctrl+L to cycle)',
  '底部横向流': 'Bottom Bar',
  '底部横向': 'Bottom',
  '顶部横向流': 'Top Bar',
  '顶部横向': 'Top',
  '右侧边抽屉': 'Right Drawer',
  '右侧抽屉': 'Right',
  '左侧边抽屉': 'Left Drawer',
  '左侧抽屉': 'Left',
  '居中双栏聚焦': 'Center Spotlight',
  '居中双栏': 'Spotlight',
  '鼠标就近浮窗': 'Cursor Popover',
  '鼠标浮窗': 'Popover',
  '侧边抽屉': 'Side Drawer',
  '横向卡片流': 'Horizontal Flow',
  '贴合屏幕底部滑出横向卡片流，大视野浏览历史': 'Horizontal card flow docked at screen bottom',
  '贴合屏幕顶部下滑呼出，不遮挡底部任务栏': 'Slides down from screen top without covering taskbar',
  '贴屏幕右侧全高滑出，竖向紧凑流，适合带鱼屏/写代码': 'Full-height vertical drawer on right edge',
  '贴屏幕左侧全高滑出，与右侧工作区并排对照': 'Full-height vertical drawer on left edge',
  '屏幕正中弹出，左栏高密列表 + 右栏实时大图/全文预览': 'Centered dual-pane list + live preview',
  '在鼠标指针旁就近弹出紧凑浮窗，智能防出界零眼球移动': 'Compact popover near cursor with edge protection',
  '一键尺寸预设': 'Quick Size Presets',
  '紧凑小屏': 'Compact',
  '高 280 · 卡片 220': 'Height 280 · Card 220',
  '标准均衡': 'Balanced',
  '高 340 · 卡片 252': 'Height 340 · Card 252',
  '提示：也可以直接用鼠标**拖拽横向面板/侧边抽屉边缘**实时调整尺寸':
    'Tip: You can also drag panel or drawer edges directly to resize.',
  '横向面板高度（底部/顶部模式）': 'Horizontal Bar Height (Bottom/Top)',
  '横向面板宽度占比（宽屏推荐 75%~90%）': 'Horizontal Bar Width %',
  '侧边抽屉宽度（左/右侧边模式）': 'Side Drawer Width (Left/Right)',
  '鼠标就近窗口宽度（支持右下角直接拖拽）': 'Cursor Popover Width (Corner Draggable)',
  '鼠标就近窗口高度（支持右下角直接拖拽）': 'Cursor Popover Height (Corner Draggable)',
  '卡片宽度': 'Card width',
  '抽屉卡片高度': 'Drawer card height',
  '列表卡片高度': 'List card height',
  '侧边抽屉宽度': 'Drawer width',
  '就近浮窗宽度': 'Popover width',
  '左侧列表宽度': 'List column width',
  '横向单张卡片宽度': 'Horizontal Card Width',
  '横向单张卡片宽度（底部/顶部模式）': 'Horizontal Card Width (Bottom/Top)',
  '侧边抽屉卡片高度（左/右侧边模式）': 'Drawer Card Height (Left/Right)',
  '紧凑列表卡片高度（聚焦/就近模式）': 'Compact List Card Height (Spotlight/Popover)',
  '独立预览窗口宽度': 'QuickLook Window Width',
  '独立预览窗口高度': 'QuickLook Window Height',
  '点击锁定当前卡片宽度': 'Lock current card width',
  '点击解锁卡片宽度': 'Unlock card width',
  '点击锁定当前卡片尺寸': 'Lock current card size',
  '点击解锁卡片尺寸': 'Unlock card size',

  // Smart rules
  '智能规则引擎：': 'Smart Rules Engine:',
  '每次复制新内容时按顺序匹配已启用的规则（同一规则内所有非空条件为「且」关系，逗号分隔多个词为「或」关系），自动完成归类看板、净化链接追踪参数、星标置顶或设置敏感自毁。':
    'Matches enabled rules on every new copy to auto-assign pinboards, strip tracking params, star items, or set auto-expiry.',
  '暂无智能规则，可在下方创建': 'No smart rules yet. Create one below.',
  '新建智能规则': 'New Smart Rule',
  '添加规则': 'Add Rule',
  '删除规则': 'Delete Rule',
  '规则名称（如：代码自动进看板）': 'Rule name (e.g. Auto-pin code)',
  '匹配类型：全部': 'Match Type: Any',
  '仅文本': 'Text Only',
  '仅代码': 'Code Only',
  '仅链接': 'Links Only',
  '仅图片': 'Images Only',
  '仅颜色': 'Colors Only',
  '仅文件': 'Files Only',
  '来源程序关键词（可选，如 code,chrome）': 'Source app keyword (optional, e.g. code,chrome)',
  '内容关键词（可选，如 github.com,SELECT）': 'Content keyword (optional, e.g. github.com,SELECT)',
  '不自动归类看板': 'Do not assign pinboard',
  '净化链接追踪参数': 'Strip URL tracking params',
  '自动星标置顶': 'Auto-star item',
  '未命名规则': 'Untitled Rule',
  '自定义规则': 'Custom Rule',

  // Shortcuts
  '呼出 / 隐藏剪贴板': 'Toggle Clipboard Panel',
  '全局快捷键，在任意窗口呼出底部卡片流': 'Global hotkey to show/hide LikePaste anywhere',
  '连续粘贴下一条 (Paste Stack)': 'Paste Next in Stack',
  '全局快捷键，直接按队列顺序粘贴下一条记录': 'Global hotkey to paste next queued item',
  '暂停 / 恢复剪贴板监听': 'Pause / Resume Monitoring',
  '全局快捷键（留空表示不启用）': 'Global hotkey (leave empty to disable)',
  '纯文本粘贴（面板内）': 'Paste Plain Text (In Panel)',
  '选中卡片后按此快捷键剥离格式粘贴': 'Strip formatting when pasting selected card',
  '独立大窗预览（面板内）': 'QuickLook Preview (In Panel)',
  '选中卡片后按此快捷键弹出居中预览窗口': 'Open centered QuickLook preview for selected card',
  '点击输入框后直接按下想要的组合键即可录制，点击右下角「保存」立即热生效':
    'Click any input and press desired keys to record, then click Save.',

  // Privacy, storage & backup
  '敏感信息自动脱敏与定时自毁': 'Sensitive Data Masking & Auto-Expiry',
  '自动识别 API Key / Token / 私钥 / 密码，默认打码隐藏并可到期自动销毁':
    'Detects API keys, tokens, private keys, and passwords; masks and optionally auto-deletes them',
  '自动销毁倒计时：': 'Auto-delete TTL:',
  '历史自动清理策略与存储空间': 'History Auto-Cleanup & Storage',
  '按条数上限与保留天数双维度自动清理（永不误删星标置顶与看板收藏）':
    'Cleans up by item count and age (never deletes starred or pinboard items)',
  '最大保留历史条数': 'Max History Items',
  '自动清理过期历史（按天数）': 'Auto-Clean Old History (Days)',
  '隐私忽略应用（逗号分隔进程名）': 'Ignored Apps (Process Names)',
  '支持右键任意卡片一键屏蔽来源程序': 'You can also right-click any card to ignore its source app',
  '当前未屏蔽任何程序，可从下方运行中程序一键勾选或手动输入':
    'No ignored apps yet. Pick from running apps below or type a process name.',
  '手动输入进程名（如 WeChat.exe 或 wechat，回车添加）':
    'Enter process name (e.g. keepass.exe) and press Enter',
  '常见隐私程序：': 'Common Private Apps:',
  '从当前正在运行的程序一键屏蔽': 'Ignore Running Apps',
  '筛选运行程序...': 'Filter running apps...',
  '刷新当前运行程序列表': 'Refresh running apps',
  '一键全量备份与迁移（含历史、看板、图片与设置）': 'Full Backup & Restore (History, Pinboards, Images & Settings)',
  '一键导出完整 JSON 备份到桌面，换机或重装系统后可无损合并或覆盖恢复':
    'Export a full JSON archive to Desktop; restore seamlessly via merge or replace',
  '一键导出到桌面': 'Export to Desktop',
  '导入恢复': 'Import Backup',
  '导入模式：': 'Import Mode:',
  '合并导入（保留现有）': 'Merge (Keep Existing)',
  '覆盖恢复（完全还原）': 'Replace (Full Restore)',
  '清空未收藏的剪贴板历史': 'Clear Unpinned History',
  '清空未收藏的历史记录': 'Clear Unpinned History',
  '同时清理对应未收藏的磁盘缓存图片，不影响固定看板内容':
    'Also removes unpinned cached images without touching pinboards',

  // Stats
  '剪贴板使用统计': 'Clipboard Usage Statistics',
  '剪贴板数据统计': 'Clipboard Statistics',
  '统计仅基于本地 SQLite 历史记录实时汇总，完全离线不上传。':
    'Computed locally from SQLite history. 100% offline.',
  '刷新统计': 'Refresh',
  '历史总计': 'Total Items',
  '今日复制': 'Today',
  '近 7 天': 'Last 7 Days',
  '累计字符': 'Total Chars',
  '近 7 天复制趋势': '7-Day Copy Trend',
  '内容类型分布': 'By Content Type',
  '高频来源软件 Top 6': 'Top 6 Source Apps',

  // Text transforms
  '去换行合并': 'Single Line',
  '合并为单行并整理空白': 'Join into a single line',
  '去除多余空行': 'Remove Empty Lines',
  '删掉连续空白行': 'Strip blank lines',
  '清理行首尾空白': 'Trim Lines',
  '去除每行前后空格与缩进': 'Trim leading & trailing spaces',
  'JSON 格式化': 'JSON Pretty',
  '2 空格美化缩进': 'Format JSON with 2-space indent',
  'JSON 压缩单行': 'JSON Minify',
  '移除空白压缩为一行': 'Minify JSON to one line',
  '驼峰 ↔ 下划线': 'camel ↔ snake',
  '自动识别并互转命名风格': 'Toggle camelCase and snake_case',
  '提取全部链接': 'Extract URLs',
  '抽取文本中所有 URL 并去重': 'Extract unique URLs',
  '提取全部邮箱': 'Extract Emails',
  '抽取文本中所有邮箱并去重': 'Extract unique emails',
  '全转大写': 'UPPERCASE',
  '全转小写': 'lowercase',

  // Image filters, colors, aspects, studio
  '色系': 'Color',
  '红色系': 'Red',
  '橙色系': 'Orange',
  '黄色系': 'Yellow',
  '绿色系': 'Green',
  '青色系': 'Cyan',
  '蓝色系': 'Blue',
  '紫色系': 'Purple',
  '黑白灰': 'Mono',
  '横图': 'Landscape',
  '竖图': 'Portrait',
  '方图': 'Square',
  '长截图': 'Tall',
  '背景套壳': 'Background',
  '智能打码': 'Auto Redact',
  '标注样式': 'Style',
  '标注颜色': 'Color',
  '粗细 / 马赛克颗粒': 'Stroke / Mosaic',
  '箭头': 'Arrow',
  '方框': 'Rect',
  '文字批注': 'Text',
  '马赛克打码': 'Mosaic',
  '序号圆点 ①②③': 'Step ①②③',
  '选择 / 移动标注 (V)': 'Select / Move (V)',
  '删除选中的标注 (Del)': 'Delete Selected (Del)',
  '撤销 (Ctrl+Z)': 'Undo (Ctrl+Z)',
  '重做 (Ctrl+Y)': 'Redo (Ctrl+Y)',
  '清空全部标注': 'Clear All',
  '内边距': 'Padding',
  '圆角': 'Radius',
  '立体阴影': 'Shadow',
  '窗口装饰顶栏': 'Window Bar',
  '画布比例': 'Aspect',
  '自适应': 'Auto',
  '背景预设': 'Background Preset',
  '无背景': 'None',
  '极光紫蓝': 'Aurora',
  '日落晚霞': 'Sunset',
  '深海蔚蓝': 'Ocean',
  '青柠薄荷': 'Mint',
  '暖金琥珀': 'Amber',
  '暗夜霓虹': 'Neon',
  '柔粉雾霭': 'Blush',
  '石墨暗灰': 'Graphite',
  '纯净柔白': 'Pure White',
  '输入标注文字': 'Enter annotation text',
  '在此输入说明文字...': 'Enter text...',

  // Tooltips, hints, separators, batch bar, modals
  '换行 (\\n)': 'Newline (\\n)',
  '空行 (\\n\\n)': 'Blank line (\\n\\n)',
  '空格': 'Space',
  '逗号 (, )': 'Comma (, )',
  '分号 (; )': 'Semicolon (; )',
  '制表符 (\\t)': 'Tab (\\t)',
  '无分隔': 'None',
  '自定义分隔符 (支持 \\n \\t)': 'Custom separator (supports \\n \\t)',
  '选择合并分隔符': 'Merge separator',
  '合并分隔符（按选择顺序）': 'Merge separator (in selection order)',
  '仅合并复制到剪贴板（不自动粘贴）': 'Merge & copy only',
  '取消多选 (Esc)': 'Clear selection (Esc)',
  '收藏到看板': 'Add to Pinboard',
  '批量删除': 'Delete Selected',
  '← → 选择': '← → Select',
  'Enter 粘贴': 'Enter Paste',
  'Q 队列': 'Q Stack',
  '右键': 'Menu',
  'Ctrl+L 切换模式': 'Ctrl+L Layout',
  '↑ ↓ 极速切换 · Enter 粘贴 · Tab 切看板 · Space 独立大窗 · Ctrl+L 切换布局':
    '↑ ↓ Select · Enter Paste · Tab Pinboard · Space Preview · Ctrl+L Layout',
  '↑ ↓ 选择 · Enter 粘贴 · Ctrl+L 切换': '↑ ↓ Select · Enter Paste · Ctrl+L Layout',
  '支持 ↑ ↓ 快速切换 · Enter 立即粘贴': '↑ ↓ Switch · Enter Paste',
  '双击粘贴 · 拖拽可归类': 'Double-click to paste · Drag to pinboard',
  '双击粘贴 · Space 大图': 'Double-click Paste · Space Preview',
  '双击粘贴色值': 'Double-click to paste color',
  '双击左侧条目或按 Enter 粘贴色值': 'Double-click or press Enter to paste color',
  '双击进入实时编辑模式': 'Double-click to edit',
  '白字可读性示例 Aa': 'White Text Sample Aa',
  '黑字可读性示例 Aa': 'Black Text Sample Aa',
  '同色系明暗色阶（点击复制 HEX）': 'Color Shades (Click to Copy HEX)',
  'CSS 变量': 'CSS Var',
  '页内查找...': 'Find in page...',
  '页内查找 (Ctrl+F)': 'Find (Ctrl+F)',
  '上一条 (←)': 'Previous (←)',
  '下一条 (→)': 'Next (→)',
  '下一条': 'Next',
  '复制图片 (Ctrl+C)': 'Copy Image (Ctrl+C)',
  '保存到桌面 (Ctrl+S)': 'Save Image (Ctrl+S)',
  '关闭预览 (Esc / Space)': 'Close Preview (Esc / Space)',
  '关闭预览 (Esc)': 'Close (Esc)',
  '放大 (Ctrl+=)': 'Zoom In (Ctrl+=)',
  '缩小 (Ctrl+-)': 'Zoom Out (Ctrl+-)',
  '适合窗口 (Ctrl+0)': 'Fit Window (Ctrl+0)',
  '适合窗口 (Ctrl+9)': 'Fit Window (Ctrl+9)',
  '抓手平移模式（也可按住 Space 或中键拖动）': 'Hand Pan Mode (or hold Space / Middle-click)',
  '切回选字模式': 'Switch to Text Select',
  '点击切换 100% 实际像素 / 适合窗口 (双击图片也可切换)': 'Toggle 100% Native / Fit Window (or double-click)',
  '左右拖动调整文字提取面板宽度（双击恢复默认）': 'Drag to resize text drawer (double-click to reset)',
  '在右侧提取文字（还原图片排版 / 智能合并断行）': 'Extract text in side drawer',
  '在预览窗内标注、打码或套壳编辑': 'Annotate, redact, or frame image',
  '进入实时编辑模式（也可双击正文）': 'Edit text (or double-click)',
  '完成编辑并保存 (Esc)': 'Finish & Save (Esc)',
  '切换回默认视图': 'Back to default view',
  'Markdown / LaTeX 公式渲染': 'Markdown / LaTeX Preview',
  '立即粘贴 (Enter)': 'Paste Now (Enter)',
  '纯文本粘贴 (Shift+Enter)': 'Paste Plain Text (Shift+Enter)',
  '偏好评设置': 'Preferences',
  '偏好设置（主题 / 统计 / 智能规则 / 清理策略）': 'Preferences',
  '常驻钉住窗口（Keep Open）：开启后失焦不收起': 'Keep Open: stay visible on blur',
  '已常驻钉住：点击外部窗口不隐藏（点击取消）': 'Pinned Open (click to unpin)',
  '暂停剪贴板监听': 'Pause monitoring',
  '已暂停监听，点击恢复': 'Paused (click to resume)',
  '打开临时收集箱笔记（Markdown 摘录与导出）': 'Open Scratchpad Inbox',
  '打开独立连续粘贴队列窗口 / 开启自动收集，或拖拽卡片至此入队': 'Open Paste Stack / Drop cards to queue',
  '临时收集箱笔记本': 'Scratchpad Inbox',
  '临时收集箱笔记（自动摘录已开启）': 'Scratchpad Inbox (Auto-Capture ON)',
  '连续粘贴队列': 'Paste Stack',
  '折叠分类栏': 'Collapse type bar',
  '编辑卡片别名与内容': 'Edit Card Title & Content',
  '编辑图片别名': 'Edit Image Title',
  '自定义别名（留空显示默认类型）': 'Custom Title (optional, searchable)',
  '例如：生产库 SSH / 周报模板': 'e.g. Prod SSH / Weekly Report',
  '卡片正文内容': 'Card Content',
  '看板名称（如：常用命令）': 'Pinboard name (e.g. Snippets)',
  '输入看板名称': 'Enter pinboard name',
  '设置卡片标题 (F2)': 'Set card title (F2)',
  '星标置顶 (F)': 'Star (F)',
  '取消星标置顶 (F)': 'Unstar (F)',
  '删除 (Del)': 'Delete (Del)',
  '删除 (Delete)': 'Delete',
  '仅复制到剪贴板': 'Copy only',
  '预览与编辑 (Space)': 'Preview & Edit (Space)',
  '悬浮贴图置顶到屏幕': 'Pin to Screen',
  '悬浮贴图置顶到屏幕 (Pin)': 'Pin to Screen',
  '钉到桌面为持久便签卡片': 'Pin as Persistent Desktop Card',
  '直接转化为悬浮胶囊': 'Pin as Floating Capsule',
  '静默保存图片到指定目录（默认桌面）': 'Save image silently',
  '删除此图片记录': 'Delete image item',
  '保存图片': 'Save Image',
  '删除图片': 'Delete Image',
  '按住拖出直接粘贴到外部软件 · 单击预览': 'Drag out to paste · Click to preview',
  '悬停已暂停关闭 · 点击执行': 'Paused on hover · Click to run',
  '滚轮调节胶囊大小 · 双击展开卡片': 'Scroll to resize capsule · Double-click to expand',
  '吸附到屏幕右边缘（也可直接拖到左/右边缘）': 'Dock to right edge (or drag near left/right edge)',
  '拖拽边缘可自由调整面板高度': 'Drag edge to resize height',
  '拖拽右边缘可调整抽屉宽度': 'Drag right edge to resize',
  '拖拽左边缘可调整抽屉宽度': 'Drag left edge to resize',
  '按住拖动浮窗位置': 'Drag to move window',
  '按住拖动调整就近浮窗尺寸': 'Drag to resize popover',
  '拖动图片可直接发送/插入到微信、Word、浏览器等外部软件 · 拖顶栏可排序':
    'Drag image to external apps · Drag header to reorder',
  'Alt+拖出图片可直接粘贴/发送到外部软件': 'Alt+drag image out to paste/send to external apps',
  '拖出图片可直接粘贴/发送到外部软件': 'Drag image to external apps',
  '拖拽卡片可交换位置或归类看板': 'Drag card to reorder or assign pinboard',
  '右键编辑或删除 · 拖拽可调整顺序': 'Right-click to edit/delete · Drag to reorder',
  '点击设置自定义卡片标题（可供搜索）': 'Click to set custom searchable title',
  '输入自定义卡片标题（可供搜索）...': 'Custom title (searchable)...',
  '可直接在此实时编辑文本，修改将自动保存（按 Esc 退出编辑）...':
    'Edit text directly (auto-saved, Esc to finish)...',
  '点击此处可直接实时编辑文本，自动保存...': 'Click to edit text (auto-saved)...',
  '点击此处可直接实时编辑代码，自动保存...': 'Click to edit code (auto-saved)...',
  '隐藏收集箱 (Esc)': 'Hide Inbox (Esc)',
  '隐藏队列窗口 (Esc)': 'Hide Stack (Esc)',
  '拖入队列': 'Drop to Queue',

  // Status & Toast feedback messages
  '设置已保存并立即生效': 'Settings saved',
  '窗口尺寸已实时更新': 'Window size updated',
  '已保存卡片标题': 'Card title saved',
  '已清除自定义标题': 'Custom title cleared',
  '已保存图片': 'Image saved',
  '已保存自定义目录': 'Save directory updated',
  '已更新图片保存目录': 'Save directory updated',
  '已恢复默认保存到桌面': 'Reset save folder to Desktop',
  '已设为默认保存到桌面': 'Reset save folder to Desktop',
  '已设为默认桌面': 'Reset to Desktop',
  '已复制图片到剪贴板': 'Image copied to clipboard',
  '已复制图片': 'Image copied',
  '已复制到剪贴板': 'Copied to clipboard',
  '已复制代码': 'Code copied',
  '已复制链接': 'Link copied',
  '已复制净化后链接': 'Clean URL copied',
  '已复制文件路径': 'File path copied',
  '已粘贴到目标窗口': 'Pasted',
  '已粘贴图片到目标窗口': 'Image pasted',
  '已纯文本粘贴': 'Pasted as plain text',
  '已删除记录': 'Item deleted',
  '已删除规则': 'Rule deleted',
  '已更新卡片信息': 'Card updated',
  '已调整卡片位置': 'Card reordered',
  '已调整看板顺序': 'Pinboards reordered',
  '已锁定卡片宽度': 'Card width locked',
  '已解锁卡片宽度': 'Card width unlocked',
  '卡片宽度已锁定（可在设置中解锁）': 'Card width is locked (unlock in Settings)',
  '已锁定卡片尺寸': 'Card size locked',
  '已解锁卡片尺寸': 'Card size unlocked',
  '卡片尺寸已锁定（可在设置中解锁）': 'Card size is locked (unlock in Settings)',
  '一键切换预设模式：': 'Quick Presets:',
  '极简轻量模式（推荐）': 'Lightweight Mode (Recommended)',
  '全功能模式': 'Full Feature Mode',
  '已切换为极简轻量模式': 'Switched to Lightweight Mode',
  '已开启全部进阶功能': 'All advanced features enabled',
  '核心与桌面': 'Core & Desktop',
  '图像与文本引擎': 'Image & Text Engines',
  '进阶效率工具': 'Advanced Tools',
  '桌面贴图与悬浮胶囊': 'Desktop Pin & Capsule',
  '将任意卡片钉在桌面置顶对照，或折叠为悬浮胶囊': 'Pin cards onto desktop or collapse into floating capsules',
  '图片快捷浮窗': 'Image Quick Access Overlay',
  '复制图片后在屏幕角落弹出快捷贴图与拖拽浮窗': 'Show quick pin/drag overlay after copying images',
  '智能动作浮窗': 'Smart Action Pill',
  '复制链接/路径/公式时弹出快捷动作浮窗': 'Show quick action pill for URLs, paths, or formulas',
  '图片离线 OCR（按需提字）': 'Offline Image OCR (On-Demand)',
  '在预览窗口中点击「提字」识别图片文字': 'Enable on-demand OCR text extraction in QuickLook',
  '复制图片后自动后台 OCR': 'Auto Background OCR on Copy',
  '每次复制图片自动在后台识别文字（会增加 CPU 与内存开销）': 'Automatically run OCR on every copied image (uses extra CPU/RAM)',
  '图片标注与编辑': 'Image Editor & Annotator',
  '在预览窗中对图片进行标注、打码与套壳美化（按需加载）': 'Annotate, redact, and frame images in QuickLook (lazy-loaded)',
  '视觉相似图搜索 (dHash)': 'Similar Image Search (dHash)',
  '计算图片感知哈希以查找相似图片（关闭可省去后台哈希计算）': 'Compute perceptual dHash for similarity search',
  'Markdown 富文本所见即所得': 'WYSIWYG Markdown Editor',
  'Markdown 所见即所得': 'Markdown WYSIWYG',
  '在编辑态加载 TipTap 富文本编辑器（约 614KB，默认使用轻量预览）': 'Load TipTap WYSIWYG editor (~614KB; read-only preview stays active)',
  '连续粘贴队列 (Paste Stack)': 'Paste Stack (Alt+Shift+V)',
  '按复制顺序逐条粘贴队列与全局热键': 'Sequential paste queue and global paste-next hotkey',
  '临时收集箱笔记 (Scratchpad)': 'Scratchpad Inbox',
  '独立 Markdown 收集箱窗口与一键摘录': 'Standalone Markdown inbox window and quick-append action',
  '新建自由卡片': 'New Freeform Card',
  '在主面板支持 Ctrl+N 手动新建文本卡片': 'Allow creating freeform text cards via Ctrl+N',
  '二维码生成': 'QR Code Generator',
  '将文本/链接生成二维码供手机扫码（按需加载）': 'Generate QR codes from text or links (lazy-loaded)',
  '智能规则引擎': 'Smart Rules Engine',
  '按应用或关键词自动归类看板、净化链接与脱敏': 'Auto-assign pinboards, strip tracking params, and mask secrets',
  '本地使用统计': 'Local Usage Statistics',
  '统计剪贴板历史分布与常用来源应用': 'Track local clipboard type breakdown and top apps',
  '已更新功能模块设置': 'Feature module updated',
  '需先在「功能模块」中开启连续粘贴栈才可生效': 'Enable Paste Stack in Feature Modules first',
  '智能规则引擎当前已关闭，启用后将自动匹配复制规则。': 'Smart Rules Engine is disabled. Enable it to run automatic rules on copy.',
  '立即启用智能规则': 'Enable Smart Rules',
  '已启用智能规则引擎': 'Smart Rules Engine enabled',
  '正在加载编辑器...': 'Loading editor...',
  '预览图片 (Space)': 'Preview Image (Space)',
  '拖出图片文件到微信、桌面或 Word': 'Drag image file to WeChat, Desktop, or Word',
  '直接拖出图片文件到微信、桌面或 Word': 'Drag image file directly to WeChat, Desktop, or Word',
  '直接拖出图片文件到微信、桌面或 Word · 拖动标题栏可排序/归类 · Ctrl+拖出贴图': 'Drag image file directly to external apps · Drag header to reorder/categorize · Ctrl+Drag to pin',
  '直接拖出图片文件到微信、桌面或 Word · 拖动标题栏可排序/归类': 'Drag image file directly to external apps · Drag header to reorder/categorize',
  '统一浮层窗口（低内存）': 'Unified Overlay Window (Low Memory)',
  '将复制提示、图片浮窗、智能动作与托盘菜单合并到单一复用浮层，减少常驻进程（关闭可回退传统多窗）': 'Merge toast, image quick-access, smart action, and popup menu into one reusable overlay window (disable to fall back to legacy windows)',
  '功能 模块 轻量 精简 进阶 ocr 编辑 粘贴栈 草稿本 二维码 相似图 贴图 统计 规则 features modules minimal preset': 'features modules minimal preset',
  '已开启开机自动启动': 'Launch at startup enabled',
  '已关闭开机自动启动': 'Launch at startup disabled',
  '已开启提示音': 'Sound enabled',
  '已关闭提示音': 'Sound disabled',
  '已开启常驻钉住': 'Keep Open enabled',
  '已关闭常驻钉住': 'Keep Open disabled',
  '已常驻钉住窗口（失焦不隐藏）': 'Pinned Open',
  '已取消钉住（失焦自动隐藏）': 'Unpinned (auto-hide on blur)',
  '已开启新手提示模式': 'Novice hints enabled',
  '已关闭新手提示模式（极简图标模式）': 'Novice hints disabled (minimal mode)',
  '已开启 Office 原始格式无损快照': 'Office raw snapshot enabled',
  '已关闭 Office 原始格式快照': 'Office raw snapshot disabled',
  '已开启图片快捷悬浮窗': 'Image Quick Access enabled',
  '已关闭图片快捷悬浮窗': 'Image Quick Access disabled',
  '已开启智能内容动作浮窗': 'Smart Action Pill enabled',
  '已关闭智能内容动作浮窗': 'Smart Action Pill disabled',
  '已开启复制轻提示': 'Copy Toast enabled',
  '已关闭复制轻提示': 'Copy Toast disabled',
  '已开启图片自动离线 OCR': 'Background OCR enabled',
  '已关闭图片自动 OCR': 'Background OCR disabled',
  '已开启敏感信息保护': 'Sensitive protection enabled',
  '已关闭敏感信息保护': 'Sensitive protection disabled',
  '已开启敏感脱敏保护': 'Marked as sensitive',
  '已取消敏感脱敏保护': 'Unmarked as sensitive',
  '已星标置顶（永不被清理）': 'Starred (protected from cleanup)',
  '已取消星标置顶': 'Unstarred',
  '已暂停剪贴板监听': 'Clipboard monitoring paused',
  '已恢复剪贴板监听': 'Clipboard monitoring resumed',
  '已清空未收藏的历史记录': 'Cleared unpinned history',
  '已清空连续粘贴队列': 'Paste stack cleared',
  '已移出连续粘贴队列': 'Removed from Paste Stack',
  '已反转队列顺序': 'Paste stack reversed',
  '已开启自动收集：后续 Ctrl+C 将自动入队': 'Auto-collect ON',
  '已关闭自动收集': 'Auto-collect OFF',
  '队列已全部粘贴完毕': 'Paste stack finished',
  '已摘录到临时收集箱笔记': 'Added to Scratchpad Inbox',
  '已恢复默认快捷键': 'Default shortcuts restored',
  '已设为永久保留历史': 'History retention set to Forever',
  '当前没有超期可清理的历史记录': 'No expired history to clean',
  '已开启选字模式': 'Live Text ON',
  '已切回拖动模式': 'Drag mode restored',
  '已退出选字模式': 'Exited Live Text',
  '已去换行合并为单行': 'Joined into single line',
  '已去除全部空行': 'Removed empty lines',
  '已清理每行首尾空白': 'Trimmed line whitespace',
  '已完成 JSON 格式化': 'JSON formatted',
  '已完成 JSON 压缩': 'JSON minified',
  '已完成驼峰/下划线互转': 'Converted camelCase / snake_case',
  '已全部转为大写': 'Converted to UPPERCASE',
  '已全部转为小写': 'Converted to lowercase',
  '已将表格转为 Markdown 并粘贴': 'Pasted table as Markdown',
  '已转为 Word 原生公式 (MathML) 并粘贴': 'Pasted as Word Equation (MathML)',
  '当前文本不是合法 JSON': 'Invalid JSON',
  '未在文本中检测到 URL 链接': 'No URLs found',
  '未在文本中检测到邮箱地址': 'No emails found',
  '未识别到可转换的 LaTeX 公式': 'No LaTeX formula detected',
  '选中的条目中没有可合并粘贴的文本': 'No text items selected',
  '请至少选择一个执行动作': 'Select at least one action',
  '已复制成品图到剪贴板并入库！': 'Image copied & saved to history!',
  '已保存到桌面并定位文件！': 'Saved to Desktop!',
  '已打开 ✓': 'Opened ✓',
  '全部贴图': 'Pin All',
  '全部关闭': 'Clear',
  '贴图失败': 'Pin failed',
  '部分图片贴图失败': 'Some images failed to pin',
  '最多同时钉住 10 张卡片': 'Max 10 pinned cards reached',
  '已在鼠标落点生成桌面贴图卡片': 'Pinned card at cursor',

  // Card, List, QuickLook, Studio, Pin, Stack, Scratchpad & Settings tooltips/labels
  '剪贴板历史列表': 'Clipboard history list',
  '剪贴板历史卡片流': 'Clipboard history card flow',
  '拖动卡片可交换位置/归类看板 · Ctrl+拖出生成桌面贴图 · Alt+拖或拖右下角抓手导出文件':
    'Drag to reorder or assign pinboard · Ctrl+drag to pin on desktop · Alt+drag or corner handle to export file',
  '按住拖出图片文件到微信、桌面或 Word（普通拖动卡片用于交换位置）':
    'Drag handle to export image file to apps/Desktop (normal drag reorders cards)',
  '已保留 Office/富文本原始二进制格式快照（回车原样粘贴 · Shift+Enter 纯文本）':
    'Rich/Office binary snapshot preserved (Enter to paste formatted · Shift+Enter for plain text)',
  '加入/移出连续粘贴队列': 'Add / remove from Paste Stack',
  'QuickLook 预览 (Space)': 'QuickLook preview (Space)',
  '独立大窗预览 (Space)': 'QuickLook preview (Space)',
  '移出连续粘贴队列 (Q)': 'Remove from Paste Stack (Q)',
  '加入连续粘贴队列 (Q)': 'Add to Paste Stack (Q)',
  '编辑图片（标注、打码、背景）': 'Edit image (annotate, redact, background)',
  '本地离线 OCR 提取图片文字': 'Offline OCR text extraction',
  '查找相似图片 (64-bit dHash)': 'Find visually similar images (64-bit dHash)',
  '编辑别名与内容': 'Edit title & content',
  '一键智能识别并打码手机号/邮箱/链接/密钥': 'Auto-detect & redact phone numbers, emails, URLs & keys',
  '覆盖原图记录并实时同步所有桌面贴图，完成后自动关闭编辑窗口 (Ctrl+S)':
    'Overwrite original image & sync all desktop pins, then close (Ctrl+S)',
  '保留原图，另存新记录并复制成品到剪贴板': 'Keep original, save as new item & copy result',
  '单独保存为本地 PNG 文件': 'Save as local PNG file',
  '取消完成': 'Mark incomplete',
  '标记为已完成': 'Mark complete',
  '开启后，每次 Ctrl+C 新复制的内容将自动追加到队尾':
    'When enabled, every Ctrl+C copy is automatically appended to the stack',
  '开启后，每次 Ctrl+C 复制的新内容将自动追加到队尾':
    'When enabled, every Ctrl+C copy is automatically appended to the stack',
  '立即粘贴此条并移出队列': 'Paste now & pop from stack',
  '将队列中所有文本类条目按顺序换行拼接，一次性粘贴并清空队列':
    'Join all text items in order, paste once & clear stack',
  '立即粘贴此条': 'Paste this item now',
  '按住 Ctrl 预览并拖拽到其他应用 · 滚轮调大小 · 双击展开':
    'Hold Ctrl to preview & drag out · Scroll to resize · Double-click to expand',
  '贴边隐藏（自动就近贴靠左/右边缘）': 'Dock to nearest left/right screen edge',
  '贴边隐藏（一键就近贴靠左/右边缘）': 'Dock to nearest left/right screen edge',
  '胶囊预览': 'Capsule preview',
  '切换便签底色': 'Change note color',
  '更多操作（胶囊 / 置顶 / Markdown / 贴边）':
    'More actions (Capsule / Always on top / Markdown / Edge strip)',
  '打开所在文件夹': 'Open containing folder',
  '开启后，每次 Ctrl+C 复制的内容将自动带来源标注追加进本收集箱':
    'When enabled, every Ctrl+C copy is appended here with source & timestamp',
  '搜索设置项...': 'Search settings...',
  '切换回所见即所得': 'Switch back to WYSIWYG',
  '一键导出 JSON 备份到桌面（含历史、看板、设置与 ≤12MB 图片），支持合并或覆盖恢复':
    'Export a JSON backup to Desktop (history, pinboards, settings & images ≤12 MB) for merge or replace restore',
  '保存失败，请重试': 'Save failed, please retry',
  '保存失败，已保留当前编辑内容': 'Save failed; current edits have been preserved',
  '退出 Markdown 回到只读预览': 'Exit Markdown to read-only preview',
  '双击进入 Markdown 编辑': 'Double-click to edit Markdown',
  '切换为 Markdown 源码': 'Switch to Markdown source',
  '使用 Markdown 所见即所得视图': 'Use Markdown WYSIWYG view',
  '输入内容，支持 Markdown 实时所见即所得排版...': 'Type here — live Markdown WYSIWYG supported...',
  '在这里随手记录，或开启右上角「自动摘录」——\n查资料/读论文时每次 Ctrl+C 都会自动带来源时间戳追加到这里，最后一键导出为 Markdown 笔记！':
    'Jot notes here or enable Auto-Capture above —\nevery Ctrl+C appends with source & timestamp, ready to export as Markdown!',
  '拖出主窗口到桌面空白处松手生成浮空卡片 · Esc 取消':
    'Drop outside main panel to pin as desktop card · Esc to cancel',
  '底部/顶部横向流 · 侧边抽屉 · 居中双栏 · 鼠标浮窗':
    'Bottom/Top Bar · Side Drawer · Center Spotlight · Cursor Popover',
  '点击右上角布局按钮或按 Ctrl+L 切换 4 种排列模式，点击图钉按钮开启常驻钉住！':
    'Click top-right layout button or press Ctrl+L to switch layouts; click pin to keep open!',
  '快速选中标注': 'Quick Select',
  '覆盖原图 (Ctrl+S)': 'Overwrite (Ctrl+S)',
  '另存并复制': 'Save Copy',
  '保存为 PNG 文件': 'Save PNG',
  '随时按': 'Press',
  '呼出面板，选中卡片按': 'anytime to open, then press',
  '立即粘贴回原窗口。': 'to paste back immediately.',
  '按': 'Press',
  '拖拽卡片至此、选中按': 'Drag cards here, press',
  '，或开启上方「自动收集」连续': ', or enable Auto-Collect above to continuously',
  '开启右上角「自动收集」后，连续按': 'With Auto-Collect on, pressing',
  '复制的内容将自动入队；也可在主面板按': 'auto-queues copies; or press',
  '或拖拽卡片加入。': 'or drag cards in from the main panel.',
  '按住 Ctrl 拖出到目标应用粘贴': 'Hold Ctrl & drag out to paste into apps',
  '呼出快捷键': 'Global Hotkey',
  '最大保留条数': 'Max History Items',
  '贴为桌面卡片时的默认图片大小': 'Default Image Pin Size',
  '原图缩放比例': 'Original Image Scale',
  '独立配置文件（覆盖更新不会重置）': 'Standalone config file (preserved across updates)',
  '定位文件': 'Locate File',
  '• 图片卡片可直接从主面板拖拽到微信、Word、PowerPoint 或浏览器中发送。':
    '• Drag image cards directly from the main panel into WeChat, Word, PowerPoint, or browsers.',
  '• 预览窗口中双击文本或代码即可进入实时编辑，按 Esc 自动保存并退回只读模式。':
    '• Double-click text or code in QuickLook to edit live; press Esc to auto-save and exit.',
  '• 将桌面胶囊拖近屏幕左/右边缘即可自动吸附为极简边条，悬停滑出查看。':
    '• Drag a desktop capsule near the left or right screen edge to dock it as an auto-peeking strip.',
  '自适应屏幕': 'Fit to Screen',
  '固定比例缩放': 'Fixed Scale',
  '与悬浮窗一致': 'Match Floating Card',
  '桌面胶囊默认横向宽度': 'Default Desktop Capsule Width',
  '远程桌面': 'Remote Desktop',
  '微信': 'WeChat',
  '飞书': 'Feishu / Lark',
  '呼出 / 隐藏剪贴板主面板（支持 6 种布局与跨屏自适应）':
    'Show / hide main clipboard panel (6 layouts, multi-monitor aware)',
  '打开一页式快捷键与手势速查卡': 'Open one-page shortcuts & gestures cheatsheet',
  '主面板内一键直达搜索框；预览窗口内页内查找':
    'Focus search box in main panel; find in page inside QuickLook',
  '打开独立「新建卡片」窗口（Markdown / 待办 / 代码 / 链接）':
    'Open standalone New Card window (Markdown / Todo / Code / Link)',
  '快速预览选中卡片（缩放看图、词级 Live Text 选字、代码高亮）':
    'QuickLook selected card (zoom images, word-level Live Text, code highlight)',
  '顺序粘贴（粘贴栈下一条，批量填表神器）':
    'Paste next item from Paste Stack (ideal for filling forms)',
  '为当前选中卡片设置自定义标题（可直接搜索）':
    'Set custom searchable title for selected card',

  // Smart Action Pill (Rust smart_detect.rs)
  '文献 DOI': 'Academic DOI',
  '识别到学术文献 DOI，可直达原文或检索': 'Academic DOI detected — open paper or search',
  '打开 doi.org': 'Open doi.org',
  'Scholar 检索': 'Google Scholar',
  'arXiv 论文': 'arXiv Paper',
  '识别到 arXiv 预印本编号': 'arXiv preprint ID detected',
  '打开摘要页': 'Open Abstract',
  '直达 PDF': 'Open PDF',
  'PubMed 文献': 'PubMed Article',
  '识别到 PubMed 文献编号': 'PubMed ID detected',
  '在 PubMed 打开': 'Open in PubMed',
  '浏览器打开': 'Open in Browser',
  '净化链接复制': 'Copy Clean URL',
  '仅复制链接': 'Copy Link',
  '电子邮箱': 'Email Address',
  '识别到邮箱地址': 'Email address detected',
  '发送邮件': 'Send Email',
  '仅复制邮箱': 'Copy Email',
  'Unix 时间戳': 'Unix Timestamp',
  '复制可读时间': 'Copy Readable Time',
  '颜色色值': 'Color Value',
  'JSON 数据': 'JSON Data',
  '格式化复制': 'Copy Formatted',
  '压缩单行': 'Minify',
  'URL 编码': 'URL Encoded',
  '已自动预览 URL 解码明文': 'Auto-decoded URL text preview',
  '复制解码文本': 'Copy Decoded',
  '资源管理器定位': 'Reveal in Explorer',
  '直接打开': 'Open Directly',
  '算式计算': 'Calculator',
  '复制结果': 'Copy Result',
  'PDF 断行修复': 'Fix PDF Line Breaks',
  '检测到多行硬换行文本': 'Multi-line hard-wrapped text detected',
  '合并断行并复制': 'Merge & Copy',

  // Remaining App / ContextMenu / CopyToast / Pin / QuickLook / Settings / UserGuide strings
  '暂无剪贴板记录': 'No clipboard history yet',
  '确认删除': 'Confirm Delete',
  '更多': 'More',
  '卡片切换为源码显示': 'Switch card to raw source',
  '卡片切换为 Markdown 显示': 'Switch card to Markdown view',
  '取消敏感脱敏保护': 'Disable sensitive masking',
  '标记敏感脱敏 (自毁)': 'Mark as sensitive (auto-destruct)',
  '再次点击确认删除': 'Click again to delete',
  '拖出窗口松手贴图 · Esc 取消': 'Drag outside & release to pin · Esc to cancel',
  '松手贴为桌面卡片': 'Release to pin as desktop card',
  '未检测到手机号、邮箱、链接或密钥': 'No phone numbers, emails, URLs, or keys detected',
  '敏感信息识别失败': 'Sensitive info detection failed',
  '正在覆盖原图并同步贴图...': 'Overwriting original & syncing pins...',
  '正在另存并写入剪贴板...': 'Saving copy & copying to clipboard...',
  '已覆盖原图并同步更新桌面贴图！': 'Overwrote original & synced desktop pins!',
  '已另存为新记录并复制到剪贴板！': 'Saved as new item & copied to clipboard!',
  '已保存图片！': 'Image saved!',
  '已贴边，拖离即可取消': 'Docked to edge — drag away to undock',
  '已同步最新图片': 'Synced latest image',
  '保存失败': 'Save failed',
  '拖入目标文本框即可粘贴': 'Drop into target text box to paste',
  '拖入目标窗口即可发送': 'Drop into target window to send',
  '所见即所得': 'WYSIWYG',
  '源码': 'Source',
  '查看纯文本源码': 'View Raw Source',
  '切换回 Markdown 渲染预览': 'Switch to Markdown Preview',
  '贴边隐藏': 'Dock to Edge',
  '更多操作': 'More Actions',
  '贴图': 'Pin',
  '胶囊': 'Capsule',
  '拖出文件': 'Drag File',
  '按住拖出直接粘贴到外部软件': 'Drag out to paste directly',
  '新版本更新提醒': 'Update Notifications',
  '每日最多静默检查一次 GitHub Releases，发现新版本时在主面板顶部轻提示（不自动下载）':
    'Silently check GitHub Releases up to once a day and show a subtle banner (no auto-download)',
  '已开启新版本更新提醒': 'Update notifications ON',
  '已关闭新版本更新提醒': 'Update notifications OFF',
  '查看更新': 'Download',
  '跳过此版本': 'Skip',
  '已粘贴文件到目标窗口': 'Files pasted to target window',
  '已复制文件到剪贴板': 'Files copied to clipboard',
  '仅复制纯文本': 'Copy plain text',
  '保存到桌面': 'Save to Desktop',
  '在资源管理器中显示': 'Reveal in Explorer',
  '页内查找': 'Find in preview',
  '后台效率模式（Windows EcoQoS）': 'Background Efficiency Mode (Windows EcoQoS)',
  '主面板隐藏 15 秒且无后台任务时自动降频节能，呼出或交互瞬间立即恢复满速':
    'Throttle process after 15s idle with no background jobs; wakes instantly on show',
  '已开启后台效率模式': 'Efficiency Mode ON',
  '已关闭后台效率模式': 'Efficiency Mode OFF',
  '一键流式导出 ZIP 备份到桌面（兼容导入 .zip 与旧版 .json），支持合并或覆盖恢复':
    'Stream-export a ZIP backup to Desktop (.zip & legacy .json supported on import)',
  '代理预览 · 导出原图': 'Proxy Preview · Full-Res Export',
  '加载原图失败': 'Failed to load full-res image',
  '按住拖动直接拖出图片文件到微信、桌面或 Word': 'Drag image file out to another app',
  '按住拖出直接粘贴到外部软件 · 单击预览与编辑': 'Drag out to paste directly · Click to preview & edit',
  '需包含 Ctrl / Alt / Shift': 'Must include Ctrl / Alt / Shift',
  '输入内容，支持 Markdown 实时排版...': 'Type here — live Markdown formatting supported...',
  '已切换为简体中文': 'Switched to Simplified Chinese',
  '文本 Markdown 所见即所得预览与编辑': 'Markdown WYSIWYG Preview & Editing',
  '开启后，预览与桌面卡片直接按 Markdown 排版并支持所见即所得实时编辑；关闭后保持纯文本':
    'Render and live-edit Markdown in QuickLook and desktop cards; turn off for plain text',
  '已关闭 Markdown 所见即所得预览': 'Markdown WYSIWYG preview OFF',
  '已开启 Markdown 所见即所得预览': 'Markdown WYSIWYG preview ON',
  '选择主列表卡片默认显示渲染后的 Markdown 还是原始纯文本源码':
    'Choose whether main shelf cards render Markdown or show raw plain text by default',
  '快捷键已保存并立即生效': 'Shortcut saved and active',
  '最大历史条数已保存': 'Max history count saved',
  '再次点击确认清空': 'Click again to clear all',
  '已重置首次引导，呼出主面板即可查看': 'Onboarding reset — open main panel to view',
  'Enter / 双击': 'Enter / Double-click',
  '预览级 Live Text & 离线双语 OCR': 'QuickLook Live Text & Offline Bilingual OCR',
  '空格预览图片时，可滚轮锚点缩放（最高 800%）、双击切换 100% 实际像素，并在图片任意空白处起手划选词级文字。':
    'Press Space to zoom images up to 800%, double-click for 100% actual size, and drag anywhere to select words.',
  '界面尺寸已锁定，可在「设置 → 形态与尺寸」解锁':
    'UI sizes are locked — unlock in Settings → Layouts & Size',
  '选择你的界面语言 / Choose Your Language': 'Choose Your Language',
  '后续随时可在「设置 → 常规」中切换 · You can change this anytime in Settings':
    'You can change this anytime in Settings → General',
  '中文': 'Chinese',
  '全部界面、引导与快捷键提示使用简体中文':
    'Use Simplified Chinese for all panels, guides, and shortcuts',
  'Language / 语言': 'Language',
  '选择语言 / Language': 'Language',
  '点击解锁全部界面尺寸': 'Click to unlock all panel & card sizes',
  '点击统一锁定所有面板与卡片尺寸': 'Click to lock all panel & card sizes',
  '已锁定：禁止拖拽边缘、滚轮及滑块改尺寸（仍自动适配多分辨率屏幕）':
    'Locked: edge drag, wheel resize, and sliders are disabled (multi-DPI auto-fit stays active)',
  '也可直接拖拽面板边缘或 Ctrl+滚轮调整':
    'You can also drag panel edges or use Ctrl+Wheel',
  '已锁定全部界面尺寸': 'All UI sizes locked',
  '已解锁界面尺寸': 'UI sizes unlocked',
  '已锁定全部尺寸': 'All Sizes Locked',
  '锁定全部尺寸': 'Lock All Sizes',
  '检测到表格或公式，已自动使用源码模式以保护格式':
    'Table or math detected — opened in source mode to protect formatting',
  '保存失败，请重试后再关闭': 'Save failed — please retry before closing',
  '已锁定：禁止拖拽主面板边缘、滚轮及上方滑块改尺寸（仍自动适配多分辨率屏幕）':
    'Locked: main panel edge drag, wheel resize, and sliders above are disabled (multi-DPI auto-fit stays active)',
  '已锁定面板尺寸': 'Panel Sizes Locked',
  '锁定面板尺寸': 'Lock Panel Sizes',
  '已解锁面板尺寸': 'Panel sizes unlocked',
  '点击解锁主面板与卡片尺寸': 'Click to unlock main panel & card sizes',
  '点击锁定主面板与卡片尺寸': 'Click to lock main panel & card sizes',
  '内置 Windows 离线 OCR 支持中英双语智能复验；右侧「文字提取」抽屉可自由拖宽，切换「还原图片排版」或「智能合并断行」。':
    'Built-in Windows offline OCR supports bilingual CN/EN verification; resize the Text Extract drawer to switch Keep Layout or Smart Merge.',
  '后台自动为非敏感截图建立文字索引，搜索框直接搜到图内文字。':
    'Automatically indexes non-sensitive screenshots in the background so you can search text inside images.',
  '全类型桌面便签、胶囊与屏幕边条': 'Desktop Sticky Notes, Capsules & Edge Strips',
  '任意卡片（图片 / Markdown / 文本 / 代码 / 链接 / 颜色 / 文件）均可右键一键「钉到桌面」或「转为胶囊」，重启自动恢复。':
    'Right-click any card (image, Markdown, text, code, link, color, or file) to Pin to Desktop or convert to Capsule; auto-restores on restart.',
  '胶囊拖近屏幕左/右边缘自动吸附为 18px 极简边条，悬停滑出 peek、离开自动收起；看视频或全屏游戏时自动隐藏不遮挡。':
    'Drag a capsule near the left/right screen edge to dock as a slim auto-peeking strip; hides automatically during fullscreen videos or games.',
  '贴图默认纯净拖动，右键可按需开启「选字模式」；便签支持 6 种低饱和底色、四角拖拽改大小及 Ctrl+± 调字号。':
    'Pinned images drag cleanly by default with on-demand Live Text via right-click; notes support 6 palettes, corner resize, and Ctrl+± font zoom.',
  '智能动作浮窗、新建卡片 & 临时收集箱': 'Smart Action Pill, New Card & Scratchpad',
  '复制链接、DOI / arXiv / PMID、邮箱、时间戳、JSON、色值、路径或算式时自动弹出低打扰智能动作胶囊。':
    'Copying URLs, DOIs, arXiv/PMID, emails, timestamps, JSON, colors, paths, or math automatically pops up a lightweight action pill.',
  '支持独立窗口主动新建 Markdown（含任务清单与 LaTeX 公式）、代码、链接卡片，并可直接钉到桌面。':
    'Create standalone Markdown (with checklists & LaTeX), code, or link cards and pin them straight to your desktop.',
  '多选合并、纯文本转换 & Office 无损快照': 'Multi-Select Merge, Text Transforms & Office Snapshots',
  'Ctrl 多选卡片支持自定义分隔符一键合并粘贴；右键内置 10 种高频纯文本转换及 LaTeX → Word MathML、TSV → Markdown 转换。':
    'Ctrl-select multiple cards to merge & paste with custom separators; right-click for 10 text transforms, LaTeX → Word MathML, and TSV → Markdown.',
  '开启「Office 原始格式快照」后，Word / Excel / PPT 连续复制也能无损回放表格、公式与排版。':
    'Enable Office Raw Format Snapshot to preserve native Word/Excel/PPT tables, equations, and formatting.',
  '6 种灵动布局 & 可折叠图标分类': '6 Fluid Layouts & Collapsible Type Filters',
  '支持底部/顶部横栏、左/右侧边栏、居中 Spotlight、鼠标就近浮窗；横向卡片支持 Ctrl+滚轮调宽及一键锁定。':
    'Switch between Bottom/Top Bar, Left/Right Drawer, Center Spotlight, and Cursor Popover; resize horizontal cards with Ctrl+Wheel and lock width.',
  '顶栏分类支持纯图标折叠，图片快捷浮窗支持自定义静默保存目录（不弹文件夹）。':
    'Collapse type filters into compact icons and set a custom silent save folder for the Image Quick Access overlay.',
  '本地隐私、脱敏与一键全量备份': 'Local Privacy, Sensitive Masking & Full Backup',
  '100% 本地离线 SQLite 存储，零云端上传；覆盖升级安装不丢失任何设置与数据。':
    '100% local offline SQLite storage with zero cloud upload; upgrade installations preserve all settings and history.',
  '支持进程屏蔽、敏感内容脱敏自毁，以及一键导出含历史/看板/图片/设置的完整 JSON 备份。':
    'Supports app ignore lists, auto-destructing sensitive masks, and one-click full JSON backup of history, pinboards, images, and settings.',
  '仅手动点击时联网检查 GitHub Releases，日常运行 100% 离线':
    'Only checks GitHub Releases when clicked manually — 100% offline otherwise',
  '检查中...': 'Checking...',
  '检查更新': 'Check for Updates',
  'GitHub 仓库暂未发布公开 Release，请稍后再试': 'No public GitHub Release published yet. Please try again later.',
  '开启时显示底部快捷键与引导文字；熟悉后关闭可切换为极简图标模式（鼠标悬停时再提示）':
    'Shows bottom shortcut hints when on; turn off for a minimal icon-only footer (tooltips on hover)',
  'LikePaste 是一款轻量、本地优先的 Windows 效率剪贴板与桌面便签工具。所有历史、图片与 OCR 识别均在本地完成，零外部依赖，开箱即用。':
    'LikePaste is a lightweight, local-first Windows clipboard manager and desktop cards workspace. History, images, and offline OCR all stay 100% local.',
  '选择/拖动标注': 'Select / drag annotation',
  '删除选中': 'Delete selected',
  '已删除记录（Ctrl+Z 可撤回）': 'Item deleted (Ctrl+Z to undo)',
  '已撤回删除': 'Restored deleted item',
  '连续删除保护：确认删除此条记录？': 'Rapid delete guard: delete this item?',
  '双击修改标题': 'Double-click to rename title',
  '修改标题': 'Rename Title',
  '输入标题...': 'Enter title...',
  '新建看板': 'New Pinboard',
  '界面布局': 'Panel Layout',
  '取消常驻钉住': 'Unpin Window (Auto-Hide)',
  '常驻钉住窗口': 'Keep Window Pinned',
  '恢复剪贴板监听': 'Resume Clipboard Monitor',
  '临时收集箱': 'Scratchpad Inbox',
  '打开设置': 'Open Settings',
  '多图浮窗同步倒计时': 'Sync Countdown Across Multi-Image Overlay',
  '关闭时每张截图各自独立倒计时；开启后悬停任一卡片暂停全部，新图到来重置全部倒计时': 'Off: each card counts down independently. On: hovering one pauses all and new images reset all.',
  '已开启多图浮窗同步倒计时': 'Synced overlay countdown enabled',
  '已切换为各自独立倒计时': 'Independent per-card countdown enabled',
  '复制图片': 'Copy Image',
  '复制色值': 'Copy Color',
  '复制文件路径': 'Copy File Paths',
  '复制全文': 'Copy All Text',
  '收起提取文字面板': 'Hide OCR Panel',
  '提取图片文字 (OCR)': 'Extract Text (OCR)',
  '完成编辑并保存': 'Done Editing',
  '编辑正文内容': 'Edit Content',
  '切换 Markdown 所见即所得': 'Open Markdown WYSIWYG',
  '同时堆叠显示的截图卡片数量（不推荐设置 5 个以上，以免遮挡屏幕）': 'Max screenshot cards stacked at once (more than 5 is not recommended)',
  '此操作将永久清空当前全部剪贴板历史、看板、桌面贴图、HTML/RTF 富文本格式、OCR 版式及超过 12MB 的大图（JSON 备份不含这些内容，且不可撤销）。覆盖前会自动在 auto_backups/ 保存一份数据库快照。':
    'This will permanently erase current clipboard history, pinboards, desktop pinned cards, rich HTML/RTF formats, OCR layouts, and images over 12MB (not included in JSON backups). An automatic DB snapshot (auto_backups/pre_replace_*.db) will be saved before overwriting.',
  '在任意软件按': 'Press',
  '选择/拖动标注 ·': 'Select / Drag ·',
  '删除选中 ·': 'Delete Selected ·',
  '链接自动净化追踪参数': 'Auto-strip URL Tracking Params',
  'GitHub 链接自动星标置顶': 'Auto-star GitHub Links',
  '覆盖 6 种主面板形态卡片、空格预览与桌面/动作胶囊': 'Covers all 6 main-panel layouts, QuickLook, and desktop/action capsules',
  '显示字体': 'Display Font',
  '全局界面、卡片正文与预览阅读字体': 'Global UI, card body, and preview reading font',
  '恢复默认字体': 'Reset Default Font',
  '已恢复系统默认字体': 'System default font restored',
  '代码等宽字体': 'Code Monospace Font',
  '可选，用于代码片段与快捷键等宽显示': 'Optional font for code snippets and shortcut labels',
  '恢复默认等宽字体': 'Reset Default Monospace Font',
  '已恢复默认等宽字体': 'Default monospace font restored',
  '推荐预设': 'Recommended Presets',
  '本机已安装字体': 'Installed System Fonts',
  'LikePaste 剪贴板 · 0123456789 · Paste the way you like.': 'LikePaste Clipboard · 0123456789 · Paste the way you like.',
  '系统默认': 'System Default',
  '微软雅黑 UI': 'Microsoft YaHei UI',
  '苹方 PingFang SC': 'PingFang SC',
  '思源黑体 Noto Sans SC': 'Noto Sans SC',
  '鸿蒙黑体 HarmonyOS Sans SC': 'HarmonyOS Sans SC',
  '霞鹜文楷 LXGW WenKai': 'LXGW WenKai',
  '默认等宽': 'Default Monospace',
  '更纱黑体 Sarasa Term SC': 'Sarasa Term SC',
  '显示字号': 'Font Size',
  '正文与预览完整缩放，UI 温和联动并按屏幕分辨率自动收敛': 'Scales body & previews cleanly with gentle UI scaling clamped per display resolution',
  '恢复默认字号': 'Reset Default Font Size',
  '已恢复默认字号': 'Default font size restored',
  '紧凑': 'Compact',
  '标准': 'Standard',
  '舒适': 'Comfortable',
  '大号': 'Large',
};

type PatternReplacement = string | ((match: string, ...groups: string[]) => string);

const ZH_TO_EN_PATTERNS: Array<[RegExp, PatternReplacement]> = [
  [/^已切换字号为\s*(\d+)px$/, 'Switched font size to $1px'],
  [/^已切换字体为\s*(.+)$/, 'Switched font to $1'],
  [/^已切换代码字体为\s*(.+)$/, 'Switched code font to $1'],
  [/^(\d+)\s*分钟前$/, '$1m ago'],
  [/^(\d+)\s*小时前$/, '$1h ago'],
  [/^(\d+)\s*天前$/, '$1d ago'],
  [/^已选\s*(\d+)\s*字$/, '$1 chars selected'],
  [/^(\d+)\s*字符$/, '$1 chars'],
  [/^(\d+)\s*字$/, '$1 chars'],
  [/^·\s*(\d+)\s*行$/, '· $1 lines'],
  [/^共\s*(\d+)\s*个文件\s*\/\s*文件夹$/, '$1 files / folders'],
  [/^查询参数（(\d+)\s*项）$/, 'Query Parameters ($1)'],
  [/^白字\s*([\d.]+:1)(.*)$/, 'White $1$2'],
  [/^黑字\s*([\d.]+:1)(.*)$/, 'Black $1$2'],
  [/^已复制\s*(\d+)\s*条路径$/, 'Copied $1 paths'],
  [/^发现新版本\s*v(.+)$/, 'New version v$1 available'],
  [/^(\d+)\s*项缺失$/, '$1 missing'],
  [/^已复制\s*(\d+)\s*字$/, 'Copied $1 chars'],
  [/^已复制\s*(.+)$/, 'Copied $1'],
  [/^卡片宽度\s*(\d+)px$/, 'Card width $1px'],
  [/^抽屉卡片高度\s*(\d+)px$/, 'Drawer card height $1px'],
  [/^列表卡片高度\s*(\d+)px$/, 'List card height $1px'],
  [/^侧边抽屉宽度\s*(\d+)px$/, 'Drawer width $1px'],
  [/^就近浮窗宽度\s*(\d+)px$/, 'Popover width $1px'],
  [/^左侧列表宽度\s*(\d+)px$/, 'List column width $1px'],
  [/^透明度\s*(\d+)%$/, 'Opacity $1%'],
  [/^已选\s*(\d+)\s*项$/, '$1 selected'],
  [/^布局已切换：(.+)$/, (_m, g1) => `Layout: ${translateTextToEnglish(g1)}`],
  [/^已切换至「(.+)」布局$/, (_m, g1) => `Switched to ${translateTextToEnglish(g1)}`],
  [/^面板高度已调整为\s*(\d+)\s*px$/, 'Panel height: $1 px'],
  [/^侧边抽屉宽度已调整为\s*(\d+)\s*px$/, 'Drawer width: $1 px'],
  [/^就近浮窗尺寸已调整为\s*(\d+)\s*×\s*(\d+)$/, 'Popover size: $1 × $2'],
  [/^图片浮窗位置：(.+)$/, (_m, g1) => `Image overlay: ${translateTextToEnglish(g1)}`],
  [/^图片浮窗停留\s*([\d.]+)\s*秒$/, 'Image overlay: $1s'],
  [/^智能动作浮窗位置：(.+)$/, (_m, g1) => `Smart pill: ${translateTextToEnglish(g1)}`],
  [/^智能动作停留\s*([\d.]+)\s*秒$/, 'Smart pill: $1s'],
  [/^敏感内容已脱敏\s*·\s*(\d+)s$/, 'Masked · $1s'],
  [/^敏感内容已脱敏$/, 'Sensitive Masked'],
  [/^已保存至桌面：(.+)$/, 'Saved: $1'],
  [/^已将\s*(\d+)\s*项批量加入连续粘贴队列$/, 'Added $1 items to Paste Stack'],
  [/^已合并粘贴\s*(\d+)\s*条队列内容$/, 'Merged & pasted $1 stack items'],
  [/^已合并粘贴\s*(\d+)\s*[条项]内容$/, 'Merged & pasted $1 items'],
  [/^已合并粘贴\s*(\d+)\s*条.*$/, 'Merged & pasted $1 items'],
  [/^已合并复制\s*(\d+)\s*[条项]内容$/, 'Merged & copied $1 items'],
  [/^已合并复制\s*(\d+)\s*条.*$/, 'Merged & copied $1 items'],
  [/^已将\s*(\d+)\s*项归类到「(.+)」$/, 'Assigned $1 items to "$2"'],
  [/^已归类到「(.+)」$/, 'Added to "$1"'],
  [/^已创建看板「(.+)」$/, 'Created pinboard "$1"'],
  [/^已更新看板「(.+)」$/, 'Updated pinboard "$1"'],
  [/^已删除看板「(.+)」$/, 'Deleted pinboard "$1"'],
  [/^已拖入连续粘贴队列\s*\(#(\d+)\)$/, 'Added to Paste Stack (#$1)'],
  [/^已加入连续粘贴队列\s*\(#(\d+)\)$/, 'Added to Paste Stack (#$1)'],
  [/^已将\s*(\d+)\s*项摘录到临时收集箱$/, 'Sent $1 items to Scratchpad'],
  [/^已开启敏感脱敏保护（(\d+)s 后自动销毁）$/, 'Sensitive mask ON ($1s TTL)'],
  [/^已粘贴，剩余\s*(\d+)\s*条$/, 'Pasted ($1 left in stack)'],
  [/^已批量删除\s*(\d+)\s*条记录$/, 'Deleted $1 items'],
  [/^已删除\s*(\d+)\s*条.*$/, 'Deleted $1 items'],
  [/^已清理\s*(\d+)\s*条.*$/, 'Cleaned $1 items'],
  [/^保存失败：(.+)$/, 'Save failed: $1'],
  [/^删除失败：(.+)$/, 'Delete failed: $1'],
  [/^「(.+)」已在屏蔽列表中$/, '"$1" is already ignored'],
  [/^已屏蔽来自「(.+)」的复制$/, 'Ignored copies from "$1"'],
  [/^当前分类：(.+)（点击展开全部分类图标）$/, (_m, g1) => `Filter: ${translateTextToEnglish(g1)} (click to expand)`],
  [/^切换显示与排列模式\s*·\s*当前：(.+)\s*\(Ctrl\+L\)$/, (_m, g1) => `Layout mode · Current: ${translateTextToEnglish(g1)} (Ctrl+L)`],
  [/^(.+)\s+等\s*(\d+)\s*个文件$/, '$1 ($2 files)'],
  [/^图片\s*·\s*(.+)$/, 'Image · $1'],
  [/^自定义标题：(.+)（点击修改）$/, 'Title: $1 (click to edit)'],
  [/^修改卡片标题：(.+)\s*\(F2\)$/, 'Edit title: $1 (F2)'],
  [/^点击复制\s*(.+)$/, 'Click to copy $1'],
  [/^视觉相似图片（共\s*(\d+)\s*张\s*·\s*源自\s*(.+)）$/, 'Visually similar ($1 images · from $2)'],
  [/^OCR 识别完成（(\d+)\s*字），可直接搜索或粘贴$/, 'OCR done ($1 chars), now searchable'],
  [/^桌面最多同时钉住\s*(\d+)\s*张卡片.*$/, 'Max $1 desktop cards reached. Please close some first.'],
  [/^(\d+)\s*张图片$/, '$1 images'],
  [/^(\d+)\s*条$/, '$1 items'],
  [/^共\s*(\d+)\s*条$/, '$1 items'],
  [/^打开独立连续粘贴队列窗口\s*\((\d+)\s*条\)\s*·\s*也可拖拽卡片至此入队$/, 'Open Paste Stack window ($1 items) · Drag cards here to queue'],
  [/^立即粘贴队列第\s*1\s*条\s*\((.+)\)$/, 'Paste next stack item ($1)'],
  [/^已识别文字：(.+)$/, 'OCR text: $1'],
  [/^(.+)\s*·\s*拖离取消贴边\s*·\s*双击展开$/, '$1 · Drag away to undock · Double-click to expand'],
  [/^移除\s+(.+)$/, 'Remove $1'],
  [/^原始值:\s*(.+)$/, 'Raw value: $1'],
  [/^转换格式:\s*(.+)$/, 'Converted: $1'],
  [/^复制\s+(.+)$/, 'Copy $1'],
  [/^共\s*(\d+)\s*字符$/, '$1 chars'],
  [/^共\s*(\d+)\s*行，可一键合并为连贯段落$/, '$1 lines — merge into one clean paragraph'],
  [/^队列\s*\((\d+)\)$/, 'Stack ($1)'],
  [/^已加载\s*(\d+)\s*条\s*·\s*DOM 仅渲染\s*(\d+)\s*张$/, 'Loaded $1 · Rendered $2'],
  [/^已自动打码\s*(\d+)\s*处敏感信息（可撤销或点选删除）$/, 'Auto-redacted $1 sensitive areas (undo or click to remove)'],
  [/^导出失败：(.+)$/, 'Export failed: $1'],
  [/^图片\s+(.+)$/, 'Image $1'],
  [/^(.+)\.\.\.（已截取前\s*(\d+)\s*字符）$/, '$1... (truncated to first $2 chars)'],
  [/^(.+)\s+已在屏蔽列表中$/, '$1 is already ignored'],
  [/^已屏蔽\s+(.+)$/, 'Ignored $1'],
  [/^已取消屏蔽\s+(.+)$/, 'Unignored $1'],
  [/^已切换为「(.+)」$/, (_m, g1) => `Switched to ${translateTextToEnglish(g1)}`],
  [/^浮窗位置：(.+)$/, (_m, g1) => `Overlay position: ${translateTextToEnglish(g1)}`],
  [/^提示位置：(.+)$/, (_m, g1) => `Toast position: ${translateTextToEnglish(g1)}`],
  [/^贴图默认大小：(.+)$/, (_m, g1) => `Default pin size: ${translateTextToEnglish(g1)}`],
  [/^贴图固定比例\s*(\d+)%$/, 'Fixed pin scale $1%'],
  [/^卡片正文已设为(.+)$/, (_m, g1) => `Card body set to ${translateTextToEnglish(g1)}`],
  [/^已切换至「(.+)」$/, (_m, g1) => `Switched to ${translateTextToEnglish(g1)}`],
  [/^已启用规则「(.+)」$/, 'Enabled rule "$1"'],
  [/^已停用规则「(.+)」$/, 'Disabled rule "$1"'],
  [/^已添加规则「(.+)」$/, 'Added rule "$1"'],
  [/^敏感自毁时间：(.+)$/, (_m, g1) => `Sensitive TTL: ${translateTextToEnglish(g1)}`],
  [/^已设为自动清理\s*(\d+)\s*天前未收藏历史$/, 'Auto-clean unstarred history older than $1 days'],
  [/^已按策略清理\s*(\d+)\s*条过期历史记录$/, 'Cleaned $1 expired history items'],
  [/^已导出到桌面（(\d+)\s*条历史、(\d+)\s*个看板、(\d+)\s*张图片，(.+)）$/, 'Exported to Desktop ($1 items, $2 pinboards, $3 images, $4)'],
  [/^导入成功：新增\s*(\d+)\s*条记录（跳过重复\s*(\d+)\s*条）、(\d+)\s*个看板、还原\s*(\d+)\s*张图片$/, 'Imported $1 items ($2 duplicates skipped), $3 pinboards, $4 images'],
  [/^([\d.]+)万$/, '$1w'],
  [/^立即粘贴到上一个活动窗口（(.+) 强制纯文本粘贴）$/, 'Paste into previous active window ($1 for plain text)'],
  [/^发现新版本：v(.+)$/, 'New version available: v$1'],
  [/^当前已是最新版本\s*\(v(.+)\)$/, 'You are up to date (v$1)'],
  [/^检查更新失败：(.+)$/, 'Update check failed: $1'],
  [/^已重置引导！按\s*(.+)\s*呼出主面板即可查看\s*3\s*步引导。$/, 'Onboarding reset! Press $1 to open main panel and view the 3-step guide.'],
  [/^登录后在托盘后台静默驻留，随时按\s*(.+)\s*呼出。$/, 'Stay ready in the tray so $1 works immediately.'],
  [/^太棒了！现在按\s*(.+)\s*呼出面板，选中该卡片按 Space 查看效果。$/, 'Great! Now press $1, select this card, and press Space.'],
  [/^选中上方示例按 Ctrl\+C 复制，再按\s*(.+)\s*呼出面板并按 Space 预览。$/, 'Select the box above and press Ctrl+C, then press $1 and Space.'],
  [/^1\. 选中上方按 Ctrl\+C 复制，按\s*(.+)\s*呼出面板并按 Space 预览 Markdown。$/, '1. Press Ctrl+C above, then press $1 and Space to preview Markdown.'],
  [/^先按\s*(.+)\s*隐藏主面板，再复制下方链接体验角落胶囊：$/, 'Press $1 to hide the main panel first, then copy this link:'],
  [/^已提取\s*(\d+)\s*条链接$/, 'Extracted $1 URLs'],
  [/^已提取\s*(\d+)\s*个邮箱$/, 'Extracted $1 emails'],
  [/^已批量删除\s*(\d+)\s*条记录（Ctrl\+Z 可撤回）$/, 'Deleted $1 items (Ctrl+Z to undo)'],
  [/^已撤回删除\s*(\d+)\s*条记录$/, 'Restored $1 deleted items'],
  [/^恢复失败：(.+)$/, 'Restore failed: $1'],
  [/^确认删除已选的\s*(\d+)\s*条记录？$/, 'Delete $1 selected items?'],
  [/^屏蔽来自「(.+)」$/, 'Ignore "$1"'],
  [/^归类至「(.+)」$/, 'Assign to "$1"'],
  [/^图片:\s*(\d+)\s*张\s*\((.+)\)$/, 'Images: $1 ($2)'],
  [/^屏蔽指定程序\s*\/\s*进程（(\d+)）$/, 'Ignored Apps / Processes ($1)'],
  [/^(\d+)\/(\d+)\s*张图片$/, '$1/$2 images'],
  [/^多图浮窗卡片上限已设为\s*(\d+)\s*个$/, 'Max stacked overlay cards: $1'],
  [/^LikePaste v([^\s·]+)\s*·\s*智能动作浮窗.*$/, 'LikePaste v$1 · Smart Pill + Scratchpad + History Cleanup'],
  [/^生成二维码失败：(.+)$/, 'QR generation failed: $1'],
  [/^脱敏\s*\((\d+)s\s*自毁\)$/, 'Sensitive ($1s TTL)'],
  [/^自动归类\s*→\s*(.+)$/, 'Auto-assign → $1'],
  [/^立即按\s*(\d+)\s*天策略清理$/, 'Clean >$1d now'],
  [/^确认覆盖恢复（(.+)）？$/, 'Confirm Overwrite Restore ($1)?'],
];

const CJK_RE = /[\u4e00-\u9fff]/;

function translateTextToEnglish(raw: string): string {
  if (!raw || !CJK_RE.test(raw)) return raw;
  const trimmed = raw.trim();
  const exact = ZH_TO_EN_EXACT[trimmed];
  if (exact) {
    return raw.replace(trimmed, exact);
  }
  for (const [re, repl] of ZH_TO_EN_PATTERNS) {
    if (re.test(trimmed)) {
      const replaced =
        typeof repl === 'function'
          ? trimmed.replace(re, (...args) => repl(args[0], ...args.slice(1, -2)))
          : trimmed.replace(re, repl);
      return raw.replace(trimmed, replaced);
    }
  }
  // Handle compound strings joined by " · "
  if (trimmed.includes(' · ')) {
    const parts = trimmed.split(' · ');
    const mapped = parts.map((p) => translateTextToEnglish(p));
    if (mapped.some((m, i) => m !== parts[i])) {
      return raw.replace(trimmed, mapped.join(' · '));
    }
  }
  return raw;
}

const origTextMap = new WeakMap<Text, string>();
const lastTranslatedTextMap = new WeakMap<Text, string>();
const origAttrMap = new WeakMap<Element, Map<string, string>>();
const lastTranslatedAttrMap = new WeakMap<Element, Map<string, string>>();
const ATTRS_TO_TRANSLATE = ['title', 'placeholder', 'aria-label', 'alt'];

function isProtectedUserContent(node: Node | null): boolean {
  let el: Element | null =
    node instanceof Element ? node : node?.parentElement ?? null;
  while (el) {
    if (el.getAttribute('data-user-content') === '1') return true;
    const tag = el.tagName;
    if (tag === 'PRE' || tag === 'CODE' || tag === 'TEXTAREA' || tag === 'SCRIPT' || tag === 'STYLE') {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

function applyTranslationToSubtree(root: Node, toEnglish: boolean) {
  if (root instanceof Text) {
    if (isProtectedUserContent(root)) return;
    const cur = root.nodeValue ?? '';
    if (toEnglish) {
      if (!CJK_RE.test(cur)) return;
      // If React updated this reused Text node to a brand-new Chinese string, refresh origTextMap!
      const lastTx = lastTranslatedTextMap.get(root);
      const orig =
        lastTx !== undefined && cur === lastTx
          ? (origTextMap.get(root) ?? cur)
          : cur;
      origTextMap.set(root, orig);
      const next = translateTextToEnglish(orig);
      lastTranslatedTextMap.set(root, next);
      if (next !== cur) root.nodeValue = next;
    } else {
      const lastTx = lastTranslatedTextMap.get(root);
      if (lastTx !== undefined && cur === lastTx) {
        const orig = origTextMap.get(root);
        if (orig !== undefined && cur !== orig) {
          root.nodeValue = orig;
        }
      } else if (CJK_RE.test(cur)) {
        origTextMap.set(root, cur);
      }
      lastTranslatedTextMap.delete(root);
    }
    return;
  }

  if (root instanceof Element) {
    if (root.getAttribute('data-user-content') === '1') return;

    // Translate UI attributes (title, placeholder, aria-label) even on inputs/textareas
    for (const attr of ATTRS_TO_TRANSLATE) {
      const val = root.getAttribute(attr);
      if (!val) continue;
      if (toEnglish) {
        if (!CJK_RE.test(val)) continue;
        let map = origAttrMap.get(root);
        if (!map) {
          map = new Map();
          origAttrMap.set(root, map);
        }
        let txMap = lastTranslatedAttrMap.get(root);
        if (!txMap) {
          txMap = new Map();
          lastTranslatedAttrMap.set(root, txMap);
        }
        const lastTx = txMap.get(attr);
        const orig = lastTx !== undefined && val === lastTx ? (map.get(attr) ?? val) : val;
        map.set(attr, orig);
        const next = translateTextToEnglish(orig);
        txMap.set(attr, next);
        if (next !== val) root.setAttribute(attr, next);
      } else {
        const lastTx = lastTranslatedAttrMap.get(root)?.get(attr);
        if (lastTx !== undefined && val === lastTx) {
          const orig = origAttrMap.get(root)?.get(attr);
          if (orig !== undefined && val !== orig) {
            root.setAttribute(attr, orig);
          }
        }
        lastTranslatedAttrMap.get(root)?.delete(attr);
      }
    }

    if (
      root.tagName === 'PRE' ||
      root.tagName === 'CODE' ||
      root.tagName === 'TEXTAREA' ||
      root.tagName === 'SCRIPT' ||
      root.tagName === 'STYLE'
    ) {
      return;
    }
  }

  const children = root.childNodes;
  for (let i = 0; i < children.length; i++) {
    applyTranslationToSubtree(children[i], toEnglish);
  }
}

let observer: MutationObserver | null = null;
let initialized = false;

export function setGlobalLanguage(lang: AppLanguage | string | undefined) {
  const next: AppLanguage =
    typeof lang === 'string' && lang.toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN';
  currentLang = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
    if (document.body) {
      applyTranslationToSubtree(document.body, next === 'en-US');
    }
  }
}

export function initGlobalI18nBridge() {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  const startObserver = () => {
    if (observer || !document.body) return;
    observer = new MutationObserver((mutations) => {
      if (currentLang !== 'en-US') return;
      for (const m of mutations) {
        if (m.type === 'characterData' && m.target) {
          applyTranslationToSubtree(m.target, true);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((n) => applyTranslationToSubtree(n, true));
        } else if (m.type === 'attributes' && m.target instanceof Element) {
          applyTranslationToSubtree(m.target, true);
        }
      }
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS_TO_TRANSLATE,
    });
  };

  if (document.body) {
    startObserver();
  } else {
    window.addEventListener('DOMContentLoaded', startObserver, { once: true });
  }

  void getSettings()
    .then((s) => setGlobalLanguage(s.language || 'zh-CN'))
    .catch(() => {});

  void subscribeSettingsUpdated((s) => {
    setGlobalLanguage(s.language || 'zh-CN');
  }).catch(() => {});
}
