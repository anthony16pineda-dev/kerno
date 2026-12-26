import React, { useEffect, useState } from 'react';
import { Battery, Check, Flame, Plug, Save, Thermometer, Wind, Zap } from 'lucide-react';
import { isSimulationMode } from '../services/api';
import type { PowerProfileConfig, PowerState } from '../types/kerno';
import { formatMinutesRemaining } from '../utils/format';

interface PowerViewProps {
  powerState: PowerState | null;
  saving: boolean;
  onSaveConfig: (
    autoSwitch: boolean,
    acProfile: PowerProfileConfig,
    batteryProfile: PowerProfileConfig,
  ) => void;
  onActivateProfile: (profileId: string) => void;
  onClearOverride: () => void;
  onSimulateChargerToggle: () => void;
}

const PLAN_OPTIONS = [
  { guid: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', label: 'Alto rendimiento' },
  { guid: '381b4222-f694-41f0-9685-ff5bb260df2e', label: 'Equilibrado' },
  { guid: 'a1841308-3541-4fab-bc81-f71556f20b4a', label: 'Economizador' },
];

export const PowerView: React.FC<PowerViewProps> = ({
  powerState,
  saving,
  onSaveConfig,
  onActivateProfile,
  onClearOverride,
  onSimulateChargerToggle,
}) => {
  const [autoSwitch, setAutoSwitch] = useState(true);
  const [acDraft, setAcDraft] = useState<PowerProfileConfig | null>(null);
  const [batDraft, setBatDraft] = useState<PowerProfileConfig | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!powerState) return;
    setAutoSwitch(powerState.autoSwitchEnabled);
    setAcDraft({ ...powerState.acProfile });
    setBatDraft({ ...powerState.batteryProfile });
    setDirty(false);
  }, [powerState]);

  if (!powerState || !acDraft || !batDraft) {
    return (
      <div className="os-group p-8 text-center text-[13px] text-[var(--os-text-muted)]">
        Leyendo sensores de energía...
      </div>
    );
  }

  const renderProfileCard = (
    draft: PowerProfileConfig,
    onChange: (next: PowerProfileConfig) => void,
    kind: 'ac' | 'battery',
  ) => {
    const isActive = powerState.activeProfileId === draft.id;
    const isAcCard = kind === 'ac';

    return (
      <div className="os-group flex flex-col justify-between p-4 space-y-3.5">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-lg text-white ${
                  isAcCard ? 'bg-[var(--os-accent)]' : 'bg-[var(--os-success)]'
                }`}
              >
                {isAcCard ? <Flame className="h-4 w-4" /> : <Wind className="h-4 w-4" />}
              </div>
              <div>
                <div className="text-[13.5px] font-semibold leading-tight">{draft.name}</div>
                <div className="text-[11px] text-[var(--os-text-secondary)]">
                  {isAcCard ? 'Cargador conectado (AC)' : 'En batería (DC)'}
                </div>
              </div>
            </div>

            {isActive && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--os-success)]/15 px-2 py-0.5 text-[10.5px] font-semibold text-[var(--os-success)]">
                <Check className="h-3 w-3" />
                Activo
              </span>
            )}
          </div>

          <div className="space-y-1">
            <label className="block text-[11.5px] font-medium text-[var(--os-text-secondary)]">
              Plan de energía de Windows
            </label>
            <select
              value={draft.windowsPlanGuid}
              onChange={(e) => {
                onChange({ ...draft, windowsPlanGuid: e.target.value });
                setDirty(true);
              }}
              className="os-input w-full rounded-lg px-3 py-1.5 text-[12.5px]"
            >
              {PLAN_OPTIONS.map((p) => (
                <option key={p.guid} value={p.guid}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <span>Estado máximo de CPU</span>
              <span className="font-semibold tabular-nums text-[var(--os-accent)]">
                {draft.maxCpuPercent}%
              </span>
            </div>
            <input
              type="range"
              min={40}
              max={100}
              step={2}
              value={draft.maxCpuPercent}
              onChange={(e) => {
                onChange({ ...draft, maxCpuPercent: Number(e.target.value) });
                setDirty(true);
              }}
              className="os-range w-full"
            />
          </div>

          <div className="divide-y divide-[var(--os-divider)] rounded-xl border border-[var(--os-divider)] bg-[var(--os-control-bg)]">
            <label className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer">
              <div>
                <div className="text-[12px] font-medium">Turbo Boost del procesador</div>
                <div className="text-[10.5px] text-[var(--os-text-secondary)]">
                  Desactivarlo reduce calor y ruido en batería.
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.turboBoostEnabled}
                onChange={(e) => {
                  onChange({ ...draft, turboBoostEnabled: e.target.checked });
                  setDirty(true);
                }}
                className="h-4 w-4 accent-[var(--os-accent)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer">
              <div>
                <div className="text-[12px] font-medium">Recortar RAM al cambiar</div>
                <div className="text-[10.5px] text-[var(--os-text-secondary)]">
                  Libera memoria en segundo plano al transicionar.
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.trimRamOnSwitch}
                onChange={(e) => {
                  onChange({ ...draft, trimRamOnSwitch: e.target.checked });
                  setDirty(true);
                }}
                className="h-4 w-4 accent-[var(--os-accent)]"
              />
            </label>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onActivateProfile(draft.id)}
          disabled={isActive && !powerState.overrideActive}
          className="os-btn-secondary w-full rounded-lg px-3 py-1.5 text-[12px] font-medium disabled:opacity-45"
        >
          {isActive && !powerState.overrideActive ? 'En uso ahora' : 'Activar ahora'}
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-semibold tracking-tight">Energía y Control Térmico</h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--os-text-secondary)]">
            Máxima potencia enchufada y menor temperatura/ruido en batería con cambio automático.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isSimulationMode() && (
            <button
              id="btn-simulate-charger"
              type="button"
              onClick={onSimulateChargerToggle}
              className="os-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-medium"
            >
              {powerState.battery.isAcOnline ? (
                <Battery className="h-3.5 w-3.5 text-[var(--os-warning)]" />
              ) : (
                <Plug className="h-3.5 w-3.5 text-[var(--os-success)]" />
              )}
              <span>{powerState.battery.isAcOnline ? 'Simular batería' : 'Simular AC'}</span>
            </button>
          )}
          <button
            id="btn-save-power-config"
            type="button"
            disabled={saving || !dirty}
            onClick={() => onSaveConfig(autoSwitch, acDraft, batDraft)}
            className="os-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12.5px] font-semibold disabled:opacity-45"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Aplicando...' : 'Guardar'}</span>
          </button>
        </div>
      </div>

      {/* Live Status Grouped Row */}
      <div className="os-group grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
        <div className="flex items-center gap-3">
          {powerState.battery.isAcOnline ? (
            <Plug className="h-5 w-5 text-[var(--os-success)] shrink-0" />
          ) : (
            <Battery className="h-5 w-5 text-[var(--os-warning)] shrink-0" />
          )}
          <div>
            <div className="text-[11px] text-[var(--os-text-secondary)]">Fuente actual</div>
            <div className="text-[13.5px] font-semibold tabular-nums">
              {powerState.battery.isAcOnline ? 'Enchufada (AC)' : 'Batería (DC)'} · {powerState.battery.percent}%
            </div>
            <div className="text-[11px] text-[var(--os-text-muted)]">
              {powerState.battery.isAcOnline
                ? 'Corriente directa'
                : formatMinutesRemaining(powerState.battery.remainingMinutes)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Thermometer className="h-5 w-5 text-[var(--os-accent)] shrink-0" />
          <div>
            <div className="text-[11px] text-[var(--os-text-secondary)]">Perfil térmico</div>
            <div className="text-[13px] font-semibold">{powerState.estimatedTempProfile}</div>
            <div className="text-[11px] text-[var(--os-text-muted)]">
              Plan: {powerState.currentWindowsPlan}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 sm:border-l sm:border-[var(--os-divider)] sm:pl-4">
          <div>
            <div className="text-[12.5px] font-medium">Cambio automático</div>
            <div className="text-[11px] text-[var(--os-text-secondary)]">Al enchufar / desconectar</div>
          </div>
          <button
            id="toggle-auto-power-switch"
            type="button"
            onClick={() => {
              setAutoSwitch((v) => !v);
              setDirty(true);
            }}
            className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors ${
              autoSwitch ? 'bg-[var(--os-accent)]' : 'bg-[var(--os-control-hover)]'
            }`}
          >
            <span
              className={`block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                autoSwitch ? 'translate-x-[20px]' : 'translate-x-[2px]'
              }`}
            />
          </button>
        </div>
      </div>

      {powerState.overrideActive && (
        <div className="os-group flex items-center justify-between gap-3 px-4 py-2.5 text-[12.5px]">
          <span className="inline-flex items-center gap-2">
            <Zap className="h-4 w-4 text-[var(--os-warning)]" />
            Sobrescritura por app activa: <strong>{powerState.overrideActive}</strong>
          </span>
          <button
            type="button"
            onClick={onClearOverride}
            className="os-btn-secondary rounded-lg px-2.5 py-1 text-[11.5px] font-medium"
          >
            Volver a automático
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {renderProfileCard(acDraft, setAcDraft, 'ac')}
        {renderProfileCard(batDraft, setBatDraft, 'battery')}
      </div>
    </div>
  );
};
