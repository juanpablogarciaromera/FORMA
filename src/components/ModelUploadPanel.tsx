import { useRef, useState, type DragEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CloudUpload,
  Copy,
  ExternalLink,
  FolderOpen,
  Globe,
  Lock,
  Upload,
} from 'lucide-react';
import {
  classifyFilesToBundle,
  formatBytes,
  getRotationForProfile,
  LARGE_FILE_THRESHOLD_BYTES,
  normalizeDegrees,
} from '../lib/modelLoader';
import { buildPublicProjectPath } from '../lib/projectStorage';
import {
  DEFAULT_TRANSFORM_SETTINGS,
  type LoadedModelStats,
  type LoadProgress,
  type ModelBundle,
  type ModelTransformSettings,
  type OrientationProfile,
  type SavedProject,
  type SourceUnit,
} from '../types/model3d';

interface ModelUploadPanelProps {
  pendingBundle: ModelBundle | null;
  previewStats: LoadedModelStats | null;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  onSourceUnitChange?: (unit: SourceUnit) => void;
  transformSettings?: ModelTransformSettings;
  onTransformSettingsChange?: (next: ModelTransformSettings) => void;
  onResetTransform?: () => void;
  isPreviewLoading: boolean;
  loadProgress: LoadProgress | null;
  loadError: string | null;
  onPreviewFiles: (files: File[], bypassLargeWarning?: boolean) => Promise<unknown>;
  onSaveProject: (input: {
    name: string;
    description: string;
    documentation: string;
    isPublic: boolean;
  }) => Promise<void>;
  isSaving: boolean;
  saveProgress: { percent: number; label: string } | null;
  saveError: string | null;
  saveSuccessMessage: string | null;
  lastSavedProject: SavedProject | null;
  user: User | null;
  onSignIn: () => Promise<void>;
  onOpenViewer?: () => void;
  onOpenPublicProject?: (project: SavedProject) => void;
}

const STL_IMPORT_SWATCHES = [
  { label: 'Gris neutro', hex: '#9ca3af' },
  { label: 'Marfil', hex: '#e2e8f0' },
  { label: 'Grafito', hex: '#334155' },
  { label: 'Azul', hex: '#2563eb' },
  { label: 'Terracota', hex: '#c2410c' },
] as const;

const ORIENTATION_LABELS: Record<OrientationProfile, string> = {
  blender_z_up: 'Blender Z-Up',
  threejs_y_up: 'Three.js Y-Up',
  original: 'Original',
  custom: 'Personalizada',
};

async function readAllDroppedEntries(dataTransfer: DataTransfer): Promise<File[]> {
  const items = Array.from(dataTransfer.items || []);
  const entries = items
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => Boolean(entry));

  if (entries.length === 0) {
    return Array.from(dataTransfer.files || []);
  }

  const collected: File[] = [];

  const traverseEntry = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      const file = await new Promise<File>((resolve, reject) => {
        fileEntry.file(resolve, reject);
      });
      const rel = prefix ? `${prefix}/${file.name}` : file.name;
      try {
        Object.defineProperty(file, 'webkitRelativePath', { value: rel });
      } catch {
        // Ignore if read-only
      }
      collected.push(file);
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      const readBatch = (): Promise<FileSystemEntry[]> =>
        new Promise((resolve, reject) => reader.readEntries(resolve, reject));

      let batch = await readBatch();
      while (batch.length > 0) {
        for (const child of batch) {
          await traverseEntry(child, prefix ? `${prefix}/${entry.name}` : entry.name);
        }
        batch = await readBatch();
      }
    }
  };

  for (const entry of entries) {
    await traverseEntry(entry, '');
  }
  return collected;
}

export default function ModelUploadPanel({
  pendingBundle,
  previewStats,
  sourceUnit,
  scaleFactor,
  onSourceUnitChange,
  transformSettings,
  onTransformSettingsChange,
  onResetTransform,
  isPreviewLoading,
  loadProgress,
  loadError,
  onPreviewFiles,
  onSaveProject,
  isSaving,
  saveProgress,
  saveError,
  saveSuccessMessage,
  lastSavedProject,
  user,
  onSignIn,
  onOpenViewer,
  onOpenPublicProject,
}: ModelUploadPanelProps) {
  const activeTransform = transformSettings ?? DEFAULT_TRANSFORM_SETTINGS;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectDocumentation, setProjectDocumentation] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);
  const [largeFileQueue, setLargeFileQueue] = useState<{
    files: File[];
    totalBytes: number;
    fileName: string;
  } | null>(null);
  const [localInputError, setLocalInputError] = useState<string | null>(null);

  const handleIncomingFiles = async (files: File[]) => {
    setLocalInputError(null);
    if (files.length === 0) return;

    try {
      const bundle = classifyFilesToBundle(files);
      const baseName = bundle.primaryAsset.fileName.replace(/\.[^/.]+$/, '');
      setProjectName((prev) => prev.trim() || baseName);

      if (bundle.totalSizeBytes > LARGE_FILE_THRESHOLD_BYTES) {
        setLargeFileQueue({
          files,
          totalBytes: bundle.totalSizeBytes,
          fileName: bundle.primaryAsset.fileName,
        });
        return;
      }
      setLargeFileQueue(null);
      await onPreviewFiles(files, false);
    } catch (err) {
      setLocalInputError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = await readAllDroppedEntries(e.dataTransfer);
    await handleIncomingFiles(files);
  };

  const shareUrl =
    lastSavedProject && lastSavedProject.isPublic
      ? `${window.location.origin}${buildPublicProjectPath(lastSavedProject)}`
      : null;

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-5">
      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
          isDragging
            ? 'border-violet-600 bg-violet-50/70'
            : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
        }`}
      >
        <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700">
          <Upload className="h-5 w-5" />
        </div>
        <p className="text-sm font-medium text-slate-900">
          Arrastrá y soltá tus archivos 3D aquí
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Formatos admitidos: GLB, GLTF (+ .bin/texturas), STL y OBJ (+ .mtl y texturas)
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Seleccionar archivos
          </button>
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Seleccionar carpeta
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".glb,.gltf,.stl,.obj,.mtl,.bin,.png,.jpg,.jpeg,.webp,.tga,.bmp"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            void handleIncomingFiles(files);
            e.target.value = '';
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          webkitdirectory=""
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            void handleIncomingFiles(files);
            e.target.value = '';
          }}
        />
      </div>

      {/* Large file warning */}
      {largeFileQueue && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900">
              <p className="font-semibold">Archivo de gran tamaño detectado</p>
              <p className="mt-1">
                El conjunto &quot;{largeFileQueue.fileName}&quot; pesa{' '}
                <span className="font-mono-tabular font-semibold">
                  {formatBytes(largeFileQueue.totalBytes)}
                </span>
                . Modelos superiores a 50 MB pueden requerir más memoria gráfica durante la
                previsualización.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const files = largeFileQueue.files;
                    setLargeFileQueue(null);
                    await onPreviewFiles(files, true);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-amber-700 rounded-md hover:bg-amber-800 cursor-pointer"
                >
                  Continuar de todas formas
                </button>
                <button
                  type="button"
                  onClick={() => setLargeFileQueue(null)}
                  className="px-3 py-1.5 text-xs font-medium text-amber-900 hover:underline cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Loading Progress */}
      {isPreviewLoading && loadProgress && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>{loadProgress.label}</span>
            <span className="font-mono-tabular">{loadProgress.percent}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-violet-600 transition-all duration-150"
              style={{ width: `${loadProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Error Banner */}
      {(localInputError || loadError) && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
          <p className="font-semibold">No se pudo procesar el modelo</p>
          <p className="mt-1 leading-relaxed">{localInputError || loadError}</p>
        </div>
      )}

      {/* Detected Format & Manifest */}
      {pendingBundle && (
        <div className="space-y-4 border-t border-slate-200 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Archivo detectado</h3>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 font-mono-tabular">
                <span className="font-semibold text-violet-700">
                  {pendingBundle.format.toUpperCase()}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(pendingBundle.totalSizeBytes)}</span>
                <span aria-hidden="true">·</span>
                <span>{1 + pendingBundle.companions.length} archivo(s)</span>
              </div>
            </div>
            {onOpenViewer && (
              <button
                type="button"
                onClick={onOpenViewer}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Abrir en visor
              </button>
            )}
          </div>

          {pendingBundle.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 space-y-1">
              {pendingBundle.warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}

          {/* Relative path manifest */}
          <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 bg-white">
            <div className="flex items-center justify-between px-3 py-2 text-xs">
              <span className="font-medium text-slate-900 truncate pr-2">
                {pendingBundle.primaryAsset.relativePath}
              </span>
              <span className="font-mono-tabular text-slate-500 shrink-0">
                Modelo · {formatBytes(pendingBundle.primaryAsset.sizeBytes)}
              </span>
            </div>
            {pendingBundle.companions.map((comp) => (
              <div key={comp.id} className="flex items-center justify-between px-3 py-2 text-xs">
                <span className="text-slate-700 truncate pr-2">{comp.relativePath}</span>
                <span className="font-mono-tabular text-slate-500 shrink-0">
                  {comp.role === 'material'
                    ? 'MTL'
                    : comp.role === 'texture'
                      ? 'Textura'
                      : 'Buffer'}{' '}
                  · {formatBytes(comp.sizeBytes)}
                </span>
              </div>
            ))}
          </div>

          {previewStats && (
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-2.5">
                <div className="text-slate-500">Mallas</div>
                <div className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
                  {previewStats.meshCount}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-2.5">
                <div className="text-slate-500">Triángulos</div>
                <div className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
                  {previewStats.triangleCount.toLocaleString('es-ES')}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-2.5">
                <div className="text-slate-500">Materiales</div>
                <div className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
                  {previewStats.materialCount}
                </div>
              </div>
            </div>
          )}

          {/* Discrete STL Import Configuration Panel (Blender Z-Up / Material / Units) */}
          {pendingBundle.format === 'stl' && previewStats && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs space-y-3">
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-b border-slate-200/80 pb-2.5">
                <div>
                  <span className="text-slate-500">Formato:</span>{' '}
                  <span className="font-mono-tabular font-semibold text-slate-900">STL</span>
                </div>
                <div>
                  <span className="text-slate-500">Orientación:</span>{' '}
                  <span className="font-medium text-slate-900">
                    {ORIENTATION_LABELS[activeTransform.orientationProfile]}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Material:</span>{' '}
                  <span className="font-medium text-slate-900">
                    {activeTransform.stlColor
                      ? 'Color visual'
                      : previewStats.stlHasColors
                        ? `Color disponible${
                            previewStats.stlAlpha < 0.999
                              ? ` (α ${previewStats.stlAlpha.toFixed(2)})`
                              : ''
                          }`
                        : 'Gris neutro'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Unidades:</span>{' '}
                  <span className="font-mono-tabular font-medium text-slate-900">
                    {sourceUnit === 'auto' ? 'Auto' : sourceUnit}
                  </span>
                </div>
              </div>

              {onTransformSettingsChange && (
                <div className="space-y-2.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-medium text-slate-600">
                        Perfil de orientación (Blender / visor)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onResetTransform
                            ? onResetTransform()
                            : onTransformSettingsChange(DEFAULT_TRANSFORM_SETTINGS)
                        }
                        className="text-[11px] font-medium text-slate-600 hover:text-slate-950 underline cursor-pointer"
                      >
                        Restablecer
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'blender_z_up', label: 'Blender (Z-Up)' },
                          { id: 'threejs_y_up', label: 'Three.js (Y-Up)' },
                          { id: 'original', label: 'Original' },
                          { id: 'custom', label: 'Personalizada' },
                        ] as const
                      ).map((prof) => (
                        <button
                          key={prof.id}
                          type="button"
                          onClick={() => {
                            if (prof.id === 'custom') {
                              onTransformSettingsChange({
                                ...activeTransform,
                                orientationProfile: 'custom',
                              });
                            } else {
                              const rot = getRotationForProfile(prof.id);
                              onTransformSettingsChange({
                                ...activeTransform,
                                orientationProfile: prof.id,
                                ...rot,
                              });
                            }
                          }}
                          className={`px-2 py-1.5 text-[11px] font-medium rounded-md border text-left transition-colors cursor-pointer ${
                            activeTransform.orientationProfile === prof.id
                              ? 'border-violet-600 bg-white text-violet-900'
                              : 'border-slate-200 bg-white/70 text-slate-700 hover:bg-white'
                          }`}
                        >
                          {prof.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 90-degree incremental rotation */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { key: 'rotationX', label: 'X' },
                        { key: 'rotationY', label: 'Y' },
                        { key: 'rotationZ', label: 'Z' },
                      ] as const
                    ).map((axis) => (
                      <div
                        key={axis.key}
                        className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-1.5 py-1"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onTransformSettingsChange({
                              ...activeTransform,
                              orientationProfile: 'custom',
                              [axis.key]: normalizeDegrees(activeTransform[axis.key] - 90),
                            })
                          }
                          className="px-1 text-[11px] font-mono-tabular text-slate-500 hover:text-slate-950 cursor-pointer"
                          title={`Rotar ${axis.label} -90°`}
                        >
                          -90
                        </button>
                        <span className="font-mono-tabular text-[11px] font-semibold text-slate-900">
                          {axis.label} {activeTransform[axis.key]}°
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onTransformSettingsChange({
                              ...activeTransform,
                              orientationProfile: 'custom',
                              [axis.key]: normalizeDegrees(activeTransform[axis.key] + 90),
                            })
                          }
                          className="px-1 text-[11px] font-mono-tabular text-slate-500 hover:text-slate-950 cursor-pointer"
                          title={`Rotar ${axis.label} +90°`}
                        >
                          +90
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeTransform.centerModel}
                          onChange={(e) =>
                            onTransformSettingsChange({
                              ...activeTransform,
                              centerModel: e.target.checked,
                            })
                          }
                          className="accent-violet-600 rounded"
                        />
                        Centrar modelo
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeTransform.alignToBase}
                          onChange={(e) =>
                            onTransformSettingsChange({
                              ...activeTransform,
                              alignToBase: e.target.checked,
                            })
                          }
                          className="accent-violet-600 rounded"
                        />
                        Alinear base
                      </label>
                    </div>
                  </div>

                  {/* Units & STL Color */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2">
                    {onSourceUnitChange && (
                      <div className="flex items-center gap-1">
                        {(['mm', 'cm', 'm', 'auto'] as const).map((unit) => (
                          <button
                            key={unit}
                            type="button"
                            onClick={() => onSourceUnitChange(unit)}
                            className={`px-2 py-1 text-[11px] font-mono-tabular rounded-md border cursor-pointer ${
                              sourceUnit === unit
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {unit === 'auto' ? 'Auto' : unit}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onTransformSettingsChange({ ...activeTransform, stlColor: '' })
                        }
                        className={`px-2 py-1 text-[11px] rounded-md border cursor-pointer ${
                          !activeTransform.stlColor
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {previewStats.stlHasColors ? 'Vértices' : 'Gris'}
                      </button>
                      {STL_IMPORT_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() =>
                            onTransformSettingsChange({ ...activeTransform, stlColor: sw.hex })
                          }
                          title={sw.label}
                          aria-label={sw.label}
                          className={`h-4 w-4 rounded border cursor-pointer ${
                            activeTransform.stlColor.toLowerCase() === sw.hex
                              ? 'ring-2 ring-violet-600 border-white'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Color visual STL personalizado"
                        value={activeTransform.stlColor || '#9ca3af'}
                        onChange={(e) =>
                          onTransformSettingsChange({
                            ...activeTransform,
                            stlColor: e.target.value,
                          })
                        }
                        className="h-5 w-5 cursor-pointer rounded border border-slate-200 bg-white p-0"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Discrete GLB fidelity confirmation */}
          {pendingBundle.format === 'glb' && previewStats && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <span className="font-semibold text-slate-900">GLB recomendado para presentación:</span>{' '}
              materiales ({previewStats.materialCount}), texturas ({previewStats.textureCount}) y
              mapas normales ({previewStats.normalMapCount}) preservados sin sobrescritura.
            </div>
          )}

          {/* Save to Firebase Storage + Firestore */}
          {previewStats && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onSaveProject({
                  name: projectName,
                  description: projectDescription,
                  documentation: projectDocumentation,
                  isPublic,
                });
              }}
              className="space-y-3.5 border-t border-slate-200 pt-5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Guardar proyecto</h3>
                <span className="text-xs text-slate-500 font-mono-tabular">
                  Unidad: {sourceUnit} · {scaleFactor.toFixed(1)}×
                </span>
              </div>

              <div>
                <label htmlFor="proj-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Nombre del proyecto
                </label>
                <input
                  id="proj-name"
                  type="text"
                  required
                  maxLength={120}
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Ej. Turbina hidráulica v2"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>

              <div>
                <label htmlFor="proj-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Resumen breve (opcional)
                </label>
                <textarea
                  id="proj-desc"
                  rows={2}
                  maxLength={500}
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  placeholder="Escala original, materiales o notas de revisión"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>

              <div>
                <label htmlFor="proj-docs" className="block text-xs font-medium text-slate-700 mb-1">
                  Documentación técnica adjunta (opcional)
                </label>
                <textarea
                  id="proj-docs"
                  rows={3}
                  maxLength={4000}
                  value={projectDocumentation}
                  onChange={(e) => setProjectDocumentation(e.target.value)}
                  placeholder="Especificaciones, tolerancias, autoría o instrucciones visibles en la página pública del proyecto"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>

              {/* Visibility Toggle */}
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                <div className="flex items-center gap-2 text-xs text-slate-700">
                  {isPublic ? (
                    <Globe className="h-4 w-4 text-violet-600 shrink-0" />
                  ) : (
                    <Lock className="h-4 w-4 text-slate-500 shrink-0" />
                  )}
                  <div>
                    <div className="font-medium text-slate-900">
                      {isPublic ? 'Enlace público habilitado' : 'Proyecto privado'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {isPublic
                        ? 'Cualquiera con el enlace podrá visualizarlo sin iniciar sesión.'
                        : 'Solo visible desde tu cuenta.'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPublic((v) => !v)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isPublic
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {isPublic ? 'Público' : 'Privado'}
                </button>
              </div>

              {saveProgress && isSaving && (
                <div className="rounded-lg border border-violet-200 bg-violet-50 p-3">
                  <div className="flex items-center justify-between text-xs font-medium text-violet-900">
                    <span className="truncate pr-2">{saveProgress.label}</span>
                    <span className="font-mono-tabular">{saveProgress.percent}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-violet-200">
                    <div
                      className="h-full bg-violet-600 transition-all duration-150"
                      style={{ width: `${saveProgress.percent}%` }}
                    />
                  </div>
                </div>
              )}

              {saveError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  {saveError}
                </div>
              )}

              {saveSuccessMessage && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-2">
                  <p>{saveSuccessMessage}</p>
                  {shareUrl && lastSavedProject && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleCopyShareUrl}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white border border-emerald-300 text-emerald-900 rounded-md hover:bg-emerald-100 cursor-pointer"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Enlace copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copiar enlace público
                          </>
                        )}
                      </button>
                      {onOpenPublicProject && (
                        <button
                          type="button"
                          onClick={() => onOpenPublicProject(lastSavedProject)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800 cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Abrir página pública
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {user ? (
                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <CloudUpload className="h-4 w-4" />
                  {isSaving ? 'Subiendo a Firebase Storage...' : 'Guardar en Firebase Storage'}
                </button>
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                  <p>
                    Iniciá sesión con Google para almacenar los archivos originales en Firebase
                    Storage, generar un enlace público y guardar su documentación en Firestore.
                  </p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="mt-2.5 w-full px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Iniciar sesión con Google
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}
