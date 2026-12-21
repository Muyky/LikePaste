import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  Command,
  Eye,
  Image as ImageIcon,
  Layers,
  Pin,
  ScanText,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  closeOnboardingWindow,
  confirmWindowDestroy,
  getSettings,
  notifyWindowReady,
  revealMainShelf,
  saveSettings,
  subscribeSettingsUpdated,
} from '../lib/api';
import { DEFAULT_APP_SETTINGS } from '../lib/defaultSettings';
import { FULL_FEATURE_PRESET, MINIMAL_FEATURE_PRESET } from '../lib/featureFlags';
import { useTheme } from '../hooks/useTheme';
import { LayoutMiniPreview } from './LayoutSwitcherMenu';
import appIcon from '../assets/app-icon.png';
import type { AppSettings, CardSurfaceStyle, LayoutMode, ThemeMode } from '../types';

const TOTAL_STEPS = 6;

export const OnboardingWindow: React.FC = () => {
  const [draft, setDraft] = useState<AppSettings>(() => ({ ...DEFAULT_APP_SETTINGS }));
  const [step, setStep] = useState(0);
  const [preset, setPreset] = useState<'minimal' | 'full'>('minimal');
  const [copiedMd, setCopiedMd] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [demoSeed, setDemoSeed] = useState(() => Math.floor(1000 + Math.random() * 9000));

  useTheme(draft.theme);

  useEffect(() => {
    document.documentElement.dataset.cardSurface = draft.cardSurfaceStyle || 'solid';
  }, [draft.cardSurfaceStyle]);

  useEffect(() => {
    let cancelled = false;
    let unSettings: (() => void) | undefined;
    let unFlush: (() => void) | undefined;

    void (async () => {
      const s = await getSettings();
      if (cancelled) return;
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = s.theme === 'dark' || (s.theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.dataset.cardSurface = s.cardSurfaceStyle || 'solid';
      setDraft(s);

      const [fSettings, fFlush] = await Promise.all([
        subscribeSettingsUpdated((next) => {
          if (!cancelled) setDraft(next);
        }),
        import('@tauri-apps/api/event')
          .then(({ listen }) =>
            listen('flush-and-destroy', () => {
              void confirmWindowDestroy('onboarding');
            })
          )
          .catch(() => undefined),
      ]);

      if (cancelled) {
        fSettings();
        fFlush?.();
        return;
      }
      unSettings = fSettings;
      unFlush = fFlush;
      await notifyWindowReady('onboarding');
    })();

    return () => {
      cancelled = true;
      unSettings?.();
      unFlush?.();
    };
  }, []);

  const isEn = draft.language?.startsWith('en');
  const summonKey = draft.shortcut || 'Alt+V';

  const patchAndSave = (patch: Partial<AppSettings>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    void saveSettings(next);
  };

  const [saveError, setSaveError] = useState<string | null>(null);

  const handleFinish = async (markComplete = true) => {
    const next: AppSettings = {
      ...draft,
      onboardingCompleted: markComplete ? true : draft.onboardingCompleted,
    };
    try {
      await saveSettings(next);
      setSaveError(null);
    } catch {
      if (markComplete) {
        setSaveError(isEn ? 'Failed to save settings — please retry' : '保存设置失败，请重试');
        return;
      }
    }
    await closeOnboardingWindow();
    void revealMainShelf();
  };

  const stepTitles = isEn
    ? [
        'Language / 语言',
        'I. Layout & Appearance',
        'II. Core Features & QuickLook Demo',
        'III. Quick Capsule & Overlays',
        'IV. Advanced Modules & Shortcuts',
        'V. Updates & Startup',
      ]
    : [
        '选择语言 / Language',
        'I. 形态与外观样式',
        'II. 核心功能与空格预览演示',
        'III. 快捷提示胶囊 / 浮窗设置',
        'IV. 高级功能与快捷键',
        'V. 更新提醒与开机自启',
      ];

  const layoutOptions: { id: LayoutMode; label: string }[] = [
    { id: 'bottom', label: isEn ? 'Bottom Bar' : '底部横栏' },
    { id: 'top', label: isEn ? 'Top Bar' : '顶部横栏' },
    { id: 'side-right', label: isEn ? 'Right Drawer' : '右侧抽屉' },
    { id: 'side-left', label: isEn ? 'Left Drawer' : '左侧抽屉' },
    { id: 'center-spotlight', label: isEn ? 'Spotlight' : '居中双栏' },
    { id: 'cursor-popover', label: isEn ? 'Near Cursor' : '鼠标就近' },
  ];

  const themeOptions: { id: ThemeMode; label: string }[] = [
    { id: 'system', label: isEn ? 'System' : '跟随系统' },
    { id: 'light', label: isEn ? 'Light' : '浅色' },
    { id: 'dark', label: isEn ? 'Dark' : '暗黑' },
  ];

  const surfaceOptions: { id: CardSurfaceStyle; label: string }[] = [
    { id: 'solid', label: isEn ? 'Solid' : '实色清晰' },
    { id: 'glass', label: isEn ? 'Glass' : '轻盈毛玻璃' },
    { id: 'frost', label: isEn ? 'Frost' : '深度磨砂' },
  ];

  return (
    <div
      className="card-surface-glass flex h-screen w-screen select-none flex-col overflow-hidden rounded-[8px] border text-slate-800 dark:text-slate-100"
      style={{ backgroundColor: 'var(--ql-bg)', borderColor: 'var(--ql-border)' }}
    >
      {/* Draggable Header */}
      <header
        data-tauri-drag-region
        className="flex h-[54px] shrink-0 cursor-move items-center justify-between border-b border-slate-900/8 px-5 dark:border-white/8"
      >
        <div className="pointer-events-none flex items-center gap-2.5">
          <img
            src={appIcon}
            alt="LikePaste"
            className="h-7 w-7 shrink-0 rounded-lg object-contain shadow-xs"
          />
          <div>
            <div className="flex items-center gap-2 text-[13.5px] font-bold tracking-tight">
              <span>{isEn ? 'Welcome to LikePaste' : '欢迎使用 LikePaste'}</span>
              <span className="rounded-full bg-slate-900/6 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-400">
                {step + 1} / {TOTAL_STEPS}
              </span>
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
              {stepTitles[step]}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="mr-1 inline-flex rounded-lg bg-slate-900/[0.055] p-0.5 dark:bg-white/[0.08]">
            {(
              [
                { id: 'zh-CN', label: '中文' },
                { id: 'en-US', label: 'EN' },
              ] as const
            ).map((lang) => {
              const active = (lang.id === 'en-US') === Boolean(isEn);
              return (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => patchAndSave({ language: lang.id })}
                  className={[
                    'rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-all',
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
          <button
            type="button"
            onClick={() => void handleFinish(true)}
            className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            {isEn ? 'Skip' : '跳过'}
          </button>
          <button
            type="button"
            onClick={() => void handleFinish(true)}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Body */}
      <main className="flex-1 overflow-y-auto px-6 py-5 text-xs">
        {step === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-6 py-4">
            <div className="text-center">
              <h2 className="text-[18px] font-bold tracking-tight text-slate-900 dark:text-white">
                选择你的界面语言 / Choose Your Language
              </h2>
              <p className="mt-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                后续随时可在「设置 → 常规」中切换 · You can change this anytime in Settings
              </p>
            </div>
            <div className="grid w-full max-w-[460px] grid-cols-2 gap-3.5">
              {(
                [
                  {
                    id: 'zh-CN' as const,
                    badge: '中文',
                    title: '简体中文',
                    desc: '全部界面、引导与快捷键提示使用简体中文',
                  },
                  {
                    id: 'en-US' as const,
                    badge: 'EN',
                    title: 'English',
                    desc: 'Use English for all panels, guides, and shortcuts',
                  },
                ]
              ).map((opt) => {
                const active = (opt.id === 'en-US') === Boolean(isEn);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patchAndSave({ language: opt.id })}
                    className={[
                      'relative flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition-all',
                      active
                        ? 'border-blue-500 bg-blue-500/10 shadow-xs dark:border-blue-400 dark:bg-blue-500/15'
                        : 'border-slate-900/10 bg-white/70 hover:border-slate-900/20 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/20',
                    ].join(' ')}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={[
                          'rounded-md px-2 py-0.5 text-[11px] font-bold',
                          active
                            ? 'bg-blue-500 text-white'
                            : 'bg-slate-900/6 text-slate-600 dark:bg-white/10 dark:text-slate-300',
                        ].join(' ')}
                      >
                        {opt.badge}
                      </span>
                      {active && (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-white">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                      {opt.title}
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-500/25 bg-blue-500/[0.06] px-4 py-2.5 dark:border-blue-400/25 dark:bg-blue-500/[0.10]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold text-slate-900 dark:text-white">
                  <span>{isEn ? 'Press' : '随时按'}</span>
                  <kbd className="rounded-md border border-blue-500/35 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-blue-600 shadow-xs dark:bg-zinc-900 dark:text-blue-300">
                    {summonKey}
                  </kbd>
                  <span>{isEn ? 'to open or hide LikePaste' : '呼出 / 隐藏主面板'}</span>
                </div>
                <div className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Remember this hotkey first, then pick your preferred layout and surface.'
                    : '先记住这个快捷键，再挑选顺手的形态与质感。'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {layoutOptions.map((opt) => {
                const active = draft.layoutMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patchAndSave({ layoutMode: opt.id })}
                    className={[
                      'flex flex-col items-center gap-2 rounded-xl border p-3 transition-all',
                      active
                        ? 'border-blue-500 bg-blue-500/10 text-blue-600 shadow-xs dark:text-blue-400'
                        : 'border-slate-900/10 bg-white/60 text-slate-700 hover:border-slate-900/20 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200',
                    ].join(' ')}
                  >
                    <LayoutMiniPreview mode={opt.id} active={active} />
                    <span className="text-[11.5px] font-semibold">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="divide-y divide-slate-900/6 overflow-hidden rounded-xl border border-slate-900/8 bg-white/70 dark:divide-white/8 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="text-[12px] font-medium">
                  {isEn ? 'Appearance Theme' : '外观主题'}
                </span>
                <div className="inline-flex rounded-lg bg-slate-900/[0.055] p-0.5 dark:bg-white/[0.08]">
                  {themeOptions.map((opt) => {
                    const active = draft.theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchAndSave({ theme: opt.id })}
                        className={[
                          'rounded-md px-3 py-1 text-[11px] font-medium transition-all',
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

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="text-[12px] font-medium">
                  {isEn ? 'Card Surface' : '卡片质感'}
                </span>
                <div className="inline-flex rounded-lg bg-slate-900/[0.055] p-0.5 dark:bg-white/[0.08]">
                  {surfaceOptions.map((opt) => {
                    const active = (draft.cardSurfaceStyle || 'solid') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchAndSave({ cardSurfaceStyle: opt.id })}
                        className={[
                          'rounded-md px-3 py-1 text-[11px] font-medium transition-all',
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
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              {[
                {
                  Icon: Layers,
                  color: 'text-blue-500 bg-blue-500/12',
                  title: isEn ? 'Visual Card Stream' : '多形态卡片流',
                  desc: isEn
                    ? 'Color-coded by app or type. Press Ctrl+L to cycle 6 layouts.'
                    : '按来源应用/类型自动配色，Ctrl+L 秒切 6 种形态。',
                },
                {
                  Icon: Pin,
                  color: 'text-emerald-500 bg-emerald-500/12',
                  title: isEn ? 'Pins & Edge Strips' : '贴图 / 胶囊 / 边条',
                  desc: isEn
                    ? 'Pin screenshots on desktop or tuck into 18px auto-peeking edge strips.'
                    : '卡片可钉桌面置顶对照，或折叠成胶囊与贴边微条。',
                },
                {
                  Icon: ScanText,
                  color: 'text-violet-500 bg-violet-500/12',
                  title: isEn ? 'Offline Live Text OCR' : '离线双语 OCR 选字',
                  desc: isEn
                    ? 'Built-in Windows.Media.Ocr lets you search and copy image text offline.'
                    : '免下载模型，直接搜索截图内文字并在预览窗划选。',
                },
              ].map(({ Icon, color, title, desc }) => (
                <div
                  key={title}
                  className="rounded-xl border border-slate-900/8 bg-white/70 p-3 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className={`mb-2 flex h-7 w-7 items-center justify-center rounded-lg ${color}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="text-[12px] font-semibold text-slate-800 dark:text-slate-100">
                    {title}
                  </div>
                  <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {desc}
                  </p>
                </div>
              ))}
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-900/8 bg-white/70 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
                <div className="flex items-center gap-2 text-[12px] font-semibold">
                  <Eye className="h-4 w-4 text-blue-500" />
                  <span>{isEn ? 'Copy Sample & Try QuickLook' : '实操体验：复制示例并预览'}</span>
                  {copiedMd && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <Check className="h-2.5 w-2.5" />
                      {isEn ? 'Copied!' : '已复制'}
                    </span>
                  )}
                </div>
                <span className="text-[10.5px] text-slate-400">
                  {isEn ? 'Selectable sample only' : '仅下方区域可选中复制'}
                </span>
              </div>
              <div className="px-4 pb-3">
                <div
                  onCopy={() => setCopiedMd(true)}
                  className="cursor-text select-text rounded-lg border border-blue-500/25 bg-blue-500/[0.04] px-3 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-slate-700 dark:border-blue-400/25 dark:bg-blue-500/[0.07] dark:text-slate-200"
                >
                  {isEn
                    ? '# LikePaste Quick Demo\n- Press Alt+V to open your clipboard\n- Select this card and press Space to preview Markdown'
                    : '# LikePaste 快速体验\n- 按 Alt+V 呼出剪贴板面板\n- 选中本卡片按 Space 预览 Markdown 渲染'}
                </div>
                <div className="mt-2 space-y-1 text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                  <div>
                    {isEn
                      ? `1. Press Ctrl+C above, then press ${summonKey} and Space to preview Markdown.`
                      : `1. 选中上方按 Ctrl+C 复制，按 ${summonKey} 呼出面板并按 Space 预览 Markdown。`}
                  </div>
                  <div>
                    {isEn
                      ? '2. Hold Ctrl and drag a card out (or right-click → Pin) to turn it into a Desktop Note, Capsule, or 18px Edge Strip.'
                      : '2. 按住 Ctrl 拖出卡片（或右键「钉到桌面」），可转为桌面便签、悬浮胶囊或 18px 贴边微条。'}
                  </div>
                  <div>
                    {isEn
                      ? '3. In desktop pinned modes, holding Ctrl while dragging also drags it out as a real file.'
                      : '3. 在桌面贴图/胶囊形态下按住 Ctrl 拖动，可直接作为文件拖入其他软件。'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Quick floating helpers are enabled by default for instant actions without stealing focus.'
                : '快捷浮窗与提示胶囊已默认开启，复制后可在角落一键处理且不抢焦点。'}
            </p>
            <div className="divide-y divide-slate-900/6 overflow-hidden rounded-xl border border-slate-900/8 bg-white/70 dark:divide-white/8 dark:border-white/10 dark:bg-white/[0.03]">
              {[
                {
                  key: 'smartActionEnabled' as const,
                  Icon: Sparkles,
                  iconCls: 'bg-indigo-500/12 text-indigo-500',
                  title: isEn ? 'Smart Action Capsule' : '动态动作胶囊（Smart Action）',
                  desc: isEn
                    ? 'Copy a URL, DOI, timestamp, or JSON to open/clean/format in one click.'
                    : '复制链接、DOI、时间戳或 JSON 时，在角落弹出轻量单行胶囊。',
                  val: draft.smartActionEnabled !== false,
                },
                {
                  key: 'imageQuickAccessEnabled' as const,
                  Icon: ImageIcon,
                  iconCls: 'bg-sky-500/12 text-sky-500',
                  title: isEn ? 'Image Quick-Access Overlay' : '快捷图片浮窗（Image Quick-Access）',
                  desc: isEn
                    ? 'After taking a screenshot or copying one image, quickly pin, capsule, or save it.'
                    : '截图或复制单张图片后，提供一键贴图、胶囊与下载圆钮。',
                  val: draft.imageQuickAccessEnabled !== false,
                },
                {
                  key: 'copyToastEnabled' as const,
                  Icon: Bell,
                  iconCls: 'bg-emerald-500/12 text-emerald-500',
                  title: isEn ? 'Copy Toast Notification' : '复制轻提示（Toast）',
                  desc: isEn
                    ? 'Subtle feedback pill confirming clipboard capture.'
                    : '复制文本后显示极简完成反馈提示。',
                  val: draft.copyToastEnabled !== false,
                },
              ].map(({ key, Icon, iconCls, title, desc, val }) => (
                <div key={key} className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconCls}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                        {title}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        {desc}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={val}
                    onClick={() => patchAndSave({ [key]: !val })}
                    className={[
                      'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                      val ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                    ].join(' ')}
                  >
                    <span
                      className={[
                        'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                        val ? 'translate-x-4.5' : 'translate-x-0.5',
                      ].join(' ')}
                    />
                  </button>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04] px-4 py-2.5 dark:border-indigo-400/25 dark:bg-indigo-500/[0.07]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                  {isEn
                    ? `Press ${summonKey} to hide the main panel first, then copy this link:`
                    : `先按 ${summonKey} 隐藏主面板，再复制下方链接体验角落胶囊：`}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {copiedUrl && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <Check className="h-2.5 w-2.5" />
                      {isEn ? 'Copied!' : '已触发'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDemoSeed(Math.floor(1000 + Math.random() * 9000));
                      setCopiedUrl(false);
                    }}
                    className="rounded-md border border-indigo-500/25 bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 hover:bg-indigo-500 hover:text-white dark:border-indigo-400/25 dark:bg-zinc-900/70 dark:text-indigo-300"
                  >
                    {isEn ? 'New Link' : '换一条'}
                  </button>
                </div>
              </div>
              <div
                onCopy={() => setCopiedUrl(true)}
                className="mt-1.5 cursor-text select-text truncate rounded-lg border border-indigo-500/20 bg-white/80 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 dark:border-white/10 dark:bg-zinc-900/70 dark:text-slate-200"
              >
                {`https://github.com/Muyky/LikePaste?utm_source=demo_${demoSeed}`}
              </div>
              <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Tip: Repeatedly copying the exact same link skips the popup — click "New Link" or delete the old entry to replay.'
                  : '提示：多次复制同一链接可能不重复触发，点「换一条」或删除原有记录即可再次体验。'}
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setPreset('minimal');
                  patchAndSave(MINIMAL_FEATURE_PRESET);
                }}
                className={[
                  'rounded-xl border p-3 text-left transition-all',
                  preset === 'minimal'
                    ? 'border-blue-500 bg-blue-500/10'
                    : 'border-slate-900/10 bg-white/60 dark:border-white/10 dark:bg-white/[0.03]',
                ].join(' ')}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold">
                    {isEn ? 'Lightweight (Recommended)' : '轻量精简（推荐）'}
                  </span>
                  <Zap className="h-3.5 w-3.5 text-blue-500" />
                </div>
                <p className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Core clipboard, OCR, pins, capsule & image overlay.'
                    : '核心剪贴板、OCR、贴图与快捷浮窗，极致轻快。'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPreset('full');
                  patchAndSave(FULL_FEATURE_PRESET);
                }}
                className={[
                  'rounded-xl border p-3 text-left transition-all',
                  preset === 'full'
                    ? 'border-blue-500 bg-blue-500/10'
                    : 'border-slate-900/10 bg-white/60 dark:border-white/10 dark:bg-white/[0.03]',
                ].join(' ')}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold">
                    {isEn ? 'Full Workspace' : '完整工作台'}
                  </span>
                  <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                </div>
                <p className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Also enables Image Studio, Paste Stack, Scratchpad & Rules.'
                    : '同时开启图片编辑、粘贴栈、收集箱与智能规则。'}
                </p>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { key: 'imageEditorEnabled' as const, label: isEn ? 'Image Editor' : '图片标注与编辑' },
                { key: 'pasteStackEnabled' as const, label: isEn ? 'Paste Stack' : '连续粘贴栈' },
                { key: 'scratchpadEnabled' as const, label: isEn ? 'Scratchpad' : '临时收集箱' },
                { key: 'smartRulesEnabled' as const, label: isEn ? 'Smart Rules' : '智能规则自动化' },
              ].map((m) => {
                const on = draft[m.key] === true;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => patchAndSave({ [m.key]: !on })}
                    className="flex items-center justify-between rounded-xl border border-slate-900/8 bg-white/70 px-3 py-2 text-[11.5px] font-medium dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <span>{m.label}</span>
                    <span
                      className={[
                        'inline-flex h-4 w-4 items-center justify-center rounded-full border text-[10px]',
                        on
                          ? 'border-blue-500 bg-blue-500 text-white'
                          : 'border-slate-300 dark:border-white/25',
                      ].join(' ')}
                    >
                      {on && <Check className="h-2.5 w-2.5" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-4 gap-2">
              {[
                { k: summonKey, d: isEn ? 'Summon' : '呼出面板' },
                { k: 'Enter', d: isEn ? 'Paste' : '直接粘贴' },
                { k: 'Space', d: isEn ? 'Preview' : '空格预览' },
                { k: 'Ctrl+/', d: isEn ? 'Cheatsheet' : '快捷键速查' },
              ].map((it) => (
                <div
                  key={it.k}
                  className="flex flex-col items-center rounded-xl border border-slate-900/8 bg-white/60 px-2 py-2 text-center dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <kbd className="rounded border border-slate-900/15 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-white/15 dark:bg-zinc-800 dark:text-slate-200">
                    {it.k}
                  </kbd>
                  <span className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{it.d}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <div className="divide-y divide-slate-900/6 overflow-hidden rounded-xl border border-slate-900/8 bg-white/70 dark:divide-white/8 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-500">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium">
                      {isEn ? 'Update Notifications' : '新版本更新提醒'}
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {isEn
                        ? 'Silently check GitHub Releases at most once a day (no auto-download).'
                        : '每日最多静默检查一次，仅顶部轻提示，不自动后台下载。'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.updateNotifyEnabled !== false}
                  onClick={() =>
                    patchAndSave({ updateNotifyEnabled: !(draft.updateNotifyEnabled !== false) })
                  }
                  className={[
                    'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                    draft.updateNotifyEnabled !== false ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                      draft.updateNotifyEnabled !== false ? 'translate-x-4.5' : 'translate-x-0.5',
                    ].join(' ')}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
                    <Command className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium">
                      {isEn ? 'Launch at Windows Startup' : '开机自动静默启动'}
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {isEn
                        ? `Stay ready in the tray so ${summonKey} works immediately.`
                        : `登录后在托盘后台静默驻留，随时按 ${summonKey} 呼出。`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.launchAtStartup}
                  onClick={() => patchAndSave({ launchAtStartup: !draft.launchAtStartup })}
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
            </div>

            <div className="flex items-center gap-2.5 rounded-xl border border-teal-500/20 bg-teal-500/[0.06] px-4 py-3 text-[11px] text-slate-600 dark:border-teal-400/20 dark:text-slate-300">
              <ShieldCheck className="h-4 w-4 shrink-0 text-teal-500" />
              <span>
                {isEn
                  ? 'All history, images, and settings stay 100% local in SQLite & settings.json. Zero cloud uploads.'
                  : '所有剪贴板历史、图片与设置均 100% 保存在本地 SQLite 与 settings.json 中，无云端上传。'}
              </span>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="flex h-13 shrink-0 items-center justify-between border-t border-slate-900/8 px-5 dark:border-white/8">
        <div className="flex items-center gap-1.5">
          {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStep(idx)}
              className={[
                'h-1.5 rounded-full transition-all',
                step === idx ? 'w-5 bg-blue-500' : 'w-1.5 bg-slate-300 hover:bg-slate-400 dark:bg-zinc-700',
              ].join(' ')}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          {saveError && (
            <span className="text-[11px] font-medium text-red-500">{saveError}</span>
          )}
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11.5px] font-medium text-slate-600 transition-colors hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {isEn ? 'Back' : '上一步'}
            </button>
          )}
          {step < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-500 px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-600"
            >
              {isEn ? 'Next' : '下一步'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleFinish(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-500 px-4 py-1.5 text-[11.5px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-600"
            >
              <Check className="h-3.5 w-3.5" />
              {isEn ? 'Start Using LikePaste' : '开始使用 LikePaste'}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};
