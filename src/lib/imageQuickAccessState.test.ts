import { describe, expect, it } from 'vitest';
import type { ImageQuickAccessPayload } from '../types';
import {
  applyPinAllOutcome,
  computeQaStackLayout,
  formatPinErrorMessage,
  mergeQaBatch,
  type QaStackCard,
} from './imageQuickAccessState';

function makePayload(id: number): ImageQuickAccessPayload {
  return {
    itemId: id,
    imagePath: `img_${id}.png`,
    width: 400,
    height: 300,
    sourceApp: 'SnippingTool',
    durationMs: 5000,
  };
}

describe('imageQuickAccessState', () => {
  it('merges a 5-image pending batch using configured maxCards=5 without truncating to 3', () => {
    const batch = [1, 2, 3, 4, 5].map(makePayload);
    const merged = mergeQaBatch([], batch, 5, 1000);
    expect(merged.map((c) => c.itemId)).toEqual([1, 2, 3, 4, 5]);
  });

  it('deduplicates repeated itemIds, drops closing cards, and respects maxCards cap', () => {
    const prev: QaStackCard[] = [
      { ...makePayload(1), uid: 'u1' },
      { ...makePayload(2), uid: 'u2', closing: true },
      { ...makePayload(3), uid: 'u3' },
    ];
    const merged = mergeQaBatch(prev, [makePayload(3), makePayload(4), makePayload(5)], 3, 2000);
    expect(merged.map((c) => c.itemId)).toEqual([1, 3, 4, 5].slice(-3));
    expect(merged.some((c) => c.uid === 'u2')).toBe(false);
  });

  it('removes succeeded cards in one batch and marks failed cards with error badge', () => {
    const cards: QaStackCard[] = [
      { ...makePayload(1), uid: 'u1' },
      { ...makePayload(2), uid: 'u2' },
      { ...makePayload(3), uid: 'u3' },
    ];
    const badge = formatPinErrorMessage(
      new Error('桌面最多同时钉住 10 张卡片，请先关闭部分卡片'),
      'zh-CN'
    );
    const next = applyPinAllOutcome(cards, new Set(['u1', 'u3']), new Set(['u2']), badge);
    expect(next).toHaveLength(1);
    expect(next[0].uid).toBe('u2');
    expect(next[0].statusMsg).toBe('最多同时钉住 10 张卡片');
    expect(formatPinErrorMessage(new Error('MAX_PINNED_CARDS'), 'en-US')).toBe(
      'Max 10 pinned cards reached'
    );
  });

  it('never enables scroll for a single image and only scrolls when multi-card stack exceeds screen budget', () => {
    const single = computeQaStackLayout([{ width: 1920, height: 1080 }], 1, false, 900);
    expect(single.needsScroll).toBe(false);
    expect(single.compactMode).toBe(false);
    expect(single.height).toBeGreaterThan(140);

    const threeNormal = computeQaStackLayout(
      [
        { width: 800, height: 600 },
        { width: 800, height: 600 },
        { width: 800, height: 600 },
      ],
      3,
      false,
      900
    );
    expect(threeNormal.compactMode).toBe(true);
    expect(threeNormal.needsScroll).toBe(false);

    const eightTallSmallScreen = computeQaStackLayout(
      Array.from({ length: 8 }, () => ({ width: 400, height: 900 })),
      8,
      false,
      600
    );
    expect(eightTallSmallScreen.needsScroll).toBe(true);
    expect(eightTallSmallScreen.height).toBe(480);
  });
});
