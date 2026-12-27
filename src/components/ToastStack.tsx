import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { ToastMessage } from '../types/kerno';

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

/** macOS Notification Center style top-right glass banners */
export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed left-1/2 -translate-x-1/2 bottom-24 z-[90] flex w-96 max-w-[calc(100vw-2rem)] flex-col-reverse gap-2 pointer-events-none">
      {toasts.map((t) => {
        const Icon =
          t.tone === 'success'
            ? CheckCircle2
            : t.tone === 'warning'
              ? AlertTriangle
              : t.tone === 'danger'
                ? XCircle
                : Info;
        const iconColor =
          t.tone === 'success'
            ? 'text-[var(--os-success)]'
            : t.tone === 'warning'
              ? 'text-[var(--os-warning)]'
              : t.tone === 'danger'
                ? 'text-[var(--os-danger)]'
                : 'text-[var(--os-accent)]';

        return (
          <div
            key={t.id}
            className="os-popover animate-os-pop pointer-events-auto flex items-start gap-2.5 rounded-2xl px-3.5 py-3"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-semibold leading-tight">{t.title}</div>
              {t.description && (
                <div className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--os-text-secondary)]">
                  {t.description}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="rounded-md p-0.5 text-[var(--os-text-muted)] hover:bg-[var(--os-control-bg)] hover:text-[var(--os-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
