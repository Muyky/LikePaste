import React, { useEffect, useRef } from 'react';
import { BubbleMenu, EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { Markdown } from 'tiptap-markdown';
import { Bold, Code, Italic, Strikethrough } from 'lucide-react';
import { openExternalUrl } from '../lib/api';

interface WysiwygMarkdownEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onBlurFlush?: () => void;
  sourceMode?: boolean;
  compact?: boolean;
  fontSize?: number;
  placeholder?: string;
  autoFocus?: boolean;
}

interface MarkdownStorage {
  markdown?: {
    getMarkdown: () => string;
  };
}

function getEditorMarkdown(editor: { storage: unknown } | null): string {
  if (!editor) return '';
  return (editor.storage as MarkdownStorage).markdown?.getMarkdown() ?? '';
}

export const WysiwygMarkdownEditor: React.FC<WysiwygMarkdownEditorProps> = ({
  value,
  onChange,
  onBlurFlush,
  sourceMode = false,
  compact = false,
  fontSize,
  placeholder = '输入内容，支持 Markdown 实时排版...',
  autoFocus = false,
}) => {
  const isInternalSyncRef = useRef(false);
  const lastEditorEmittedRef = useRef<string>(value);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onBlurFlushRef = useRef(onBlurFlush);
  onBlurFlushRef.current = onBlurFlush;

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3, 4] },
          codeBlock: {
            HTMLAttributes: {
              class: 'tiptap-code-block',
            },
          },
        }),
        TaskList,
        TaskItem.configure({
          nested: true,
        }),
        Link.configure({
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            class: 'tiptap-link',
          },
        }),
        Placeholder.configure({
          placeholder,
        }),
        Markdown.configure({
          html: false,
          tightLists: true,
          bulletListMarker: '-',
          linkify: false,
          breaks: true,
          transformPastedText: true,
          transformCopiedText: false,
        }),
      ],
      content: value,
      autofocus: autoFocus && !sourceMode ? 'end' : false,
      editorProps: {
        attributes: {
          spellcheck: 'false',
          'data-user-content': '1',
          class: `tiptap-md-editor font-md-editor outline-none ${compact ? 'compact' : ''}`,
        },
        handleClick: (_view, _pos, event) => {
          const target = event.target as HTMLElement | null;
          const anchor = target?.closest('a');
          if (anchor && (event.ctrlKey || event.metaKey)) {
            const href = anchor.getAttribute('href');
            if (href && /^https?:\/\//i.test(href)) {
              event.preventDefault();
              void openExternalUrl(href);
              return true;
            }
          }
          return false;
        },
      },
      onUpdate: ({ editor: ed }) => {
        if (isInternalSyncRef.current) return;
        const md = getEditorMarkdown(ed);
        if (md !== valueRef.current) {
          lastEditorEmittedRef.current = md;
          onChangeRef.current(md);
        }
      },
      onBlur: () => {
        onBlurFlushRef.current?.();
      },
    },
    []
  );

  // Sync external value changes (item switch or edits in sourceMode) without marking dirty
  useEffect(() => {
    if (!editor || sourceMode) return;
    const currentMd = getEditorMarkdown(editor);
    if (value !== lastEditorEmittedRef.current && value !== currentMd) {
      isInternalSyncRef.current = true;
      editor.commands.setContent(value, false);
      lastEditorEmittedRef.current = getEditorMarkdown(editor);
      isInternalSyncRef.current = false;
    } else {
      lastEditorEmittedRef.current = currentMd;
    }
  }, [editor, value, sourceMode]);

  useEffect(() => {
    if (sourceMode && editor) {
      // Flush pending WYSIWYG state if needed when switching to source
      const md = getEditorMarkdown(editor);
      if (md !== valueRef.current && lastEditorEmittedRef.current !== valueRef.current) {
        lastEditorEmittedRef.current = md;
        onChangeRef.current(md);
      }
    }
  }, [sourceMode, editor]);

  if (sourceMode) {
    return (
      <textarea
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        onBlur={() => onBlurFlush?.()}
        spellCheck={false}
        style={fontSize ? { fontSize: `${fontSize}px` } : undefined}
        placeholder={placeholder}
        className={`font-md-editor h-full w-full resize-none rounded-xl border border-slate-900/10 bg-white/85 text-slate-800 outline-none focus:border-blue-500/50 dark:border-white/10 dark:bg-zinc-900/75 dark:text-slate-100 ${
          compact ? 'min-h-[140px] p-2.5 text-[12.5px]' : 'min-h-[260px] p-3.5 text-[13.5px]'
        }`}
      />
    );
  }

  return (
    <div
      data-user-content="1"
      style={fontSize ? { fontSize: `${fontSize}px` } : undefined}
      className={`relative min-h-full w-full cursor-text ${compact ? '' : 'px-1 py-0.5'}`}
    >
      {editor && (
        <BubbleMenu
          editor={editor}
          tippyOptions={{ duration: 120, placement: 'top' }}
          shouldShow={({ state }) => !state.selection.empty}
          className="flex items-center gap-0.5 rounded-xl border border-slate-900/12 bg-white/95 p-1 shadow-xl backdrop-blur-xl dark:border-white/14 dark:bg-zinc-900/95"
        >
          <button
            type="button"
            title="Bold (Ctrl+B)"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleBold().run();
            }}
            className={`rounded-lg p-1.5 transition-colors ${
              editor.isActive('bold')
                ? 'bg-blue-500 text-white'
                : 'text-slate-600 hover:bg-slate-900/8 dark:text-slate-200 dark:hover:bg-white/10'
            }`}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Italic (Ctrl+I)"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleItalic().run();
            }}
            className={`rounded-lg p-1.5 transition-colors ${
              editor.isActive('italic')
                ? 'bg-blue-500 text-white'
                : 'text-slate-600 hover:bg-slate-900/8 dark:text-slate-200 dark:hover:bg-white/10'
            }`}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Strikethrough"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleStrike().run();
            }}
            className={`rounded-lg p-1.5 transition-colors ${
              editor.isActive('strike')
                ? 'bg-blue-500 text-white'
                : 'text-slate-600 hover:bg-slate-900/8 dark:text-slate-200 dark:hover:bg-white/10'
            }`}
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Inline Code (Ctrl+E)"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleCode().run();
            }}
            className={`rounded-lg p-1.5 transition-colors ${
              editor.isActive('code')
                ? 'bg-blue-500 text-white'
                : 'text-slate-600 hover:bg-slate-900/8 dark:text-slate-200 dark:hover:bg-white/10'
            }`}
          >
            <Code className="h-3.5 w-3.5" />
          </button>
        </BubbleMenu>
      )}
      <EditorContent editor={editor} className="min-h-full w-full" />
    </div>
  );
};
