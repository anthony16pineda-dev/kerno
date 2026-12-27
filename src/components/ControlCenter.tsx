import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  Bluetooth,
  BluetoothOff,
  Check,
  ChevronRight,
  Cpu,
  ExternalLink,
  Gamepad2,
  Headphones,
  Keyboard,
  Lock,
  Monitor,
  MonitorOff,
  Moon,
  Plug,
  RefreshCw,
  Smartphone,
  Sparkles,
  Speaker,
  Sun,
  Usb,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { isSimulationMode, kernoApi } from '../services/api';
import type {
  AppearanceConfig,
  AudioOutputDevice,
  BluetoothDevice,
  BluetoothState,
  PowerState,
  SettingsSection,
  ShellStatus,
  SystemControlsState,
  SystemMetrics,
  WifiNetwork,
  WifiState,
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
  onControlsRefresh?: () => void;
  onNotify?: (title: string, description?: string, tone?: 'info' | 'success' | 'warning' | 'danger') => void;
}

type ExpandedPanel = 'none' | 'wifi' | 'bluetooth' | 'audio';

function btDeviceIcon(type: BluetoothDevice['deviceType']) {
  switch (type) {
    case 'audio':
      return <Headphones className="h-3.5 w-3.5" />;
    case 'input':
      return <Keyboard className="h-3.5 w-3.5" />;
    case 'gamepad':
      return <Gamepad2 className="h-3.5 w-3.5" />;
    case 'phone':
      return <Smartphone className="h-3.5 w-3.5" />;
    default:
      return <Bluetooth className="h-3.5 w-3.5" />;
  }
}

function audioDeviceIcon(type: AudioOutputDevice['deviceType']) {
  switch (type) {
    case 'headphones':
      return <Headphones className="h-3.5 w-3.5" />;
    case 'hdmi':
      return <Monitor className="h-3.5 w-3.5" />;
    case 'usb':
      return <Usb className="h-3.5 w-3.5" />;
    default:
      return <Speaker className="h-3.5 w-3.5" />;
  }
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
  onControlsRefresh,
  onNotify,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState<ExpandedPanel>('none');

  const [wifiState, setWifiState] = useState<WifiState | null>(null);
  const [wifiNetworks, setWifiNetworks] = useState<WifiNetwork[]>([]);
  const [scanningWifi, setScanningWifi] = useState(false);
  const [busyWifi, setBusyWifi] = useState<string | null>(null);
  const [pwdSsid, setPwdSsid] = useState<string | null>(null);
  const [pwdInput, setPwdInput] = useState('');

  const [btState, setBtState] = useState<BluetoothState | null>(null);
  const [busyBt, setBusyBt] = useState<string | null>(null);

  const [audioOutputs, setAudioOutputs] = useState<AudioOutputDevice[]>([]);
  const [busyAudio, setBusyAudio] = useState<string | null>(null);

  const loadConnectivity = useCallback(async () => {
    try {
      const data = await kernoApi.getConnectivityState();
      setWifiState(data.wifi);
      setBtState(data.bluetooth);
      setAudioOutputs(data.audioOutputs);
    } catch {
      // Keep UI functional using SystemControlsState fallback
    }
  }, []);

  const refreshWifiList = useCallback(async () => {
    setScanningWifi(true);
    try {
      const nets = await kernoApi.scanWifiNetworks();
      setWifiNetworks(nets);
    } catch (e) {
      onNotify?.('Error escaneando Wi-Fi', String(e), 'danger');
    } finally {
      setScanningWifi(false);
    }
  }, [onNotify]);

  useEffect(() => {
    if (!open) {
      setExpanded('none');
      setPwdSsid(null);
      setPwdInput('');
      return;
    }
    void loadConnectivity();
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('#btn-control-center')) return;
      if (panelRef.current && !panelRef.current.contains(target)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onClose, loadConnectivity]);

  useEffect(() => {
    if (open && expanded === 'wifi' && (wifiState?.enabled ?? controls?.wifi.connected)) {
      void refreshWifiList();
    }
  }, [open, expanded, wifiState?.enabled, controls?.wifi.connected, refreshWifiList]);

  if (!open || !controls) return null;

  const isDark = appearance.theme === 'dark';
  const inLauncherMode = Boolean(shellStatus?.launcherModeActive);
  const ramPct = Math.round(metrics?.ramPercent ?? 0);
  const effectiveVolume = controls.isMuted ? 0 : controls.volumePercent;

  const wifiEnabled = wifiState?.enabled ?? controls.wifi.connected;
  const wifiConnected = wifiState?.connected ?? controls.wifi.connected;
  const wifiSsid = wifiState?.ssid ?? controls.wifi.ssid;
  const wifiSignal = wifiState?.signalPercent ?? controls.wifi.signalPercent;

  const btEnabled = btState?.enabled ?? Boolean(controls.bluetoothEnabled);
  const btDevices = btState?.devices ?? [];
  const btConnectedCount = btDevices.filter((d) => d.connected).length;

  const activeAudio =
    audioOutputs.find((d) => d.isDefault)?.name ?? controls.activeAudioDevice ?? 'Salida predeterminada';

  const openSettingsUri = async (uri: string, label: string) => {
    try {
      await kernoApi.openWindowsSettingsUri(uri);
      if (isSimulationMode()) {
        onNotify?.(`Abrir ${label}`, `En Windows 11 abrirá ${uri}.`, 'info');
      }
    } catch (e) {
      onNotify?.('No se pudo abrir Configuración', String(e), 'danger');
    }
  };

  const handleToggleWifi = async () => {
    setBusyWifi('__toggle__');
    try {
      const next = await kernoApi.setWifiEnabled(!wifiEnabled);
      setWifiState(next);
      setPwdSsid(null);
      onControlsRefresh?.();
      if (next.enabled) {
        await refreshWifiList();
      } else {
        setWifiNetworks([]);
      }
    } catch (e) {
      onNotify?.('Error cambiando Wi-Fi', String(e), 'danger');
    } finally {
      setBusyWifi(null);
    }
  };

  const handleConnectWifi = async (net: WifiNetwork, password?: string) => {
    if (net.connected) return;
    if (net.secured && !net.known && !password) {
      setPwdSsid(net.ssid);
      setPwdInput('');
      return;
    }
    setBusyWifi(net.ssid);
    try {
      const next = await kernoApi.connectWifiNetwork(net.ssid, password);
      setWifiState(next);
      setPwdSsid(null);
      setPwdInput('');
      await refreshWifiList();
      onControlsRefresh?.();
      onNotify?.('Wi-Fi conectado', next.ssid ?? net.ssid, 'success');
    } catch (e) {
      onNotify?.('Error conectando a Wi-Fi', String(e), 'danger');
    } finally {
      setBusyWifi(null);
    }
  };

  const handleDisconnectWifi = async () => {
    setBusyWifi('__disconnect__');
    try {
      const next = await kernoApi.disconnectWifi();
      setWifiState(next);
      await refreshWifiList();
      onControlsRefresh?.();
      onNotify?.('Wi-Fi desconectado', undefined, 'info');
    } catch (e) {
      onNotify?.('Error desconectando Wi-Fi', String(e), 'danger');
    } finally {
      setBusyWifi(null);
    }
  };

  const handleToggleBt = async () => {
    setBusyBt('__toggle__');
    try {
      const next = await kernoApi.setBluetoothEnabled(!btEnabled);
      setBtState(next);
      onControlsRefresh?.();
    } catch (e) {
      onNotify?.('Error cambiando Bluetooth', String(e), 'danger');
    } finally {
      setBusyBt(null);
    }
  };

  const handleToggleBtDevice = async (dev: BluetoothDevice) => {
    setBusyBt(dev.address);
    try {
      const next = await kernoApi.toggleBluetoothDevice(dev.address, !dev.connected);
      setBtState(next);
      onNotify?.(
        dev.connected ? 'Dispositivo desconectado' : 'Dispositivo conectado',
        dev.name,
        'info',
      );
    } catch (e) {
      onNotify?.(`Bluetooth · ${dev.name}`, String(e), 'warning');
    } finally {
      setBusyBt(null);
    }
  };

  const handleSelectAudioOutput = async (dev: AudioOutputDevice) => {
    if (dev.isDefault) return;
    setBusyAudio(dev.id);
    try {
      const updated = await kernoApi.setDefaultAudioOutput(dev.id);
      setAudioOutputs(updated);
      onControlsRefresh?.();
      onNotify?.('Salida de audio cambiada', dev.name, 'success');
    } catch (e) {
      onNotify?.('Error cambiando salida de audio', String(e), 'danger');
    } finally {
      setBusyAudio(null);
    }
  };

  return (
    <div
      ref={panelRef}
      id="panel-control-center"
      className="os-popover animate-os-pop fixed right-3 top-10 z-50 w-[352px] max-h-[calc(100vh-5.5rem)] overflow-y-auto rounded-[22px] p-3 space-y-2 select-none"
    >
      {/* Row 1: Connectivity Cluster (Wi-Fi + Bluetooth) + Theme & Launcher Mode Tiles */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Left stacked cluster */}
        <div className="os-group flex flex-col justify-between p-2 space-y-1.5">
          {/* Wi-Fi row */}
          <div className="flex items-center gap-2">
            <button
              id="btn-cc-wifi-toggle"
              type="button"
              disabled={busyWifi === '__toggle__'}
              onClick={handleToggleWifi}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-50 ${
                wifiConnected
                  ? 'bg-[var(--os-accent)] text-white'
                  : wifiEnabled
                    ? 'bg-[var(--os-accent)]/70 text-white'
                    : 'bg-[var(--os-control-bg)] text-[var(--os-text-muted)]'
              }`}
              title={wifiEnabled ? 'Desactivar Wi-Fi' : 'Activar Wi-Fi'}
            >
              {wifiEnabled ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
            </button>
            <button
              id="btn-cc-wifi-expand"
              type="button"
              onClick={() => setExpanded((p) => (p === 'wifi' ? 'none' : 'wifi'))}
              className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-lg px-1 py-0.5 text-left hover:bg-[var(--os-control-bg)] transition-colors"
            >
              <div className="min-w-0">
                <div className="text-[12px] font-semibold leading-tight">Wi-Fi</div>
                <div className="truncate text-[10px] text-[var(--os-text-secondary)]">
                  {!wifiEnabled
                    ? 'Desactivado'
                    : wifiConnected
                      ? `${wifiSsid ?? 'Conectado'} · ${wifiSignal}%`
                      : 'Sin red'}
                </div>
              </div>
              <ChevronRight
                className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform ${
                  expanded === 'wifi' ? 'rotate-90' : ''
                }`}
              />
            </button>
          </div>

          {/* Bluetooth row */}
          <div className="flex items-center gap-2">
            <button
              id="btn-cc-bt-toggle"
              type="button"
              disabled={busyBt === '__toggle__'}
              onClick={handleToggleBt}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-50 ${
                btEnabled
                  ? 'bg-[var(--os-accent)] text-white'
                  : 'bg-[var(--os-control-bg)] text-[var(--os-text-muted)]'
              }`}
              title={btEnabled ? 'Desactivar Bluetooth' : 'Activar Bluetooth'}
            >
              {btEnabled ? <Bluetooth className="h-4 w-4" /> : <BluetoothOff className="h-4 w-4" />}
            </button>
            <button
              id="btn-cc-bt-expand"
              type="button"
              onClick={() => setExpanded((p) => (p === 'bluetooth' ? 'none' : 'bluetooth'))}
              className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-lg px-1 py-0.5 text-left hover:bg-[var(--os-control-bg)] transition-colors"
            >
              <div className="min-w-0">
                <div className="text-[12px] font-semibold leading-tight">Bluetooth</div>
                <div className="truncate text-[10px] text-[var(--os-text-secondary)]">
                  {!btEnabled
                    ? 'Desactivado'
                    : btConnectedCount > 0
                      ? `${btConnectedCount} conectado${btConnectedCount > 1 ? 's' : ''}`
                      : 'Activado'}
                </div>
              </div>
              <ChevronRight
                className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform ${
                  expanded === 'bluetooth' ? 'rotate-90' : ''
                }`}
              />
            </button>
          </div>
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

      {/* Expandable Wi-Fi Subpanel */}
      {expanded === 'wifi' && (
        <div id="panel-cc-wifi" className="os-group animate-os-pop p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold">Redes Wi-Fi</span>
            <div className="flex items-center gap-1">
              {wifiConnected && (
                <button
                  type="button"
                  disabled={busyWifi === '__disconnect__'}
                  onClick={handleDisconnectWifi}
                  className="rounded-lg bg-[var(--os-control-bg)] px-2 py-0.5 text-[10.5px] font-medium hover:bg-[var(--os-control-hover)]"
                >
                  Desconectar
                </button>
              )}
              <button
                type="button"
                disabled={scanningWifi || !wifiEnabled}
                onClick={refreshWifiList}
                className="rounded-lg p-1 hover:bg-[var(--os-control-bg)] disabled:opacity-45"
                title="Escanear redes"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${scanningWifi ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {!wifiEnabled ? (
            <div className="py-2 text-center text-[11.5px] text-[var(--os-text-secondary)]">
              Wi-Fi desactivado. Pulsa el icono para encenderlo.
            </div>
          ) : wifiNetworks.length === 0 ? (
            <div className="py-2 text-center text-[11.5px] text-[var(--os-text-secondary)]">
              {scanningWifi ? 'Buscando redes cercanas...' : 'No se detectaron redes disponibles.'}
            </div>
          ) : (
            <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
              {wifiNetworks.map((net) => {
                const isPwdOpen = pwdSsid === net.ssid;
                const isBusy = busyWifi === net.ssid;
                return (
                  <div key={net.ssid} className="rounded-xl bg-[var(--os-control-bg)]/60 p-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleConnectWifi(net)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-[var(--os-control-hover)] transition-colors"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Wifi className={`h-3.5 w-3.5 shrink-0 ${net.connected ? 'text-[var(--os-accent)]' : 'opacity-75'}`} />
                        <div className="min-w-0">
                          <div className="truncate text-[11.5px] font-medium">{net.ssid}</div>
                          <div className="text-[10px] text-[var(--os-text-muted)]">
                            {net.connected
                              ? 'Conectada'
                              : net.known
                                ? 'Guardada'
                                : net.secured
                                  ? net.auth
                                  : 'Abierta'}{' '}
                            · {net.signalPercent}%
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {net.secured && !net.connected && <Lock className="h-3 w-3 opacity-60" />}
                        {net.connected && <Check className="h-3.5 w-3.5 text-[var(--os-accent)]" />}
                        {isBusy && <RefreshCw className="h-3 w-3 animate-spin" />}
                      </div>
                    </button>

                    {isPwdOpen && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleConnectWifi(net, pwdInput);
                        }}
                        className="mt-1.5 flex gap-1.5 px-1"
                      >
                        <input
                          type="password"
                          autoFocus
                          value={pwdInput}
                          onChange={(e) => setPwdInput(e.target.value)}
                          placeholder="Contraseña de la red"
                          className="os-input flex-1 rounded-lg px-2 py-1 text-[11px]"
                        />
                        <button
                          type="submit"
                          disabled={isBusy || pwdInput.trim().length < 8}
                          className="os-btn-primary rounded-lg px-2.5 py-1 text-[10.5px] font-semibold disabled:opacity-45"
                        >
                          Conectar
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => openSettingsUri('ms-settings:network-wifi', 'Configuración de Wi-Fi')}
            className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--os-accent)] hover:bg-[var(--os-control-bg)]"
          >
            <span>Configuración de Wi-Fi en Windows</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Expandable Bluetooth Subpanel */}
      {expanded === 'bluetooth' && (
        <div id="panel-cc-bluetooth" className="os-group animate-os-pop p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold">Dispositivos Bluetooth</span>
            <button
              type="button"
              onClick={() => void loadConnectivity()}
              className="rounded-lg p-1 hover:bg-[var(--os-control-bg)]"
              title="Actualizar dispositivos"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          {!btEnabled ? (
            <div className="py-2 text-center text-[11.5px] text-[var(--os-text-secondary)]">
              Bluetooth desactivado. Pulsa el icono para encenderlo.
            </div>
          ) : btDevices.length === 0 ? (
            <div className="py-2 text-center text-[11.5px] text-[var(--os-text-secondary)]">
              No hay dispositivos emparejados.
            </div>
          ) : (
            <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
              {btDevices.map((dev) => {
                const isBusy = busyBt === dev.address;
                return (
                  <button
                    key={dev.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleBtDevice(dev)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl bg-[var(--os-control-bg)]/60 px-2.5 py-2 text-left hover:bg-[var(--os-control-hover)] transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                          dev.connected
                            ? 'bg-[var(--os-accent)] text-white'
                            : 'bg-[var(--os-control-bg)] text-[var(--os-text-secondary)]'
                        }`}
                      >
                        {btDeviceIcon(dev.deviceType)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[11.5px] font-medium">{dev.name}</div>
                        <div className="text-[10px] text-[var(--os-text-muted)]">
                          {dev.connected ? 'Conectado' : 'Desconectado'}
                          {dev.batteryPercent !== null ? ` · Batería ${dev.batteryPercent}%` : ''}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] font-medium text-[var(--os-accent)]">
                      {isBusy ? '...' : dev.connected ? 'Descon.' : 'Conectar'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => openSettingsUri('ms-settings:bluetooth', 'Configuración de Bluetooth')}
            className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--os-accent)] hover:bg-[var(--os-control-bg)]"
          >
            <span>Emparejar nuevo dispositivo</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Row 2: Live Power + RAM Row */}
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <div className="os-group p-2.5 space-y-1.5">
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
              <span className="whitespace-nowrap text-[11.5px] font-semibold">RAM</span>
              <span className="truncate text-[10.5px] tabular-nums text-[var(--os-text-secondary)]">
                {metrics ? `${formatMbToGb(metrics.ramUsedMb)} / ${formatMbToGb(metrics.ramTotalMb)}` : '--'}
              </span>
            </button>

            <button
              id="btn-cc-purge-ram"
              type="button"
              disabled={purgingRam}
              onClick={onPurgeRam}
              className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[var(--os-accent)] px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-[var(--os-accent-hover)] disabled:opacity-55 transition-colors"
            >
              <Sparkles className={`h-3 w-3 ${purgingRam ? 'animate-spin' : ''}`} />
              <span>{purgingRam ? '...' : 'Liberar'}</span>
            </button>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--os-slider-track)]">
            <div
              className="h-full rounded-full bg-[var(--os-accent)] transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(4, ramPct))}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSettingsSection('power');
          }}
          className="os-group flex flex-col items-center justify-center px-3 py-2 hover:opacity-85 transition-opacity"
          title="Perfiles térmicos y energía"
        >
          <Zap
            className={`h-4 w-4 ${
              controls.battery.isAcOnline ? 'text-[var(--os-success)]' : 'text-[var(--os-warning)]'
            }`}
          />
          <span className="mt-0.5 text-[10px] font-semibold">
            {powerState?.activeProfileId === 'battery_eco' ? 'Eco' : 'Turbo'}
          </span>
        </button>
      </div>

      {/* Row 3: Brightness Slider */}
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

      {/* Row 4: Volume Slider + Audio Output Selector */}
      <div className="os-group px-3 py-2.5 space-y-2">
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

        {/* Audio Output Selector Trigger */}
        <button
          id="btn-cc-audio-expand"
          type="button"
          onClick={() => setExpanded((p) => (p === 'audio' ? 'none' : 'audio'))}
          className="flex w-full items-center justify-between gap-2 rounded-xl bg-[var(--os-control-bg)]/70 px-2.5 py-1.5 text-left hover:bg-[var(--os-control-hover)] transition-colors"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Speaker className="h-3.5 w-3.5 shrink-0 text-[var(--os-accent)]" />
            <span className="truncate text-[11px] font-medium">{activeAudio}</span>
          </div>
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform ${
              expanded === 'audio' ? 'rotate-90' : ''
            }`}
          />
        </button>

        {expanded === 'audio' && (
          <div id="panel-cc-audio" className="animate-os-pop space-y-1 pt-0.5">
            {audioOutputs.length === 0 ? (
              <div className="px-2 py-1 text-[11px] text-[var(--os-text-secondary)]">
                No se encontraron salidas de audio activas.
              </div>
            ) : (
              audioOutputs.map((dev) => (
                <button
                  key={dev.id}
                  type="button"
                  disabled={busyAudio === dev.id}
                  onClick={() => handleSelectAudioOutput(dev)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors ${
                    dev.isDefault
                      ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)] font-semibold'
                      : 'hover:bg-[var(--os-control-bg)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {audioDeviceIcon(dev.deviceType)}
                    <span className="truncate">{dev.name}</span>
                  </div>
                  {dev.isDefault && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              ))
            )}
            <button
              type="button"
              onClick={() => openSettingsUri('ms-settings:sound', 'Configuración de sonido')}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-[10.5px] font-medium text-[var(--os-accent)] hover:bg-[var(--os-control-bg)]"
            >
              <span>Más ajustes de sonido</span>
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>
        )}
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
