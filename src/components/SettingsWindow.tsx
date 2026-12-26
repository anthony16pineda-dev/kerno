import React from 'react';
import { Cpu, HardDrive, Palette, ShieldCheck, X, Zap } from 'lucide-react';
import type { SettingsSection } from '../types/kerno';

interface SettingsWindowProps {
  open: boolean;
  activeSection: SettingsSection;
  onSelectSection: (section: SettingsSection) => void;
  onClose: () => void;
  children: React.ReactNode;
}

const SECTIONS: Array<{
  id: SettingsSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeBg: string;
}> = [
  { id: 'ram', label: 'Memoria RAM', icon: Cpu, badgeBg: 'bg-[#0a84ff]' },
  { id: 'storage', label: 'Almacenamiento', icon: HardDrive, badgeBg: 'bg-[#ff9f0a]' },
  { id: 'power', label: 'Energía y Térmico', icon: Zap, badgeBg: 'bg-[#30d158]' },
  { id: 'appearance', label: 'Apariencia y Fondo', icon: Palette, badgeBg: 'bg-[#06b6d4]' },
  { id: 'security', label: 'Seguridad y Sistema', icon: ShieldCheck, badgeBg: 'bg-[#64748b]' },
];

export const SettingsWindow: React.FC<SettingsWindowProps> = ({
  open,
  activeSection,
  onSelectSection,
  onClose,
  children,
}) => {
  if (!open) return null;

  const activeMeta = SECTIONS.find((s) => s.id === activeSection) ?? SECTIONS[0];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 top-8 bottom-20 z-30 flex items-center justify-center p-4"
    >
      <section
        id="window-settings"
        aria-label="Ajustes del Sistema y Optimizador"
        className="os-window animate-os-pop flex h-[min(680px,100%)] w-[min(1060px,96vw)] overflow-hidden rounded-[20px]"
      >
        {/* Left Translucent macOS System Settings Sidebar */}
        <aside className="os-window-sidebar flex w-[228px] shrink-0 flex-col select-none">
          {/* Traffic-light Window Controls */}
          <div className="flex h-12 items-center gap-2 px-4">
            <button
              id="btn-close-settings-window"
              type="button"
              onClick={onClose}
              className="group flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#ff5f57] shadow-inner transition-transform hover:scale-105"
              title="Cerrar ventana (Esc)"
              aria-label="Cerrar ventana"
            >
              <X className="h-2.5 w-2.5 text-black/65 opacity-0 group-hover:opacity-100" />
            </button>
            <span className="h-3.5 w-3.5 rounded-full bg-[#febc2e]/75" />
            <span className="h-3.5 w-3.5 rounded-full bg-[#28c840]/75" />
          </div>

          <div className="px-4 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--os-text-muted)]">
            Optimizador
          </div>

          <nav className="flex-1 space-y-0.5 px-2.5">
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const active = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  id={`settings-nav-${sec.id}`}
                  type="button"
                  onClick={() => onSelectSection(sec.id)}
                  className={`flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--os-accent)] text-white shadow-sm'
                      : 'text-[var(--os-text)] hover:bg-[var(--os-control-bg)]'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] text-white shadow-sm ${
                      active ? 'bg-white/20' : sec.badgeBg
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate">{sec.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-[var(--os-divider)] px-4 py-3 text-[11px] text-[var(--os-text-muted)]">
            Pulsa <span className="font-mono-code text-[var(--os-text-secondary)]">Esc</span> para volver al escritorio
          </div>
        </aside>

        {/* Right Native-Styled Settings Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--os-divider)] px-6 select-none">
            <h1 className="text-[14px] font-semibold tracking-tight">{activeMeta.label}</h1>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[var(--os-text-secondary)] hover:bg-[var(--os-control-bg)] hover:text-[var(--os-text)]"
              title="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        </div>
      </section>
    </div>
  );
};
