import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { listen } from '@tauri-apps/api/event';
import { App } from './App';
import { isTauriRuntime, kernoApi } from './services/api';
import type { AppearanceConfig } from './types/kerno';
import { FileExplorerWindow } from './views/FileExplorerWindow';
import './index.css';

const FileExplorerRoot: React.FC<{ initialPath?: string }> = ({ initialPath }) => {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const cfg = await kernoApi.getAppearance();
        document.documentElement.setAttribute('data-theme', cfg.theme);
      } catch {
        document.documentElement.setAttribute('data-theme', 'dark');
      } finally {
        setReady(true);
      }
    })();

    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | null = null;
    void listen<AppearanceConfig>('kerno-appearance-changed', (ev) => {
      if (!active) return;
      document.documentElement.setAttribute('data-theme', ev.payload.theme);
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  if (!ready) return null;
  return <FileExplorerWindow standalone initialPath={initialPath} />;
};

const params = new URLSearchParams(window.location.search);
const isFilesWindow = params.get('window') === 'files';
const initialPath = params.get('path') ?? undefined;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isFilesWindow ? <FileExplorerRoot initialPath={initialPath} /> : <App />}
  </React.StrictMode>,
);
