import React from 'react';
import {
  CheckCircle2,
  History,
  Keyboard,
  Lock,
  Monitor,
  PlusCircle,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { isSimulationMode, isTauriRuntime } from '../services/api';
import type { SafetyStatus, ShellStatus, SnapshotEntry } from '../types/kerno';
import { formatShortDate } from '../utils/format';

interface SettingsViewProps {
  shellStatus: ShellStatus | null;
  safetyStatus: SafetyStatus | null;
  snapshots: SnapshotEntry[];
  busyAction: string | null;
  onToggleStartupShell: (enabled: boolean) => void;
  onToggleUiUnload: (enabled: boolean) => void;
  onInstallElevatedTask: () => void;
  onCreateRestorePoint: () => void;
  onCreateSnapshot: () => void;
  onRestoreSnapshot: (id: string) => void;
  onToggleSimulationMode?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  shellStatus,
  safetyStatus,
  snapshots,
  busyAction,
  onToggleStartupShell,
  onToggleUiUnload,
  onInstallElevatedTask,
  onCreateRestorePoint,
  onCreateSnapshot,
  onRestoreSnapshot,
  onToggleSimulationMode,
}) => {
  const startupEnabled = Boolean(safetyStatus?.startupShellTaskInstalled || shellStatus?.startupShellEnabled);
  const elevatedInstalled = Boolean(safetyStatus?.elevatedTaskInstalled);
  const unloadEnabled = shellStatus?.uiUnloadEnabled ?? true;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#f3f4f6]">
          Ajustes, Permisos y Seguridad
        </h1>
        <p className="mt-0.5 text-[13px] text-[#a1a7b3]">
          Configura el arranque seguro en Modo Launcher, la elevación silenciosa sin UAC repetitivo y tus respaldos en 1 clic.
        </p>
      </div>

      {/* Section 1: Launcher Mode & Startup Shell */}
      <div className="fluent-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2.5 border-b border-white/[0.06] pb-3">
          <Monitor className="h-4 w-4 text-[#60cdff]" />
          <h2 className="text-[14px] font-semibold text-[#f3f4f6]">
            Modo Launcher y arranque de Windows 11
          </h2>
        </div>

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[13px] font-medium text-[#f3f4f6]">
              Arrancar directamente en Modo Launcher al iniciar sesión
            </div>
            <p className="text-[12px] leading-relaxed text-[#8c92a0]">
              Instala una Tarea Programada segura (<span className="font-mono-code text-[#d1d5db]">KernoStartupShell</span>) que abre Kerno y detiene{' '}
              <span className="font-mono-code text-[#d1d5db]">explorer.exe</span> al entrar. Si mantienes pulsada la tecla{' '}
              <strong className="text-[#f3f4f6]">Shift</strong> al iniciar sesión, Windows entra al escritorio normal automáticamente.
            </p>
          </div>
          <button
            id="toggle-startup-shell"
            type="button"
            disabled={busyAction === 'startup_shell'}
            onClick={() => onToggleStartupShell(!startupEnabled)}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
              startupEnabled ? 'bg-[#0078d4]' : 'bg-white/[0.14]'
            }`}
          >
            <span
              className={`block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                startupEnabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
              }`}
            />
          </button>
        </div>

        <div className="flex items-start justify-between gap-4 border-t border-white/[0.06] pt-4">
          <div className="space-y-1">
            <div className="text-[13px] font-medium text-[#f3f4f6]">
              Descargar ventana WebView2 al abrir aplicaciones (~5 MB RAM)
            </div>
            <p className="text-[12px] leading-relaxed text-[#8c92a0]">
              En Modo Launcher destruye la interfaz web mientras ejecutas una app pesada o juego, dejando únicamente el proceso vigilante en Rust. Reaparece al cerrar la app o con{' '}
              <span className="font-mono-code text-[#d1d5db]">Ctrl+Shift+Space</span>.
            </p>
          </div>
          <button
            id="toggle-ui-unload"
            type="button"
            onClick={() => onToggleUiUnload(!unloadEnabled)}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
              unloadEnabled ? 'bg-[#0078d4]' : 'bg-white/[0.14]'
            }`}
          >
            <span
              className={`block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                unloadEnabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
              }`}
            />
          </button>
        </div>

        {/* Hotkey Reference */}
        <div className="grid grid-cols-1 gap-2.5 rounded-xl bg-white/[0.03] border border-white/[0.055] p-3.5 sm:grid-cols-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#a1a7b3]">
              <Keyboard className="h-3.5 w-3.5 text-[#60cdff]" />
              <span>Despertar Launcher</span>
            </div>
            <div className="font-mono-code text-[12.5px] font-semibold text-[#f3f4f6]">
              {safetyStatus?.wakeHotkey ?? 'Ctrl + Shift + Space'}
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#a1a7b3]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#f0b443]" />
              <span>Emergencia: restaurar Explorer</span>
            </div>
            <div className="font-mono-code text-[12.5px] font-semibold text-[#f0b443]">
              {safetyStatus?.emergencyHotkey ?? 'Ctrl + Alt + Shift + E'}
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] text-[#a1a7b3]">Rescate por terminal</div>
            <div className="font-mono-code text-[11.5px] text-[#d1d5db]">
              kerno.exe --restore-explorer
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: UAC Silent Elevation & Windows Restore Point */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="fluent-card flex flex-col justify-between rounded-2xl p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#60cdff]" />
                <h2 className="text-[14px] font-semibold text-[#f3f4f6]">
                  Elevación silenciosa segura (UAC)
                </h2>
              </div>
              {elevatedInstalled && (
                <span className="inline-flex items-center gap-1 rounded bg-[#4cc38a]/15 px-2 py-0.5 text-[11px] font-medium text-[#4cc38a]">
                  <CheckCircle2 className="h-3 w-3" />
                  Instalada
                </span>
              )}
            </div>
            <p className="text-[12px] leading-relaxed text-[#8c92a0]">
              Registra una Tarea Programada con <span className="font-mono-code text-[#d1d5db]">HighestAvailable</span> para purgar la Standby List, pausar servicios, limpiar WinSxS y ajustar la CPU sin ventanas UAC repetitivas.
            </p>
            <div className="text-[11.5px] text-[#a1a7b3]">
              Estado actual de esta sesión:{' '}
              <strong className={safetyStatus?.isElevated ? 'text-[#4cc38a]' : 'text-[#f0b443]'}>
                {safetyStatus?.isElevated ? 'Ejecutando como Administrador' : 'Usuario estándar'}
              </strong>
            </div>
          </div>

          <button
            id="btn-install-elevated-task"
            type="button"
            disabled={busyAction === 'elevated_task'}
            onClick={onInstallElevatedTask}
            className="fluent-btn-secondary w-full rounded-lg px-3.5 py-2 text-[12.5px] font-medium disabled:opacity-50"
          >
            {busyAction === 'elevated_task'
              ? 'Configurando tarea...'
              : elevatedInstalled
                ? 'Re-registrar tarea elevada silenciosa'
                : 'Instalar tarea elevada silenciosa'}
          </button>
        </div>

        <div className="fluent-card flex flex-col justify-between rounded-2xl p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#4cc38a]" />
              <h2 className="text-[14px] font-semibold text-[#f3f4f6]">
                Punto de Restauración de Windows
              </h2>
            </div>
            <p className="text-[12px] leading-relaxed text-[#8c92a0]">
              Crea un punto de restauración nativo de Windows 11 (<span className="font-mono-code text-[#d1d5db]">Checkpoint-Computer</span>) antes de ejecutar limpiezas profundas del sistema o cambios grandes.
            </p>
            <div className="text-[11.5px] text-[#a1a7b3]">
              Último punto creado:{' '}
              <strong className="text-[#f3f4f6]">
                {formatShortDate(safetyStatus?.lastRestorePoint ?? null)}
              </strong>
            </div>
          </div>

          <button
            id="btn-create-restore-point"
            type="button"
            disabled={busyAction === 'restore_point'}
            onClick={onCreateRestorePoint}
            className="fluent-btn-secondary w-full rounded-lg px-3.5 py-2 text-[12.5px] font-medium disabled:opacity-50"
          >
            {busyAction === 'restore_point'
              ? 'Creando punto de restauración...'
              : 'Crear Punto de Restauración ahora'}
          </button>
        </div>
      </div>

      {/* Section 3: Local JSON Snapshots & 1-Click Rollback */}
      <div className="fluent-card rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#60cdff]" />
            <div>
              <h2 className="text-[14px] font-semibold text-[#f3f4f6]">
                Snapshots locales JSON (Deshacer en 1 clic)
              </h2>
              <p className="text-[11.5px] text-[#8c92a0]">
                Guardados en <span className="font-mono-code">%APPDATA%\Kerno\snapshots</span> antes de cada cambio en servicios, inicio o energía.
              </p>
            </div>
          </div>

          <button
            id="btn-create-snapshot"
            type="button"
            disabled={busyAction === 'create_snapshot'}
            onClick={onCreateSnapshot}
            className="fluent-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold disabled:opacity-50"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>Crear snapshot manual</span>
          </button>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {snapshots.length === 0 ? (
            <p className="py-6 text-center text-[12.5px] text-[#717784]">
              Aún no hay snapshots registrados. Se crearán automáticamente al pausar servicios o cambiar perfiles.
            </p>
          ) : (
            snapshots.map((snap) => (
              <div
                key={snap.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-[#f3f4f6]">
                      {snap.label}
                    </span>
                    <span className="rounded bg-white/[0.055] px-1.5 py-0.5 text-[10px] uppercase text-[#a1a7b3]">
                      {snap.kind}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#717784] tabular-nums">
                    {formatShortDate(snap.createdAt)} · {snap.itemsCount} elementos respaldados
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busyAction === snap.id}
                  onClick={() => onRestoreSnapshot(snap.id)}
                  className="fluent-btn-secondary shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium text-[#60cdff] disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{busyAction === snap.id ? 'Restaurando...' : 'Restaurar'}</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Section 4: Simulation Mode Info */}
      <div className="fluent-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Sliders className="h-4 w-4 text-[#a1a7b3]" />
          <div className="text-[12px] text-[#a1a7b3]">
            Entorno:{' '}
            <strong className="text-[#f3f4f6]">
              {isTauriRuntime() ? 'Tauri Nativo (Windows 11)' : 'Previsualización Web (Modo Simulación)'}
            </strong>
          </div>
        </div>
        {isTauriRuntime() && onToggleSimulationMode && (
          <button
            type="button"
            onClick={onToggleSimulationMode}
            className="fluent-btn-secondary rounded-lg px-3 py-1.5 text-[11.5px] font-medium"
          >
            {isSimulationMode() ? 'Volver a APIs reales de Windows' : 'Activar modo simulación'}
          </button>
        )}
      </div>
    </div>
  );
};
