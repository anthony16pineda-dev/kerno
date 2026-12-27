import React, { useEffect, useState } from 'react';
import {
  AppWindow,
  Clapperboard,
  Code2,
  Compass,
  Gamepad2,
  MessageSquare,
  Terminal,
  Video,
} from 'lucide-react';
import type { AppSource } from '../types/kerno';

interface AppSquircleIconProps {
  name: string;
  category?: string;
  source?: AppSource;
  iconDataUrl?: string | null;
  size?: number;
  className?: string;
}

interface StylePreset {
  bg: string;
  glyph: 'code' | 'terminal' | 'game' | 'browser' | 'chat' | 'video' | 'creative' | 'app';
  label?: string;
}

function pickPreset(name: string, category?: string, source?: AppSource): StylePreset {
  const n = name.toLowerCase();
  if (n.includes('visual studio') || n.includes('code')) {
    return { bg: 'linear-gradient(145deg, #1e96fc 0%, #0062c4 100%)', glyph: 'code' };
  }
  if (n.includes('terminal') || n.includes('powershell') || n.includes('cmd')) {
    return { bg: 'linear-gradient(145deg, #2b303a 0%, #15181e 100%)', glyph: 'terminal' };
  }
  if (n.includes('cyberpunk')) {
    return { bg: 'linear-gradient(145deg, #f5c518 0%, #c98a00 100%)', glyph: 'game', label: 'CP' };
  }
  if (n.includes('elden')) {
    return { bg: 'linear-gradient(145deg, #8c6d3f 0%, #3d2e18 100%)', glyph: 'game', label: 'ER' };
  }
  if (n.includes('forza')) {
    return { bg: 'linear-gradient(145deg, #e0485a 0%, #8f1d32 100%)', glyph: 'game', label: 'FH5' };
  }
  if (n.includes('witcher')) {
    return { bg: 'linear-gradient(145deg, #4b5563 0%, #1f242b 100%)', glyph: 'game', label: 'W3' };
  }
  if (n.includes('fortnite')) {
    return { bg: 'linear-gradient(145deg, #0095ff 0%, #0054b8 100%)', glyph: 'game', label: 'FN' };
  }
  if (n.includes('davinci')) {
    return { bg: 'linear-gradient(145deg, #1d3557 0%, #0b1629 100%)', glyph: 'creative' };
  }
  if (n.includes('blender')) {
    return { bg: 'linear-gradient(145deg, #f97316 0%, #c2410c 100%)', glyph: 'creative' };
  }
  if (n.includes('obs')) {
    return { bg: 'linear-gradient(145deg, #333844 0%, #16181f 100%)', glyph: 'video' };
  }
  if (n.includes('edge') || n.includes('chrome') || n.includes('brave') || n.includes('firefox')) {
    return { bg: 'linear-gradient(145deg, #22c1dc 0%, #0078d4 100%)', glyph: 'browser' };
  }
  if (n.includes('discord') || n.includes('telegram') || n.includes('whatsapp') || n.includes('slack')) {
    return { bg: 'linear-gradient(145deg, #3b82f6 0%, #1d4ed8 100%)', glyph: 'chat' };
  }
  if (source === 'steam' || source === 'epic' || source === 'gog' || source === 'xbox' || category === 'Juegos') {
    return { bg: 'linear-gradient(145deg, #2563eb 0%, #1e3a8a 100%)', glyph: 'game' };
  }
  if (category === 'Desarrollo') {
    return { bg: 'linear-gradient(145deg, #0ea5e9 0%, #0369a1 100%)', glyph: 'code' };
  }
  if (category === 'Creatividad y Media') {
    return { bg: 'linear-gradient(145deg, #f59e0b 0%, #b45309 100%)', glyph: 'creative' };
  }
  if (category === 'Navegación y Chat') {
    return { bg: 'linear-gradient(145deg, #06b6d4 0%, #0e7490 100%)', glyph: 'browser' };
  }
  return { bg: 'linear-gradient(145deg, #475569 0%, #1e293b 100%)', glyph: 'app' };
}

export const AppSquircleIcon: React.FC<AppSquircleIconProps> = ({
  name,
  category,
  source,
  iconDataUrl,
  size = 56,
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [iconDataUrl]);

  const radius = Math.round(size * 0.235);

  if (iconDataUrl && !imgError) {
    return (
      <div
        style={{ width: size, height: size, borderRadius: radius }}
        className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-white/10 backdrop-blur-md shadow-[0_8px_20px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.22)] ${className}`}
      >
        <img
          src={iconDataUrl}
          alt={name}
          draggable={false}
          onError={() => setImgError(true)}
          className="h-[82%] w-[82%] object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.25)]"
        />
      </div>
    );
  }

  const preset = pickPreset(name, category, source);
  const iconSize = Math.round(size * 0.46);

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: preset.bg,
      }}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden shadow-[0_10px_22px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.34)] ${className}`}
    >
      {/* Subtle macOS top glass sheen */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2"
        style={{
          background: 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 100%)',
        }}
      />
      {preset.label ? (
        <span
          style={{ fontSize: Math.round(size * 0.29) }}
          className="relative font-bold tracking-tight text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)] select-none"
        >
          {preset.label}
        </span>
      ) : (
        <span className="relative text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.3)]">
          {preset.glyph === 'code' && <Code2 style={{ width: iconSize, height: iconSize }} />}
          {preset.glyph === 'terminal' && <Terminal style={{ width: iconSize, height: iconSize }} />}
          {preset.glyph === 'game' && <Gamepad2 style={{ width: iconSize, height: iconSize }} />}
          {preset.glyph === 'browser' && <Compass style={{ width: iconSize, height: iconSize }} />}
          {preset.glyph === 'chat' && <MessageSquare style={{ width: iconSize, height: iconSize }} />}
          {preset.glyph === 'video' && <Video style={{ width: iconSize, height: iconSize }} />}
          {preset.glyph === 'creative' && <Clapperboard style={{ width: iconSize, height: iconSize }} />}
          {preset.glyph === 'app' && <AppWindow style={{ width: iconSize, height: iconSize }} />}
        </span>
      )}
    </div>
  );
};
