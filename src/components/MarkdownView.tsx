import React from 'react';
import katex from 'katex';
import { openExternalUrl } from '../lib/api';
import { highlightCodeHtml } from '../lib/highlight';

function hasExcessiveBraceDepth(expr: string, maxDepth = 40): boolean {
  let depth = 0;
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr.charCodeAt(i);
    if (ch === 123) {
      depth += 1;
      if (depth > maxDepth) return true;
    } else if (ch === 125 && depth > 0) {
      depth -= 1;
    }
  }
  return false;
}

function renderKatexHtml(expr: string, displayMode: boolean): string {
  const trimmed = expr.trim();
  if (!trimmed || trimmed.length > 4096 || hasExcessiveBraceDepth(trimmed)) {
    return '';
  }
  try {
    return katex.renderToString(trimmed, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return '';
  }
}

export function hasLatexMath(text: string): boolean {
  const t = text.trim();
  if (t.length < 4) return false;
  if (/\$\$[\s\S]+?\$\$/.test(t)) return true;
  if (/\\\[[\s\S]+?\\\]/.test(t)) return true;
  if (/\\\(.+?\\\)/.test(t)) return true;
  if (/\\begin\{(equation|align|aligned|gather|matrix|pmatrix|bmatrix|vmatrix|cases)\*?\}/.test(t)) {
    return true;
  }
  // Inline $...$ containing clear LaTeX syntax (commands, superscript/subscript, or operators)
  if (/\$(?!\s)(?:[^$\n]*?(?:\\[a-zA-Z]+|[_^]\{?[^}\s]+\}?))[^$\n]*?(?<!\s)\$/.test(t)) {
    return true;
  }
  return false;
}

/// Converts a LaTeX math string (single formula or text with $$...$$ / \[...\] / $...$)
/// into standard W3C MathML HTML fragment that Microsoft Word natively converts into an editable Word Equation.
export function latexToWordMathML(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  let expr = t;
  const blockDollar = /^\$\$([\s\S]+?)\$\$$/.exec(t);
  const blockBracket = /^\\\[([\s\S]+?)\\\]$/.exec(t);
  const inlineParen = /^\\\(([\s\S]+?)\\\)$/.exec(t);
  const inlineDollar = /^\$([^$\n]+)\$$/.exec(t);

  if (blockDollar) {
    expr = blockDollar[1].trim();
  } else if (blockBracket) {
    expr = blockBracket[1].trim();
  } else if (inlineParen) {
    expr = inlineParen[1].trim();
  } else if (inlineDollar) {
    expr = inlineDollar[1].trim();
  } else {
    // Extract first formula block if mixed with prose
    const firstBlock =
      /\$\$([\s\S]+?)\$\$/.exec(t) ||
      /\\\[([\s\S]+?)\\\]/.exec(t) ||
      /\\\(([\s\S]+?)\\\)/.exec(t) ||
      /\$(?!\s)([^$\n]*?(?:\\[a-zA-Z]+|[_^]\{?[^}\s]+\}?)[^$\n]*?)(?<!\s)\$/.exec(t);
    if (firstBlock) {
      expr = firstBlock[1].trim();
    }
  }

  try {
    const rendered = katex.renderToString(expr, {
      displayMode: true,
      output: 'mathml',
      throwOnError: false,
      strict: false,
    });
    const m = /<math[\s\S]*?<\/math>/.exec(rendered);
    return m ? m[0] : rendered;
  } catch {
    return null;
  }
}

export function looksLikeMarkdown(text: string): boolean {
  const t = text.trim();
  if (t.length < 6) return false;
  if (hasLatexMath(t)) return true;
  if (t.length < 12) return false;

  // Reject obvious code snippets (Python # comments, SQL pipes, JSON, C-like braces)
  if (/^(import |from |def |class |SELECT |INSERT |UPDATE |CREATE |\{|\[)/i.test(t)) {
    return false;
  }

  let score = 0;
  if (/^#{1,6}\s+[^\s#].+/m.test(t)) score += 2;
  if (/```[\s\S]*?```/.test(t)) score += 3;
  if (/^\s*[-*+]\s+\[[ xX]\]\s+.+/m.test(t)) score += 3;
  if (/\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(t)) score += 2;
  if (/^\|.+\|\s*\n\|[\s:|-]+\|/m.test(t)) score += 3;
  if (/\*\*[^*\n]{2,}\*\*/.test(t)) score += 1;
  if (/^>\s+.+/m.test(t)) score += 1;
  return score >= 3;
}

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern =
    /(`[^`]+`|\\\((?:[^\\]|\\[^)])+?\\\)|\$(?!\s)(?:\\\$|[^$\n])+?(?<!\s)\$|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="font-code-modern rounded bg-slate-900/8 px-1.5 py-0.5 text-[11.5px] text-rose-600 dark:bg-white/12 dark:text-rose-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      const expr = token.slice(2, -2);
      nodes.push(
        <span
          key={key++}
          className="mx-0.5 inline-block align-middle"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, false) }}
        />
      );
    } else if (token.startsWith('$') && token.endsWith('$') && token.length > 2) {
      const expr = token.slice(1, -1);
      // Avoid treating plain currency numbers like "$100" or "$12.50" as math
      if (/^\d+(?:[.,]\d+)?$/.test(expr.trim())) {
        nodes.push(token);
      } else {
        nodes.push(
          <span
            key={key++}
            className="mx-0.5 inline-block align-middle"
            dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, false) }}
          />
        );
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-slate-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('[')) {
      const m = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(token);
      if (m) {
        const [, label, href] = m;
        nodes.push(
          <a
            key={key++}
            href={href}
            onClick={(e) => {
              e.preventDefault();
              void openExternalUrl(href);
            }}
            className="text-blue-600 underline decoration-blue-500/40 underline-offset-2 hover:text-blue-500 dark:text-blue-400"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

interface MarkdownViewProps {
  content: string;
  className?: string;
  compact?: boolean;
  onToggleTask?: (taskIndex: number) => void;
}

const MarkdownViewInner: React.FC<MarkdownViewProps> = ({
  content,
  className = '',
  compact = false,
  onToggleTask,
}) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;
  let taskCounter = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Block LaTeX Math: $$ ... $$ or \[ ... \] or \begin{...} ... \end{...}
    const trimmedLine = line.trim();
    if (trimmedLine.startsWith('$$')) {
      let expr = '';
      if (trimmedLine.length > 4 && trimmedLine.endsWith('$$')) {
        expr = trimmedLine.slice(2, -2);
        i++;
      } else {
        const mathLines: string[] = [];
        const rest = trimmedLine.slice(2).trim();
        if (rest) mathLines.push(rest);
        i++;
        while (i < lines.length && !lines[i].trim().endsWith('$$')) {
          mathLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          const closing = lines[i].trim().slice(0, -2).trim();
          if (closing) mathLines.push(closing);
          i++;
        }
        expr = mathLines.join('\n');
      }
      blocks.push(
        <div
          key={key++}
          className="shelf-scroll my-2.5 overflow-x-auto rounded-xl bg-slate-900/[0.03] px-4 py-2.5 text-center dark:bg-white/[0.04]"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, true) }}
        />
      );
      continue;
    }

    if (trimmedLine.startsWith('\\[')) {
      let expr = '';
      if (trimmedLine.length > 4 && trimmedLine.endsWith('\\]')) {
        expr = trimmedLine.slice(2, -2);
        i++;
      } else {
        const mathLines: string[] = [];
        const rest = trimmedLine.slice(2).trim();
        if (rest) mathLines.push(rest);
        i++;
        while (i < lines.length && !lines[i].trim().endsWith('\\]')) {
          mathLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          const closing = lines[i].trim().slice(0, -2).trim();
          if (closing) mathLines.push(closing);
          i++;
        }
        expr = mathLines.join('\n');
      }
      blocks.push(
        <div
          key={key++}
          className="shelf-scroll my-2.5 overflow-x-auto rounded-xl bg-slate-900/[0.03] px-4 py-2.5 text-center dark:bg-white/[0.04]"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, true) }}
        />
      );
      continue;
    }

    const beginMatch =
      /^\\begin\{(equation|align|aligned|gather|matrix|pmatrix|bmatrix|vmatrix|cases)\*?\}/.exec(
        trimmedLine
      );
    if (beginMatch) {
      const envName = beginMatch[1];
      const mathLines: string[] = [line];
      const endRe = new RegExp(`\\\\end\\{${envName}\\*?\\}`);
      if (!endRe.test(trimmedLine)) {
        i++;
        while (i < lines.length) {
          mathLines.push(lines[i]);
          if (endRe.test(lines[i])) {
            i++;
            break;
          }
          i++;
        }
      } else {
        i++;
      }
      blocks.push(
        <div
          key={key++}
          className="shelf-scroll my-2.5 overflow-x-auto rounded-xl bg-slate-900/[0.03] px-4 py-2.5 text-center dark:bg-white/[0.04]"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(mathLines.join('\n'), true) }}
        />
      );
      continue;
    }

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <div
          key={key++}
          className="my-2 overflow-hidden rounded-xl border border-slate-900/8 bg-slate-900/[0.04] dark:border-white/10 dark:bg-black/40"
        >
          {lang && (
            <div className="font-code-modern border-b border-slate-900/6 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:border-white/8">
              {lang}
            </div>
          )}
          <pre className="font-code-modern overflow-x-auto p-3 text-[12px] text-slate-800 select-text dark:text-slate-100">
            <code
              className="hljs"
              dangerouslySetInnerHTML={{ __html: highlightCodeHtml(codeLines.join('\n'), lang) }}
            />
          </pre>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      blocks.push(<hr key={key++} className="my-3 border-slate-900/10 dark:border-white/12" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const sizeCls =
        level === 1
          ? 'text-lg font-bold mt-2 mb-1.5'
          : level === 2
            ? 'text-base font-bold mt-2 mb-1'
            : 'text-sm font-semibold mt-1.5 mb-1';
      blocks.push(
        <div key={key++} className={`${sizeCls} tracking-tight text-slate-900 dark:text-white`}>
          {renderInline(text)}
        </div>
      );
      i++;
      continue;
    }

    // GFM Table
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])
    ) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={key++}
          className="my-2 overflow-x-auto rounded-xl border border-slate-900/10 dark:border-white/10"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-900/[0.04] dark:bg-white/[0.06]">
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="border-b border-slate-900/8 px-3 py-1.5 font-semibold text-slate-800 dark:border-white/10 dark:text-slate-100"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-t border-slate-900/6 dark:border-white/6">
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-3 py-1.5 text-slate-700 dark:text-slate-200"
                    >
                      {renderInline(row[cIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={key++}
          className="my-2 border-l-3 border-blue-500/60 bg-blue-500/[0.05] py-1.5 pr-3 pl-3 text-xs text-slate-600 italic dark:text-slate-300"
        >
          {qLines.map((ql, idx) => (
            <div key={idx}>{renderInline(ql)}</div>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list & GitHub Task List (- [x] / - [ ])
    if (/^\s*[-*+]\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      const hasTask = listItems.some((li) => /^\[[ xX]\]\s+/.test(li));
      blocks.push(
        <ul
          key={key++}
          className={
            hasTask
              ? 'my-1.5 list-none space-y-1.5 pl-1 text-[13px] leading-relaxed'
              : 'my-1.5 list-disc space-y-1 pl-5 text-[13px] leading-relaxed'
          }
        >
          {listItems.map((li, idx) => {
            const taskMatch = /^\[([ xX])\]\s+(.*)$/.exec(li);
            if (taskMatch) {
              const checked = taskMatch[1].toLowerCase() === 'x';
              const currentTaskIdx = taskCounter++;
              return (
                <li key={idx} className="flex items-start gap-2">
                  {onToggleTask ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleTask(currentTaskIdx);
                      }}
                      title={checked ? '取消完成' : '标记为已完成'}
                      className={[
                        'mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold transition-colors',
                        checked
                          ? 'border-blue-500 bg-blue-500 text-white hover:bg-blue-600'
                          : 'border-slate-400/60 bg-transparent text-transparent hover:border-blue-500 dark:border-white/25',
                      ].join(' ')}
                    >
                      ✓
                    </button>
                  ) : (
                    <span
                      className={[
                        'mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold',
                        checked
                          ? 'border-blue-500 bg-blue-500 text-white'
                          : 'border-slate-400/60 bg-transparent text-transparent dark:border-white/25',
                      ].join(' ')}
                    >
                      ✓
                    </span>
                  )}
                  <span className={checked ? 'line-through opacity-65' : undefined}>
                    {renderInline(taskMatch[2])}
                  </span>
                </li>
              );
            }
            return <li key={idx}>{renderInline(li)}</li>;
          })}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const startMatch = /^\s*(\d+)\.\s+/.exec(line);
      const startNum = startMatch ? Number(startMatch[1]) : 1;
      const listItems: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol
          key={key++}
          start={startNum !== 1 ? startNum : undefined}
          className="my-1.5 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed"
        >
          {listItems.map((li, idx) => (
            <li key={idx}>{renderInline(li)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Empty line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,6}\s+/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith('>')
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={key++} className="my-1.5 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
        {paraLines.map((pl, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(pl)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div data-user-content="1" className={`font-md-editor select-text break-words ${compact ? 'md-view-compact' : ''} ${className}`}>{blocks}</div>;
};

export const MarkdownView = React.memo(MarkdownViewInner);
