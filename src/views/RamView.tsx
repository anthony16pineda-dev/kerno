import React, { useState } from 'react';
import {
  Activity,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { RamOverview, RamPurgeResult, ServiceItem, StartupItem } from '../types/kerno';
import { formatMbToGb } from '../utils/format';

interface RamViewProps {
  overview: RamOverview | null;
  lastPurge: RamPurgeResult | null;
  purging: boolean;
  startupItems: StartupItem[];
  services: ServiceItem[];
  busyService: string | null;
  onPurgeRam: () => void;
  onToggleStartup: (item: StartupItem) => void;
  onToggleService: (service: ServiceItem) => void;
  onRestoreAllServices: () => void;
}

export const RamView: React.FC<RamViewProps> = ({
  overview,
  lastPurge,
  purging,
  startupItems,
  services,
  busyService,
  onPurgeRam,
  onToggleStartup,
  onToggleService,
  onRestoreAllServices,
}) => {
  const [subTab, setSubTab] = useState<'services' | 'startup' | 'processes'>('services');

  const usedPct = overview?.percentUsed ?? 0;
  const standbyPct =
    overview && overview.totalMb > 0
      ? Math.min(100 - usedPct, (overview.standbyEstimateMb / overview.totalMb) * 100)
      : 0;

  const pausedCount = services.filter((s) => s.pausedByKerno).length;
  const enabledStartupCount = startupItems.filter((i) => i.enabled).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#f3f4f6]">
            Optimizador de Memoria RAM
          </h1>
          <p className="mt-0.5 text-[13px] text-[#a1a7b3]">
            Recorta Working Sets, purga la Standby List de Windows 11 y controla apps de inicio y servicios opcionales sin perder reversibilidad.
          </p>
        </div>

        <button
          id="btn-deep-purge-ram"
          type="button"
          disabled={purging}
          onClick={onPurgeRam}
          className="fluent-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold shrink-0 disabled:opacity-60"
        >
          <Sparkles className={`h-4 w-4 ${purging ? 'animate-spin' : ''}`} />
          <span>{purging ? 'Purgando memoria...' : 'Liberar RAM profunda ahora'}</span>
        </button>
      </div>

      {/* Live Memory Breakdown Card */}
      <div className="fluent-card rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <div className="text-[11.5px] text-[#a1a7b3]">En uso activo</div>
            <div className="mt-1 text-[22px] font-semibold tracking-tight tabular-nums text-[#f3f4f6]">
              {overview ? formatMbToGb(overview.usedMb) : '--'}
            </div>
            <div className="text-[11px] text-[#717784] tabular-nums">
              {usedPct.toFixed(1)}% de {overview ? formatMbToGb(overview.totalMb) : '--'}
            </div>
          </div>

          <div>
            <div className="text-[11.5px] text-[#a1a7b3]">Disponible</div>
            <div className="mt-1 text-[22px] font-semibold tracking-tight tabular-nums text-[#4cc38a]">
              {overview ? formatMbToGb(overview.availableMb) : '--'}
            </div>
            <div className="text-[11px] text-[#717784]">Lista para juegos y apps</div>
          </div>

          <div>
            <div className="text-[11.5px] text-[#a1a7b3]">Caché Standby</div>
            <div className="mt-1 text-[22px] font-semibold tracking-tight tabular-nums text-[#f0b443]">
              {overview ? formatMbToGb(overview.standbyEstimateMb) : '--'}
            </div>
            <div className="text-[11px] text-[#717784]">Purgable vía NtSetSystemInfo</div>
          </div>

          <div>
            <div className="text-[11.5px] text-[#a1a7b3]">Servicios pausados</div>
            <div className="mt-1 text-[22px] font-semibold tracking-tight tabular-nums text-[#60cdff]">
              {pausedCount}
            </div>
            <div className="text-[11px] text-[#717784]">100% restaurables en 1 clic</div>
          </div>
        </div>

        {/* Segmented RAM Bar */}
        <div className="space-y-2">
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full bg-[#60cdff] transition-all duration-500"
              style={{ width: `${Math.min(100, usedPct)}%` }}
              title="RAM en uso"
            />
            <div
              className="h-full bg-[#f0b443]/75 transition-all duration-500"
              style={{ width: `${Math.max(0, standbyPct)}%` }}
              title="Standby List"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#a1a7b3]">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#60cdff]" />
                En uso activo
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#f0b443]" />
                Standby List en caché
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-white/20" />
                Libre inmediata
              </span>
            </div>
            {lastPurge && (
              <span className="text-[#4cc38a] font-medium tabular-nums">
                Última limpieza: {lastPurge.freedMb} MB liberados ({lastPurge.processesTrimmed} procesos)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-2.5">
        <div className="flex items-center gap-1.5">
          <button
            id="tab-ram-services"
            type="button"
            onClick={() => setSubTab('services')}
            className={`rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              subTab === 'services'
                ? 'bg-white/[0.1] text-white'
                : 'text-[#a1a7b3] hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            Servicios opcionales ({services.length})
          </button>
          <button
            id="tab-ram-startup"
            type="button"
            onClick={() => setSubTab('startup')}
            className={`rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              subTab === 'startup'
                ? 'bg-white/[0.1] text-white'
                : 'text-[#a1a7b3] hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            Inicio de Windows ({enabledStartupCount} activos)
          </button>
          <button
            id="tab-ram-processes"
            type="button"
            onClick={() => setSubTab('processes')}
            className={`rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              subTab === 'processes'
                ? 'bg-white/[0.1] text-white'
                : 'text-[#a1a7b3] hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            Mayor consumo ({overview?.topProcesses.length ?? 0})
          </button>
        </div>

        {subTab === 'services' && pausedCount > 0 && (
          <button
            id="btn-restore-all-services"
            type="button"
            onClick={onRestoreAllServices}
            className="fluent-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium text-[#60cdff]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restaurar todos los pausados ({pausedCount})</span>
          </button>
        )}
      </div>

      {/* Sub-tab Content: Reversible Optional Services */}
      {subTab === 'services' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[11.5px] text-[#a1a7b3] pb-1">
            <ShieldCheck className="h-4 w-4 text-[#4cc38a] shrink-0" />
            <span>
              Solo se muestran servicios opcionales seguros. Cada cambio guarda un snapshot automático en JSON para revertirlo en 1 clic.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {services.map((svc) => {
              const isRunning = svc.status === 'En ejecución';
              const busy = busyService === svc.name;
              return (
                <div
                  key={svc.name}
                  className="fluent-card flex items-start justify-between gap-3 rounded-xl p-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[13px] font-semibold text-[#f3f4f6]">
                        {svc.displayName}
                      </span>
                      <span className="rounded bg-white/[0.055] px-1.5 py-0.5 text-[10.5px] text-[#a1a7b3]">
                        {svc.category}
                      </span>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-[#8c92a0]">
                      {svc.description}
                    </p>
                    <div className="flex items-center gap-2 pt-0.5 text-[11px]">
                      <span
                        className={`font-medium ${
                          isRunning ? 'text-[#4cc38a]' : 'text-[#a1a7b3]'
                        }`}
                      >
                        ● {svc.status}
                      </span>
                      {svc.pausedByKerno && (
                        <span className="text-[#60cdff]">· Pausado por Kerno</span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busy || svc.status === 'No instalado'}
                    onClick={() => onToggleService(svc)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors disabled:opacity-45 ${
                      isRunning
                        ? 'fluent-btn-secondary text-[#f3f4f6]'
                        : 'bg-[#60cdff]/15 text-[#60cdff] hover:bg-[#60cdff]/25'
                    }`}
                  >
                    {isRunning ? (
                      <>
                        <PauseCircle className="h-3.5 w-3.5" />
                        <span>{busy ? '...' : 'Pausar'}</span>
                      </>
                    ) : (
                      <>
                        <PlayCircle className="h-3.5 w-3.5" />
                        <span>{busy ? '...' : 'Iniciar'}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sub-tab Content: Windows Startup Apps */}
      {subTab === 'startup' && (
        <div className="fluent-card overflow-hidden rounded-xl">
          <div className="divide-y divide-white/[0.06]">
            {startupItems.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#717784]">
                No se detectaron aplicaciones de inicio registradas.
              </div>
            ) : (
              startupItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-white/[0.025]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium text-[#f3f4f6]">{item.name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          item.impact === 'Alto'
                            ? 'bg-[#f06a78]/15 text-[#f06a78]'
                            : item.impact === 'Medio'
                              ? 'bg-[#f0b443]/15 text-[#f0b443]'
                              : 'bg-white/[0.06] text-[#a1a7b3]'
                        }`}
                      >
                        Impacto {item.impact}
                      </span>
                      <span className="text-[10.5px] font-mono-code text-[#717784]">
                        {item.location}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] font-mono-code text-[#717784]">
                      {item.command}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleStartup(item)}
                    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                      item.enabled ? 'bg-[#0078d4]' : 'bg-white/[0.14]'
                    }`}
                    title={item.enabled ? 'Desactivar del inicio' : 'Activar al inicio'}
                  >
                    <span
                      className={`block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        item.enabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sub-tab Content: Top Memory Processes */}
      {subTab === 'processes' && (
        <div className="fluent-card overflow-hidden rounded-xl">
          <div className="divide-y divide-white/[0.06]">
            {(overview?.topProcesses ?? []).map((p) => {
              const pct = overview && overview.totalMb > 0 ? (p.memoryMb / overview.totalMb) * 100 : 0;
              return (
                <div key={p.pid} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Activity className="h-4 w-4 text-[#60cdff] shrink-0" />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-[#f3f4f6]">{p.name}</div>
                      <div className="text-[11px] font-mono-code text-[#717784]">PID {p.pid}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="hidden sm:block h-1.5 w-28 overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full bg-[#60cdff]"
                        style={{ width: `${Math.min(100, Math.max(4, pct * 3.5))}%` }}
                      />
                    </div>
                    <span className="w-20 text-right text-[13px] font-medium tabular-nums text-[#e5e7eb]">
                      {formatMbToGb(p.memoryMb)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
