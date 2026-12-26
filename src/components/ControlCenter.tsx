import React, { useEffect, useRef } from 'react';
import {
  Battery,
  BatteryCharging,
  Cpu,
  Monitor,
  MonitorOff,
  Moon,
  Plug,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { isSimulationMode } from '../services/api';
import type {
  AppearanceConfig,
  PowerState,
  SettingsSection,
  ShellStatus,
  SystemControlsState,
  SystemMetrics,
} from '../types/kerno';
import { formatMbToGb, formatMinutesRemaining } from '../utils/format';

interface ControlCenterProps {
  open: boolean;
  onClose: () => void;
  controls: SystemControlsState | null;
  metrics: SystemMetrics | null;
  powerState: PowerState | null;
  shellStatus: ShellStatus | null;
  appearance: AppearanceConfig;
  purgingRam: boolean;
  onVolumeChange: (v: number) => void;
  onMuteToggle: () => void;
  onBrightnessChange: (b: number) => void;
  onToggleTheme: () => void;
  onToggleLauncherMode: () => void;
  onPurgeRam: () => void;
  onOpenSettingsSection: (section: SettingsSection) => void;
  onSimulateChargerToggle: () => void;
}

export const ControlCenter: React.FC<ControlCenterProps> = ({
  open,
  onClose,
  controls,
  metrics,
  powerState,
  shellStatus,
  appearance,
  purgingRam,
  onVolumeChange,
  onMuteToggle,
  onBrightnessChange,
  onToggleTheme,
  onToggleLauncherMode,
  onPurgeRam,
  onOpenSettingsSection,
  onSimulateChargerToggle,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('#btn-control-center')) return;
      if (panelRef.current && !panelRef.current.contains(target)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onClose]);

  if (!open || !controls) return null;

  const isDark = appearance.theme === 'dark';
  const inLauncherMode = Boolean(shellStatus?.launcherModeActive);
  const ramPct = Math.round(metrics?.ramPercent ?? 0);
  const effectiveVolume = controls.isMuted ? 0 : controls.volumePercent;

  return (
    <div
      ref={panelRef}
      id="panel-control-center"
      className="os-popover animate-os-pop fixed right-3 top-10 z-50 w-[336px] rounded-[22px] p-3.5 space-y-2.5 select-none"
    >
      {/* Row 1: Connectivity/Power Cluster + Theme & Launcher Mode Quick Tiles */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Left stacked cluster (macOS style) */}
        <div className="os-group flex flex-col justify-between p-2.5 space-y-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                controls.wifi.connected
                  ? 'bg-[var(--os-accent)] text-white'
                  : 'bg-[var(--os-control-bg)] text-[var(--os-text-muted)]'
              }`}
            >
              {controls.wifi.connected ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div className="text-[12px] font-semibold leading-tight">Wi-Fi</div>
              <div className="truncate text-[10.5px] text-[var(--os-text-secondary)]">
                {controls.wifi.connected ? controls.wifi.ssid ?? 'Conectado' : 'Desconectado'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettingsSection('power');
            }}
            className="flex items-center gap-2.5 rounded-lg p-0.5 text-left hover:opacity-85 transition-opacity"
          >
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                controls.battery.isAcOnline
                  ? 'bg-[var(--os-success)] text-white'
                  : 'bg-[var(--os-warning)] text-white'
              }`}
            >
              <Zap className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[12px] font-semibold leading-tight">Energía</div>
              <div className="truncate text-[10.5px] text-[var(--os-text-secondary)]">
                {powerState?.activeProfileId === 'battery_eco' ? 'Ahorro / Frío' : 'Rendimiento'}
              </div>
            </div>
          </button>
        </div>

        {/* Right 2 interactive tiles */}
        <div className="grid grid-rows-2 gap-2.5">
          <button
            id="btn-cc-toggle-theme"
            type="button"
            onClick={onToggleTheme}
            className="os-tile flex items-center gap-2.5 rounded-[14px] px-3 py-2 text-left"
          >
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                isDark ? 'bg-[var(--os-control-hover)] text-[#60cdff]' : 'bg-[#ff9f0a] text-white'
              }`}
            >
              {isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </div>
            <div className="min-w-0">
              <div className="text-[12px] font-semibold leading-tight">
                {isDark ? 'Oscuro' : 'Claro'}
              </div>
              <div className="text-[10px] text-[var(--os-text-secondary)]">Apariencia</div>
            </div>
          </button>

          <button
            id="btn-cc-launcher-mode"
            type="button"
            onClick={() => {
              onClose();
              onToggleLauncherMode();
            }}
            className={`flex items-center gap-2.5 rounded-[14px] px-3 py-2 text-left border transition-colors ${
              inLauncherMode
                ? 'bg-[var(--os-accent)] text-white border-transparent'
                : 'os-tile'
            }`}
          >
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                inLauncherMode ? 'bg-white/20 text-white' : 'bg-[var(--os-control-hover)]'
              }`}
            >
              {inLauncherMode ? <Monitor className="h-3.5 w-3.5" /> : <MonitorOff className="h-3.5 w-3.5" />}
            </div>
            <div className="min-w-0">
              <div className="text-[11.5px] font-semibold leading-tight truncate">
                {inLauncherMode ? 'Sin Explorer' : 'Modo Launcher'}
              </div>
              <div className={`text-[10px] ${inLauncherMode ? 'text-white/80' : 'text-[var(--os-text-secondary)]'}`}>
                {inLauncherMode ? 'Activo' : 'Activar'}
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Row 2: Live RAM Module with 1-Click Purge */}
      <div className="os-group p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettingsSection('ram');
            }}
            className="flex min-w-0 items-center gap-1.5 text-left hover:opacity-80"
          >
            <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--os-accent)]" />
            <span className="whitespace-nowrap text-[12px] font-semibold">RAM</span>
            <span className="whitespace-nowrap text-[11px] tabular-nums text-[var(--os-text-secondary)]">
              {metrics ? `${formatMbToGb(metrics.ramUsedMb)} / ${formatMbToGb(metrics.ramTotalMb)}` : '--'}
            </span>
          </button>

          <button
            id="btn-cc-purge-ram"
            type="button"
            disabled={purgingRam}
            onClick={onPurgeRam}
            className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[var(--os-accent)] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[var(--os-accent-hover)] disabled:opacity-55 transition-colors"
          >
            <Sparkles className={`h-3 w-3 ${purgingRam ? 'animate-spin' : ''}`} />
            <span>{purgingRam ? 'Purgando' : 'Liberar'}</span>
          </button>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--os-slider-track)]">
          <div
            className="h-full rounded-full bg-[var(--os-accent)] transition-all duration-500"
            style={{ width: `${Math.min(100, Math.max(4, ramPct))}%` }}
          />
        </div>
      </div>

      {/* Row 3: macOS Capsule Brightness Slider */}
      <div className="os-group px-3 py-2.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11.5px] font-semibold">
          <span>Pantalla</span>
          <span className="tabular-nums text-[var(--os-text-secondary)] font-normal">
            {controls.brightnessSupported ? `${controls.brightnessPercent}%` : 'No admitido'}
          </span>
        </div>
        <div className="relative flex h-6 items-center overflow-hidden rounded-full bg-[var(--os-slider-track)]">
          <div
            className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-[var(--os-slider-fill)] shadow-sm transition-all duration-75"
            style={{ width: `${Math.max(10, controls.brightnessPercent)}%` }}
          />
          <Sun className="pointer-events-none relative z-10 ml-2 h-3.5 w-3.5 text-[#1c1e24]" />
          <input
            id="cc-slider-brightness"
            type="range"
            min={5}
            max={100}
            disabled={!controls.brightnessSupported}
            value={controls.brightnessPercent}
            onChange={(e) => onBrightnessChange(Number(e.target.value))}
            className="absolute inset-0 z-20 h-full w-full cursor-pointer opacity-0"
            aria-label="Brillo de pantalla"
          />
        </div>
      </div>

      {/* Row 4: macOS Capsule Volume Slider */}
      <div className="os-group px-3 py-2.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11.5px] font-semibold">
          <span>Sonido</span>
          <span className="tabular-nums text-[var(--os-text-secondary)] font-normal">
            {controls.isMuted ? 'Silencio' : `${controls.volumePercent}%`}
          </span>
        </div>
        <div className="relative flex h-6 items-center overflow-hidden rounded-full bg-[var(--os-slider-track)]">
          <div
            className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-[var(--os-slider-fill)] shadow-sm transition-all duration-75"
            style={{ width: `${Math.max(10, effectiveVolume)}%` }}
          />
          <button
            type="button"
            onClick={onMuteToggle}
            className="relative z-30 ml-2 flex items-center justify-center text-[#1c1e24]"
            title="Silenciar / Activar sonido"
          >
            {effectiveVolume === 0 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <input
            id="cc-slider-volume"
            type="range"
            min={0}
            max={100}
            value={effectiveVolume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="absolute inset-0 left-7 z-20 h-full w-[calc(100%-1.75rem)] cursor-pointer opacity-0"
            aria-label="Volumen del sistema"
          />
        </div>
      </div>

      {/* Footer: Battery status + Simulation AC/DC switch */}
      <div className="flex items-center justify-between px-1 pt-0.5 text-[11px] text-[var(--os-text-secondary)]">
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          {controls.battery.isAcOnline ? (
            <BatteryCharging className="h-3.5 w-3.5 text-[var(--os-success)]" />
          ) : (
            <Battery className="h-3.5 w-3.5 text-[var(--os-warning)]" />
          )}
          <span>
            {controls.battery.percent}% ·{' '}
            {controls.battery.isAcOnline
              ? 'Enchufada (AC)'
              : formatMinutesRemaining(controls.battery.remainingMinutes)}
          </span>
        </span>

        {isSimulationMode() && (
          <button
            type="button"
            onClick={onSimulateChargerToggle}
            className="inline-flex items-center gap-1 rounded-md bg-[var(--os-control-bg)] px-2 py-0.5 text-[10.5px] font-medium hover:bg-[var(--os-control-hover)]"
          >
            <Plug className="h-3 w-3" />
            <span>{controls.battery.isAcOnline ? 'Batería' : 'AC'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
