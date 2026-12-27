import React, { useEffect, useState } from 'react';
import {
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Info,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { isTauriRuntime } from '../services/api';
import type { DesktopItem, DesktopItemProperties, DesktopState } from '../types/kerno';
import { formatBytes } from '../utils/format';
import { AppSquircleIcon } from './AppSquircleIcon';

interface DesktopCanvasProps {
  state: DesktopState | null;
  onOpenItem: (item: DesktopItem) => void;
  onOpenLocation: (path: string) => void;
  onAddPaths: (paths: string[]) => void;
  onRemoveItem: (item: DesktopItem) => void;
  onRenameItem: (id: string, newLabel: string) => void;
  onReorderItems: (orderedIds: string[]) => void;
  onToggleSyncWindows: () => void;
  onRequestAddModal: () => void;
  onOpenExplorer: () => void;
  onOpenAppearance: () => void;
  onLoadProperties: (item: DesktopItem) => Promise<DesktopItemProperties>;
  onDismissOverlays: () => void;
}

export function DesktopFileIcon({
  item,
  size = 52,
}: {
  item: { label: string; kind: DesktopItem['kind']; iconDataUrl?: string | null; extension?: string | null };
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [item.iconDataUrl]);

  if (item.iconDataUrl && !failed) {
    return (
      <img
        src={item.iconDataUrl}
        alt={item.label}
        draggable={false}
        onError={() => setFailed(true)}
        style={{ width: size, height: size }}
        className="object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.42)]"
      />
    );
  }

  if (item.kind === 'app') {
    return <AppSquircleIcon name={item.label} size={size} />;
  }

  const radius = Math.round(size * 0.22);
  if (item.kind === 'folder') {
    return (
      <div
        style={{ width: size, height: size, borderRadius: radius }}
        className="flex items-center justify-center bg-gradient-to-br from-[#60cdff] to-[#0078d4] shadow-[0_8px_18px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.45)]"
      >
        <Folder style={{ width: size * 0.56, height: size * 0.56 }} className="fill-white/90 text-white" />
      </div>
    );
  }

  const ext = (item.extension ?? '').toLowerCase();
  let bg = 'linear-gradient(145deg, #64748b 0%, #334155 100%)';
  let Icon = FileText;
  if (ext === 'pdf') {
    bg = 'linear-gradient(145deg, #ef4444 0%, #991b1b 100%)';
  } else if (['doc', 'docx', 'rtf', 'odt'].includes(ext)) {
    bg = 'linear-gradient(145deg, #3b82f6 0%, #1e40af 100%)';
  } else if (['xls', 'xlsx', 'csv'].includes(ext)) {
    bg = 'linear-gradient(145deg, #22c55e 0%, #15803d 100%)';
    Icon = FileSpreadsheet;
  } else if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext)) {
    bg = 'linear-gradient(145deg, #a855f7 0%, #6b21a8 100%)';
    Icon = FileImage;
  } else if (['ts', 'tsx', 'js', 'rs', 'py', 'json', 'md', 'html', 'css'].includes(ext)) {
    bg = 'linear-gradient(145deg, #06b6d4 0%, #0e7490 100%)';
    Icon = FileCode2;
  }

  return (
    <div
      style={{ width: size, height: size, borderRadius: radius, background: bg }}
      className="relative flex flex-col items-center justify-center shadow-[0_8px_18px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.32)]"
    >
      <Icon style={{ width: size * 0.46, height: size * 0.46 }} className="text-white" />
      {ext && (
        <span className="absolute bottom-1 rounded bg-black/35 px-1 text-[8px] font-bold uppercase tracking-wider text-white">
          {ext.slice(0, 4)}
        </span>
      )}
    </div>
  );
}

export const DesktopCanvas: React.FC<DesktopCanvasProps> = ({
  state,
  onOpenItem,
  onOpenLocation,
  onAddPaths,
  onRemoveItem,
  onRenameItem,
  onReorderItems,
  onToggleSyncWindows,
  onRequestAddModal,
  onOpenExplorer,
  onOpenAppearance,
  onLoadProperties,
  onDismissOverlays,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [itemMenu, setItemMenu] = useState<{ x: number; y: number; item: DesktopItem } | null>(null);
  const [bgMenu, setBgMenu] = useState<{ x: number; y: number } | null>(null);
  const [renameTarget, setRenameTarget] = useState<{ id: string; label: string } | null>(null);
  const [propsModal, setPropsModal] = useState<DesktopItemProperties | null>(null);

  const items = state?.items ?? [];
  const singleClick = Boolean(state?.singleClickOpen);

  // Listen to native OS drag-drop events in Tauri v2
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | null = null;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (!active) return;
        const p = event.payload;
        if (p.type === 'enter' || p.type === 'over') {
          setDragOver(true);
        } else if (p.type === 'leave') {
          setDragOver(false);
        } else if (p.type === 'drop') {
          setDragOver(false);
          if (p.paths && p.paths.length > 0) {
            onAddPaths(p.paths);
          }
        }
      })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => {
        // Ignore if unsupported
      });
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [onAddPaths]);

  useEffect(() => {
    const closeAll = () => {
      setItemMenu(null);
      setBgMenu(null);
    };
    window.addEventListener('click', closeAll);
    return () => window.removeEventListener('click', closeAll);
  }, []);

  const handleOpenLocation = (item: DesktopItem) => {
    if (item.kind === 'folder') {
      onOpenLocation(item.targetPath);
      return;
    }
    const idx = Math.max(item.targetPath.lastIndexOf('\\'), item.targetPath.lastIndexOf('/'));
    if (idx > 0) {
      const parent = item.targetPath.slice(0, idx);
      onOpenLocation(parent.endsWith(':') ? `${parent}\\` : parent);
    } else {
      onOpenLocation(item.targetPath);
    }
  };

  const handleHtmlDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    // Support dropping internal item reorder
    if (draggingId) {
      setDraggingId(null);
      return;
    }
    // Browser simulation drop support
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      const paths = files.map((f) => {
        const fakePath = `C:\\Users\\Usuario\\Documents\\${f.name}`;
        return (f as unknown as { path?: string }).path || fakePath;
      });
      onAddPaths(paths);
    }
  };

  const handleReorderDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      return;
    }
    const pinnedIds = items.filter((i) => !i.isSyncedFromWindows).map((i) => i.id);
    const fromIdx = pinnedIds.indexOf(draggingId);
    const toIdx = pinnedIds.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggingId(null);
      return;
    }
    const next = [...pinnedIds];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setDraggingId(null);
    onReorderItems(next);
  };

  return (
    <div
      id="desktop-canvas"
      onClick={() => {
        setSelectedId(null);
        setItemMenu(null);
        setBgMenu(null);
        onDismissOverlays();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        setItemMenu(null);
        setBgMenu({
          x: Math.min(e.clientX, window.innerWidth - 240),
          y: Math.min(e.clientY, window.innerHeight - 200),
        });
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!draggingId) setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={handleHtmlDrop}
      className={`relative h-full w-full p-5 pb-24 transition-colors select-none overflow-hidden ${
        dragOver ? 'ring-2 ring-inset ring-[var(--os-accent)] bg-[var(--os-accent)]/10' : ''
      }`}
    >
      {/* Drop Overlay Hint */}
      {dragOver && (
        <div className="pointer-events-none fixed inset-0 top-8 bottom-20 z-30 flex items-center justify-center">
          <div className="os-popover rounded-2xl px-6 py-4 text-center shadow-2xl">
            <Plus className="mx-auto h-7 w-7 text-[var(--os-accent)]" />
            <p className="mt-1.5 text-[14px] font-semibold">Suelta para fijar en el escritorio de Kerno</p>
            <p className="text-[11.5px] text-[var(--os-text-secondary)]">
              Apps (.exe/.lnk), documentos y carpetas — sin mover los archivos originales.
            </p>
          </div>
        </div>
      )}

      {/* Column-Flow Desktop Icon Grid */}
      {items.length > 0 && (
        <div className="grid h-full max-w-[calc(100%-2rem)] grid-flow-col auto-cols-[96px] grid-rows-[repeat(auto-fill,98px)] content-start gap-2.5">
          {items.map((item) => {
            const isSelected = selectedId === item.id;
            return (
              <div
                key={item.id}
                draggable={!item.isSyncedFromWindows}
                onDragStart={() => {
                  if (!item.isSyncedFromWindows) setDraggingId(item.id);
                }}
                onDragEnd={() => setDraggingId(null)}
                onDragOver={(e) => {
                  if (draggingId && !item.isSyncedFromWindows) e.preventDefault();
                }}
                onDrop={(e) => handleReorderDrop(e, item.id)}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedId(item.id);
                  setItemMenu(null);
                  setBgMenu(null);
                  if (singleClick) onOpenItem(item);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!singleClick) onOpenItem(item);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelectedId(item.id);
                  setBgMenu(null);
                  setItemMenu({
                    x: Math.min(e.clientX, window.innerWidth - 250),
                    y: Math.min(e.clientY, window.innerHeight - 230),
                    item,
                  });
                }}
                title={`${item.label}\n${item.targetPath}`}
                className={`group flex h-[96px] w-[92px] flex-col items-center justify-start gap-1.5 rounded-xl px-1.5 py-2 text-center transition-all cursor-default ${
                  isSelected
                    ? 'bg-white/20 ring-1 ring-white/40 backdrop-blur-md'
                    : 'hover:bg-white/10'
                }`}
              >
                <div className="relative flex items-center justify-center transition-transform duration-150 group-hover:scale-[1.04]">
                  <DesktopFileIcon item={item} size={48} />
                  {item.isSyncedFromWindows && (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#60cdff] ring-2 ring-black/40"
                      title="Sincronizado desde el Escritorio de Windows"
                    />
                  )}
                </div>
                <span className="line-clamp-2 w-full overflow-hidden break-words [overflow-wrap:anywhere] text-[11px] font-medium leading-[1.2] text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Item Context Menu */}
      {itemMenu && (
        <div
          id="menu-desktop-item"
          style={{ left: itemMenu.x, top: itemMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="os-popover animate-os-pop fixed z-50 w-60 rounded-xl p-1.5 text-[12px]"
        >
          <div className="truncate px-2.5 py-1 text-[11px] font-semibold text-[var(--os-text-muted)]">
            {itemMenu.item.label}
          </div>
          <button
            type="button"
            onClick={() => {
              const target = itemMenu.item;
              setItemMenu(null);
              onOpenItem(target);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Abrir</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const target = itemMenu.item;
              setItemMenu(null);
              handleOpenLocation(target);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Abrir ubicación en Kerno</span>
          </button>
          {!itemMenu.item.isSyncedFromWindows && (
            <button
              type="button"
              onClick={() => {
                const target = itemMenu.item;
                setItemMenu(null);
                setRenameTarget({ id: target.id, label: target.label });
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Renombrar etiqueta</span>
            </button>
          )}
          <div className="my-1 h-px bg-[var(--os-divider)]" />
          <button
            type="button"
            onClick={async () => {
              const target = itemMenu.item;
              setItemMenu(null);
              try {
                const info = await onLoadProperties(target);
                setPropsModal(info);
              } catch {
                // ignore
              }
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
          >
            <Info className="h-3.5 w-3.5" />
            <span>Propiedades</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const target = itemMenu.item;
              setItemMenu(null);
              onRemoveItem(target);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--os-danger)] hover:bg-[var(--os-danger)] hover:text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>
              {itemMenu.item.isSyncedFromWindows
                ? 'Ocultar del escritorio'
                : 'Quitar del escritorio'}
            </span>
          </button>
        </div>
      )}

      {/* Empty Desktop Background Context Menu */}
      {bgMenu && (
        <div
          id="menu-desktop-bg"
          style={{ left: bgMenu.x, top: bgMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="os-popover animate-os-pop fixed z-50 w-60 rounded-xl p-1.5 text-[12px]"
        >
          <button
            type="button"
            onClick={() => {
              setBgMenu(null);
              onRequestAddModal();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Agregar al escritorio...</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setBgMenu(null);
              onOpenExplorer();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Abrir Explorador de Archivos</span>
          </button>
          <div className="my-1 h-px bg-[var(--os-divider)]" />
          <button
            type="button"
            onClick={() => {
              setBgMenu(null);
              onToggleSyncWindows();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>
              {state?.syncWindowsDesktop
                ? 'Ocultar escritorio de Windows'
                : 'Mostrar escritorio de Windows'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setBgMenu(null);
              onOpenAppearance();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--os-accent)] hover:text-white"
          >
            <Info className="h-3.5 w-3.5" />
            <span>Apariencia y Fondo...</span>
          </button>
        </div>
      )}

      {/* Rename Label Modal */}
      {renameTarget && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (renameTarget.label.trim()) {
                onRenameItem(renameTarget.id, renameTarget.label.trim());
              }
              setRenameTarget(null);
            }}
            className="os-popover animate-os-pop w-full max-w-sm rounded-2xl p-5 space-y-3"
          >
            <h3 className="text-[14px] font-semibold">Renombrar etiqueta</h3>
            <p className="text-[11.5px] text-[var(--os-text-secondary)]">
              Solo cambia el nombre visible en el escritorio de Kerno (el archivo original no se modifica).
            </p>
            <input
              type="text"
              autoFocus
              value={renameTarget.label}
              onChange={(e) => setRenameTarget({ ...renameTarget, label: e.target.value })}
              className="os-input w-full rounded-xl px-3 py-2 text-[13px]"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="os-btn-secondary rounded-xl px-3 py-1.5 text-[12px]"
              >
                Cancelar
              </button>
              <button type="submit" className="os-btn-primary rounded-xl px-3.5 py-1.5 text-[12px] font-semibold">
                Guardar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Properties Modal */}
      {propsModal && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4"
        >
          <div className="os-popover animate-os-pop w-full max-w-md rounded-2xl p-5 space-y-3.5">
            <div className="flex items-start justify-between border-b border-[var(--os-divider)] pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <DesktopFileIcon
                  item={{
                    label: propsModal.label,
                    kind: propsModal.kind,
                    extension: propsModal.extension,
                  }}
                  size={40}
                />
                <div className="min-w-0">
                  <h3 className="truncate text-[14.5px] font-semibold">{propsModal.label}</h3>
                  <p className="text-[11px] text-[var(--os-text-secondary)]">
                    {propsModal.kind === 'folder'
                      ? 'Carpeta'
                      : propsModal.kind === 'app'
                        ? 'Aplicación / Acceso directo'
                        : `Archivo ${propsModal.extension ? propsModal.extension.toUpperCase() : ''}`}
                    {propsModal.isSyncedFromWindows ? ' · Sincronizado de Windows' : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPropsModal(null)}
                className="rounded-lg p-1 hover:bg-[var(--os-control-bg)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="os-group divide-y divide-[var(--os-divider)] text-[12px]">
              <div className="flex flex-col gap-0.5 px-3 py-2">
                <span className="text-[10.5px] text-[var(--os-text-muted)]">Ruta</span>
                <span className="break-all font-mono-code text-[11px]">{propsModal.path}</span>
              </div>
              {propsModal.kind !== 'folder' && (
                <div className="flex items-center justify-between px-3 py-2">
                  <span className="text-[var(--os-text-secondary)]">Tamaño</span>
                  <span className="tabular-nums font-medium">{formatBytes(propsModal.sizeBytes)}</span>
                </div>
              )}
              {propsModal.itemCount !== null && (
                <div className="flex items-center justify-between px-3 py-2">
                  <span className="text-[var(--os-text-secondary)]">Elementos directos</span>
                  <span className="tabular-nums font-medium">{propsModal.itemCount}</span>
                </div>
              )}
              {propsModal.modified && (
                <div className="flex items-center justify-between px-3 py-2">
                  <span className="text-[var(--os-text-secondary)]">Modificado</span>
                  <span>{new Date(propsModal.modified).toLocaleString('es-ES')}</span>
                </div>
              )}
              {propsModal.created && (
                <div className="flex items-center justify-between px-3 py-2">
                  <span className="text-[var(--os-text-secondary)]">Creado</span>
                  <span>{new Date(propsModal.created).toLocaleString('es-ES')}</span>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPropsModal(null)}
                className="os-btn-primary rounded-xl px-4 py-1.5 text-[12px] font-semibold"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
