import React, { useEffect, useState } from 'react';
import { FolderOpen, X } from 'lucide-react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '../services/api';
import type { AddAppInput, AppEntry, AppPowerOverride, AppProfile } from '../types/kerno';

interface AddAppModalProps {
  open: boolean;
  editingApp: AppEntry | null;
  onClose: () => void;
  onAddApp: (input: AddAppInput) => Promise<void>;
  onSaveProfile: (appId: string, favorite: boolean, profile: AppProfile) => Promise<void>;
  onDeleteManual?: (appId: string) => Promise<void>;
}

const DEFAULT_PROFILE: AppProfile = {
  cleanRamBeforeLaunch: true,
  powerOverride: 'auto',
  unloadUiWhileRunning: true,
  pauseOptionalServices: false,
};

export const AddAppModal: React.FC<AddAppModalProps> = ({
  open,
  editingApp,
  onClose,
  onAddApp,
  onSaveProfile,
  onDeleteManual,
}) => {
  const [name, setName] = useState('');
  const [executable, setExecutable] = useState('');
  const [args, setArgs] = useState('');
  const [category, setCategory] = useState('Aplicaciones');
  const [favorite, setFavorite] = useState(true);
  const [profile, setProfile] = useState<AppProfile>(DEFAULT_PROFILE);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingApp) {
      setName(editingApp.name);
      setExecutable(editingApp.executable);
      setArgs(editingApp.args ?? '');
      setCategory(editingApp.category);
      setFavorite(editingApp.favorite);
      setProfile({ ...editingApp.profile });
    } else {
      setName('');
      setExecutable('');
      setArgs('');
      setCategory('Aplicaciones');
      setFavorite(true);
      setProfile({ ...DEFAULT_PROFILE });
    }
  }, [open, editingApp]);

  if (!open) return null;

  const handleBrowse = async () => {
    if (!isTauriRuntime()) {
      setExecutable('C:\\Program Files\\MiApp\\MiApp.exe');
      if (!name) setName('Mi Aplicación');
      return;
    }
    try {
      const selected = await openDialog({
        multiple: false,
        filters: [{ name: 'Ejecutables y accesos directos', extensions: ['exe', 'lnk', 'bat', 'cmd'] }],
      });
      if (typeof selected === 'string') {
        setExecutable(selected);
        if (!name) {
          const base = selected.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') ?? '';
          if (base) setName(base);
        }
      }
    } catch {
      // Ignore canceled dialog
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingApp) {
        await onSaveProfile(editingApp.id, favorite, profile);
      } else {
        await onAddApp({
          name,
          executable,
          args: args.trim() || null,
          category,
          favorite,
          profile,
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <form
        onSubmit={handleSubmit}
        className="fluent-popover w-full max-w-lg rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
          <div>
            <h3 className="text-[15px] font-semibold text-[#f3f4f6]">
              {editingApp ? `Perfil de optimización · ${editingApp.name}` : 'Agregar aplicación o juego'}
            </h3>
            <p className="text-[12px] text-[#a1a7b3]">
              {editingApp
                ? 'Personaliza cómo Kerno optimiza RAM, energía y WebView2 al abrir esta app.'
                : 'Añade un ejecutable (.exe / .lnk) con su perfil propio de rendimiento.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#a1a7b3] hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!editingApp && (
          <div className="space-y-3">
            <div>
              <label className="block text-[12px] font-medium text-[#d1d5db] mb-1">Nombre</label>
              <input
                type="text"
                required
                placeholder="Ej. DaVinci Resolve o Cyberpunk 2077"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="fluent-input w-full rounded-lg px-3 py-2 text-[13px]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#d1d5db] mb-1">
                Ruta del ejecutable (.exe o .lnk)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  placeholder="C:\Program Files\...\app.exe"
                  value={executable}
                  onChange={(e) => setExecutable(e.target.value)}
                  className="fluent-input flex-1 rounded-lg px-3 py-2 text-[12.5px] font-mono-code"
                />
                <button
                  type="button"
                  onClick={handleBrowse}
                  className="fluent-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Buscar</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#d1d5db] mb-1">Categoría</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="fluent-input w-full rounded-lg px-3 py-2 text-[12.5px]"
                >
                  <option value="Juegos">Juegos</option>
                  <option value="Desarrollo">Desarrollo</option>
                  <option value="Creatividad y Media">Creatividad y Media</option>
                  <option value="Navegación y Chat">Navegación y Chat</option>
                  <option value="Aplicaciones">Aplicaciones</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#d1d5db] mb-1">
                  Argumentos (opcional)
                </label>
                <input
                  type="text"
                  placeholder="-dx12 -fullscreen"
                  value={args}
                  onChange={(e) => setArgs(e.target.value)}
                  className="fluent-input w-full rounded-lg px-3 py-2 text-[12.5px] font-mono-code"
                />
              </div>
            </div>
          </div>
        )}

        {/* Per-App Optimization Profile Controls */}
        <div className="space-y-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] p-3.5">
          <div className="text-[12px] font-semibold text-[#f3f4f6]">Perfil automático al lanzar</div>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <div>
              <div className="text-[12.5px] text-[#e5e7eb]">Limpiar RAM antes de abrir</div>
              <div className="text-[11px] text-[#717784]">Recorta Working Sets y purga Standby List al instante.</div>
            </div>
            <input
              type="checkbox"
              checked={profile.cleanRamBeforeLaunch}
              onChange={(e) => setProfile({ ...profile, cleanRamBeforeLaunch: e.target.checked })}
              className="h-4 w-4 accent-[#60cdff]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <div>
              <div className="text-[12.5px] text-[#e5e7eb]">Descargar interfaz WebView2 mientras corre</div>
              <div className="text-[11px] text-[#717784]">Deja solo el vigilante en Rust (~5 MB RAM) en Modo Launcher.</div>
            </div>
            <input
              type="checkbox"
              checked={profile.unloadUiWhileRunning}
              onChange={(e) => setProfile({ ...profile, unloadUiWhileRunning: e.target.checked })}
              className="h-4 w-4 accent-[#60cdff]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <div>
              <div className="text-[12.5px] text-[#e5e7eb]">Pausar servicios opcionales temporalmente</div>
              <div className="text-[11px] text-[#717784]">Pausa SysMain, Spooler y WSearch y los restaura al cerrar la app.</div>
            </div>
            <input
              type="checkbox"
              checked={profile.pauseOptionalServices}
              onChange={(e) => setProfile({ ...profile, pauseOptionalServices: e.target.checked })}
              className="h-4 w-4 accent-[#60cdff]"
            />
          </label>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div>
              <div className="text-[12.5px] text-[#e5e7eb]">Sobrescritura de energía</div>
              <div className="text-[11px] text-[#717784]">Se revierte automáticamente al cerrar la aplicación.</div>
            </div>
            <select
              value={profile.powerOverride}
              onChange={(e) =>
                setProfile({ ...profile, powerOverride: e.target.value as AppPowerOverride })
              }
              className="fluent-input rounded-lg px-2.5 py-1.5 text-[12px]"
            >
              <option value="auto">Automático (AC/Batería)</option>
              <option value="turbo">Forzar Turbo (100%)</option>
              <option value="balanced">Equilibrado</option>
              <option value="eco">Ahorro Eco (Frío)</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 pt-1.5 border-t border-white/[0.06] cursor-pointer">
            <span className="text-[12.5px] text-[#e5e7eb]">Fijar en Favoritos</span>
            <input
              type="checkbox"
              checked={favorite}
              onChange={(e) => setFavorite(e.target.checked)}
              className="h-4 w-4 accent-[#60cdff]"
            />
          </label>
        </div>

        <div className="flex items-center justify-between pt-1">
          {editingApp && editingApp.source === 'manual' && onDeleteManual ? (
            <button
              type="button"
              onClick={async () => {
                await onDeleteManual(editingApp.id);
                onClose();
              }}
              className="rounded-lg px-3 py-2 text-[12px] font-medium text-[#f06a78] hover:bg-[#f06a78]/12"
            >
              Eliminar app
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="fluent-btn-secondary rounded-lg px-3.5 py-2 text-[12.5px] font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="fluent-btn-primary rounded-lg px-4 py-2 text-[12.5px] font-semibold disabled:opacity-50"
            >
              {saving ? 'Guardando...' : editingApp ? 'Guardar perfil' : 'Agregar al Launcher'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
