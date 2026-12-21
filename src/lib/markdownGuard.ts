/**
 * Detects Markdown constructs (GFM tables and LaTeX display math blocks)
 * that TipTap StarterKit does not natively round-trip without losing structure.
 * When detected, editors automatically fall back to source mode to preserve content.
 */
export function hasComplexMarkdown(text: string): boolean {
  if (!text) return false;
  const normalized = text.replace(/\r\n/g, '\n');

  // Block LaTeX math: $$...$$, \[...\], or \begin{...}
  if (
    /\$\$/.test(normalized) ||
    /\\\[/.test(normalized) ||
    /\\begin\{(equation|align|aligned|gather|matrix|pmatrix|bmatrix|vmatrix|cases)\*?\}/.test(
      normalized
    )
  ) {
    return true;
  }

  // GFM Table: header row containing '|' followed immediately by separator row
  const lines = normalized.split('\n');
  for (let i = 0; i + 1 < lines.length; i += 1) {
    const header = lines[i].trim();
    const sep = lines[i + 1].trim();
    if (
      header.includes('|') &&
      /^\|?[\s:-]+\|[\s|:-]*$/.test(sep) &&
      sep.includes('-')
    ) {
      return true;
    }
  }

  return false;
}
