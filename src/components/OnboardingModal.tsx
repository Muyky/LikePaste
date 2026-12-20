import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Command,
  Eye,
  Layers,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { FULL_FEATURE_PRESET, MINIMAL_FEATURE_PRESET } from '../lib/featureFlags';
import type { AppSettings, CardSurfaceStyle, LayoutMode } from '../types';

interface OnboardingModalProps {
  open: boolean;
  settings: AppSettings;
  onPreviewLayout: (mode: LayoutMode) => void;
  onPreviewSurface?: (style: CardSurfaceStyle) => void;
  onComplete: (patch: Partial<AppSettings>) => void;
}

const LAYOUT_ORDER: LayoutMode[] = [
  'bottom',
  'top',
  'side-right',
  'side-left',
  'center-spotlight',
  'cursor-popover',
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  settings,
  onPreviewLayout,
  onPreviewSurface,
  onComplete,
}) => {
  const [step, setStep] = useState(0);
  const [launchAtStartup, setLaunchAtStartup] = useState(settings.launchAtStartup);
  const [surface, setSurface] = useState<CardSurfaceStyle>(settings.cardSurfaceStyle || 'solid');
  const [preset, setPreset] = useState<'minimal' | 'full'>('minimal');
  const [triedLayout, setTriedLayout] = useState(false);
  const [triedPreview, setTriedPreview] = useState(false);
  const [previewSampleOpen, setPreviewSampleOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setStep(0);
      setLaunchAtStartup(settings.launchAtStartup);
      setSurface(settings.cardSurfaceStyle || 'solid');
      setTriedLayout(false);
      setTriedPreview(false);
      setPreviewSampleOpen(false);
    }
  }, [open, settings.launchAtStartup, settings.cardSurfaceStyle]);

  useEffect(() => {
    if (!open || step !== 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        e.stopPropagation();
        setTriedPreview(true);
        setPreviewSampleOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        e.stopPropagation();
        const curIdx = LAYOUT_ORDER.indexOf(settings.layoutMode);
        const nextMode = LAYOUT_ORDER[(curIdx + 1) % LAYOUT_ORDER.length];
        setTriedLayout(true);
        onPreviewLayout(nextMode);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, step, settings.layoutMode, onPreviewLayout]);

  if (!open) return null;

  const isEn = settings.language?.startsWith('en');
  const summonKey = settings.shortcut || 'Alt+V';

  const layoutChoices: { id: LayoutMode; label: string }[] = [
    { id: 'bottom', label: isEn ? 'Bottom Bar' : '底部横栏' },
    { id: 'top', label: isEn ? 'Top Bar' : '顶部横栏' },
    { id: 'side-right', label: isEn ? 'Right Drawer' : '右侧抽屉' },
    { id: 'side-left', label: isEn ? 'Left Drawer' : '左侧抽屉' },
    { id: 'center-spotlight', label: isEn ? 'Spotlight' : '居中双栏' },
    { id: 'cursor-popover', label: isEn ? 'Near Cursor' : '鼠标就近' },
  ];

  const surfaceChoices: { id: CardSurfaceStyle; label: string }[] = [
    { id: 'solid', label: isEn ? 'Solid Clear' : '实色清晰' },
    { id: 'glass', label: isEn ? 'Light Glass' : '轻盈毛玻璃' },
    { id: 'frost', label: isEn ? 'Deep Frost' : '深度磨砂' },
  ];

  const handleCycleLayout = () => {
    const curIdx = LAYOUT_ORDER.indexOf(settings.layoutMode);
    const nextMode = LAYOUT_ORDER[(curIdx + 1) % LAYOUT_ORDER.length];
    setTriedLayout(true);
    onPreviewLayout(nextMode);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/42 p-3 backdrop-blur-[3px]">
      <div className="flex max-h-[calc(100vh-24px)] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/95">
        {/* Top Bar */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-900/8 px-4 py-2.5 dark:border-white/10">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-500 text-white shadow-xs">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100">
              {isEn ? 'Welcome to LikePaste' : '欢迎使用 LikePaste'}
            </span>
            <span className="rounded-full bg-slate-900/6 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-400">
              {step + 1} / 3
            </span>
          </div>
          <button
            type="button"
            onClick={() => onComplete({ onboardingCompleted: true })}
            className="rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
          >
            {isEn ? 'Skip' : '跳过'}
          </button>
        </div>

        {/* Step Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5">
          {step === 0 && (
            <div className="space-y-3.5">
              <div>
                <div className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-100">
                  {isEn ? 'Pick Your Layout & Surface (Live Preview)' : '选布局与卡片质感（即时预览）'}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Click any option below to preview it immediately on the panel behind.'
                    : '点击下方任意选项即可实时切换，随时可在「设置」里调整。'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {layoutChoices.map((opt) => {
                  const active = settings.layoutMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onPreviewLayout(opt.id)}
                      className={[
                        'flex items-center justify-between rounded-xl border px-3 py-2 text-left text-[11.5px] font-medium transition-all',
                        active
                          ? 'border-blue-500 bg-blue-500/10 text-blue-600 shadow-xs dark:text-blue-400'
                          : 'border-slate-900/10 bg-slate-900/[0.02] text-slate-700 hover:border-slate-900/20 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200',
                      ].join(' ')}
                    >
                      <span className="truncate">{opt.label}</span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-900/8 bg-slate-900/[0.02] px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="text-[11.5px] font-medium text-slate-700 dark:text-slate-200">
                  {isEn ? 'Card Surface' : '卡片质感'}
                </div>
                <div className="inline-flex rounded-lg bg-slate-900/[0.06] p-0.5 dark:bg-white/[0.08]">
                  {surfaceChoices.map((opt) => {
                    const active = surface === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSurface(opt.id);
                          onPreviewSurface?.(opt.id);
                        }}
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
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3.5">
              <div>
                <div className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-100">
                  {isEn ? 'Quick Try-Out & Module Preset' : '轻互动体验 & 功能预设'}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Try two everyday gestures (optional), then pick your preferred startup footprint.'
                    : '可选试一下两个高频手势，然后选择默认开启的功能范围。'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCycleLayout}
                  className={[
                    'flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all',
                    triedLayout
                      ? 'border-emerald-500/40 bg-emerald-500/[0.08] text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-900/10 bg-slate-900/[0.02] text-slate-700 hover:border-blue-500/40 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200',
                  ].join(' ')}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="truncate text-[11.5px] font-semibold">
                        {isEn ? 'Try switching layout' : '试切一次布局'}
                      </div>
                      <div className="font-mono text-[10px] opacity-70">Ctrl + L</div>
                    </div>
                  </div>
                  {triedLayout && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTriedPreview(true);
                    setPreviewSampleOpen((v) => !v);
                  }}
                  className={[
                    'flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all',
                    triedPreview
                      ? 'border-emerald-500/40 bg-emerald-500/[0.08] text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-900/10 bg-slate-900/[0.02] text-slate-700 hover:border-blue-500/40 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200',
                  ].join(' ')}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="truncate text-[11.5px] font-semibold">
                        {isEn ? 'Try QuickLook preview' : '试看空格预览'}
                      </div>
                      <div className="font-mono text-[10px] opacity-70">Space</div>
                    </div>
                  </div>
                  {triedPreview && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              </div>

              {previewSampleOpen && (
                <div className="rounded-xl border border-blue-500/25 bg-blue-500/[0.05] px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                  <div className="mb-1 flex items-center justify-between text-[10px] text-blue-600 dark:text-blue-400">
                    <span>{isEn ? 'Sample QuickLook Preview' : '空格预览示例'}</span>
                    <button
                      type="button"
                      onClick={() => setPreviewSampleOpen(false)}
                      className="underline opacity-80 hover:opacity-100"
                    >
                      {isEn ? 'Close' : '收起'}
                    </button>
                  </div>
                  <div># LikePaste · Paste the way you like.</div>
                  <div className="opacity-70">{isEn ? 'Press Space on any card to zoom, edit, or extract text offline.' : '选中任意卡片按 Space 即可放大看图、编辑或离线提字。'}</div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPreset('minimal')}
                  className={[
                    'rounded-xl border p-2.5 text-left transition-all',
                    preset === 'minimal'
                      ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/25'
                      : 'border-slate-900/10 bg-slate-900/[0.02] dark:border-white/10 dark:bg-white/[0.03]',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-semibold text-slate-800 dark:text-slate-100">
                      {isEn ? 'Minimal (Recommended)' : '轻量精简（推荐）'}
                    </span>
                    <Zap className={`h-3.5 w-3.5 ${preset === 'minimal' ? 'text-blue-500' : 'text-slate-400'}`} />
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                    {isEn ? 'Core clipboard + offline OCR, lowest RAM.' : '仅开启核心剪贴板与离线 OCR，极致低内存。'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setPreset('full')}
                  className={[
                    'rounded-xl border p-2.5 text-left transition-all',
                    preset === 'full'
                      ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/25'
                      : 'border-slate-900/10 bg-slate-900/[0.02] dark:border-white/10 dark:bg-white/[0.03]',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-semibold text-slate-800 dark:text-slate-100">
                      {isEn ? 'Full Workspace' : '完整工作台'}
                    </span>
                    <Sparkles className={`h-3.5 w-3.5 ${preset === 'full' ? 'text-blue-500' : 'text-slate-400'}`} />
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                    {isEn ? 'Enables stack, scratchpad, image editor & rules.' : '开启粘贴栈、收集箱、图片编辑与智能规则。'}
                  </p>
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { k: summonKey, d: isEn ? 'Summon' : '呼出面板' },
                  { k: 'Enter', d: isEn ? 'Paste' : '直接粘贴' },
                  { k: 'Space', d: isEn ? 'Preview' : '大图预览' },
                  { k: 'Ctrl+/', d: isEn ? 'Shortcuts' : '快捷键速查' },
                ].map((it) => (
                  <div
                    key={it.k}
                    className="flex flex-col items-center rounded-xl border border-slate-900/8 bg-slate-900/[0.02] px-2 py-2 text-center dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <kbd className="rounded border border-slate-900/15 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-white/15 dark:bg-zinc-800 dark:text-slate-200">
                      {it.k}
                    </kbd>
                    <span className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{it.d}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-900/8 bg-slate-900/[0.02] p-3 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-800 dark:text-slate-100">
                    <Command className="h-3.5 w-3.5 text-blue-500" />
                    {isEn ? 'Launch LikePaste at Windows Startup' : '开机自动静默启动 LikePaste'}
                  </div>
                  <div className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                    {isEn
                      ? `Always ready in the tray via ${summonKey}`
                      : `登录后后台静默驻留，随时按 ${summonKey} 呼出`}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={launchAtStartup}
                  onClick={() => setLaunchAtStartup((v) => !v)}
                  className={[
                    'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                    launchAtStartup ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                      launchAtStartup ? 'translate-x-4.5' : 'translate-x-0.5',
                    ].join(' ')}
                  />
                </button>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-teal-500/20 bg-teal-500/[0.05] px-3 py-2 text-[10.5px] text-slate-600 dark:border-teal-400/20 dark:text-slate-300">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-teal-500" />
                <span>
                  {isEn
                    ? '100% local offline storage (SQLite & settings.json) — zero cloud uploads.'
                    : '100% 本地离线存储（SQLite 与 settings.json），无云端上传。'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex shrink-0 items-center justify-between border-t border-slate-900/8 px-4 py-2.5 dark:border-white/10">
          <div className="flex items-center gap-1.5">
            {[0, 1, 2].map((idx) => (
              <span
                key={idx}
                className={[
                  'h-1.5 rounded-full transition-all',
                  step === idx ? 'w-4 bg-blue-500' : 'w-1.5 bg-slate-300 dark:bg-zinc-700',
                ].join(' ')}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <ArrowLeft className="h-3 w-3" />
                {isEn ? 'Back' : '上一步'}
              </button>
            )}
            {step < 2 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(2, s + 1))}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-500 px-3 py-1 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-600"
              >
                {isEn ? 'Next' : '下一步'}
                <ArrowRight className="h-3 w-3" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const presetPatch =
                    preset === 'full' ? FULL_FEATURE_PRESET : MINIMAL_FEATURE_PRESET;
                  onComplete({
                    ...presetPatch,
                    cardSurfaceStyle: surface,
                    launchAtStartup,
                    onboardingCompleted: true,
                  });
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-500 px-3.5 py-1 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-blue-600"
              >
                <Check className="h-3 w-3" />
                {isEn ? 'Start Using LikePaste' : '开始使用 LikePaste'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
