import React, { useCallback, useState } from 'react';
import { Columns2, Eye, FileCode2, Pencil } from 'lucide-react';
import { MarkdownView } from './MarkdownView';

interface WysiwygMarkdownEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onBlurFlush?: () => void;
}

type EditorMode = 'preview' | 'split' | 'source';
type EditLayout = 'split' | 'source';

const MD_EDIT_PREF_KEY = 'likepaste_md_edit_mode';

function readPreferredEditMode(): EditLayout {
  try {
    return localStorage.getItem(MD_EDIT_PREF_KEY) === 'source' ? 'source' : 'split';
  } catch {
    return 'split';
  }
}

/**
 * Toggle the N-th task checkbox (`- [ ]` / `- [x]`) outside fenced code blocks
 * while preserving all surrounding whitespace and blank lines verbatim.
 */
function toggleTaskByIndex(markdown: string, targetTaskIdx: number): string {
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let inFence = false;
  let fenceChar = '';
  let taskIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      const ch = trimmed[0];
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
      } else if (ch === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      continue;
    }
    if (inFence) continue;

    const match = /^(\s*[-*+]\s+\[)([ xX])(\]\s+.*)$/.exec(lines[i]);
    if (match) {
      if (taskIdx === targetTaskIdx) {
        lines[i] = `${match[1]}${match[2] === ' ' ? 'x' : ' '}${match[3]}`;
        return lines.join(eol);
      }
      taskIdx++;
    }
  }
  return markdown;
}

export const WysiwygMarkdownEditor: React.FC<WysiwygMarkdownEditorProps> = ({
  value,
  onChange,
  onBlurFlush,
}) => {
  const [mode, setMode] = useState<EditorMode>('preview');
  const [preferredEditMode, setPreferredEditMode] = useState<EditLayout>(readPreferredEditMode);

  const selectMode = useCallback((next: EditorMode) => {
    setMode(next);
    if (next === 'split' || next === 'source') {
      setPreferredEditMode(next);
      try {
        localStorage.setItem(MD_EDIT_PREF_KEY, next);
      } catch {
        // ignore
      }
    }
  }, []);

  const enterEditMode = useCallback(() => {
    setMode(preferredEditMode);
  }, [preferredEditMode]);

  const handleToggleTask = useCallback(
    (taskIndex: number) => {
      const next = toggleTaskByIndex(value, taskIndex);
      if (next !== value) {
        onChange(next);
        onBlurFlush?.();
      }
    },
    [value, onChange, onBlurFlush]
  );

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onBlurFlush?.();
      setMode('preview');
    }
  };

  return (
    <div className="group/md relative flex min-h-full flex-col rounded-xl bg-slate-900/[0.03] p-4 dark:bg-black/30">
      {/* Subtle Hover Mode Switcher */}
      <div className="sticky top-0 z-20 mb-2 flex items-center justify-between gap-2">
        <span className="text-[10.5px] text-slate-400 opacity-0 transition-opacity group-hover/md:opacity-100">
          {mode === 'preview' ? '双击正文进入实时分栏编辑' : '按 Esc 退出编辑回到预览'}
        </span>
        <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-900/10 bg-white/92 p-0.5 text-[10.5px] opacity-45 shadow-xs backdrop-blur-md transition-opacity group-hover/md:opacity-100 focus-within:opacity-100 dark:border-white/12 dark:bg-zinc-900/92">
          <button
            type="button"
            onClick={() => {
              onBlurFlush?.();
              selectMode('preview');
            }}
            className={[
              'flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors',
              mode === 'preview'
                ? 'bg-blue-500 text-white'
                : 'text-slate-600 hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/10',
            ].join(' ')}
          >
            <Eye className="h-3 w-3" />
            预览
          </button>
          <button
            type="button"
            onClick={() => selectMode('split')}
            className={[
              'flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors',
              mode === 'split'
                ? 'bg-blue-500 text-white'
                : 'text-slate-600 hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/10',
            ].join(' ')}
          >
            <Columns2 className="h-3 w-3" />
            分栏编辑
          </button>
          <button
            type="button"
            onClick={() => selectMode('source')}
            className={[
              'flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors',
              mode === 'source'
                ? 'bg-blue-500 text-white'
                : 'text-slate-600 hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/10',
            ].join(' ')}
          >
            <FileCode2 className="h-3 w-3" />
            源码
          </button>
        </div>
      </div>

      {mode === 'source' ? (
        <textarea
          autoFocus
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => onBlurFlush?.()}
          onKeyDown={handleTextareaKeyDown}
          spellCheck={false}
          placeholder="输入 Markdown / LaTeX 公式（Esc 返回预览）..."
          className="font-md-editor min-h-[300px] w-full flex-1 resize-none rounded-xl border border-slate-900/10 bg-white/88 p-3.5 text-[13.5px] text-slate-800 outline-none focus:border-blue-500/50 dark:border-white/10 dark:bg-zinc-900/75 dark:text-slate-100"
        />
      ) : mode === 'split' ? (
        <div className="grid min-h-[300px] flex-1 grid-cols-2 gap-3">
          <textarea
            autoFocus
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => onBlurFlush?.()}
            onKeyDown={handleTextareaKeyDown}
            spellCheck={false}
            placeholder="输入 Markdown / LaTeX 公式（Esc 返回预览）..."
            className="font-md-editor h-full min-h-[300px] w-full resize-none rounded-xl border border-slate-900/10 bg-white/88 p-3 text-[13px] text-slate-800 outline-none focus:border-blue-500/50 dark:border-white/10 dark:bg-zinc-900/75 dark:text-slate-100"
          />
          <div className="overflow-auto rounded-xl border border-slate-900/8 bg-white/65 p-3.5 dark:border-white/10 dark:bg-zinc-900/45">
            <MarkdownView content={value} onToggleTask={handleToggleTask} />
          </div>
        </div>
      ) : (
        <div
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('a, button')) return;
            enterEditMode();
          }}
          className="relative min-h-[260px] flex-1 cursor-text"
        >
          <MarkdownView content={value} onToggleTask={handleToggleTask} />
          <button
            type="button"
            onClick={enterEditMode}
            title="进入左编右看实时分栏编辑"
            className="fixed right-7 bottom-7 hidden items-center gap-1 rounded-full border border-slate-900/10 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-md backdrop-blur-md transition-opacity hover:border-blue-500/40 hover:text-blue-600 group-hover/md:inline-flex dark:border-white/12 dark:bg-zinc-800/90 dark:text-slate-200"
          >
            <Pencil className="h-3 w-3" />
            编辑
          </button>
        </div>
      )}
    </div>
  );
};
