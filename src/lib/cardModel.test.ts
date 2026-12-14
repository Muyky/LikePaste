import { describe, expect, it } from 'vitest';
import type { ClipboardItem } from '../types';
import {
  buildCardSummaryText,
  computeRemainSeconds,
  findOcrSearchSnippet,
} from './cardModel';

function makeItem(overrides: Partial<ClipboardItem> = {}): ClipboardItem {
  return {
    id: 1,
    contentType: 'text',
    textContent: 'Hello   world\nline2',
    alias: null,
    ocrText: null,
    previewTitle: null,
    metadataJson: null,
    sourceApp: 'TestApp',
    sourceColor: '#3b82f6',
    sourceIcon: null,
    charCount: 19,
    contentHash: 'hash-1',
    isFavorite: false,
    isSensitive: false,
    hasRichSnapshot: false,
    expiresAt: null,
    createdAt: 1000,
    updatedAt: 1000,
    sortOrder: 0,
    pinboardIds: [],
    ...overrides,
  };
}

describe('cardModel', () => {
  it('builds localized summary text for sensitive, files, image, and plain text items', () => {
    expect(buildCardSummaryText(makeItem({ isSensitive: true }), false)).toContain('敏感内容已脱敏');
    expect(buildCardSummaryText(makeItem({ isSensitive: true }), true)).toContain('Sensitive masked');

    const singleFile = makeItem({ contentType: 'files', textContent: 'C:\\docs\\report.pdf' });
    expect(buildCardSummaryText(singleFile, false)).toBe('report.pdf');

    const multiFiles = makeItem({
      contentType: 'files',
      textContent: 'C:\\a\\one.png\nD:\\b\\two.png\nD:\\b\\three.png',
    });
    expect(buildCardSummaryText(multiFiles, false)).toBe('one.png 等 3 个文件');
    expect(buildCardSummaryText(multiFiles, true)).toBe('one.png + 2 more');

    expect(
      buildCardSummaryText(
        makeItem({ contentType: 'image', ocrText: '  Invoice   #42 ' }),
        false
      )
    ).toBe('[OCR] Invoice #42');
    expect(
      buildCardSummaryText(
        makeItem({ contentType: 'image', previewTitle: '800×600 · PNG' }),
        true
      )
    ).toBe('Image · 800×600 · PNG');
    expect(buildCardSummaryText(makeItem({ contentType: 'image' }), false)).toBe('剪贴板图片');

    expect(buildCardSummaryText(makeItem(), false)).toBe('Hello world line2');
  });

  it('finds direct and space-insensitive CJK OCR search snippets', () => {
    expect(findOcrSearchSnippet('Invoice total: $42.00 due', 'total')).toEqual({
      prefix: 'Invoice ',
      hit: 'total',
      suffix: ': $42.00 due',
    });

    const cjk = findOcrSearchSnippet(
      '\u6b22\u8fce\u4f7f\u7528 \u526a \u8d34 \u677f \u52a9\u624b\u5de5\u5177',
      '\u526a\u8d34\u677f'
    );
    expect(cjk).not.toBeNull();
    expect(cjk?.hit).toBe('\u526a \u8d34 \u677f');

    expect(findOcrSearchSnippet('abc', '   ')).toBeNull();
    expect(findOcrSearchSnippet('abc', 'xyz')).toBeNull();
    expect(findOcrSearchSnippet(null, 'abc')).toBeNull();
  });

  it('computes remaining seconds for sensitive TTLs', () => {
    expect(computeRemainSeconds(null, 1000)).toBeNull();
    expect(computeRemainSeconds(5500, 1000)).toBe(5);
    expect(computeRemainSeconds(500, 1000)).toBe(0);
  });
});
