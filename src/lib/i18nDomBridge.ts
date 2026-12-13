import { getSettings, subscribeSettingsUpdated } from './api';
import type { AppLanguage } from '../types';

let currentLang: AppLanguage = 'zh-CN';

export function getActiveLanguage(): AppLanguage {
  return currentLang;
}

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
  '卡片顶部配色逻辑': 'Card Header Color Mode',
  '按来源应用主色（推荐）': 'By Source App Color (Recommended)',
  '自动提取软件真实图标主色，还原 macOS Paste':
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
  '经典 macOS Paste 样式，贴合屏幕底部呼出': 'Classic macOS Paste bar docked at screen bottom',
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
  '横向单张卡片宽度': 'Horizontal Card Width',
  '独立预览窗口宽度': 'QuickLook Window Width',
  '独立预览窗口高度': 'QuickLook Window Height',
  '点击锁定当前卡片宽度': 'Lock current card width',
  '点击解锁卡片宽度': 'Unlock card width',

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
};

const ZH_TO_EN_PATTERNS: Array<[RegExp, string]> = [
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
  [/^已复制\s*(\d+)\s*字$/, 'Copied $1 chars'],
  [/^已复制\s*(.+)$/, 'Copied $1'],
  [/^卡片宽度\s*(\d+)px$/, 'Card width $1px'],
  [/^透明度\s*(\d+)%$/, 'Opacity $1%'],
  [/^已选\s*(\d+)\s*项$/, '$1 selected'],
  [/^已切换至「(.+)」布局$/, 'Switched to $1'],
  [/^图片浮窗位置：(.+)$/, 'Image overlay: $1'],
  [/^图片浮窗停留\s*([\d.]+)\s*秒$/, 'Image overlay: $1s'],
  [/^智能动作浮窗位置：(.+)$/, 'Smart pill: $1'],
  [/^智能动作停留\s*([\d.]+)\s*秒$/, 'Smart pill: $1s'],
  [/^敏感内容已脱敏\s*·\s*(\d+)s$/, 'Masked · $1s'],
  [/^敏感内容已脱敏$/, 'Sensitive Masked'],
  [/^已保存至桌面：(.+)$/, 'Saved: $1'],
  [/^已合并粘贴\s*(\d+)\s*条.*$/, 'Merged & pasted $1 items'],
  [/^已合并复制\s*(\d+)\s*条.*$/, 'Merged & copied $1 items'],
  [/^已删除\s*(\d+)\s*条.*$/, 'Deleted $1 items'],
  [/^已清理\s*(\d+)\s*条.*$/, 'Cleaned $1 items'],
  [/^当前分类：(.+)（点击展开全部分类图标）$/, 'Filter: $1 (click to expand)'],
  [/^自定义标题：(.+)（点击修改）$/, 'Title: $1 (click to edit)'],
  [/^修改卡片标题：(.+)\s*\(F2\)$/, 'Edit title: $1 (F2)'],
  [/^点击复制\s*(.+)$/, 'Click to copy $1'],
  [/^视觉相似图片（共\s*(\d+)\s*张\s*·\s*源自\s*(.+)）$/, 'Visually similar ($1 images · from $2)'],
  [/^OCR 识别完成（(\d+)\s*字），可直接搜索或粘贴$/, 'OCR done ($1 chars), now searchable'],
  [/^桌面最多同时钉住\s*(\d+)\s*张卡片.*$/, 'Max $1 desktop cards reached. Please close some first.'],
  [/^(\d+)\s*条$/, '$1 items'],
  [/^共\s*(\d+)\s*条$/, '$1 items'],
];

const CJK_RE = /[\u4e00-\u9fff]/;

export function translateTextToEnglish(raw: string): string {
  if (!raw || !CJK_RE.test(raw)) return raw;
  const trimmed = raw.trim();
  const exact = ZH_TO_EN_EXACT[trimmed];
  if (exact) {
    return raw.replace(trimmed, exact);
  }
  for (const [re, repl] of ZH_TO_EN_PATTERNS) {
    if (re.test(trimmed)) {
      return raw.replace(trimmed, trimmed.replace(re, repl));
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
const origAttrMap = new WeakMap<Element, Map<string, string>>();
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
    if (toEnglish) {
      const cur = root.nodeValue ?? '';
      if (!CJK_RE.test(cur)) return;
      const orig = origTextMap.get(root) ?? cur;
      if (!origTextMap.has(root)) origTextMap.set(root, orig);
      const next = translateTextToEnglish(orig);
      if (next !== cur) root.nodeValue = next;
    } else {
      const orig = origTextMap.get(root);
      if (orig !== undefined && root.nodeValue !== orig) {
        root.nodeValue = orig;
      }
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
        const orig = map.get(attr) ?? val;
        if (!map.has(attr)) map.set(attr, orig);
        const next = translateTextToEnglish(orig);
        if (next !== val) root.setAttribute(attr, next);
      } else {
        const orig = origAttrMap.get(root)?.get(attr);
        if (orig !== undefined && val !== orig) {
          root.setAttribute(attr, orig);
        }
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
