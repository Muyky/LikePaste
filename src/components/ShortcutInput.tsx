import React, { useState } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutInputProps {
  value: string;
  placeholder?: string;
  allowEmpty?: boolean;
  allowSingleKey?: boolean;
  onChange: (next: string) => void;
}

function normalizeKey(e: React.KeyboardEvent, allowSingleKey = false): string | 'REJECT_BARE' | null {
  const k = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(k)) return null;

  const hasModifier = e.ctrlKey || e.altKey || e.shiftKey || e.metaKey;
  const isFunctionKey = /^F([1-9]|1[0-2])$/.test(k);
  if (!hasModifier && !isFunctionKey && !(allowSingleKey && k === ' ')) {
    return 'REJECT_BARE';
  }

  let keyName = k;
  if (k === ' ') keyName = 'Space';
  else if (k === 'Enter') keyName = 'Enter';
  else if (k === 'Escape') keyName = 'Escape';
  else if (k === 'Tab') keyName = 'Tab';
  else if (k === 'Backspace') keyName = 'Backspace';
  else if (k === 'Delete') keyName = 'Delete';
  else if (k.length === 1) keyName = k.toUpperCase();
  else if (k.startsWith('Arrow')) keyName = k.replace('Arrow', '');

  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Super');
  parts.push(keyName);
  return parts.join('+');
}

export function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  const clean = combo.trim();
  if (!clean) return false;
  const parts = clean.split('+').map((p) => p.trim().toLowerCase());
  const needCtrl = parts.includes('ctrl') || parts.includes('control');
  const needAlt = parts.includes('alt');
  const needShift = parts.includes('shift');
  const needMeta = parts.includes('super') || parts.includes('meta');
  const mainKey = parts[parts.length - 1];

  if (e.ctrlKey !== needCtrl || e.altKey !== needAlt || e.shiftKey !== needShift || e.metaKey !== needMeta) {
    return false;
  }
  const actual = e.key === ' ' ? 'space' : e.key.toLowerCase();
  return actual === mainKey;
}

export const ShortcutInput: React.FC<ShortcutInputProps> = ({
  value,
  placeholder = '点击后按下组合键',
  allowEmpty = false,
  allowSingleKey = false,
  onChange,
}) => {
  const [recording, setRecording] = useState(false);
  const [hintError, setHintError] = useState<string | null>(null);

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        onClick={() => {
          setHintError(null);
          setRecording(true);
        }}
        onBlur={() => {
          setRecording(false);
          setHintError(null);
        }}
        onKeyDown={(e) => {
          if (!recording) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') {
            setRecording(false);
            setHintError(null);
            return;
          }
          const formatted = normalizeKey(e, allowSingleKey);
          if (formatted === 'REJECT_BARE') {
            setHintError('需包含 Ctrl / Alt / Shift');
            return;
          }
          if (formatted) {
            setHintError(null);
            onChange(formatted);
            setRecording(false);
          }
        }}
        className={[
          'flex h-8 min-w-[148px] items-center justify-between gap-2 rounded-lg border px-2.5 font-mono text-[11.5px] transition-all outline-none',
          hintError
            ? 'border-red-500 bg-red-500/10 text-red-600 ring-2 ring-red-500/20 dark:text-red-300'
            : recording
            ? 'border-blue-500 bg-blue-500/10 text-blue-600 ring-2 ring-blue-500/25 dark:text-blue-300'
            : 'border-slate-900/12 bg-white text-slate-700 hover:border-slate-900/25 dark:border-white/12 dark:bg-zinc-800 dark:text-slate-200 dark:hover:border-white/25',
        ].join(' ')}
      >
        <span className="flex items-center gap-1.5 truncate">
          <Keyboard className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <span className="truncate">
            {hintError ? hintError : recording ? '请按下快捷键...' : value || placeholder}
          </span>
        </span>
      </button>
      {allowEmpty && value && !recording && (
        <button
          type="button"
          title="清除快捷键"
          onClick={() => onChange('')}
          className="ml-1 rounded-md p-1 text-slate-400 hover:bg-slate-900/8 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};
