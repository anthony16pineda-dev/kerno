import bloomDark from '../assets/wallpapers/bloom-dark.jpg';
import bloomLight from '../assets/wallpapers/bloom-light.jpg';
import wavesDark from '../assets/wallpapers/waves-dark.jpg';
import wavesLight from '../assets/wallpapers/waves-light.jpg';
import type { AppearanceConfig } from '../types/kerno';

export const WALLPAPER_URLS: Record<AppearanceConfig['wallpaperPreset'], string> = {
  'bloom-dark': bloomDark,
  'bloom-light': bloomLight,
  'waves-dark': wavesDark,
  'waves-light': wavesLight,
};

export const WALLPAPER_PRESETS: Array<{
  id: AppearanceConfig['wallpaperPreset'];
  label: string;
  src: string;
  suggestedTheme: 'dark' | 'light';
}> = [
  { id: 'bloom-dark', label: 'Bloom Oscuro', src: bloomDark, suggestedTheme: 'dark' },
  { id: 'bloom-light', label: 'Bloom Claro', src: bloomLight, suggestedTheme: 'light' },
  { id: 'waves-dark', label: 'Ondas Oscuro', src: wavesDark, suggestedTheme: 'dark' },
  { id: 'waves-light', label: 'Ondas Claro', src: wavesLight, suggestedTheme: 'light' },
];
