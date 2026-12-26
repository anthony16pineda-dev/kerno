import React from 'react';
import {
  Cpu,
  HardDrive,
  LayoutGrid,
  Monitor,
  MonitorOff,
  Settings2,
  Zap,
} from 'lucide-react';
import type { ActiveTab, ShellStatus, SystemMetrics } from '../types/kerno';
import { formatMbToGb } from '../utils/format';

interface SidebarNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  shellStatus: ShellStatus | null;
  metrics: SystemMetrics | null;
  busyShell: boolean;
  onToggleLauncherMode: () => void;
  onQuickPurgeRam: () => void;
  purgingRam: boolean;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'launcher', label: 'Launcher', icon: LayoutGrid },
  { id: 'ram', label: 'Memoria RAM', icon: Cpu },
  { id: 'storage', label: 'Almacenamiento', icon: HardDrive },
  { id: 'power', label: 'Energía y Térmico', icon: Zap },
  { id: 'settings', label: 'Ajustes y Seguridad', icon: Settings2 },
];

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeTab,
  onSelectTab,
  shellStatus,
  metrics,
  busyShell,
  onToggleLauncherMode,
  onQuickPurgeRam,
  purgingRam,
}) => {
  const inLauncherMode = Boolean(shellStatus?.launcherModeActive);
  const ramPct = metrics?.ramPercent ?? 0;
  const diskPct = metrics?.diskUsedPercent ?? 0;

  return (
    <aside className="mica-sidebar flex w-[232px] shrink-0 flex-col justify-between p-3 select-none">
      {/* Navigation Links */}
      <nav aria-label="Navegación principal" className="space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors ${
                active
                  ? 'bg-white/[0.085] text-white'
                  : 'text-[#a1a7b3] hover:bg-white/[0.045] hover:text-[#f3f4f6]'
              }`}
            >
              {active && (
                <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-[#60cdff]" />
              )}
              <Icon className={`h-4 w-4 ${active ? 'text-[#60cdff]' : 'text-[#8c92a0]'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Live Resource Summary + Shell Mode Control */}
      <div className="space-y-2.5">
        {/* Compact Telemetry Card */}
        <div className="fluent-card rounded-xl p-3 space-y-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#a1a7b3]">RAM en uso</span>
              <span className="tabular-nums font-medium text-[#f3f4f6]">
                {metrics ? `${formatMbToGb(metrics.ramUsedMb)} / ${formatMbToGb(metrics.ramTotalMb)}` : '--'}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  ramPct > 80 ? 'bg-[#f06a78]' : ramPct > 60 ? 'bg-[#f0b443]' : 'bg-[#60cdff]'
                }`}
                style={{ width: `${Math.min(100, Math.max(4, ramPct))}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#a1a7b3]">Disco C: libre</span>
              <span className="tabular-nums font-medium text-[#f3f4f6]">
                {metrics ? `${metrics.diskFreeGb.toFixed(1)} GB` : '--'}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  diskPct > 85 ? 'bg-[#f06a78]' : 'bg-[#4cc38a]'
                }`}
                style={{ width: `${Math.min(100, Math.max(4, diskPct))}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-white/[0.06] text-[10px] text-[#717784] tabular-nums">
            <span>Huella Kerno: {metrics ? `${metrics.kernoRssMb.toFixed(1)} MB` : '--'}</span>
            <button
              id="btn-sidebar-purge-ram"
              type="button"
              disabled={purgingRam}
              onClick={onQuickPurgeRam}
              className="font-medium text-[#60cdff] hover:underline disabled:opacity-50"
            >
              {purgingRam ? 'Purgando...' : 'Liberar RAM'}
            </button>
          </div>
        </div>

        {/* Primary Shell Takeover Button */}
        <button
          id="btn-toggle-launcher-mode"
          type="button"
          disabled={busyShell}
          onClick={onToggleLauncherMode}
          className={`flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-[12px] font-semibold transition-all disabled:opacity-60 ${
            inLauncherMode ? 'fluent-btn-secondary text-[#60cdff]' : 'fluent-btn-primary'
          }`}
        >
          {inLauncherMode ? (
            <>
              <Monitor className="h-4 w-4" />
              <span>{busyShell ? 'Restaurando...' : 'Volver a Windows'}</span>
            </>
          ) : (
            <>
              <MonitorOff className="h-4 w-4" />
              <span>{busyShell ? 'Activando...' : 'Activar Modo Launcher'}</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
};
