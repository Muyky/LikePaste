import React, { useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Check,
  Code2,
  Copy,
  Eye,
  EyeOff,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  NotebookPen,
  Pencil,
  Pin,
  Power,
  ScanText,
  Settings,
  X,
} from 'lucide-react';
import {
  executePopupMenuAction,
  getPendingPopupMenu,
  getSettings,
  hidePopupMenu,
  notifyWindowReady,
  subscribeSettingsUpdated,
  type PopupMenuPayload,
} from '../lib/api';
import { useTheme } from '../hooks/useTheme';
import type { ThemeMode } from '../types';

function renderMenuIcon(name?: string | null) {
  const cls = 'h-3.5 w-3.5 shrink-0 opacity-80';
  switch (name) {
    case 'maximize':
    case 'maximize-2':
      return <Maximize2 className={cls} />;
    case 'minimize':
      return <Minimize2 className={cls} />;
    case 'arrow-left-to-line':
      return <ArrowLeftToLine className={cls} />;
    case 'arrow-right-to-line':
      return <ArrowRightToLine className={cls} />;
    case 'scan-text':
      return <ScanText className={cls} />;
    case 'code':
      return <Code2 className={cls} />;
    case 'pencil':
      return <Pencil className={cls} />;
    case 'copy':
      return <Copy className={cls} />;
    case 'pin':
      return <Pin className={cls} />;
    case 'eye':
      return <Eye className={cls} />;
    case 'eye-off':
      return <EyeOff className={cls} />;
    case 'layout-grid':
      return <LayoutGrid className={cls} />;
    case 'layers':
      return <Layers className={cls} />;
    case 'notebook-pen':
      return <NotebookPen className={cls} />;
    case 'settings':
      return <Settings className={cls} />;
    case 'power':
      return <Power className={cls} />;
    case 'x':
      return <X className={cls} />;
    default:
      return null;
  }
}

export const PopupMenuWindow: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const [payload, setPayload] = useState<PopupMenuPayload | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('system');
  const lastSeqRef = useRef<number>(0);
  const openedAtRef = useRef<number>(0);

  useTheme(theme);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    const applyPayload = (p: PopupMenuPayload | null) => {
      if (!p) return;
      const nextSeq = p.seq ?? 0;
      if (nextSeq === 0 || nextSeq !== lastSeqRef.current) {
        lastSeqRef.current = nextSeq;
        openedAtRef.current = Date.now();
        setPayload(p);
      }
    };

    void getSettings().then((s) => setTheme(s.theme)).catch(() => {});
    void getPendingPopupMenu().then(applyPayload).catch(() => {});
    if (!embedded) {
      void notifyWindowReady('popup_menu');
    }

    let unsubMenu: (() => void) | null = null;
    let unsubSettings: (() => void) | null = null;

    void getCurrentWindow()
      .listen<PopupMenuPayload>('popup-menu-open', (ev) => {
        applyPayload(ev.payload);
      })
      .then((fn) => {
        unsubMenu = fn;
      })
      .catch(() => {});

    void subscribeSettingsUpdated((s) => setTheme(s.theme))
      .then((fn) => {
        unsubSettings = fn;
      })
      .catch(() => {});

    const onFocus = () => {
      openedAtRef.current = Date.now();
      void getPendingPopupMenu().then(applyPayload);
    };
    const onBlur = () => {
      if (Date.now() - openedAtRef.current < 180) return;
      setPayload(null);
      void hidePopupMenu();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPayload(null);
        void hidePopupMenu();
      }
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      unsubMenu?.();
      unsubSettings?.();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [embedded]);

  if (!payload) return null;

  return (
    <div
      className="h-screen w-screen select-none bg-transparent p-1.5"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="animate-menu-pop flex h-full w-full flex-col justify-center rounded-2xl border border-slate-900/12 bg-white/[0.98] p-1.5 text-xs text-slate-700 shadow-[0_14px_34px_-8px_rgba(15,23,42,0.28),0_2px_8px_-2px_rgba(15,23,42,0.1)] dark:border-white/14 dark:bg-zinc-900/[0.98] dark:text-slate-200 dark:shadow-[0_18px_38px_-8px_rgba(0,0,0,0.68)]">
        {payload.items.map((item) => (
          <React.Fragment key={item.id}>
            {item.separatorBefore && (
              <div className="my-1 border-t border-slate-900/8 dark:border-white/10" />
            )}
            <button
              type="button"
              onClick={() => {
                setPayload(null);
                void executePopupMenuAction(
                  payload.menuKind,
                  payload.targetId ?? null,
                  item.id
                );
              }}
              className={[
                'flex h-8 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-[12px] font-medium transition-colors',
                item.danger
                  ? 'text-red-500 hover:bg-red-500/12 dark:text-red-400'
                  : 'text-slate-700 hover:bg-blue-500 hover:text-white dark:text-slate-200 dark:hover:bg-blue-500',
              ].join(' ')}
            >
              <span className="flex min-w-0 items-center gap-2">
                {renderMenuIcon(item.icon)}
                <span className="truncate">{item.label}</span>
              </span>
              {item.checked !== undefined && item.checked !== null && (
                <span className="shrink-0">
                  {item.checked ? (
                    <Check className="h-3.5 w-3.5 text-blue-500 group-hover:text-white" />
                  ) : null}
                </span>
              )}
            </button>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
