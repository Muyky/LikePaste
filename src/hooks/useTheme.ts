import { useEffect } from 'react';
import { syncNativeSurfaces } from '../lib/api';
import type { ThemeMode } from '../types';

export function useTheme(theme: ThemeMode): void {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = (notifyNative = false) => {
      document.documentElement.classList.toggle(
        'dark',
        theme === 'dark' || (theme === 'system' && mq.matches)
      );
      if (notifyNative) {
        void syncNativeSurfaces();
      }
    };
    apply(false);
    if (theme !== 'system') return;
    const onChange = () => apply(true);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);
}
