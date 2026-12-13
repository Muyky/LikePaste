import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, Eye, FileCode2, Plus } from 'lucide-react';
import { MarkdownView } from './MarkdownView';

interface WysiwygMarkdownEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onBlurFlush?: () => void;
}

type EditorMode = 'wysiwyg' | 'split' | 'source';

/**
 * Split Markdown into logical blocks by blank lines while keeping fenced code blocks
 * (``` / ~~~) and display math blocks ($$) intact so blocks round-trip via `join('\n\n')`.
 */
export function splitMarkdownBlocks(md: string): string[] {
  const normalized = md.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return [''];

  const lines = normalized.split('\n');
  const blocks: string[] = [];
  let buf: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let inMath = false;

  const flush = () => {
    const joined = buf.join('\n').replace(/^\n+|\n+$/g, '');
    if (joined.length > 0) blocks.push(joined);
    buf = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!inMath && (trimmed.startsWith('```') || trimmed.startsWith('~~~'))) {
      const ch = trimmed[0];
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
      } else if (ch === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      buf.push(line);
      continue;
    }

    if (!inFence && trimmed === '$$') {
      inMath = !inMath;
      buf.push(line);
      continue;
    }

    if (!inFence && !inMath && trimmed === '') {
      if (buf.length > 0) flush();
      continue;
    }

    buf.push(line);
  }
  if (buf.length > 0) flush();
  return blocks.length > 0 ? blocks : [''];
}

const AutoResizeBlockTextarea: React.FC<{
  value: string;
  onChange: (val: string) => void;
  onDone: () => void;
}> = ({ value, onChange, onDone }) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.style.height = 'auto';
    el.style.height = `${Math.max(40, el.scrollHeight + 4)}px`;
  }, []);

  const handleInput = (next: string) => {
    onChange(next);
    const el = ref.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.max(40, el.scrollHeight + 4)}px`;
    }
  };

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => handleInput(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onDone();
        }
      }}
      spellCheck={false}
      placeholder="输入 Markdown 或 LaTeX 公式（Esc 完成此块）..."
      className="font-md-editor w-full resize-none overflow-hidden rounded-lg border border-blue-500/45 bg-white/95 px-3 py-2 text-[13.5px] text-slate-800 shadow-xs outline-none dark:bg-zinc-900/90 dark:text-slate-100"
    />
  );
};

export const WysiwygMarkdownEditor: React.FC<WysiwygMarkdownEditorProps> = ({
  value,
  onChange,
  onBlurFlush,
}) => {
  const [mode, setMode] = useState<EditorMode>('wysiwyg');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);

  const blocks = useMemo(() => splitMarkdownBlocks(value), [value]);

  const updateBlock = (idx: number, nextBlock: string) => {
    const nextBlocks = [...blocks];
    nextBlocks[idx] = nextBlock;
    onChange(nextBlocks.filter((b, i) => b.trim().length > 0 || i === idx).join('\n\n'));
  };

  const commitBlock = () => {
    setEditingIdx(null);
    onBlurFlush?.();
  };

  const toggleTaskCheckbox = (blockIdx: number, lineIdxInBlock: number) => {
    const blockLines = blocks[blockIdx].split('\n');
    const line = blockLines[lineIdxInBlock] ?? '';
    const toggled = line.replace(
      /^(\s*[-*+]\s+\[)([ xX])(\]\s+.*)$/,
      (_, pre, chk, rest) => `${pre}${chk === ' ' ? 'x' : ' '}${rest}`
    );
    if (toggled !== line) {
      blockLines[lineIdxInBlock] = toggled;
      const nextBlocks = [...blocks];
      nextBlocks[blockIdx] = blockLines.join('\n');
      onChange(nextBlocks.join('\n\n'));
      onBlurFlush?.();
    }
  };

  const appendBlock = () => {
    const base = value.trimEnd();
    const next = base ? `${base}\n\n` : '';
    onChange(next);
    setEditingIdx(base ? blocks.length : 0);
  };

  return (
    <div className="group/md relative flex min-h-full flex-col rounded-xl bg-slate-900/[0.03] p-4 dark:bg-black/30">
      {/* Subtle Hover Mode Switcher */}
      <div className="sticky top-0 z-20 mb-2 flex justify-end">
        <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-900/10 bg-white/90 p-0.5 text-[10.5px] opacity-40 shadow-xs backdrop-blur-md transition-opacity group-hover/md:opacity-100 focus-within:opacity-100 dark:border-white/12 dark:bg-zinc-900/90">
          <button
            type="button"
            onClick={() => {
              setEditingIdx(null);
              setMode('wysiwyg');
            }}
            className={[
              'flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors',
              mode === 'wysiwyg'
                ? 'bg-blue-500 text-white'
                : 'text-slate-600 hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/10',
            ].join(' ')}
          >
            <Eye className="h-3 w-3" />
            所见即所得
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingIdx(null);
              setMode('split');
            }}
            className={[
              'flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors',
              mode === 'split'
                ? 'bg-blue-500 text-white'
                : 'text-slate-600 hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/10',
            ].join(' ')}
          >
            <Columns2 className="h-3 w-3" />
            分栏
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingIdx(null);
              setMode('source');
            }}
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
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => onBlurFlush?.()}
          spellCheck={false}
          placeholder="输入 Markdown / LaTeX 公式..."
          className="font-md-editor min-h-[300px] w-full flex-1 resize-none rounded-xl border border-slate-900/10 bg-white/85 p-3.5 text-[13.5px] text-slate-800 outline-none focus:border-blue-500/50 dark:border-white/10 dark:bg-zinc-900/75 dark:text-slate-100"
        />
      ) : mode === 'split' ? (
        <div className="grid min-h-[300px] flex-1 grid-cols-2 gap-3">
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => onBlurFlush?.()}
            spellCheck={false}
            placeholder="输入 Markdown / LaTeX 公式..."
            className="font-md-editor h-full min-h-[300px] w-full resize-none rounded-xl border border-slate-900/10 bg-white/85 p-3 text-[13px] text-slate-800 outline-none focus:border-blue-500/50 dark:border-white/10 dark:bg-zinc-900/75 dark:text-slate-100"
          />
          <div className="overflow-auto rounded-xl border border-slate-900/8 bg-white/60 p-3.5 dark:border-white/10 dark:bg-zinc-900/45">
            <MarkdownView content={value} />
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          {blocks.map((block, idx) => {
            const isEditing = editingIdx === idx;
            const taskLines = block
              .split('\n')
              .map((line, lineIdx) => ({ line, lineIdx, match: /^\s*[-*+]\s+\[([ xX])\]\s+/.test(line) }))
              .filter((x) => x.match);

            if (isEditing) {
              return (
                <div key={idx} className="border-l-2 border-blue-500 pl-2">
                  <AutoResizeBlockTextarea
                    value={block}
                    onChange={(next) => updateBlock(idx, next)}
                    onDone={commitBlock}
                  />
                </div>
              );
            }

            return (
              <div
                key={idx}
                onClick={(e) => {
                  // Don't hijack link clicks or text selection drags
                  if ((e.target as HTMLElement).closest('a, button, input')) return;
                  const sel = window.getSelection();
                  if (sel && sel.toString().length > 0) return;
                  setEditingIdx(idx);
                }}
                title="点击此段落即可就地编辑 Markdown"
                className="group/block relative cursor-text rounded-lg border border-transparent px-2 py-1 transition-colors hover:border-slate-900/8 hover:bg-white/55 dark:hover:border-white/10 dark:hover:bg-white/[0.04]"
              >
                {taskLines.length > 0 && (
                  <div className="mb-1 flex flex-wrap gap-1.5">
                    {taskLines.map((tl) => (
                      <button
                        key={tl.lineIdx}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTaskCheckbox(idx, tl.lineIdx);
                        }}
                        className="rounded border border-slate-900/12 bg-white/80 px-1.5 py-0.5 text-[10px] text-slate-600 hover:border-blue-500/40 hover:text-blue-600 dark:border-white/12 dark:bg-zinc-800/80 dark:text-slate-300"
                      >
                        切换第 {tl.lineIdx + 1} 项待办
                      </button>
                    ))}
                  </div>
                )}
                <MarkdownView content={block} />
              </div>
            );
          })}

          <button
            type="button"
            onClick={appendBlock}
            className="mt-2 flex w-full items-center gap-1.5 rounded-lg border border-dashed border-slate-900/12 px-2.5 py-1.5 text-[11.5px] text-slate-400 transition-colors hover:border-blue-500/40 hover:bg-blue-500/5 hover:text-blue-500 dark:border-white/12"
          >
            <Plus className="h-3.5 w-3.5" />
            点击继续添加 Markdown 段落...
          </button>
        </div>
      )}
    </div>
  );
};
