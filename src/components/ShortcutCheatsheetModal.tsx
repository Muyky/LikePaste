import React from 'react';
import { Command, Keyboard, MousePointerClick, X } from 'lucide-react';
import type { AppSettings } from '../types';

interface ShortcutCheatsheetModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
}

interface CheatsheetEntry {
  keys: string;
  desc: string;
}

export const ShortcutCheatsheetModal: React.FC<ShortcutCheatsheetModalProps> = ({
  open,
  settings,
  onClose,
}) => {
  if (!open) return null;

  const isEn = settings.language?.startsWith('en');

  const globalAndPaste: CheatsheetEntry[] = [
    {
      keys: settings.shortcut || 'Alt+V',
      desc: isEn ? 'Show / hide LikePaste panel' : '呼出 / 隐藏剪贴板主面板',
    },
    {
      keys: 'Enter / 2x Click',
      desc: isEn ? 'Paste to previous window' : '立即粘贴到上一个活动窗口',
    },
    {
      keys: settings.plainTextShortcut || 'Shift+Enter',
      desc: isEn ? 'Paste as plain text' : '强制以纯文本粘贴（去格式）',
    },
    {
      keys: 'Alt + 1~9',
      desc: isEn ? 'Instant paste #1–#9 card' : '秒贴当前列表第 1~9 张卡片',
    },
    {
      keys: settings.pasteNextShortcut || 'Alt+Shift+V',
      desc: isEn ? 'Paste next from Paste Stack' : '顺序粘贴栈中下一条内容',
    },
    {
      keys: settings.pauseShortcut || (isEn ? 'Unset' : '未设置'),
      desc: isEn ? 'Pause / resume clipboard capture' : '暂停 / 恢复剪贴板监听',
    },
    {
      keys: settings.quickLookShortcut || 'Space',
      desc: isEn ? 'Open QuickLook preview' : '打开 QuickLook 独立大窗预览',
    },
  ];

  const navigationAndEdit: CheatsheetEntry[] = [
    {
      keys: isEn ? 'Type directly / Ctrl+F' : '直接打字 / Ctrl+F',
      desc: isEn ? 'Instant search (incl. OCR text)' : '直接输入搜索（含图内 OCR 文字）',
    },
    {
      keys: '← → / ↑ ↓',
      desc: isEn ? 'Select card (auto-adapts layout)' : '方向键切换选中卡片',
    },
    {
      keys: 'Tab / Shift+Tab',
      desc: isEn ? 'Cycle pinboard tabs' : '切换「全部历史」与固定看板',
    },
    {
      keys: 'Ctrl + N',
      desc: isEn ? 'New Markdown / Code / Link card' : '打开独立「新建卡片」窗口',
    },
    {
      keys: 'F2 / F / Q / Del',
      desc: isEn ? 'Alias / Star / Stack / Delete' : '改别名 / 星标置顶 / 入队 / 删除',
    },
    {
      keys: 'Ctrl + Z',
      desc: isEn ? 'Undo last delete' : '撤回上一次删除',
    },
    {
      keys: 'Ctrl + L',
      desc: isEn ? 'Cycle 6 display layout modes' : '轮换 6 种显示与排列模式',
    },
    {
      keys: 'Ctrl + /',
      desc: isEn ? 'Toggle this cheatsheet' : '打开 / 关闭本快捷键速查卡',
    },
  ];

  const mouseAndGestures: CheatsheetEntry[] = [
    {
      keys: isEn ? 'Ctrl + Wheel' : 'Ctrl + 滚轮',
      desc: isEn ? 'Resize horizontal card width' : '实时调节横向卡片宽度',
    },
    {
      keys: isEn ? 'Ctrl / Shift + Click' : 'Ctrl / Shift + 点击',
      desc: isEn ? 'Multi-select cards to merge/batch' : '多选或连选卡片并批量合并粘贴',
    },
    {
      keys: isEn ? 'Ctrl + Drag Out' : 'Ctrl + 拖出面板',
      desc: isEn ? 'Pin floating card anywhere' : '拖到桌面任意位置生成浮空便签',
    },
    {
      keys: isEn ? 'Drag Card' : '直接拖拽卡片',
      desc: isEn ? 'Reorder, pinboard, or drop to app' : '排序、归类看板或拖入微信/Word',
    },
    {
      keys: isEn ? 'Capsule → Edge' : '胶囊拖至屏幕边缘',
      desc: isEn ? 'Auto-dock into 18px peek strip' : '吸附为 18px 极简边条，悬停滑出',
    },
    {
      keys: isEn ? 'QuickLook Wheel / 2x' : '预览滚轮 / 双击',
      desc: isEn ? 'Zoom up to 800% / 100% toggle' : '锚点缩放 (800%) / 双击 100% 原图',
    },
    {
      keys: 'Esc',
      desc: isEn ? 'Clear selection / search / hide' : '逐级取消多选、清空搜索或收起面板',
    },
  ];

  const groups = [
    {
      title: isEn ? 'Global & Paste' : '全局与粘贴',
      icon: Command,
      accent: 'text-blue-500 bg-blue-500/12',
      entries: globalAndPaste,
    },
    {
      title: isEn ? 'Navigation & Edit' : '面板导航与编辑',
      icon: Keyboard,
      accent: 'text-violet-500 bg-violet-500/12',
      entries: navigationAndEdit,
    },
    {
      title: isEn ? 'Mouse & Gestures' : '鼠标与手势',
      icon: MousePointerClick,
      accent: 'text-emerald-500 bg-emerald-500/12',
      entries: mouseAndGestures,
    },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-2.5 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100vh-20px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-900/12 bg-white/96 shadow-2xl backdrop-blur-2xl dark:border-white/14 dark:bg-zinc-900/96"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-900/8 px-4 py-2.5 dark:border-white/10">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-500/12 text-blue-500">
              <Keyboard className="h-3.5 w-3.5" />
            </div>
            <div>
              <h2 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                {isEn ? 'Shortcuts & Gestures Cheatsheet' : '快捷键与手势速查卡'}
              </h2>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Live-synced with your custom shortcuts · Press Ctrl+/ or Esc to close'
                  : '已动态同步你的自定义快捷键 · 按 Ctrl+/ 或 Esc 关闭'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : '关闭'}
            className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3-Column Responsive Grid */}
        <div className="grid grid-cols-1 gap-2.5 overflow-y-auto p-3 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map(({ title, icon: Icon, accent, entries }) => (
            <div
              key={title}
              className="rounded-xl border border-slate-900/8 bg-slate-900/[0.02] p-2.5 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div className="mb-1.5 flex items-center gap-1.5">
                <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${accent}`}>
                  <Icon className="h-3 w-3" />
                </div>
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {title}
                </span>
              </div>
              <div className="divide-y divide-slate-900/6 dark:divide-white/8">
                {entries.map((entry) => (
                  <div
                    key={`${title}-${entry.keys}`}
                    className="flex items-center justify-between gap-2 py-1"
                  >
                    <kbd className="shrink-0 rounded border border-slate-900/12 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 shadow-2xs dark:border-white/15 dark:bg-zinc-800 dark:text-slate-200">
                      {entry.keys}
                    </kbd>
                    <span className="truncate text-right text-[10.5px] text-slate-600 dark:text-slate-300" title={entry.desc}>
                      {entry.desc}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
