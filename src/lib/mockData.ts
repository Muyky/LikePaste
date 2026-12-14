import type { AppSettings, ClipboardItem, Pinboard } from '../types';

const now = Date.now();
const min = 60 * 1000;

const SAMPLE_IMAGE_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1E1B4B"/>
        <stop offset="50%" stop-color="#312E81"/>
        <stop offset="100%" stop-color="#0F172A"/>
      </linearGradient>
      <linearGradient id="glow" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.85"/>
        <stop offset="100%" stop-color="#C084FC" stop-opacity="0.85"/>
      </linearGradient>
    </defs>
    <rect width="640" height="400" fill="url(#bg)"/>
    <circle cx="480" cy="110" r="120" fill="url(#glow)" opacity="0.35"/>
    <circle cx="170" cy="310" r="140" fill="#3B82F6" opacity="0.22"/>
    <rect x="80" y="90" width="480" height="220" rx="24" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.18)"/>
    <text x="320" y="195" text-anchor="middle" fill="#FFFFFF" font-family="Segoe UI, sans-serif" font-size="30" font-weight="700">LikePaste v1.2.0</text>
    <text x="320" y="232" text-anchor="middle" fill="#CBD5E1" font-family="Segoe UI, sans-serif" font-size="16">Screenshot Preview · 1920 × 1080</text>
  </svg>`
)}`;

export const INITIAL_MOCK_PINBOARDS: Pinboard[] = [
  { id: 1, name: '常用代码', color: '#3B82F6', sortOrder: 1, itemCount: 2 },
  { id: 2, name: '工作模板', color: '#10B981', sortOrder: 2, itemCount: 1 },
  { id: 3, name: '设计色板', color: '#EC4899', sortOrder: 3, itemCount: 3 },
];

export const INITIAL_MOCK_ITEMS: ClipboardItem[] = [
  {
    id: 109,
    contentType: 'image',
    textContent: SAMPLE_IMAGE_SVG,
    previewTitle: '1920 × 1080',
    metadataJson: JSON.stringify({ width: 1920, height: 1080 }),
    sourceApp: 'Figma',
    sourceColor: '#A259FF',
    charCount: 0,
    contentHash: 'mock-109',
    createdAt: now - 30 * 1000,
    updatedAt: now - 30 * 1000,
    pinboardIds: [3],
  },
  {
    id: 101,
    contentType: 'code',
    textContent: `pub fn show_shelf_on_active_monitor(app: &AppHandle) {\n    platform::capture_foreground_hwnd();\n    if let Some(work) = platform::get_cursor_monitor_work_area() {\n        window.set_position(PhysicalPosition::new(work.x, work.y + work.height - 340));\n    }\n}`,
    previewTitle: 'Rust',
    metadataJson: JSON.stringify({ language: 'Rust' }),
    sourceApp: 'VS Code',
    sourceColor: '#007ACC',
    charCount: 248,
    contentHash: 'mock-101',
    createdAt: now - 1 * min,
    updatedAt: now - 1 * min,
    pinboardIds: [1],
  },
  {
    id: 102,
    contentType: 'color',
    textContent: '#6366F1',
    previewTitle: '#6366F1',
    metadataJson: JSON.stringify({ hex: '#6366F1' }),
    sourceApp: 'Figma',
    sourceColor: '#A259FF',
    charCount: 7,
    contentHash: 'mock-102',
    createdAt: now - 4 * min,
    updatedAt: now - 4 * min,
    pinboardIds: [3],
  },
  {
    id: 103,
    contentType: 'link',
    textContent: 'https://v2.tauri.app/start/prerequisites/',
    previewTitle: 'v2.tauri.app',
    metadataJson: JSON.stringify({ host: 'v2.tauri.app' }),
    sourceApp: 'Chrome',
    sourceColor: '#EA4335',
    charCount: 41,
    contentHash: 'mock-103',
    createdAt: now - 12 * min,
    updatedAt: now - 12 * min,
    pinboardIds: [],
  },
  {
    id: 104,
    contentType: 'text',
    textContent: '本周迭代重点：\n1. 完成底部横向卡片流与原生毛玻璃视觉\n2. 支持深浅色模式自动跟随系统\n3. 完善全键盘流操作（直接打字即搜索、Space 预览、Alt+1~9 秒贴）',
    previewTitle: null,
    metadataJson: null,
    sourceApp: 'Notion',
    sourceColor: '#6366F1',
    charCount: 83,
    contentHash: 'mock-104',
    createdAt: now - 25 * min,
    updatedAt: now - 25 * min,
    pinboardIds: [2],
  },
  {
    id: 105,
    contentType: 'files',
    textContent: 'D:\\Design\\LikePaste_Dark_UI.fig\nD:\\Design\\Icons_Export_2x.zip\nD:\\Docs\\Architecture_v2.md',
    previewTitle: '3 个文件',
    metadataJson: JSON.stringify({
      count: 3,
      files: [
        'D:\\Design\\LikePaste_Dark_UI.fig',
        'D:\\Design\\Icons_Export_2x.zip',
        'D:\\Docs\\Architecture_v2.md',
      ],
    }),
    sourceApp: 'Explorer',
    sourceColor: '#F59E0B',
    charCount: 92,
    contentHash: 'mock-105',
    createdAt: now - 48 * min,
    updatedAt: now - 48 * min,
    pinboardIds: [],
  },
  {
    id: 106,
    contentType: 'color',
    textContent: '#10B981',
    previewTitle: '#10B981',
    metadataJson: JSON.stringify({ hex: '#10B981' }),
    sourceApp: 'Figma',
    sourceColor: '#A259FF',
    charCount: 7,
    contentHash: 'mock-106',
    createdAt: now - 75 * min,
    updatedAt: now - 75 * min,
    pinboardIds: [3],
  },
  {
    id: 107,
    contentType: 'code',
    textContent: 'winget install Rustlang.Rustup\nwinget install Microsoft.VisualStudio.2022.BuildTools',
    previewTitle: 'Shell',
    metadataJson: JSON.stringify({ language: 'Shell' }),
    sourceApp: 'WindowsTerminal',
    sourceColor: '#10B981',
    charCount: 84,
    contentHash: 'mock-107',
    createdAt: now - 130 * min,
    updatedAt: now - 130 * min,
    pinboardIds: [1],
  },
  {
    id: 108,
    contentType: 'text',
    textContent: '您好，关于最新版本的视觉走查意见已整理完毕，暗黑模式下的对比度和卡片阴影层级已经调整至与 macOS Paste 一致，麻烦抽空确认。',
    previewTitle: null,
    metadataJson: null,
    sourceApp: 'WeChat',
    sourceColor: '#07C160',
    charCount: 65,
    contentHash: 'mock-108',
    createdAt: now - 210 * min,
    updatedAt: now - 210 * min,
    pinboardIds: [],
  },
];

export const INITIAL_MOCK_SETTINGS: AppSettings = {
  theme: 'dark',
  language: 'zh-CN',
  cardColorMode: 'app',
  layoutMode: 'bottom',
  keepOpen: false,
  copyToastEnabled: true,
  copyToastPosition: 'top-center',
  smartActionEnabled: true,
  smartActionPosition: 'bottom-right',
  smartActionDurationMs: 4000,
  smartActionCategories: ['academic', 'link', 'dev', 'path', 'text'],
  soundEnabled: false,
  shortcut: 'Alt+V',
  pasteNextShortcut: 'Alt+Shift+V',
  pauseShortcut: '',
  plainTextShortcut: 'Shift+Enter',
  quickLookShortcut: 'Space',
  launchAtStartup: false,
  shelfHeight: 340,
  shelfWidthPercent: 100,
  sideDrawerWidth: 396,
  popoverWidth: 340,
  popoverHeight: 420,
  cardWidth: 252,
  cardWidthLocked: false,
  quickLookWidth: 760,
  quickLookHeight: 520,
  maxHistory: 500,
  retentionDays: 0,
  plainTextDefault: false,
  richSnapshotEnabled: false,
  imageQuickAccessEnabled: true,
  imageQuickAccessPosition: 'bottom-right',
  imageQuickAccessDurationMs: 5000,
  imageQuickAccessSyncTimer: false,
  imageQuickAccessMaxCards: 3,
  imageSaveDir: '',
  pinImageSizeMode: 'adaptive',
  pinImageScalePercent: 100,
  capsuleDefaultWidth: 220,
  markdownPreviewEnabled: true,
  cardMarkdownMode: 'markdown',
  noviceMode: true,
  onboardingCompleted: true,
  ocrEnabled: true,
  sensitiveProtectEnabled: true,
  sensitiveTtlSeconds: 60,
  smartRules: [
    {
      id: 'rule-strip-tracking',
      name: '链接自动净化追踪参数',
      enabled: false,
      matchType: 'link',
      matchApp: '',
      matchKeyword: '',
      actionPinboardId: null,
      actionStripTracking: true,
      actionFavorite: false,
      actionSensitiveTtl: null,
    },
  ],
  ignoreApps: ['1password.exe', 'bitwarden.exe', 'keepass.exe', 'keepassxc.exe'],
  paused: false,
};
