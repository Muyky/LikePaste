import React, { useEffect, useState } from 'react';
import {
  ArrowUpDown,
  ClipboardCopy,
  GripVertical,
  Layers,
  ListChecks,
  Pin,
  PinOff,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import {
  closeStackWindow,
  confirmWindowDestroy,
  getSettings,
  getStackState,
  notifyWindowReady,
  resolveImageSrc,
  setWindowAlwaysOnTop,
  stackClear,
  stackPasteAt,
  stackPasteMerged,
  stackPasteNext,
  stackPushDraggingItem,
  stackRemoveAt,
  stackReorder,
  stackReverse,
  stackSetAutoCollect,
  subscribeSettingsUpdated,
  subscribeStackUpdated,
} from '../lib/api';
import { formatRelativeTime, getItemDisplayTitle, parseFiles, TYPE_META } from '../lib/itemUtils';
import type { ClipboardItem, StackState, ThemeMode } from '../types';

const STACK_DRAG_MIME = 'application/x-likepaste-stack-idx';

export const PasteStackWindow: React.FC = () => {
  const [stack, setStack] = useState<StackState>({ items: [], autoCollect: false });
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [pasteNextShortcut, setPasteNextShortcut] = useState('Alt+Shift+V');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [externalDragOver, setExternalDragOver] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);

  useEffect(() => {
    const apply = (mode: ThemeMode) => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', isDark);
    };
    apply(theme);
  }, [theme]);

  useEffect(() => {
    void getSettings().then((s) => {
      setTheme(s.theme);
      setPasteNextShortcut(s.pasteNextShortcut || 'Alt+Shift+V');
    });
    void getStackState().then(setStack);

    let unStack: (() => void) | undefined;
    let unSettings: (() => void) | undefined;
    let unFlush: (() => void) | undefined;

    void subscribeStackUpdated((next) => setStack(next)).then((fn) => {
      unStack = fn;
    });
    void subscribeSettingsUpdated((s) => {
      setTheme(s.theme);
      setPasteNextShortcut(s.pasteNextShortcut || 'Alt+Shift+V');
    }).then((fn) => {
      unSettings = fn;
    });
    void import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen('flush-and-destroy', () => {
          void confirmWindowDestroy('stack');
        })
      )
      .then((fn) => {
        unFlush = fn;
      })
      .catch(() => {});

    void notifyWindowReady('stack');

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void closeStackWindow();
      }
    };
    const onFocus = () => {
      void getStackState().then(setStack);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('focus', onFocus);

    return () => {
      unStack?.();
      unSettings?.();
      unFlush?.();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const hasTextItems = stack.items.some((it) => it.contentType !== 'image');

  const getSummary = (item: ClipboardItem): string => {
    if (item.alias) return item.alias;
    if (item.contentType === 'image') {
      return item.previewTitle ? `图片 · ${item.previewTitle}` : '剪贴板图片';
    }
    if (item.contentType === 'files') {
      const files = parseFiles(item);
      const first = files[0]?.split(/[/\\]/).pop() || item.textContent;
      return files.length > 1 ? `${first} 等 ${files.length} 个文件` : first;
    }
    return item.textContent.trim() || getItemDisplayTitle(item);
  };

  return (
    <div
      onDragOver={(e) => {
        if (dragIdx !== null) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setExternalDragOver(true);
      }}
      onDragLeave={(e) => {
        if (dragIdx !== null) return;
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setExternalDragOver(false);
        }
      }}
      onDrop={(e) => {
        if (dragIdx !== null) return;
        e.preventDefault();
        setExternalDragOver(false);
        const fallbackText = e.dataTransfer.getData('text/plain');
        void stackPushDraggingItem(fallbackText || null).then(setStack);
      }}
      className="h-screen w-screen bg-transparent p-2"
    >
      <div
        className={[
          'relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-white text-slate-800 shadow-[0_12px_30px_-8px_rgba(15,23,42,0.22),0_2px_8px_-2px_rgba(15,23,42,0.08)] transition-all dark:bg-zinc-900 dark:text-slate-100 dark:shadow-[0_16px_36px_-8px_rgba(0,0,0,0.6)]',
          externalDragOver
            ? 'border-blue-500 ring-2 ring-blue-500/45'
            : 'border-slate-900/12 dark:border-white/14',
        ].join(' ')}
      >
      {/* Cross-window Drop Zone Overlay */}
      {externalDragOver && (
        <div className="pointer-events-none absolute inset-2 z-50 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-500 bg-blue-500/12 backdrop-blur-[2px]">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-500 text-white shadow-lg">
            <Layers className="h-5 w-5" />
          </div>
          <span className="text-xs font-semibold text-blue-600 dark:text-blue-300">
            松开卡片即可加入连续粘贴队列
          </span>
        </div>
      )}
      {/* Draggable Titlebar */}
      <header
        data-tauri-drag-region
        className="flex h-12 shrink-0 cursor-move items-center justify-between gap-2 border-b border-slate-900/8 px-3.5 dark:border-white/10"
      >
        <div className="pointer-events-none flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-500">
            <Layers className="h-4 w-4" />
          </div>
          <span className="truncate text-sm font-semibold">连续粘贴队列</span>
          {stack.items.length > 0 && (
            <span className="rounded-full bg-blue-500 px-2 py-0.5 font-mono text-[10.5px] font-bold text-white">
              {stack.items.length}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            title="开启后，每次 Ctrl+C 复制的新内容将自动追加到队尾"
            onClick={() => void stackSetAutoCollect(!stack.autoCollect).then(setStack)}
            className={[
              'flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-medium transition-all',
              stack.autoCollect
                ? 'bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/40 dark:text-emerald-400'
                : 'bg-slate-900/6 text-slate-600 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/14',
            ].join(' ')}
          >
            <Radio className={`h-3.5 w-3.5 ${stack.autoCollect ? 'animate-pulse' : ''}`} />
            {stack.autoCollect ? '自动收集中' : '自动收集'}
          </button>

          <button
            type="button"
            title={alwaysOnTop ? '取消窗口置顶' : '窗口置顶'}
            onClick={() => {
              const next = !alwaysOnTop;
              setAlwaysOnTop(next);
              void setWindowAlwaysOnTop('stack', next);
            }}
            className={[
              'rounded-lg p-1.5 transition-colors',
              alwaysOnTop
                ? 'bg-blue-500/12 text-blue-600 hover:bg-blue-500/20 dark:text-blue-400'
                : 'text-slate-400 hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white',
            ].join(' ')}
          >
            {alwaysOnTop ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            title="隐藏队列窗口 (Esc)"
            onClick={() => void closeStackWindow()}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Shortcut & Order Controls */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-900/6 bg-slate-900/[0.02] px-3.5 py-2 text-[11px] text-slate-500 dark:border-white/8 dark:bg-white/[0.02] dark:text-slate-400">
        <span>
          在任意软件按{' '}
          <kbd className="rounded-md bg-blue-500/12 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-blue-600 dark:text-blue-400">
            {pasteNextShortcut}
          </kbd>{' '}
          依次粘贴
        </span>
        {stack.items.length > 0 && (
          <div className="flex items-center gap-1">
            {stack.items.length > 1 && (
              <button
                type="button"
                onClick={() => void stackReverse().then(setStack)}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] hover:bg-slate-900/8 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <ArrowUpDown className="h-3 w-3" />
                倒序
              </button>
            )}
            <button
              type="button"
              onClick={() => void stackClear().then(setStack)}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-red-500 hover:bg-red-500/12"
            >
              <Trash2 className="h-3 w-3" />
              清空
            </button>
          </div>
        )}
      </div>

      {/* Main Scrollable Queue List */}
      <main className="shelf-scroll-y flex-1 overflow-y-auto p-3">
        {stack.items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2.5 px-6 text-center text-slate-400 dark:text-slate-500">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05]">
              <Layers className="h-6 w-6 opacity-50" />
            </div>
            <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              队列当前为空
            </div>
            <p className="text-xs leading-relaxed">
              开启右上角「自动收集」后，连续按 <kbd className="rounded bg-slate-900/8 px-1 font-mono dark:bg-white/10">Ctrl+C</kbd> 复制的内容将自动入队；也可在主面板按 <kbd className="rounded bg-slate-900/8 px-1 font-mono dark:bg-white/10">Q</kbd> 或拖拽卡片加入。
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {stack.items.map((item, idx) => {
              const { Icon } = TYPE_META[item.contentType];
              const isNext = idx === 0;
              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => {
                    setDragIdx(idx);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData(STACK_DRAG_MIME, String(idx));
                  }}
                  onDragOver={(e) => {
                    if (dragIdx === null || dragIdx === idx) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    setOverIdx(idx);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setOverIdx((prev) => (prev === idx ? null : prev));
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragIdx;
                    setDragIdx(null);
                    setOverIdx(null);
                    if (from !== null && from !== idx) {
                      void stackReorder(from, idx).then(setStack);
                    }
                  }}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setOverIdx(null);
                  }}
                  className={[
                    'group flex select-none items-start gap-2.5 rounded-xl border p-2.5 transition-all',
                    dragIdx === idx ? 'scale-[0.98] opacity-45' : '',
                    overIdx === idx ? 'border-blue-500 ring-2 ring-blue-500/30' : '',
                    isNext
                      ? 'border-blue-500/45 bg-blue-500/8 shadow-xs dark:bg-blue-500/14'
                      : 'border-slate-900/8 bg-white/75 hover:border-slate-900/15 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/18',
                  ].join(' ')}
                >
                  <div className="mt-0.5 flex shrink-0 items-center gap-1">
                    <GripVertical className="h-4 w-4 cursor-grab text-slate-400 opacity-50 group-hover:opacity-100" />
                    <span
                      className={[
                        'flex h-5 min-w-5 items-center justify-center rounded-md px-1 font-mono text-[10.5px] font-bold',
                        isNext
                          ? 'bg-blue-500 text-white'
                          : 'bg-slate-900/8 text-slate-500 dark:bg-white/10 dark:text-slate-300',
                      ].join(' ')}
                    >
                      {idx + 1}
                    </span>
                  </div>

                  {item.contentType === 'color' ? (
                    <div
                      style={{ backgroundColor: item.textContent.trim() }}
                      className="mt-0.5 h-9 w-9 shrink-0 rounded-lg border border-black/15 shadow-xs"
                    />
                  ) : item.contentType === 'image' ? (
                    <img
                      src={resolveImageSrc(item.textContent, 480)}
                      alt=""
                      draggable={false}
                      className="mt-0.5 h-9 w-12 shrink-0 rounded-lg border border-slate-900/10 object-cover dark:border-white/10"
                    />
                  ) : (
                    <div
                      style={{ backgroundColor: item.sourceColor }}
                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                    >
                      {item.sourceIcon ? (
                        <img
                          src={resolveImageSrc(item.sourceIcon)}
                          alt={item.sourceApp}
                          draggable={false}
                          className="h-4 w-4 object-contain"
                        />
                      ) : (
                        <Icon className="h-3.5 w-3.5" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {isNext && (
                        <span className="shrink-0 rounded bg-blue-500/15 px-1.5 py-0.2 text-[9.5px] font-semibold text-blue-600 dark:text-blue-300">
                          下一条
                        </span>
                      )}
                      <span className="truncate text-[10.5px] text-slate-400">
                        {item.sourceApp} · {formatRelativeTime(item.updatedAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words text-xs leading-snug font-medium text-slate-800 dark:text-slate-100">
                      {getSummary(item)}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-center gap-1">
                    <button
                      type="button"
                      title="立即粘贴此条"
                      onClick={() => void stackPasteAt(idx)}
                      className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-blue-500 hover:text-white"
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="移出队列"
                      onClick={() => void stackRemoveAt(idx).then(setStack)}
                      className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-500/15 hover:text-red-500"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Bottom Action Footer */}
      <footer className="flex h-13 shrink-0 items-center gap-2 border-t border-slate-900/8 px-3.5 dark:border-white/10">
        <button
          type="button"
          disabled={!hasTextItems}
          title="将队列中所有文本类条目按顺序换行拼接，一次性粘贴并清空队列"
          onClick={() => void stackPasteMerged()}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 disabled:opacity-40 dark:border-white/12 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <ListChecks className="h-3.5 w-3.5" />
          合并粘贴全部
        </button>
        <button
          type="button"
          disabled={stack.items.length === 0}
          onClick={() => void stackPasteNext()}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-500 px-3 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-600 disabled:opacity-40"
        >
          <ClipboardCopy className="h-3.5 w-3.5" />
          粘贴下一条
        </button>
      </footer>
      </div>
    </div>
  );
};
