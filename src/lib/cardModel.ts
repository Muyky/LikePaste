import { parseFiles } from './itemUtils';
import type { ClipboardItem } from '../types';

export interface OcrSearchSnippet {
  prefix: string;
  hit: string;
  suffix: string;
}

export function buildCardSummaryText(item: ClipboardItem, isEn: boolean): string {
  if (item.isSensitive) {
    return isEn ? '•••••••••••• (Sensitive masked)' : '••••••••••••（敏感内容已脱敏）';
  }
  if (item.contentType === 'files') {
    const files = parseFiles(item);
    const first = files[0]?.split(/[/\\]/).pop() || item.textContent;
    return files.length > 1
      ? isEn
        ? `${first} + ${files.length - 1} more`
        : `${first} 等 ${files.length} 个文件`
      : first;
  }
  if (item.contentType === 'image') {
    if (item.ocrText) {
      return `[OCR] ${item.ocrText.replace(/\s+/g, ' ').trim()}`;
    }
    if (item.previewTitle) {
      return isEn ? `Image · ${item.previewTitle}` : `图片 · ${item.previewTitle}`;
    }
    return isEn ? 'Clipboard Image' : '剪贴板图片';
  }
  return item.textContent.replace(/\s+/g, ' ').trim();
}

export function findOcrSearchSnippet(
  ocrText: string | null | undefined,
  searchQuery: string
): OcrSearchSnippet | null {
  const q = searchQuery.trim();
  if (!q || !ocrText) return null;

  const lowerOcr = ocrText.toLowerCase();
  let idx = lowerOcr.indexOf(q.toLowerCase());
  let matchLen = q.length;

  if (idx === -1) {
    // Space-insensitive fallback match (handles CJK OCR with spaces)
    const qCompact = q.toLowerCase().replace(/\s+/g, '');
    if (qCompact.length > 0) {
      let compact = '';
      const mapOrig: number[] = [];
      for (let ci = 0; ci < lowerOcr.length; ci++) {
        if (!/\s/.test(lowerOcr[ci])) {
          compact += lowerOcr[ci];
          mapOrig.push(ci);
        }
      }
      const cIdx = compact.indexOf(qCompact);
      if (cIdx !== -1) {
        idx = mapOrig[cIdx];
        const endOrig = mapOrig[cIdx + qCompact.length - 1] ?? idx;
        matchLen = endOrig - idx + 1;
      }
    }
  }

  if (idx === -1) return null;

  const start = Math.max(0, idx - 14);
  const end = Math.min(ocrText.length, idx + matchLen + 22);
  const prefix = (start > 0 ? '…' : '') + ocrText.slice(start, idx).replace(/\s+/g, ' ');
  const hit = ocrText.slice(idx, idx + matchLen);
  const suffix =
    ocrText.slice(idx + matchLen, end).replace(/\s+/g, ' ') + (end < ocrText.length ? '…' : '');
  return { prefix, hit, suffix };
}

export function computeRemainSeconds(
  expiresAt: number | null | undefined,
  nowMs = Date.now()
): number | null {
  return expiresAt != null ? Math.max(0, Math.ceil((expiresAt - nowMs) / 1000)) : null;
}
