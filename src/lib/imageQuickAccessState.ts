import type { ImageQuickAccessPayload } from '../types';

export interface QaStackCard extends ImageQuickAccessPayload {
  uid: string;
  closing?: boolean;
  statusMsg?: string | null;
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
