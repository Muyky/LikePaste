import { getSettings, subscribeSettingsUpdated } from './api';

export const DEFAULT_UI_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "Microsoft YaHei UI", sans-serif';

export const DEFAULT_CODE_FONT_STACK =
  '"JetBrains Mono", "Cascadia Code", "Fira Code", "SF Mono", "Consolas", "Microsoft YaHei UI", monospace';

export interface FontPreset {
  id: string;
  label: string;
  family: string;
}

export const UI_FONT_PRESETS: readonly FontPreset[] = [
  { id: 'system', label: '系统默认', family: '' },
  { id: 'ms-yahei-ui', label: '微软雅黑 UI', family: 'Microsoft YaHei UI' },
  { id: 'segoe-ui-var', label: 'Segoe UI Variable', family: 'Segoe UI Variable' },
  { id: 'pingfang-sc', label: '苹方 PingFang SC', family: 'PingFang SC' },
  { id: 'noto-sans-sc', label: '思源黑体 Noto Sans SC', family: 'Noto Sans SC' },
  { id: 'harmony-sans-sc', label: '鸿蒙黑体 HarmonyOS Sans SC', family: 'HarmonyOS Sans SC' },
  { id: 'lxgw-wenkai', label: '霞鹜文楷 LXGW WenKai', family: 'LXGW WenKai' },
];

export const CODE_FONT_PRESETS: readonly FontPreset[] = [
  { id: 'default-mono', label: '默认等宽', family: '' },
  { id: 'jetbrains-mono', label: 'JetBrains Mono', family: 'JetBrains Mono' },
  { id: 'cascadia-code', label: 'Cascadia Code', family: 'Cascadia Code' },
  { id: 'consolas', label: 'Consolas', family: 'Consolas' },
  { id: 'fira-code', label: 'Fira Code', family: 'Fira Code' },
  { id: 'sarasa-term-sc', label: '更纱黑体 Sarasa Term SC', family: 'Sarasa Term SC' },
];

export const DEFAULT_FONT_SIZE = 13;
export const FONT_SIZE_MIN = 11;
export const FONT_SIZE_MAX = 18;

export interface FontSizePreset {
  id: 'compact' | 'standard' | 'comfortable' | 'large';
  label: string;
  size: number;
}

export const FONT_SIZE_PRESETS: readonly FontSizePreset[] = [
  { id: 'compact', label: '紧凑', size: 12 },
  { id: 'standard', label: '标准', size: 13 },
  { id: 'comfortable', label: '舒适', size: 14 },
  { id: 'large', label: '大号', size: 16 },
];

export interface FontScaleMetrics {
  baseSize: number;
  uiScale: number;
  cardTextSize: number;
  cardCompactSize: number;
  cardCodeSize: number;
  qlTextSize: number;
  qlCodeSize: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeFontScaleMetrics(
  fontSize: number | undefined,
  availWidth?: number,
  availHeight?: number
): FontScaleMetrics {
  const raw = typeof fontSize === 'number' && Number.isFinite(fontSize) ? fontSize : DEFAULT_FONT_SIZE;
  const baseSize = clamp(Math.round(raw), FONT_SIZE_MIN, FONT_SIZE_MAX);
  const scale = baseSize / DEFAULT_FONT_SIZE;

  const isCompactScreen =
    (typeof availHeight === 'number' && availHeight > 0 && availHeight < 820) ||
    (typeof availWidth === 'number' && availWidth > 0 && availWidth < 1400);

  const maxUiScale = isCompactScreen ? 1.1 : 1.16;
  const maxCardBody = isCompactScreen ? 15.5 : 17;
  const maxCardCode = isCompactScreen ? 14.5 : 16;

  return {
    baseSize,
    uiScale: Number(clamp(1 + (scale - 1) * 0.42, 0.9, maxUiScale).toFixed(4)),
    cardTextSize: Number(clamp(12.5 * scale, 10.5, maxCardBody).toFixed(2)),
    cardCompactSize: Number(clamp(12 * scale, 10.5, maxCardBody - 0.5).toFixed(2)),
    cardCodeSize: Number(clamp(11.5 * scale, 10, maxCardCode).toFixed(2)),
    qlTextSize: Number(clamp(13.5 * scale, 11.5, 18.5).toFixed(2)),
    qlCodeSize: Number(clamp(12.5 * scale, 10.5, 17.5).toFixed(2)),
  };
}

function sanitizeFontName(name?: string | null): string {
  if (!name) return '';
  return name.replace(/["'`;\r\n]/g, '').trim();
}

export function buildFontStack(fontFamily: string | undefined, fallbackStack: string): string {
  const clean = sanitizeFontName(fontFamily);
  if (!clean) return fallbackStack;
  return `"${clean}", ${fallbackStack}`;
}

export function applyFontPreferences(
  fontFamily?: string,
  codeFontFamily?: string,
  fontSize?: number
): void {
  const root = document.documentElement;
  root.style.setProperty('--app-font-ui', buildFontStack(fontFamily, DEFAULT_UI_FONT_STACK));
  root.style.setProperty('--app-font-mono', buildFontStack(codeFontFamily, DEFAULT_CODE_FONT_STACK));

  const m = computeFontScaleMetrics(
    fontSize,
    typeof window !== 'undefined' ? window.screen?.availWidth : undefined,
    typeof window !== 'undefined' ? window.screen?.availHeight : undefined
  );
  root.style.setProperty('--app-font-size', `${m.baseSize}px`);
  root.style.setProperty('--app-ui-scale', `${m.uiScale}`);
  root.style.setProperty('--app-card-text-size', `${m.cardTextSize}px`);
  root.style.setProperty('--app-card-compact-size', `${m.cardCompactSize}px`);
  root.style.setProperty('--app-card-code-size', `${m.cardCodeSize}px`);
  root.style.setProperty('--app-ql-text-size', `${m.qlTextSize}px`);
  root.style.setProperty('--app-ql-code-size', `${m.qlCodeSize}px`);
}

let initialized = false;
let latestPrefs: { fontFamily?: string; codeFontFamily?: string; fontSize?: number } = {
  fontFamily: '',
  codeFontFamily: '',
  fontSize: DEFAULT_FONT_SIZE,
};

export function initGlobalFontSync(): void {
  if (initialized) return;
  initialized = true;
  applyFontPreferences('', '', DEFAULT_FONT_SIZE);
  void getSettings()
    .then((s) => {
      latestPrefs = { fontFamily: s.fontFamily, codeFontFamily: s.codeFontFamily, fontSize: s.fontSize };
      applyFontPreferences(s.fontFamily, s.codeFontFamily, s.fontSize);
    })
    .catch(() => {});
  void subscribeSettingsUpdated((s) => {
    latestPrefs = { fontFamily: s.fontFamily, codeFontFamily: s.codeFontFamily, fontSize: s.fontSize };
    applyFontPreferences(s.fontFamily, s.codeFontFamily, s.fontSize);
  }).catch(() => {});
  let resizeTimer: number | null = null;
  window.addEventListener('resize', () => {
    if (resizeTimer !== null) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      applyFontPreferences(latestPrefs.fontFamily, latestPrefs.codeFontFamily, latestPrefs.fontSize);
    }, 150);
  });
}
