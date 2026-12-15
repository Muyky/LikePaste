(function () {
  var dict = {
    zh: {
      'rr-tag': 'v2.3.3 正式发布',
      'rr-text': 'Markdown 空格预览默认渲染、贴图与快捷图片浮窗毛玻璃重塑、统一复用浮层与原生图片拖出',
      'rr-cta': '查看更新日志 →',
      'nav-layouts': '卡片界面',
      'nav-spatial': '空间转换',
      'nav-pin': '截图贴图',
      'nav-labs': '智能链接',
      'nav-sc': '快捷键',
      'nav-dl': '下载',
      'nav-star': 'GitHub',
      'nav-dl-btn': '下载 v2.3.3',
      'badge-1': '卡片界面 × 多空间形态',
      'badge-2': 'Windows 10 / 11',
      'badge-3': '极致轻量 · 100% 本地离线',
      'h1a': 'Paste the way ',
      'h1b': 'you like',
      'h1c': '.',
      'sub-slogan': '每一条剪贴，都是可自由变形的桌面卡片。',
      'lead': '平时以高辨识卡片流静默收纳；需要对照时一键钉到桌面、折叠为悬浮胶囊，或贴边收起为悬停即看的微条——在面板卡片与桌面空间形态之间无缝流转。',
      'hook': '<b>卡片流 · 桌面便签 · 悬浮胶囊 · 贴边微条</b> · 全部实时联动持久化。',
      'cta-dl': '下载 v2.3.3 安装包',
      'cta-gh': '浏览 GitHub 仓库',
      'works': 'Rust + Tauri v2 极致轻量（~9 MB）· 100% 本地 SQLite 离线存储，零上传零遥测，覆盖升级不丢配置',

      'hero-mode-cinema': '● 实机演示',
      'hero-mode-sim': '⚡ 交互模拟',
      'sim-copy-btn': '⚡ 模拟 Ctrl+C',
      'tab-bottom': '底部横栏',
      'tab-spotlight': '居中双栏',
      'tab-drawer': '右侧抽屉',
      'tab-popover': '鼠标浮窗',
      'hero-search-ph': '搜索卡片内容、别名或 OCR 文字...',
      'float-hint': '点击下方卡片右上角「📌 钉桌面」，体验卡片从面板飞向桌面并随时变形',
      'hero-cap': '点击任意卡片的 📌 按钮钉到上方桌面，再点击「便签 / 胶囊 / 边条」实时转换形态',

      'cs-live': '实机录制 · Windows 11',
      'ctab-layouts': '6 种布局',
      'ctab-spatial': '多空间形态',
      'ctab-pin': '截图贴图',
      'ctab-smart': '链接识别',
      'ccap-layouts': 'Windows 11 实机演示：Ctrl+L 一键轮换底部、顶部、左右抽屉、居中双栏与鼠标浮窗',
      'ccap-spatial': 'Windows 11 实机演示：面板卡片 ⇄ 桌面便签 ⇄ 悬浮胶囊 ⇄ 18px 贴边微条自由转换',
      'ccap-pin': 'Windows 11 实机演示：截图快捷浮窗、邻近不重叠桌面贴图与透明度调节',
      'ccap-smart': 'Windows 11 实机演示：复制网页链接时静默弹出 Smart Action 浮窗，零打扰一键打开或净化',

      'mode-video': '实机演示',
      'mode-sandbox': '交互沙盒',
      'mode-smart-sb': '交互体验',

      'p1-t': '高辨识卡片界面',
      'p1-d': '按来源应用主色或内容类型自动着色，6 种布局模式 + Ctrl+滚轮自由调宽。',
      'p2-t': '多空间桌面形态',
      'p2-d': '独立悬浮便签、紧凑胶囊、左右贴边微条（悬停即看），全屏游戏/视频自动隐藏。',
      'p3-t': '截图贴图 & 智能链接',
      'p3-d': '截图即现快捷浮窗，不重叠邻近贴图；复制网页链接静默弹出零打扰动作胶囊。',

      'k-1': '核心亮点 01 · 卡片界面',
      'h2-1': '6 种面板布局 × 配色与宽度自由定制',
      'p-1': '无论是贴合屏幕底部的横向卡片流、写代码常用的侧边抽屉，还是居中双栏聚焦与鼠标就近浮窗，按 Ctrl+L 随时切换，卡片宽度也可 Ctrl+滚轮微调并锁定。',
      'l-bottom': '底部横栏',
      'l-top': '顶部横栏',
      'l-right': '右侧抽屉',
      'l-left': '左侧抽屉',
      'l-spotlight': '居中双栏',
      'l-popover': '鼠标浮窗',
      'pal-app': '按来源应用配色',
      'pal-type': '按内容类型配色',
      'w-label': '卡片宽度',
      'st-c1-t': '代码',
      'st-c1-d': '15 项单元测试全部通过',
      'st-c2-t': '色值',
      'st-c2-d': '宝石蓝主色',
      'st-c3-t': '链接',
      'st-c3-d': 'v2.3.3 发布页',
      'st-c4-t': '笔记',
      'st-c4-h': '待办清单',
      'st-c4-d': '[x] 完善 v2.3.3 文档',

      'k-2': '核心亮点 02 · 多空间形态与 1 ⇄ 2 转换',
      'h2-2': '一卡四态：面板卡片 ⇄ 桌面便签 ⇄ 胶囊 ⇄ 贴边微条',
      'p-2': '任意剪贴板卡片均可钉到桌面成为独立窗口、折叠为紧凑悬浮胶囊，或收起为 18px 贴边微条——平时不占工作区，鼠标轻扫即滑出预览。',
      'fn-1-s': 'Step 1 · 面板内',
      'fn-1-t': '面板卡片',
      'fn-1-d': 'Ctrl+拖出 / 右键钉桌面',
      'fn-2-s': 'Step 2 · 桌面独立窗',
      'fn-2-t': '桌面便签',
      'fn-2-d': '6 色底纸 · 四角调大小',
      'fn-3-s': 'Step 3 · 轻量态',
      'fn-3-t': '悬浮胶囊',
      'fn-3-d': '双击 / 按钮一键折叠',
      'fn-4-s': 'Step 4 · 极简态',
      'fn-4-t': '贴边微条（悬停即看）',
      'fn-4-d': '拖近屏幕边缘 · 悬停滑出',
      'edge-r': '吸附右侧边缘',
      'edge-l': '吸附左侧边缘',
      'sp-fs': '模拟全屏游戏/视频',
      'sp-fs-on': '退出全屏模式',
      'sp-hint-shelf': '当前位于主面板卡片流中 — 点击「桌面便签」将其钉到桌面空间',
      'sp-hint-card': '已钉到桌面！可切换 6 种低饱和底色，或继续折叠为悬浮胶囊',
      'sp-hint-capsule': '已折叠为紧凑悬浮胶囊！双击或拖近屏幕边缘可吸附为贴边微条',
      'sp-hint-strip': '已收起为贴边微条！鼠标轻扫边缘（手机点击）即可滑出预览，不遮挡工作区',
      'sp-fs-msg': '🎬 检测到全屏应用运行中 — 已自动临时隐藏所有桌面便签与边条',
      'pin-title': '📌 发布检查清单',
      'pin-topmost': '置顶',
      'pin-i1': '[x] 单元测试通过 (15/15)',
      'pin-i2': '[x] 安装包构建完成',
      'pin-i3': '[ ] 发布 LikePaste v2.3.3',

      'k-pin': '核心亮点 03 · 截图贴图',
      'h2-pin': '截图即现快捷浮窗，随手钉在工作区旁',
      'p-pin': '每次截图或批量复制图片后，LikePaste 都会弹出不抢焦点的快捷浮窗。支持邻近不重叠贴图、透明度与缩放微调，以及随时折叠为胶囊或贴边微条。',
      'pin-h1-t': '单张 / 多图快捷浮窗',
      'pin-h1-d': '系统截图或资源管理器复制多张图片后立即浮现，可逐张预览、复制或一键贴图。',
      'pin-h2-t': '邻近不重叠智能排布',
      'pin-h2-d': '通过 2D 空位检测算法在快捷浮窗旁展开桌面贴图，绝不盲目堆叠或遮挡浮窗本身。',
      'pin-h3-t': '滚轮缩放 · 透明度 · 悬停工具栏',
      'pin-h3-d': '支持滚轮无级缩放、调节半透明方便描图或对比文档，并可随时切换胶囊或贴边形态。',

      'k-3': '幕后能力引擎 · Smart Action 浮窗',
      'h2-3': '零打扰网页链接与智能内容识别',
      'p-3': '复制网页链接、学术 DOI、Unix 时间戳或压缩 JSON 时，在角落静默弹出不抢焦点的动作胶囊，一键直达浏览器、净化追踪参数或格式化。',
      'sm-doi': '学术 DOI',
      'sm-ts': 'Unix 时间戳',
      'sm-url': '追踪参数链接',
      'sm-json': '压缩 JSON',

      'k-qlo': '核心亮点 04 · 空格预览与离线 OCR',
      'h2-qlo': '按 Space 空格多格式大窗预览 × 离线双语 OCR 选字',
      'p-qlo': '在任意卡片上按 Space 即可开启大窗预览：图片支持最高 800% 锚点缩放，代码、Markdown 与色值自动高亮排版；内置 Windows.Media.Ocr 离线双语识别，图中文字直接划选、搜图直达。',
      'ql-head': 'Space · 多格式空格预览',
      'ql-t-img': '图片 (800% 缩放)',
      'ql-t-code': '代码高亮',
      'ql-t-md': 'Markdown',
      'ql-t-color': '色值卡片',
      'ql-dbl': '双击画面切换缩放',
      'ocr-head': '离线双语 OCR & Live Text 选字',
      'ocr-hint': '点击词块划选文字',
      'ocr-w-2': '离线双语',
      'ocr-w-4': '100% 本地',
      'ocr-w-7': '零上传',
      'ocr-mode-layout': '还原图片排版',
      'ocr-mode-merge': '智能合并断行',
      'ocr-copy-btn': '复制提取文本',
      'ocr-copied': '✓ 已复制',

      'k-ilabs': '功能交互实验室',
      'h2-ilabs': '在浏览器里直接体验其余核心引擎',
      'p-ilabs': '除了上方 4 段实机演示视频外，你可以在这里直接上手体验顺序粘贴栈、KaTeX → Word 原生公式、Office 格式清洗与 Ctrl+Z 无损撤回。',
      'lab1-head': '01 · 顺序粘贴栈 (Alt+Shift+V)',
      'lab1-desc': '先连续复制多个字段，再反复按 Alt+Shift+V 按先进先出（FIFO）顺序逐格填入表单。',
      'lab1-paste': '⚡ Alt+Shift+V 粘贴下一条',
      'lab1-reset': '重置队列',
      'lab2-head': '02 · TipTap Markdown & KaTeX → Word MathML',
      'lab2-desc': '所见即所得任务清单与 LaTeX 公式渲染，一键转换为 Word 可直接编辑的原生 MathML。',
      'md-p1': '高斯积分',
      'md-p2': '求根公式',
      'lab2-copy': '转换并复制 Word MathML',
      'lab3-head': '03 · Office 原生快照 & 分应用格式清洗',
      'lab3-desc': '针对不同目标应用自动切换粘贴策略：Word 保留原样、Notion 智能合并或代码编辑器纯文本。',
      'off-m1': 'Word（保留原样）',
      'off-m2': 'Notion（智能合并）',
      'off-m3': 'VS Code（纯文本）',
      'lab4-head': '04 · 100% 本地隐私脱敏 & Ctrl+Z 无损撤回',
      'lab4-desc': '全部历史仅存于本地 SQLite，零云端同步。API Key 自动脱敏并支持 TTL 自毁，单条删除无需弹窗，按 Ctrl+Z 瞬间恢复。',
      'lab4-undo': '↩ Ctrl+Z 撤回删除',

      'k-sc': '全键盘流',
      'h2-sc': '按 Ctrl+/ 随时呼出一页速查卡',
      'p-sc': '动态同步你的自定义快捷键，所有核心操作无需离开键盘。',
      'sc1-t': '全局与粘贴',
      'sc2-t': '导航与编辑',
      'sc3-t': '鼠标与空间手势',
      'sc-r1': '呼出 / 隐藏主面板',
      'sc-r2': '立即粘贴到原窗口',
      'sc-r3': '强制纯文本粘贴',
      'sc-r4': '秒贴第 1~9 张卡片',
      'sc-r5': '顺序粘贴栈下一条',
      'sc-r6': '打开快捷键速查卡',
      'sc-r7': 'QuickLook 大窗预览',
      'sc-r8': '新建 Markdown / 代码卡片',
      'sc-r9': '轮换 6 种界面布局',
      'sc-r10': '撤回最近删除的卡片',
      'sc-r11': '实时调节卡片宽度',
      'sc-r12': '多选卡片并批量合并',
      'sc-r13': '拖出生成桌面浮空便签',
      'sc-r14': '贴边收起为悬停微条',
      'sc-r15': '100% / 800% 缩放看图',

      'k-dl': '获取 LikePaste v2.3.3',
      'h2-dl': '一分钟上手，开箱即用',
      'p-dl': '基于 Rust 原生内核，低内存占用、秒开响应；首次启动附 3 步极简引导，支持安装包与绿色单文件。',
      'dl1-tag': '推荐 · 安装版',
      'dl1-t': 'Windows 安装包 (x64)',
      'dl1-p': '标准 NSIS 安装包，支持原地覆盖升级，完整保留全部历史与 settings.json。',
      'dl1-btn': '下载 Setup 安装包',
      'dl2-tag': '便携 · 绿色版',
      'dl2-t': '单文件绿色版 (.exe)',
      'dl2-p': '免安装便携版，依赖系统内置 WebView2，与安装版共用 %APPDATA%\\com.likepaste.app 数据目录。',
      'dl2-btn': '前往 Releases 下载',
      'rel-h': 'v2.3.3 核心更新内容',
      'rel-1': '对齐 Markdown 预览方向：主列表卡片默认显示纯文本源码，空格预览（QuickLook）默认直接渲染 Markdown，支持一键切换源码与双击编辑。',
      'rel-2': '贴图悬浮工具栏毛玻璃重塑：左上角置顶圆钮、右上角关闭圆钮，底部 Dock 按「复制 → 胶囊 → 贴边 → 编辑 → 提字」排序并在窄图自动收纳进 ··· 菜单。',
      'rel-3': '快捷图片浮窗精修：30×30 左上角下载圆钮（点击图片本体预览）、右上角删除与倒计时关闭双圆钮，底部精简为中英双语「贴图 / 胶囊」毛玻璃 Dock。',
      'rel-4': '延续 v2.3.1 统一复用浮层、模块化轻量默认开关、全形态语义化 Ctrl+滚轮调尺寸及主面板原生 CF_HDROP 图片拖出。',
      'rel-next': '下阶段计划（v2.3.4+）：继续围绕优化体验、轻量化、简洁高效打磨，推进动态 Windows 效率模式（EcoQoS）、流式 ZIP 备份恢复与代理分辨率图片编辑。',
      'k-faq': '常见疑问',
      'h2-faq': '开始前你可能想了解',
      'q1': '桌面便签、胶囊和边条在重启后还会保留吗？',
      'a1': '会的。所有桌面贴图的位置、尺寸、形态（卡片/胶囊/边条）、停靠边缘与底色均持久化在本地 SQLite 中，重启软件后自动恢复。',
      'q2': 'LikePaste 会上传我的剪贴板数据或联网吗？',
      'a2': '不会。LikePaste 100% 本地离线运行，所有数据保存在 %APPDATA%\\com.likepaste.app。仅当你手动点击「检查更新」时才会查询 GitHub Releases。',
      'q3': '覆盖安装新版本会丢失设置或历史记录吗？',
      'a3': '不会。settings.json 作为第一真相源采用原子写入与容错合并，升级或降级均不会重置你的偏好设置。',
      'q4': '支持哪些 Windows 系统版本？',
      'a4': '支持 Windows 10 (1903+) 与 Windows 11 64 位系统，离线 OCR 直接调用系统内置 Windows.Media.Ocr，无需额外模型包。',
      'q5': 'Windows 弹出 SmartScreen 警告（“Windows 已保护你的电脑”）怎么办？',
      'a5': '点击「更多信息」→「仍要运行」即可。开源社区版暂未购买商业代码签名证书，如有顾虑也可以直接从 GitHub 源码自行编译。',
      'q6': '更新或异常退出后打不开软件，如何在不丢数据的前提下恢复？',
      'a6': '先按 Alt+V 或检查右下角系统托盘（v2.2.3 起再次双击 .exe 会自动唤起主面板）。若旧进程残留卡住，在任务管理器结束 likepaste.exe 后仅删除 %LOCALAPPDATA%\\com.likepaste.app\\EBWebView 渲染缓存即可（零数据损失）；若仅需重置界面配置，将 %APPDATA%\\com.likepaste.app\\settings.json 改名为 settings.json.bak 后重启。',
      'q7': '为什么无法自动粘贴到管理员权限窗口？',
      'a7': '受 Windows UIPI 安全隔离限制，普通权限应用无法向管理员窗口发送 Ctrl+V。LikePaste 会自动退回为“仅复制到剪贴板”，手动按 Ctrl+V 即可（或以管理员身份运行 LikePaste）。',
      'q8': 'Alt+V 快捷键冲突或需要排查异常日志怎么办？',
      'a8': '右键右下角托盘图标 → 打开设置 → 快捷键即可更换组合键；异常诊断日志位于 %APPDATA%\\com.likepaste.app\\logs\\likepaste.log。',
      'foot-note': '100% 本地离线 · MIT 开源协议 · 基于 Tauri v2 与 Rust 构建',
      'foot-rel': '版本发布',
      'foot-chg': '更新日志',
      'foot-lic': 'MIT 开源协议'
    },
    en: {
      'rr-tag': 'v2.3.3 OUT NOW',
      'rr-text': 'Markdown QuickLook rendering by default, frosted-glass Pin & Image Quick-Access toolbars, unified overlay & direct native image drag',
      'rr-cta': 'See changelog →',
      'nav-layouts': 'Card UI',
      'nav-spatial': 'Spatial Forms',
      'nav-pin': 'Screenshot Pin',
      'nav-labs': 'Smart Link',
      'nav-sc': 'Shortcuts',
      'nav-dl': 'Download',
      'nav-star': 'GitHub',
      'nav-dl-btn': 'Get v2.3.3',
      'badge-1': 'Card UI × Spatial Forms',
      'badge-2': 'Windows 10 / 11',
      'badge-3': 'Ultra-Light · 100% Local',
      'h1a': 'Paste the way ',
      'h1b': 'you like',
      'h1c': '.',
      'sub-slogan': 'Every clip is a card—free to morph across your desktop space.',
      'lead': 'Browse history in a high-contrast card stream, then pin any card straight onto your desktop as a sticky note, collapse it into a floating capsule, or tuck it into an auto-peeking edge strip.',
      'hook': '<b>Card Shelf · Desktop Note · Floating Capsule · Edge Strip</b> · Fluidly convertible.',
      'cta-dl': 'Download v2.3.3',
      'cta-gh': 'View on GitHub',
      'works': 'Ultra-light Rust + Tauri v2 (~9 MB) · 100% local SQLite, zero telemetry & lossless upgrades',

      'hero-mode-cinema': '● Real Capture',
      'hero-mode-sim': '⚡ Interactive Sim',
      'sim-copy-btn': '⚡ Simulate Ctrl+C',
      'tab-bottom': 'Bottom',
      'tab-spotlight': 'Spotlight',
      'tab-drawer': 'Drawer',
      'tab-popover': 'Popover',
      'hero-search-ph': 'Search cards, aliases, or OCR text...',
      'float-hint': 'Click "📌 Pin" on any card below to fly it onto the desktop and morph its form',
      'hero-cap': 'Click 📌 on any card to pin it to the desktop space above, then morph between Card / Capsule / Strip',

      'cs-live': 'Real Capture · Windows 11',
      'ctab-layouts': '6 Layouts',
      'ctab-spatial': 'Spatial Forms',
      'ctab-pin': 'Screenshot Pin',
      'ctab-smart': 'Smart Link',
      'ccap-layouts': 'Real Windows 11 capture: cycle Bottom, Top, Left/Right Drawers, Spotlight & Cursor Popover with Ctrl+L',
      'ccap-spatial': 'Real Windows 11 capture: fluidly convert between Panel Card ⇄ Sticky Note ⇄ Capsule ⇄ 18px Edge Strip',
      'ccap-pin': 'Real Windows 11 capture: instant screenshot quick-access overlay, adjacent pinning & opacity control',
      'ccap-smart': 'Real Windows 11 capture: copy a URL to trigger the zero-focus Smart Action Pill in the corner',

      'mode-video': 'Real Capture',
      'mode-sandbox': 'Interactive Sandbox',
      'mode-smart-sb': 'Interactive Smart Pill',

      'p1-t': 'Card-First UI',
      'p1-d': 'Auto-colored by source app or content type, 6 panel layouts, and Ctrl+Wheel card width.',
      'p2-t': 'Multi-Spatial Forms',
      'p2-d': 'Desktop sticky notes, compact capsules, and auto-peeking edge strips that hide during fullscreen.',
      'p3-t': 'Screenshot & Smart Actions',
      'p3-d': 'Instant quick-access overlay for screenshots, adjacent desktop pinning, and zero-focus URL pills.',

      'k-1': 'Core Highlight 01 · Card Interface',
      'h2-1': '6 Panel Layouts × Live Palette & Width Control',
      'p-1': 'Switch instantly between Bottom/Top shelves, Left/Right drawers, Center Spotlight, and Cursor Popover with Ctrl+L. Color cards by source app or content type, and resize with Ctrl+Wheel.',
      'l-bottom': 'Bottom Bar',
      'l-top': 'Top Bar',
      'l-right': 'Right Drawer',
      'l-left': 'Left Drawer',
      'l-spotlight': 'Spotlight',
      'l-popover': 'Popover',
      'pal-app': 'App Accent Colors',
      'pal-type': 'Content Type Colors',
      'w-label': 'Card Width',
      'st-c1-t': 'Code',
      'st-c1-d': '15 unit tests passed',
      'st-c2-t': 'Color',
      'st-c2-d': 'Sapphire Primary',
      'st-c3-t': 'Link',
      'st-c3-d': 'v2.3.3 Releases',
      'st-c4-t': 'Markdown',
      'st-c4-h': 'Checklist',
      'st-c4-d': '[x] Ship v2.3.3 Docs',

      'k-2': 'Core Highlight 02 · Spatial Forms & 1 ⇄ 2 Conversion',
      'h2-2': 'One Card, Four States: Shelf ⇄ Sticky Note ⇄ Capsule ⇄ Edge Strip',
      'p-2': 'Pin any clipboard card to your desktop, collapse it into a compact floating capsule, or tuck it into an 18px auto-peeking edge strip that stays out of your way until hovered.',
      'fn-1-s': 'Step 1 · In Panel',
      'fn-1-t': 'Panel Card',
      'fn-1-d': 'Ctrl+Drag Out / Right-Click',
      'fn-2-s': 'Step 2 · Desktop Window',
      'fn-2-t': 'Sticky Note',
      'fn-2-d': '6 Soft Tones · 4-Corner Resize',
      'fn-3-s': 'Step 3 · Compact Form',
      'fn-3-t': 'Floating Capsule',
      'fn-3-d': 'Double-Click / 1-Click Fold',
      'fn-4-s': 'Step 4 · Minimal Form',
      'fn-4-t': 'Edge Strip (Hover Peek)',
      'fn-4-d': 'Dock to Edge · Hover to Peek',
      'edge-r': 'Dock Right Edge',
      'edge-l': 'Dock Left Edge',
      'sp-fs': 'Simulate Fullscreen App',
      'sp-fs-on': 'Exit Fullscreen',
      'sp-hint-shelf': 'Currently inside the main card shelf — click "Sticky Note" to pin it to desktop',
      'sp-hint-card': 'Pinned to desktop! Try the 6 soft themes or fold it into a floating capsule',
      'sp-hint-capsule': 'Folded into a floating capsule! Dock it to the screen edge as a minimal strip',
      'sp-hint-strip': 'Tucked into an auto-peeking edge strip! Hover (or tap) the edge to peek anytime',
      'sp-fs-msg': '🎬 Fullscreen app detected — desktop cards & edge strips temporarily hidden',
      'pin-title': '📌 Release Checklist',
      'pin-topmost': 'Topmost',
      'pin-i1': '[x] cargo test --lib (15/15)',
      'pin-i2': '[x] pnpm.cmd tauri build',
      'pin-i3': '[ ] Publish LikePaste v2.3.3',

      'k-pin': 'Core Highlight 03 · Screenshot Pin',
      'h2-pin': 'Snap, Preview, and Pin Right Beside Your Work',
      'p-pin': 'Every screenshot pops up an unobtrusive quick-access overlay. Pin multiple images side-by-side without overlapping, adjust opacity, or collapse them into capsules while referencing documents.',
      'pin-h1-t': 'Multi-Image Quick Overlay',
      'pin-h1-d': 'Copy one or multiple screenshots from Snipping Tool or Explorer and act on them immediately.',
      'pin-h2-t': 'Adjacent Non-Overlapping Placement',
      'pin-h2-d': 'Pinned images open cleanly beside the quick-access overlay using 2D slot detection—never stacked blindly.',
      'pin-h3-t': 'Opacity, Zoom & Hover Toolbar',
      'pin-h3-d': 'Scroll to zoom, adjust transparency for tracing/comparing, or morph into a capsule/strip anytime.',

      'k-3': 'Supporting Engines · Smart Action Pill',
      'h2-3': 'Zero-Focus URL & Content Recognition',
      'p-3': 'Copy a URL, academic DOI, Unix timestamp, or minified JSON—LikePaste quietly surfaces a non-stealing action pill so you can open, clean, or format in one click.',
      'sm-doi': 'Academic DOI',
      'sm-ts': 'Unix Timestamp',
      'sm-url': 'Tracking URL',
      'sm-json': 'Minified JSON',

      'k-qlo': 'Core Highlight 04 · QuickLook & Offline OCR',
      'h2-qlo': 'Press Space for Multi-Format Preview & Offline Live Text',
      'p-qlo': 'Hit Space on any card for an anchored 800% image zoom, syntax-highlighted code, rendered Markdown, or color inspector—plus zero-download Windows.Media.Ocr word selection.',
      'ql-head': 'Space · Multi-Format QuickLook',
      'ql-t-img': 'Image (800% Zoom)',
      'ql-t-code': 'Code',
      'ql-t-md': 'Markdown',
      'ql-t-color': 'Color',
      'ql-dbl': 'Double-click to toggle zoom',
      'ocr-head': 'Offline Bilingual OCR & Live Text',
      'ocr-hint': 'Click words to select',
      'ocr-w-2': 'Bilingual',
      'ocr-w-4': '100% Local',
      'ocr-w-7': 'Zero-Upload',
      'ocr-mode-layout': 'Preserve Layout',
      'ocr-mode-merge': 'Smart Merge Lines',
      'ocr-copy-btn': 'Copy Extracted',
      'ocr-copied': '✓ Copied',

      'k-ilabs': 'Interactive Feature Labs',
      'h2-ilabs': 'Try Every Core Engine Live in Your Browser',
      'p-ilabs': 'Beyond the 4 recorded demos above, test Paste Stack sequential filling, KaTeX → Word MathML conversion, Office format cleaning, and Ctrl+Z lossless undo right here.',
      'lab1-head': '01 · Sequential Paste Stack (Alt+Shift+V)',
      'lab1-desc': 'Copy multiple fields first, then press Alt+Shift+V repeatedly to paste them into a form in exact FIFO order.',
      'lab1-paste': '⚡ Alt+Shift+V Paste Next',
      'lab1-reset': 'Reset Queue',
      'lab2-head': '02 · TipTap Markdown & KaTeX → Word MathML',
      'lab2-desc': 'Interactive WYSIWYG checklists and LaTeX math that converts into native editable Word MathML in one click.',
      'md-p1': 'Gaussian Integral',
      'md-p2': 'Quadratic Formula',
      'lab2-copy': 'Convert & Copy Word MathML',
      'lab3-head': '03 · Office Raw Format & Per-App Cleaning',
      'lab3-desc': 'Switch paste formatting rules per target app: preserve native Word/Excel binary styles, smart-merge font/size, or strip to plain text.',
      'off-m1': 'Word (Keep Source)',
      'off-m2': 'Notion (Smart Merge)',
      'off-m3': 'VS Code (Plain Text)',
      'lab4-head': '04 · 100% Local Privacy & Ctrl+Z Undo',
      'lab4-desc': 'All data stays strictly in local SQLite—zero cloud sync. API keys auto-mask with TTL, and Ctrl+Z restores deleted cards losslessly.',
      'lab4-undo': '↩ Ctrl+Z Undo Delete',

      'k-sc': 'Keyboard-First',
      'h2-sc': 'Press Ctrl+/ for the one-page cheatsheet',
      'p-sc': 'Synced with your custom hotkeys so you can navigate, preview, and paste without leaving the keyboard.',
      'sc1-t': 'Global & Paste',
      'sc2-t': 'Navigation & Edit',
      'sc3-t': 'Mouse & Spatial Gestures',
      'sc-r1': 'Show / Hide Panel',
      'sc-r2': 'Paste to Previous App',
      'sc-r3': 'Paste Plain Text',
      'sc-r4': 'Instant Paste #1–#9',
      'sc-r5': 'Paste Stack Next',
      'sc-r6': 'Shortcut Cheatsheet',
      'sc-r7': 'QuickLook Preview',
      'sc-r8': 'New Markdown / Code Card',
      'sc-r9': 'Cycle 6 Layouts',
      'sc-r10': 'Undo Delete',
      'sc-r11': 'Resize Card Width',
      'sc-r12': 'Multi-Select & Merge',
      'sc-r13': 'Pin Floating Card',
      'sc-r14': 'Dock Auto-Peek Edge Strip',
      'sc-r15': '100% / 800% Zoom',

      'k-dl': 'Get LikePaste v2.3.3',
      'h2-dl': 'Ready in under a minute',
      'p-dl': 'Native Rust core with tiny RAM footprint and instant launch. Includes a 3-step guide as NSIS setup or portable .exe.',
      'dl1-tag': 'Recommended · Installer',
      'dl1-t': 'Windows Setup (x64)',
      'dl1-p': 'Standard NSIS installer. Upgrading in place preserves all history and settings.json.',
      'dl1-btn': 'Download Setup .exe',
      'dl2-tag': 'Portable · Single Binary',
      'dl2-t': 'Portable Executable',
      'dl2-p': 'Portable binary with zero install—uses Windows built-in WebView2 and shares %APPDATA%\\com.likepaste.app.',
      'dl2-btn': 'Open GitHub Releases',
      'rel-h': 'What’s New in v2.3.3',
      'rel-1': 'Reversed Markdown preview direction: main list cards default to clean plain-text source, while Spacebar QuickLook renders Markdown by default with one-click Source/Markdown toggle and double-click editing.',
      'rel-2': 'Redesigned Pinned Image frosted-glass controls: top-left Pin orb, top-right Close orb, and priority-ordered bottom Dock (Copy → Capsule → Dock → Edit → LiveText) with an automatic ··· overflow menu on narrow images.',
      'rel-3': 'Refined Image Quick-Access frosted-glass toolbar: 30×30 top-left Download orb (click image to preview), top-right Delete & countdown Close orbs, and bilingual bottom Pin / Capsule Dock.',
      'rel-4': 'Includes v2.3.1 unified overlay window, modular lightweight defaults, layout-aware Ctrl+Wheel sizing, and direct native CF_HDROP image file drag.',
      'rel-next': 'Next Phase (v2.3.4+): Continuing to optimize everyday experience, lightweight footprint, simplicity, and high efficiency—including dynamic Windows Efficiency Mode (EcoQoS), streaming ZIP backup, and proxy-resolution Image Studio.',
      'k-faq': 'FAQ',
      'h2-faq': 'Good to know before you start',
      'q1': 'Do desktop sticky notes, capsules, and strips persist across restarts?',
      'a1': 'Yes. Every pinned card’s position, size, form (card/capsule/strip), docked edge, and color theme are saved in SQLite and restored automatically.',
      'q2': 'Does LikePaste upload my clipboard history?',
      'a2': 'Never. LikePaste runs 100% offline inside %APPDATA%\\com.likepaste.app. Network access only happens on manual "Check for Updates".',
      'q3': 'Will upgrading overwrite my preferences or history?',
      'a3': 'No. settings.json is the primary source of truth with atomic writes and resilient merging across upgrades.',
      'q4': 'Which Windows versions are supported?',
      'a4': 'Windows 10 (1903+) and Windows 11 (64-bit). Offline OCR uses built-in Windows.Media.Ocr with zero extra downloads.',
      'q5': 'Windows SmartScreen shows "Windows protected your PC" — is it safe?',
      'a5': 'Yes. Click "More info" → "Run anyway". Open-source community builds are currently unsigned; you can also inspect the source or build locally from GitHub.',
      'q6': 'What if the app won’t open after a crash or update? How do I recover without losing data?',
      'a6': 'First check the system tray (^) or press Alt+V (in v2.2.3+, relaunching wakes the existing panel). If a stuck process remains, end likepaste.exe in Task Manager and delete only %LOCALAPPDATA%\\com.likepaste.app\\EBWebView (WebView2 cache, zero history loss). To reset only UI settings, rename %APPDATA%\\com.likepaste.app\\settings.json to settings.json.bak.',
      'q7': 'Why doesn’t auto-paste work inside Administrator windows?',
      'a7': 'Windows UIPI blocks non-elevated apps from sending Ctrl+V to elevated windows. LikePaste still copies the item to your clipboard—just press Ctrl+V manually, or run LikePaste as Administrator.',
      'q8': 'What if Alt+V conflicts with another app, or I need to check error logs?',
      'a8': 'Right-click the tray icon → Open Settings → Shortcuts to bind another hotkey. For diagnostics, check %APPDATA%\\com.likepaste.app\\logs\\likepaste.log.',
      'foot-note': '100% Local Offline · MIT License · Built with Tauri v2 & Rust',
      'foot-rel': 'Releases',
      'foot-chg': 'Changelog',
      'foot-lic': 'MIT License'
    }
  };

  function getLang() {
    return document.documentElement.lang.indexOf('en') === 0 ? 'en' : 'zh';
  }

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    var s = Math.floor(sec);
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  /* ---------- 1. Hero Fused Showcase (Cinema + Interactive Simulator) ---------- */
  window.setHeroMode = function (mode) {
    var btns = document.querySelectorAll('[data-hero-mode]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-hero-mode') === mode);
    }
    var cinemaView = document.getElementById('hero-view-cinema');
    var simView = document.getElementById('hero-view-sim');
    if (cinemaView) cinemaView.classList.toggle('active', mode === 'cinema');
    if (simView) simView.classList.toggle('active', mode === 'sim');

    var v = document.getElementById('hero-cs-video');
    if (v) {
      if (mode === 'cinema' && v.getAttribute('data-user-paused') !== '1') {
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
      } else if (mode !== 'cinema') {
        v.pause();
      }
    }
  };

  var baseCards = [
    {
      id: 1, app: 'VS Code', tagZh: 'Rust', tagEn: 'Rust', kind: 'code',
      title: 'pub fn show_shelf(app: &AppHandle)',
      subZh: '捕获前景窗口句柄并呼出面板', subEn: 'Capture foreground HWND & show shelf',
      ocrZh: '', ocrEn: ''
    },
    {
      id: 2, app: 'Snipping', tagZh: '1920×1080', tagEn: '1920×1080', kind: 'ocr',
      title: 'Release_Notes_v2.3.3.png',
      subZh: '离线 OCR 已建索引', subEn: 'Offline OCR Indexed',
      ocrZh: 'OCR: LikePaste v2.3.3 发布', ocrEn: 'OCR: LikePaste v2.3.3 Release'
    },
    {
      id: 3, app: 'TipTap', tagZh: 'Markdown', tagEn: 'Markdown', kind: 'md',
      title: 'Weekly Sync & LaTeX',
      subZh: 'E = mc^2 · [x] 发布 v2.3.3', subEn: 'E = mc^2 · [x] Ship v2.3.3',
      ocrZh: '', ocrEn: ''
    }
  ];
  var extraCopies = [
    {
      id: 4, app: 'Chrome', tagZh: 'DOI', tagEn: 'DOI', kind: 'link',
      title: 'doi.org/10.1038/s41586-024-07487-w',
      subZh: '智能动作浮窗已就绪', subEn: 'Smart Action Ready',
      ocrZh: '', ocrEn: ''
    },
    {
      id: 5, app: 'Terminal', tagZh: 'Cargo', tagEn: 'Cargo', kind: 'code',
      title: 'cargo test --lib -> 15 passed',
      subZh: '15 项测试全部通过', subEn: '0 failed · undo_last_delete',
      ocrZh: '', ocrEn: ''
    }
  ];
  var copyCursor = 0;
  var heroCards = baseCards.slice();
  var heroPinned = null;
  var heroPinForm = 'card';

  function showHeroToast(msg) {
    var toast = document.getElementById('hero-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toast.classList.remove('show'); }, 1800);
  }

  function renderHeroPin() {
    var zone = document.getElementById('desktop-float-zone');
    if (!zone) return;
    zone.textContent = '';
    if (!heroPinned) {
      var hint = document.createElement('div');
      hint.className = 'float-zone-hint';
      hint.textContent = dict[getLang()]['float-hint'];
      zone.appendChild(hint);
      return;
    }

    var en = getLang() === 'en';
    var pin = document.createElement('div');
    pin.className = 'hero-pin form-' + heroPinForm;

    var stripTag = document.createElement('div');
    stripTag.className = 'hero-strip-tag';
    stripTag.textContent = 'PIN';
    pin.appendChild(stripTag);

    var inner = document.createElement('div');
    inner.className = 'hero-pin-inner';

    var top = document.createElement('div');
    top.className = 'hero-pin-top';

    var title = document.createElement('span');
    title.textContent = '📌 ' + heroPinned.app + ' · ' + (en ? heroPinned.tagEn : heroPinned.tagZh);

    var actions = document.createElement('div');
    actions.className = 'hero-pin-actions';
    var forms = [
      { id: 'card', zh: '便签', en: 'Card' },
      { id: 'capsule', zh: '胶囊', en: 'Capsule' },
      { id: 'strip', zh: '边条', en: 'Strip' }
    ];
    forms.forEach(function (f) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mini-morph' + (heroPinForm === f.id ? ' on' : '');
      b.textContent = en ? f.en : f.zh;
      b.onclick = function () { window.morphHeroPin(f.id); };
      actions.appendChild(b);
    });
    var closeB = document.createElement('button');
    closeB.type = 'button';
    closeB.className = 'mini-morph';
    closeB.textContent = '×';
    closeB.onclick = function () { window.closeHeroPin(); };
    actions.appendChild(closeB);

    top.appendChild(title);
    top.appendChild(actions);

    var body = document.createElement('div');
    body.className = 'hero-pin-body';
    body.textContent = heroPinned.title;

    inner.appendChild(top);
    inner.appendChild(body);
    pin.appendChild(inner);
    zone.appendChild(pin);
  }

  function renderHeroCards() {
    var container = document.getElementById('hero-cards');
    var countEl = document.getElementById('hero-count');
    var input = document.getElementById('hero-search');
    if (!container) return;
    var en = getLang() === 'en';
    var q = (input ? input.value : '').trim().toLowerCase();
    var filtered = heroCards.filter(function (c) {
      if (!q) return true;
      var hay = [c.app, c.tagZh, c.tagEn, c.title, c.subZh, c.subEn, c.ocrZh, c.ocrEn].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    if (countEl) {
      countEl.textContent = en ? filtered.length + ' cards' : filtered.length + ' 张卡片';
    }
    container.textContent = '';
    if (filtered.length === 0) {
      var empty = document.createElement('div');
      empty.style.gridColumn = '1 / -1';
      empty.style.padding = '18px 8px';
      empty.style.textAlign = 'center';
      empty.style.color = '#94a3b8';
      empty.style.fontSize = '12px';
      empty.textContent = en ? 'No matching cards' : '未找到匹配卡片';
      container.appendChild(empty);
      return;
    }

    filtered.slice(0, 3).forEach(function (c) {
      var card = document.createElement('div');
      card.className = 'mcard';

      var head = document.createElement('div');
      head.className = 'mcard-head ' + c.kind;
      var s1 = document.createElement('span');
      s1.textContent = c.app;
      var pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'pin-trigger';
      pinBtn.textContent = en ? '📌 Pin' : '📌 钉桌面';
      pinBtn.onclick = function () { window.pinHeroCard(c.id); };
      head.appendChild(s1);
      head.appendChild(pinBtn);

      var body = document.createElement('div');
      body.className = 'mcard-body';
      var code = document.createElement('code');
      code.textContent = c.title;
      var sub = document.createElement('div');
      sub.style.marginTop = '3px';
      sub.style.fontSize = '10px';
      sub.style.color = '#94a3b8';
      sub.textContent = en ? c.subEn : c.subZh;
      body.appendChild(code);
      body.appendChild(sub);

      var ocrTxt = en ? c.ocrEn : c.ocrZh;
      if (ocrTxt) {
        var chip = document.createElement('span');
        chip.className = 'ocr-chip';
        chip.textContent = ocrTxt;
        body.appendChild(chip);
      }
      card.appendChild(head);
      card.appendChild(body);
      container.appendChild(card);
    });
  }

  window.pinHeroCard = function (id) {
    var found = heroCards.filter(function (c) { return c.id === id; })[0];
    if (!found) return;
    heroPinned = found;
    heroPinForm = 'card';
    renderHeroPin();
    showHeroToast(getLang() === 'en' ? 'Pinned to desktop space!' : '已钉到桌面！可继续切换为胶囊或边条');
  };

  window.morphHeroPin = function (form) {
    heroPinForm = form;
    renderHeroPin();
    var msgMap = {
      card: getLang() === 'en' ? 'Expanded to Desktop Card' : '已切换为桌面便签',
      capsule: getLang() === 'en' ? 'Folded into Floating Capsule' : '已折叠为悬浮胶囊',
      strip: getLang() === 'en' ? 'Tucked into Edge Strip (hover to peek)' : '已收起为贴边微条（悬停即看）'
    };
    showHeroToast(msgMap[form] || '');
  };

  window.closeHeroPin = function () {
    heroPinned = null;
    renderHeroPin();
  };

  window.setHeroLayout = function (mode) {
    var shelf = document.getElementById('hero-shelf');
    if (shelf) shelf.className = 'mock-shelf mode-' + mode;
    var pills = document.querySelectorAll('.layout-pill');
    for (var i = 0; i < pills.length; i++) {
      pills[i].classList.toggle('on', pills[i].getAttribute('data-layout') === mode);
    }
  };

  window.simulateCopy = function () {
    var item = extraCopies[copyCursor % extraCopies.length];
    copyCursor++;
    heroCards.unshift(item);
    if (heroCards.length > 5) heroCards.pop();
    renderHeroCards();
    var tag = getLang() === 'en' ? item.tagEn : item.tagZh;
    showHeroToast((getLang() === 'en' ? 'Captured from ' : '已捕获来自 ') + item.app + ' · ' + tag);
  };

  /* ---------- 1b. Hero 4-in-1 Cinema Stage ---------- */
  var cinemaDemos = {
    layouts: {
      src: 'assets/media/demo-layouts.mp4?v=2',
      poster: 'assets/media/demo-layouts-poster.jpg',
      titleEn: '6 Panel Layouts Switching (Ctrl+L)',
      titleZh: '6 种面板布局一键切换 (Ctrl+L)'
    },
    spatial: {
      src: 'assets/media/demo-spatial.mp4',
      poster: 'assets/media/demo-spatial-poster.jpg',
      titleEn: 'Multi-Spatial Forms: Card ⇄ Capsule ⇄ Edge Strip',
      titleZh: '多空间形态自由转换：便签 ⇄ 胶囊 ⇄ 贴边微条'
    },
    pin: {
      src: 'assets/media/demo-pin-image.mp4',
      poster: 'assets/media/demo-pin-image-poster.jpg',
      titleEn: 'Screenshot Quick Access & Desktop Pinning',
      titleZh: '截图快捷浮窗与桌面贴图演示'
    },
    smart: {
      src: 'assets/media/demo-smart-link.mp4',
      poster: 'assets/media/demo-smart-link-poster.jpg',
      titleEn: 'Zero-Focus Smart Action Pill (URL Recognition)',
      titleZh: 'Smart Action 零打扰网页链接识别浮窗'
    }
  };
  var reelOrder = ['layouts', 'spatial', 'pin', 'smart'];
  var activeCinemaKey = 'layouts';

  function updateHeroChapterBadge() {
    var badge = document.getElementById('hero-chapter-badge');
    if (!badge) return;
    var idx = reelOrder.indexOf(activeCinemaKey);
    var num = '0' + (idx >= 0 ? idx + 1 : 1) + ' / 0' + reelOrder.length;
    var tabLabel = dict[getLang()]['ctab-' + activeCinemaKey] || '';
    badge.textContent = num + ' · ' + tabLabel;
  }

  window.setHeroCinema = function (key) {
    var item = cinemaDemos[key];
    if (!item) return;
    activeCinemaKey = key;
    var curIdx = reelOrder.indexOf(key);

    var segs = document.querySelectorAll('.reel-seg');
    for (var i = 0; i < segs.length; i++) {
      var sKey = segs[i].getAttribute('data-reel-key');
      var sIdx = reelOrder.indexOf(sKey);
      segs[i].classList.toggle('active', sKey === key);
      segs[i].classList.toggle('done', sIdx >= 0 && sIdx < curIdx);
      var rf = segs[i].querySelector('.reel-fill');
      if (rf) rf.style.width = sIdx < curIdx ? '100%' : '0%';
    }

    var player = document.getElementById('hero-cs-player');
    var video = document.getElementById('hero-cs-video');
    var cap = document.getElementById('hero-cinema-cap');

    if (player) {
      player.setAttribute('data-title-en', item.titleEn);
      player.setAttribute('data-title-zh', item.titleZh);
      player.classList.remove('is-paused');
    }
    if (video) {
      video.removeAttribute('data-user-paused');
      video.classList.add('is-switching');
      video.poster = item.poster;
      var srcEl = video.querySelector('source');
      if (srcEl) srcEl.src = item.src;
      video.src = item.src;
      video.load();
      var onCanPlay = function () {
        video.classList.remove('is-switching');
        video.removeEventListener('canplay', onCanPlay);
      };
      video.addEventListener('canplay', onCanPlay);
      setTimeout(function () { video.classList.remove('is-switching'); }, 220);
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    }
    updateHeroChapterBadge();
    if (cap) {
      var capKey = 'ccap-' + key;
      cap.setAttribute('data-i', capKey);
      cap.textContent = dict[getLang()][capKey] || '';
    }
  };

  /* ---------- 2. CleanShot-Style Video Player & Lightbox ---------- */
  function openLightbox(src, poster, title) {
    var heroVideo = document.getElementById('hero-cs-video');
    if (heroVideo) {
      heroVideo.addEventListener('timeupdate', function () {
        var dur = heroVideo.duration || 0;
        var cur = heroVideo.currentTime || 0;
        var seg = document.querySelector('.reel-seg.active .reel-fill');
        if (seg && dur > 0) {
          seg.style.width = ((cur / dur) * 100).toFixed(2) + '%';
        }
      });
      heroVideo.addEventListener('ended', function () {
        var idx = reelOrder.indexOf(activeCinemaKey);
        var nextKey = reelOrder[(idx + 1) % reelOrder.length];
        window.setHeroCinema(nextKey);
      });
    }

    var lb = document.getElementById('video-lightbox');
    var lbVideo = document.getElementById('lb-video');
    var lbTitle = document.getElementById('lb-title');
    if (!lb || !lbVideo) return;
    if (lbTitle) lbTitle.textContent = title || 'LikePaste Demo';
    lbVideo.poster = poster || '';
    lbVideo.src = src;
    lbVideo.load();
    lb.classList.add('open');
    var p = lbVideo.play();
    if (p && p.catch) p.catch(function () {});
  }

  function closeLightbox() {
    var heroVideo = document.getElementById('hero-cs-video');
    if (heroVideo) {
      heroVideo.addEventListener('timeupdate', function () {
        var dur = heroVideo.duration || 0;
        var cur = heroVideo.currentTime || 0;
        var seg = document.querySelector('.reel-seg.active .reel-fill');
        if (seg && dur > 0) {
          seg.style.width = ((cur / dur) * 100).toFixed(2) + '%';
        }
      });
      heroVideo.addEventListener('ended', function () {
        var idx = reelOrder.indexOf(activeCinemaKey);
        var nextKey = reelOrder[(idx + 1) % reelOrder.length];
        window.setHeroCinema(nextKey);
      });
    }

    var lb = document.getElementById('video-lightbox');
    var lbVideo = document.getElementById('lb-video');
    if (lb) lb.classList.remove('open');
    if (lbVideo) {
      lbVideo.pause();
      lbVideo.removeAttribute('src');
      lbVideo.load();
    }
  }

  function initCleanShotPlayers() {
    var players = document.querySelectorAll('.cs-player');
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    for (var i = 0; i < players.length; i++) {
      (function (player) {
        var video = player.querySelector('.cs-video');
        var playBtn = player.querySelector('.cs-btn-play');
        var progress = player.querySelector('.cs-progress');
        var fill = player.querySelector('.cs-progress-fill');
        var timeEl = player.querySelector('.cs-time');
        var speedBtn = player.querySelector('.cs-btn-speed');
        var expandBtn = player.querySelector('.cs-btn-expand');
        if (!video) return;

        function syncPlayState() {
          var paused = video.paused;
          player.classList.toggle('is-paused', paused);
          if (playBtn) playBtn.textContent = paused ? '▶' : '⏸';
        }

        function syncProgress() {
          var dur = video.duration || 0;
          var cur = video.currentTime || 0;
          if (fill) fill.style.width = dur > 0 ? ((cur / dur) * 100).toFixed(2) + '%' : '0%';
          if (timeEl) timeEl.textContent = formatTime(cur) + ' / ' + formatTime(dur);
        }

        video.addEventListener('play', syncPlayState);
        video.addEventListener('pause', syncPlayState);
        video.addEventListener('timeupdate', syncProgress);
        video.addEventListener('loadedmetadata', syncProgress);

        if (playBtn) {
          playBtn.addEventListener('click', function () {
            if (video.paused) {
              video.removeAttribute('data-user-paused');
              var p = video.play();
              if (p && p.catch) p.catch(function () {});
            } else {
              video.setAttribute('data-user-paused', '1');
              video.pause();
            }
          });
        }

        if (speedBtn) {
          speedBtn.addEventListener('click', function () {
            var next = video.playbackRate === 1.5 ? 1 : 1.5;
            video.playbackRate = next;
            speedBtn.textContent = next + '×';
          });
        }

        if (progress) {
          var seeking = false;
          function seekAt(clientX) {
            var rect = progress.getBoundingClientRect();
            if (!rect.width || !video.duration) return;
            var ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
            video.currentTime = ratio * video.duration;
          }
          progress.addEventListener('mousedown', function (e) {
            seeking = true;
            seekAt(e.clientX);
          });
          window.addEventListener('mousemove', function (e) {
            if (seeking) seekAt(e.clientX);
          });
          window.addEventListener('mouseup', function () {
            seeking = false;
          });
          progress.addEventListener('click', function (e) {
            seekAt(e.clientX);
          });
        }

        if (expandBtn) {
          expandBtn.addEventListener('click', function () {
            var srcEl = video.querySelector('source');
            var src = video.currentSrc || (srcEl ? srcEl.src : '') || video.src;
            var en = getLang() === 'en';
            var title = player.getAttribute(en ? 'data-title-en' : 'data-title-zh') || 'LikePaste Demo';
            openLightbox(src, video.poster, title);
          });
        }

        syncPlayState();
      })(players[i]);
    }

    if ('IntersectionObserver' in window && !reduceMotion) {
      var obs = new IntersectionObserver(function (entries) {
        for (var j = 0; j < entries.length; j++) {
          var ent = entries[j];
          var player = ent.target;
          var video = player.querySelector('.cs-video');
          if (!video) continue;
          var heroView = player.closest('#hero-view-cinema');
          var heroHidden = heroView && !heroView.classList.contains('active');
          if (ent.isIntersecting && !heroHidden && video.getAttribute('data-user-paused') !== '1') {
            var p = video.play();
            if (p && p.catch) p.catch(function () {});
          } else {
            video.pause();
          }
        }
      }, { threshold: 0.35 });

      for (var k = 0; k < players.length; k++) {
        obs.observe(players[k]);
      }
    }

    var heroVideo = document.getElementById('hero-cs-video');
    if (heroVideo) {
      heroVideo.addEventListener('timeupdate', function () {
        var dur = heroVideo.duration || 0;
        var cur = heroVideo.currentTime || 0;
        var seg = document.querySelector('.reel-seg.active .reel-fill');
        if (seg && dur > 0) {
          seg.style.width = ((cur / dur) * 100).toFixed(2) + '%';
        }
      });
      heroVideo.addEventListener('ended', function () {
        var idx = reelOrder.indexOf(activeCinemaKey);
        var nextKey = reelOrder[(idx + 1) % reelOrder.length];
        window.setHeroCinema(nextKey);
      });
    }

    var lb = document.getElementById('video-lightbox');
    var lbClose = document.getElementById('lb-close');
    if (lbClose) lbClose.addEventListener('click', closeLightbox);
    if (lb) {
      lb.addEventListener('click', function (e) {
        if (e.target === lb) closeLightbox();
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeLightbox();
    });
  }

  /* ---------- 4. Section 1 Sandbox: 6-Layout & Card UI Studio ---------- */
  window.setStudioLayout = function (mode) {
    var stage = document.getElementById('studio-stage');
    if (stage) stage.className = 'studio-stage st-' + mode;
    var btns = document.querySelectorAll('[data-st-layout]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-st-layout') === mode);
    }
  };

  window.setStudioPalette = function (mode) {
    var cards = document.getElementById('studio-cards');
    if (cards) {
      cards.classList.remove('palette-app', 'palette-type');
      cards.classList.add('palette-' + mode);
    }
    var btns = document.querySelectorAll('[data-st-pal]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-st-pal') === mode);
    }
  };

  window.setStudioCardWidth = function (val) {
    document.documentElement.style.setProperty('--card-w', val + 'px');
    var lbl = document.getElementById('studio-w-val');
    if (lbl) lbl.textContent = val + 'px';
  };

  /* ---------- 5. Section 2 Sandbox: 1 <-> 2 Conversion & Spatial Stage ---------- */
  var flowStage = 'card';
  var spatialFs = false;

  function updateSpatialHint() {
    var hint = document.getElementById('sp-stage-hint');
    if (!hint) return;
    hint.textContent = dict[getLang()]['sp-hint-' + flowStage] || '';
  }

  window.setFlowStage = function (stage) {
    flowStage = stage;
    var entity = document.getElementById('pin-entity');
    if (entity) {
      entity.classList.remove('state-shelf', 'state-card', 'state-capsule', 'state-strip', 'peeking');
      entity.classList.add('state-' + stage);
    }
    var nodes = document.querySelectorAll('[data-flow-stage]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].classList.toggle('on', nodes[i].getAttribute('data-flow-stage') === stage);
    }
    updateSpatialHint();
  };

  window.setSpatialEdge = function (edge) {
    var entity = document.getElementById('pin-entity');
    if (entity) {
      entity.classList.remove('edge-left', 'edge-right');
      entity.classList.add('edge-' + edge);
    }
    var btns = document.querySelectorAll('[data-sp-edge]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-sp-edge') === edge);
    }
    if (flowStage !== 'strip') window.setFlowStage('strip');
  };

  window.setSpatialTone = function (tone) {
    var entity = document.getElementById('pin-entity');
    if (entity) {
      entity.className = entity.className.replace(/\btone-\S+/g, '').trim() + ' tone-' + tone;
    }
    var swatches = document.querySelectorAll('.swatch');
    for (var i = 0; i < swatches.length; i++) {
      swatches[i].classList.toggle('on', swatches[i].getAttribute('data-tone') === tone);
    }
  };

  window.toggleSpatialFs = function () {
    spatialFs = !spatialFs;
    var entity = document.getElementById('pin-entity');
    var ov = document.getElementById('fs-overlay');
    var btn = document.getElementById('sp-fs-btn');
    if (entity) entity.classList.toggle('hidden-fs', spatialFs);
    if (ov) ov.classList.toggle('show', spatialFs);
    if (btn) {
      btn.classList.toggle('on', spatialFs);
      btn.textContent = dict[getLang()][spatialFs ? 'sp-fs-on' : 'sp-fs'];
    }
  };

  window.toggleStripPeek = function () {
    var entity = document.getElementById('pin-entity');
    if (entity && flowStage === 'strip') entity.classList.toggle('peeking');
  };

  /* ---------- 6. Section 4 Sandbox: Smart Action Pill ---------- */
  var smartScenarios = {
    doi: {
      raw: '10.1038/s41586-024-07487-w',
      badgeZh: '学术文献 · DOI', badgeEn: 'Academic · DOI',
      titleZh: '识别到标准 DOI 文献编号', titleEn: 'DOI Identifier Detected',
      actZh: '生成标准 DOI 链接', actEn: 'Resolve DOI URL',
      resZh: '✓ https://doi.org/10.1038/s41586-024-07487-w',
      resEn: '✓ https://doi.org/10.1038/s41586-024-07487-w'
    },
    ts: {
      raw: '1765627200',
      badgeZh: '开发调试 · 时间戳', badgeEn: 'Dev · Unix Timestamp',
      titleZh: '10 位 Unix 秒级时间戳', titleEn: '10-Digit Unix Timestamp',
      actZh: '转为标准时间', actEn: 'Convert to Local Time',
      resZh: '✓ 2025-12-13 20:00:00 (本地时间)',
      resEn: '✓ 2025-12-13 20:00:00 (Local)'
    },
    url: {
      raw: 'https://github.com/Muyky/LikePaste?utm_source=x&spm_id_from=333.999',
      badgeZh: '链接净化 · 追踪参数', badgeEn: 'Link · Strip Tracking',
      titleZh: '检测到追踪参数 (utm / spm)', titleEn: 'Tracking Parameters Detected',
      actZh: '一键净化并复制', actEn: 'Clean & Copy URL',
      resZh: '✓ https://github.com/Muyky/LikePaste',
      resEn: '✓ https://github.com/Muyky/LikePaste'
    },
    json: {
      raw: '{"app":"LikePaste","version":"2.3.3","offline":true}',
      badgeZh: '开发调试 · JSON', badgeEn: 'Dev · Minified JSON',
      titleZh: '检测到单行压缩 JSON', titleEn: 'Minified JSON Detected',
      actZh: '格式化美化', actEn: 'Format JSON',
      resZh: '{\n  "app": "LikePaste",\n  "version": "2.3.3",\n  "offline": true\n}',
      resEn: '{\n  "app": "LikePaste",\n  "version": "2.3.3",\n  "offline": true\n}'
    }
  };
  var activeSmartKey = 'doi';

  window.triggerSmartScenario = function (key) {
    activeSmartKey = key;
    var sc = smartScenarios[key];
    if (!sc) return;
    var en = getLang() === 'en';
    var btns = document.querySelectorAll('[data-smart-key]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-smart-key') === key);
    }
    var rawEl = document.getElementById('smart-raw');
    var badgeEl = document.getElementById('smart-badge');
    var titleEl = document.getElementById('smart-title');
    var actEl = document.getElementById('smart-act-btn');
    var resEl = document.getElementById('smart-result');
    var barEl = document.getElementById('smart-bar');

    if (rawEl) rawEl.textContent = sc.raw;
    if (badgeEl) badgeEl.textContent = en ? sc.badgeEn : sc.badgeZh;
    if (titleEl) titleEl.textContent = en ? sc.titleEn : sc.titleZh;
    if (actEl) actEl.textContent = en ? sc.actEn : sc.actZh;
    if (resEl) { resEl.classList.remove('show'); resEl.textContent = ''; }
    if (barEl) { barEl.classList.remove('running'); void barEl.offsetWidth; barEl.classList.add('running'); }
  };

  window.runSmartAction = function () {
    var sc = smartScenarios[activeSmartKey];
    var resEl = document.getElementById('smart-result');
    if (sc && resEl) {
      resEl.textContent = getLang() === 'en' ? sc.resEn : sc.resZh;
      resEl.classList.add('show');
    }
  };

  /* ---------- 6b. Core Highlight 04: QuickLook & Offline OCR ---------- */
  var qlFormat = 'img';
  var qlZoom = 100;

  function renderQlStage() {
    var stage = document.getElementById('ql-stage');
    var badge = document.getElementById('ql-meta-badge');
    var zBar = document.getElementById('ql-zoom-bar');
    if (!stage) return;
    var en = getLang() === 'en';
    stage.textContent = '';

    if (zBar) zBar.style.display = qlFormat === 'img' ? 'flex' : 'none';

    if (qlFormat === 'img') {
      if (badge) badge.textContent = 'PNG · ' + qlZoom + '%';
      var box = document.createElement('div');
      box.className = 'ql-img-box';
      box.ondblclick = function () { window.setQlZoom(qlZoom === 100 ? 400 : 100); };

      var art = document.createElement('div');
      art.className = 'ql-img-art';
      var scale = qlZoom === 100 ? 1 : qlZoom === 200 ? 1.35 : qlZoom === 400 ? 1.8 : 2.35;
      art.style.transform = 'scale(' + scale + ')';
      var t = document.createElement('strong');
      t.textContent = en ? 'Anchored Pixel Zoom' : '锚点无损缩放细节';
      var s = document.createElement('span');
      s.textContent = '1920 × 1080 · ' + qlZoom + '%';
      art.appendChild(t);
      art.appendChild(s);

      var zTag = document.createElement('span');
      zTag.className = 'ql-zoom-tag';
      zTag.textContent = qlZoom + '%';

      box.appendChild(art);
      box.appendChild(zTag);
      stage.appendChild(box);
    } else if (qlFormat === 'code') {
      if (badge) badge.textContent = 'Rust · 6 lines';
      var pre = document.createElement('pre');
      pre.className = 'ql-code-box';
      pre.innerHTML =
        '<span class="cm">// 100% local SQLite + WinRT OCR</span>\n' +
        '<span class="kw">pub async fn</span> <span class="fn">run_local_ocr</span>(img: &amp;Path) -> Result&lt;String&gt; {\n' +
        '    <span class="kw">let</span> engine = OcrEngine::try_create_from_user_profile()?;\n' +
        '    <span class="kw">let</span> text = engine.<span class="fn">recognize_async</span>(img).await?;\n' +
        '    <span class="fn">Ok</span>(text) <span class="cm">// zero network calls</span>\n' +
        '}';
      stage.appendChild(pre);
    } else if (qlFormat === 'md') {
      if (badge) badge.textContent = 'Markdown + KaTeX';
      var md = document.createElement('div');
      md.className = 'ql-md-box';
      var h4 = document.createElement('h4');
      h4.textContent = en ? 'TipTap Markdown QuickLook' : 'TipTap Markdown 空格大窗预览';
      var p = document.createElement('p');
      p.textContent = en
        ? 'Renders headings, checklists, code blocks, and KaTeX equations cleanly in one canvas.'
        : '原生渲染标题、任务清单、代码块与 KaTeX 数学公式，支持直接编辑或一键复制。';
      var m = document.createElement('div');
      m.className = 'ql-md-math';
      m.textContent = '∇ × E = −∂B/∂t   ·   E = mc²';
      md.appendChild(h4);
      md.appendChild(p);
      md.appendChild(m);
      stage.appendChild(md);
    } else {
      if (badge) badge.textContent = 'Color · #3B82F6';
      var cb = document.createElement('div');
      cb.className = 'ql-color-box';
      var sw = document.createElement('div');
      sw.className = 'ql-swatch-lg';
      var cm = document.createElement('div');
      cm.className = 'ql-color-meta';
      cm.innerHTML = '<div><strong>HEX:</strong> #3B82F6</div><div><strong>RGB:</strong> rgb(59, 130, 246)</div><div><strong>HSL:</strong> hsl(217, 91%, 60%)</div>';
      cb.appendChild(sw);
      cb.appendChild(cm);
      stage.appendChild(cb);
    }
  }

  window.setQlFormat = function (fmt) {
    qlFormat = fmt;
    var btns = document.querySelectorAll('[data-ql-fmt]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-ql-fmt') === fmt);
    }
    renderQlStage();
  };

  window.setQlZoom = function (pct) {
    qlZoom = pct;
    var btns = document.querySelectorAll('[data-ql-zoom]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', Number(btns[i].getAttribute('data-ql-zoom')) === pct);
    }
    renderQlStage();
  };

  var ocrMerge = false;
  var ocrSelected = { 0: true, 1: true, 2: true, 3: true, 4: true, 5: true, 6: true, 7: true };

  function updateOcrOutput() {
    var out = document.getElementById('ocr-output');
    if (!out) return;
    var words = document.querySelectorAll('.ocr-word');
    var line1 = [];
    var line2 = [];
    for (var i = 0; i < words.length; i++) {
      var idx = words[i].getAttribute('data-idx');
      var line = words[i].getAttribute('data-line');
      if (ocrSelected[idx]) {
        if (line === '1') line1.push(words[i].textContent);
        else line2.push(words[i].textContent);
      }
    }
    var t1 = line1.join(' ');
    var t2 = line2.join(' ');
    if (!t1 && !t2) {
      out.textContent = getLang() === 'en' ? '(Click words above to extract)' : '（点击上方词块提取文字）';
      return;
    }
    out.textContent = ocrMerge ? [t1, t2].filter(Boolean).join(' ') : [t1, t2].filter(Boolean).join('\n');
  }

  window.setOcrMerge = function (merge) {
    ocrMerge = merge;
    var bLayout = document.getElementById('ocr-btn-layout');
    var bMerge = document.getElementById('ocr-btn-merge');
    if (bLayout) bLayout.classList.toggle('on', !merge);
    if (bMerge) bMerge.classList.toggle('on', merge);
    updateOcrOutput();
  };

  window.toggleOcrWord = function (btn) {
    var idx = btn.getAttribute('data-idx');
    ocrSelected[idx] = !ocrSelected[idx];
    btn.classList.toggle('selected', Boolean(ocrSelected[idx]));
    updateOcrOutput();
  };

  window.copyOcrOutput = function () {
    var out = document.getElementById('ocr-output');
    var btn = document.getElementById('ocr-copy-btn');
    if (!out || !btn) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(out.textContent).catch(function () {});
    }
    btn.textContent = dict[getLang()]['ocr-copied'];
    setTimeout(function () { btn.textContent = dict[getLang()]['ocr-copy-btn']; }, 1400);
  };

  /* ---------- 6c. 4 Interactive Feature Labs (Non-Video Engines) ---------- */
  // Lab 1: Paste Stack
  var stackItems = [
    { keyEn: 'Name', keyZh: '姓名', val: 'Muyky' },
    { keyEn: 'Email', keyZh: '邮箱', val: 'dev@likepaste.app' },
    { keyEn: 'Version', keyZh: '版本', val: 'v2.3.3' }
  ];
  var stackCursor = 0;

  function renderStackLab() {
    var qEl = document.getElementById('stack-queue');
    var fEl = document.getElementById('stack-form');
    var stEl = document.getElementById('stack-status');
    if (!qEl || !fEl) return;
    var en = getLang() === 'en';
    var rem = stackItems.length - stackCursor;
    if (stEl) stEl.textContent = en ? rem + ' queued' : '队列剩余 ' + rem + ' 项';

    qEl.textContent = '';
    var qTitle = document.createElement('div');
    qTitle.className = 'stack-col-title';
    qTitle.textContent = en ? 'FIFO Queue' : '粘贴队列';
    qEl.appendChild(qTitle);

    stackItems.forEach(function (it, idx) {
      var row = document.createElement('div');
      var cls = 'stack-item';
      if (idx < stackCursor) cls += ' done';
      else if (idx === stackCursor) cls += ' next';
      row.className = cls;
      var sVal = document.createElement('span');
      sVal.textContent = (idx + 1) + '. ' + it.val;
      var sTag = document.createElement('span');
      sTag.textContent = idx === stackCursor ? (en ? 'NEXT' : '待贴') : '';
      row.appendChild(sVal);
      row.appendChild(sTag);
      qEl.appendChild(row);
    });

    fEl.textContent = '';
    var fTitle = document.createElement('div');
    fTitle.className = 'stack-col-title';
    fTitle.textContent = en ? 'Target Form' : '目标表单';
    fEl.appendChild(fTitle);

    stackItems.forEach(function (it, idx) {
      var box = document.createElement('div');
      var filled = idx < stackCursor;
      box.className = 'stack-field' + (filled ? ' filled' : '');
      var lbl = document.createElement('strong');
      lbl.textContent = en ? it.keyEn : it.keyZh;
      var val = document.createElement('span');
      val.textContent = filled ? it.val : (en ? '(empty)' : '（待填入）');
      box.appendChild(lbl);
      box.appendChild(val);
      fEl.appendChild(box);
    });
  }

  window.stackPasteNext = function () {
    if (stackCursor < stackItems.length) {
      stackCursor++;
      renderStackLab();
    }
  };
  window.stackReset = function () {
    stackCursor = 0;
    renderStackLab();
  };

  // Lab 2: Markdown & KaTeX -> MathML
  var mdPresets = {
    integral: {
      display: '∫₋∞⁺∞ e⁻ˣ² dx = √π',
      mathml: '<math xmlns="http://www.w3.org/1998/Math/MathML"><msubsup><mo>∫</mo><mrow><mo>-</mo><mo>∞</mo></mrow><mo>∞</mo></msubsup><msup><mi>e</mi><mrow><mo>-</mo><msup><mi>x</mi><mn>2</mn></msup></mrow></msup><mi>d</mi><mi>x</mi><mo>=</mo><msqrt><mi>π</mi></msqrt></math>'
    },
    quadratic: {
      display: 'x = (−b ± √(b² − 4ac)) / 2a',
      mathml: '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi><mo>=</mo><mfrac><mrow><mo>-</mo><mi>b</mi><mo>±</mo><msqrt><msup><mi>b</mi><mn>2</mn></msup><mo>-</mo><mn>4</mn><mi>a</mi><mi>c</mi></msqrt></mrow><mrow><mn>2</mn><mi>a</mi></mrow></mfrac></math>'
    }
  };
  var activeMdPreset = 'integral';
  var mdChecksState = [true, false];

  function renderMdLab() {
    var mathEl = document.getElementById('md-math');
    var chkEl = document.getElementById('md-checks');
    if (mathEl) mathEl.textContent = mdPresets[activeMdPreset].display;
    if (!chkEl) return;
    var en = getLang() === 'en';
    var labels = en
      ? ['[x] TipTap WYSIWYG Canvas', '[ ] Export native Word MathML']
      : ['[x] TipTap 所见即所得画布', '[ ] 一键导出 Word 原生 MathML'];
    chkEl.textContent = '';
    labels.forEach(function (txt, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var checked = mdChecksState[i];
      btn.className = 'md-check' + (checked ? ' checked' : '');
      btn.textContent = (checked ? '☑ ' : '☐ ') + txt.replace(/^\[.\]\s*/, '');
      btn.onclick = function () { window.toggleMdCheck(i); };
      chkEl.appendChild(btn);
    });
  }

  window.setMdPreset = function (key) {
    if (!mdPresets[key]) return;
    activeMdPreset = key;
    var btns = document.querySelectorAll('[data-md-preset]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-md-preset') === key);
    }
    var out = document.getElementById('md-mathml-out');
    if (out) out.classList.remove('show');
    renderMdLab();
  };

  window.toggleMdCheck = function (idx) {
    mdChecksState[idx] = !mdChecksState[idx];
    renderMdLab();
  };

  window.copyWordMathML = function () {
    var out = document.getElementById('md-mathml-out');
    var btn = document.getElementById('md-copy-btn');
    var mml = mdPresets[activeMdPreset].mathml;
    if (out) {
      out.textContent = mml;
      out.classList.add('show');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(mml).catch(function () {});
    }
    if (btn) {
      var en = getLang() === 'en';
      btn.textContent = en ? '✓ Copied Word MathML' : '✓ 已复制 Word MathML';
      setTimeout(function () {
        btn.textContent = dict[getLang()]['lab2-copy'];
      }, 1500);
    }
  };

  // Lab 3: Office Format Strategy
  var activeOfficeMode = 'source';

  function renderOfficeLab() {
    var out = document.getElementById('office-out');
    var badge = document.getElementById('office-strategy-badge');
    if (!out) return;
    var en = getLang() === 'en';
    out.className = 'office-out fmt-' + activeOfficeMode;
    out.textContent = '';

    if (activeOfficeMode === 'source') {
      if (badge) badge.textContent = en ? 'Strategy: Keep Source' : '策略：保留原格式';
      var h4 = document.createElement('h4');
      h4.textContent = en ? 'Q4 Architecture Review (Times New Roman 14pt)' : 'Q4 架构评审纪要（宋体 14pt 加粗下划线）';
      var p = document.createElement('p');
      p.textContent = en ? 'Preserves native Word/Excel binary XML & table borders.' : '完整保留 Word/Excel 原生二进制格式、字体字号与表格边框。';
      out.appendChild(h4);
      out.appendChild(p);
    } else if (activeOfficeMode === 'merge') {
      if (badge) badge.textContent = en ? 'Strategy: Smart Merge' : '策略：智能合并格式';
      var h4m = document.createElement('h4');
      h4m.textContent = en ? 'Q4 Architecture Review' : 'Q4 架构评审纪要';
      var pm = document.createElement('p');
      pm.textContent = en ? 'Keeps bold/links structure while adapting font & theme to Notion.' : '保留加粗/链接层级，自动适配目标软件（Notion）的字体与暗色主题。';
      out.appendChild(h4m);
      out.appendChild(pm);
    } else {
      if (badge) badge.textContent = en ? 'Strategy: Plain Text' : '策略：强制纯文本';
      out.textContent = en
        ? 'Q4 Architecture Review\nStripped all RTF/HTML tags for clean code paste.'
        : 'Q4 架构评审纪要\n已剥离全部 RTF/HTML 富文本标签，纯净粘贴到代码编辑器。';
    }
  }

  window.setOfficeMode = function (mode) {
    activeOfficeMode = mode;
    var btns = document.querySelectorAll('[data-off-mode]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-off-mode') === mode);
    }
    renderOfficeLab();
  };

  // Lab 4: Privacy Secret Masking & Ctrl+Z Undo
  var privInitial = [
    { id: 1, titleEn: 'OpenAI API Key', titleZh: 'OpenAI 密钥', secret: true, val: 'sk-proj-9a8b7c6d5e4f3a2b1c0d', ttl: 'TTL 30s' },
    { id: 2, titleEn: 'Release Tag Command', titleZh: '发布标签命令', secret: false, val: 'git tag -a v2.3.0 -m "release"' },
    { id: 3, titleEn: 'Docs Preview URL', titleZh: '文档预览链接', secret: false, val: 'https://muyky.github.io/LikePaste/' }
  ];
  var privItems = privInitial.slice();
  var privUndoStack = [];
  var secretMasked = true;

  function renderPrivacyLab() {
    var list = document.getElementById('priv-list');
    var cnt = document.getElementById('priv-count');
    var msg = document.getElementById('priv-undo-msg');
    var uBtn = document.getElementById('priv-undo-btn');
    if (!list) return;
    var en = getLang() === 'en';
    if (cnt) cnt.textContent = en ? privItems.length + ' items' : privItems.length + ' 条卡片';

    list.textContent = '';
    privItems.forEach(function (it) {
      var row = document.createElement('div');
      row.className = 'priv-item';

      var meta = document.createElement('div');
      meta.className = 'priv-meta';
      var t = document.createElement('div');
      t.className = 'priv-title';
      t.textContent = en ? it.titleEn : it.titleZh;
      if (it.ttl) {
        var b = document.createElement('span');
        b.className = 'priv-ttl';
        b.textContent = it.ttl;
        t.appendChild(b);
      }
      var v = document.createElement('div');
      v.className = 'priv-val';
      v.textContent = it.secret && secretMasked ? 'sk-proj-••••••••••••••••••••' : it.val;
      meta.appendChild(t);
      meta.appendChild(v);

      var acts = document.createElement('div');
      acts.style.display = 'flex';
      acts.style.gap = '6px';
      if (it.secret) {
        var eye = document.createElement('button');
        eye.type = 'button';
        eye.className = 'pill-btn';
        eye.textContent = secretMasked ? (en ? 'Reveal' : '显示') : (en ? 'Mask' : '遮罩');
        eye.onclick = function () { window.toggleSecretMask(); };
        acts.appendChild(eye);
      }
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'pill-btn';
      del.textContent = '🗑';
      del.title = en ? 'Single delete (no confirmation)' : '单条直接删除';
      del.onclick = function () { window.deletePrivCard(it.id); };
      acts.appendChild(del);

      row.appendChild(meta);
      row.appendChild(acts);
      list.appendChild(row);
    });

    if (msg) {
      msg.textContent = privUndoStack.length
        ? (en ? privUndoStack.length + ' deleted — ready to restore' : '已删除 ' + privUndoStack.length + ' 条 — 可随时撤回')
        : (en ? 'No deleted items in undo stack' : '撤回栈为空（点击右侧 🗑 体验直接删除）');
    }
    if (uBtn) uBtn.disabled = privUndoStack.length === 0;
  }

  window.toggleSecretMask = function () {
    secretMasked = !secretMasked;
    renderPrivacyLab();
  };
  window.deletePrivCard = function (id) {
    var idx = -1;
    for (var i = 0; i < privItems.length; i++) {
      if (privItems[i].id === id) { idx = i; break; }
    }
    if (idx < 0) return;
    privUndoStack.push({ idx: idx, item: privItems.splice(idx, 1)[0] });
    renderPrivacyLab();
  };
  window.undoPrivDelete = function () {
    if (!privUndoStack.length) return;
    var rec = privUndoStack.pop();
    privItems.splice(Math.min(rec.idx, privItems.length), 0, rec.item);
    renderPrivacyLab();
  };

  /* ---------- 7. Global i18n, Ribbon & Nav ---------- */
  window.setLang = function (lang) {
    if (!dict[lang]) lang = 'en';
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.title =
      lang === 'en'
        ? 'LikePaste — Card-First Windows Clipboard & Multi-Spatial Desktop Workspace'
        : 'LikePaste — 卡片界面 × 多空间桌面剪贴板工作台';
    try { localStorage.setItem('lp_lang_v2', lang); } catch (e) {}

    var nodes = document.querySelectorAll('[data-i]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var k = el.getAttribute('data-i');
      if (dict[lang][k] !== undefined) {
        if (k === 'hook') el.innerHTML = dict[lang][k];
        else el.textContent = dict[lang][k];
      }
    }

    var searchEl = document.getElementById('hero-search');
    if (searchEl) searchEl.placeholder = dict[lang]['hero-search-ph'];

    var fsBtn = document.getElementById('sp-fs-btn');
    if (fsBtn) fsBtn.textContent = dict[lang][spatialFs ? 'sp-fs-on' : 'sp-fs'];

    var langBtns = document.querySelectorAll('.lang button');
    for (var j = 0; j < langBtns.length; j++) {
      var active = langBtns[j].id === 'lang-' + lang;
      langBtns[j].classList.toggle('on', active);
      langBtns[j].setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    updateHeroChapterBadge();
    var cap = document.getElementById('hero-cinema-cap');
    if (cap) {
      var capKey = 'ccap-' + activeCinemaKey;
      cap.textContent = dict[lang][capKey] || '';
    }

    renderHeroCards();
    renderHeroPin();
    updateSpatialHint();
    window.triggerSmartScenario(activeSmartKey);
    renderQlStage();
    updateOcrOutput();
    renderStackLab();
    renderMdLab();
    renderOfficeLab();
    renderPrivacyLab();
  };

  var ribbon = document.querySelector('.rel-ribbon');
  if (ribbon) {
    try { if (localStorage.getItem('lp_rb221') === '1') ribbon.classList.add('rb-hidden'); } catch (e) {}
    var closeBtn = ribbon.querySelector('.rr-x');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        ribbon.classList.add('rb-hidden');
        try { localStorage.setItem('lp_rb221', '1'); } catch (e) {}
      });
    }
  }

  var burger = document.querySelector('.hamburger');
  var nav = document.getElementById('nav');
  if (burger && nav) {
    burger.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    var links = nav.querySelectorAll('a');
    for (var i = 0; i < links.length; i++) {
      links[i].addEventListener('click', function () {
        nav.classList.remove('open');
        burger.setAttribute('aria-expanded', 'false');
      });
    }
  }

  var heroSearch = document.getElementById('hero-search');
  if (heroSearch) heroSearch.addEventListener('input', renderHeroCards);

  initCleanShotPlayers();

  var savedLang = null;
  try { savedLang = localStorage.getItem('lp_lang_v2'); } catch (e) {}
  if (!savedLang) savedLang = 'en';
  window.setLang(savedLang);
})();
