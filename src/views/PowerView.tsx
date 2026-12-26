import React, { useEffect, useState } from 'react';
import {
  Battery,
  Check,
  Flame,
  Plug,
  Save,
  Thermometer,
  Wind,
  Zap,
} from 'lucide-react';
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
      <div className="fluent-card rounded-2xl p-8 text-center text-[13px] text-[#717784]">
        Leyendo sensores de energía y batería...
      </div>
    );
  }

  const simMode = isSimulationMode();

  const renderProfileCard = (
    draft: PowerProfileConfig,
    onChange: (next: PowerProfileConfig) => void,
    kind: 'ac' | 'battery',
  ) => {
    const isActive = powerState.activeProfileId === draft.id;
    const isAcCard = kind === 'ac';

    return (
      <div className="fluent-card flex flex-col justify-between rounded-2xl p-5 space-y-4">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg bg-white/[0.06] p-2">
                {isAcCard ? (
                  <Flame className="h-4 w-4 text-[#60cdff]" />
                ) : (
                  <Wind className="h-4 w-4 text-[#4cc38a]" />
                )}
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-[#f3f4f6]">{draft.name}</h2>
                <p className="text-[11.5px] text-[#8c92a0]">
                  {isAcCard ? 'Al conectar el cargador (AC)' : 'Al usar batería (DC)'}
                </p>
              </div>
            </div>

            {isActive && (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#4cc38a]/15 px-2 py-0.5 text-[11px] font-medium text-[#4cc38a]">
                <Check className="h-3 w-3" />
                Activo
              </span>
            )}
          </div>

          <p className="text-[12px] leading-relaxed text-[#a1a7b3]">{draft.description}</p>

          {/* Windows Plan Selector */}
          <div className="space-y-1">
            <label className="block text-[11.5px] font-medium text-[#d1d5db]">
              Plan de energía de Windows
            </label>
            <select
              value={draft.windowsPlanGuid}
              onChange={(e) => {
                onChange({ ...draft, windowsPlanGuid: e.target.value });
                setDirty(true);
              }}
              className="fluent-input w-full rounded-lg px-3 py-2 text-[12.5px]"
            >
              {PLAN_OPTIONS.map((p) => (
                <option key={p.guid} value={p.guid}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* CPU Max State Slider */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-[#d1d5db]">Estado máximo de CPU (PROCTHROTTLEMAX)</span>
              <span className="font-semibold tabular-nums text-[#60cdff]">{draft.maxCpuPercent}%</span>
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
              className="fluent-slider w-full"
            />
            <div className="flex justify-between text-[10.5px] text-[#717784]">
              <span>40% (Ultra frío)</span>
              <span>75% (Silencioso)</span>
              <span>100% (Máximo)</span>
            </div>
          </div>

          {/* Turbo Boost Toggle */}
          <label className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 py-2.5 cursor-pointer border border-white/[0.05]">
            <div>
              <div className="text-[12.5px] font-medium text-[#e5e7eb]">Turbo Boost del procesador</div>
              <div className="text-[11px] text-[#717784]">
                Desactivarlo en batería baja 10–20 °C y silencia los ventiladores.
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.turboBoostEnabled}
              onChange={(e) => {
                onChange({ ...draft, turboBoostEnabled: e.target.checked });
                setDirty(true);
              }}
              className="h-4 w-4 accent-[#60cdff]"
            />
          </label>

          {/* Trim RAM on Switch */}
          <label className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 py-2.5 cursor-pointer border border-white/[0.05]">
            <div>
              <div className="text-[12.5px] font-medium text-[#e5e7eb]">Recortar RAM al cambiar a este perfil</div>
              <div className="text-[11px] text-[#717784]">Libera memoria en segundo plano al transicionar.</div>
            </div>
            <input
              type="checkbox"
              checked={draft.trimRamOnSwitch}
              onChange={(e) => {
                onChange({ ...draft, trimRamOnSwitch: e.target.checked });
                setDirty(true);
              }}
              className="h-4 w-4 accent-[#60cdff]"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => onActivateProfile(draft.id)}
          disabled={isActive && !powerState.overrideActive}
          className="fluent-btn-secondary w-full rounded-lg px-3 py-2 text-[12px] font-medium disabled:opacity-45"
        >
          {isActive && !powerState.overrideActive ? 'Perfil actualmente en uso' : 'Activar este perfil ahora'}
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#f3f4f6]">
            Energía y Control Térmico
          </h1>
          <p className="mt-0.5 text-[13px] text-[#a1a7b3]">
            Máximo rendimiento cuando tu laptop está enchufada; menos calor, menos ruido y mayor autonomía al desconectarla.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {simMode && (
            <button
              id="btn-simulate-charger"
              type="button"
              onClick={onSimulateChargerToggle}
              className="fluent-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-[12px] font-medium"
            >
              {powerState.battery.isAcOnline ? <Battery className="h-4 w-4 text-[#f0b443]" /> : <Plug className="h-4 w-4 text-[#4cc38a]" />}
              <span>{powerState.battery.isAcOnline ? 'Simular desconexión' : 'Simular cargador AC'}</span>
            </button>
          )}
          <button
            id="btn-save-power-config"
            type="button"
            disabled={saving || !dirty}
            onClick={() => onSaveConfig(autoSwitch, acDraft, batDraft)}
            className="fluent-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-[12.5px] font-semibold disabled:opacity-45"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Aplicando...' : 'Guardar perfiles'}</span>
          </button>
        </div>
      </div>

      {/* Live Status Strip */}
      <div className="fluent-card grid grid-cols-1 gap-4 rounded-2xl p-5 sm:grid-cols-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white/[0.06] p-2.5">
            {powerState.battery.isAcOnline ? (
              <Plug className="h-5 w-5 text-[#4cc38a]" />
            ) : (
              <Battery className="h-5 w-5 text-[#f0b443]" />
            )}
          </div>
          <div>
            <div className="text-[11.5px] text-[#a1a7b3]">Alimentación actual</div>
            <div className="text-[15px] font-semibold text-[#f3f4f6] tabular-nums">
              {powerState.battery.isAcOnline ? 'Enchufada (AC)' : 'En batería (DC)'} · {powerState.battery.percent}%
            </div>
            <div className="text-[11px] text-[#717784]">
              {powerState.battery.isAcOnline
                ? powerState.battery.isCharging
                  ? 'Cargando batería'
                  : 'Corriente directa'
                : formatMinutesRemaining(powerState.battery.remainingMinutes)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white/[0.06] p-2.5">
            <Thermometer className="h-5 w-5 text-[#60cdff]" />
          </div>
          <div>
            <div className="text-[11.5px] text-[#a1a7b3]">Comportamiento térmico</div>
            <div className="text-[14px] font-semibold text-[#f3f4f6]">
              {powerState.estimatedTempProfile}
            </div>
            <div className="text-[11px] text-[#717784]">
              Plan Windows: {powerState.currentWindowsPlan}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 sm:border-l sm:border-white/[0.07] sm:pl-4">
          <div>
            <div className="text-[12.5px] font-medium text-[#f3f4f6]">Cambio automático AC/Batería</div>
            <div className="text-[11px] text-[#717784]">Detecta el cargador cada 3 s</div>
          </div>
          <button
            id="toggle-auto-power-switch"
            type="button"
            onClick={() => {
              setAutoSwitch((v) => !v);
              setDirty(true);
            }}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
              autoSwitch ? 'bg-[#0078d4]' : 'bg-white/[0.14]'
            }`}
          >
            <span
              className={`block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                autoSwitch ? 'translate-x-[18px]' : 'translate-x-[3px]'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Active Per-App Override Banner */}
      {powerState.overrideActive && (
        <div className="fluent-card flex items-center justify-between gap-3 rounded-xl px-4 py-3">
          <div className="flex items-center gap-2 text-[12.5px] text-[#f3f4f6]">
            <Zap className="h-4 w-4 text-[#f0b443]" />
            <span>
              Sobrescritura activa por aplicación: <strong>{powerState.overrideActive}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={onClearOverride}
            className="fluent-btn-secondary rounded-lg px-3 py-1.5 text-[11.5px] font-medium"
          >
            Volver al modo automático
          </button>
        </div>
      )}

      {/* Editable AC vs Battery Profiles */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {renderProfileCard(acDraft, setAcDraft, 'ac')}
        {renderProfileCard(batDraft, setBatDraft, 'battery')}
      </div>
    </div>
  );
};
