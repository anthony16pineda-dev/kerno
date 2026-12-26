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
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-semibold tracking-tight">Memoria RAM</h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--os-text-secondary)]">
            Recorte de Working Sets, purga de Standby List, apps de inicio y servicios opcionales reversibles.
          </p>
        </div>

        <button
          id="btn-deep-purge-ram"
          type="button"
          disabled={purging}
          onClick={onPurgeRam}
          className="os-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[12.5px] font-semibold shrink-0 disabled:opacity-55"
        >
          <Sparkles className={`h-3.5 w-3.5 ${purging ? 'animate-spin' : ''}`} />
          <span>{purging ? 'Purgando...' : 'Liberar RAM profunda'}</span>
        </button>
      </div>

      {/* macOS Storage/Memory Segmented Overview Bar */}
      <div className="os-group p-4 space-y-3.5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-[var(--os-text-secondary)]">En uso activo</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums">
              {overview ? formatMbToGb(overview.usedMb) : '--'}
            </div>
            <div className="text-[11px] text-[var(--os-text-muted)] tabular-nums">
              {usedPct.toFixed(1)}% de {overview ? formatMbToGb(overview.totalMb) : '--'}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-[var(--os-text-secondary)]">Disponible</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums text-[var(--os-success)]">
              {overview ? formatMbToGb(overview.availableMb) : '--'}
            </div>
            <div className="text-[11px] text-[var(--os-text-muted)]">Inmediata</div>
          </div>

          <div>
            <div className="text-[11px] text-[var(--os-text-secondary)]">Standby en caché</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums text-[var(--os-warning)]">
              {overview ? formatMbToGb(overview.standbyEstimateMb) : '--'}
            </div>
            <div className="text-[11px] text-[var(--os-text-muted)]">Purgable</div>
          </div>

          <div>
            <div className="text-[11px] text-[var(--os-text-secondary)]">Servicios pausados</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums text-[var(--os-accent)]">
              {pausedCount}
            </div>
            <div className="text-[11px] text-[var(--os-text-muted)]">Restaurables</div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--os-slider-track)]">
            <div
              className="h-full bg-[var(--os-accent)] transition-all duration-500"
              style={{ width: `${Math.min(100, usedPct)}%` }}
            />
            <div
              className="h-full bg-[var(--os-warning)] transition-all duration-500"
              style={{ width: `${Math.max(0, standbyPct)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--os-text-secondary)]">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--os-accent)]" />
                Activa
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--os-warning)]" />
                Standby List
              </span>
            </div>
            {lastPurge && (
              <span className="font-medium text-[var(--os-success)] tabular-nums">
                Última purga: {lastPurge.freedMb} MB liberados ({lastPurge.processesTrimmed} procesos)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* macOS Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-[10px] bg-[var(--os-control-bg)] p-0.5 border border-[var(--os-divider)]">
          {[
            { id: 'services', label: `Servicios (${services.length})` },
            { id: 'startup', label: `Inicio (${enabledStartupCount})` },
            { id: 'processes', label: `Procesos (${overview?.topProcesses.length ?? 0})` },
          ].map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                id={`tab-ram-${t.id}`}
                type="button"
                onClick={() => setSubTab(t.id as 'services' | 'startup' | 'processes')}
                className={`rounded-[8px] px-3 py-1 text-[12px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--os-accent)] text-white shadow-sm'
                    : 'text-[var(--os-text-secondary)] hover:text-[var(--os-text)]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {subTab === 'services' && pausedCount > 0 && (
          <button
            id="btn-restore-all-services"
            type="button"
            onClick={onRestoreAllServices}
            className="os-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium text-[var(--os-accent)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restaurar todos ({pausedCount})</span>
          </button>
        )}
      </div>

      {/* Reversible Services Grouped List */}
      {subTab === 'services' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-[11.5px] text-[var(--os-text-secondary)]">
            <ShieldCheck className="h-4 w-4 text-[var(--os-success)] shrink-0" />
            <span>Lista segura de servicios opcionales. Cada cambio guarda un snapshot automático en JSON.</span>
          </div>

          <div className="os-group divide-y divide-[var(--os-divider)] overflow-hidden">
            {services.map((svc) => {
              const isRunning = svc.status === 'En ejecución';
              const busy = busyService === svc.name;
              return (
                <div
                  key={svc.name}
                  className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--os-group-hover)] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[13px] font-medium">{svc.displayName}</span>
                      <span className="rounded-md bg-[var(--os-control-bg)] px-1.5 py-0.5 text-[10px] text-[var(--os-text-secondary)]">
                        {svc.category}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          isRunning ? 'text-[var(--os-success)]' : 'text-[var(--os-text-muted)]'
                        }`}
                      >
                        · {svc.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-[var(--os-text-secondary)]">
                      {svc.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy || svc.status === 'No instalado'}
                    onClick={() => onToggleService(svc)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors disabled:opacity-45 ${
                      isRunning
                        ? 'os-btn-secondary'
                        : 'bg-[var(--os-accent-soft)] text-[var(--os-accent)] hover:opacity-90'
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

      {/* Startup Items Grouped List */}
      {subTab === 'startup' && (
        <div className="os-group divide-y divide-[var(--os-divider)] overflow-hidden">
          {startupItems.length === 0 ? (
            <div className="p-8 text-center text-[12.5px] text-[var(--os-text-muted)]">
              No se detectaron aplicaciones de inicio registradas.
            </div>
          ) : (
            startupItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--os-group-hover)] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium">{item.name}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        item.impact === 'Alto'
                          ? 'bg-[var(--os-danger)]/15 text-[var(--os-danger)]'
                          : item.impact === 'Medio'
                            ? 'bg-[var(--os-warning)]/15 text-[var(--os-warning)]'
                            : 'bg-[var(--os-control-bg)] text-[var(--os-text-secondary)]'
                      }`}
                    >
                      Impacto {item.impact}
                    </span>
                    <span className="text-[10.5px] font-mono-code text-[var(--os-text-muted)]">
                      {item.location}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] font-mono-code text-[var(--os-text-muted)]">
                    {item.command}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleStartup(item)}
                  className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors ${
                    item.enabled ? 'bg-[var(--os-accent)]' : 'bg-[var(--os-control-hover)]'
                  }`}
                >
                  <span
                    className={`block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                      item.enabled ? 'translate-x-[20px]' : 'translate-x-[2px]'
                    }`}
                  />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Top Processes Grouped List */}
      {subTab === 'processes' && (
        <div className="os-group divide-y divide-[var(--os-divider)] overflow-hidden">
          {(overview?.topProcesses ?? []).map((p) => {
            const pct = overview && overview.totalMb > 0 ? (p.memoryMb / overview.totalMb) * 100 : 0;
            return (
              <div key={p.pid} className="flex items-center justify-between gap-4 px-4 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Activity className="h-4 w-4 text-[var(--os-accent)] shrink-0" />
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium">{p.name}</div>
                    <div className="text-[11px] font-mono-code text-[var(--os-text-muted)]">PID {p.pid}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="hidden sm:block h-1.5 w-24 overflow-hidden rounded-full bg-[var(--os-slider-track)]">
                    <div
                      className="h-full rounded-full bg-[var(--os-accent)]"
                      style={{ width: `${Math.min(100, Math.max(4, pct * 3.5))}%` }}
                    />
                  </div>
                  <span className="w-20 text-right text-[13px] font-medium tabular-nums">
                    {formatMbToGb(p.memoryMb)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
