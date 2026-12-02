import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { QuickLookWindow } from './components/QuickLookWindow';
import { SettingsWindow } from './components/SettingsWindow';
import './index.css';

const params = new URLSearchParams(window.location.search);
const view = params.get('view');

function RootView() {
  if (view === 'quicklook') return <QuickLookWindow />;
  if (view === 'settings') return <SettingsWindow />;
  return <App />;
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <RootView />
  </React.StrictMode>
);
