import { describe, expect, it } from 'vitest';
import { hasComplexMarkdown } from './markdownGuard';

describe('markdownGuard', () => {
  it('returns false for plain text, headings, lists, and currency', () => {
    expect(hasComplexMarkdown('')).toBe(false);
    expect(hasComplexMarkdown('# Hello\n- item 1\n- item 2\nPrice: $100 and $12.50')).toBe(false);
    expect(hasComplexMarkdown('```ts\nconst a = 1 | 2;\n```')).toBe(false);
  });

  it('detects GFM tables', () => {
    const table = '| Name | Value |\n| --- | --- |\n| Alpha | 1 |';
    expect(hasComplexMarkdown(table)).toBe(true);
    expect(hasComplexMarkdown('Col A | Col B\n--- | ---\n1 | 2')).toBe(true);
  });

  it('detects LaTeX math blocks', () => {
    expect(hasComplexMarkdown('Before\n$$\nE = mc^2\n$$\nAfter')).toBe(true);
    expect(hasComplexMarkdown('Formula: \\[a^2 + b^2 = c^2\\]')).toBe(true);
    expect(hasComplexMarkdown('\\begin{align}\nx &= 1\n\\end{align}')).toBe(true);
  });
});
