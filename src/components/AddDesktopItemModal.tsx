import React, { useMemo, useState } from 'react';
import { FilePlus2, FolderPlus, LayoutGrid, Search, X } from 'lucide-react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '../services/api';
import type { AppEntry, DesktopItemKind } from '../types/kerno';
import { AppSquircleIcon } from './AppSquircleIcon';

interface AddDesktopItemModalProps {
  open: boolean;
  apps: AppEntry[];
  onClose: () => void;
  onAdd: (
    targetPath: string,
    opts?: { label?: string | null; kind?: DesktopItemKind | null; appId?: string | null },
  ) => Promise<void>;
}

type ModalTab = 'apps' | 'file' | 'folder';

export const AddDesktopItemModal: React.FC<AddDesktopItemModalProps> = ({
  open,
  apps,
  onClose,
  onAdd,
}) => {
  const [tab, setTab] = useState<ModalTab>('apps');
  const [query, setQuery] = useState('');
  const [manualPath, setManualPath] = useState('');
  const [manualLabel, setManualLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps.slice(0, 30);
    return apps.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 30);
  }, [apps, query]);

  if (!open) return null;

  const handleBrowseFile = async () => {
    if (!isTauriRuntime()) {
      setManualPath('C:\\Users\\Usuario\\Documents\\Informe_Proyecto_2026.pdf');
      setManualLabel('Informe_Proyecto_2026.pdf');
      return;
    }
    try {
      const picked = await openDialog({
        multiple: false,
        filters: [
          {
            name: 'Documentos, imágenes y programas',
            extensions: [
              'pdf',
              'doc',
              'docx',
              'xls',
              'xlsx',
              'ppt',
              'pptx',
              'txt',
              'md',
              'png',
              'jpg',
              'jpeg',
              'webp',
              'exe',
              'lnk',
              'zip',
            ],
          },
        ],
      });
      if (typeof picked === 'string') {
        setManualPath(picked);
        const base = picked.split(/[\\/]/).pop() ?? '';
        if (base) setManualLabel(base);
      }
    } catch {
      // canceled
    }
  };

  const handleBrowseFolder = async () => {
    if (!isTauriRuntime()) {
      setManualPath('C:\\Users\\Usuario\\Documents\\Proyectos');
      setManualLabel('Proyectos');
      return;
    }
    try {
      const picked = await openDialog({ directory: true, multiple: false });
      if (typeof picked === 'string') {
        setManualPath(picked);
        const base = picked.split(/[\\/]/).filter(Boolean).pop() ?? picked;
        if (base) setManualLabel(base);
      }
    } catch {
      // canceled
    }
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualPath.trim()) return;
    setBusy(true);
    try {
      await onAdd(manualPath.trim(), {
        label: manualLabel.trim() || null,
        kind: tab === 'folder' ? 'folder' : 'file',
      });
      setManualPath('');
      setManualLabel('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4">
      <div className="os-popover animate-os-pop w-full max-w-xl rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--os-divider)] pb-3">
          <div>
            <h3 className="text-[15px] font-semibold">Agregar al escritorio de Kerno</h3>
            <p className="text-[12px] text-[var(--os-text-secondary)]">
              Fija apps, documentos o carpetas de acceso rápido sin mover tus archivos originales.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--os-text-secondary)] hover:bg-[var(--os-control-bg)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--os-control-bg)] p-1 text-[12px]">
          {([
            { id: 'apps', label: 'Aplicaciones', icon: LayoutGrid },
            { id: 'file', label: 'Documento / Archivo', icon: FilePlus2 },
            { id: 'folder', label: 'Carpeta', icon: FolderPlus },
          ] as const).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setManualPath('');
                  setManualLabel('');
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition-colors ${
                  active
                    ? 'bg-[var(--os-accent)] text-white shadow-sm'
                    : 'text-[var(--os-text-secondary)] hover:text-[var(--os-text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'apps' ? (
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--os-text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar en el catálogo instalado..."
                className="os-input w-full rounded-xl pl-9 pr-3 py-2 text-[12.5px]"
              />
            </div>
            <div className="max-h-64 grid grid-cols-2 gap-1.5 overflow-y-auto pr-1">
              {filteredApps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onAdd(app.executable, {
                        label: app.name,
                        kind: 'app',
                        appId: app.id,
                      });
                      onClose();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="flex items-center gap-2.5 rounded-xl bg-[var(--os-control-bg)]/70 p-2 text-left hover:bg-[var(--os-control-hover)] transition-colors"
                >
                  <AppSquircleIcon
                    name={app.name}
                    category={app.category}
                    source={app.source}
                    iconDataUrl={app.iconDataUrl}
                    size={32}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-medium">{app.name}</div>
                    <div className="truncate text-[10px] text-[var(--os-text-muted)]">{app.category}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitManual} className="space-y-3">
            <div>
              <label className="block text-[12px] font-medium mb-1">
                {tab === 'folder' ? 'Ruta de la carpeta' : 'Ruta del archivo o documento'}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={manualPath}
                  onChange={(e) => setManualPath(e.target.value)}
                  placeholder={
                    tab === 'folder'
                      ? 'C:\\Users\\Usuario\\Documents\\Proyectos'
                      : 'C:\\Users\\Usuario\\Documents\\archivo.pdf'
                  }
                  className="os-input flex-1 rounded-xl px-3 py-2 text-[12px] font-mono-code"
                />
                <button
                  type="button"
                  onClick={tab === 'folder' ? handleBrowseFolder : handleBrowseFile}
                  className="os-btn-secondary rounded-xl px-3 py-2 text-[12px] font-medium"
                >
                  Explorar...
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium mb-1">Etiqueta en el escritorio (opcional)</label>
              <input
                type="text"
                value={manualLabel}
                onChange={(e) => setManualLabel(e.target.value)}
                placeholder="Nombre visible"
                className="os-input w-full rounded-xl px-3 py-2 text-[12.5px]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="os-btn-secondary rounded-xl px-3.5 py-2 text-[12px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy || !manualPath.trim()}
                className="os-btn-primary rounded-xl px-4 py-2 text-[12px] font-semibold disabled:opacity-50"
              >
                {busy ? 'Fijando...' : 'Fijar en escritorio'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
