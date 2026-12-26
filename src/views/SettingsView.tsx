import React from 'react';
import { CheckCircle2, History, Keyboard, Lock, PlusCircle, RotateCcw, ShieldCheck } from 'lucide-react';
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
  onChangeExplorerMode: (mode: 'oem_compatible' | 'kill_explorer') => void;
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
  onChangeExplorerMode,
  onInstallElevatedTask,
  onCreateRestorePoint,
  onCreateSnapshot,
  onRestoreSnapshot,
  onToggleSimulationMode,
}) => {
  const startupEnabled = Boolean(
    safetyStatus?.startupShellTaskInstalled || shellStatus?.startupShellEnabled,
  );
  const elevatedInstalled = Boolean(safetyStatus?.elevatedTaskInstalled);
  const unloadEnabled = shellStatus?.uiUnloadEnabled ?? true;
  const explorerMode =
    shellStatus?.explorerMode === 'kill_explorer' ? 'kill_explorer' : 'oem_compatible';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[19px] font-semibold tracking-tight">Seguridad y Sistema</h2>
        <p className="mt-0.5 text-[12.5px] text-[var(--os-text-secondary)]">
          Modo de reemplazo del escritorio (compatibilidad con teclas Fn), arranque seguro, UAC y respaldos JSON.
        </p>
      </div>

      {/* Grouped Launcher Mode & Boot Settings */}
      <div className="os-group divide-y divide-[var(--os-divider)]">
        <div className="px-4 py-3.5 space-y-2.5">
          <div>
            <div className="text-[13px] font-medium">
              Modo Launcher y compatibilidad con teclas Fn (volumen, brillo y teclado iluminado)
            </div>
            <div className="mt-0.5 text-[11.5px] text-[var(--os-text-secondary)]">
              Elige cómo sustituye Kerno el escritorio de Windows 11 al activar Modo Launcher.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              id="btn-mode-oem"
              type="button"
              onClick={() => onChangeExplorerMode('oem_compatible')}
              className={`rounded-xl border p-3 text-left transition-colors ${
                explorerMode === 'oem_compatible'
                  ? 'border-[var(--os-accent)] bg-[var(--os-accent-soft)]'
                  : 'border-[var(--os-divider)] bg-[var(--os-control-bg)] hover:bg-[var(--os-control-hover)]'
              }`}
            >
              <div className="text-[12.5px] font-semibold">
                Compatible con teclas OEM (Recomendado)
              </div>
              <div className="mt-0.5 text-[11px] leading-relaxed text-[var(--os-text-secondary)]">
                Oculta la barra de tareas y recorta la RAM de Explorer. Mantiene 100% activos brillo de teclado, brillo de pantalla, volumen y teclas Fn del fabricante.
              </div>
            </button>

            <button
              id="btn-mode-extreme"
              type="button"
              onClick={() => onChangeExplorerMode('kill_explorer')}
              className={`rounded-xl border p-3 text-left transition-colors ${
                explorerMode === 'kill_explorer'
                  ? 'border-[var(--os-accent)] bg-[var(--os-accent-soft)]'
                  : 'border-[var(--os-divider)] bg-[var(--os-control-bg)] hover:bg-[var(--os-control-hover)]'
              }`}
            >
              <div className="text-[12.5px] font-semibold">
                Extremo (Detener explorer.exe)
              </div>
              <div className="mt-0.5 text-[11px] leading-relaxed text-[var(--os-text-secondary)]">
                Cierra explorer.exe para máximo ahorro de RAM. Kerno gestiona volumen y brillo de pantalla vía motor nativo Fn + OSD (el brillo de teclado depende del firmware OEM).
              </div>
            </button>
          </div>
        </div>

        <div className="flex items-start justify-between gap-4 px-4 py-3.5">
          <div>
            <div className="text-[13px] font-medium">Arrancar en Modo Launcher al iniciar sesión</div>
            <div className="mt-0.5 text-[11.5px] text-[var(--os-text-secondary)]">
              Registra <span className="font-mono-code">KernoStartupShell</span>. Mantén <strong>Shift</strong> al entrar para iniciar el escritorio normal de Windows.
            </div>
          </div>
          <button
            id="toggle-startup-shell"
            type="button"
            disabled={busyAction === 'startup_shell'}
            onClick={() => onToggleStartupShell(!startupEnabled)}
            className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
              startupEnabled ? 'bg-[var(--os-accent)]' : 'bg-[var(--os-control-hover)]'
            }`}
          >
            <span
              className={`block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                startupEnabled ? 'translate-x-[20px]' : 'translate-x-[2px]'
              }`}
            />
          </button>
        </div>

        <div className="flex items-start justify-between gap-4 px-4 py-3.5">
          <div>
            <div className="text-[13px] font-medium">Descargar WebView2 al abrir aplicaciones (~5 MB RAM)</div>
            <div className="mt-0.5 text-[11.5px] text-[var(--os-text-secondary)]">
              Deja activo solo el vigilante en Rust en Modo Launcher y vuelve al cerrar la app o con <span className="font-mono-code">Ctrl+Shift+Space</span>.
            </div>
          </div>
          <button
            id="toggle-ui-unload"
            type="button"
            onClick={() => onToggleUiUnload(!unloadEnabled)}
            className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors ${
              unloadEnabled ? 'bg-[var(--os-accent)]' : 'bg-[var(--os-control-hover)]'
            }`}
          >
            <span
              className={`block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                unloadEnabled ? 'translate-x-[20px]' : 'translate-x-[2px]'
              }`}
            />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 px-4 py-3 sm:grid-cols-3 text-[11.5px]">
          <div>
            <div className="flex items-center gap-1.5 text-[var(--os-text-secondary)]">
              <Keyboard className="h-3.5 w-3.5 text-[var(--os-accent)]" />
              <span>Despertar Kerno</span>
            </div>
            <div className="mt-0.5 font-mono-code font-semibold">
              {safetyStatus?.wakeHotkey ?? 'Ctrl + Shift + Space'}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-[var(--os-text-secondary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--os-warning)]" />
              <span>Emergencia Explorer</span>
            </div>
            <div className="mt-0.5 font-mono-code font-semibold text-[var(--os-warning)]">
              {safetyStatus?.emergencyHotkey ?? 'Ctrl + Alt + Shift + E'}
            </div>
          </div>
          <div>
            <div className="text-[var(--os-text-secondary)]">Rescate terminal</div>
            <div className="mt-0.5 font-mono-code text-[11px]">kerno.exe --restore-explorer</div>
          </div>
        </div>
      </div>

      {/* Elevation & Restore Point Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="os-group flex flex-col justify-between p-4 space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
                <Lock className="h-4 w-4 text-[var(--os-accent)]" />
                Elevación silenciosa (UAC)
              </span>
              {elevatedInstalled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--os-success)]/15 px-2 py-0.5 text-[10.5px] font-medium text-[var(--os-success)]">
                  <CheckCircle2 className="h-3 w-3" />
                  Activa
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-[var(--os-text-secondary)]">
              Evita ventanas UAC repetitivas al purgar Standby List, servicios, DISM y CPU.
            </p>
          </div>
          <button
            id="btn-install-elevated-task"
            type="button"
            disabled={busyAction === 'elevated_task'}
            onClick={onInstallElevatedTask}
            className="os-btn-secondary w-full rounded-lg px-3 py-1.5 text-[12px] font-medium disabled:opacity-45"
          >
            {elevatedInstalled ? 'Re-registrar tarea elevada' : 'Instalar tarea elevada silenciosa'}
          </button>
        </div>

        <div className="os-group flex flex-col justify-between p-4 space-y-3">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
              <ShieldCheck className="h-4 w-4 text-[var(--os-success)]" />
              Punto de Restauración Windows
            </span>
            <p className="text-[11.5px] text-[var(--os-text-secondary)]">
              Último creado: <strong>{formatShortDate(safetyStatus?.lastRestorePoint ?? null)}</strong>
            </p>
          </div>
          <button
            id="btn-create-restore-point"
            type="button"
            disabled={busyAction === 'restore_point'}
            onClick={onCreateRestorePoint}
            className="os-btn-secondary w-full rounded-lg px-3 py-1.5 text-[12px] font-medium disabled:opacity-45"
          >
            {busyAction === 'restore_point' ? 'Creando...' : 'Crear Punto de Restauración ahora'}
          </button>
        </div>
      </div>

      {/* JSON Snapshots */}
      <div className="os-group overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--os-divider)]">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--os-accent)]" />
            <span className="text-[13px] font-semibold">Snapshots locales JSON (Deshacer en 1 clic)</span>
          </div>
          <button
            id="btn-create-snapshot"
            type="button"
            disabled={busyAction === 'create_snapshot'}
            onClick={onCreateSnapshot}
            className="os-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-[12px] font-semibold disabled:opacity-45"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>Crear snapshot</span>
          </button>
        </div>

        <div className="divide-y divide-[var(--os-divider)]">
          {snapshots.length === 0 ? (
            <div className="p-6 text-center text-[12px] text-[var(--os-text-muted)]">
              Sin snapshots todavía.
            </div>
          ) : (
            snapshots.map((snap) => (
              <div key={snap.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-medium">{snap.label}</div>
                  <div className="text-[11px] text-[var(--os-text-muted)] tabular-nums">
                    {formatShortDate(snap.createdAt)} · {snap.itemsCount} elementos
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyAction === snap.id}
                  onClick={() => onRestoreSnapshot(snap.id)}
                  className="os-btn-secondary shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-[11.5px] font-medium text-[var(--os-accent)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restaurar</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {isTauriRuntime() && onToggleSimulationMode && (
        <div className="os-group flex items-center justify-between px-4 py-2.5 text-[12px]">
          <span className="text-[var(--os-text-secondary)]">Modo de ejecución</span>
          <button
            type="button"
            onClick={onToggleSimulationMode}
            className="os-btn-secondary rounded-lg px-3 py-1 text-[11.5px] font-medium"
          >
            {isSimulationMode() ? 'Volver a APIs reales de Windows' : 'Probar en modo simulación'}
          </button>
        </div>
      )}
    </div>
  );
};
