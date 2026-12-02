import React, { useState } from 'react';
import { Monitor, Moon, Shield, Sun, Trash2, X } from 'lucide-react';
import type { AppSettings, ThemeMode } from '../types';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => void;
  onClearUnpinned: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onClose,
  onSave,
  onClearUnpinned,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [ignoreInput, setIgnoreInput] = useState(settings.ignoreApps.join(', '));

  if (!open) return null;

  const setTheme = (theme: ThemeMode) => {
    const next = { ...draft, theme };
    setDraft(next);
    onSave(next);
  };

  const handleSave = () => {
    const apps = ignoreInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onSave({ ...draft, ignoreApps: apps });
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-900/10 bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/12 dark:bg-zinc-900/95"
      >
        <div className="flex items-center justify-between border-b border-slate-900/8 px-4 py-3 dark:border-white/10">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            偏好设置
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-900/6 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4 text-xs text-slate-700 dark:text-slate-200">
          {/* Theme */}
          <div className="space-y-1.5">
            <label className="font-medium text-slate-500 dark:text-slate-400">
              外观主题
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'system', label: '跟随系统', Icon: Monitor },
                  { id: 'light', label: '浅色模式', Icon: Sun },
                  { id: 'dark', label: '暗黑模式', Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTheme(id)}
                  className={[
                    'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 font-medium transition-colors',
                    draft.theme === id
                      ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                      : 'border-slate-900/10 hover:bg-slate-900/5 dark:border-white/10 dark:hover:bg-white/5',
                  ].join(' ')}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Shortcut & History Limit */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-slate-500 dark:text-slate-400">
                呼出快捷键
              </label>
              <input
                type="text"
                value={draft.shortcut}
                onChange={(e) => setDraft({ ...draft, shortcut: e.target.value })}
                className="w-full rounded-lg border border-slate-900/12 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-slate-500 dark:text-slate-400">
                最大保留条数
              </label>
              <input
                type="number"
                min={50}
                max={5000}
                value={draft.maxHistory}
                onChange={(e) =>
                  setDraft({ ...draft, maxHistory: Math.max(50, Number(e.target.value) || 500) })
                }
                className="w-full rounded-lg border border-slate-900/12 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
              />
            </div>
          </div>

          {/* Privacy Ignored Apps */}
          <div className="space-y-1">
            <label className="flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400">
              <Shield className="h-3.5 w-3.5 text-emerald-500" />
              隐私忽略应用（逗号分隔进程名）
            </label>
            <input
              type="text"
              value={ignoreInput}
              onChange={(e) => setIgnoreInput(e.target.value)}
              placeholder="1password.exe, bitwarden.exe, keepass.exe"
              className="w-full rounded-lg border border-slate-900/12 bg-white px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-blue-500 dark:border-white/12 dark:bg-zinc-800"
            />
          </div>

          {/* Danger Zone */}
          <div className="flex items-center justify-between rounded-xl border border-red-500/20 bg-red-500/5 px-3 py-2">
            <span className="text-[11px] text-red-600 dark:text-red-400">
              清空未收藏的历史记录
            </span>
            <button
              type="button"
              onClick={onClearUnpinned}
              className="flex items-center gap-1 rounded-lg bg-red-500 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-600"
            >
              <Trash2 className="h-3 w-3" />
              清空
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-900/8 px-4 py-2.5 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-900/5 dark:hover:bg-white/10"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-lg bg-blue-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-600"
          >
            保存设置
          </button>
        </div>
      </div>
    </div>
  );
};
