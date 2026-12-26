import React, { useMemo, useState } from 'react';
import {
  ArrowUp,
  CheckCircle2,
  File,
  Folder,
  FolderSearch,
  RefreshCw,
  Shield,
  Trash2,
  Zap,
} from 'lucide-react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '../services/api';
import type {
  DiskAnalysisResult,
  DuplicateScanResult,
  StorageCleanResult,
  StorageScanResult,
} from '../types/kerno';
import { formatBytes, formatShortDate } from '../utils/format';

interface StorageViewProps {
  scanResult: StorageScanResult | null;
  scanning: boolean;
  cleaning: boolean;
  lastClean: StorageCleanResult | null;
  diskAnalysis: DiskAnalysisResult | null;
  analyzingDisk: boolean;
  duplicateResult: DuplicateScanResult | null;
  scanningDuplicates: boolean;
  deletingDuplicates: boolean;
  onRescanStorage: () => void;
  onRunQuickClean: () => void;
  onUpdateQuickPreset: (categoryIds: string[]) => void;
  onCleanSelected: (categoryIds: string[], includesSystem: boolean) => void;
  onAnalyzeDisk: (path: string) => void;
  onScanDuplicates: (folders: string[], minSizeKb: number) => void;
  onDeleteDuplicates: (paths: string[], permanent: boolean) => void;
}

export const StorageView: React.FC<StorageViewProps> = ({
  scanResult,
  scanning,
  cleaning,
  lastClean,
  diskAnalysis,
  analyzingDisk,
  duplicateResult,
  scanningDuplicates,
  deletingDuplicates,
  onRescanStorage,
  onRunQuickClean,
  onUpdateQuickPreset,
  onCleanSelected,
  onAnalyzeDisk,
  onScanDuplicates,
  onDeleteDuplicates,
}) => {
  const [subTab, setSubTab] = useState<'cleaner' | 'analyzer' | 'duplicates'>('cleaner');
  const [selectedIds, setSelectedIds] = useState<string[]>([
    'user_temp',
    'windows_temp',
    'browsers_cache',
    'shader_cache',
    'apps_dev_cache',
    'crash_dumps',
    'recycle_bin',
  ]);
  const [customPath, setCustomPath] = useState('C:\\');
  const [dupFolders, setDupFolders] = useState<string[]>([
    'C:\\Users\\Usuario\\Downloads',
    'C:\\Users\\Usuario\\Documents',
    'C:\\Users\\Usuario\\Videos',
  ]);
  const [minSizeKb, setMinSizeKb] = useState(1024);
  const [selectedDupPaths, setSelectedDupPaths] = useState<Record<string, boolean>>({});
  const [permanentDelete, setPermanentDelete] = useState(false);

  const categories = scanResult?.categories ?? [];
  const cacheCategories = categories.filter((c) => c.group === 'cache');
  const systemCategories = categories.filter((c) => c.group === 'system');

  const selectedSummary = useMemo(() => {
    const chosen = categories.filter((c) => selectedIds.includes(c.id));
    return {
      count: chosen.length,
      bytes: chosen.reduce((a, b) => a + b.sizeBytes, 0),
      includesSystem: chosen.some((c) => c.group === 'system'),
    };
  }, [categories, selectedIds]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleQuickPreset = (id: string) => {
    const currentQuick = categories.filter((c) => c.quickCleanSelected).map((c) => c.id);
    const next = currentQuick.includes(id)
      ? currentQuick.filter((x) => x !== id)
      : [...currentQuick, id];
    onUpdateQuickPreset(next);
  };

  const handleBrowseFolder = async (target: 'analyzer' | 'duplicates') => {
    if (!isTauriRuntime()) {
      if (target === 'analyzer') onAnalyzeDisk('C:\\Users');
      return;
    }
    try {
      const picked = await openDialog({ directory: true, multiple: false });
      if (typeof picked === 'string') {
        if (target === 'analyzer') {
          setCustomPath(picked);
          onAnalyzeDisk(picked);
        } else if (!dupFolders.includes(picked)) {
          setDupFolders((prev) => [...prev, picked]);
        }
      }
    } catch {
      // Canceled
    }
  };

  const autoSelectDuplicateCopies = () => {
    if (!duplicateResult) return;
    const next: Record<string, boolean> = {};
    for (const g of duplicateResult.groups) {
      for (const f of g.files) {
        if (!f.keepRecommended) next[f.path] = true;
      }
    }
    setSelectedDupPaths(next);
  };

  const toggleDuplicatePath = (groupHash: string, path: string) => {
    const group = duplicateResult?.groups.find((g) => g.hash === groupHash);
    if (!group) return;
    const currentlyChecked = Boolean(selectedDupPaths[path]);
    if (!currentlyChecked) {
      const checkedInGroup = group.files.filter((f) => selectedDupPaths[f.path]).length;
      if (checkedInGroup + 1 >= group.files.length) return;
    }
    setSelectedDupPaths((prev) => ({ ...prev, [path]: !currentlyChecked }));
  };

  const checkedDupList = useMemo(
    () => Object.entries(selectedDupPaths).filter(([, v]) => v).map(([k]) => k),
    [selectedDupPaths],
  );

  const navigateParent = () => {
    if (!diskAnalysis) return;
    const cleaned = diskAnalysis.rootPath.replace(/[\\/]+$/, '');
    const sepIdx = Math.max(cleaned.lastIndexOf('\\'), cleaned.lastIndexOf('/'));
    if (sepIdx <= 2) {
      onAnalyzeDisk('C:\\');
    } else {
      onAnalyzeDisk(cleaned.slice(0, sepIdx));
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & macOS Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-semibold tracking-tight">Almacenamiento</h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--os-text-secondary)]">
            Limpieza segura con vista previa, Limpieza Rápida en 1 clic, analizador visual y duplicados SHA-256.
          </p>
        </div>

        <div className="inline-flex rounded-[10px] bg-[var(--os-control-bg)] p-0.5 border border-[var(--os-divider)] shrink-0">
          {[
            { id: 'cleaner', label: 'Limpiador' },
            { id: 'analyzer', label: 'Analizador' },
            { id: 'duplicates', label: 'Duplicados' },
          ].map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                id={`tab-storage-${t.id}`}
                type="button"
                onClick={() => {
                  setSubTab(t.id as 'cleaner' | 'analyzer' | 'duplicates');
                  if (t.id === 'analyzer' && !diskAnalysis) onAnalyzeDisk('C:\\');
                }}
                className={`rounded-[8px] px-3 py-1 text-[12px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--os-accent)] text-white shadow-sm'
                    : 'text-[var(--os-text-secondary)] hover:text-[var(--os-text)]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: CLEANER */}
      {subTab === 'cleaner' && (
        <div className="space-y-4">
          <div className="os-group flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="space-y-0.5">
              <div className="text-[11.5px] text-[var(--os-text-secondary)]">Espacio recuperable</div>
              <div className="flex items-baseline gap-2.5">
                <span className="text-[24px] font-semibold tracking-tight tabular-nums">
                  {scanResult ? formatBytes(scanResult.totalReclaimableBytes) : 'Escaneando...'}
                </span>
                {scanResult && (
                  <span className="text-[12px] text-[var(--os-accent)] tabular-nums">
                    1 clic: {formatBytes(scanResult.quickCleanBytes)}
                  </span>
                )}
              </div>
              {lastClean && (
                <div className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--os-success)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Última limpieza: {formatBytes(lastClean.totalFreedBytes)} liberados
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                id="btn-rescan-storage"
                type="button"
                disabled={scanning || cleaning}
                onClick={onRescanStorage}
                className="os-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-medium disabled:opacity-45"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
                <span>{scanning ? 'Escaneando...' : 'Re-escanear'}</span>
              </button>

              <button
                id="btn-quick-clean-1click"
                type="button"
                disabled={cleaning || scanning || (scanResult?.quickCleanBytes ?? 0) === 0}
                onClick={onRunQuickClean}
                className="os-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12.5px] font-semibold disabled:opacity-45"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>
                  {cleaning
                    ? 'Limpiando...'
                    : `Limpieza Rápida (${formatBytes(scanResult?.quickCleanBytes ?? 0)})`}
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1 text-[11.5px]">
              <span className="font-semibold text-[var(--os-text-secondary)]">
                Cachés y temporales seguros
              </span>
              <span className="text-[var(--os-text-muted)]">
                El rayo configura tu Limpieza Rápida en 1 clic
              </span>
            </div>

            <div className="os-group divide-y divide-[var(--os-divider)] overflow-hidden">
              {cacheCategories.map((cat) => {
                const checked = selectedIds.includes(cat.id);
                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--os-group-hover)] transition-colors"
                  >
                    <label className="flex items-start gap-3 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(cat.id)}
                        className="mt-0.5 h-4 w-4 accent-[var(--os-accent)] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium">{cat.name}</div>
                        <div className="text-[11.5px] text-[var(--os-text-secondary)]">
                          {cat.description}
                        </div>
                      </div>
                    </label>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleQuickPreset(cat.id)}
                        className={`rounded-md p-1.5 transition-colors ${
                          cat.quickCleanSelected
                            ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)]'
                            : 'text-[var(--os-text-muted)] hover:bg-[var(--os-control-bg)]'
                        }`}
                        title="Incluir en Limpieza Rápida en 1 clic"
                      >
                        <Zap className="h-3.5 w-3.5" />
                      </button>

                      <div className="w-24 text-right tabular-nums">
                        <div className="text-[12.5px] font-semibold">{formatBytes(cat.sizeBytes)}</div>
                        <div className="text-[10.5px] text-[var(--os-text-muted)]">
                          {cat.fileCount.toLocaleString('es-ES')} arch.
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 px-1 text-[11.5px]">
              <span className="font-semibold text-[var(--os-text-secondary)]">
                Sistema Windows (DISM y actualizaciones)
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--os-warning)]/15 px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--os-warning)]">
                <Shield className="h-3 w-3" />
                Admin · Punto de Restauración opcional
              </span>
            </div>

            <div className="os-group divide-y divide-[var(--os-divider)] overflow-hidden">
              {systemCategories.map((cat) => {
                const checked = selectedIds.includes(cat.id);
                return (
                  <label
                    key={cat.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--os-group-hover)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(cat.id)}
                        className="mt-0.5 h-4 w-4 accent-[var(--os-accent)] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium">{cat.name}</div>
                        <div className="text-[11.5px] text-[var(--os-text-secondary)]">
                          {cat.description}
                        </div>
                      </div>
                    </div>
                    <div className="w-24 text-right tabular-nums shrink-0">
                      <div className="text-[12.5px] font-semibold">
                        {cat.id === 'winsxs_dism' && cat.sizeBytes === 0
                          ? 'DISM'
                          : formatBytes(cat.sizeBytes)}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="os-group flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="text-[12.5px] tabular-nums">
              Seleccionadas: <strong>{selectedSummary.count}</strong> ·{' '}
              <strong className="text-[var(--os-accent)]">{formatBytes(selectedSummary.bytes)}</strong>
            </div>
            <button
              id="btn-clean-selected-storage"
              type="button"
              disabled={cleaning || selectedSummary.count === 0}
              onClick={() => onCleanSelected(selectedIds, selectedSummary.includesSystem)}
              className="os-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold disabled:opacity-45"
            >
              <Trash2 className="h-3.5 w-3.5 text-[var(--os-accent)]" />
              <span>{cleaning ? 'Limpiando...' : 'Limpiar seleccionadas'}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: VISUAL DISK ANALYZER */}
      {subTab === 'analyzer' && (
        <div className="space-y-4">
          <div className="os-group flex flex-wrap items-center gap-2 p-2.5">
            <button
              type="button"
              onClick={navigateParent}
              disabled={analyzingDisk || !diskAnalysis || diskAnalysis.rootPath === 'C:\\'}
              className="os-btn-secondary rounded-lg p-1.5 disabled:opacity-40"
              title="Subir un nivel"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <input
              type="text"
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onAnalyzeDisk(customPath)}
              className="os-input flex-1 min-w-[180px] rounded-lg px-3 py-1.5 text-[12.5px] font-mono-code"
              placeholder="C:\"
            />
            <button
              type="button"
              onClick={() => handleBrowseFolder('analyzer')}
              className="os-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium"
            >
              <FolderSearch className="h-3.5 w-3.5" />
              <span>Elegir</span>
            </button>
            <button
              id="btn-run-disk-analysis"
              type="button"
              disabled={analyzingDisk}
              onClick={() => onAnalyzeDisk(customPath)}
              className="os-btn-primary rounded-lg px-3.5 py-1.5 text-[12px] font-semibold disabled:opacity-45"
            >
              {analyzingDisk ? 'Analizando...' : 'Analizar'}
            </button>
          </div>

          {diskAnalysis && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
              <div className="os-group lg:col-span-3 p-4 space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--os-divider)] pb-2">
                  <span className="font-mono-code text-[12.5px] font-semibold">{diskAnalysis.rootPath}</span>
                  <span className="text-[11.5px] text-[var(--os-text-secondary)] tabular-nums">
                    {formatBytes(diskAnalysis.totalBytes)} · {diskAnalysis.scannedFiles.toLocaleString('es-ES')} arch.
                  </span>
                </div>
                <div className="space-y-1.5">
                  {diskAnalysis.children.map((node) => (
                    <button
                      key={node.path}
                      type="button"
                      disabled={!node.isDir}
                      onClick={() => {
                        if (node.isDir) {
                          setCustomPath(node.path);
                          onAnalyzeDisk(node.path);
                        }
                      }}
                      className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--os-group-hover)] transition-colors disabled:cursor-default"
                    >
                      <div className="flex items-center justify-between gap-2 text-[12.5px]">
                        <span className="inline-flex items-center gap-2 min-w-0 font-medium">
                          {node.isDir ? (
                            <Folder className="h-4 w-4 shrink-0 text-[var(--os-accent)]" />
                          ) : (
                            <File className="h-4 w-4 shrink-0 text-[var(--os-text-muted)]" />
                          )}
                          <span className="truncate">{node.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums font-semibold">
                          {formatBytes(node.sizeBytes)}{' '}
                          <span className="font-normal text-[11px] text-[var(--os-text-muted)]">
                            ({node.percentOfParent.toFixed(1)}%)
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--os-slider-track)]">
                        <div
                          className="h-full rounded-full bg-[var(--os-accent)]"
                          style={{ width: `${Math.max(2, Math.min(100, node.percentOfParent))}%` }}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="os-group lg:col-span-2 p-4 space-y-2.5">
                <div className="text-[12.5px] font-semibold border-b border-[var(--os-divider)] pb-2">
                  Archivos más grandes
                </div>
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {diskAnalysis.largestFiles.map((f) => (
                    <div key={f.path} className="space-y-0.5 py-1 border-b border-[var(--os-divider)] last:border-0">
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="truncate font-medium">{f.name}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-[var(--os-warning)]">
                          {formatBytes(f.sizeBytes)}
                        </span>
                      </div>
                      <div className="truncate text-[10.5px] font-mono-code text-[var(--os-text-muted)]">
                        {f.path}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DUPLICATE FINDER */}
      {subTab === 'duplicates' && (
        <div className="space-y-4">
          <div className="os-group p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[13px] font-semibold">Buscador de duplicados (SHA-256)</div>
                <div className="text-[11.5px] text-[var(--os-text-secondary)]">
                  Solo en carpetas de usuario seleccionadas · Envía a la Papelera por defecto.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={minSizeKb}
                  onChange={(e) => setMinSizeKb(Number(e.target.value))}
                  className="os-input rounded-lg px-2.5 py-1.5 text-[12px]"
                >
                  <option value={100}>Mín. 100 KB</option>
                  <option value={1024}>Mín. 1 MB</option>
                  <option value={10240}>Mín. 10 MB</option>
                </select>
                <button
                  type="button"
                  onClick={() => handleBrowseFolder('duplicates')}
                  className="os-btn-secondary rounded-lg px-3 py-1.5 text-[12px] font-medium"
                >
                  + Carpeta
                </button>
                <button
                  id="btn-scan-duplicates"
                  type="button"
                  disabled={scanningDuplicates}
                  onClick={() => {
                    setSelectedDupPaths({});
                    onScanDuplicates(dupFolders, minSizeKb);
                  }}
                  className="os-btn-primary rounded-lg px-3.5 py-1.5 text-[12px] font-semibold disabled:opacity-45"
                >
                  {scanningDuplicates ? 'Escaneando...' : 'Buscar'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {dupFolders.map((folder) => (
                <span
                  key={folder}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--os-control-bg)] px-2.5 py-1 text-[11px] font-mono-code"
                >
                  <span>{folder}</span>
                  <button
                    type="button"
                    onClick={() => setDupFolders((prev) => prev.filter((f) => f !== folder))}
                    className="opacity-60 hover:opacity-100"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>

          {duplicateResult && (
            <div className="space-y-3">
              <div className="os-group flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12px]">
                <span className="tabular-nums">
                  {duplicateResult.groups.length} grupos ·{' '}
                  <strong className="text-[var(--os-warning)]">
                    {formatBytes(duplicateResult.totalWastedBytes)} recuperables
                  </strong>
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={autoSelectDuplicateCopies}
                    className="font-medium text-[var(--os-accent)] hover:underline"
                  >
                    Seleccionar copias sugeridas
                  </button>
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--os-text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permanentDelete}
                      onChange={(e) => setPermanentDelete(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--os-danger)]"
                    />
                    <span>Borrado permanente</span>
                  </label>
                  <button
                    id="btn-delete-duplicates"
                    type="button"
                    disabled={deletingDuplicates || checkedDupList.length === 0}
                    onClick={() => {
                      onDeleteDuplicates(checkedDupList, permanentDelete);
                      setSelectedDupPaths({});
                    }}
                    className="os-btn-primary rounded-lg px-3 py-1.5 text-[12px] font-semibold disabled:opacity-45"
                  >
                    {permanentDelete
                      ? `Eliminar (${checkedDupList.length})`
                      : `A Papelera (${checkedDupList.length})`}
                  </button>
                </div>
              </div>

              {duplicateResult.groups.map((group) => (
                <div key={group.hash} className="os-group overflow-hidden">
                  <div className="flex items-center justify-between bg-[var(--os-control-bg)] px-4 py-1.5 text-[11px] border-b border-[var(--os-divider)]">
                    <span className="font-mono-code text-[var(--os-text-secondary)]">
                      SHA-256: {group.hash.slice(0, 14)}…
                    </span>
                    <span className="tabular-nums">
                      {formatBytes(group.sizeBytes)} c/u · {formatBytes(group.wastedBytes)} recuperables
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--os-divider)]">
                    {group.files.map((f) => (
                      <label
                        key={f.path}
                        className="flex items-center justify-between gap-3 px-4 py-2 hover:bg-[var(--os-group-hover)] cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedDupPaths[f.path])}
                            onChange={() => toggleDuplicatePath(group.hash, f.path)}
                            className="h-4 w-4 accent-[var(--os-accent)] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[12.5px] font-medium">{f.name}</span>
                              {f.keepRecommended && (
                                <span className="rounded bg-[var(--os-success)]/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--os-success)]">
                                  Original
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[11px] font-mono-code text-[var(--os-text-muted)]">
                              {f.folder}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-[var(--os-text-muted)] tabular-nums">
                          {formatShortDate(f.modified)}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
