import React from 'react';
import { ShieldAlert } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  extraCheckboxLabel?: string;
  extraCheckboxChecked?: boolean;
  onExtraCheckboxChange?: (checked: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  danger = false,
  extraCheckboxLabel,
  extraCheckboxChecked,
  onExtraCheckboxChange,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4">
      <div className="os-popover animate-os-pop w-full max-w-md rounded-2xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-[var(--os-control-bg)] p-2">
            <ShieldAlert
              className={`h-5 w-5 ${danger ? 'text-[var(--os-danger)]' : 'text-[var(--os-accent)]'}`}
            />
          </div>
          <div className="space-y-1">
            <h3 className="text-[15px] font-semibold leading-snug">{title}</h3>
            <p className="text-[12.5px] leading-relaxed text-[var(--os-text-secondary)]">
              {description}
            </p>
          </div>
        </div>

        {extraCheckboxLabel && onExtraCheckboxChange && (
          <label className="flex items-center gap-2.5 rounded-xl bg-[var(--os-control-bg)] px-3 py-2.5 text-[12px] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(extraCheckboxChecked)}
              onChange={(e) => onExtraCheckboxChange(e.target.checked)}
              className="h-4 w-4 accent-[var(--os-accent)] rounded"
            />
            <span>{extraCheckboxLabel}</span>
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="os-btn-secondary rounded-xl px-3.5 py-2 text-[12.5px] font-medium"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-[12.5px] font-semibold transition-colors ${
              danger
                ? 'bg-[var(--os-danger)] text-white hover:opacity-90'
                : 'os-btn-primary'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
