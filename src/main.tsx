import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { CopyToastView } from './components/CopyToastView';
import { ImageQuickAccessWindow } from './components/ImageQuickAccessWindow';
import { ImageStudioWindow } from './components/ImageStudioWindow';
import { PasteStackWindow } from './components/PasteStackWindow';
import { PinImageWindow } from './components/PinImageWindow';
import { QuickLookWindow } from './components/QuickLookWindow';
import { ScratchpadWindow } from './components/ScratchpadWindow';
import { SettingsWindow } from './components/SettingsWindow';
import { SmartActionWindow } from './components/SmartActionWindow';
import 'katex/dist/katex.min.css';
import './index.css';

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
  if (view === 'image-studio') return <ImageStudioWindow />;
  if (view === 'toast') return <CopyToastView />;
  return <App />;
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <RootView />
  </React.StrictMode>
);
