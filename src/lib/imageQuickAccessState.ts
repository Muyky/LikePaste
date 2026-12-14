import type { ImageQuickAccessPayload } from '../types';

export interface QaStackCard extends ImageQuickAccessPayload {
  uid: string;
  closing?: boolean;
  statusMsg?: string | null;
}

export const QA_CARD_GAP = 12;
export const QA_SHADOW_PAD = 32; // 16px transparent margin on each side so soft outer shadow never clips
export const QA_HEADER_EXTRA = 40; // sticky pill bar (~28px) + flex gap (12px)

export function computeCardDisplaySize(
  imgW: number,
  imgH: number,
  compact = false,
  scale = 1
): { w: number; h: number } {
  const s = Math.max(0.58, Math.min(1, scale));
  if (!imgW || !imgH) {
    return compact
      ? { w: Math.round(220 * s), h: Math.round(132 * s) }
      : { w: Math.round(240 * s), h: Math.round(152 * s) };
  }
  const maxW = Math.round((compact ? 260 : 300) * s);
  const maxH = Math.round((compact ? 156 : 240) * s);
  const minW = Math.round((compact ? 156 : 184) * s);
  const minH = Math.round((compact ? 88 : 112) * s);
  const fit = Math.min(maxW / imgW, maxH / imgH, 1);
  let w = imgW * fit;
  let h = imgH * fit;
  if (w < minW && h < minH) {
    const up = Math.min(Math.max(minW / w, minH / h), Math.min(maxW / w, maxH / h));
    w *= up;
    h *= up;
  }
  return {
    w: Math.round(Math.max(minW, Math.min(maxW, w))),
    h: Math.round(Math.max(minH, Math.min(maxH, h))),
  };
}

export interface QaStackLayout {
  compactMode: boolean;
  scale: number;
  width: number;
  height: number;
  needsScroll: boolean;
}

export function computeQaStackLayout(
  cards: ReadonlyArray<{ width: number; height: number }>,
  activeCount: number,
  hasBannerError: boolean,
  availScreenHeight: number
): QaStackLayout {
  if (cards.length === 0) {
    return { compactMode: false, scale: 1, width: 0, height: 0, needsScroll: false };
  }
  const compactMode = activeCount >= 3;
  const headerExtra = activeCount >= 2 || hasBannerError ? QA_HEADER_EXTRA : 0;
  const gapsH = Math.max(0, cards.length - 1) * QA_CARD_GAP;
  const availBudget = Math.max(360, Math.floor((availScreenHeight || 900) * 0.8));

  const baseSizes = cards.map((c) => computeCardDisplaySize(c.width, c.height, compactMode, 1));
  const rawCardsH = baseSizes.reduce((acc, s) => acc + s.h, 0);
  const maxCardsBudget = availBudget - QA_SHADOW_PAD - headerExtra - gapsH;

  let scale = 1;
  if (rawCardsH > maxCardsBudget && rawCardsH > 0) {
    scale = Math.max(0.62, Math.min(1, maxCardsBudget / rawCardsH));
  }

  const scaledSizes = cards.map((c) =>
    computeCardDisplaySize(c.width, c.height, compactMode, scale)
  );
  const maxW = Math.max(...scaledSizes.map((s) => s.w));
  const totalH =
    scaledSizes.reduce((acc, s) => acc + s.h, 0) + gapsH + headerExtra + QA_SHADOW_PAD;
  const needsScroll = cards.length > 1 && totalH > availBudget;

  return {
    compactMode,
    scale,
    width: maxW + QA_SHADOW_PAD,
    height: needsScroll ? availBudget : totalH,
    needsScroll,
  };
}

export function formatPinErrorMessage(err: unknown, language: 'zh-CN' | 'en-US'): string {
  const raw = String(err ?? '');
  if (raw.includes('MAX_PINNED_CARDS') || raw.includes('10')) {
    return language === 'en-US' ? 'Max 10 pinned cards reached' : '最多同时钉住 10 张卡片';
  }
  return language === 'en-US' ? 'Pin failed' : '贴图失败';
}

export function mergeQaBatch(
  prev: QaStackCard[],
  batch: ImageQuickAccessPayload[],
  maxCards: number,
  now = Date.now()
): QaStackCard[] {
  if (batch.length === 0) return prev;
  const cap = Math.max(1, Math.min(8, maxCards));
  const batchIds = new Set(batch.map((b) => b.itemId));
  const filtered = prev.filter((c) => !c.closing && !batchIds.has(c.itemId));
  const additions: QaStackCard[] = batch.map((next, idx) => ({
    ...next,
    uid: `${next.itemId}-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
  }));
  return [...filtered, ...additions].slice(-cap);
}

export function applyPinAllOutcome(
  prev: QaStackCard[],
  succeededUids: ReadonlySet<string>,
  failedUids: ReadonlySet<string>,
  failBadge: string
): QaStackCard[] {
  return prev
    .filter((c) => !succeededUids.has(c.uid))
    .map((c) => (failedUids.has(c.uid) ? { ...c, statusMsg: failBadge } : c));
}
