import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Gamepad2,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Star,
  Terminal,
  Zap,
  Globe,
  Clapperboard,
  AppWindow,
} from 'lucide-react';
import type { AppEntry, AppSource, ShellStatus } from '../types/kerno';
import { sourceLabel } from '../utils/format';

interface LauncherViewProps {
  apps: AppEntry[];
  loading: boolean;
  launchingId: string | null;
  shellStatus: ShellStatus | null;
  onRefresh: () => void;
  onLaunch: (app: AppEntry) => void;
  onToggleFavorite: (app: AppEntry) => void;
  onEditProfile: (app: AppEntry) => void;
  onOpenAddModal: () => void;
}

const FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'favorites', label: 'Favoritos' },
  { id: 'Juegos', label: 'Juegos' },
  { id: 'Desarrollo', label: 'Desarrollo' },
  { id: 'Creatividad y Media', label: 'Creatividad' },
  { id: 'Navegación y Chat', label: 'Navegación' },
  { id: 'steam', label: 'Steam' },
  { id: 'epic', label: 'Epic' },
  { id: 'xbox', label: 'Xbox' },
  { id: 'gog', label: 'GOG' },
];

function CategoryGlyph({ category, source }: { category: string; source: AppSource }) {
  if (source === 'steam' || source === 'epic' || source === 'gog' || source === 'xbox' || category === 'Juegos') {
    return <Gamepad2 className="h-5 w-5 text-[#60cdff]" />;
  }
  if (category === 'Desarrollo') return <Terminal className="h-5 w-5 text-[#4cc38a]" />;
  if (category === 'Creatividad y Media') return <Clapperboard className="h-5 w-5 text-[#f0b443]" />;
  if (category === 'Navegación y Chat') return <Globe className="h-5 w-5 text-[#60cdff]" />;
  return <AppWindow className="h-5 w-5 text-[#a1a7b3]" />;
}

export const LauncherView: React.FC<LauncherViewProps> = ({
  apps,
  loading,
  launchingId,
  shellStatus,
  onRefresh,
  onLaunch,
  onToggleFavorite,
  onEditProfile,
  onOpenAddModal,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((app) => {
      if (filter === 'favorites' && !app.favorite) return false;
      if (['steam', 'epic', 'xbox', 'gog'].includes(filter) && app.source !== filter) return false;
      if (['Juegos', 'Desarrollo', 'Creatividad y Media', 'Navegación y Chat'].includes(filter) && app.category !== filter) {
        return false;
      }
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q) ||
        sourceLabel(app.source).toLowerCase().includes(q)
      );
    });
  }, [apps, query, filter]);

  return (
    <div className="space-y-5">
      {/* Header & Instant Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#f3f4f6]">
            Launcher de aplicaciones
          </h1>
          <p className="mt-0.5 text-[13px] text-[#a1a7b3]">
            Inicia juegos y apps pesadas aplicando automáticamente limpieza de RAM, perfil de energía y descarga de WebView2.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            id="btn-rescan-apps"
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="fluent-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Re-escanear</span>
          </button>
          <button
            id="btn-add-app"
            type="button"
            onClick={onOpenAddModal}
            className="fluent-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12.5px] font-semibold"
          >
            <Plus className="h-4 w-4" />
            <span>Agregar app</span>
          </button>
        </div>
      </div>

      {/* Launcher Mode Info Strip */}
      {shellStatus?.launcherModeActive && (
        <div className="fluent-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-[12px]">
          <div className="text-[#d1d5db]">
            <span className="font-semibold text-[#60cdff]">Modo Launcher activo:</span> al abrir una app configurada, WebView2 se descargará dejando solo ~5 MB en Rust.
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#a1a7b3] font-mono-code">
            <span>Despertar: Ctrl+Shift+Space</span>
            <span>Emergencia: Ctrl+Alt+Shift+E</span>
          </div>
        </div>
      )}

      {/* Search Bar & Filter Pills */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#717784]" />
          <input
            ref={searchRef}
            id="input-search-apps"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar juego o aplicación (pulsa / para enfocar)..."
            className="fluent-input w-full rounded-xl pl-10 pr-4 py-2.5 text-[13px]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors ${
                  active
                    ? 'bg-[#60cdff]/15 text-[#60cdff]'
                    : 'bg-white/[0.04] text-[#a1a7b3] hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {f.label}
              </button>
            );
          })}
          <span className="ml-auto text-[11.5px] text-[#717784] tabular-nums">
            {filteredApps.length} {filteredApps.length === 1 ? 'elemento' : 'elementos'}
          </span>
        </div>
      </div>

      {/* App Grid */}
      {filteredApps.length === 0 ? (
        <div className="fluent-card rounded-2xl p-10 text-center space-y-2">
          <p className="text-[14px] font-medium text-[#e5e7eb]">No se encontraron aplicaciones con ese filtro.</p>
          <p className="text-[12.5px] text-[#717784]">
            Prueba otra búsqueda o añade un ejecutable manualmente con el botón «Agregar app».
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredApps.map((app) => {
            const isLaunching = launchingId === app.id;
            return (
              <div
                key={app.id}
                className="fluent-card-interactive group flex flex-col justify-between rounded-xl p-3.5 gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/[0.055] border border-white/[0.07]">
                    <CategoryGlyph category={app.category} source={app.source} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="truncate text-[13.5px] font-semibold text-[#f3f4f6]">
                        {app.name}
                      </h2>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(app)}
                          className={`rounded-md p-1 transition-colors ${
                            app.favorite
                              ? 'text-[#f0b443]'
                              : 'text-[#717784] opacity-55 hover:opacity-100 hover:bg-white/[0.07]'
                          }`}
                          title={app.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
                        >
                          <Star className={`h-3.5 w-3.5 ${app.favorite ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditProfile(app)}
                          className="rounded-md p-1 text-[#717784] opacity-70 hover:bg-white/[0.07] hover:text-white hover:opacity-100"
                          title="Editar perfil de optimización"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#717784]">
                      <span>{sourceLabel(app.source)}</span>
                      <span>·</span>
                      <span className="truncate">{app.category}</span>
                    </div>
                  </div>
                </div>

                {/* Per-app Optimization Profile Tags + Launch Button */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.055]">
                  <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
                    {app.profile.cleanRamBeforeLaunch && (
                      <span className="inline-flex items-center gap-1 rounded bg-white/[0.055] px-1.5 py-0.5 text-[#a1a7b3]">
                        <Cpu className="h-2.5 w-2.5 text-[#60cdff]" />
                        RAM
                      </span>
                    )}
                    {app.profile.powerOverride !== 'auto' && (
                      <span className="inline-flex items-center gap-1 rounded bg-white/[0.055] px-1.5 py-0.5 text-[#a1a7b3]">
                        <Zap className="h-2.5 w-2.5 text-[#f0b443]" />
                        {app.profile.powerOverride === 'turbo'
                          ? 'Turbo'
                          : app.profile.powerOverride === 'eco'
                            ? 'Eco'
                            : 'Equil.'}
                      </span>
                    )}
                    {app.profile.unloadUiWhileRunning && (
                      <span className="rounded bg-white/[0.055] px-1.5 py-0.5 text-[#a1a7b3] tabular-nums">
                        ~5 MB
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isLaunching}
                    onClick={() => onLaunch(app)}
                    className="fluent-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold disabled:opacity-60"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>{isLaunching ? 'Iniciando...' : 'Iniciar'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
