import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Maximize2,
  Minus,
  Monitor,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Terminal,
  Trash2,
  Usb,
  X,
} from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { DesktopFileIcon } from '../components/DesktopCanvas';
import { isTauriRuntime, kernoApi } from '../services/api';
import type {
  DirectoryListing,
  DriveInfo,
  FileEntry,
  FileSidebarData,
  FileTransferProgress,
} from '../types/kerno';
import { formatBytes } from '../utils/format';

interface FileExplorerWindowProps {
  standalone?: boolean;
  initialPath?: string;
  windowIndex?: number;
  zIndex?: number;
  onFocus?: () => void;
  onClose?: () => void;
  onOpenNewWindow?: (path?: string) => void;
  onPinnedToDesktop?: () => void;
  onNotify?: (title: string, description?: string, tone?: 'info' | 'success' | 'warning' | 'danger') => void;
}

interface TabState {
  id: string;
  history: string[];
  historyIdx: number;
  searchQuery: string;
  selectedPaths: string[];
}

interface ClipboardState {
  sources: string[];
  cut: boolean;
}

const DEFAULT_PATH = 'C:\\Users\\Usuario\\Documents';

function makeTab(path: string): TabState {
  return {
    id: `tab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    history: [path],
    historyIdx: 0,
    searchQuery: '',
    selectedPaths: [],
  };
}

function getTabLabel(path: string): string {
  if (path === 'kerno://recycle-bin') return 'Papelera';
  const trimmed = path.replace(/[\\/]+$/, '');
  if (!trimmed || /^[a-zA-Z]:$/.test(trimmed)) return `Disco (${trimmed || 'C:'})`;
  return trimmed.split(/[\\/]/).pop() || path;
}

function parseBreadcrumbs(path: string): Array<{ label: string; path: string }> {
  if (path === 'kerno://recycle-bin') {
    return [{ label: 'Papelera de reciclaje', path: 'kerno://recycle-bin' }];
  }
  const normalized = path.replace(/\//g, '\\');
  const isWin = /^[a-zA-Z]:/.test(normalized);
  if (isWin) {
    const parts = normalized.split('\\').filter(Boolean);
    const crumbs: Array<{ label: string; path: string }> = [];
    let acc = '';
    for (let i = 0; i < parts.length; i++) {
      if (i === 0) {
        acc = `${parts[0]}\\`;
        crumbs.push({ label: parts[0], path: acc });
      } else {
        acc = `${acc.replace(/\\+$/, '')}\\${parts[i]}`;
        crumbs.push({ label: parts[i], path: acc });
      }
    }
    return crumbs;
  }
  const parts = path.split('/').filter(Boolean);
  const crumbs: Array<{ label: string; path: string }> = [{ label: '/', path: '/' }];
  let acc = '';
  for (const part of parts) {
    acc += `/${part}`;
    crumbs.push({ label: part, path: acc });
  }
  return crumbs;
}

function quickPlaceIcon(icon: string) {
  switch (icon) {
    case 'desktop':
      return <Monitor className="h-3.5 w-3.5 text-[#60cdff]" />;
    case 'downloads':
      return <Download className="h-3.5 w-3.5 text-[#30d158]" />;
    case 'pictures':
      return <ImageIcon className="h-3.5 w-3.5 text-[#bf5af2]" />;
    default:
      return <FileText className="h-3.5 w-3.5 text-[#ff9f0a]" />;
  }
}

export const FileExplorerWindow: React.FC<FileExplorerWindowProps> = ({
  standalone = false,
  initialPath,
  windowIndex = 0,
  zIndex = 45,
  onFocus,
  onClose,
  onOpenNewWindow,
  onPinnedToDesktop,
  onNotify,
}) => {
  const startPath = initialPath && initialPath.trim().length > 0 ? initialPath.trim() : DEFAULT_PATH;

  const [sidebar, setSidebar] = useState<FileSidebarData | null>(null);
  const [tabs, setTabs] = useState<TabState[]>(() => [makeTab(startPath)]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);

  // Split View (independent right pane)
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitTab, setSplitTab] = useState<TabState>(() => makeTab('C:\\Users\\Usuario\\Downloads'));
  const [activePane, setActivePane] = useState<'left' | 'right'>('left');

  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [showHidden, setShowHidden] = useState(false);

  const [listings, setListings] = useState<Record<string, DirectoryListing | null>>({});
  const [loadingPane, setLoadingPane] = useState<Record<string, boolean>>({});
  const [errorPane, setErrorPane] = useState<Record<string, string | null>>({});

  // Path bar editing (Ctrl+L)
  const [editingPathPane, setEditingPathPane] = useState<'left' | 'right' | null>(null);
  const [pathInput, setPathInput] = useState('');
  const pathInputRef = useRef<HTMLInputElement>(null);

  // Clipboard & Transfer Progress
  const [clipboard, setClipboard] = useState<ClipboardState | null>(null);
  const [progress, setProgress] = useState<FileTransferProgress | null>(null);
  const [conflictModal, setConflictModal] = useState<{
    conflicts: string[];
    sources: string[];
    destDir: string;
    cut: boolean;
  } | null>(null);

  // Context menu & small modals
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    entry: FileEntry | null;
    pane: 'left' | 'right';
  } | null>(null);
  const [promptModal, setPromptModal] = useState<{
    kind: 'new_folder' | 'new_file' | 'rename';
    pane: 'left' | 'right';
    targetPath?: string;
    initialValue: string;
    title: string;
  } | null>(null);
  const [promptValue, setPromptValue] = useState('');
  const [localToast, setLocalToast] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const notify = useCallback(
    (title: string, description?: string, tone: 'info' | 'success' | 'warning' | 'danger' = 'info') => {
      if (onNotify) {
        onNotify(title, description, tone);
      } else {
        setLocalToast(description ? `${title}: ${description}` : title);
        window.setTimeout(() => setLocalToast(null), 3200);
      }
    },
    [onNotify],
  );

  const activeLeftTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId],
  );
  const leftPath = activeLeftTab.history[activeLeftTab.historyIdx];
  const rightPath = splitTab.history[splitTab.historyIdx];

  const getPaneTab = useCallback(
    (pane: 'left' | 'right') => (pane === 'left' ? activeLeftTab : splitTab),
    [activeLeftTab, splitTab],
  );

  const updatePaneTab = useCallback(
    (pane: 'left' | 'right', updater: (t: TabState) => TabState) => {
      if (pane === 'left') {
        setTabs((prev) => prev.map((t) => (t.id === activeLeftTab.id ? updater(t) : t)));
      } else {
        setSplitTab((prev) => updater(prev));
      }
    },
    [activeLeftTab.id],
  );

  const loadSidebar = useCallback(async () => {
    try {
      const data = await kernoApi.getFileSidebar();
      setSidebar(data);
    } catch {
      // ignore
    }
  }, []);

  const loadDir = useCallback(
    async (paneKey: 'left' | 'right', path: string) => {
      setLoadingPane((prev) => ({ ...prev, [paneKey]: true }));
      setErrorPane((prev) => ({ ...prev, [paneKey]: null }));
      try {
        const res = await kernoApi.listDirectory(path, showHidden);
        setListings((prev) => ({ ...prev, [paneKey]: res }));
      } catch (e) {
        setErrorPane((prev) => ({ ...prev, [paneKey]: String(e) }));
      } finally {
        setLoadingPane((prev) => ({ ...prev, [paneKey]: false }));
      }
    },
    [showHidden],
  );

  useEffect(() => {
    void loadSidebar();
  }, [loadSidebar]);

  useEffect(() => {
    void loadDir('left', leftPath);
  }, [leftPath, loadDir]);

  useEffect(() => {
    if (splitEnabled) {
      void loadDir('right', rightPath);
    }
  }, [splitEnabled, rightPath, loadDir]);

  // Listen to native chunked transfer progress events in Tauri
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | null = null;
    void listen<FileTransferProgress>('kerno-file-progress', (ev) => {
      if (!active) return;
      setProgress(ev.payload.done ? null : ev.payload);
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  // Keep standalone explorer clicking outside menu closing context menu
  useEffect(() => {
    const closeMenu = () => setCtxMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  // Ensure initialPath resolves nicely if user has real Windows folders
  useEffect(() => {
    if (initialPath || !sidebar) return;
    const docs = sidebar.quickAccess.find((q) => q.id === 'documents');
    if (docs && leftPath === DEFAULT_PATH && docs.path !== DEFAULT_PATH) {
      updatePaneTab('left', (t) => ({ ...t, history: [docs.path], historyIdx: 0 }));
    }
    const dls = sidebar.quickAccess.find((q) => q.id === 'downloads');
    if (dls && rightPath === 'C:\\Users\\Usuario\\Downloads' && dls.path !== rightPath) {
      setSplitTab((t) => ({ ...t, history: [dls.path], historyIdx: 0 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidebar]);

  const navigate = useCallback(
    (pane: 'left' | 'right', nextPath: string) => {
      const clean = nextPath.trim();
      if (!clean) return;
      setActivePane(pane);
      updatePaneTab(pane, (t) => {
        const cur = t.history[t.historyIdx];
        if (cur === clean) return t;
        const nextHist = [...t.history.slice(0, t.historyIdx + 1), clean];
        return { ...t, history: nextHist, historyIdx: nextHist.length - 1, selectedPaths: [], searchQuery: '' };
      });
    },
    [updatePaneTab],
  );

  const goBack = useCallback(
    (pane: 'left' | 'right') => {
      updatePaneTab(pane, (t) =>
        t.historyIdx > 0 ? { ...t, historyIdx: t.historyIdx - 1, selectedPaths: [] } : t,
      );
    },
    [updatePaneTab],
  );

  const goForward = useCallback(
    (pane: 'left' | 'right') => {
      updatePaneTab(pane, (t) =>
        t.historyIdx < t.history.length - 1 ? { ...t, historyIdx: t.historyIdx + 1, selectedPaths: [] } : t,
      );
    },
    [updatePaneTab],
  );

  const goUp = useCallback(
    (pane: 'left' | 'right') => {
      const parent = listings[pane]?.parentPath;
      if (parent) navigate(pane, parent);
    },
    [listings, navigate],
  );

  const executePaste = useCallback(
    async (
      sources: string[],
      destDir: string,
      cut: boolean,
      policy: 'rename' | 'overwrite' | 'skip',
    ) => {
      try {
        const res = await kernoApi.pasteFiles(sources, destDir, cut, policy, (p) => {
          setProgress(p.done ? null : p);
        });
        setProgress(null);
        if (cut) setClipboard(null);
        await Promise.all([
          loadDir('left', leftPath),
          splitEnabled ? loadDir('right', rightPath) : Promise.resolve(),
          loadSidebar(),
        ]);
        if (res.errors.length > 0) {
          notify('Pegado con avisos', res.errors[0], 'warning');
        } else {
          notify(
            cut ? 'Movido correctamente' : 'Copiado correctamente',
            `${res.copiedOrMoved} elemento(s)${res.skipped > 0 ? `, ${res.skipped} omitido(s)` : ''}.`,
            'success',
          );
        }
      } catch (e) {
        setProgress(null);
        notify('Error pegando archivos', String(e), 'danger');
      }
    },
    [leftPath, rightPath, splitEnabled, loadDir, loadSidebar, notify],
  );

  const triggerPaste = useCallback(
    async (pane: 'left' | 'right') => {
      if (!clipboard || clipboard.sources.length === 0) return;
      const destListing = listings[pane];
      if (!destListing || destListing.isRecycleBin) return;
      const destDir = destListing.path;
      const conflicts = await kernoApi.checkPasteConflicts(clipboard.sources, destDir);
      if (conflicts.length > 0) {
        setConflictModal({
          conflicts,
          sources: clipboard.sources,
          destDir,
          cut: clipboard.cut,
        });
        return;
      }
      await executePaste(clipboard.sources, destDir, clipboard.cut, 'rename');
    },
    [clipboard, listings, executePaste],
  );

  const handleDeleteSelected = useCallback(
    async (pane: 'left' | 'right', paths: string[]) => {
      if (paths.length === 0) return;
      const isTrashView = listings[pane]?.isRecycleBin;
      try {
        const count = await kernoApi.deletePathsToTrash(paths, Boolean(isTrashView));
        updatePaneTab(pane, (t) => ({ ...t, selectedPaths: [] }));
        await Promise.all([loadDir(pane, getPaneTab(pane).history[getPaneTab(pane).historyIdx]), loadSidebar()]);
        notify(
          isTrashView ? 'Eliminado permanentemente' : 'Enviado a la Papelera',
          `${count} elemento(s).`,
          'info',
        );
      } catch (e) {
        notify('Error eliminando elementos', String(e), 'danger');
      }
    },
    [listings, updatePaneTab, loadDir, getPaneTab, loadSidebar, notify],
  );

  const handleNewTab = useCallback(
    (path?: string) => {
      const tab = makeTab(path ?? leftPath);
      setTabs((prev) => [...prev, tab]);
      setActiveTabId(tab.id);
      setActivePane('left');
    },
    [leftPath],
  );

  const handleCloseTab = useCallback(
    (id: string) => {
      setTabs((prev) => {
        if (prev.length <= 1) return prev;
        const idx = prev.findIndex((t) => t.id === id);
        const next = prev.filter((t) => t.id !== id);
        if (activeTabId === id) {
          setActiveTabId(next[Math.max(0, idx - 1)].id);
        }
        return next;
      });
    },
    [activeTabId],
  );

  const handleOpenNewWindow = useCallback(
    async (path?: string) => {
      if (onOpenNewWindow) {
        onOpenNewWindow(path);
        return;
      }
      try {
        await kernoApi.openFileExplorer(path);
      } catch (e) {
        notify('Error abriendo ventana', String(e), 'danger');
      }
    },
    [onOpenNewWindow, notify],
  );

  const handleWindowControl = async (action: 'minimize' | 'maximize' | 'close') => {
    if (standalone && isTauriRuntime()) {
      try {
        const win = getCurrentWindow();
        if (action === 'minimize') await win.minimize();
        if (action === 'maximize') await win.toggleMaximize();
        if (action === 'close') await win.close();
      } catch {
        // ignore
      }
    } else if (action === 'close') {
      onClose?.();
    }
  };

  const handleOpenEntry = async (pane: 'left' | 'right', entry: FileEntry) => {
    if (entry.isDir) {
      navigate(pane, entry.path);
      return;
    }
    try {
      await kernoApi.openPathDefault(entry.path);
      if (!isTauriRuntime()) {
        notify('Abrir archivo', `${entry.name} (simulación)`, 'info');
      }
    } catch (e) {
      notify('No se pudo abrir el archivo', String(e), 'danger');
    }
  };

  const handlePinToDesktop = async (entry: FileEntry) => {
    try {
      await kernoApi.addDesktopItem(entry.path, {
        label: entry.name,
        kind: entry.isDir ? 'folder' : 'file',
      });
      onPinnedToDesktop?.();
      notify('Fijado en el escritorio de Kerno', entry.name, 'success');
    } catch (e) {
      notify('Error fijando al escritorio', String(e), 'danger');
    }
  };

  // Keyboard shortcuts scoped to this window (Ctrl+C/X/V, F2, Delete, Ctrl+T/W/N/L, Alt+Arrows)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (containerRef.current && !standalone && !containerRef.current.contains(document.activeElement) && document.activeElement !== document.body) {
        return;
      }
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const pane = activePane;
      const tab = getPaneTab(pane);
      const listing = listings[pane];

      if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setEditingPathPane(pane);
        setPathInput(tab.history[tab.historyIdx]);
        window.setTimeout(() => pathInputRef.current?.select(), 30);
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleNewTab();
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        if (tabs.length > 1) handleCloseTab(activeTabId);
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void handleOpenNewWindow(tab.history[tab.historyIdx]);
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'c' && tab.selectedPaths.length > 0) {
        e.preventDefault();
        setClipboard({ sources: tab.selectedPaths, cut: false });
        notify('Copiado al portapapeles', `${tab.selectedPaths.length} elemento(s)`, 'info');
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'x' && tab.selectedPaths.length > 0) {
        e.preventDefault();
        setClipboard({ sources: tab.selectedPaths, cut: true });
        notify('Cortado', `${tab.selectedPaths.length} elemento(s)`, 'info');
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'v' && clipboard) {
        e.preventDefault();
        void triggerPaste(pane);
        return;
      }
      if (e.key === 'F2' && tab.selectedPaths.length === 1 && listing && !listing.isRecycleBin) {
        e.preventDefault();
        const found = listing.entries.find((en) => en.path === tab.selectedPaths[0]);
        if (found) {
          setPromptValue(found.name);
          setPromptModal({
            kind: 'rename',
            pane,
            targetPath: found.path,
            initialValue: found.name,
            title: 'Renombrar elemento',
          });
        }
        return;
      }
      if (e.key === 'Delete' && tab.selectedPaths.length > 0) {
        e.preventDefault();
        void handleDeleteSelected(pane, tab.selectedPaths);
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack(pane);
        return;
      }
      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        goForward(pane);
        return;
      }
      if ((e.altKey && e.key === 'ArrowUp') || e.key === 'Backspace') {
        e.preventDefault();
        goUp(pane);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    standalone,
    activePane,
    getPaneTab,
    listings,
    tabs.length,
    activeTabId,
    clipboard,
    handleNewTab,
    handleCloseTab,
    handleOpenNewWindow,
    triggerPaste,
    handleDeleteSelected,
    goBack,
    goForward,
    goUp,
    notify,
  ]);

  const handleSubmitPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptModal || !promptValue.trim()) return;
    const modal = promptModal;
    const val = promptValue.trim();
    setPromptModal(null);
    const parent = listings[modal.pane]?.path;
    try {
      if (modal.kind === 'new_folder' && parent) {
        await kernoApi.createFolder(parent, val);
        notify('Carpeta creada', val, 'success');
      } else if (modal.kind === 'new_file' && parent) {
        await kernoApi.createFile(parent, val);
        notify('Archivo creado', val, 'success');
      } else if (modal.kind === 'rename' && modal.targetPath) {
        await kernoApi.renamePath(modal.targetPath, val);
        notify('Renombrado', val, 'success');
      }
      if (parent) await loadDir(modal.pane, parent);
    } catch (err) {
      notify('Operación fallida', String(err), 'danger');
    }
  };

  const renderPane = (pane: 'left' | 'right') => {
    const tab = getPaneTab(pane);
    const currentPath = tab.history[tab.historyIdx];
    const listing = listings[pane];
    const loading = Boolean(loadingPane[pane]);
    const error = errorPane[pane];
    const isActivePane = !splitEnabled || activePane === pane;
    const crumbs = parseBreadcrumbs(currentPath);

    const visibleEntries = (listing?.entries ?? []).filter((e) => {
      if (!tab.searchQuery.trim()) return true;
      return e.name.toLowerCase().includes(tab.searchQuery.trim().toLowerCase());
    });

    const isTrash = Boolean(listing?.isRecycleBin);

    return (
      <div
        onMouseDown={() => setActivePane(pane)}
        className={`flex min-w-0 flex-1 flex-col overflow-hidden ${
          splitEnabled
            ? isActivePane
              ? 'ring-1 ring-inset ring-[var(--os-accent)]/50'
              : 'opacity-90'
            : ''
        }`}
      >
        {/* Pane Toolbar: Back / Forward / Up / Breadcrumbs / Search */}
        <div className="flex items-center gap-1.5 border-b border-[var(--os-divider)] px-2.5 py-2">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={tab.historyIdx === 0}
              onClick={() => goBack(pane)}
              className="rounded-lg p-1.5 hover:bg-[var(--os-control-bg)] disabled:opacity-35"
              title="Atrás (Alt+←)"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={tab.historyIdx >= tab.history.length - 1}
              onClick={() => goForward(pane)}
              className="rounded-lg p-1.5 hover:bg-[var(--os-control-bg)] disabled:opacity-35"
              title="Adelante (Alt+→)"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!listing?.parentPath}
              onClick={() => goUp(pane)}
              className="rounded-lg p-1.5 hover:bg-[var(--os-control-bg)] disabled:opacity-35"
              title="Subir nivel (Alt+↑)"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Clickable Breadcrumbs or Editable Path Input */}
          {editingPathPane === pane ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setEditingPathPane(null);
                navigate(pane, pathInput);
              }}
              className="flex-1"
            >
              <input
                ref={pathInputRef}
                type="text"
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                onBlur={() => setEditingPathPane(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingPathPane(null);
                }}
                className="os-input w-full rounded-lg px-2.5 py-1 text-[12px] font-mono-code"
              />
            </form>
          ) : (
            <div
              onClick={() => {
                setEditingPathPane(pane);
                setPathInput(currentPath);
                window.setTimeout(() => pathInputRef.current?.select(), 20);
              }}
              className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto rounded-lg bg-[var(--os-control-bg)] px-2 py-1 text-[11.5px] cursor-text"
              title="Clic o Ctrl+L para editar la ruta"
            >
              {crumbs.map((c, idx) => (
                <React.Fragment key={c.path}>
                  {idx > 0 && <span className="text-[var(--os-text-muted)]">›</span>}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(pane, c.path);
                    }}
                    className="whitespace-nowrap rounded px-1 py-0.5 hover:bg-[var(--os-control-hover)]"
                  >
                    {c.label}
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}

          {/* Instant Search in Current Folder */}
          <div className={`relative shrink-0 ${splitEnabled ? 'w-28' : 'w-36 sm:w-44'}`}>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--os-text-muted)]" />
            <input
              type="text"
              value={tab.searchQuery}
              onChange={(e) =>
                updatePaneTab(pane, (t) => ({ ...t, searchQuery: e.target.value }))
              }
              placeholder="Filtrar aquí"
              className="os-input w-full rounded-lg pl-7 pr-2 py-1 text-[11.5px]"
            />
          </div>
        </div>

        {/* Recycle Bin Action Banner */}
        {isTrash && (
          <div className="flex items-center justify-between border-b border-[var(--os-divider)] bg-[var(--os-warning)]/10 px-3 py-1.5 text-[11.5px]">
            <span>Papelera de reciclaje ({visibleEntries.length} elementos)</span>
            <button
              type="button"
              disabled={visibleEntries.length === 0}
              onClick={async () => {
                try {
                  await kernoApi.emptyRecycleBin();
                  await Promise.all([loadDir(pane, currentPath), loadSidebar()]);
                  notify('Papelera vaciada', undefined, 'success');
                } catch (e) {
                  notify('Error vaciando Papelera', String(e), 'danger');
                }
              }}
              className="rounded-lg bg-[var(--os-danger)] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-45"
            >
              Vaciar papelera
            </button>
          </div>
        )}

        {/* Directory Content */}
        <div
          onClick={() => updatePaneTab(pane, (t) => ({ ...t, selectedPaths: [] }))}
          onContextMenu={(e) => {
            e.preventDefault();
            setActivePane(pane);
            setCtxMenu({
              x: Math.min(e.clientX, window.innerWidth - 230),
              y: Math.min(e.clientY, window.innerHeight - 280),
              entry: null,
              pane,
            });
          }}
          className="flex-1 overflow-y-auto p-2"
        >
          {loading ? (
            <div className="flex h-full items-center justify-center text-[12.5px] text-[var(--os-text-secondary)]">
              <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Cargando...
            </div>
          ) : error ? (
            <div className="p-4 text-[12.5px] text-[var(--os-danger)]">{error}</div>
          ) : visibleEntries.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-[var(--os-text-muted)]">
              <Folder className="h-9 w-9 opacity-40 mb-2" />
              <p className="text-[12.5px]">Carpeta vacía</p>
            </div>
          ) : viewMode === 'list' ? (
            <table className="w-full table-fixed text-left text-[12px]">
              <thead className="sticky top-0 bg-[var(--os-window-bg)]/90 backdrop-blur-md text-[10.5px] uppercase tracking-wider text-[var(--os-text-muted)]">
                <tr className="border-b border-[var(--os-divider)]">
                  <th className="py-1.5 pl-2 w-[42%]">Nombre</th>
                  <th className="py-1.5 w-[22%]">Modificado</th>
                  <th className="py-1.5 w-[16%]">Tipo</th>
                  <th className="py-1.5 pr-2 text-right w-[20%]">Tamaño</th>
                </tr>
              </thead>
              <tbody>
                {visibleEntries.map((entry) => {
                  const selected = tab.selectedPaths.includes(entry.path);
                  return (
                    <tr
                      key={entry.path}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePane(pane);
                        updatePaneTab(pane, (t) => ({
                          ...t,
                          selectedPaths:
                            e.ctrlKey || e.metaKey
                              ? selected
                                ? t.selectedPaths.filter((p) => p !== entry.path)
                                : [...t.selectedPaths, entry.path]
                              : [entry.path],
                        }));
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        void handleOpenEntry(pane, entry);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setActivePane(pane);
                        if (!selected) {
                          updatePaneTab(pane, (t) => ({ ...t, selectedPaths: [entry.path] }));
                        }
                        setCtxMenu({
                          x: Math.min(e.clientX, window.innerWidth - 230),
                          y: Math.min(e.clientY, window.innerHeight - 280),
                          entry,
                          pane,
                        });
                      }}
                      className={`cursor-default select-none transition-colors ${
                        selected
                          ? 'bg-[var(--os-accent)]/25 text-[var(--os-text)]'
                          : 'hover:bg-[var(--os-control-bg)]'
                      }`}
                    >
                      <td className="py-1.5 pl-2 pr-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <DesktopFileIcon
                            item={{
                              label: entry.name,
                              kind: entry.isDir ? 'folder' : 'file',
                              iconDataUrl: entry.iconDataUrl,
                              extension: entry.extension,
                            }}
                            size={18}
                          />
                          <span className="truncate">{entry.name}</span>
                        </div>
                      </td>
                      <td className="truncate py-1.5 text-[11px] text-[var(--os-text-secondary)]">
                        {entry.modified ? new Date(entry.modified).toLocaleDateString('es-ES') : '--'}
                      </td>
                      <td className="truncate py-1.5 text-[11px] text-[var(--os-text-secondary)] uppercase">
                        {entry.isDir ? 'Carpeta' : entry.extension || 'Archivo'}
                      </td>
                      <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums text-[11px] text-[var(--os-text-secondary)]">
                        {entry.isDir ? '--' : formatBytes(entry.sizeBytes)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
              {visibleEntries.map((entry) => {
                const selected = tab.selectedPaths.includes(entry.path);
                return (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePane(pane);
                      updatePaneTab(pane, (t) => ({
                        ...t,
                        selectedPaths: e.ctrlKey || e.metaKey
                          ? selected
                            ? t.selectedPaths.filter((p) => p !== entry.path)
                            : [...t.selectedPaths, entry.path]
                          : [entry.path],
                      }));
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      void handleOpenEntry(pane, entry);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setActivePane(pane);
                      updatePaneTab(pane, (t) => ({ ...t, selectedPaths: [entry.path] }));
                      setCtxMenu({
                        x: Math.min(e.clientX, window.innerWidth - 230),
                        y: Math.min(e.clientY, window.innerHeight - 280),
                        entry,
                        pane,
                      });
                    }}
                    className={`flex flex-col items-center gap-1.5 rounded-xl p-2.5 text-center transition-colors ${
                      selected
                        ? 'bg-[var(--os-accent)]/25 ring-1 ring-[var(--os-accent)]/60'
                        : 'hover:bg-[var(--os-control-bg)]'
                    }`}
                  >
                    <DesktopFileIcon
                      item={{
                        label: entry.name,
                        kind: entry.isDir ? 'folder' : 'file',
                        iconDataUrl: entry.iconDataUrl,
                        extension: entry.extension,
                      }}
                      size={44}
                    />
                    <span className="line-clamp-2 w-full text-[11px] leading-tight">{entry.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  const activeListing = listings[activePane];
  const activeTabState = getPaneTab(activePane);
  const progressPct =
    progress && progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.bytesDone / progress.totalBytes) * 100))
      : 0;

  return (
    <div
      ref={containerRef}
      onMouseDown={onFocus}
      style={
        standalone
          ? undefined
          : {
              zIndex,
              left: `calc(50% - 490px + ${windowIndex * 28}px)`,
              top: `calc(48px + ${windowIndex * 22}px)`,
            }
      }
      className={
        standalone
          ? 'flex h-screen w-screen flex-col overflow-hidden bg-[var(--os-window-bg)] text-[var(--os-text)]'
          : 'os-popover animate-os-pop fixed flex h-[545px] w-[980px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-8.5rem)] flex-col overflow-hidden rounded-2xl shadow-2xl'
      }
    >
      {/* Titlebar + Tabs Strip */}
      <div
        data-tauri-drag-region={standalone ? true : undefined}
        className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[var(--os-divider)] bg-[var(--os-control-bg)]/50 px-2.5 select-none"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          <div className="flex items-center gap-1.5 pr-2 text-[12px] font-semibold shrink-0">
            <Folder className="h-4 w-4 text-[#0a84ff]" />
            <span className="hidden sm:inline">Archivos</span>
          </div>

          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            const path = tab.history[tab.historyIdx];
            return (
              <div
                key={tab.id}
                onClick={() => {
                  setActiveTabId(tab.id);
                  setActivePane('left');
                }}
                className={`group flex max-w-[165px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--os-window-bg)] shadow-sm font-medium'
                    : 'text-[var(--os-text-secondary)] hover:bg-[var(--os-control-hover)]'
                }`}
              >
                <span className="truncate">{getTabLabel(path)}</span>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseTab(tab.id);
                    }}
                    className="rounded p-0.5 opacity-60 hover:bg-[var(--os-control-bg)] hover:opacity-100"
                    title="Cerrar pestaña (Ctrl+W)"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            id="btn-explorer-new-tab"
            type="button"
            onClick={() => handleNewTab()}
            className="rounded-lg p-1 text-[var(--os-text-secondary)] hover:bg-[var(--os-control-hover)]"
            title="Nueva pestaña (Ctrl+T)"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Action Strip & Window Controls */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => void handleOpenNewWindow(leftPath)}
            className="rounded-lg p-1.5 text-[var(--os-text-secondary)] hover:bg-[var(--os-control-hover)]"
            title="Nueva ventana independiente (Ctrl+N)"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleWindowControl('minimize')}
            className="rounded-lg p-1.5 text-[var(--os-text-secondary)] hover:bg-[var(--os-control-hover)]"
            title="Minimizar"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleWindowControl('maximize')}
            className="rounded-lg p-1.5 text-[var(--os-text-secondary)] hover:bg-[var(--os-control-hover)]"
            title="Maximizar"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => handleWindowControl('close')}
            className="rounded-lg p-1.5 text-[var(--os-text-secondary)] hover:bg-[#e53935] hover:text-white"
            title="Cerrar"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Global Toolbar (New, Paste, Split View, View Mode, Terminal) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--os-divider)] px-3 py-1.5 text-[11.5px]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setPromptValue('Nueva carpeta');
              setPromptModal({
                kind: 'new_folder',
                pane: activePane,
                initialValue: 'Nueva carpeta',
                title: 'Crear nueva carpeta',
              });
            }}
            className="os-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Carpeta</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPromptValue('nuevo.txt');
              setPromptModal({
                kind: 'new_file',
                pane: activePane,
                initialValue: 'nuevo.txt',
                title: 'Crear nuevo archivo',
              });
            }}
            className="os-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>Archivo</span>
          </button>

          {clipboard && (
            <button
              type="button"
              onClick={() => void triggerPaste(activePane)}
              className="os-btn-primary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Pegar ({clipboard.sources.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={async () => {
              const p = getPaneTab(activePane).history[getPaneTab(activePane).historyIdx];
              if (p === 'kerno://recycle-bin') return;
              try {
                await kernoApi.openTerminalAt(p);
                if (!isTauriRuntime()) notify('Terminal', `Se abriría terminal en ${p}`, 'info');
              } catch (e) {
                notify('Error abriendo terminal', String(e), 'danger');
              }
            }}
            className="rounded-lg p-1.5 hover:bg-[var(--os-control-bg)]"
            title="Abrir terminal en esta carpeta"
          >
            <Terminal className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowHidden((v) => !v)}
            className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
              showHidden ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)]' : 'hover:bg-[var(--os-control-bg)]'
            }`}
          >
            Ocultos
          </button>
          <button
            id="btn-explorer-split"
            type="button"
            onClick={() => setSplitEnabled((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
              splitEnabled ? 'bg-[var(--os-accent)] text-white' : 'hover:bg-[var(--os-control-bg)]'
            }`}
            title="Vista dividida (2 paneles)"
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Dividir</span>
          </button>
          <div className="mx-1 h-4 w-px bg-[var(--os-divider)]" />
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`rounded-lg p-1.5 ${viewMode === 'list' ? 'bg-[var(--os-control-hover)]' : 'hover:bg-[var(--os-control-bg)]'}`}
            title="Vista lista detallada"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`rounded-lg p-1.5 ${viewMode === 'grid' ? 'bg-[var(--os-control-hover)]' : 'hover:bg-[var(--os-control-bg)]'}`}
            title="Vista cuadrícula"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body: Sidebar + Single or Split View Panes */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-56 shrink-0 overflow-y-auto border-r border-[var(--os-divider)] bg-[var(--os-control-bg)]/35 p-2 space-y-4 text-[12px]">
          <div className="space-y-0.5">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--os-text-muted)]">
              Accesos rápidos
            </div>
            {(sidebar?.quickAccess ?? []).map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => navigate(activePane, q.path)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                  getPaneTab(activePane).history[getPaneTab(activePane).historyIdx] === q.path
                    ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)] font-medium'
                    : 'hover:bg-[var(--os-control-bg)]'
                }`}
              >
                {quickPlaceIcon(q.icon)}
                <span className="truncate">{q.label}</span>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--os-text-muted)]">
              Unidades y USB
            </div>
            {(sidebar?.drives ?? []).map((d: DriveInfo) => {
              const usedPct =
                d.totalBytes > 0
                  ? Math.min(100, Math.round(((d.totalBytes - d.freeBytes) / d.totalBytes) * 100))
                  : 0;
              return (
                <div
                  key={d.mountPoint}
                  className="rounded-lg px-2 py-1.5 hover:bg-[var(--os-control-bg)] transition-colors"
                >
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => navigate(activePane, d.mountPoint)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      {d.isRemovable ? (
                        <Usb className="h-3.5 w-3.5 shrink-0 text-[#30d158]" />
                      ) : (
                        <HardDrive className="h-3.5 w-3.5 shrink-0 text-[var(--os-text-secondary)]" />
                      )}
                      <span className="truncate font-medium text-[11.5px]">{d.name}</span>
                    </button>
                    {d.isRemovable && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const msg = await kernoApi.ejectRemovableDrive(d.mountPoint);
                            await loadSidebar();
                            notify('Expulsión segura', msg, 'success');
                          } catch (e) {
                            notify('No se pudo expulsar', String(e), 'warning');
                          }
                        }}
                        className="rounded px-1 py-0.5 text-[10px] text-[var(--os-warning)] hover:bg-[var(--os-control-hover)]"
                        title="Expulsar con seguridad"
                      >
                        Exp.
                      </button>
                    )}
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[var(--os-slider-track)]">
                    <div
                      className="h-full rounded-full bg-[var(--os-accent)]"
                      style={{ width: `${usedPct}%` }}
                    />
                  </div>
                  <div className="mt-0.5 text-[9.5px] text-[var(--os-text-muted)] tabular-nums">
                    {formatBytes(d.freeBytes)} libres de {formatBytes(d.totalBytes)}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-0.5">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--os-text-muted)]">
              Sistema
            </div>
            <button
              type="button"
              onClick={() => navigate(activePane, 'kerno://recycle-bin')}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                getPaneTab(activePane).history[getPaneTab(activePane).historyIdx] ===
                'kerno://recycle-bin'
                  ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)] font-medium'
                  : 'hover:bg-[var(--os-control-bg)]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Trash2 className="h-3.5 w-3.5 shrink-0 text-[var(--os-text-secondary)]" />
                <span className="truncate">Papelera</span>
              </span>
              {Boolean(sidebar?.recycleBinCount) && (
                <span className="rounded-full bg-[var(--os-control-hover)] px-1.5 text-[10px] tabular-nums">
                  {sidebar?.recycleBinCount}
                </span>
              )}
            </button>
          </div>
        </aside>

        {/* Main Panes */}
        <div className="flex min-w-0 flex-1 divide-x divide-[var(--os-divider)] overflow-hidden">
          {renderPane('left')}
          {splitEnabled && renderPane('right')}
        </div>
      </div>

      {/* Bottom Status Bar + Live Transfer Progress */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-[var(--os-divider)] bg-[var(--os-control-bg)]/40 px-3 text-[11px] text-[var(--os-text-secondary)]">
        <div className="flex items-center gap-3 tabular-nums">
          <span>{activeListing?.totalItems ?? 0} elementos</span>
          {activeTabState.selectedPaths.length > 0 && (
            <span className="font-medium text-[var(--os-accent)]">
              {activeTabState.selectedPaths.length} seleccionado(s)
            </span>
          )}
          {localToast && <span className="text-[var(--os-text)] font-medium">{localToast}</span>}
        </div>

        {progress ? (
          <div className="flex items-center gap-2">
            <span className="max-w-[180px] truncate">
              {progress.op === 'move' ? 'Moviendo' : 'Copiando'} {progress.currentItem}
            </span>
            <div className="h-1.5 w-28 overflow-hidden rounded-full bg-[var(--os-slider-track)]">
              <div
                className="h-full rounded-full bg-[var(--os-accent)] transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="tabular-nums">{progressPct}%</span>
          </div>
        ) : (
          <span className="hidden sm:inline text-[10px] text-[var(--os-text-muted)]">
            Ctrl+T pestaña · Ctrl+N ventana · Ctrl+L ruta · Ctrl+C/X/V · F2 renombrar · Delete papelera
          </span>
        )}
      </div>

      {/* Context Menu */}
      {ctxMenu && (
        <div
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="os-popover animate-os-pop fixed z-[70] w-56 rounded-xl p-1.5 text-[12px]"
        >
          {ctxMenu.entry ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const target = ctxMenu.entry!;
                  setCtxMenu(null);
                  void handleOpenEntry(ctxMenu.pane, target);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
              >
                <Folder className="h-3.5 w-3.5" />
                <span>Abrir</span>
              </button>
              {ctxMenu.entry.isDir && (
                <button
                  type="button"
                  onClick={() => {
                    const target = ctxMenu.entry!;
                    setCtxMenu(null);
                    handleNewTab(target.path);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Abrir en nueva pestaña</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = ctxMenu.entry!;
                  setCtxMenu(null);
                  void handlePinToDesktop(target);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
              >
                <Pin className="h-3.5 w-3.5" />
                <span>Fijar al escritorio de Kerno</span>
              </button>
              <div className="my-1 h-px bg-[var(--os-divider)]" />
              <button
                type="button"
                onClick={() => {
                  const paths = getPaneTab(ctxMenu.pane).selectedPaths;
                  setClipboard({ sources: paths.length > 0 ? paths : [ctxMenu.entry!.path], cut: true });
                  setCtxMenu(null);
                  notify('Cortado', ctxMenu.entry!.name, 'info');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
              >
                <Scissors className="h-3.5 w-3.5" />
                <span>Cortar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const paths = getPaneTab(ctxMenu.pane).selectedPaths;
                  setClipboard({ sources: paths.length > 0 ? paths : [ctxMenu.entry!.path], cut: false });
                  setCtxMenu(null);
                  notify('Copiado', ctxMenu.entry!.name, 'info');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copiar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = ctxMenu.entry!;
                  setCtxMenu(null);
                  setPromptValue(target.name);
                  setPromptModal({
                    kind: 'rename',
                    pane: ctxMenu.pane,
                    targetPath: target.path,
                    initialValue: target.name,
                    title: 'Renombrar elemento',
                  });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Renombrar (F2)</span>
              </button>
              <div className="my-1 h-px bg-[var(--os-divider)]" />
              <button
                type="button"
                onClick={() => {
                  const paths = getPaneTab(ctxMenu.pane).selectedPaths;
                  setCtxMenu(null);
                  void handleDeleteSelected(
                    ctxMenu.pane,
                    paths.length > 0 ? paths : [ctxMenu.entry!.path],
                  );
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--os-danger)] hover:bg-[var(--os-danger)] hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Enviar a la Papelera</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  setPromptValue('Nueva carpeta');
                  setPromptModal({
                    kind: 'new_folder',
                    pane: ctxMenu.pane,
                    initialValue: 'Nueva carpeta',
                    title: 'Crear nueva carpeta',
                  });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>Nueva carpeta</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  setPromptValue('nuevo.txt');
                  setPromptModal({
                    kind: 'new_file',
                    pane: ctxMenu.pane,
                    initialValue: 'nuevo.txt',
                    title: 'Crear nuevo archivo',
                  });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>Nuevo archivo</span>
              </button>
              {clipboard && (
                <button
                  type="button"
                  onClick={() => {
                    setCtxMenu(null);
                    void triggerPaste(ctxMenu.pane);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Pegar ({clipboard.sources.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const p = getPaneTab(ctxMenu.pane).history[getPaneTab(ctxMenu.pane).historyIdx];
                  setCtxMenu(null);
                  try {
                    await kernoApi.openTerminalAt(p);
                  } catch (e) {
                    notify('Error abriendo terminal', String(e), 'danger');
                  }
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
              >
                <Terminal className="h-3.5 w-3.5" />
                <span>Abrir terminal aquí</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Create / Rename Modal */}
      {promptModal && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={handleSubmitPrompt}
            className="os-popover animate-os-pop w-full max-w-sm rounded-2xl p-5 space-y-3"
          >
            <h3 className="text-[14px] font-semibold">{promptModal.title}</h3>
            <input
              type="text"
              autoFocus
              value={promptValue}
              onChange={(e) => setPromptValue(e.target.value)}
              className="os-input w-full rounded-xl px-3 py-2 text-[13px]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPromptModal(null)}
                className="os-btn-secondary rounded-xl px-3 py-1.5 text-[12px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="os-btn-primary rounded-xl px-3.5 py-1.5 text-[12px] font-semibold"
              >
                Aceptar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Paste Name Conflict Dialog */}
      {conflictModal && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 backdrop-blur-sm p-4"
        >
          <div className="os-popover animate-os-pop w-full max-w-md rounded-2xl p-5 space-y-3">
            <h3 className="text-[14.5px] font-semibold">Conflicto de nombres al pegar</h3>
            <p className="text-[12px] text-[var(--os-text-secondary)]">
              Ya existen {conflictModal.conflicts.length} elemento(s) con el mismo nombre en esta carpeta:{' '}
              <span className="font-medium text-[var(--os-text)]">
                {conflictModal.conflicts.slice(0, 3).join(', ')}
              </span>
            </p>
            <div className="flex flex-col gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const m = conflictModal;
                  setConflictModal(null);
                  void executePaste(m.sources, m.destDir, m.cut, 'rename');
                }}
                className="os-btn-primary rounded-xl px-3.5 py-2 text-[12px] font-semibold text-center"
              >
                Conservar ambos (Renombrar)
              </button>
              <button
                type="button"
                onClick={() => {
                  const m = conflictModal;
                  setConflictModal(null);
                  void executePaste(m.sources, m.destDir, m.cut, 'overwrite');
                }}
                className="os-btn-secondary rounded-xl px-3.5 py-2 text-[12px] font-medium text-center"
              >
                Sobrescribir existentes
              </button>
              <button
                type="button"
                onClick={() => {
                  const m = conflictModal;
                  setConflictModal(null);
                  void executePaste(m.sources, m.destDir, m.cut, 'skip');
                }}
                className="rounded-xl px-3.5 py-2 text-[12px] text-[var(--os-text-secondary)] hover:bg-[var(--os-control-bg)]"
              >
                Omitir repetidos
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
