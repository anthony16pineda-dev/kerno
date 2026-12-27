import React, { useEffect, useState } from 'react';
import { FolderOpen, X } from 'lucide-react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '../services/api';
import type { AddAppInput, AppEntry, AppPowerOverride, AppProfile } from '../types/kerno';

interface AddAppModalProps {
  open: boolean;
  editingApp: AppEntry | null;
  onClose: () => void;
  onAddApp: (input: AddAppInput, pinToDesktop?: boolean) => Promise<void>;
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
  const [pinToDesktop, setPinToDesktop] = useState(false);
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
      setPinToDesktop(false);
      setProfile({ ...editingApp.profile });
    } else {
      setName('');
      setExecutable('');
      setArgs('');
      setCategory('Aplicaciones');
      setFavorite(true);
      setPinToDesktop(false);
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
      // Canceled
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingApp) {
        await onSaveProfile(editingApp.id, favorite, profile);
      } else {
        await onAddApp(
          {
            name,
            executable,
            args: args.trim() || null,
            category,
            favorite,
            profile,
          },
          pinToDesktop,
        );
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4">
      <form
        onSubmit={handleSubmit}
        className="os-popover animate-os-pop w-full max-w-lg rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[var(--os-divider)] pb-3">
          <div>
            <h3 className="text-[15px] font-semibold">
              {editingApp ? `Perfil · ${editingApp.name}` : 'Agregar aplicación o juego'}
            </h3>
            <p className="text-[12px] text-[var(--os-text-secondary)]">
              {editingApp
                ? 'Configura RAM, energía y descarga de WebView2 al iniciar esta app.'
                : 'Agrega un ejecutable (.exe / .lnk) al Launchpad y Dock.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--os-text-secondary)] hover:bg-[var(--os-control-bg)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!editingApp && (
          <div className="space-y-3">
            <div>
              <label className="block text-[12px] font-medium mb-1">Nombre</label>
              <input
                type="text"
                required
                placeholder="Ej. DaVinci Resolve o Cyberpunk 2077"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="os-input w-full rounded-xl px-3 py-2 text-[13px]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium mb-1">Ejecutable (.exe o .lnk)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  placeholder="C:\Program Files\...\app.exe"
                  value={executable}
                  onChange={(e) => setExecutable(e.target.value)}
                  className="os-input flex-1 rounded-xl px-3 py-2 text-[12.5px] font-mono-code"
                />
                <button
                  type="button"
                  onClick={handleBrowse}
                  className="os-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-medium"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Buscar</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium mb-1">Categoría</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="os-input w-full rounded-xl px-3 py-2 text-[12.5px]"
                >
                  <option value="Juegos">Juegos</option>
                  <option value="Desarrollo">Desarrollo</option>
                  <option value="Creatividad y Media">Creatividad y Media</option>
                  <option value="Navegación y Chat">Navegación y Chat</option>
                  <option value="Aplicaciones">Aplicaciones</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Argumentos</label>
                <input
                  type="text"
                  placeholder="-dx12"
                  value={args}
                  onChange={(e) => setArgs(e.target.value)}
                  className="os-input w-full rounded-xl px-3 py-2 text-[12.5px] font-mono-code"
                />
              </div>
            </div>
          </div>
        )}

        <div className="os-group divide-y divide-[var(--os-divider)]">
          <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer">
            <div>
              <div className="text-[12.5px] font-medium">Limpiar RAM antes de abrir</div>
              <div className="text-[11px] text-[var(--os-text-secondary)]">
                Recorta Working Sets y purga Standby List.
              </div>
            </div>
            <input
              type="checkbox"
              checked={profile.cleanRamBeforeLaunch}
              onChange={(e) => setProfile({ ...profile, cleanRamBeforeLaunch: e.target.checked })}
              className="h-4 w-4 accent-[var(--os-accent)]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer">
            <div>
              <div className="text-[12.5px] font-medium">Descargar WebView2 (~5 MB RAM)</div>
              <div className="text-[11px] text-[var(--os-text-secondary)]">
                Deja solo el vigilante en Rust en Modo Launcher.
              </div>
            </div>
            <input
              type="checkbox"
              checked={profile.unloadUiWhileRunning}
              onChange={(e) => setProfile({ ...profile, unloadUiWhileRunning: e.target.checked })}
              className="h-4 w-4 accent-[var(--os-accent)]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer">
            <div>
              <div className="text-[12.5px] font-medium">Pausar servicios opcionales</div>
              <div className="text-[11px] text-[var(--os-text-secondary)]">
                Pausa SysMain, Spooler y WSearch y los restaura al salir.
              </div>
            </div>
            <input
              type="checkbox"
              checked={profile.pauseOptionalServices}
              onChange={(e) => setProfile({ ...profile, pauseOptionalServices: e.target.checked })}
              className="h-4 w-4 accent-[var(--os-accent)]"
            />
          </label>

          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <div className="text-[12.5px] font-medium">Perfil de energía</div>
            <select
              value={profile.powerOverride}
              onChange={(e) =>
                setProfile({ ...profile, powerOverride: e.target.value as AppPowerOverride })
              }
              className="os-input rounded-lg px-2.5 py-1 text-[12px]"
            >
              <option value="auto">Automático (AC/Batería)</option>
              <option value="turbo">Forzar Turbo (100%)</option>
              <option value="balanced">Equilibrado</option>
              <option value="eco">Ahorro Eco (Frío)</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer">
            <span className="text-[12.5px] font-medium">Fijar en el Dock</span>
            <input
              type="checkbox"
              checked={favorite}
              onChange={(e) => setFavorite(e.target.checked)}
              className="h-4 w-4 accent-[var(--os-accent)]"
            />
          </label>

          {!editingApp && (
            <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer">
              <span className="text-[12.5px] font-medium">Fijar también en el escritorio de Kerno</span>
              <input
                type="checkbox"
                checked={pinToDesktop}
                onChange={(e) => setPinToDesktop(e.target.checked)}
                className="h-4 w-4 accent-[var(--os-accent)]"
              />
            </label>
          )}
        </div>

        <div className="flex items-center justify-between pt-1">
          {editingApp && editingApp.source === 'manual' && onDeleteManual ? (
            <button
              type="button"
              onClick={async () => {
                await onDeleteManual(editingApp.id);
                onClose();
              }}
              className="rounded-xl px-3 py-2 text-[12px] font-medium text-[var(--os-danger)] hover:bg-[var(--os-danger)]/15"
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
              className="os-btn-secondary rounded-xl px-3.5 py-2 text-[12.5px] font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="os-btn-primary rounded-xl px-4 py-2 text-[12.5px] font-semibold disabled:opacity-50"
            >
              {saving ? 'Guardando...' : editingApp ? 'Guardar' : 'Agregar'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
