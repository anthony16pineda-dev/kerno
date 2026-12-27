import React, { useEffect, useRef, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  Bluetooth,
  LogOut,
  Maximize2,
  Minus,
  Monitor,
  MonitorOff,
  Moon,
  Power,
  RotateCcw,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isSimulationMode, isTauriRuntime } from '../services/api';
import type { ShellStatus, SystemControlsState } from '../types/kerno';

interface MenuBarProps {
  activeContextLabel: string;
  shellStatus: ShellStatus | null;
  controls: SystemControlsState | null;
  controlCenterOpen: boolean;
  onToggleControlCenter: () => void;
  onOpenSettings: () => void;
  onOpenLaunchpad: () => void;
  onToggleLauncherMode: () => void;
  onPowerAction: (action: 'exit_to_explorer' | 'suspend' | 'restart' | 'shutdown') => void;
}

export const MenuBar: React.FC<MenuBarProps> = ({
  activeContextLabel,
  shellStatus,
  controls,
  controlCenterOpen,
  onToggleControlCenter,
  onOpenSettings,
  onOpenLaunchpad,
  onToggleLauncherMode,
  onPowerAction,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [kernoMenuOpen, setKernoMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setKernoMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const datePart = new Intl.DateTimeFormat('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(now);

  const timePart = new Intl.DateTimeFormat('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);

  const inLauncherMode = Boolean(shellStatus?.launcherModeActive);

  const handleWindowControl = async (cmd: 'minimize' | 'maximize' | 'close') => {
    if (!isTauriRuntime()) return;
    try {
      const win = getCurrentWindow();
      if (cmd === 'minimize') await win.minimize();
      if (cmd === 'maximize') await win.toggleMaximize();
      if (cmd === 'close') await win.close();
    } catch {
      // ignore outside Tauri
    }
  };

  return (
    <header
      data-tauri-drag-region
      className="os-menubar relative z-50 flex h-8 shrink-0 items-center justify-between px-3 text-[12.5px] select-none"
    >
      {/* Left: Apple-style Kerno System Menu + Active Context */}
      <div ref={menuRef} className="relative flex items-center gap-1">
        <button
          id="btn-kerno-menu"
          type="button"
          onClick={() => setKernoMenuOpen((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-semibold transition-colors ${
            kernoMenuOpen ? 'bg-[var(--os-control-hover)]' : 'hover:bg-[var(--os-control-bg)]'
          }`}
        >
          <img src="/kerno-icon.svg" alt="Kerno" className="h-4 w-4 rounded-[4px]" />
          <span className="tracking-tight">Kerno</span>
        </button>

        <span
          data-tauri-drag-region
          className="px-2 py-0.5 text-[12px] font-medium text-[var(--os-text-secondary)]"
        >
          {activeContextLabel}
        </span>

        {inLauncherMode && (
          <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-[var(--os-accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--os-accent)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--os-accent)]" />
            Modo Launcher
          </span>
        )}

        {isSimulationMode() && (
          <span className="hidden sm:inline-flex items-center rounded-full bg-[var(--os-control-bg)] px-2 py-0.5 text-[10.5px] text-[var(--os-text-muted)]">
            Vista previa
          </span>
        )}

        {/* Dropdown Menu (macOS Apple menu aesthetic) */}
        {kernoMenuOpen && (
          <div className="os-popover animate-os-pop absolute left-0 top-8 w-64 rounded-xl p-1.5 z-50 text-[12.5px]">
            <button
              type="button"
              onClick={() => {
                setKernoMenuOpen(false);
                onOpenLaunchpad();
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white transition-colors"
            >
              <span>Abrir Launchpad</span>
              <span className="text-[10.5px] opacity-60">Espacio</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setKernoMenuOpen(false);
                onOpenSettings();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white transition-colors"
            >
              <Settings className="h-3.5 w-3.5 opacity-80" />
              <span>Ajustes y Optimizador...</span>
            </button>

            <div className="my-1 h-px bg-[var(--os-divider)]" />

            <button
              type="button"
              onClick={() => {
                setKernoMenuOpen(false);
                onToggleLauncherMode();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white transition-colors"
            >
              {inLauncherMode ? (
                <>
                  <Monitor className="h-3.5 w-3.5 opacity-80" />
                  <span>Volver al escritorio Windows</span>
                </>
              ) : (
                <>
                  <MonitorOff className="h-3.5 w-3.5 opacity-80" />
                  <span>Activar Modo Launcher (sin Explorer)</span>
                </>
              )}
            </button>

            {inLauncherMode && (
              <button
                type="button"
                onClick={() => {
                  setKernoMenuOpen(false);
                  onPowerAction('exit_to_explorer');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white transition-colors"
              >
                <LogOut className="h-3.5 w-3.5 opacity-80" />
                <span>Restaurar explorer.exe</span>
              </button>
            )}

            <div className="my-1 h-px bg-[var(--os-divider)]" />

            <button
              type="button"
              onClick={() => {
                setKernoMenuOpen(false);
                onPowerAction('suspend');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white transition-colors"
            >
              <Moon className="h-3.5 w-3.5 opacity-80" />
              <span>Suspender</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setKernoMenuOpen(false);
                onPowerAction('restart');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5 opacity-80" />
              <span>Reiniciar...</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setKernoMenuOpen(false);
                onPowerAction('shutdown');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--os-danger)] hover:bg-[var(--os-danger)] hover:text-white transition-colors"
            >
              <Power className="h-3.5 w-3.5" />
              <span>Apagar equipo...</span>
            </button>

            <div className="mt-1 border-t border-[var(--os-divider)] px-2.5 pt-1.5 pb-0.5 flex items-center gap-1.5 text-[10px] text-[var(--os-text-muted)]">
              <ShieldAlert className="h-3 w-3 shrink-0" />
              <span>Emergencia: Ctrl+Alt+Shift+E</span>
            </div>
          </div>
        )}
      </div>

      {/* Right: macOS System Tray (Wi-Fi, Battery, Control Center, Clock) */}
      <div className="flex items-center gap-1">
        <button
          id="btn-control-center"
          type="button"
          onClick={onToggleControlCenter}
          className={`flex items-center gap-2.5 rounded-md px-2.5 py-0.5 transition-colors ${
            controlCenterOpen
              ? 'bg-[var(--os-control-hover)]'
              : 'hover:bg-[var(--os-control-bg)]'
          }`}
          title="Abrir Centro de Control"
        >
          {/* Wi-Fi */}
          <span title={controls?.wifi.connected ? `${controls.wifi.ssid ?? 'Wi-Fi'} (${controls.wifi.signalPercent}%)` : 'Sin Wi-Fi'}>
            {controls?.wifi.connected ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 opacity-55" />
            )}
          </span>

          {/* Bluetooth */}
          <span title={controls?.bluetoothEnabled ? 'Bluetooth activado' : 'Bluetooth desactivado'}>
            <Bluetooth
              className={`h-3.5 w-3.5 ${
                controls?.bluetoothEnabled ? 'opacity-95' : 'opacity-40'
              }`}
            />
          </span>

          {/* Battery + AC/DC */}
          <span className="inline-flex items-center gap-1 tabular-nums text-[12px]">
            <span className="text-[var(--os-text-secondary)]">{controls?.battery.percent ?? 100}%</span>
            {controls?.battery.isAcOnline ? (
              <BatteryCharging className="h-3.5 w-3.5 text-[var(--os-success)]" />
            ) : (
              <Battery className="h-3.5 w-3.5" />
            )}
          </span>

          {/* Control Center Two-Slider Glyph */}
          <SlidersHorizontal className="h-3.5 w-3.5 opacity-90" />
        </button>

        {/* Date & Clock */}
        <button
          type="button"
          onClick={onToggleControlCenter}
          className="flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12px] font-medium tabular-nums hover:bg-[var(--os-control-bg)] transition-colors"
        >
          <span className="hidden sm:inline capitalize text-[var(--os-text-secondary)]">{datePart}</span>
          <span>{timePart}</span>
        </button>

        {/* Native Window Buttons (only when running windowed in Tauri) */}
        {!inLauncherMode && isTauriRuntime() && (
          <div className="ml-1 flex items-center gap-0.5 border-l border-[var(--os-divider)] pl-1.5">
            <button
              type="button"
              onClick={() => handleWindowControl('minimize')}
              className="rounded p-1 opacity-75 hover:bg-[var(--os-control-hover)] hover:opacity-100"
              title="Minimizar"
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => handleWindowControl('maximize')}
              className="rounded p-1 opacity-75 hover:bg-[var(--os-control-hover)] hover:opacity-100"
              title="Maximizar"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => handleWindowControl('close')}
              className="rounded p-1 opacity-75 hover:bg-[#e53935] hover:text-white hover:opacity-100"
              title="Cerrar"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
