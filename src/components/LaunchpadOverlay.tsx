import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import type { AppEntry } from '../types/kerno';
import { sourceLabel } from '../utils/format';
import { AppSquircleIcon } from './AppSquircleIcon';

interface LaunchpadOverlayProps {
  open: boolean;
  apps: AppEntry[];
  loading: boolean;
  launchingId: string | null;
  onClose: () => void;
  onRefresh: () => void;
  onLaunch: (app: AppEntry) => void;
  onAppContextMenu: (e: React.MouseEvent, app: AppEntry) => void;
  onOpenAddModal: () => void;
}

const FILTER_PILLS = [
  { id: 'all', label: 'Todas' },
  { id: 'favorites', label: 'En el Dock' },
  { id: 'Juegos', label: 'Juegos' },
  { id: 'Apps', label: 'Aplicaciones' },
];

export const LaunchpadOverlay: React.FC<LaunchpadOverlayProps> = ({
  open,
  apps,
  loading,
  launchingId,
  onClose,
  onRefresh,
  onLaunch,
  onAppContextMenu,
  onOpenAddModal,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((app) => {
      if (filter === 'favorites' && !app.favorite) return false;
      if (filter === 'Juegos' && app.category !== 'Juegos') return false;
      if (filter === 'Apps' && app.category === 'Juegos') return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q) ||
        sourceLabel(app.source).toLowerCase().includes(q)
      );
    });
  }, [apps, query, filter]);

  if (!open) return null;

  return (
    <div
      id="overlay-launchpad"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{ background: 'var(--os-launchpad-scrim)' }}
      className="animate-os-pop fixed inset-0 top-8 z-30 flex flex-col items-center px-6 pt-8 pb-28 backdrop-blur-3xl select-none overflow-y-auto"
    >
      {/* Top Spotlight-style Search Bar + Minimal Filter Row */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl flex flex-col items-center gap-3.5"
      >
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--os-text-muted)]" />
          <input
            ref={inputRef}
            id="input-launchpad-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filtered.length > 0) {
                onLaunch(filtered[0]);
              }
            }}
            placeholder="Buscar"
            className="os-popover w-full rounded-full pl-10 pr-4 py-2 text-[13.5px] text-center focus:text-left focus:outline-none focus:ring-2 focus:ring-[var(--os-accent)]"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {FILTER_PILLS.map((p) => {
            const active = filter === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setFilter(p.id)}
                className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--os-text)] text-[var(--os-window-bg)] shadow-sm'
                    : 'bg-[var(--os-control-bg)] text-[var(--os-text-secondary)] hover:bg-[var(--os-control-hover)] hover:text-[var(--os-text)]'
                }`}
              >
                {p.label}
              </button>
            );
          })}

          <div className="mx-1 h-4 w-px bg-[var(--os-divider)]" />

          <button
            id="btn-launchpad-add"
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--os-control-bg)] text-[var(--os-text)] hover:bg-[var(--os-control-hover)] transition-colors"
            title="Agregar ejecutable (.exe / .lnk)"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            id="btn-launchpad-refresh"
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--os-control-bg)] text-[var(--os-text)] hover:bg-[var(--os-control-hover)] transition-colors disabled:opacity-45"
            title="Volver a escanear aplicaciones instaladas"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Spacious macOS Launchpad Squircle Icon Grid */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="mt-10 w-full max-w-5xl flex-1"
      >
        {filtered.length === 0 ? (
          <div className="mt-16 text-center space-y-1.5">
            <p className="text-[15px] font-medium">Sin resultados</p>
            <p className="text-[12.5px] text-[var(--os-text-secondary)]">
              Prueba otro término o agrega un ejecutable con el botón +.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-x-6 gap-y-8 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 justify-items-center">
            {filtered.map((app) => {
              const launching = launchingId === app.id;
              const hasTurbo = app.profile.powerOverride === 'turbo';
              const hasRam = app.profile.cleanRamBeforeLaunch;

              return (
                <button
                  key={app.id}
                  type="button"
                  disabled={launching}
                  onClick={() => onLaunch(app)}
                  onContextMenu={(e) => onAppContextMenu(e, app)}
                  className="group flex w-28 flex-col items-center gap-2 rounded-2xl p-2 text-center focus:outline-none"
                  title={`${app.name} · Clic para iniciar · Clic derecho para perfil o fijar al Dock`}
                >
                  <div className="relative transition-transform duration-200 ease-out group-hover:-translate-y-1 group-hover:scale-[1.06] group-active:scale-95">
                    <AppSquircleIcon
                      name={app.name}
                      category={app.category}
                      source={app.source}
                      iconDataUrl={app.iconDataUrl}
                      size={68}
                    />
                    {/* Subtle micro-indicator dot only when Turbo or RAM profile is active */}
                    {(hasTurbo || hasRam) && (
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-black/30 ${
                          hasTurbo ? 'bg-[#ff9f0a]' : 'bg-[#0a84ff]'
                        }`}
                        title={
                          hasTurbo
                            ? 'Perfil Turbo + RAM activo'
                            : 'Limpieza de RAM automática al abrir'
                        }
                      />
                    )}
                  </div>

                  <span className="line-clamp-2 text-[12.5px] font-medium leading-snug text-[var(--os-text)] drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)]">
                    {launching ? 'Abriendo...' : app.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Subtle bottom hint */}
      <div className="pointer-events-none mt-6 text-[11px] text-[var(--os-text-muted)]">
        Clic para abrir · Clic derecho para perfil Turbo/RAM o fijar en el Dock · Esc para cerrar
      </div>
    </div>
  );
};
