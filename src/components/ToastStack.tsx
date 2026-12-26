import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { ToastMessage } from '../types/kerno';

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2 pointer-events-none">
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
            ? 'text-[#4cc38a]'
            : t.tone === 'warning'
              ? 'text-[#f0b443]'
              : t.tone === 'danger'
                ? 'text-[#f06a78]'
                : 'text-[#60cdff]';

        return (
          <div
            key={t.id}
            className="fluent-popover pointer-events-auto flex items-start gap-2.5 rounded-xl px-3.5 py-3"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-semibold text-[#f3f4f6]">{t.title}</div>
              {t.description && (
                <div className="mt-0.5 text-[11.5px] leading-relaxed text-[#a1a7b3]">
                  {t.description}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="rounded p-0.5 text-[#717784] hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
