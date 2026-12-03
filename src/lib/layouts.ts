import type { LayoutMode } from '../types';

export interface LayoutModeOption {
  id: LayoutMode;
  label: string;
  shortLabel: string;
  group: string;
  desc: string;
}

export const LAYOUT_MODE_OPTIONS: LayoutModeOption[] = [
  {
    id: 'bottom',
    label: '底部横向流',
    shortLabel: '底部横向',
    group: '横向卡片流',
    desc: '经典 macOS Paste 样式，贴合屏幕底部呼出',
  },
  {
    id: 'top',
    label: '顶部横向流',
    shortLabel: '顶部横向',
    group: '横向卡片流',
    desc: '贴合屏幕顶部下滑呼出，不遮挡底部任务栏',
  },
  {
    id: 'side-right',
    label: '右侧边抽屉',
    shortLabel: '右侧抽屉',
    group: '侧边抽屉',
    desc: '贴屏幕右侧全高滑出，竖向紧凑流，适合带鱼屏/写代码',
  },
  {
    id: 'side-left',
    label: '左侧边抽屉',
    shortLabel: '左侧抽屉',
    group: '侧边抽屉',
    desc: '贴屏幕左侧全高滑出，与右侧工作区并排对照',
  },
  {
    id: 'center-spotlight',
    label: '居中双栏聚焦',
    shortLabel: '居中双栏',
    group: '居中双栏',
    desc: '屏幕正中弹出，左栏高密列表 + 右栏实时大图/全文预览',
  },
  {
    id: 'cursor-popover',
    label: '鼠标就近浮窗',
    shortLabel: '跟随鼠标',
    group: '鼠标浮窗',
    desc: '在鼠标指针旁就近弹出紧凑浮窗，智能防出界零眼球移动',
  },
];

export const LAYOUT_CYCLE_ORDER: LayoutMode[] = [
  'bottom',
  'top',
  'side-right',
  'side-left',
  'center-spotlight',
  'cursor-popover',
];

export function getLayoutOption(mode: LayoutMode): LayoutModeOption {
  return LAYOUT_MODE_OPTIONS.find((o) => o.id === mode) ?? LAYOUT_MODE_OPTIONS[0];
}

export function getNextLayoutMode(current: LayoutMode): LayoutMode {
  const idx = LAYOUT_CYCLE_ORDER.indexOf(current);
  if (idx === -1) return 'bottom';
  return LAYOUT_CYCLE_ORDER[(idx + 1) % LAYOUT_CYCLE_ORDER.length];
}

export function isHorizontalShelf(mode: LayoutMode): boolean {
  return mode === 'bottom' || mode === 'top';
}

export function getLayoutAnimationClass(mode: LayoutMode): string {
  switch (mode) {
    case 'top':
      return 'animate-layout-top';
    case 'side-right':
      return 'animate-layout-side-right';
    case 'side-left':
      return 'animate-layout-side-left';
    case 'center-spotlight':
      return 'animate-layout-center-spotlight';
    case 'cursor-popover':
      return 'animate-layout-cursor-popover';
    default:
      return 'animate-layout-bottom';
  }
}
