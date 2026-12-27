import React from 'react';
import { Check, ImagePlus, Monitor, Moon, Sun } from 'lucide-react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { WALLPAPER_PRESETS, WALLPAPER_URLS } from '../constants/wallpapers';
import { isTauriRuntime } from '../services/api';
import type { AppearanceConfig, WallpaperInfo } from '../types/kerno';

interface AppearanceViewProps {
  appearance: AppearanceConfig;
  windowsWallpaper: WallpaperInfo | null;
  syncWindowsDesktop?: boolean;
  singleClickOpen?: boolean;
  onUpdate: (next: AppearanceConfig) => void;
  onPickCustomWallpaper: (path: string) => void;
  onUpdateDesktopSettings?: (syncWindowsDesktop: boolean, singleClickOpen: boolean) => void;
}

const PRESETS = WALLPAPER_PRESETS;

export const AppearanceView: React.FC<AppearanceViewProps> = ({
  appearance,
  windowsWallpaper,
  syncWindowsDesktop = false,
  singleClickOpen = false,
  onUpdate,
  onPickCustomWallpaper,
  onUpdateDesktopSettings,
}) => {
  const handleChooseImage = async () => {
    if (!isTauriRuntime()) {
      onUpdate({
        ...appearance,
        wallpaperMode: 'preset',
        wallpaperPreset: appearance.theme === 'dark' ? 'waves-dark' : 'waves-light',
      });
      return;
    }
    try {
      const picked = await openDialog({
        multiple: false,
        filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }],
      });
      if (typeof picked === 'string') {
        onPickCustomWallpaper(picked);
      }
    } catch {
      // Canceled
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[19px] font-semibold tracking-tight">Apariencia y Fondo de Pantalla</h2>
        <p className="mt-0.5 text-[12.5px] text-[var(--os-text-secondary)]">
          Alterna entre modo Oscuro y Claro, usa tu fondo real de Windows 11 o elige un fondo Liquid Glass.
        </p>
      </div>

      {/* Theme Selector (macOS Appearance style) */}
      <div className="os-group p-4 space-y-3">
        <div className="text-[12.5px] font-semibold">Aspecto</div>
        <div className="grid grid-cols-2 gap-3 max-w-md">
          {([
            { id: 'dark', label: 'Oscuro', icon: Moon, previewBg: WALLPAPER_URLS['bloom-dark'] },
            { id: 'light', label: 'Claro', icon: Sun, previewBg: WALLPAPER_URLS['bloom-light'] },
          ] as const).map((opt) => {
            const Icon = opt.icon;
            const active = appearance.theme === opt.id;
            return (
              <button
                key={opt.id}
                id={`btn-theme-${opt.id}`}
                type="button"
                onClick={() => {
                  const nextPreset =
                    appearance.wallpaperMode === 'preset'
                      ? opt.id === 'dark'
                        ? appearance.wallpaperPreset.startsWith('waves')
                          ? 'waves-dark'
                          : 'bloom-dark'
                        : appearance.wallpaperPreset.startsWith('waves')
                          ? 'waves-light'
                          : 'bloom-light'
                      : appearance.wallpaperPreset;
                  onUpdate({ ...appearance, theme: opt.id, wallpaperPreset: nextPreset });
                }}
                className={`group flex flex-col items-center gap-2 rounded-xl p-2 border transition-all ${
                  active
                    ? 'border-[var(--os-accent)] bg-[var(--os-accent-soft)]'
                    : 'border-[var(--os-divider)] bg-[var(--os-control-bg)] hover:bg-[var(--os-control-hover)]'
                }`}
              >
                <div className="relative h-16 w-full overflow-hidden rounded-lg">
                  <img src={opt.previewBg} alt={opt.label} className="h-full w-full object-cover" />
                  <div
                    className={`absolute inset-x-3 bottom-2 h-3 rounded-full backdrop-blur-md ${
                      opt.id === 'dark' ? 'bg-black/45' : 'bg-white/65'
                    }`}
                  />
                </div>
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium">
                  <Icon className="h-3.5 w-3.5" />
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Wallpaper Gallery + Windows 11 Native Wallpaper */}
      <div className="os-group p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[12.5px] font-semibold">Fondo de pantalla</div>
            <div className="text-[11.5px] text-[var(--os-text-secondary)]">
              Detrás de la barra superior, el Dock y el Centro de Control de cristal.
            </div>
          </div>
          <button
            type="button"
            onClick={handleChooseImage}
            className="os-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Elegir imagen...</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {/* Native Windows 11 Current Wallpaper Option */}
          <button
            type="button"
            onClick={() => onUpdate({ ...appearance, wallpaperMode: 'windows' })}
            className={`relative overflow-hidden rounded-xl border text-left transition-all ${
              appearance.wallpaperMode === 'windows'
                ? 'border-[var(--os-accent)] ring-2 ring-[var(--os-accent-soft)]'
                : 'border-[var(--os-divider)] hover:opacity-90'
            }`}
          >
            <div className="relative h-20 w-full bg-[var(--os-control-bg)] flex items-center justify-center overflow-hidden">
              {windowsWallpaper?.dataUrl ? (
                <img
                  src={windowsWallpaper.dataUrl}
                  alt="Fondo de Windows 11"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center gap-1 text-[var(--os-text-secondary)]">
                  <Monitor className="h-5 w-5" />
                  <span className="text-[10px]">Actual de Win 11</span>
                </div>
              )}
              {appearance.wallpaperMode === 'windows' && (
                <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--os-accent)] text-white">
                  <Check className="h-3 w-3" />
                </span>
              )}
            </div>
            <div className="px-2 py-1.5 text-[11px] font-medium truncate">Tu fondo Win 11</div>
          </button>

          {/* 4 Curated Presets */}
          {PRESETS.map((preset) => {
            const active =
              appearance.wallpaperMode === 'preset' && appearance.wallpaperPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onUpdate({
                    ...appearance,
                    wallpaperMode: 'preset',
                    wallpaperPreset: preset.id,
                  })
                }
                className={`relative overflow-hidden rounded-xl border text-left transition-all ${
                  active
                    ? 'border-[var(--os-accent)] ring-2 ring-[var(--os-accent-soft)]'
                    : 'border-[var(--os-divider)] hover:opacity-90'
                }`}
              >
                <div className="relative h-20 w-full overflow-hidden">
                  <img src={preset.src} alt={preset.label} className="h-full w-full object-cover" />
                  {active && (
                    <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--os-accent)] text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <div className="px-2 py-1.5 text-[11px] font-medium truncate">{preset.label}</div>
              </button>
            );
          })}
        </div>

        {/* Blur Slider */}
        <div className="pt-2 border-t border-[var(--os-divider)] space-y-1.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium">Desenfoque del fondo de escritorio</span>
            <span className="tabular-nums text-[var(--os-text-secondary)]">
              {appearance.wallpaperBlur === 0 ? 'Nítido (0 px)' : `${appearance.wallpaperBlur} px`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={24}
            step={1}
            value={appearance.wallpaperBlur}
            onChange={(e) => onUpdate({ ...appearance, wallpaperBlur: Number(e.target.value) })}
            className="os-range w-full"
          />
        </div>
      </div>

      {/* Desktop & Dock Behavior (macOS Grouped Settings List) */}
      <div className="os-group divide-y divide-[var(--os-divider)]">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <div className="text-[13px] font-medium">Widgets discretos en el escritorio</div>
            <div className="text-[11.5px] text-[var(--os-text-secondary)]">
              Desactivado por defecto para mantener el escritorio 100% limpio y despejado.
            </div>
          </div>
          <button
            id="toggle-desktop-widgets"
            type="button"
            onClick={() =>
              onUpdate({ ...appearance, showDesktopWidgets: !appearance.showDesktopWidgets })
            }
            className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors ${
              appearance.showDesktopWidgets ? 'bg-[var(--os-accent)]' : 'bg-[var(--os-control-hover)]'
            }`}
          >
            <span
              className={`block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                appearance.showDesktopWidgets ? 'translate-x-[20px]' : 'translate-x-[2px]'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <div className="text-[13px] font-medium">Ampliación suave del Dock</div>
            <div className="text-[11.5px] text-[var(--os-text-secondary)]">
              Agranda suavemente los iconos del Dock al pasar el puntero (estilo macOS).
            </div>
          </div>
          <button
            id="toggle-dock-magnification"
            type="button"
            onClick={() =>
              onUpdate({ ...appearance, dockMagnification: !appearance.dockMagnification })
            }
            className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors ${
              appearance.dockMagnification ? 'bg-[var(--os-accent)]' : 'bg-[var(--os-control-hover)]'
            }`}
          >
            <span
              className={`block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                appearance.dockMagnification ? 'translate-x-[20px]' : 'translate-x-[2px]'
              }`}
            />
          </button>
        </div>

        {onUpdateDesktopSettings && (
          <>
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <div className="text-[13px] font-medium">Sincronizar Escritorio real de Windows</div>
                <div className="text-[11.5px] text-[var(--os-text-secondary)]">
                  Muestra también los archivos y accesos directos de tu carpeta Desktop de Windows.
                </div>
              </div>
              <button
                id="toggle-sync-win-desktop"
                type="button"
                onClick={() => onUpdateDesktopSettings(!syncWindowsDesktop, singleClickOpen)}
                className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors ${
                  syncWindowsDesktop ? 'bg-[var(--os-accent)]' : 'bg-[var(--os-control-hover)]'
                }`}
              >
                <span
                  className={`block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                    syncWindowsDesktop ? 'translate-x-[20px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <div className="text-[13px] font-medium">Abrir iconos del escritorio con un solo clic</div>
                <div className="text-[11.5px] text-[var(--os-text-secondary)]">
                  Desactivado usa doble clic clásico estilo Windows y macOS.
                </div>
              </div>
              <button
                id="toggle-single-click-desktop"
                type="button"
                onClick={() => onUpdateDesktopSettings(syncWindowsDesktop, !singleClickOpen)}
                className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors ${
                  singleClickOpen ? 'bg-[var(--os-accent)]' : 'bg-[var(--os-control-hover)]'
                }`}
              >
                <span
                  className={`block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                    singleClickOpen ? 'translate-x-[20px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
