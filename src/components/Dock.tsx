import React, { useEffect, useRef, useState } from 'react';
import { Folder, Monitor, MonitorOff, Settings, Trash2, X } from 'lucide-react';
import type { AppEntry, RunningWindow, ShellStatus } from '../types/kerno';
import { AppSquircleIcon } from './AppSquircleIcon';

interface DockProps {
  pinnedApps: AppEntry[];
  runningWindows: RunningWindow[];
  shellStatus: ShellStatus | null;
  launchpadOpen: boolean;
  settingsOpen: boolean;
  explorerOpen?: boolean;
  magnificationEnabled: boolean;
  cleaningStorage: boolean;
  onToggleLaunchpad: () => void;
  onOpenExplorer: () => void;
  onLaunchApp: (app: AppEntry) => void;
  onAppContextMenu: (e: React.MouseEvent, app: AppEntry) => void;
  onFocusWindow: (hwnd: number) => void;
  onCloseWindow: (hwnd: number) => void;
  onOpenSettings: (section?: 'ram' | 'storage' | 'power' | 'appearance' | 'security') => void;
  onQuickClean: () => void;
  onToggleLauncherMode: () => void;
}

export const Dock: React.FC<DockProps> = ({
  pinnedApps,
  runningWindows,
  shellStatus,
  launchpadOpen,
  settingsOpen,
  explorerOpen = false,
  magnificationEnabled,
  cleaningStorage,
  onToggleLaunchpad,
  onOpenExplorer,
  onLaunchApp,
  onAppContextMenu,
  onFocusWindow,
  onCloseWindow,
  onOpenSettings,
  onQuickClean,
  onToggleLauncherMode,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [windowMenu, setWindowMenu] = useState<{ x: number; y: number; win: RunningWindow } | null>(null);
  const [trashMenu, setTrashMenu] = useState<{ x: number; y: number } | null>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const closeMenus = () => {
      setWindowMenu(null);
      setTrashMenu(null);
    };
    window.addEventListener('click', closeMenus);
    return () => window.removeEventListener('click', closeMenus);
  }, []);

  const getScale = (idx: number): number => {
    if (!magnificationEnabled || hoveredIdx === null) return 1;
    const dist = Math.abs(idx - hoveredIdx);
    if (dist === 0) return 1.28;
    if (dist === 1) return 1.14;
    if (dist === 2) return 1.05;
    return 1;
  };

  const getLift = (idx: number): number => {
    if (!magnificationEnabled || hoveredIdx === null) return 0;
    const dist = Math.abs(idx - hoveredIdx);
    if (dist === 0) return -10;
    if (dist === 1) return -5;
    if (dist === 2) return -2;
    return 0;
  };

  const inLauncherMode = Boolean(shellStatus?.launcherModeActive);
  let cursorIdx = 0;

  const renderDockButton = (
    key: string,
    label: string,
    iconNode: React.ReactNode,
    onClick: () => void,
    opts?: {
      activeDot?: boolean;
      id?: string;
      onContextMenu?: (e: React.MouseEvent) => void;
    },
  ) => {
    const idx = cursorIdx++;
    const scale = getScale(idx);
    const lift = getLift(idx);
    const isHovered = hoveredIdx === idx;

    return (
      <div
        key={key}
        className="relative flex flex-col items-center"
        onMouseEnter={() => setHoveredIdx(idx)}
      >
        {/* Floating macOS Dock Tooltip */}
        {isHovered && (
          <div className="os-popover pointer-events-none absolute -top-11 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] font-medium shadow-lg">
            {label}
          </div>
        )}

        <button
          id={opts?.id}
          type="button"
          onClick={onClick}
          onContextMenu={opts?.onContextMenu}
          style={{
            transform: `translateY(${lift}px) scale(${scale})`,
            transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="relative flex h-12 w-12 items-center justify-center rounded-[13px] focus:outline-none origin-bottom"
          aria-label={label}
        >
          {iconNode}
        </button>

        {/* Active indicator dot */}
        <span
          className={`mt-1 h-1 w-1 rounded-full transition-opacity ${
            opts?.activeDot ? 'bg-[var(--os-text)] opacity-85' : 'opacity-0'
          }`}
        />
      </div>
    );
  };

  const visibleFavorites = pinnedApps.slice(0, 7);
  const visibleWindows = runningWindows.slice(0, 5);

  return (
    <>
      <div
        ref={dockRef}
        className="pointer-events-none fixed inset-x-0 bottom-3.5 z-40 flex justify-center px-4 select-none"
      >
        <div
          onMouseLeave={() => setHoveredIdx(null)}
          className="os-dock pointer-events-auto flex items-end gap-2 rounded-[22px] px-3 pt-2 pb-1.5"
        >
          {/* Launchpad Icon (macOS 9-tile glass squircle) */}
          {renderDockButton(
            'dock-launchpad',
            'Launchpad (Espacio)',
            <div
              className="flex h-12 w-12 items-center justify-center rounded-[13px] shadow-[0_8px_18px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.38)]"
              style={{
                background: 'linear-gradient(155deg, #2a3142 0%, #151923 100%)',
              }}
            >
              <div className="grid grid-cols-3 gap-[3.5px]">
                <span className="h-[6px] w-[6px] rounded-[2px] bg-[#60cdff]" />
                <span className="h-[6px] w-[6px] rounded-[2px] bg-[#30d158]" />
                <span className="h-[6px] w-[6px] rounded-[2px] bg-[#ff9f0a]" />
                <span className="h-[6px] w-[6px] rounded-[2px] bg-[#ff6b6b]" />
                <span className="h-[6px] w-[6px] rounded-[2px] bg-[#f5f5f7]" />
                <span className="h-[6px] w-[6px] rounded-[2px] bg-[#38bdf8]" />
                <span className="h-[6px] w-[6px] rounded-[2px] bg-[#fbbf24]" />
                <span className="h-[6px] w-[6px] rounded-[2px] bg-[#34d399]" />
                <span className="h-[6px] w-[6px] rounded-[2px] bg-[#0a84ff]" />
              </div>
            </div>,
            onToggleLaunchpad,
            { id: 'dock-btn-launchpad', activeDot: launchpadOpen },
          )}

          {/* Integrated Multi-Window File Explorer Icon */}
          {renderDockButton(
            'dock-explorer',
            'Explorador de Archivos (Ctrl+Shift+E)',
            <div
              className="flex h-12 w-12 items-center justify-center rounded-[13px] shadow-[0_8px_18px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.42)]"
              style={{
                background: 'linear-gradient(155deg, #60cdff 0%, #0078d4 100%)',
              }}
            >
              <Folder className="h-6 w-6 fill-white/90 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)]" />
            </div>,
            onOpenExplorer,
            { id: 'dock-btn-explorer', activeDot: explorerOpen },
          )}

          {/* Pinned Favorite Apps */}
          {visibleFavorites.map((app) =>
            renderDockButton(
              `fav-${app.id}`,
              app.name,
              <AppSquircleIcon
                name={app.name}
                category={app.category}
                source={app.source}
                iconDataUrl={app.iconDataUrl}
                size={48}
              />,
              () => onLaunchApp(app),
              {
                onContextMenu: (e) => onAppContextMenu(e, app),
              },
            ),
          )}

          {/* Running Open Windows Section */}
          {visibleWindows.length > 0 && (
            <>
              <div className="mx-1 mb-2.5 h-8 w-px bg-[var(--os-divider)]" />
              {visibleWindows.map((win) => {
                const matchedIcon =
                  win.iconDataUrl ??
                  pinnedApps.find(
                    (a) =>
                      win.executable &&
                      a.executable.toLowerCase() === win.executable.toLowerCase(),
                  )?.iconDataUrl ??
                  null;
                return renderDockButton(
                  `win-${win.hwnd}`,
                  `${win.title} (${win.memoryMb} MB)`,
                  <AppSquircleIcon name={win.title} iconDataUrl={matchedIcon} size={48} />,
                  () => onFocusWindow(win.hwnd),
                  {
                    activeDot: true,
                    onContextMenu: (e) => {
                      e.preventDefault();
                      setWindowMenu({ x: e.clientX, y: e.clientY, win });
                    },
                  },
                );
              })}
            </>
          )}

          {/* Divider before System Tools */}
          <div className="mx-1 mb-2.5 h-8 w-px bg-[var(--os-divider)]" />

          {/* Optimizer & System Settings */}
          {renderDockButton(
            'dock-settings',
            'Ajustes y Optimizador',
            <div
              className="flex h-12 w-12 items-center justify-center rounded-[13px] shadow-[0_8px_18px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.4)]"
              style={{
                background: 'linear-gradient(155deg, #8e98a8 0%, #4b5362 100%)',
              }}
            >
              <Settings className="h-6 w-6 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]" />
            </div>,
            () => onOpenSettings(),
            { id: 'dock-btn-settings', activeDot: settingsOpen },
          )}

          {/* Quick Clean / Recycle Bin */}
          {renderDockButton(
            'dock-quick-clean',
            cleaningStorage ? 'Limpiando espacio...' : 'Limpieza Rápida en 1 clic (clic der. para Almacenamiento)',
            <div
              className="flex h-12 w-12 items-center justify-center rounded-[13px] shadow-[0_8px_18px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.38)]"
              style={{
                background: 'linear-gradient(155deg, #38bdf8 0%, #0284c7 100%)',
              }}
            >
              <Trash2 className={`h-5 w-5 text-white ${cleaningStorage ? 'animate-bounce' : ''}`} />
            </div>,
            onQuickClean,
            {
              id: 'dock-btn-quick-clean',
              onContextMenu: (e) => {
                e.preventDefault();
                setTrashMenu({ x: e.clientX, y: e.clientY });
              },
            },
          )}

          {/* Launcher Mode Toggle (Suspend/Restore explorer.exe) */}
          {renderDockButton(
            'dock-shell-mode',
            inLauncherMode ? 'Volver al escritorio Windows' : 'Activar Modo Launcher (sin Explorer)',
            <div
              className="flex h-12 w-12 items-center justify-center rounded-[13px] shadow-[0_8px_18px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.38)]"
              style={{
                background: inLauncherMode
                  ? 'linear-gradient(155deg, #30d158 0%, #1d8f3c 100%)'
                  : 'linear-gradient(155deg, #0a84ff 0%, #0055c4 100%)',
              }}
            >
              {inLauncherMode ? (
                <Monitor className="h-5 w-5 text-white" />
              ) : (
                <MonitorOff className="h-5 w-5 text-white" />
              )}
            </div>,
            onToggleLauncherMode,
            { id: 'dock-btn-launcher-mode', activeDot: inLauncherMode },
          )}
        </div>
      </div>

      {/* Right-click context menu for Running Window in Dock */}
      {windowMenu && (
        <div
          style={{ left: Math.min(windowMenu.x, window.innerWidth - 200), top: windowMenu.y - 84 }}
          className="os-popover animate-os-pop fixed z-50 w-48 rounded-xl p-1.5 text-[12px]"
        >
          <div className="truncate px-2.5 py-1 text-[11px] font-medium text-[var(--os-text-muted)]">
            {windowMenu.win.processName}
          </div>
          <button
            type="button"
            onClick={() => onFocusWindow(windowMenu.win.hwnd)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
          >
            <span>Traer al frente</span>
          </button>
          <button
            type="button"
            onClick={() => onCloseWindow(windowMenu.win.hwnd)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--os-danger)] hover:bg-[var(--os-danger)] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cerrar ventana</span>
          </button>
        </div>
      )}

      {/* Right-click context menu for Quick Clean / Trash */}
      {trashMenu && (
        <div
          style={{ left: Math.min(trashMenu.x, window.innerWidth - 220), top: trashMenu.y - 84 }}
          className="os-popover animate-os-pop fixed z-50 w-52 rounded-xl p-1.5 text-[12px]"
        >
          <button
            type="button"
            onClick={onQuickClean}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
          >
            <span>Ejecutar Limpieza Rápida</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenSettings('storage')}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
          >
            <span>Abrir Almacenamiento...</span>
          </button>
        </div>
      )}
    </>
  );
};
