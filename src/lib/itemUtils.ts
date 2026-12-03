import React from 'react';
import {
  Code2,
  FileText,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Palette,
} from 'lucide-react';
import type { ClipboardItem, ContentType } from '../types';

export const TYPE_META: Record<
  ContentType,
  { label: string; color: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  text: { label: '文本', color: '#3B82F6', Icon: FileText },
  code: { label: '代码', color: '#6366F1', Icon: Code2 },
  link: { label: '链接', color: '#0EA5E9', Icon: Globe },
  color: { label: '颜色', color: '#EC4899', Icon: Palette },
  image: { label: '图片', color: '#8B5CF6', Icon: ImageIcon },
  files: { label: '文件', color: '#F59E0B', Icon: FolderOpen },
};

export function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} 天前`;
}

export function getContrastText(hex: string): string {
  const clean = hex.trim().replace('#', '');
  if (clean.length !== 6 && clean.length !== 3) return '#FFFFFF';
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0F172A' : '#FFFFFF';
}

export function parseFiles(item: ClipboardItem): string[] {
  try {
    if (item.metadataJson) {
      const parsed = JSON.parse(item.metadataJson) as { files?: string[] };
      if (Array.isArray(parsed.files)) return parsed.files;
    }
  } catch {
    // fallback
  }
  return item.textContent.split('\n').filter(Boolean);
}

export function getItemDisplayTitle(item: ClipboardItem): string {
  if (item.alias) return item.alias;
  if (item.contentType === 'code' && item.previewTitle) return item.previewTitle;
  return TYPE_META[item.contentType].label;
}
