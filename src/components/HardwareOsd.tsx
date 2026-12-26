import React from 'react';
import { Sun, Volume2, VolumeX } from 'lucide-react';
import type { HardwareOsdEvent } from '../types/kerno';

interface HardwareOsdProps {
  event: HardwareOsdEvent | null;
}

/** Floating macOS / Windows 11 Liquid Glass HUD shown when pressing hardware Volume or Brightness Fn keys */
export const HardwareOsd: React.FC<HardwareOsdProps> = ({ event }) => {
  if (!event) return null;

  const isVolume = event.kind === 'volume';
  const effectiveValue = isVolume && event.muted ? 0 : event.value;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center select-none">
      <div className="os-popover animate-os-pop flex items-center gap-3 rounded-full px-4 py-2.5 shadow-2xl">
        <span className="flex h-6 w-6 items-center justify-center text-[var(--os-text)]">
          {isVolume ? (
            effectiveValue === 0 ? (
              <VolumeX className="h-4 w-4 text-[var(--os-text-secondary)]" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )
          ) : (
            <Sun className="h-4 w-4 text-[var(--os-warning)]" />
          )}
        </span>

        <div className="h-1.5 w-36 overflow-hidden rounded-full bg-[var(--os-slider-track)]">
          <div
            className="h-full rounded-full bg-[var(--os-text)] transition-all duration-100"
            style={{ width: `${Math.max(0, Math.min(100, effectiveValue))}%` }}
          />
        </div>

        <span className="w-9 text-right text-[12px] font-semibold tabular-nums">
          {isVolume && event.muted ? 'Mute' : `${effectiveValue}%`}
        </span>
      </div>
    </div>
  );
};
