import React, { Suspense, lazy, useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { CopyToastView, type DragGhostState } from './CopyToastView';
import { PopupMenuWindow } from './PopupMenuWindow';
import type { ClipboardItem } from '../types';

const LazySmartActionWindow = lazy(() =>
  import('./SmartActionWindow').then((m) => ({ default: m.SmartActionWindow }))
);
const LazyImageQuickAccessWindow = lazy(() =>
  import('./ImageQuickAccessWindow').then((m) => ({ default: m.ImageQuickAccessWindow }))
);

export type OverlayHostMode =
  | 'idle'
  | 'toast'
  | 'drag-ghost'
  | 'smart-action'
  | 'image-quick-access'
  | 'popup-menu';

interface OverlayModeEventPayload {
  mode: OverlayHostMode;
  gen: number;
  payload?: unknown;
}

export const OverlayHostWindow: React.FC = () => {
  const [mode, setMode] = useState<OverlayHostMode>('idle');
  const [gen, setGen] = useState<number>(0);
  const [initialToastItem, setInitialToastItem] = useState<ClipboardItem | null>(null);
  const [initialSystemNotice, setInitialSystemNotice] = useState<string | null>(null);
  const [initialDragGhost, setInitialDragGhost] = useState<DragGhostState | null>(null);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    let unlisten: (() => void) | null = null;
    void getCurrentWindow()
      .listen<OverlayModeEventPayload>('overlay-mode', (ev) => {
        const nextMode = ev.payload?.mode ?? 'idle';
        const nextGen = ev.payload?.gen ?? 0;
        const p = ev.payload?.payload as Record<string, unknown> | undefined;

        if (nextMode === 'toast') {
          setInitialDragGhost(null);
          if (p?.kind === 'copy' && p.item) {
            setInitialSystemNotice(null);
            setInitialToastItem(p.item as ClipboardItem);
          } else if (p?.kind === 'notice' && typeof p.message === 'string') {
            setInitialToastItem(null);
            setInitialSystemNotice(p.message);
          }
        } else if (nextMode === 'drag-ghost') {
          setInitialToastItem(null);
          setInitialSystemNotice(null);
          if (p && typeof p === 'object') {
            setInitialDragGhost(p as unknown as DragGhostState);
          }
        } else {
          setInitialToastItem(null);
          setInitialSystemNotice(null);
          setInitialDragGhost(null);
        }

        setGen(nextGen);
        setMode(nextMode);
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      unlisten?.();
    };
  }, []);

  if (mode === 'idle') {
    return null;
  }

  if (mode === 'toast' || mode === 'drag-ghost') {
    return (
      <CopyToastView
        key={`toast-${gen}`}
        initialItem={initialToastItem}
        initialSystemNotice={initialSystemNotice}
        initialDragGhost={initialDragGhost}
      />
    );
  }

  if (mode === 'popup-menu') {
    return <PopupMenuWindow />;
  }

  if (mode === 'smart-action') {
    return (
      <Suspense fallback={null}>
        <LazySmartActionWindow />
      </Suspense>
    );
  }

  if (mode === 'image-quick-access') {
    return (
      <Suspense fallback={null}>
        <LazyImageQuickAccessWindow />
      </Suspense>
    );
  }

  return null;
};
