import React, { useEffect, useRef, useState } from 'react';
import {
  AppWindow,
  Battery,
  BatteryCharging,
  LogOut,
  Maximize2,
  Minus,
  Monitor,
  Moon,
  Plug,
  Power,
  RotateCcw,
  ShieldAlert,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isSimulationMode, isTauriRuntime } from '../services/api';
import type { RunningWindow, ShellStatus, SystemControlsState } from '../types/kerno';
import { formatMinutesRemaining } from '../utils/format';

interface TopShellBarProps {
  shellStatus: ShellStatus | null;
  controls: SystemControlsState | null;
  runningWindows: RunningWindow[];
  onRefreshWindows: () => void;
  onFocusWindow: (hwnd: number) => void;
  onCloseWindow: (hwnd: number) => void;
  onVolumeChange: (val: number) => void;
  onMuteToggle: () => void;
  onBrightnessChange: (val: number) => void;
  onPowerAction: (action: 'exit_to_explorer' | 'suspend' | 'restart' | 'shutdown') => void;
  onSimulateChargerToggle?: () => void;
}

export const TopShellBar: React.FC<TopShellBarProps> = ({
  shellStatus,
  controls,
  runningWindows,
  onRefreshWindows,
  onFocusWindow,
  onCloseWindow,
  onVolumeChange,
  onMuteToggle,
  onBrightnessChange,
  onPowerAction,
  onSimulateChargerToggle,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [openMenu, setOpenMenu] = useState<'none' | 'windows' | 'controls' | 'power'>('none');
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const timeStr = new Intl.DateTimeFormat('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);

  const dateStr = new Intl.DateTimeFormat('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(now);

  const inLauncherMode = Boolean(shellStatus?.launcherModeActive);
  const simMode = isSimulationMode();

  const handleWindowControl = async (cmd: 'minimize' | 'maximize' | 'close') => {
    if (!isTauriRuntime()) return;
    try {
      const win = getCurrentWindow();
      if (cmd === 'minimize') await win.minimize();
      if (cmd === 'maximize') await win.toggleMaximize();
      if (cmd === 'close') await win.close();
    } catch {
      // Ignore outside Tauri
    }
  };

  return (
    <header
      ref={barRef}
      data-tauri-drag-region
      className="mica-topbar relative z-40 flex h-11 shrink-0 items-center justify-between px-3 select-none"
    >
      {/* Left: Brand, Shell State & Running Windows Switcher */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 pr-1" data-tauri-drag-region>
          <img src="/kerno-icon.svg" alt="Kerno" className="h-5 w-5 rounded-[5px]" />
          <span className="text-[13px] font-semibold tracking-tight text-[#f3f4f6]">Kerno</span>
        </div>

        {inLauncherMode ? (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#60cdff]/12 px-2 py-0.5 text-[11px] font-medium text-[#60cdff]">
            <Monitor className="h-3 w-3" />
            Modo Launcher · explorer.exe suspendido
          </span>
        ) : (
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-md bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#a1a7b3]">
            Escritorio Windows activo
          </span>
        )}

        {simMode && (
          <span className="hidden md:inline-flex items-center rounded-md bg-[#f0b443]/12 px-2 py-0.5 text-[11px] font-medium text-[#f0b443]">
            Simulación
          </span>
        )}

        {/* Running Windows Switcher (Replaces Windows Taskbar in Launcher Mode) */}
        <div className="relative">
          <button
            id="btn-window-switcher"
            type="button"
            onClick={() => {
              const next = openMenu === 'windows' ? 'none' : 'windows';
              setOpenMenu(next);
              if (next === 'windows') onRefreshWindows();
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${
              openMenu === 'windows'
                ? 'bg-white/[0.11] text-white'
                : 'bg-white/[0.045] text-[#d1d5db] hover:bg-white/[0.085]'
            }`}
            title="Cambiador de ventanas abiertas"
          >
            <AppWindow className="h-3.5 w-3.5 text-[#60cdff]" />
            <span>Ventanas</span>
            <span className="tabular-nums rounded bg-white/[0.08] px-1.5 py-0.2 text-[10px] text-[#e5e7eb]">
              {runningWindows.length}
            </span>
          </button>

          {openMenu === 'windows' && (
            <div className="fluent-popover absolute left-0 top-9 w-80 rounded-xl p-2 z-50">
              <div className="flex items-center justify-between px-2 py-1.5 border-b border-white/[0.07]">
                <span className="text-[12px] font-semibold text-[#f3f4f6]">
                  Aplicaciones abiertas
                </span>
                <span className="text-[11px] text-[#717784]">Ctrl+Shift+Space</span>
              </div>
              <div className="mt-1.5 max-h-64 overflow-y-auto space-y-1">
                {runningWindows.length === 0 ? (
                  <p className="px-2 py-5 text-center text-[12px] text-[#717784]">
                    No hay otras ventanas abiertas.
                  </p>
                ) : (
                  runningWindows.map((w) => (
                    <div
                      key={w.hwnd}
                      className="group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 hover:bg-white/[0.06] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onFocusWindow(w.hwnd);
                          setOpenMenu('none');
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-[12px] font-medium text-[#f3f4f6]">
                          {w.title}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[#717784]">
                          <span className="truncate">{w.processName}</span>
                          <span className="tabular-nums">· {w.memoryMb} MB</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCloseWindow(w.hwnd)}
                        className="rounded-md p-1 text-[#717784] opacity-70 hover:bg-[#f06a78]/15 hover:text-[#f06a78] hover:opacity-100"
                        title="Cerrar ventana"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Quick Controls (Wi-Fi, Volume, Brightness, Battery), Clock, Power Menu & Window Controls */}
      <div className="flex items-center gap-1.5">
        {/* System Quick Controls Button */}
        <div className="relative">
          <button
            id="btn-system-controls"
            type="button"
            onClick={() => setOpenMenu(openMenu === 'controls' ? 'none' : 'controls')}
            className={`flex items-center gap-2.5 rounded-md px-2.5 py-1 text-[12px] transition-colors ${
              openMenu === 'controls'
                ? 'bg-white/[0.11] text-white'
                : 'hover:bg-white/[0.07] text-[#d1d5db]'
            }`}
            title="Controles rápidos: Wi-Fi, volumen, brillo y batería"
          >
            <span className="inline-flex items-center gap-1" title={controls?.wifi.ssid ?? 'Sin Wi-Fi'}>
              {controls?.wifi.connected ? (
                <Wifi className="h-3.5 w-3.5 text-[#e5e7eb]" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-[#717784]" />
              )}
            </span>

            <span className="inline-flex items-center gap-1 tabular-nums">
              {controls?.isMuted || controls?.volumePercent === 0 ? (
                <VolumeX className="h-3.5 w-3.5 text-[#a1a7b3]" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#e5e7eb]" />
              )}
              <span className="hidden lg:inline text-[11px] text-[#a1a7b3]">
                {controls?.isMuted ? '0%' : `${controls?.volumePercent ?? 65}%`}
              </span>
            </span>

            <span className="inline-flex items-center gap-1 tabular-nums">
              {controls?.battery.isAcOnline ? (
                <BatteryCharging className="h-3.5 w-3.5 text-[#4cc38a]" />
              ) : (
                <Battery className="h-3.5 w-3.5 text-[#f0b443]" />
              )}
              <span className="text-[11px] font-medium text-[#e5e7eb]">
                {controls?.battery.percent ?? 100}%
              </span>
              <span className="hidden sm:inline text-[10px] text-[#717784]">
                {controls?.battery.isAcOnline ? 'AC' : 'BAT'}
              </span>
            </span>
          </button>

          {openMenu === 'controls' && controls && (
            <div className="fluent-popover absolute right-0 top-9 w-80 rounded-xl p-3.5 z-50 space-y-3.5">
              {/* Connectivity & Battery Header */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-white/[0.045] px-3 py-2.5 border border-white/[0.06]">
                  <div className="flex items-center gap-2 text-[12px] font-medium text-[#f3f4f6]">
                    {controls.wifi.connected ? (
                      <Wifi className="h-4 w-4 text-[#60cdff]" />
                    ) : (
                      <WifiOff className="h-4 w-4 text-[#717784]" />
                    )}
                    <span className="truncate">{controls.wifi.ssid ?? 'Desconectado'}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-[#717784] tabular-nums">
                    {controls.wifi.connected ? `Señal ${controls.wifi.signalPercent}%` : 'Sin red Wi-Fi'}
                  </div>
                </div>

                <div className="rounded-lg bg-white/[0.045] px-3 py-2.5 border border-white/[0.06]">
                  <div className="flex items-center gap-2 text-[12px] font-medium text-[#f3f4f6] tabular-nums">
                    {controls.battery.isAcOnline ? (
                      <Plug className="h-4 w-4 text-[#4cc38a]" />
                    ) : (
                      <Battery className="h-4 w-4 text-[#f0b443]" />
                    )}
                    <span>
                      {controls.battery.percent}% · {controls.battery.isAcOnline ? 'Enchufada' : 'Batería'}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-[#717784]">
                    {controls.battery.isAcOnline
                      ? controls.battery.isCharging
                        ? 'Cargando · Modo AC'
                        : 'Corriente AC'
                      : formatMinutesRemaining(controls.battery.remainingMinutes)}
                  </div>
                </div>
              </div>

              {/* Volume Control */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <button
                    type="button"
                    onClick={onMuteToggle}
                    className="inline-flex items-center gap-1.5 text-[#d1d5db] hover:text-white"
                  >
                    {controls.isMuted || controls.volumePercent === 0 ? (
                      <VolumeX className="h-4 w-4 text-[#a1a7b3]" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-[#60cdff]" />
                    )}
                    <span>Volumen</span>
                  </button>
                  <span className="tabular-nums text-[11px] text-[#a1a7b3]">
                    {controls.isMuted ? 'Silenciado' : `${controls.volumePercent}%`}
                  </span>
                </div>
                <input
                  id="slider-volume"
                  type="range"
                  min={0}
                  max={100}
                  value={controls.isMuted ? 0 : controls.volumePercent}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  className="fluent-slider w-full"
                />
              </div>

              {/* Brightness Control */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="inline-flex items-center gap-1.5 text-[#d1d5db]">
                    <Sun className="h-4 w-4 text-[#f0b443]" />
                    <span>Brillo de pantalla</span>
                  </span>
                  <span className="tabular-nums text-[11px] text-[#a1a7b3]">
                    {controls.brightnessSupported ? `${controls.brightnessPercent}%` : 'No admitido'}
                  </span>
                </div>
                <input
                  id="slider-brightness"
                  type="range"
                  min={5}
                  max={100}
                  disabled={!controls.brightnessSupported}
                  value={controls.brightnessPercent}
                  onChange={(e) => onBrightnessChange(Number(e.target.value))}
                  className="fluent-slider w-full disabled:opacity-40"
                />
              </div>

              {simMode && onSimulateChargerToggle && (
                <button
                  type="button"
                  onClick={onSimulateChargerToggle}
                  className="fluent-btn-secondary w-full rounded-lg px-3 py-1.5 text-[11px] font-medium"
                >
                  Simular {controls.battery.isAcOnline ? 'desenchufar cargador (Batería)' : 'enchufar cargador (AC)'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Live Clock */}
        <div className="hidden sm:flex flex-col items-end leading-tight px-2 tabular-nums">
          <span className="text-[12px] font-medium text-[#f3f4f6]">{timeStr}</span>
          <span className="text-[10px] text-[#717784] capitalize">{dateStr}</span>
        </div>

        {/* Power & Safe Exit Menu */}
        <div className="relative">
          <button
            id="btn-power-menu"
            type="button"
            onClick={() => setOpenMenu(openMenu === 'power' ? 'none' : 'power')}
            className={`inline-flex items-center justify-center rounded-md p-1.5 transition-colors ${
              openMenu === 'power'
                ? 'bg-white/[0.11] text-white'
                : 'text-[#d1d5db] hover:bg-white/[0.08]'
            }`}
            title="Energía y salida segura"
          >
            <Power className="h-3.5 w-3.5" />
          </button>

          {openMenu === 'power' && (
            <div className="fluent-popover absolute right-0 top-9 w-64 rounded-xl p-1.5 z-50">
              <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#717784]">
                Energía y salida segura
              </div>

              {inLauncherMode && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu('none');
                    onPowerAction('exit_to_explorer');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium text-[#60cdff] hover:bg-[#60cdff]/12 transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Volver al escritorio Windows</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setOpenMenu('none');
                  onPowerAction('suspend');
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12px] text-[#e5e7eb] hover:bg-white/[0.07] transition-colors"
              >
                <Moon className="h-4 w-4 text-[#a1a7b3]" />
                <span>Suspender equipo</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu('none');
                  onPowerAction('restart');
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12px] text-[#e5e7eb] hover:bg-white/[0.07] transition-colors"
              >
                <RotateCcw className="h-4 w-4 text-[#a1a7b3]" />
                <span>Reiniciar Windows 11</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu('none');
                  onPowerAction('shutdown');
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12px] text-[#f06a78] hover:bg-[#f06a78]/12 transition-colors"
              >
                <Power className="h-4 w-4" />
                <span>Apagar equipo</span>
              </button>

              <div className="mt-1.5 border-t border-white/[0.07] px-2.5 pt-2 pb-1 flex items-center gap-1.5 text-[10px] text-[#717784]">
                <ShieldAlert className="h-3 w-3 shrink-0 text-[#f0b443]" />
                <span>Emergencia: Ctrl+Alt+Shift+E restaura explorer.exe</span>
              </div>
            </div>
          )}
        </div>

        {/* Frameless Window Controls (shown when not in fullscreen Launcher Mode) */}
        {!inLauncherMode && isTauriRuntime() && (
          <div className="ml-1 flex items-center border-l border-white/[0.08] pl-1.5">
            <button
              type="button"
              onClick={() => handleWindowControl('minimize')}
              className="rounded p-1.5 text-[#a1a7b3] hover:bg-white/[0.08] hover:text-white"
              title="Minimizar"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleWindowControl('maximize')}
              className="rounded p-1.5 text-[#a1a7b3] hover:bg-white/[0.08] hover:text-white"
              title="Maximizar"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => handleWindowControl('close')}
              className="rounded p-1.5 text-[#a1a7b3] hover:bg-[#c42b1c] hover:text-white"
              title="Cerrar"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
