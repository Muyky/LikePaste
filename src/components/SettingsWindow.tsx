import React, { useEffect, useRef, useState } from 'react';
import pkg from '../../package.json';
import appIcon from '../assets/app-icon.png';
import {
  AppWindow,
  BarChart3,
  Bell,
  BookOpen,
  Blocks,
  Check,
  ChevronDown,
  Download,
  FileText,
  FolderOpen,
  Keyboard,
  LayoutGrid,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanText,
  Search,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  clearUnpinned,
  closeSettings,
  confirmWindowDestroy,
  exportBackupToDesktop,
  getLogFilePath,
  getSettings,
  openOnboardingWindow,
  getSettingsFilePath,
  getStorageInfo,
  importBackupFromJson,
  importBackupFromPath,
  isTauriRuntime,
  listPinboards,
  listRunningApps,
  listSystemFonts,
  notifyWindowReady,
  pickBackupFile,
  resolveImageSrc,
  revealInExplorer,
  runHistoryCleanup,
  saveSettings,
  subscribeSettingsUpdated,
  testCopyToast,
  testSmartAction,
} from '../lib/api';
import { DEFAULT_APP_SETTINGS } from '../lib/defaultSettings';
import {
  applyFontPreferences,
  CODE_FONT_PRESETS,
  DEFAULT_FONT_SIZE,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_SIZE_PRESETS,
  UI_FONT_PRESETS,
} from '../lib/fontPreferences';
import {
  FULL_FEATURE_PRESET,
  MINIMAL_FEATURE_PRESET,
  resolveFeatureFlags,
} from '../lib/featureFlags';
import { translate } from '../lib/i18n';
import { setGlobalLanguage } from '../lib/i18nDomBridge';
import { useTheme } from '../hooks/useTheme';
import { LAYOUT_MODE_OPTIONS } from '../lib/layouts';
import { playCopySound } from '../lib/sound';
import { LayoutMiniPreview } from './LayoutSwitcherMenu';
import { ShortcutInput } from './ShortcutInput';
import { StatsContent } from './StatsModal';
import { UserGuidePanel } from './UserGuidePanel';
import type {
  AppSettings,
  ContentType,
  CopyToastPosition,
  Pinboard,
  RunningAppInfo,
  SmartRule,
  StorageInfo,
} from '../types';

type TabId =
  | 'general'
  | 'features'
  | 'overlays'
  | 'layout'
  | 'rules'
  | 'shortcuts'
  | 'privacy'
  | 'stats'
  | 'guide';

const DEFAULT_SHORTCUTS = {
  shortcut: 'Alt+V',
  pasteNextShortcut: 'Alt+Shift+V',
  pauseShortcut: '',
  plainTextShortcut: 'Shift+Enter',
  quickLookShortcut: 'Space',
};

export const SettingsWindow: React.FC = () => {
  const [tab, setTab] = useState<TabId>('general');
  const [draft, setDraft] = useState<AppSettings>(() => ({ ...DEFAULT_APP_SETTINGS }));
  const draftRef = useRef<AppSettings>(draft);
  draftRef.current = draft;
  const loadedRef = useRef(false);
  useTheme(draft.theme);
  useEffect(() => {
    document.documentElement.dataset.cardSurface = draft.cardSurfaceStyle || 'solid';
  }, [draft.cardSurfaceStyle]);
  useEffect(() => {
    applyFontPreferences(draft.fontFamily, draft.codeFontFamily, draft.fontSize);
  }, [draft.fontFamily, draft.codeFontFamily, draft.fontSize]);
  useEffect(() => {
    void listSystemFonts()
      .then((fonts) => setSystemFonts(fonts))
      .catch(() => {});
  }, []);
  const [newIgnoreInput, setNewIgnoreInput] = useState('');
  const [runningApps, setRunningApps] = useState<RunningAppInfo[]>([]);
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [runningLoading, setRunningLoading] = useState(false);
  const [runningFilter, setRunningFilter] = useState('');
  const [pinboards, setPinboards] = useState<Pinboard[]>([]);
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const [settingsFilePath, setSettingsFilePath] = useState<string>('');
  const [logFilePath, setLogFilePath] = useState<string>('');
  const [settingsSearch, setSettingsSearch] = useState('');
  const [advancedOverlaysOpen, setAdvancedOverlaysOpen] = useState(false);
  const [extraSizesOpen, setExtraSizesOpen] = useState(false);
  const [backupImportMode, setBackupImportMode] = useState<'merge' | 'replace'>('merge');
  const [backupBusy, setBackupBusy] = useState(false);
  const [pendingReplaceBackup, setPendingReplaceBackup] = useState<{
    fileName: string;
    filePath?: string;
    text?: string;
  } | null>(null);
  const [lastBackupPath, setLastBackupPath] = useState<string | null>(null);
  const [confirmClearUnpinned, setConfirmClearUnpinned] = useState(false);
  const [newRule, setNewRule] = useState<Omit<SmartRule, 'id'>>({
    name: '',
    enabled: true,
    matchType: 'any',
    matchApp: '',
    matchKeyword: '',
    actionPinboardId: null,
    actionStripTracking: false,
    actionFavorite: false,
    actionSensitiveTtl: null,
  });
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadRunningApps = async () => {
    setRunningLoading(true);
    try {
      const list = await listRunningApps();
      setRunningApps(list);
    } finally {
      setRunningLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'privacy') {
      void loadRunningApps();
      void getStorageInfo().then(setStorageInfo);
      void getSettingsFilePath().then(setSettingsFilePath).catch(() => {});
      void getLogFilePath().then(setLogFilePath).catch(() => {});
    } else if (tab === 'rules') {
      void listPinboards().then(setPinboards);
    }
  }, [tab]);

  const dirtyRef = useRef(false);
  const editSeqRef = useRef(0);
  const syncedFromEventRef = useRef(false);
  const flushingRef = useRef(false);

  const updateDraft = (updater: AppSettings | ((prev: AppSettings) => AppSettings)) => {
    const next = typeof updater === 'function' ? updater(draftRef.current) : updater;
    editSeqRef.current += 1;
    dirtyRef.current = true;
    draftRef.current = next;
    setDraft(next);
  };

  const flushBeforeClose = (onDone: () => void) => {
    if (flushingRef.current) return;
    if (loadedRef.current && dirtyRef.current) {
      flushingRef.current = true;
      void (async () => {
        try {
          while (loadedRef.current && dirtyRef.current) {
            const seqAtSave = editSeqRef.current;
            await saveSettings(draftRef.current);
            if (editSeqRef.current === seqAtSave) {
              dirtyRef.current = false;
              break;
            }
          }
          flushingRef.current = false;
          onDone();
        } catch (err) {
          flushingRef.current = false;
          setStatusMsg({ type: 'err', text: String(err) });
        }
      })();
    } else {
      onDone();
    }
  };

  useEffect(() => {
    let cancelled = false;
    void getSettings().then((s) => {
      if (cancelled || syncedFromEventRef.current || dirtyRef.current) return;
      loadedRef.current = true;
      dirtyRef.current = false;
      draftRef.current = s;
      setDraft(s);
    });

    let unlisten: (() => void) | undefined;
    let unFlush: (() => void) | undefined;

    void (async () => {
      const [fnSettings, fnFlush] = await Promise.all([
        subscribeSettingsUpdated((s) => {
          if (cancelled) return;
          syncedFromEventRef.current = true;
          loadedRef.current = true;
          if (!dirtyRef.current) {
            draftRef.current = s;
            setDraft(s);
          } else {
            // Preserve unsaved local edits; sync external runtime/layout/size flags
            const merged: AppSettings = {
              ...draftRef.current,
              paused: s.paused,
              keepOpen: s.keepOpen,
              layoutMode: s.layoutMode,
              shelfHeight: s.shelfHeight,
              shelfWidthPercent: s.shelfWidthPercent,
              sideDrawerWidth: s.sideDrawerWidth,
              popoverWidth: s.popoverWidth,
              popoverHeight: s.popoverHeight,
              cardWidth: s.cardWidth,
              drawerCardHeight: s.drawerCardHeight,
              listRowHeight: s.listRowHeight,
              cardWidthLocked: s.cardWidthLocked,
            };
            draftRef.current = merged;
            setDraft(merged);
          }
        }),
        import('@tauri-apps/api/event')
          .then(({ listen }) =>
            listen('flush-and-destroy', () => {
              flushBeforeClose(() => void confirmWindowDestroy('settings'));
            })
          )
          .catch(() => undefined),
      ]);

      if (cancelled) {
        fnSettings();
        fnFlush?.();
        return;
      }
      unlisten = fnSettings;
      unFlush = fnFlush;
      await notifyWindowReady('settings');
    })();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        flushBeforeClose(() => void closeSettings());
      }
    };
    const onFocusSync = () => {
      if (dirtyRef.current) return;
      void getSettings().then((s) => {
        if (cancelled || dirtyRef.current) return;
        draftRef.current = s;
        setDraft(s);
      });
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('focus', onFocusSync);
    return () => {
      cancelled = true;
      unlisten?.();
      unFlush?.();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('focus', onFocusSync);
    };
  }, []);

  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 2600);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  const persist = async (next: AppSettings, successText = '设置已保存并立即生效') => {
    const seqAtStart = ++editSeqRef.current;
    draftRef.current = next;
    setDraft(next);
    try {
      await saveSettings(next);
      if (editSeqRef.current === seqAtStart) {
        dirtyRef.current = false;
      }
      setStatusMsg({ type: 'ok', text: successText });
    } catch (err) {
      setStatusMsg({ type: 'err', text: String(err) });
    }
  };

  const normalizeExeRule = (raw: string): string => {
    const t = raw.trim();
    if (!t) return '';
    return t.toLowerCase().endsWith('.exe') ? t : `${t}.exe`;
  };

  const isAppIgnored = (exeName: string): boolean => {
    const stem = exeName.trim().toLowerCase().replace(/\.exe$/, '');
    return draft.ignoreApps.some((rule) => rule.trim().toLowerCase().replace(/\.exe$/, '') === stem);
  };

  const handleAddIgnoreApp = async (raw: string) => {
    const rule = normalizeExeRule(raw);
    if (!rule) return;
    if (isAppIgnored(rule)) {
      setStatusMsg({ type: 'ok', text: `${rule} 已在屏蔽列表中` });
      return;
    }
    const next = { ...draft, ignoreApps: [...draft.ignoreApps, rule] };
    setNewIgnoreInput('');
    await persist(next, `已屏蔽 ${rule}`);
  };

  const handleRemoveIgnoreApp = async (rule: string) => {
    const stem = rule.trim().toLowerCase().replace(/\.exe$/, '');
    const next = {
      ...draft,
      ignoreApps: draft.ignoreApps.filter(
        (r) => r.trim().toLowerCase().replace(/\.exe$/, '') !== stem
      ),
    };
    await persist(next, `已取消屏蔽 ${rule}`);
  };

  const handleToggleIgnoreApp = async (exeName: string) => {
    if (isAppIgnored(exeName)) {
      await handleRemoveIgnoreApp(exeName);
    } else {
      await handleAddIgnoreApp(exeName);
    }
  };

  const handleResetShortcuts = async () => {
    await persist({ ...draft, ...DEFAULT_SHORTCUTS }, '已恢复默认快捷键');
  };

  const handleCloseSettings = () => {
    flushBeforeClose(() => void closeSettings());
  };

  const t = (key: Parameters<typeof translate>[1]) => translate(draft.language, key);

  return (
    <div
      className="card-surface-glass flex h-screen w-screen overflow-hidden rounded-[8px] border text-slate-800 dark:text-slate-100"
      style={{ backgroundColor: 'var(--ql-bg)', borderColor: 'var(--ql-border)' }}
    >
      {/* Full-Height Left Navigation Rail */}
      <aside className="flex w-[204px] shrink-0 flex-col gap-3 border-r border-slate-900/8 bg-slate-900/[0.025] px-2.5 pt-3.5 pb-2.5 dark:border-white/8 dark:bg-white/[0.025]">
        {/* Brand Header (Draggable) */}
        <div data-tauri-drag-region className="flex cursor-move items-center gap-2 px-1.5 select-none">
          <img
            src={appIcon}
            alt="LikePaste"
            className="h-6 w-6 shrink-0 rounded-lg object-contain shadow-xs"
          />
          <span className="truncate text-[13px] font-bold tracking-tight">LikePaste</span>
          <span className="ml-auto rounded-md bg-slate-900/6 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-400">
            v{pkg.version}
          </span>
        </div>

        {/* Search Filter */}
        <div className="relative px-0.5">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3 w-3 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={settingsSearch}
            onChange={(e) => setSettingsSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && settingsSearch.trim()) {
                const q = settingsSearch.trim().toLowerCase();
                const kwMap: Record<TabId, string> = {
                  general: '常规 语言 主题 质感 毛玻璃 磨砂 配色 markdown 源码 纯文本 office 快照 提示音 开机 节能 ecoqos general language theme surface glass frost color markdown plain office snapshot sound startup eco',
                  features: '功能 模块 轻量 精简 进阶 ocr 编辑 粘贴栈 草稿本 二维码 相似图 贴图 统计 规则 features modules minimal preset',
                  overlays: '浮窗 提示 智能动作 复制提示 图片 贴图 缩放 胶囊 保存 目录 统一复用 overlay toast smart action image pin save unified',
                  layout: '布局 尺寸 底部 顶部 侧边 居中 鼠标 钉住 keep open 卡片 宽度 高度 锁定 胶囊 layout size shelf drawer popover keepopen pin card width height capsule',
                  shortcuts: '快捷键 热键 呼出 粘贴 预览 队列 shortcut hotkey',
                  rules: '智能规则 自动化 看板 追踪 星标 rule automation pinboard',
                  privacy: '隐私 数据 清理 屏蔽 脱敏 备份 导出 导入 配置 日志 privacy cleanup ignore sensitive backup export import log settings',
                  stats: '统计 使用 图表 分布 stats chart usage',
                  guide: '帮助 新手 手册 更新 新版本 提醒 版本 github guide help manual update notify version',
                };
                const first = (Object.keys(kwMap) as TabId[]).find((id) => kwMap[id].includes(q));
                if (first) setTab(first);
              }
            }}
            placeholder={draft.language === 'en-US' ? 'Filter settings...' : '搜索设置项...'}
            className="h-7.5 w-full rounded-lg border border-slate-900/10 bg-white/80 pr-6 pl-7 text-[11px] text-slate-700 outline-none focus:border-blue-500/60 focus:ring-2 focus:ring-blue-500/15 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200"
          />
          {settingsSearch && (
            <button
              type="button"
              onClick={() => setSettingsSearch('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          )}
        </div>

        {/* Grouped Navigation (Restrained Neutral-Pill Active State) */}
        <div className="flex-1 space-y-3 overflow-y-auto px-0.5">
          {(
            [
              {
                group: t('settings.group.basic'),
                items: [
                  { id: 'general', label: t('settings.tab.general'), Icon: Sliders, kw: '常规 语言 主题 质感 毛玻璃 磨砂 配色 markdown 源码 纯文本 office 快照 提示音 开机 节能 ecoqos general language theme surface glass frost color markdown plain office snapshot sound startup eco' },
                  { id: 'features', label: t('settings.tab.features'), Icon: Blocks, kw: '功能 模块 轻量 精简 进阶 ocr 编辑 粘贴栈 草稿本 二维码 相似图 贴图 统计 规则 features modules minimal preset' },
                  { id: 'layout', label: t('settings.tab.layout'), Icon: LayoutGrid, kw: '布局 形态 尺寸 底部 顶部 侧边 居中 鼠标 钉住 keep open 卡片 宽度 高度 锁定 胶囊 layout size shelf drawer popover keepopen pin card width height capsule' },
                  { id: 'overlays', label: t('settings.tab.overlays'), Icon: Bell, kw: '浮窗 提示 智能动作 复制提示 图片 贴图 缩放 胶囊 保存 目录 统一复用 overlay toast smart action image pin save unified' },
                  { id: 'shortcuts', label: t('settings.tab.shortcuts'), Icon: Keyboard, kw: '快捷键 热键 呼出 粘贴 预览 队列 shortcut hotkey' },
                ],
              },
              {
                group: t('settings.group.auto'),
                items: [
                  { id: 'privacy', label: t('settings.tab.privacy'), Icon: Shield, kw: '隐私 数据 清理 屏蔽 脱敏 备份 导出 导入 配置 日志 privacy cleanup ignore sensitive backup export import log settings' },
                  ...(draft.smartRulesEnabled || tab === 'rules' || Boolean(settingsSearch.trim())
                    ? [{ id: 'rules' as const, label: t('settings.tab.rules'), Icon: Sparkles, kw: '智能规则 自动化 看板 追踪 星标 rule automation pinboard' }]
                    : []),
                  ...(draft.statsEnabled || tab === 'stats' || Boolean(settingsSearch.trim())
                    ? [{ id: 'stats' as const, label: t('settings.tab.stats'), Icon: BarChart3, kw: '统计 使用 图表 分布 stats chart usage' }]
                    : []),
                ],
              },
              {
                group: t('settings.group.help'),
                items: [{ id: 'guide', label: t('settings.tab.guide'), Icon: BookOpen, kw: '帮助 新手 手册 更新 新版本 提醒 版本 github guide help manual update notify version' }],
              },
            ] as const
          ).map(({ group, items }) => {
            const q = settingsSearch.trim().toLowerCase();
            const filtered = q
              ? items.filter((it) => it.label.toLowerCase().includes(q) || it.kw.includes(q))
              : items;
            if (filtered.length === 0) return null;
            return (
              <div key={group} className="space-y-0.5">
                <div className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                  {group}
                </div>
                {filtered.map(({ id, label, Icon }) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTab(id)}
                      className={[
                        'flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[12px] transition-all',
                        active
                          ? 'border-slate-900/8 bg-white font-semibold text-slate-900 shadow-xs dark:border-white/12 dark:bg-white/10 dark:text-white'
                          : 'border-transparent font-medium text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/6 dark:hover:text-white',
                      ].join(' ')}
                    >
                      <Icon className={['h-3.5 w-3.5 shrink-0', active ? 'text-blue-600 dark:text-blue-400' : 'opacity-75'].join(' ')} />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Bottom Offline Status */}
        <div className="flex items-center gap-2 rounded-lg bg-slate-900/[0.045] px-2.5 py-1.5 text-[10.5px] text-slate-500 dark:bg-white/[0.05] dark:text-slate-400">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.18)]" />
          <span className="truncate">100% 本地离线 · 即时自动保存</span>
        </div>
      </aside>

      {/* Right Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Draggable Header */}
        <header
          data-tauri-drag-region
          className="flex h-[54px] shrink-0 cursor-move items-center justify-between border-b border-slate-900/8 px-5 dark:border-white/8"
        >
          <div className="pointer-events-none min-w-0">
            <h2 className="truncate text-[14.5px] font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t(`settings.tab.${tab}` as Parameters<typeof translate>[1])}
            </h2>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {t(`settings.sub.${tab}` as Parameters<typeof translate>[1])}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {statusMsg && (
              <span
                className={[
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                  statusMsg.type === 'ok'
                    ? 'border-emerald-500/25 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                    : 'border-red-500/25 bg-red-500/12 text-red-600 dark:text-red-400',
                ].join(' ')}
              >
                {statusMsg.type === 'ok' && <Check className="h-3 w-3" />}
                <span className="max-w-[200px] truncate">{statusMsg.text}</span>
              </span>
            )}
            <button
              type="button"
              onClick={handleCloseSettings}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="shelf-scroll-y flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {tab === 'general' && (
            <div className="space-y-4">
              {/* Group 1: Appearance & Display */}
              <div>
                <div className="px-1 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  外观与显示
                </div>
                <div className="divide-y divide-slate-900/6 overflow-hidden rounded-xl border border-slate-900/8 bg-white/70 dark:divide-white/8 dark:border-white/10 dark:bg-white/[0.03]">
                  {/* Display Language */}
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        界面语言
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        切换主面板、浮窗与预览窗的显示语言
                      </div>
                    </div>
                    <div className="inline-flex shrink-0 rounded-lg bg-slate-900/[0.055] p-0.5 dark:bg-white/[0.08]">
                      {(
                        [
                          { id: 'zh-CN', label: '简体中文' },
                          { id: 'en-US', label: 'English' },
                        ] as const
                      ).map((lang) => {
                        const active = (draft.language || 'zh-CN') === lang.id;
                        return (
                          <button
                            key={lang.id}
                            type="button"
                            onClick={() => {
                              setGlobalLanguage(lang.id);
                              void persist(
                                { ...draft, language: lang.id },
                                lang.id === 'en-US' ? 'Switched to English' : '已切换为简体中文'
                              );
                            }}
                            className={[
                              'rounded-md px-2.5 py-1 text-[11px] font-medium transition-all',
                              active
                                ? 'bg-white font-semibold text-slate-900 shadow-xs dark:bg-white/16 dark:text-white'
                                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white',
                            ].join(' ')}
                          >
                            {lang.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Theme */}
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        外观主题
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        跟随 Windows 系统深浅色或手动指定
                      </div>
                    </div>
                    <div className="inline-flex shrink-0 rounded-lg bg-slate-900/[0.055] p-0.5 dark:bg-white/[0.08]">
                      {(
                        [
                          { id: 'system', label: '跟随系统' },
                          { id: 'light', label: '浅色' },
                          { id: 'dark', label: '暗黑' },
                        ] as const
                      ).map((opt) => {
                        const active = draft.theme === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void persist({ ...draft, theme: opt.id })}
                            className={[
                              'rounded-md px-2.5 py-1 text-[11px] font-medium transition-all',
                              active
                                ? 'bg-white font-semibold text-slate-900 shadow-xs dark:bg-white/16 dark:text-white'
                                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white',
                            ].join(' ')}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Card Surface Style */}
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        卡片质感
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        覆盖 6 种主面板形态卡片、空格预览与桌面/动作胶囊
                      </div>
                    </div>
                    <div className="inline-flex shrink-0 rounded-lg bg-slate-900/[0.055] p-0.5 dark:bg-white/[0.08]">
                      {(
                        [
                          { id: 'solid', label: '实色清晰' },
                          { id: 'glass', label: '轻盈毛玻璃' },
                          { id: 'frost', label: '深度磨砂' },
                        ] as const
                      ).map((opt) => {
                        const active = (draft.cardSurfaceStyle || 'solid') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              void persist(
                                { ...draft, cardSurfaceStyle: opt.id },
                                `已切换为「${opt.label}」`
                              )
                            }
                            className={[
                              'rounded-md px-2.5 py-1 text-[11px] font-medium transition-all',
                              active
                                ? 'bg-white font-semibold text-slate-900 shadow-xs dark:bg-white/16 dark:text-white'
                                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white',
                            ].join(' ')}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Display Font & Code Monospace Font */}
                  <div className="space-y-2.5 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                          显示字体
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          全局界面、卡片正文与预览阅读字体
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <select
                          aria-label="显示字体"
                          value={draft.fontFamily || ''}
                          onChange={(e) => {
                            const nextFont = e.target.value;
                            applyFontPreferences(nextFont, draft.codeFontFamily, draft.fontSize);
                            void persist(
                              { ...draft, fontFamily: nextFont },
                              nextFont ? `已切换字体为 ${nextFont}` : '已恢复系统默认字体'
                            );
                          }}
                          className="h-7 w-[190px] rounded-lg border border-slate-900/12 bg-white px-2 text-[11.5px] text-slate-800 outline-none transition-colors focus:border-blue-500 dark:border-white/14 dark:bg-zinc-900 dark:text-slate-100"
                        >
                          <optgroup label="推荐预设">
                            {UI_FONT_PRESETS.map((p) => (
                              <option key={p.id} value={p.family}>
                                {p.label}
                              </option>
                            ))}
                          </optgroup>
                          {systemFonts.length > 0 && (
                            <optgroup label="本机已安装字体">
                              {systemFonts
                                .filter((f) => !UI_FONT_PRESETS.some((p) => p.family === f))
                                .map((f) => (
                                  <option key={f} value={f}>
                                    {f}
                                  </option>
                                ))}
                            </optgroup>
                          )}
                        </select>
                        {draft.fontFamily ? (
                          <button
                            type="button"
                            title="恢复默认字体"
                            onClick={() => {
                              applyFontPreferences('', draft.codeFontFamily, draft.fontSize);
                              void persist({ ...draft, fontFamily: '' }, '已恢复系统默认字体');
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                          代码等宽字体
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          可选，用于代码片段与快捷键等宽显示
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <select
                          aria-label="代码等宽字体"
                          value={draft.codeFontFamily || ''}
                          onChange={(e) => {
                            const nextCode = e.target.value;
                            applyFontPreferences(draft.fontFamily, nextCode, draft.fontSize);
                            void persist(
                              { ...draft, codeFontFamily: nextCode },
                              nextCode ? `已切换代码字体为 ${nextCode}` : '已恢复默认等宽字体'
                            );
                          }}
                          className="h-7 w-[190px] rounded-lg border border-slate-900/12 bg-white px-2 text-[11.5px] text-slate-800 outline-none transition-colors focus:border-blue-500 dark:border-white/14 dark:bg-zinc-900 dark:text-slate-100"
                        >
                          <optgroup label="推荐预设">
                            {CODE_FONT_PRESETS.map((p) => (
                              <option key={p.id} value={p.family}>
                                {p.label}
                              </option>
                            ))}
                          </optgroup>
                          {systemFonts.length > 0 && (
                            <optgroup label="本机已安装字体">
                              {systemFonts
                                .filter((f) => !CODE_FONT_PRESETS.some((p) => p.family === f))
                                .map((f) => (
                                  <option key={`code-${f}`} value={f}>
                                    {f}
                                  </option>
                                ))}
                            </optgroup>
                          )}
                        </select>
                        {draft.codeFontFamily ? (
                          <button
                            type="button"
                            title="恢复默认等宽字体"
                            onClick={() => {
                              applyFontPreferences(draft.fontFamily, '', draft.fontSize);
                              void persist({ ...draft, codeFontFamily: '' }, '已恢复默认等宽字体');
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                          显示字号
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          正文与预览完整缩放，UI 温和联动并按屏幕分辨率自动收敛
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <div className="inline-flex rounded-lg bg-slate-900/[0.055] p-0.5 dark:bg-white/[0.08]">
                          {FONT_SIZE_PRESETS.map((p) => {
                            const cur = draft.fontSize ?? DEFAULT_FONT_SIZE;
                            const active = cur === p.size;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                  applyFontPreferences(draft.fontFamily, draft.codeFontFamily, p.size);
                                  void persist(
                                    { ...draft, fontSize: p.size },
                                    `已切换字号为 ${p.size}px`
                                  );
                                }}
                                className={[
                                  'rounded-md px-2 py-1 text-[10.5px] font-medium transition-all',
                                  active
                                    ? 'bg-white font-semibold text-slate-900 shadow-xs dark:bg-white/16 dark:text-white'
                                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white',
                                ].join(' ')}
                              >
                                {p.label}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="range"
                          aria-label="显示字号"
                          min={FONT_SIZE_MIN}
                          max={FONT_SIZE_MAX}
                          step={1}
                          value={draft.fontSize ?? DEFAULT_FONT_SIZE}
                          onChange={(e) => {
                            const nextSize = Number(e.target.value);
                            applyFontPreferences(draft.fontFamily, draft.codeFontFamily, nextSize);
                            void persist({ ...draft, fontSize: nextSize });
                          }}
                          className="h-1.5 w-20 cursor-pointer accent-blue-500"
                        />
                        <span className="w-9 text-right font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                          {draft.fontSize ?? DEFAULT_FONT_SIZE}px
                        </span>
                        {(draft.fontSize ?? DEFAULT_FONT_SIZE) !== DEFAULT_FONT_SIZE ? (
                          <button
                            type="button"
                            title="恢复默认字号"
                            onClick={() => {
                              applyFontPreferences(
                                draft.fontFamily,
                                draft.codeFontFamily,
                                DEFAULT_FONT_SIZE
                              );
                              void persist(
                                { ...draft, fontSize: DEFAULT_FONT_SIZE },
                                '已恢复默认字号'
                              );
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-900/8 bg-slate-900/[0.025] px-3 py-2 dark:border-white/10 dark:bg-white/[0.03]">
                      <div className="text-[length:var(--app-card-text-size)] text-slate-700 dark:text-slate-200">
                        LikePaste 剪贴板 · 0123456789 · Paste the way you like.
                      </div>
                      <div className="font-mono mt-0.5 text-[length:var(--app-card-code-size)] text-slate-500 dark:text-slate-400">
                        {'const clip = await paste("hello");'}
                      </div>
                    </div>
                  </div>

                  {/* Card Header Color Mode */}
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        卡片顶部配色
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        按来源应用主色或按内容类型区分
                      </div>
                    </div>
                    <div className="inline-flex shrink-0 rounded-lg bg-slate-900/[0.055] p-0.5 dark:bg-white/[0.08]">
                      {(
                        [
                          { id: 'app', label: '来源应用' },
                          { id: 'type', label: '内容类型' },
                        ] as const
                      ).map((opt) => {
                        const active = draft.cardColorMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              void persist(
                                { ...draft, cardColorMode: opt.id },
                                `已切换为「${opt.label}」`
                              )
                            }
                            className={[
                              'rounded-md px-2.5 py-1 text-[11px] font-medium transition-all',
                              active
                                ? 'bg-white font-semibold text-slate-900 shadow-xs dark:bg-white/16 dark:text-white'
                                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white',
                            ].join(' ')}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Markdown Preview & Card Display */}
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        {draft.language === 'en-US'
                          ? 'Markdown WYSIWYG Preview & Editor'
                          : '文本 Markdown 所见即所得预览与编辑'}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        {draft.language === 'en-US'
                          ? 'QuickLook renders Markdown with inline editing; turn off for pure plain text.'
                          : '空格预览直接渲染 Markdown 并支持编辑；关闭后保持纯文本'}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.markdownPreviewEnabled !== false}
                      onClick={() =>
                        void persist(
                          {
                            ...draft,
                            markdownPreviewEnabled: !(draft.markdownPreviewEnabled !== false),
                          },
                          draft.markdownPreviewEnabled !== false
                            ? draft.language === 'en-US'
                              ? 'Markdown WYSIWYG disabled'
                              : '已关闭 Markdown 所见即所得预览'
                            : draft.language === 'en-US'
                              ? 'Markdown WYSIWYG enabled'
                              : '已开启 Markdown 所见即所得预览'
                        )
                      }
                      className={[
                        'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                        draft.markdownPreviewEnabled !== false
                          ? 'bg-blue-500'
                          : 'bg-slate-300 dark:bg-zinc-700',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                          draft.markdownPreviewEnabled !== false ? 'translate-x-4.5' : 'translate-x-0.5',
                        ].join(' ')}
                      />
                    </button>
                  </div>

                  {draft.markdownPreviewEnabled !== false && (
                    <div className="flex items-center justify-between gap-4 bg-slate-900/[0.015] px-3.5 py-2 dark:bg-white/[0.015]">
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-medium text-slate-700 dark:text-slate-200">
                          {draft.language === 'en-US' ? 'Card Content Display' : '卡片正文显示'}
                        </div>
                        <div className="text-[10.5px] text-slate-400">
                          {draft.language === 'en-US'
                            ? 'Choose whether list cards show rendered Markdown or raw source text'
                            : '选择主列表卡片默认显示渲染后的 Markdown 还是原始纯文本源码'}
                        </div>
                      </div>
                      <div className="inline-flex shrink-0 rounded-lg bg-slate-900/[0.055] p-0.5 dark:bg-white/[0.08]">
                        {(
                          [
                            { id: 'source', label: draft.language === 'en-US' ? 'Source' : '纯文本源码' },
                            { id: 'markdown', label: draft.language === 'en-US' ? 'Markdown' : 'Markdown 渲染' },
                          ] as const
                        ).map((opt) => {
                          const active = (draft.cardMarkdownMode ?? 'source') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                void persist(
                                  { ...draft, cardMarkdownMode: opt.id },
                                  draft.language === 'en-US'
                                    ? `Card display: ${opt.label}`
                                    : `卡片正文已设为${opt.label}`
                                )
                              }
                              className={[
                                'rounded-md px-2.5 py-1 text-[11px] font-medium transition-all',
                                active
                                  ? 'bg-white font-semibold text-slate-900 shadow-xs dark:bg-white/16 dark:text-white'
                                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white',
                              ].join(' ')}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Group 2: Paste & Feedback */}
              <div>
                <div className="px-1 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  粘贴与反馈
                </div>
                <div className="divide-y divide-slate-900/6 overflow-hidden rounded-xl border border-slate-900/8 bg-white/70 dark:divide-white/8 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        默认以纯文本粘贴
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        双击或按 Enter 粘贴时自动去除富文本格式
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.plainTextDefault}
                      onClick={() =>
                        void persist({ ...draft, plainTextDefault: !draft.plainTextDefault })
                      }
                      className={[
                        'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                        draft.plainTextDefault ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                          draft.plainTextDefault ? 'translate-x-4.5' : 'translate-x-0.5',
                        ].join(' ')}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        <span>保留 Office / 富文本原始格式快照</span>
                        <span className="rounded bg-violet-500/12 px-1.5 py-0.5 text-[9.5px] font-semibold text-violet-600 dark:text-violet-300">
                          无损回放
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        保留 Word / Excel / PowerPoint 原生格式（RTF / Biff12 / HTML），按 Shift+Enter 仍可纯文本粘贴
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.richSnapshotEnabled}
                      onClick={() =>
                        void persist(
                          { ...draft, richSnapshotEnabled: !draft.richSnapshotEnabled },
                          !draft.richSnapshotEnabled
                            ? '已开启 Office 原始格式无损快照'
                            : '已关闭 Office 原始格式快照'
                        )
                      }
                      className={[
                        'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                        draft.richSnapshotEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                          draft.richSnapshotEnabled ? 'translate-x-4.5' : 'translate-x-0.5',
                        ].join(' ')}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        极简复制 / 粘贴提示音
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        复制与粘贴时播放轻柔微音效反馈
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.soundEnabled}
                      onClick={() => {
                        const nextVal = !draft.soundEnabled;
                        if (nextVal) playCopySound();
                        void persist(
                          { ...draft, soundEnabled: nextVal },
                          nextVal ? '已开启提示音' : '已关闭提示音'
                        );
                      }}
                      className={[
                        'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                        draft.soundEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                          draft.soundEnabled ? 'translate-x-4.5' : 'translate-x-0.5',
                        ].join(' ')}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Group 3: System & Efficiency */}
              <div>
                <div className="px-1 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  系统与节能
                </div>
                <div className="divide-y divide-slate-900/6 overflow-hidden rounded-xl border border-slate-900/8 bg-white/70 dark:divide-white/8 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        开机自动启动
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        登录 Windows 时自动在后台静默启动并监听剪贴板
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.launchAtStartup}
                      onClick={() =>
                        void persist(
                          { ...draft, launchAtStartup: !draft.launchAtStartup },
                          !draft.launchAtStartup ? '已开启开机自动启动' : '已关闭开机自动启动'
                        )
                      }
                      className={[
                        'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                        draft.launchAtStartup ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                          draft.launchAtStartup ? 'translate-x-4.5' : 'translate-x-0.5',
                        ].join(' ')}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        后台效率模式（Windows EcoQoS）
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        主面板隐藏 15 秒且无后台任务时自动降频节能，呼出或交互瞬间立即恢复满速
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.ecoModeEnabled !== false}
                      onClick={() => {
                        const next = !(draft.ecoModeEnabled !== false);
                        void persist(
                          { ...draft, ecoModeEnabled: next },
                          next ? '已开启后台效率模式' : '已关闭后台效率模式'
                        );
                      }}
                      className={[
                        'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                        draft.ecoModeEnabled !== false ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                          draft.ecoModeEnabled !== false ? 'translate-x-4.5' : 'translate-x-0.5',
                        ].join(' ')}
                      />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

        {tab === 'features' && (() => {
          const flags = resolveFeatureFlags(draft);
          const groups: Array<{
            title: string;
            rows: Array<{
              key: keyof AppSettings;
              checked: boolean;
              title: string;
              desc: string;
              disabled?: boolean;
            }>;
          }> = [
            {
              title: '核心与桌面',
              rows: [
                {
                  key: 'pinCardsEnabled',
                  checked: flags.pinCards,
                  title: '桌面贴图与悬浮胶囊',
                  desc: '将任意卡片钉在桌面置顶对照，或折叠为悬浮胶囊',
                },
                {
                  key: 'imageQuickAccessEnabled',
                  checked: flags.imageQuickAccess,
                  title: '图片快捷浮窗',
                  desc: '复制图片后在屏幕角落弹出快捷贴图与拖拽浮窗',
                },
                {
                  key: 'smartActionEnabled',
                  checked: flags.smartAction,
                  title: '智能动作浮窗',
                  desc: '复制链接/路径/公式时弹出快捷动作浮窗',
                },
              ],
            },
            {
              title: '图像与文本引擎',
              rows: [
                {
                  key: 'ocrEnabled',
                  checked: flags.ocr,
                  title: '图片离线 OCR（按需提字）',
                  desc: '在预览窗口中点击「提字」识别图片文字',
                },
                {
                  key: 'autoOcrEnabled',
                  checked: flags.autoOcr,
                  title: '复制图片后自动后台 OCR',
                  desc: '每次复制图片自动在后台识别文字（会增加 CPU 与内存开销）',
                  disabled: !flags.ocr,
                },
                {
                  key: 'imageEditorEnabled',
                  checked: flags.imageEditor,
                  title: '图片标注与编辑',
                  desc: '在预览窗中对图片进行标注、打码与套壳美化（按需加载）',
                },
                {
                  key: 'similarImageSearchEnabled',
                  checked: flags.similarImageSearch,
                  title: '视觉相似图搜索 (dHash)',
                  desc: '计算图片感知哈希以查找相似图片（关闭可省去后台哈希计算）',
                },
              ],
            },
            {
              title: '进阶效率工具',
              rows: [
                {
                  key: 'pasteStackEnabled',
                  checked: flags.pasteStack,
                  title: '连续粘贴队列 (Paste Stack)',
                  desc: '按复制顺序逐条粘贴队列与全局热键',
                },
                {
                  key: 'scratchpadEnabled',
                  checked: flags.scratchpad,
                  title: '临时收集箱笔记 (Scratchpad)',
                  desc: '独立 Markdown 收集箱窗口与一键摘录',
                },
                {
                  key: 'newCardEnabled',
                  checked: flags.newCard,
                  title: '新建自由卡片',
                  desc: '在主面板支持 Ctrl+N 手动新建文本卡片',
                },
                {
                  key: 'qrCodeEnabled',
                  checked: flags.qrCode,
                  title: '二维码生成',
                  desc: '将文本/链接生成二维码供手机扫码（按需加载）',
                },
                {
                  key: 'smartRulesEnabled',
                  checked: flags.smartRules,
                  title: '智能规则引擎',
                  desc: '按应用或关键词自动归类看板、净化链接与脱敏',
                },
                {
                  key: 'statsEnabled',
                  checked: flags.stats,
                  title: '本地使用统计',
                  desc: '统计剪贴板历史分布与常用来源应用',
                },
              ],
            },
          ];

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-500/18 bg-blue-500/[0.04] px-3.5 py-2.5">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  一键切换预设模式：
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void persist(
                        { ...draftRef.current, ...MINIMAL_FEATURE_PRESET },
                        '已切换为极简轻量模式'
                      )
                    }
                    className="rounded-lg border border-blue-500/30 bg-blue-500/12 px-2.5 py-1 text-[11px] font-semibold text-blue-600 transition-colors hover:bg-blue-500/20 dark:text-blue-400"
                  >
                    极简轻量模式（推荐）
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void persist(
                        { ...draftRef.current, ...FULL_FEATURE_PRESET },
                        '已开启全部进阶功能'
                      )
                    }
                    className="rounded-lg border border-slate-900/12 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-900/6 dark:border-white/12 dark:bg-zinc-800 dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    全功能模式
                  </button>
                </div>
              </div>

              {groups.map((grp) => (
                <div key={grp.title} className="space-y-2">
                  <div className="px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {grp.title}
                  </div>
                  <div className="space-y-2">
                    {grp.rows.map((row) => (
                      <div
                        key={String(row.key)}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.03]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">
                            {row.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.desc}
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          disabled={row.disabled}
                          aria-checked={row.checked}
                          onClick={() =>
                            void persist(
                              { ...draftRef.current, [row.key]: !row.checked },
                              '已更新功能模块设置'
                            )
                          }
                          className={[
                            'relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40',
                            row.checked ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                          ].join(' ')}
                        >
                          <span
                            className={[
                              'block h-5 w-5 rounded-full bg-white shadow transition-transform',
                              row.checked ? 'translate-x-5.5' : 'translate-x-0.5',
                            ].join(' ')}
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {tab === 'overlays' && (
          <>
            {/* Smart Action Floating Pill (Anti-Distraction) */}
            <div className="space-y-3 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-500">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      智能内容动作浮窗（Smart Action Pill）
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      复制链接/DOI/arXiv/时间戳/算式/JSON/PDF断行时弹出防抢焦浮窗，悬停暂停、定时淡出
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.smartActionEnabled}
                  onClick={() =>
                    void persist(
                      { ...draft, smartActionEnabled: !draft.smartActionEnabled },
                      !draft.smartActionEnabled ? '已开启智能内容动作浮窗' : '已关闭智能内容动作浮窗'
                    )
                  }
                  className={[
                    'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                    draft.smartActionEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'block h-5 w-5 rounded-full bg-white shadow transition-transform',
                      draft.smartActionEnabled ? 'translate-x-5.5' : 'translate-x-0.5',
                    ].join(' ')}
                  />
                </button>
              </div>

              {draft.smartActionEnabled && (
                <div className="space-y-2.5 border-t border-slate-900/6 pt-2.5 dark:border-white/8">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'bottom-right', label: '右下角' },
                            { id: 'bottom-left', label: '左下角' },
                            { id: 'top-right', label: '右上角' },
                            { id: 'top-left', label: '左上角' },
                            { id: 'top-center', label: '顶部居中' },
                            { id: 'bottom-center', label: '底部居中' },
                            { id: 'near-cursor', label: '跟随鼠标' },
                          ] as { id: CopyToastPosition; label: string }[]
                        ).map((pos) => (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() => {
                              void persist(
                                { ...draft, smartActionPosition: pos.id },
                                `浮窗位置：${pos.label}`
                              );
                              void testSmartAction(pos.id);
                            }}
                            className={[
                              'rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                              draft.smartActionPosition === pos.id
                                ? 'bg-indigo-500 text-white'
                                : 'bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300',
                            ].join(' ')}
                          >
                            {pos.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => void testSmartAction(draft.smartActionPosition)}
                        className="rounded-lg border border-indigo-500/35 px-2.5 py-1 text-[11px] font-medium text-indigo-500 hover:bg-indigo-500/10"
                      >
                        预览浮窗
                      </button>
                    </div>

                    <div
                      onWheel={(e) => {
                        e.preventDefault();
                        const delta = e.deltaY < 0 ? 500 : -500;
                        const nextMs = Math.max(
                          2000,
                          Math.min(15000, (draft.smartActionDurationMs || 4000) + delta)
                        );
                        setDraft((prev) => ({ ...prev, smartActionDurationMs: nextMs }));
                        void persist(
                          { ...draft, smartActionDurationMs: nextMs },
                          `智能动作停留 ${(nextMs / 1000).toFixed(1)} 秒`
                        );
                      }}
                      title="拖动滑块或在此处滚动鼠标滚轮微调停留时长"
                      className="flex items-center gap-3 rounded-xl bg-slate-900/[0.03] px-2.5 py-1.5 dark:bg-white/[0.04]"
                    >
                      <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                        停留时长（滚轮可调）
                      </span>
                      <input
                        type="range"
                        min={2000}
                        max={15000}
                        step={500}
                        value={Math.max(2000, Math.min(15000, draft.smartActionDurationMs || 4000))}
                        onChange={(e) => {
                          const ms = Number(e.target.value);
                          updateDraft((prev) => ({ ...prev, smartActionDurationMs: ms }));
                        }}
                        onMouseUp={() => {
                          const cur = draftRef.current;
                          void persist(
                            cur,
                            `智能动作停留 ${((cur.smartActionDurationMs || 4000) / 1000).toFixed(1)} 秒`
                          );
                        }}
                        onTouchEnd={() => {
                          const cur = draftRef.current;
                          void persist(
                            cur,
                            `智能动作停留 ${((cur.smartActionDurationMs || 4000) / 1000).toFixed(1)} 秒`
                          );
                        }}
                        onKeyUp={() => {
                          const cur = draftRef.current;
                          void persist(
                            cur,
                            `智能动作停留 ${((cur.smartActionDurationMs || 4000) / 1000).toFixed(1)} 秒`
                          );
                        }}
                        className="h-1.5 flex-1 cursor-pointer accent-indigo-500"
                      />
                      <span className="w-10 shrink-0 text-right font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                        {((draft.smartActionDurationMs || 4000) / 1000).toFixed(1)}s
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10.5px] text-slate-400">识别场景：</span>
                    {[
                      { id: 'academic', label: '学术 DOI/arXiv/PMID' },
                      { id: 'link', label: '链接与邮箱' },
                      { id: 'dev', label: '时间戳/JSON/色值/解码' },
                      { id: 'path', label: '本地路径' },
                      { id: 'text', label: '算式与 PDF 断行' },
                    ].map((cat) => {
                      const active = (draft.smartActionCategories || []).includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            const cur = draft.smartActionCategories || [];
                            const next = active
                              ? cur.filter((c) => c !== cat.id)
                              : [...cur, cat.id];
                            void persist({ ...draft, smartActionCategories: next });
                          }}
                          className={[
                            'rounded-lg px-2 py-0.5 text-[10.5px] font-medium transition-colors',
                            active
                              ? 'bg-indigo-500/15 text-indigo-600 ring-1 ring-indigo-500/30 dark:text-indigo-300'
                              : 'bg-slate-900/5 text-slate-400 dark:bg-white/6',
                          ].join(' ')}
                        >
                          {active ? '✓ ' : ''}
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Copy Toast Notification */}
            <div className="space-y-3 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/12 text-blue-500">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      复制轻提示（Copy Toast）
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      按 Ctrl+C 复制时弹出极简穿透胶囊提示，不抢焦点、不打断输入
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.copyToastEnabled}
                  onClick={() =>
                    void persist(
                      { ...draft, copyToastEnabled: !draft.copyToastEnabled },
                      !draft.copyToastEnabled ? '已开启复制轻提示' : '已关闭复制轻提示'
                    )
                  }
                  className={[
                    'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                    draft.copyToastEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'block h-5 w-5 rounded-full bg-white shadow transition-transform',
                      draft.copyToastEnabled ? 'translate-x-5.5' : 'translate-x-0.5',
                    ].join(' ')}
                  />
                </button>
              </div>

              {draft.copyToastEnabled && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/6 pt-2.5 dark:border-white/8">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'top-center', label: '顶部居中' },
                        { id: 'bottom-center', label: '底部居中' },
                        { id: 'bottom-right', label: '右下角' },
                        { id: 'near-cursor', label: '跟随鼠标' },
                      ] as { id: CopyToastPosition; label: string }[]
                    ).map((pos) => (
                      <button
                        key={pos.id}
                        type="button"
                        onClick={() => {
                          void persist({ ...draft, copyToastPosition: pos.id }, `提示位置：${pos.label}`);
                          void testCopyToast(pos.id);
                        }}
                        className={[
                          'rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors',
                          draft.copyToastPosition === pos.id
                            ? 'bg-blue-500 text-white'
                            : 'bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300',
                        ].join(' ')}
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void testCopyToast(draft.copyToastPosition)}
                    className="rounded-lg border border-blue-500/30 px-2.5 py-1 text-[11px] font-medium text-blue-500 hover:bg-blue-500/10"
                  >
                    预览效果
                  </button>
                </div>
              )}
            </div>

            {/* Image Quick Access Overlay (CleanShot-style) */}
            <div className="space-y-3 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    图片快捷悬浮窗（复制/截图后）
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    复制或截图进入剪贴板时，在角落弹出无焦点缩略图卡片，一键贴图、编辑或保存 PNG
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.imageQuickAccessEnabled !== false}
                  onClick={() =>
                    void persist(
                      { ...draft, imageQuickAccessEnabled: !(draft.imageQuickAccessEnabled !== false) },
                      draft.imageQuickAccessEnabled !== false
                        ? '已关闭图片快捷悬浮窗'
                        : '已开启图片快捷悬浮窗'
                    )
                  }
                  className={[
                    'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                    draft.imageQuickAccessEnabled !== false
                      ? 'bg-blue-500'
                      : 'bg-slate-300 dark:bg-zinc-700',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'block h-5 w-5 rounded-full bg-white shadow transition-transform',
                      draft.imageQuickAccessEnabled !== false ? 'translate-x-5.5' : 'translate-x-0.5',
                    ].join(' ')}
                  />
                </button>
              </div>

              {draft.imageQuickAccessEnabled !== false && (
                <div className="space-y-2.5 border-t border-slate-900/6 pt-2.5 dark:border-white/8">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">弹出位置：</span>
                    {(
                      [
                        { id: 'bottom-right', label: '右下角' },
                        { id: 'bottom-left', label: '左下角' },
                        { id: 'top-right', label: '右上角' },
                        { id: 'top-left', label: '左上角' },
                        { id: 'top-center', label: '顶部居中' },
                        { id: 'bottom-center', label: '底部居中' },
                        { id: 'near-cursor', label: '跟随鼠标' },
                      ] as { id: CopyToastPosition; label: string }[]
                    ).map((pos) => (
                      <button
                        key={pos.id}
                        type="button"
                        onClick={() =>
                          void persist(
                            { ...draft, imageQuickAccessPosition: pos.id },
                            `图片浮窗位置：${pos.label}`
                          )
                        }
                        className={[
                          'rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                          (draft.imageQuickAccessPosition || 'bottom-right') === pos.id
                            ? 'bg-blue-500 text-white'
                            : 'bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300',
                        ].join(' ')}
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>

                  <div
                    onWheel={(e) => {
                      e.preventDefault();
                      const delta = e.deltaY < 0 ? 500 : -500;
                      const nextMs = Math.max(
                        2000,
                        Math.min(15000, (draft.imageQuickAccessDurationMs || 5000) + delta)
                      );
                      setDraft((prev) => ({ ...prev, imageQuickAccessDurationMs: nextMs }));
                      void persist(
                        { ...draft, imageQuickAccessDurationMs: nextMs },
                        `图片浮窗停留 ${(nextMs / 1000).toFixed(1)} 秒`
                      );
                    }}
                    title="拖动滑块或在此处滚动鼠标滚轮微调停留时长"
                    className="flex items-center gap-3 rounded-xl bg-slate-900/[0.03] px-2.5 py-1.5 dark:bg-white/[0.04]"
                  >
                    <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                      停留时长（滚轮可调）
                    </span>
                    <input
                      type="range"
                      min={2000}
                      max={15000}
                      step={500}
                      value={Math.max(2000, Math.min(15000, draft.imageQuickAccessDurationMs || 5000))}
                      onChange={(e) => {
                        const ms = Number(e.target.value);
                        updateDraft((prev) => ({ ...prev, imageQuickAccessDurationMs: ms }));
                      }}
                      onMouseUp={() => {
                        const cur = draftRef.current;
                        void persist(
                          cur,
                          `图片浮窗停留 ${((cur.imageQuickAccessDurationMs || 5000) / 1000).toFixed(1)} 秒`
                        );
                      }}
                      onTouchEnd={() => {
                        const cur = draftRef.current;
                        void persist(
                          cur,
                          `图片浮窗停留 ${((cur.imageQuickAccessDurationMs || 5000) / 1000).toFixed(1)} 秒`
                        );
                      }}
                      onKeyUp={() => {
                        const cur = draftRef.current;
                        void persist(
                          cur,
                          `图片浮窗停留 ${((cur.imageQuickAccessDurationMs || 5000) / 1000).toFixed(1)} 秒`
                        );
                      }}
                      className="h-1.5 flex-1 cursor-pointer accent-blue-500"
                    />
                    <span className="w-10 shrink-0 text-right font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                      {((draft.imageQuickAccessDurationMs || 5000) / 1000).toFixed(1)}s
                    </span>
                  </div>

                  {/* Independent vs Synced Multi-Card Countdown */}
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-900/[0.03] px-2.5 py-2 dark:bg-white/[0.04]">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                        {draft.language === 'en-US' ? 'Sync Countdown Across Multi-Image Overlay' : '多图浮窗同步倒计时'}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        {draft.language === 'en-US'
                          ? 'Off: each card counts down independently. On: hovering one pauses all and new images reset all.'
                          : '关闭时每张截图各自独立倒计时；开启后悬停任一卡片暂停全部，新图到来重置全部倒计时'}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.imageQuickAccessSyncTimer === true}
                      onClick={() => {
                        const nextVal = !(draft.imageQuickAccessSyncTimer === true);
                        void persist(
                          { ...draft, imageQuickAccessSyncTimer: nextVal },
                          nextVal
                            ? (draft.language === 'en-US' ? 'Synced overlay countdown enabled' : '已开启多图浮窗同步倒计时')
                            : (draft.language === 'en-US' ? 'Independent per-card countdown enabled' : '已切换为各自独立倒计时')
                        );
                      }}
                      className={[
                        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors',
                        draft.imageQuickAccessSyncTimer === true
                          ? 'bg-blue-500'
                          : 'bg-slate-300 dark:bg-zinc-700',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
                          draft.imageQuickAccessSyncTimer === true ? 'translate-x-4.5' : 'translate-x-0.5',
                        ].join(' ')}
                      />
                    </button>
                  </div>

                  {/* Max Stacked Overlay Cards */}
                  <div className="space-y-1.5 rounded-xl bg-slate-900/[0.03] px-2.5 py-2 dark:bg-white/[0.04]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                          <span>{draft.language === 'en-US' ? 'Max Stacked Overlay Cards' : '多图浮窗卡片上限'}</span>
                          {(draft.imageQuickAccessMaxCards ?? 3) > 5 && (
                            <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              {draft.language === 'en-US' ? '>5 not recommended' : '不推荐 >5'}
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {draft.language === 'en-US'
                            ? 'Max screenshot cards stacked at once (more than 5 is not recommended)'
                            : '同时堆叠显示的截图卡片数量（不推荐设置 5 个以上，以免遮挡屏幕）'}
                        </div>
                      </div>
                      <span className="w-8 shrink-0 text-right font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        {Math.max(1, Math.min(8, draft.imageQuickAccessMaxCards ?? 3))}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={8}
                      step={1}
                      value={Math.max(1, Math.min(8, draft.imageQuickAccessMaxCards ?? 3))}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        updateDraft((prev) => ({ ...prev, imageQuickAccessMaxCards: val }));
                      }}
                      onMouseUp={() => {
                        const cur = draftRef.current;
                        const cnt = Math.max(1, Math.min(8, cur.imageQuickAccessMaxCards ?? 3));
                        void persist(
                          cur,
                          draft.language === 'en-US'
                            ? `Max stacked overlay cards: ${cnt}`
                            : `多图浮窗卡片上限已设为 ${cnt} 个`
                        );
                      }}
                      onTouchEnd={() => {
                        const cur = draftRef.current;
                        const cnt = Math.max(1, Math.min(8, cur.imageQuickAccessMaxCards ?? 3));
                        void persist(
                          cur,
                          draft.language === 'en-US'
                            ? `Max stacked overlay cards: ${cnt}`
                            : `多图浮窗卡片上限已设为 ${cnt} 个`
                        );
                      }}
                      onKeyUp={() => {
                        const cur = draftRef.current;
                        const cnt = Math.max(1, Math.min(8, cur.imageQuickAccessMaxCards ?? 3));
                        void persist(
                          cur,
                          draft.language === 'en-US'
                            ? `Max stacked overlay cards: ${cnt}`
                            : `多图浮窗卡片上限已设为 ${cnt} 个`
                        );
                      }}
                      className="h-1.5 w-full cursor-pointer accent-blue-500"
                    />
                  </div>

                  {/* Collapsible Advanced Image Pin & Save Options */}
                  <div className="rounded-xl border border-slate-900/8 bg-slate-900/[0.02] dark:border-white/10 dark:bg-white/[0.03]">
                    <button
                      type="button"
                      onClick={() => setAdvancedOverlaysOpen((v) => !v)}
                      className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                    >
                      <span>{draft.language === 'en-US' ? 'Advanced Image Pin & Save Options' : '更多进阶配置（静默保存目录 / 贴图默认尺寸）'}</span>
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${advancedOverlaysOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {advancedOverlaysOpen && (
                      <div className="space-y-2.5 border-t border-slate-900/6 p-2.5 dark:border-white/8">
                  {/* Custom Silent Image Save Directory */}
                  <div className="space-y-1 rounded-xl bg-slate-900/[0.03] px-2.5 py-2 dark:bg-white/[0.04]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        静默保存目录（保存时不自动弹出文件夹）
                      </span>
                      {draft.imageSaveDir.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            void persist(
                              { ...draft, imageSaveDir: '' },
                              '已恢复默认保存到桌面'
                            )
                          }
                          className="text-[10.5px] text-blue-500 hover:underline"
                        >
                          恢复默认桌面
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={draft.imageSaveDir}
                        onChange={(e) => {
                          updateDraft((prev) => ({ ...prev, imageSaveDir: e.target.value }));
                        }}
                        onBlur={() =>
                          void persist(
                            draftRef.current,
                            draftRef.current.imageSaveDir.trim()
                              ? '已更新图片保存目录'
                              : '已设为默认保存到桌面'
                          )
                        }
                        placeholder="留空默认保存到桌面，如 D:\Pictures\LikePaste"
                        className="h-7 flex-1 rounded-lg border border-slate-900/12 bg-white px-2 font-mono text-[11px] text-slate-700 outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800 dark:text-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void persist(
                            draftRef.current,
                            draftRef.current.imageSaveDir.trim()
                              ? '已保存自定义目录'
                              : '已设为默认桌面'
                          )
                        }
                        className="h-7 shrink-0 rounded-lg bg-slate-900/8 px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-900/14 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/16"
                      >
                        应用
                      </button>
                    </div>
                  </div>

                  {/* Pinned Image Default Size Mode */}
                  <div className="space-y-2 rounded-xl bg-slate-900/[0.03] px-2.5 py-2 dark:bg-white/[0.04]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        贴为桌面卡片时的默认图片大小
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'adaptive', label: '自适应屏幕' },
                          { id: 'scale', label: '固定比例缩放' },
                          { id: 'match-floating', label: '与悬浮窗一致' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            void persist(
                              { ...draft, pinImageSizeMode: opt.id },
                              `贴图默认大小：${opt.label}`
                            )
                          }
                          className={[
                            'rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors',
                            (draft.pinImageSizeMode || 'adaptive') === opt.id
                              ? 'bg-blue-500 text-white'
                              : 'bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300',
                          ].join(' ')}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {(draft.pinImageSizeMode || 'adaptive') === 'scale' && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center gap-2.5">
                          <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                            原图缩放比例
                          </span>
                          <input
                            type="range"
                            min={25}
                            max={200}
                            step={5}
                            value={Math.max(25, Math.min(200, draft.pinImageScalePercent || 100))}
                            onChange={(e) => {
                              const pct = Number(e.target.value);
                              updateDraft((prev) => ({ ...prev, pinImageScalePercent: pct }));
                            }}
                            onMouseUp={() => {
                              const cur = draftRef.current;
                              void persist(
                                cur,
                                `贴图固定比例 ${cur.pinImageScalePercent || 100}%`
                              );
                            }}
                            onTouchEnd={() => {
                              const cur = draftRef.current;
                              void persist(
                                cur,
                                `贴图固定比例 ${cur.pinImageScalePercent || 100}%`
                              );
                            }}
                            onKeyUp={() => {
                              const cur = draftRef.current;
                              void persist(
                                cur,
                                `贴图固定比例 ${cur.pinImageScalePercent || 100}%`
                              );
                            }}
                            className="h-1.5 flex-1 cursor-pointer accent-blue-500"
                          />
                          <span className="w-10 shrink-0 text-right font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                            {draft.pinImageScalePercent || 100}%
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {[50, 75, 100, 125, 150].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() =>
                                void persist(
                                  { ...draft, pinImageScalePercent: pct },
                                  `贴图固定比例 ${pct}%`
                                )
                              }
                              className={[
                                'rounded-md px-2 py-0.5 font-mono text-[10.5px] transition-colors',
                                (draft.pinImageScalePercent || 100) === pct
                                  ? 'bg-blue-500/15 font-semibold text-blue-600 dark:text-blue-400'
                                  : 'bg-slate-900/5 text-slate-500 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-400',
                              ].join(' ')}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div>
              <div className="px-1 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                底层性能
              </div>
              <div className="overflow-hidden rounded-xl border border-slate-900/8 bg-white/70 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                      统一浮层窗口（低内存）
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      将复制提示、图片浮窗、智能动作与托盘菜单合并到单一复用浮层，减少常驻进程（关闭可回退传统多窗）
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.unifiedOverlayEnabled !== false}
                    onClick={() => {
                      const next = !(draft.unifiedOverlayEnabled !== false);
                      void persist(
                        { ...draft, unifiedOverlayEnabled: next },
                        next ? '已开启统一浮层窗口' : '已关闭统一浮层窗口'
                      );
                    }}
                    className={[
                      'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                      draft.unifiedOverlayEnabled !== false ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                    ].join(' ')}
                  >
                    <span
                      className={[
                        'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                        draft.unifiedOverlayEnabled !== false ? 'translate-x-4.5' : 'translate-x-0.5',
                      ].join(' ')}
                    />
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'layout' && (
          <div className="space-y-4">
            {/* 4 Display & Arrangement Modes */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  显示与排列模式（面板内按 Ctrl+L 快速轮换）
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {LAYOUT_MODE_OPTIONS.map((opt) => {
                  const active = draft.layoutMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        void persist(
                          { ...draft, layoutMode: opt.id },
                          `已切换至「${opt.label}」`
                        )
                      }
                      className={[
                        'flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all',
                        active
                          ? 'border-blue-500 bg-blue-500/10 text-blue-600 shadow-xs dark:text-blue-400'
                          : 'border-slate-900/10 hover:bg-slate-900/5 dark:border-white/10 dark:hover:bg-white/6',
                      ].join(' ')}
                    >
                      <LayoutMiniPreview mode={opt.id} active={active} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{opt.label}</div>
                        <div className="line-clamp-2 text-[10px] leading-snug opacity-70">
                          {opt.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-900/8 bg-white/70 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                    常驻钉住主面板（Keep Open）
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    开启后点击外部软件时面板不自动收起，方便连续拖拽或参照粘贴
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.keepOpen}
                  onClick={() =>
                    void persist(
                      { ...draft, keepOpen: !draft.keepOpen },
                      !draft.keepOpen ? '已开启常驻钉住' : '已关闭常驻钉住'
                    )
                  }
                  className={[
                    'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                    draft.keepOpen ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                      draft.keepOpen ? 'translate-x-4.5' : 'translate-x-0.5',
                    ].join(' ')}
                  />
                </button>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-900/8 bg-white/70 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
                    当前布局尺寸
                  </div>
                  <div className="text-[10.5px] text-slate-400">
                    {draft.cardWidthLocked
                      ? '已锁定：禁止拖拽主面板边缘、滚轮及上方滑块改尺寸（仍自动适配多分辨率屏幕）'
                      : '也可直接拖拽面板边缘或 Ctrl+滚轮调整'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void persist(
                      { ...draft, cardWidthLocked: !draft.cardWidthLocked },
                      !draft.cardWidthLocked ? '已锁定面板尺寸' : '已解锁面板尺寸'
                    )
                  }
                  title={
                    draft.cardWidthLocked
                      ? '点击解锁主面板与卡片尺寸'
                      : '点击锁定主面板与卡片尺寸'
                  }
                  className={[
                    'inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors',
                    draft.cardWidthLocked
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'bg-slate-900/6 text-slate-600 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/14',
                  ].join(' ')}
                >
                  <Lock className="h-3 w-3" />
                  {draft.cardWidthLocked ? '已锁定面板尺寸' : '锁定面板尺寸'}
                </button>
              </div>

              {[
                {
                  key: 'shelfHeight' as const,
                  label: '横向面板高度',
                  min: 240,
                  max: 540,
                  step: 10,
                  unit: 'px',
                  modes: ['bottom', 'top'],
                },
                {
                  key: 'shelfWidthPercent' as const,
                  label: '横向面板宽度占比',
                  min: 55,
                  max: 100,
                  step: 5,
                  unit: '%',
                  modes: ['bottom', 'top'],
                },
                {
                  key: 'cardWidth' as const,
                  label: '横向单张卡片宽度',
                  min: 180,
                  max: 420,
                  step: 4,
                  unit: 'px',
                  modes: ['bottom', 'top'],
                },
                {
                  key: 'sideDrawerWidth' as const,
                  label: '侧边抽屉宽度',
                  min: 320,
                  max: 520,
                  step: 8,
                  unit: 'px',
                  modes: ['side-left', 'side-right'],
                },
                {
                  key: 'drawerCardHeight' as const,
                  label: '侧边抽屉卡片高度',
                  min: 80,
                  max: 220,
                  step: 4,
                  unit: 'px',
                  modes: ['side-left', 'side-right'],
                },
                {
                  key: 'popoverWidth' as const,
                  label: '鼠标就近窗口宽度',
                  min: 280,
                  max: 620,
                  step: 10,
                  unit: 'px',
                  modes: ['cursor-popover'],
                },
                {
                  key: 'popoverHeight' as const,
                  label: '鼠标就近窗口高度',
                  min: 300,
                  max: 780,
                  step: 10,
                  unit: 'px',
                  modes: ['cursor-popover'],
                },
                {
                  key: 'listRowHeight' as const,
                  label: '紧凑列表卡片高度',
                  min: 44,
                  max: 84,
                  step: 2,
                  unit: 'px',
                  modes: ['cursor-popover', 'center-spotlight'],
                },
              ]
                .filter((s) => s.modes.includes(draft.layoutMode))
                .map((s) => {
                  const locked = Boolean(draft.cardWidthLocked);
                  const curVal = Number(draft[s.key] ?? s.min);
                  return (
                    <div key={s.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {s.label}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center gap-1 rounded-md bg-slate-900/6 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-blue-600 dark:bg-white/10 dark:text-blue-400">
                            <input
                              type="number"
                              min={s.min}
                              max={s.max}
                              step={s.step}
                              disabled={locked}
                              value={curVal}
                              onChange={(e) => {
                                const raw = Number(e.target.value);
                                if (!Number.isFinite(raw)) return;
                                updateDraft((prev) => ({ ...prev, [s.key]: raw }));
                              }}
                              onBlur={(e) => {
                                const raw = Number(e.target.value);
                                const clamped = Number.isFinite(raw)
                                  ? Math.max(s.min, Math.min(s.max, Math.round(raw)))
                                  : s.min;
                                const next = { ...draftRef.current, [s.key]: clamped };
                                updateDraft(() => next);
                                void persist(next, '窗口尺寸已实时更新');
                              }}
                              className="w-11 bg-transparent text-right outline-none disabled:cursor-not-allowed disabled:opacity-45"
                            />
                            <span>{s.unit}</span>
                          </div>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={s.min}
                        max={s.max}
                        step={s.step}
                        disabled={locked}
                        value={Math.max(s.min, Math.min(s.max, curVal))}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          updateDraft((prev) => ({ ...prev, [s.key]: val }));
                        }}
                        onMouseUp={() => void persist(draftRef.current, '窗口尺寸已实时更新')}
                        onTouchEnd={() => void persist(draftRef.current, '窗口尺寸已实时更新')}
                        onKeyUp={() => void persist(draftRef.current, '窗口尺寸已实时更新')}
                        className="h-1.5 w-full cursor-pointer accent-blue-500 disabled:cursor-not-allowed disabled:opacity-45"
                      />
                    </div>
                  );
                })}
            </div>

            {/* Collapsible Auxiliary Window Sizes */}
            <div className="overflow-hidden rounded-xl border border-slate-900/8 bg-white/70 dark:border-white/10 dark:bg-white/[0.03]">
              <button
                type="button"
                onClick={() => setExtraSizesOpen((v) => !v)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[11.5px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              >
                <span>预览窗与桌面胶囊尺寸</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${extraSizesOpen ? 'rotate-180' : ''}`} />
              </button>
              {extraSizesOpen && (
                <div className="space-y-3 border-t border-slate-900/6 p-3.5 dark:border-white/8">
                  {[
                    {
                      key: 'quickLookWidth' as const,
                      label: '独立预览窗口宽度',
                      min: 480,
                      max: 1280,
                      step: 20,
                      unit: 'px',
                    },
                    {
                      key: 'quickLookHeight' as const,
                      label: '独立预览窗口高度',
                      min: 340,
                      max: 880,
                      step: 20,
                      unit: 'px',
                    },
                    {
                      key: 'capsuleDefaultWidth' as const,
                      label: '桌面胶囊默认横向宽度',
                      min: 152,
                      max: 380,
                      step: 8,
                      unit: 'px',
                    },
                  ].map((s) => {
                    const curVal = Number(draft[s.key] ?? s.min);
                    return (
                      <div key={s.key} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            {s.label}
                          </span>
                          <div className="flex items-center gap-1 rounded-md bg-slate-900/6 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-blue-600 dark:bg-white/10 dark:text-blue-400">
                            <input
                              type="number"
                              min={s.min}
                              max={s.max}
                              step={s.step}
                              value={curVal}
                              onChange={(e) => {
                                const raw = Number(e.target.value);
                                if (!Number.isFinite(raw)) return;
                                updateDraft((prev) => ({ ...prev, [s.key]: raw }));
                              }}
                              onBlur={(e) => {
                                const raw = Number(e.target.value);
                                const clamped = Number.isFinite(raw)
                                  ? Math.max(s.min, Math.min(s.max, Math.round(raw)))
                                  : s.min;
                                const next = { ...draftRef.current, [s.key]: clamped };
                                updateDraft(() => next);
                                void persist(next, '窗口尺寸已实时更新');
                              }}
                              className="w-11 bg-transparent text-right outline-none"
                            />
                            <span>{s.unit}</span>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={s.min}
                          max={s.max}
                          step={s.step}
                          value={Math.max(s.min, Math.min(s.max, curVal))}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            updateDraft((prev) => ({ ...prev, [s.key]: val }));
                          }}
                          onMouseUp={() => void persist(draftRef.current, '窗口尺寸已实时更新')}
                          onTouchEnd={() => void persist(draftRef.current, '窗口尺寸已实时更新')}
                          onKeyUp={() => void persist(draftRef.current, '窗口尺寸已实时更新')}
                          className="h-1.5 w-full cursor-pointer accent-blue-500"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'rules' && (
          <div className="space-y-4">
            {!draft.smartRulesEnabled && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.07] px-3.5 py-2.5 text-[11px] text-amber-800 dark:text-amber-200">
                <span>智能规则引擎当前已关闭，启用后将自动匹配复制规则。</span>
                <button
                  type="button"
                  onClick={() =>
                    void persist(
                      { ...draftRef.current, smartRulesEnabled: true },
                      '已启用智能规则引擎'
                    )
                  }
                  className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-600"
                >
                  立即启用智能规则
                </button>
              </div>
            )}
            <div className="rounded-2xl border border-blue-500/20 bg-blue-500/[0.05] px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-blue-600 dark:text-blue-400">智能规则引擎：</span>
              每次复制新内容时按顺序匹配已启用的规则（同一规则内所有非空条件为「且」关系，逗号分隔多个词为「或」关系），自动完成归类看板、净化链接追踪参数、星标置顶或设置敏感自毁。
            </div>

            {/* Existing Rules List */}
            <div className="space-y-2">
              {(draft.smartRules || []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-900/10 py-5 text-center text-[11px] text-slate-400 dark:border-white/10">
                  暂无智能规则，可在下方创建
                </div>
              ) : (
                (draft.smartRules || []).map((rule) => {
                  const targetBoard = pinboards.find((p) => p.id === rule.actionPinboardId);
                  return (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between gap-2.5 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.03]"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                            {draft.language === 'en-US'
                              ? rule.name === '链接自动净化追踪参数'
                                ? 'Auto-strip URL Tracking Params'
                                : rule.name === 'GitHub 链接自动星标置顶'
                                  ? 'Auto-star GitHub Links'
                                  : rule.name || 'Untitled Rule'
                              : rule.name || '未命名规则'}
                          </span>
                          <span className="rounded bg-slate-900/6 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-white/10 dark:text-slate-300">
                            {draft.language === 'en-US'
                              ? `Type: ${rule.matchType === 'any' ? 'All' : rule.matchType}`
                              : `类型: ${rule.matchType === 'any' ? '全部' : rule.matchType}`}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                          {rule.matchApp && (
                            <span>
                              {draft.language === 'en-US'
                                ? `App contains "${rule.matchApp}"`
                                : `来源含「${rule.matchApp}」`}
                            </span>
                          )}
                          {rule.matchKeyword && (
                            <span>
                              {draft.language === 'en-US'
                                ? `Contains "${rule.matchKeyword}"`
                                : `内容含「${rule.matchKeyword}」`}
                            </span>
                          )}
                          <span>→</span>
                          {targetBoard && (
                            <span className="rounded bg-blue-500/12 px-1.5 py-0.2 text-blue-600 dark:text-blue-400">
                              {draft.language === 'en-US'
                                ? `Assign to "${targetBoard.name}"`
                                : `归类至「${targetBoard.name}」`}
                            </span>
                          )}
                          {rule.actionStripTracking && (
                            <span className="rounded bg-emerald-500/12 px-1.5 py-0.2 text-emerald-600 dark:text-emerald-400">
                              净化链接追踪参数
                            </span>
                          )}
                          {rule.actionFavorite && (
                            <span className="rounded bg-amber-500/12 px-1.5 py-0.2 text-amber-600 dark:text-amber-400">
                              自动星标置顶
                            </span>
                          )}
                          {rule.actionSensitiveTtl && (
                            <span className="rounded bg-rose-500/12 px-1.5 py-0.2 text-rose-600 dark:text-rose-400">
                              {draft.language === 'en-US'
                                ? `Sensitive (${rule.actionSensitiveTtl}s TTL)`
                                : `脱敏 (${rule.actionSensitiveTtl}s 自毁)`}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={rule.enabled}
                          onClick={() => {
                            const nextRules = (draft.smartRules || []).map((r) =>
                              r.id === rule.id ? { ...r, enabled: !r.enabled } : r
                            );
                            void persist(
                              { ...draft, smartRules: nextRules },
                              !rule.enabled ? `已启用规则「${rule.name}」` : `已停用规则「${rule.name}」`
                            );
                          }}
                          className={[
                            'relative h-5.5 w-10 shrink-0 rounded-full transition-colors',
                            rule.enabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                          ].join(' ')}
                        >
                          <span
                            className={[
                              'block h-4.5 w-4.5 rounded-full bg-white shadow transition-transform',
                              rule.enabled ? 'translate-x-5' : 'translate-x-0.5',
                            ].join(' ')}
                          />
                        </button>
                        <button
                          type="button"
                          title="删除规则"
                          onClick={() => {
                            const nextRules = (draft.smartRules || []).filter(
                              (r) => r.id !== rule.id
                            );
                            void persist({ ...draft, smartRules: nextRules }, '已删除规则');
                          }}
                          className="rounded-lg p-1 text-slate-400 hover:bg-red-500/12 hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Add New Rule Form */}
            <div className="space-y-3 rounded-2xl border border-slate-900/10 bg-white/70 p-3.5 dark:border-white/12 dark:bg-white/[0.04]">
              <div className="font-semibold text-slate-800 dark:text-slate-100">新建智能规则</div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newRule.name}
                  onChange={(e) => setNewRule({ ...newRule, name: e.target.value })}
                  placeholder="规则名称（如：代码自动进看板）"
                  className="h-8 rounded-xl border border-slate-900/12 bg-white px-2.5 text-xs outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
                />
                <select
                  value={newRule.matchType}
                  onChange={(e) =>
                    setNewRule({ ...newRule, matchType: e.target.value as 'any' | ContentType })
                  }
                  className="h-8 rounded-xl border border-slate-900/12 bg-white px-2.5 text-xs outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
                >
                  <option value="any">匹配类型：全部</option>
                  <option value="text">仅文本</option>
                  <option value="code">仅代码</option>
                  <option value="link">仅链接</option>
                  <option value="image">仅图片</option>
                  <option value="color">仅颜色</option>
                  <option value="files">仅文件</option>
                </select>
                <input
                  type="text"
                  value={newRule.matchApp}
                  onChange={(e) => setNewRule({ ...newRule, matchApp: e.target.value })}
                  placeholder="来源程序关键词（可选，如 code,chrome）"
                  className="h-8 rounded-xl border border-slate-900/12 bg-white px-2.5 text-xs outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
                />
                <input
                  type="text"
                  value={newRule.matchKeyword}
                  onChange={(e) => setNewRule({ ...newRule, matchKeyword: e.target.value })}
                  placeholder="内容关键词（可选，如 github.com,SELECT）"
                  className="h-8 rounded-xl border border-slate-900/12 bg-white px-2.5 text-xs outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <select
                  value={newRule.actionPinboardId ?? ''}
                  onChange={(e) =>
                    setNewRule({
                      ...newRule,
                      actionPinboardId: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="h-8 rounded-xl border border-slate-900/12 bg-white px-2.5 text-[11px] outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
                >
                  <option value="">不自动归类看板</option>
                  {pinboards.map((pb) => (
                    <option key={pb.id} value={pb.id}>
                      自动归类 → {pb.name}
                    </option>
                  ))}
                </select>

                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newRule.actionStripTracking}
                    onChange={(e) =>
                      setNewRule({ ...newRule, actionStripTracking: e.target.checked })
                    }
                    className="accent-blue-500"
                  />
                  净化链接追踪参数
                </label>

                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={newRule.actionFavorite}
                    onChange={(e) => setNewRule({ ...newRule, actionFavorite: e.target.checked })}
                    className="accent-blue-500"
                  />
                  自动星标置顶
                </label>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const name = newRule.name.trim() || '自定义规则';
                    if (
                      !newRule.actionPinboardId &&
                      !newRule.actionStripTracking &&
                      !newRule.actionFavorite &&
                      !newRule.actionSensitiveTtl
                    ) {
                      setStatusMsg({ type: 'err', text: '请至少选择一个执行动作' });
                      return;
                    }
                    const created: SmartRule = {
                      ...newRule,
                      id: `rule-${Date.now()}`,
                      name,
                    };
                    const nextRules = [...(draft.smartRules || []), created];
                    setNewRule({
                      name: '',
                      enabled: true,
                      matchType: 'any',
                      matchApp: '',
                      matchKeyword: '',
                      actionPinboardId: null,
                      actionStripTracking: false,
                      actionFavorite: false,
                      actionSensitiveTtl: null,
                    });
                    void persist({ ...draft, smartRules: nextRules }, `已添加规则「${name}」`);
                  }}
                  className="flex items-center gap-1 rounded-xl bg-blue-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-600"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加规则
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'shortcuts' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                点击输入框后直接按下想要的组合键即可录制，点击右下角「保存」立即热生效
              </span>
              <button
                type="button"
                onClick={() => void handleResetShortcuts()}
                className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-blue-500 hover:bg-blue-500/10"
              >
                <RotateCcw className="h-3 w-3" />
                恢复默认
              </button>
            </div>

            {[
              {
                key: 'shortcut' as const,
                title: '呼出 / 隐藏剪贴板',
                desc: '全局快捷键，在任意窗口呼出底部卡片流',
                allowEmpty: false,
              },
              {
                key: 'pasteNextShortcut' as const,
                title: '连续粘贴下一条 (Paste Stack)',
                desc: '全局快捷键，直接按队列顺序粘贴下一条记录',
                allowEmpty: true,
              },
              {
                key: 'pauseShortcut' as const,
                title: '暂停 / 恢复剪贴板监听',
                desc: '全局快捷键（留空表示不启用）',
                allowEmpty: true,
              },
              {
                key: 'plainTextShortcut' as const,
                title: '纯文本粘贴（面板内）',
                desc: '选中卡片后按此快捷键剥离格式粘贴',
                allowEmpty: false,
              },
              {
                key: 'quickLookShortcut' as const,
                title: '独立大窗预览（面板内）',
                desc: '选中卡片后按此快捷键弹出居中预览窗口',
                allowEmpty: false,
              },
            ].map((row) => (
              <div
                key={row.key}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    {row.title}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {row.desc}
                  </div>
                  {row.key === 'pasteNextShortcut' && !draft.pasteStackEnabled && (
                    <div className="mt-0.5 text-[10.5px] text-amber-600 dark:text-amber-400">
                      需先在「功能模块」中开启连续粘贴栈才可生效
                    </div>
                  )}
                </div>
                <ShortcutInput
                  value={draft[row.key]}
                  allowEmpty={row.allowEmpty}
                  allowSingleKey={row.key === 'quickLookShortcut'}
                  placeholder={row.allowEmpty ? '未设置' : '点击录制'}
                  onChange={(val) =>
                    void persist(
                      { ...draftRef.current, [row.key]: val },
                      '快捷键已保存并立即生效'
                    )
                  }
                />
              </div>
            ))}
          </div>
        )}

        {tab === 'privacy' && (
          <div className="space-y-4">
            {/* Offline OCR & Sensitive Protection */}
            <div className="grid grid-cols-1 gap-2.5">
              <div className="flex items-center justify-between rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/12 text-violet-500">
                    <ScanText className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      图片本地离线 OCR 自动建索引
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      复制图片时调用 Windows 内置离线引擎后台识别文字，直接支持按图中文字搜索
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.ocrEnabled}
                  onClick={() =>
                    void persist(
                      { ...draft, ocrEnabled: !draft.ocrEnabled },
                      !draft.ocrEnabled ? '已开启图片自动离线 OCR' : '已关闭图片自动 OCR'
                    )
                  }
                  className={[
                    'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                    draft.ocrEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'block h-5 w-5 rounded-full bg-white shadow transition-transform',
                      draft.ocrEnabled ? 'translate-x-5.5' : 'translate-x-0.5',
                    ].join(' ')}
                  />
                </button>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/12 text-amber-500">
                      <Lock className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-100">
                        敏感信息自动脱敏与定时自毁
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        自动识别 API Key / Token / 私钥 / 密码，默认打码隐藏并可到期自动销毁
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.sensitiveProtectEnabled}
                    onClick={() =>
                      void persist(
                        { ...draft, sensitiveProtectEnabled: !draft.sensitiveProtectEnabled },
                        !draft.sensitiveProtectEnabled ? '已开启敏感信息保护' : '已关闭敏感信息保护'
                      )
                    }
                    className={[
                      'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                      draft.sensitiveProtectEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                    ].join(' ')}
                  >
                    <span
                      className={[
                        'block h-5 w-5 rounded-full bg-white shadow transition-transform',
                        draft.sensitiveProtectEnabled ? 'translate-x-5.5' : 'translate-x-0.5',
                      ].join(' ')}
                    />
                  </button>
                </div>

                {draft.sensitiveProtectEnabled && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-900/6 pt-2 dark:border-white/8">
                    <span className="text-[11px] text-slate-500">自动销毁倒计时：</span>
                    {[
                      { sec: 0, label: '仅脱敏不销毁' },
                      { sec: 30, label: '30 秒' },
                      { sec: 60, label: '60 秒' },
                      { sec: 300, label: '5 分钟' },
                    ].map((opt) => (
                      <button
                        key={opt.sec}
                        type="button"
                        onClick={() =>
                          void persist(
                            { ...draft, sensitiveTtlSeconds: opt.sec },
                            `敏感自毁时间：${opt.label}`
                          )
                        }
                        className={[
                          'rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors',
                          draft.sensitiveTtlSeconds === opt.sec
                            ? 'bg-amber-500 text-white'
                            : 'bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300',
                        ].join(' ')}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* History Retention & Storage Optimization */}
            <div className="space-y-3 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    历史自动清理策略与存储空间
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    按条数上限与保留天数双维度自动清理（永不误删星标置顶与看板收藏）
                  </div>
                </div>
                {storageInfo && (
                  <div className="shrink-0 rounded-xl bg-slate-900/5 px-2.5 py-1 text-right font-mono text-[10.5px] text-slate-500 dark:bg-white/8 dark:text-slate-300">
                    <div>DB: {(storageInfo.dbSizeBytes / 1024).toFixed(0)} KB</div>
                    <div>
                      {draft.language === 'en-US'
                        ? `Images: ${storageInfo.imageCount} (${(storageInfo.imagesSizeBytes / (1024 * 1024)).toFixed(2)} MB)`
                        : `图片: ${storageInfo.imageCount} 张 (${(storageInfo.imagesSizeBytes / (1024 * 1024)).toFixed(2)} MB)`}
                    </div>
                  </div>
                )}
              </div>

              {settingsFilePath && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-900/8 bg-white/70 px-2.5 py-2 dark:border-white/10 dark:bg-zinc-900/50">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                      独立配置文件（覆盖更新不会重置）
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400" title={settingsFilePath}>
                      {settingsFilePath}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void revealInExplorer(settingsFilePath)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900/6 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-900/12 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/16"
                  >
                    <FolderOpen className="h-3 w-3" />
                    定位文件
                  </button>
                </div>
              )}

              {logFilePath && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-900/8 bg-white/70 px-2.5 py-2 dark:border-white/10 dark:bg-zinc-900/50">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                      <FileText className="h-3 w-3 text-slate-400" />
                      {draft.language === 'en-US' ? 'Local Diagnostic Log (Zero Telemetry)' : '本地诊断日志（仅本机记录异常，零上传）'}
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400" title={logFilePath}>
                      {logFilePath}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void revealInExplorer(logFilePath)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900/6 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-900/12 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/16"
                  >
                    <FolderOpen className="h-3 w-3" />
                    {draft.language === 'en-US' ? 'Locate Log' : '定位日志'}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    最大保留历史条数
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={5000}
                    value={draft.maxHistory}
                    onChange={(e) => {
                      updateDraft((prev) => ({
                        ...prev,
                        maxHistory: Math.max(50, Number(e.target.value) || 500),
                      }));
                    }}
                    onBlur={() => void persist(draftRef.current, '最大历史条数已保存')}
                    className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    自动清理过期历史（按天数）
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {[
                      { d: 0, label: '永久' },
                      { d: 7, label: '7天' },
                      { d: 30, label: '30天' },
                      { d: 90, label: '90天' },
                      { d: 180, label: '180天' },
                    ].map((opt) => (
                      <button
                        key={opt.d}
                        type="button"
                        onClick={() =>
                          void persist(
                            { ...draft, retentionDays: opt.d },
                            opt.d === 0 ? '已设为永久保留历史' : `已设为自动清理 ${opt.d} 天前未收藏历史`
                          )
                        }
                        className={[
                          'rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                          draft.retentionDays === opt.d
                            ? 'bg-blue-500 text-white'
                            : 'bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300',
                        ].join(' ')}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {draft.retentionDays > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      const n = await runHistoryCleanup();
                      const info = await getStorageInfo();
                      setStorageInfo(info);
                      setStatusMsg({
                        type: 'ok',
                        text: n > 0 ? `已按策略清理 ${n} 条过期历史记录` : '当前没有超期可清理的历史记录',
                      });
                    }}
                    className="rounded-lg border border-blue-500/30 px-2.5 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-500/10 dark:text-blue-400"
                  >
                    {draft.language === 'en-US'
                      ? `Clean >${draft.retentionDays}d Now`
                      : `立即按 ${draft.retentionDays} 天策略清理`}
                  </button>
                </div>
              )}
            </div>

            {/* Ignored / Blocked Apps Manager */}
            <div className="space-y-3 rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                  <Shield className="h-4 w-4 text-emerald-500" />
                  <span>
                    {draft.language === 'en-US'
                      ? `Ignored Apps / Processes (${draft.ignoreApps.length})`
                      : `屏蔽指定程序 / 进程（${draft.ignoreApps.length}）`}
                  </span>
                </div>
                <span className="text-[10.5px] text-slate-400">
                  支持右键任意卡片一键屏蔽来源程序
                </span>
              </div>

              {/* Current Blocked Chips */}
              {draft.ignoreApps.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-900/10 py-2.5 text-center text-[11px] text-slate-400 dark:border-white/10">
                  当前未屏蔽任何程序，可从下方运行中程序一键勾选或手动输入
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {draft.ignoreApps.map((exe) => (
                    <span
                      key={exe}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      <span>{exe}</span>
                      <button
                        type="button"
                        title={`移除 ${exe}`}
                        onClick={() => void handleRemoveIgnoreApp(exe)}
                        className="rounded p-0.5 transition-colors hover:bg-emerald-500/20"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Manual Add Input */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newIgnoreInput}
                  onChange={(e) => setNewIgnoreInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddIgnoreApp(newIgnoreInput);
                    }
                  }}
                  placeholder="手动输入进程名（如 WeChat.exe 或 wechat，回车添加）"
                  className="h-8 flex-1 rounded-xl border border-slate-900/12 bg-white px-2.5 font-mono text-[11.5px] outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
                />
                <button
                  type="button"
                  onClick={() => void handleAddIgnoreApp(newIgnoreInput)}
                  className="flex h-8 shrink-0 items-center gap-1 rounded-xl bg-blue-500 px-3 text-[11px] font-semibold text-white hover:bg-blue-600"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加
                </button>
              </div>

              {/* Quick Sensitive App Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-slate-400">常见隐私程序：</span>
                {[
                  { label: '1Password', exe: '1password.exe' },
                  { label: 'Bitwarden', exe: 'bitwarden.exe' },
                  { label: 'KeePassXC', exe: 'keepassxc.exe' },
                  { label: '远程桌面', exe: 'mstsc.exe' },
                  { label: '微信', exe: 'WeChat.exe' },
                  { label: '飞书', exe: 'Feishu.exe' },
                ].map((preset) => {
                  const active = isAppIgnored(preset.exe);
                  return (
                    <button
                      key={preset.exe}
                      type="button"
                      onClick={() => void handleToggleIgnoreApp(preset.exe)}
                      className={[
                        'rounded-lg px-2 py-0.5 text-[10.5px] font-medium transition-colors',
                        active
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-900/6 text-slate-600 hover:bg-slate-900/12 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/15',
                      ].join(' ')}
                    >
                      {active ? '✓ ' : '+ '}
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Currently Running Apps Picker */}
              <div className="space-y-2 border-t border-slate-900/8 pt-2.5 dark:border-white/8">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <AppWindow className="h-3.5 w-3.5 text-blue-500" />
                    从当前正在运行的程序一键屏蔽
                  </span>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex items-center">
                      <Search className="pointer-events-none absolute left-2 h-3 w-3 text-slate-400" />
                      <input
                        type="text"
                        value={runningFilter}
                        onChange={(e) => setRunningFilter(e.target.value)}
                        placeholder="筛选运行程序..."
                        className="h-6.5 w-32 rounded-lg border border-slate-900/10 bg-white pr-2 pl-6 text-[10.5px] outline-none focus:border-blue-500 dark:border-white/10 dark:bg-zinc-800"
                      />
                    </div>
                    <button
                      type="button"
                      title="刷新当前运行程序列表"
                      onClick={() => void loadRunningApps()}
                      className="flex h-6.5 items-center gap-1 rounded-lg border border-slate-900/10 px-2 text-[10.5px] text-slate-600 hover:bg-slate-900/6 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      <RefreshCw className={`h-3 w-3 ${runningLoading ? 'animate-spin' : ''}`} />
                      刷新
                    </button>
                  </div>
                </div>

                <div className="shelf-scroll-y max-h-40 space-y-1 overflow-y-auto pr-0.5">
                  {runningApps
                    .filter((app) => {
                      const q = runningFilter.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        app.appName.toLowerCase().includes(q) ||
                        app.processExe.toLowerCase().includes(q) ||
                        app.windowTitle.toLowerCase().includes(q)
                      );
                    })
                    .map((app) => {
                      const blocked = isAppIgnored(app.processExe);
                      return (
                        <button
                          key={app.processExe}
                          type="button"
                          onClick={() => void handleToggleIgnoreApp(app.processExe)}
                          className={[
                            'flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-colors',
                            blocked
                              ? 'border-emerald-500/40 bg-emerald-500/10'
                              : 'border-transparent bg-white/70 hover:border-slate-900/10 hover:bg-white dark:bg-white/[0.04] dark:hover:border-white/12 dark:hover:bg-white/[0.08]',
                          ].join(' ')}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {app.iconPath ? (
                              <img
                                src={resolveImageSrc(app.iconPath)}
                                alt={app.appName}
                                className="h-4.5 w-4.5 shrink-0 object-contain"
                              />
                            ) : (
                              <AppWindow className="h-4 w-4 shrink-0 text-slate-400" />
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-[11.5px] font-semibold text-slate-800 dark:text-slate-100">
                                  {app.appName}
                                </span>
                                <span className="shrink-0 rounded bg-slate-900/6 px-1 py-0.2 font-mono text-[9.5px] text-slate-500 dark:bg-white/10 dark:text-slate-400">
                                  {app.processExe}
                                </span>
                              </div>
                              <div className="truncate text-[10px] text-slate-400">
                                {app.windowTitle}
                              </div>
                            </div>
                          </div>
                          <span
                            className={[
                              'shrink-0 rounded-lg px-2 py-0.5 text-[10.5px] font-semibold',
                              blocked
                                ? 'bg-emerald-500 text-white'
                                : 'bg-slate-900/6 text-slate-600 dark:bg-white/10 dark:text-slate-300',
                            ].join(' ')}
                          >
                            {blocked ? '已屏蔽' : '屏蔽'}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>

            {/* Backup & Restore */}
            <div className="flex items-center justify-between rounded-2xl border border-slate-900/8 bg-slate-900/[0.02] px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="space-y-2.5 w-full">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      一键全量备份与迁移（含历史、看板、图片与设置）
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      一键流式导出 ZIP 备份到桌面（兼容导入 .zip 与旧版 .json），支持合并或覆盖恢复
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={async () => {
                        setBackupBusy(true);
                        try {
                          const res = await exportBackupToDesktop();
                          setLastBackupPath(res.filePath);
                          const kb = (res.sizeBytes / 1024).toFixed(0);
                          setStatusMsg({
                            type: 'ok',
                            text: `已导出到桌面（${res.itemCount} 条历史、${res.pinboardCount} 个看板、${res.imageCount} 张图片，${kb} KB）`,
                          });
                        } catch (e) {
                          setStatusMsg({ type: 'err', text: String(e) });
                        } finally {
                          setBackupBusy(false);
                        }
                      }}
                      className="flex items-center gap-1 rounded-xl border border-slate-900/12 px-2.5 py-1.5 text-[11px] font-medium hover:bg-slate-900/5 disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/8"
                    >
                      <Download className="h-3.5 w-3.5" />
                      一键导出到桌面
                    </button>
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={async () => {
                        if (isTauriRuntime()) {
                          const picked = await pickBackupFile();
                          if (!picked) return;
                          const name = picked.split(/[/\\]/).pop() || picked;
                          if (backupImportMode === 'replace') {
                            setPendingReplaceBackup({ fileName: name, filePath: picked });
                            return;
                          }
                          setBackupBusy(true);
                          try {
                            const res = await importBackupFromPath(picked, 'merge');
                            const [reloaded, info] = await Promise.all([
                              getSettings(),
                              getStorageInfo(),
                            ]);
                            dirtyRef.current = false;
                            draftRef.current = reloaded;
                            setDraft(reloaded);
                            setStorageInfo(info);
                            setStatusMsg({
                              type: 'ok',
                              text: `导入成功：新增 ${res.importedItems} 条记录（跳过重复 ${res.skippedItems} 条）、${res.importedPinboards} 个看板、还原 ${res.restoredImages} 张图片`,
                            });
                          } catch (err) {
                            setStatusMsg({ type: 'err', text: String(err) });
                          } finally {
                            setBackupBusy(false);
                          }
                          return;
                        }
                        fileInputRef.current?.click();
                      }}
                      className="flex items-center gap-1 rounded-xl bg-blue-500 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-600 disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      导入恢复
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        const text = await file.text();
                        if (backupImportMode === 'replace') {
                          setPendingReplaceBackup({ fileName: file.name, text });
                          return;
                        }
                        setBackupBusy(true);
                        try {
                          const res = await importBackupFromJson(text, 'merge');
                          const [reloaded, info] = await Promise.all([
                            getSettings(),
                            getStorageInfo(),
                          ]);
                          dirtyRef.current = false;
                          draftRef.current = reloaded;
                          setDraft(reloaded);
                          setStorageInfo(info);
                          setStatusMsg({
                            type: 'ok',
                            text: `导入成功：新增 ${res.importedItems} 条记录（跳过重复 ${res.skippedItems} 条）、${res.importedPinboards} 个看板、还原 ${res.restoredImages} 张图片`,
                          });
                        } catch (err) {
                          setStatusMsg({ type: 'err', text: String(err) });
                        } finally {
                          setBackupBusy(false);
                        }
                      }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/6 pt-2 dark:border-white/8">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">导入模式：</span>
                    {(
                      [
                        { id: 'merge', label: '合并导入（保留现有）' },
                        { id: 'replace', label: '覆盖恢复（完全还原）' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setBackupImportMode(m.id)}
                        className={[
                          'rounded-lg px-2 py-0.5 text-[10.5px] font-medium transition-colors',
                          backupImportMode === m.id
                            ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                            : 'bg-slate-900/5 text-slate-500 hover:bg-slate-900/10 dark:bg-white/6 dark:text-slate-400',
                        ].join(' ')}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {lastBackupPath && (
                    <button
                      type="button"
                      onClick={() => void revealInExplorer(lastBackupPath)}
                      className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      在文件夹中定位最近备份
                    </button>
                  )}
                </div>

                {pendingReplaceBackup && (
                  <div className="mt-2 rounded-xl border border-red-500/35 bg-red-500/8 p-3 text-xs">
                    <div className="font-semibold text-red-600 dark:text-red-400">
                      {draft.language === 'en-US'
                        ? `Confirm Overwrite Restore (${pendingReplaceBackup.fileName})?`
                        : `确认覆盖恢复（${pendingReplaceBackup.fileName}）？`}
                    </div>
                    <p className="mt-1 text-[11px] text-red-600/85 dark:text-red-300/85">
                      {draft.language === 'en-US'
                        ? 'This will permanently erase current clipboard history, pinboards, desktop pinned cards, rich HTML/RTF formats, OCR layouts, and images over 12MB (not included in JSON backups). An automatic DB snapshot (auto_backups/pre_replace_*.db) will be saved before overwriting.'
                        : '此操作将永久清空当前全部剪贴板历史、看板、桌面贴图、HTML/RTF 富文本格式、OCR 版式及超过 12MB 的大图（JSON 备份不含这些内容，且不可撤销）。覆盖前会自动在 auto_backups/ 保存一份数据库快照。'}
                    </p>
                    <div className="mt-2.5 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingReplaceBackup(null)}
                        className="rounded-lg px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/10"
                      >
                        {draft.language === 'en-US' ? 'Cancel' : '取消'}
                      </button>
                      <button
                        type="button"
                        disabled={backupBusy}
                        onClick={async () => {
                          const payload = pendingReplaceBackup;
                          if (!payload) return;
                          setPendingReplaceBackup(null);
                          setBackupBusy(true);
                          try {
                            const res = payload.filePath
                              ? await importBackupFromPath(payload.filePath, 'replace')
                              : await importBackupFromJson(payload.text || '', 'replace');
                            const [reloaded, info] = await Promise.all([
                              getSettings(),
                              getStorageInfo(),
                            ]);
                            dirtyRef.current = false;
                          draftRef.current = reloaded;
                          setDraft(reloaded);
                            setStorageInfo(info);
                            setStatusMsg({
                              type: 'ok',
                              text: `导入成功：新增 ${res.importedItems} 条记录（跳过重复 ${res.skippedItems} 条）、${res.importedPinboards} 个看板、还原 ${res.restoredImages} 张图片`,
                            });
                          } catch (err) {
                            setStatusMsg({ type: 'err', text: String(err) });
                          } finally {
                            setBackupBusy(false);
                          }
                        }}
                        className="rounded-lg bg-red-500 px-3 py-1 text-[11px] font-semibold text-white hover:bg-red-600 disabled:opacity-50"
                      >
                        {draft.language === 'en-US' ? 'Confirm Overwrite' : '确认覆盖恢复'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-red-500/25 bg-red-500/6 px-4 py-3">
              <div>
                <div className="font-semibold text-red-600 dark:text-red-400">
                  清空未收藏的剪贴板历史
                </div>
                <div className="text-[11px] text-red-500/80">
                  同时清理对应未收藏的磁盘缓存图片，不影响固定看板内容
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!confirmClearUnpinned) {
                    setConfirmClearUnpinned(true);
                    window.setTimeout(() => setConfirmClearUnpinned(false), 3500);
                    return;
                  }
                  setConfirmClearUnpinned(false);
                  await clearUnpinned();
                  setStatusMsg({ type: 'ok', text: '已清空未收藏的历史记录' });
                }}
                className={[
                  'flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-white transition-colors',
                  confirmClearUnpinned
                    ? 'bg-red-600 ring-2 ring-red-400/50 hover:bg-red-700'
                    : 'bg-red-500 hover:bg-red-600',
                ].join(' ')}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {confirmClearUnpinned ? '再次点击确认清空' : '立即清空'}
              </button>
            </div>
          </div>
        )}

        {tab === 'stats' && (
          <div className="space-y-3">
            <div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                剪贴板使用统计
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                统计仅基于本地 SQLite 历史记录实时汇总，完全离线不上传。
              </div>
            </div>
            <StatsContent active={tab === 'stats'} />
          </div>
        )}

        {tab === 'guide' && (
          <UserGuidePanel
            language={draft.language}
            settings={draft}
            noviceMode={draft.noviceMode !== false}
            updateNotifyEnabled={draft.updateNotifyEnabled !== false}
            onToggleUpdateNotify={() => {
              const next = !(draft.updateNotifyEnabled !== false);
              void persist(
                { ...draft, updateNotifyEnabled: next },
                next ? '已开启新版本更新提醒' : '已关闭新版本更新提醒'
              );
            }}
            onToggleNoviceMode={() =>
              void persist(
                { ...draft, noviceMode: !(draft.noviceMode !== false) },
                draft.noviceMode !== false
                  ? '已关闭新手提示模式（极简图标模式）'
                  : '已开启新手提示模式'
              )
            }
            onReplayOnboarding={() => {
              void openOnboardingWindow();
            }}
          />
        )}
        </main>
      </div>
    </div>
  );
};
