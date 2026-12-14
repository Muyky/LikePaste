import React, { Suspense, lazy, useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { notifyWindowReady, takePendingOverlayMode } from '../lib/api';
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

    let cancelled = false;
    let unlisten: (() => void) | null = null;

    const applyOverlayPayload = (raw: unknown) => {
      const data = raw as OverlayModeEventPayload | null | undefined;
      if (!data) return;
      const nextMode = data.mode ?? 'idle';
      const nextGen = data.gen ?? 0;
      const p = data.payload as Record<string, unknown> | undefined;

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
    };

    void (async () => {
      try {
        const fn = await getCurrentWindow().listen<OverlayModeEventPayload>('overlay-mode', (ev) => {
          applyOverlayPayload(ev.payload);
        });
        if (cancelled) {
          fn();
          return;
        }
        unlisten = fn;
        const pending = await takePendingOverlayMode().catch(() => null);
        if (cancelled) return;
        if (pending) {
          applyOverlayPayload(pending);
        }
      } finally {
        if (!cancelled) {
          await notifyWindowReady('overlay').catch(() => {});
        }
      }
    })();

    return () => {
      cancelled = true;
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
        embedded={true}
        initialItem={initialToastItem}
        initialSystemNotice={initialSystemNotice}
        initialDragGhost={initialDragGhost}
      />
    );
  }

  if (mode === 'popup-menu') {
    return <PopupMenuWindow embedded={true} />;
  }

  if (mode === 'smart-action') {
    return (
      <Suspense fallback={null}>
        <LazySmartActionWindow embedded={true} />
      </Suspense>
    );
  }

  if (mode === 'image-quick-access') {
    return (
      <Suspense fallback={null}>
        <LazyImageQuickAccessWindow embedded={true} />
      </Suspense>
    );
  }

  return null;
};
