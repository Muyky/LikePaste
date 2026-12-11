import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './index.css';
import { initGlobalI18nBridge } from './lib/i18nDomBridge';

initGlobalI18nBridge();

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
  return <App />;
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      <RootView />
    </Suspense>
  </React.StrictMode>
);
