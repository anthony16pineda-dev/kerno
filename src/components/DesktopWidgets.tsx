import React from 'react';
import { Battery, HardDrive, Plug, Sparkles } from 'lucide-react';
import type { PowerState, SettingsSection, SystemMetrics } from '../types/kerno';
import { formatMbToGb } from '../utils/format';

interface DesktopWidgetsProps {
  metrics: SystemMetrics | null;
  powerState: PowerState | null;
  purgingRam: boolean;
  onPurgeRam: () => void;
  onOpenSection: (section: SettingsSection) => void;
}

/** Optional discrete macOS Sonoma-style corner widgets (OFF by default for 100% clean desktop). */
export const DesktopWidgets: React.FC<DesktopWidgetsProps> = ({
  metrics,
  powerState,
  purgingRam,
  onPurgeRam,
  onOpenSection,
}) => {
  const ramPct = Math.round(metrics?.ramPercent ?? 0);
  const diskPct = Math.round(metrics?.diskUsedPercent ?? 0);

  return (
    <div className="pointer-events-none fixed right-5 top-12 z-20 flex w-64 flex-col gap-2.5 select-none animate-os-pop">
      {/* RAM Widget */}
      <div className="os-popover pointer-events-auto rounded-2xl p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => onOpenSection('ram')}
            className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--os-text-secondary)] hover:text-[var(--os-text)]"
          >
            Memoria RAM
          </button>
          <button
            type="button"
            disabled={purgingRam}
            onClick={onPurgeRam}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--os-accent-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--os-accent)] hover:opacity-90 disabled:opacity-50"
          >
            <Sparkles className={`h-3 w-3 ${purgingRam ? 'animate-spin' : ''}`} />
            <span>{purgingRam ? '...' : 'Liberar'}</span>
          </button>
        </div>
        <div className="flex items-baseline justify-between tabular-nums">
          <span className="text-[20px] font-semibold tracking-tight">{ramPct}%</span>
          <span className="text-[11.5px] text-[var(--os-text-secondary)]">
            {metrics ? `${formatMbToGb(metrics.ramUsedMb)} / ${formatMbToGb(metrics.ramTotalMb)}` : '--'}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--os-slider-track)]">
          <div
            className="h-full rounded-full bg-[var(--os-accent)] transition-all duration-500"
            style={{ width: `${Math.min(100, Math.max(4, ramPct))}%` }}
          />
        </div>
      </div>

      {/* Disk + Power Compact Row */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onOpenSection('storage')}
          className="os-popover pointer-events-auto rounded-2xl p-3 text-left space-y-1.5 hover:scale-[1.01] transition-transform"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--os-text-secondary)]">
            <HardDrive className="h-3.5 w-3.5 text-[var(--os-warning)]" />
            <span>Disco C:</span>
          </div>
          <div className="text-[16px] font-semibold tabular-nums">
            {metrics ? `${metrics.diskFreeGb.toFixed(0)} GB` : '--'}
          </div>
          <div className="text-[10.5px] text-[var(--os-text-muted)] tabular-nums">
            Libres ({100 - diskPct}%)
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenSection('power')}
          className="os-popover pointer-events-auto rounded-2xl p-3 text-left space-y-1.5 hover:scale-[1.01] transition-transform"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--os-text-secondary)]">
            {powerState?.battery.isAcOnline ? (
              <Plug className="h-3.5 w-3.5 text-[var(--os-success)]" />
            ) : (
              <Battery className="h-3.5 w-3.5 text-[var(--os-warning)]" />
            )}
            <span>{powerState?.battery.isAcOnline ? 'AC' : 'Batería'}</span>
          </div>
          <div className="text-[16px] font-semibold tabular-nums">
            {powerState ? `${powerState.battery.percent}%` : '--'}
          </div>
          <div className="truncate text-[10.5px] text-[var(--os-text-muted)]">
            {powerState?.activeProfileId === 'battery_eco' ? 'Frío / Eco' : 'Rendimiento'}
          </div>
        </button>
      </div>
    </div>
  );
};
