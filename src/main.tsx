import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { initGlobalI18nBridge } from './lib/i18nDomBridge';
import { initGlobalFontSync } from './lib/fontPreferences';

initGlobalI18nBridge();
initGlobalFontSync();

const App = lazy(() => import('./App'));
const QuickLookWindow = lazy(() =>
  import('./components/QuickLookWindow').then((m) => ({ default: m.QuickLookWindow }))
);
const SettingsWindow = lazy(() =>
  import('./components/SettingsWindow').then((m) => ({ default: m.SettingsWindow }))
);
const PasteStackWindow = lazy(() =>
  import('./components/PasteStackWindow').then((m) => ({ default: m.PasteStackWindow }))
);
const ScratchpadWindow = lazy(() =>
  import('./components/ScratchpadWindow').then((m) => ({ default: m.ScratchpadWindow }))
);
const SmartActionWindow = lazy(() =>
  import('./components/SmartActionWindow').then((m) => ({ default: m.SmartActionWindow }))
);
const ImageQuickAccessWindow = lazy(() =>
  import('./components/ImageQuickAccessWindow').then((m) => ({
    default: m.ImageQuickAccessWindow,
  }))
);
const PinImageWindow = lazy(() =>
  import('./components/PinImageWindow').then((m) => ({ default: m.PinImageWindow }))
);
const NewCardWindow = lazy(() =>
  import('./components/NewCardWindow').then((m) => ({ default: m.NewCardWindow }))
);
const CopyToastView = lazy(() =>
  import('./components/CopyToastView').then((m) => ({ default: m.CopyToastView }))
);
const PopupMenuWindow = lazy(() =>
  import('./components/PopupMenuWindow').then((m) => ({ default: m.PopupMenuWindow }))
);
const OverlayHostWindow = lazy(() =>
  import('./components/OverlayHostWindow').then((m) => ({ default: m.OverlayHostWindow }))
);
const OnboardingWindow = lazy(() =>
  import('./components/OnboardingWindow').then((m) => ({ default: m.OnboardingWindow }))
);

const params = new URLSearchParams(window.location.search);
const view = params.get('view');

function RootView() {
  if (view === 'quicklook') return <QuickLookWindow />;
  if (view === 'settings') return <SettingsWindow />;
  if (view === 'stack') return <PasteStackWindow />;
  if (view === 'scratchpad') return <ScratchpadWindow />;
  if (view === 'smart-action') return <SmartActionWindow />;
  if (view === 'image-quick-access') return <ImageQuickAccessWindow />;
  if (view === 'pin') return <PinImageWindow />;
  if (view === 'newcard') return <NewCardWindow />;
  if (view === 'toast') return <CopyToastView />;
  if (view === 'popup-menu') return <PopupMenuWindow />;
  if (view === 'overlay') return <OverlayHostWindow />;
  if (view === 'onboarding') return <OnboardingWindow />;
  return <App />;
}

class WindowErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error ?? 'Unknown error'),
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen items-center justify-center bg-white/95 p-4 text-slate-800 dark:bg-zinc-900/95 dark:text-zinc-100">
          <div className="max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-lg dark:border-zinc-700 dark:bg-zinc-800">
            <div className="text-sm font-semibold">界面渲染异常 / View Error</div>
            <p className="mt-1.5 break-all text-xs text-slate-500 dark:text-zinc-400">
              {this.state.message}
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
              >
                重新加载 / Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <WindowErrorBoundary>
      <Suspense fallback={null}>
        <RootView />
      </Suspense>
    </WindowErrorBoundary>
  </React.StrictMode>
);
