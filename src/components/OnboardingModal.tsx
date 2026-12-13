import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Command,
  Keyboard,
  Layers,
  Pin,
  ScanText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { AppSettings, LayoutMode } from '../types';

interface OnboardingModalProps {
  open: boolean;
  settings: AppSettings;
  onPreviewLayout: (mode: LayoutMode) => void;
  onComplete: (patch: Partial<AppSettings>) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  settings,
  onPreviewLayout,
  onComplete,
}) => {
  const [step, setStep] = useState(0);
  const [launchAtStartup, setLaunchAtStartup] = useState(settings.launchAtStartup);

  useEffect(() => {
    if (open) {
      setStep(0);
      setLaunchAtStartup(settings.launchAtStartup);
    }
  }, [open, settings.launchAtStartup]);

  if (!open) return null;

  const isEn = settings.language?.startsWith('en');
  const summonKey = settings.shortcut || 'Alt+V';

  const layoutChoices: { id: LayoutMode; label: string; desc: string }[] = [
    {
      id: 'bottom',
      label: isEn ? 'Bottom Bar' : '底部横向流',
      desc: isEn ? 'Wide card shelf' : '大视野横向卡片',
    },
    {
      id: 'center-spotlight',
      label: isEn ? 'Center Spotlight' : '居中双栏聚焦',
      desc: isEn ? 'List + live preview' : '左列表右预览',
    },
    {
      id: 'side-right',
      label: isEn ? 'Right Drawer' : '右侧边抽屉',
      desc: isEn ? 'Full-height vertical' : '全高竖向对照',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 backdrop-blur-[2px]">
      <div className="flex max-h-[calc(100vh-16px)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white/96 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/96">
        {/* Top Progress & Skip */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-900/8 px-4 py-2 dark:border-white/10">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-500/12 text-blue-500">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {isEn ? 'Welcome to LikePaste' : '欢迎使用 LikePaste'}
            </span>
            <span className="rounded-full bg-slate-900/6 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-400">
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
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {step === 0 && (
            <div className="space-y-2.5">
              <div>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {isEn ? 'Summon Anytime & Pick Your Layout' : '随时呼出，选择你的顺手布局'}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {isEn ? (
                    <>
                      Press <kbd className="rounded border border-slate-900/15 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-white/15 dark:bg-zinc-800 dark:text-slate-200">{summonKey}</kbd> anywhere to open LikePaste, and press <kbd className="rounded border border-slate-900/15 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-white/15 dark:bg-zinc-800 dark:text-slate-200">Enter</kbd> to paste back instantly.
                    </>
                  ) : (
                    <>
                      随时按 <kbd className="rounded border border-slate-900/15 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-white/15 dark:bg-zinc-800 dark:text-slate-200">{summonKey}</kbd> 呼出面板，选中卡片按 <kbd className="rounded border border-slate-900/15 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-white/15 dark:bg-zinc-800 dark:text-slate-200">Enter</kbd> 立即粘贴回原窗口。
                    </>
                  )}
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
                        'flex flex-col items-start rounded-xl border p-2.5 text-left transition-all',
                        active
                          ? 'border-blue-500 bg-blue-500/8 ring-1 ring-blue-500/30'
                          : 'border-slate-900/10 bg-slate-900/[0.02] hover:border-slate-900/20 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/20',
                      ].join(' ')}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <Layers className={`h-3.5 w-3.5 ${active ? 'text-blue-500' : 'text-slate-400'}`} />
                        {active && <Check className="h-3 w-3 text-blue-500" />}
                      </div>
                      <div className="mt-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                        {opt.label}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                {isEn ? 'Three Everyday Superpowers' : '三大高频效率体验'}
              </div>
              <div className="space-y-1.5">
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-900/8 bg-slate-900/[0.02] p-2 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-500/12 text-blue-500">
                    <ScanText className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                      {isEn ? 'Space QuickLook & Offline Live Text' : 'Space 大窗预览 & 离线双语 OCR 选字'}
                    </div>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {isEn
                        ? 'Zoom images up to 800%, select text directly on screenshots, and search image text offline.'
                        : '按 Space 缩放看图、直接划选图中文字，并在搜索框秒搜截图内文字。'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-900/8 bg-slate-900/[0.02] p-2 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-500">
                    <Pin className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                      {isEn ? 'Desktop Pin Cards, Capsules & Edge Strips' : '全类型桌面便签、胶囊与 18px 边条'}
                    </div>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {isEn
                        ? 'Right-click any card to pin to desktop or dock near screen edges as an auto-peeking strip.'
                        : '右键可将任意卡片钉到桌面或转为胶囊，拖至屏幕边缘自动吸附隐藏。'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-900/8 bg-slate-900/[0.02] p-2 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-violet-500/12 text-violet-500">
                    <Keyboard className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                      {isEn ? 'Press Ctrl+/ Anytime for Shortcut Cheatsheet' : '随时按 Ctrl+/ 查看一页式快捷键速查卡'}
                    </div>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {isEn
                        ? 'View all keyboard shortcuts, mouse gestures, and your custom hotkeys in one glance.'
                        : '一页汇总全键盘操作、鼠标手势与你的自定义快捷键。'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-2.5">
              <div className="flex items-start gap-2.5 rounded-xl border border-teal-500/20 bg-teal-500/[0.06] p-3 dark:border-teal-400/20">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-500" />
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {isEn ? '100% Local-First & Private' : '100% 本地离线存储 · 零云端上传'}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {isEn
                      ? 'All clipboard history, images, OCR indexes, and settings stay strictly on your PC in SQLite & settings.json.'
                      : '所有剪贴板历史、图片、OCR 索引与偏好设置均只保存在本地 SQLite 与 settings.json 中，升级覆盖不丢失任何数据。'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-900/8 bg-slate-900/[0.02] p-3 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-800 dark:text-slate-100">
                    <Command className="h-3.5 w-3.5 text-blue-500" />
                    {isEn ? 'Launch LikePaste at Windows Startup' : '开机自动静默启动 LikePaste'}
                  </div>
                  <div className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'Recommended so your clipboard history is always ready via ' + summonKey
                      : `推荐开启，登录后后台静默驻留，随时按 ${summonKey} 呼出`}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={launchAtStartup}
                  onClick={() => setLaunchAtStartup((v) => !v)}
                  className={[
                    'relative h-5.5 w-10 shrink-0 rounded-full transition-colors',
                    launchAtStartup ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'block h-4.5 w-4.5 rounded-full bg-white shadow transition-transform',
                      launchAtStartup ? 'translate-x-5' : 'translate-x-0.5',
                    ].join(' ')}
                  />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex shrink-0 items-center justify-between border-t border-slate-900/8 px-4 py-2 dark:border-white/10">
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
                onClick={() =>
                  onComplete({
                    onboardingCompleted: true,
                    launchAtStartup,
                  })
                }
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
