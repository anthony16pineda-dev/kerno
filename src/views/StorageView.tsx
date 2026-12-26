import React, { useMemo, useState } from 'react';
import {
  ArrowUp,
  CheckCircle2,
  Copy,
  File,
  Folder,
  FolderSearch,
  HardDrive,
  RefreshCw,
  Shield,
  Sparkles,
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
      // Ignore canceled dialog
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
      // Protect at least 1 copy per group so you never delete all copies accidentally
      const checkedInGroup = group.files.filter((f) => selectedDupPaths[f.path]).length;
      if (checkedInGroup + 1 >= group.files.length) {
        return;
      }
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
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#f3f4f6]">
            Optimizador de Almacenamiento
          </h1>
          <p className="mt-0.5 text-[13px] text-[#a1a7b3]">
            Recupera gigabytes con vista previa por categoría, Limpieza Rápida en 1 clic, analizador visual y buscador de duplicados.
          </p>
        </div>

        {/* Sub-tab Switcher */}
        <div className="inline-flex rounded-xl bg-white/[0.045] p-1 border border-white/[0.07] shrink-0">
          {[
            { id: 'cleaner', label: 'Limpiador', icon: Sparkles },
            { id: 'analyzer', label: 'Analizador', icon: HardDrive },
            { id: 'duplicates', label: 'Duplicados', icon: Copy },
          ].map((t) => {
            const Icon = t.icon;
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
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  active ? 'bg-white/[0.11] text-white' : 'text-[#a1a7b3] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: DEEP CLEANER + 1-CLICK QUICK CLEAN */}
      {subTab === 'cleaner' && (
        <div className="space-y-4">
          {/* Quick Clean Hero Banner */}
          <div className="fluent-card flex flex-col gap-4 rounded-2xl p-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="text-[12px] text-[#a1a7b3]">Espacio recuperable detectado</div>
              <div className="flex items-baseline gap-3">
                <span className="text-[28px] font-semibold tracking-tight tabular-nums text-[#f3f4f6]">
                  {scanResult ? formatBytes(scanResult.totalReclaimableBytes) : 'Escaneando...'}
                </span>
                {scanResult && (
                  <span className="text-[12px] text-[#60cdff] tabular-nums">
                    Limpieza Rápida: {formatBytes(scanResult.quickCleanBytes)}
                  </span>
                )}
              </div>
              {lastClean && (
                <div className="inline-flex items-center gap-1.5 text-[12px] text-[#4cc38a]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Última limpieza: {formatBytes(lastClean.totalFreedBytes)} liberados ({lastClean.totalFilesRemoved.toLocaleString('es-ES')} archivos)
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
                className="fluent-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-[12.5px] font-medium disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
                <span>{scanning ? 'Escaneando...' : 'Re-escanear'}</span>
              </button>

              <button
                id="btn-quick-clean-1click"
                type="button"
                disabled={cleaning || scanning || (scanResult?.quickCleanBytes ?? 0) === 0}
                onClick={onRunQuickClean}
                className="fluent-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold disabled:opacity-50"
              >
                <Zap className="h-4 w-4" />
                <span>
                  {cleaning
                    ? 'Limpiando...'
                    : `Limpieza Rápida en 1 clic (${formatBytes(scanResult?.quickCleanBytes ?? 0)})`}
                </span>
              </button>
            </div>
          </div>

          {/* Safe Cache Categories */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-[#e5e7eb]">
                Cachés y temporales seguros
              </h2>
              <span className="text-[11px] text-[#717784]">
                Usa el rayo para incluir/excluir una categoría de tu Limpieza Rápida en 1 clic
              </span>
            </div>

            <div className="fluent-card divide-y divide-white/[0.06] overflow-hidden rounded-xl">
              {cacheCategories.map((cat) => {
                const checked = selectedIds.includes(cat.id);
                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.025]"
                  >
                    <label className="flex items-start gap-3 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(cat.id)}
                        className="mt-0.5 h-4 w-4 accent-[#60cdff] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#f3f4f6]">{cat.name}</div>
                        <div className="text-[11.5px] text-[#8c92a0]">{cat.description}</div>
                      </div>
                    </label>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleQuickPreset(cat.id)}
                        className={`rounded-md p-1.5 transition-colors ${
                          cat.quickCleanSelected
                            ? 'bg-[#60cdff]/15 text-[#60cdff]'
                            : 'text-[#717784] hover:bg-white/[0.07]'
                        }`}
                        title={
                          cat.quickCleanSelected
                            ? 'Incluido en Limpieza Rápida en 1 clic'
                            : 'Añadir a Limpieza Rápida en 1 clic'
                        }
                      >
                        <Zap className="h-3.5 w-3.5" />
                      </button>

                      <div className="w-24 text-right tabular-nums">
                        <div className="text-[13px] font-semibold text-[#f3f4f6]">
                          {formatBytes(cat.sizeBytes)}
                        </div>
                        <div className="text-[10.5px] text-[#717784]">
                          {cat.fileCount.toLocaleString('es-ES')} arch.
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Windows System Categories */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <h2 className="text-[13px] font-semibold text-[#e5e7eb]">
                Limpieza de sistema Windows (DISM y actualizaciones)
              </h2>
              <span className="inline-flex items-center gap-1 rounded bg-[#f0b443]/12 px-2 py-0.5 text-[10.5px] font-medium text-[#f0b443]">
                <Shield className="h-3 w-3" />
                Requiere Admin · Permite Punto de Restauración
              </span>
            </div>

            <div className="fluent-card divide-y divide-white/[0.06] overflow-hidden rounded-xl">
              {systemCategories.map((cat) => {
                const checked = selectedIds.includes(cat.id);
                return (
                  <label
                    key={cat.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.025] cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(cat.id)}
                        className="mt-0.5 h-4 w-4 accent-[#60cdff] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#f3f4f6]">{cat.name}</div>
                        <div className="text-[11.5px] text-[#8c92a0]">{cat.description}</div>
                      </div>
                    </div>
                    <div className="w-28 text-right tabular-nums shrink-0">
                      <div className="text-[13px] font-semibold text-[#f3f4f6]">
                        {cat.id === 'winsxs_dism' && cat.sizeBytes === 0
                          ? 'DISM seguro'
                          : formatBytes(cat.sizeBytes)}
                      </div>
                      <div className="text-[10.5px] text-[#717784]">
                        {cat.fileCount > 0 ? `${cat.fileCount.toLocaleString('es-ES')} arch.` : 'Sistema'}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Selection Action Footer */}
          <div className="fluent-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
            <div className="text-[12.5px] text-[#d1d5db] tabular-nums">
              Seleccionadas:{' '}
              <span className="font-semibold text-white">{selectedSummary.count} categorías</span> ·{' '}
              <span className="font-semibold text-[#60cdff]">{formatBytes(selectedSummary.bytes)}</span>
            </div>
            <button
              id="btn-clean-selected-storage"
              type="button"
              disabled={cleaning || selectedSummary.count === 0}
              onClick={() => onCleanSelected(selectedIds, selectedSummary.includesSystem)}
              className="fluent-btn-secondary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-45"
            >
              <Trash2 className="h-3.5 w-3.5 text-[#60cdff]" />
              <span>{cleaning ? 'Limpiando...' : 'Limpiar categorías seleccionadas'}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: VISUAL DISK SPACE ANALYZER */}
      {subTab === 'analyzer' && (
        <div className="space-y-4">
          <div className="fluent-card flex flex-wrap items-center gap-2 rounded-xl p-3">
            <button
              type="button"
              onClick={navigateParent}
              disabled={analyzingDisk || !diskAnalysis || diskAnalysis.rootPath === 'C:\\'}
              className="fluent-btn-secondary rounded-lg p-2 disabled:opacity-40"
              title="Subir un nivel"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <input
              type="text"
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onAnalyzeDisk(customPath)}
              className="fluent-input flex-1 min-w-[200px] rounded-lg px-3 py-1.5 text-[12.5px] font-mono-code"
              placeholder="C:\"
            />
            <button
              type="button"
              onClick={() => handleBrowseFolder('analyzer')}
              className="fluent-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium"
            >
              <FolderSearch className="h-3.5 w-3.5" />
              <span>Elegir carpeta</span>
            </button>
            <button
              id="btn-run-disk-analysis"
              type="button"
              disabled={analyzingDisk}
              onClick={() => onAnalyzeDisk(customPath)}
              className="fluent-btn-primary rounded-lg px-3.5 py-1.5 text-[12px] font-semibold disabled:opacity-50"
            >
              {analyzingDisk ? 'Analizando...' : 'Analizar'}
            </button>
          </div>

          {diskAnalysis && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
              {/* Folder Breakdown */}
              <div className="fluent-card xl:col-span-3 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
                  <div>
                    <h2 className="text-[13.5px] font-semibold text-[#f3f4f6] font-mono-code">
                      {diskAnalysis.rootPath}
                    </h2>
                    <p className="text-[11.5px] text-[#717784] tabular-nums">
                      Total: {formatBytes(diskAnalysis.totalBytes)} · {diskAnalysis.scannedFiles.toLocaleString('es-ES')} archivos ({diskAnalysis.durationMs} ms)
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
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
                      className="w-full rounded-lg bg-white/[0.025] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.06] disabled:cursor-default"
                    >
                      <div className="flex items-center justify-between gap-2 text-[12.5px]">
                        <span className="inline-flex items-center gap-2 min-w-0 font-medium text-[#f3f4f6]">
                          {node.isDir ? (
                            <Folder className="h-4 w-4 shrink-0 text-[#f0b443]" />
                          ) : (
                            <File className="h-4 w-4 shrink-0 text-[#a1a7b3]" />
                          )}
                          <span className="truncate">{node.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-[#e5e7eb] font-semibold">
                          {formatBytes(node.sizeBytes)}{' '}
                          <span className="text-[11px] font-normal text-[#717784]">
                            ({node.percentOfParent.toFixed(1)}%)
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                        <div
                          className="h-full rounded-full bg-[#60cdff]"
                          style={{ width: `${Math.max(2, Math.min(100, node.percentOfParent))}%` }}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Largest Files */}
              <div className="fluent-card xl:col-span-2 rounded-xl p-4 space-y-3">
                <h2 className="text-[13.5px] font-semibold text-[#f3f4f6] border-b border-white/[0.06] pb-2.5">
                  Archivos más grandes
                </h2>
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {diskAnalysis.largestFiles.length === 0 ? (
                    <p className="text-[12px] text-[#717784]">No se detectaron archivos mayores a 25 MB en esta ruta.</p>
                  ) : (
                    diskAnalysis.largestFiles.map((f) => (
                      <div
                        key={f.path}
                        className="rounded-lg bg-white/[0.03] px-3 py-2 space-y-0.5 border border-white/[0.04]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[12.5px] font-medium text-[#f3f4f6]">
                            {f.name}
                          </span>
                          <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[#f0b443]">
                            {formatBytes(f.sizeBytes)}
                          </span>
                        </div>
                        <div className="truncate text-[10.5px] font-mono-code text-[#717784]" title={f.path}>
                          {f.path}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DUPLICATE FINDER */}
      {subTab === 'duplicates' && (
        <div className="space-y-4">
          <div className="fluent-card rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[13.5px] font-semibold text-[#f3f4f6]">
                  Buscador de archivos duplicados (SHA-256)
                </h2>
                <p className="text-[12px] text-[#a1a7b3]">
                  Escanea únicamente las carpetas de usuario elegidas y envía los duplicados a la Papelera por defecto.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={minSizeKb}
                  onChange={(e) => setMinSizeKb(Number(e.target.value))}
                  className="fluent-input rounded-lg px-2.5 py-1.5 text-[12px]"
                >
                  <option value={100}>Mín. 100 KB</option>
                  <option value={1024}>Mín. 1 MB</option>
                  <option value={10240}>Mín. 10 MB</option>
                </select>
                <button
                  type="button"
                  onClick={() => handleBrowseFolder('duplicates')}
                  className="fluent-btn-secondary rounded-lg px-3 py-1.5 text-[12px] font-medium"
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
                  className="fluent-btn-primary rounded-lg px-3.5 py-1.5 text-[12px] font-semibold disabled:opacity-50"
                >
                  {scanningDuplicates ? 'Verificando hashes...' : 'Buscar duplicados'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {dupFolders.map((folder) => (
                <span
                  key={folder}
                  className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.055] px-2.5 py-1 text-[11px] font-mono-code text-[#d1d5db]"
                >
                  <span>{folder}</span>
                  <button
                    type="button"
                    onClick={() => setDupFolders((prev) => prev.filter((f) => f !== folder))}
                    className="text-[#717784] hover:text-white"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>

          {duplicateResult && (
            <div className="space-y-3">
              <div className="fluent-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
                <div className="text-[12.5px] text-[#d1d5db] tabular-nums">
                  {duplicateResult.groups.length} grupos encontrados · Espacio desperdiciado:{' '}
                  <span className="font-semibold text-[#f0b443]">
                    {formatBytes(duplicateResult.totalWastedBytes)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={autoSelectDuplicateCopies}
                    className="text-[12px] font-medium text-[#60cdff] hover:underline"
                  >
                    Seleccionar copias sugeridas
                  </button>
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#a1a7b3] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permanentDelete}
                      onChange={(e) => setPermanentDelete(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#f06a78]"
                    />
                    <span>Borrado permanente (sin Papelera)</span>
                  </label>
                  <button
                    id="btn-delete-duplicates"
                    type="button"
                    disabled={deletingDuplicates || checkedDupList.length === 0}
                    onClick={() => {
                      onDeleteDuplicates(checkedDupList, permanentDelete);
                      setSelectedDupPaths({});
                    }}
                    className="fluent-btn-primary rounded-lg px-3.5 py-1.5 text-[12px] font-semibold disabled:opacity-45"
                  >
                    {deletingDuplicates
                      ? 'Eliminando...'
                      : permanentDelete
                        ? `Eliminar (${checkedDupList.length})`
                        : `Enviar a Papelera (${checkedDupList.length})`}
                  </button>
                </div>
              </div>

              {duplicateResult.groups.length === 0 ? (
                <div className="fluent-card rounded-xl p-8 text-center text-[13px] text-[#4cc38a]">
                  ¡No hay archivos duplicados en las carpetas escaneadas!
                </div>
              ) : (
                <div className="space-y-2.5">
                  {duplicateResult.groups.map((group) => (
                    <div key={group.hash} className="fluent-card rounded-xl overflow-hidden">
                      <div className="flex items-center justify-between bg-white/[0.03] px-4 py-2 border-b border-white/[0.06] text-[11.5px]">
                        <span className="font-mono-code text-[#a1a7b3]">
                          SHA-256: {group.hash.slice(0, 14)}…
                        </span>
                        <span className="tabular-nums text-[#e5e7eb]">
                          {formatBytes(group.sizeBytes)} c/u ·{' '}
                          <span className="text-[#f0b443]">
                            {formatBytes(group.wastedBytes)} recuperables
                          </span>
                        </span>
                      </div>
                      <div className="divide-y divide-white/[0.05]">
                        {group.files.map((f) => {
                          const checked = Boolean(selectedDupPaths[f.path]);
                          return (
                            <label
                              key={f.path}
                              className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-white/[0.025] cursor-pointer"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleDuplicatePath(group.hash, f.path)}
                                  className="h-4 w-4 accent-[#60cdff] shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="truncate text-[12.5px] font-medium text-[#f3f4f6]">
                                      {f.name}
                                    </span>
                                    {f.keepRecommended && (
                                      <span className="rounded bg-[#4cc38a]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#4cc38a]">
                                        Original sugerido
                                      </span>
                                    )}
                                  </div>
                                  <div className="truncate text-[11px] font-mono-code text-[#717784]">
                                    {f.folder}
                                  </div>
                                </div>
                              </div>
                              <span className="shrink-0 text-[11px] text-[#717784] tabular-nums">
                                {formatShortDate(f.modified)}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
