import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileBox,
  Globe,
  Layers,
  Lock,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { formatBytes } from '../lib/modelLoader';
import { buildPublicProjectPath } from '../lib/projectStorage';
import { generateSampleFilesForFormat } from '../lib/sampleModels';
import type {
  LoadedModelStats,
  LoadProgress,
  ModelBundle,
  ModelFormat,
  ModelTransformSettings,
  SavedProject,
  SourceUnit,
  ValidationResult,
} from '../types/model3d';
import ModelUploadPanel from './ModelUploadPanel';

export type DrawerTab = 'upload' | 'projects' | 'validate';

interface ModelUploadDrawerProps {
  open: boolean;
  activeTab: DrawerTab;
  onTabChange: (tab: DrawerTab) => void;
  onClose: () => void;

  // Current preview state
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

  // Actions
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

  // Auth & Saved Projects
  user: User | null;
  onSignIn: () => Promise<void>;
  savedProjects: SavedProject[];
  isLoadingProjects: boolean;
  onRefreshProjects: () => Promise<void>;
  onOpenSavedProject: (project: SavedProject) => Promise<void>;
  onOpenPublicProject: (project: SavedProject) => void;
  onToggleVisibility: (project: SavedProject) => Promise<void>;
  onDeleteSavedProject: (project: SavedProject) => Promise<void>;

  // Validation Bench
  onValidateFormat: (format: ModelFormat) => Promise<ValidationResult>;
  validationResults: Record<ModelFormat, ValidationResult | undefined>;
}

export default function ModelUploadDrawer({
  open,
  activeTab,
  onTabChange,
  onClose,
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
  savedProjects,
  isLoadingProjects,
  onRefreshProjects,
  onOpenSavedProject,
  onOpenPublicProject,
  onToggleVisibility,
  onDeleteSavedProject,
  onValidateFormat,
  validationResults,
}: ModelUploadDrawerProps) {
  const [runningValidation, setRunningValidation] = useState<ModelFormat | 'all' | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const handleRunAllValidations = async () => {
    setRunningValidation('all');
    const formats: ModelFormat[] = ['glb', 'gltf', 'stl', 'obj'];
    for (const fmt of formats) {
      await onValidateFormat(fmt);
    }
    setRunningValidation(null);
  };

  const handleRunSingleValidation = async (format: ModelFormat) => {
    setRunningValidation(format);
    await onValidateFormat(format);
    setRunningValidation(null);
  };

  const handleLoadSampleIntoUpload = async (format: ModelFormat) => {
    const files = await generateSampleFilesForFormat(format);
    await onPreviewFiles(files, false);
    onTabChange('upload');
  };

  const handleCopyProjectLink = async (project: SavedProject) => {
    const url = `${window.location.origin}${buildPublicProjectPath(project)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(project.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === project.id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <aside
      aria-label="Panel de carga y gestión de modelos 3D"
      className="fixed top-14 right-0 bottom-0 z-30 w-full max-w-md border-l border-slate-200 bg-white shadow-xl flex flex-col"
    >
      {/* Header + Tabs */}
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onTabChange('upload')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'upload'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Cargar modelo
          </button>
          <button
            type="button"
            onClick={() => onTabChange('projects')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'projects'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Proyectos
          </button>
          <button
            type="button"
            onClick={() => onTabChange('validate')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'validate'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Validación
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
          aria-label="Cerrar panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
        {activeTab === 'upload' && (
          <ModelUploadPanel
            pendingBundle={pendingBundle}
            previewStats={previewStats}
            sourceUnit={sourceUnit}
            scaleFactor={scaleFactor}
            onSourceUnitChange={onSourceUnitChange}
            transformSettings={transformSettings}
            onTransformSettingsChange={onTransformSettingsChange}
            onResetTransform={onResetTransform}
            isPreviewLoading={isPreviewLoading}
            loadProgress={loadProgress}
            loadError={loadError}
            onPreviewFiles={onPreviewFiles}
            onSaveProject={onSaveProject}
            isSaving={isSaving}
            saveProgress={saveProgress}
            saveError={saveError}
            saveSuccessMessage={saveSuccessMessage}
            lastSavedProject={lastSavedProject}
            user={user}
            onSignIn={onSignIn}
            onOpenViewer={onClose}
            onOpenPublicProject={onOpenPublicProject}
          />
        )}

        {activeTab === 'projects' && (
          <div className="space-y-4">
            {!user ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center">
                <Layers className="mx-auto h-6 w-6 text-slate-500" />
                <h3 className="mt-2 text-sm font-semibold text-slate-900">
                  Proyectos almacenados en Firebase
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Los archivos 3D originales (incluidos MTL y texturas) se guardan en Firebase
                  Storage y sus referencias de ruta y enlaces públicos en Firestore.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Iniciar sesión con Google
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Tus proyectos 3D</h3>
                    <p className="text-xs text-slate-500">{user.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={onRefreshProjects}
                    disabled={isLoadingProjects}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    {isLoadingProjects ? 'Actualizando...' : 'Actualizar'}
                  </button>
                </div>

                {savedProjects.length === 0 && !isLoadingProjects ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600">
                    Aún no tenés proyectos guardados. Cargá y previsualizá un modelo para guardarlo
                    en Firebase Storage.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                    {savedProjects.map((proj) => (
                      <div key={proj.id} className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {proj.name}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 font-mono-tabular">
                              <span className="font-medium text-violet-700">
                                {proj.format.toUpperCase()}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{formatBytes(proj.primarySizeBytes)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{1 + proj.companionCount} archivo(s)</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onToggleVisibility(proj)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                              title={proj.isPublic ? 'Público (clic para hacer privado)' : 'Privado (clic para publicar)'}
                            >
                              {proj.isPublic ? (
                                <Globe className="h-3.5 w-3.5 text-violet-600" />
                              ) : (
                                <Lock className="h-3.5 w-3.5 text-slate-400" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSavedProject(proj)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                              title="Eliminar proyecto"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {proj.description && (
                          <p className="text-xs text-slate-600 line-clamp-2">{proj.description}</p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-xs text-slate-500 font-mono-tabular">
                            {proj.boundsWidth.toFixed(1)} × {proj.boundsHeight.toFixed(1)} ×{' '}
                            {proj.boundsDepth.toFixed(1)} ({proj.sourceUnit})
                          </span>
                          <div className="flex items-center gap-1.5">
                            {proj.isPublic && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyProjectLink(proj)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                                  title="Copiar enlace público"
                                >
                                  {copiedId === proj.id ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenPublicProject(proj)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                                  title="Ver página pública"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenSavedProject(proj)}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              Abrir en visor
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'validate' && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Banco de validación multiformato
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Probá individualmente los cuatro cargadores reales (GLTFLoader, STLLoader,
                OBJLoader + MTLLoader + textura) verificando geometría, materiales, centrado y
                escala en el visor.
              </p>
            </div>

            <button
              type="button"
              onClick={handleRunAllValidations}
              disabled={runningValidation !== null}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {runningValidation === 'all'
                ? 'Validando los 4 formatos...'
                : 'Validar los 4 formatos secuencialmente'}
            </button>

            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
              {(
                [
                  {
                    format: 'glb',
                    title: 'GLB (GLTFLoader binario)',
                    desc: 'Ensamblaje mecánico PBR con materiales metálicos y sombras.',
                  },
                  {
                    format: 'gltf',
                    title: 'GLTF (GLTFLoader JSON)',
                    desc: 'Pabellón arquitectónico con vidrio translúcido y múltiples mallas.',
                  },
                  {
                    format: 'stl',
                    title: 'STL (STLLoader binario)',
                    desc: 'Rotor en escala milimétrica (120 mm) con material neutro y normales.',
                  },
                  {
                    format: 'obj',
                    title: 'OBJ + MTL + Textura',
                    desc: 'Monolito con mapeo UV, archivo .mtl y textura en subcarpeta.',
                  },
                ] as const
              ).map((item) => {
                const res = validationResults[item.format];
                const isBusy = runningValidation === item.format || runningValidation === 'all';
                return (
                  <div key={item.format} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                          <FileBox className="h-3.5 w-3.5 text-slate-500" />
                          <span>{item.title}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600">{item.desc}</p>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRunSingleValidation(item.format)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-800 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isBusy ? 'Probando...' : 'Probar'}
                      </button>
                    </div>

                    {res && (
                      <div
                        className={`rounded-lg p-2.5 text-xs ${
                          res.passed
                            ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                            : 'bg-red-50 border border-red-200 text-red-900'
                        }`}
                      >
                        <div className="flex items-center justify-between font-medium">
                          <span className="flex items-center gap-1.5">
                            {res.passed ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
                            )}
                            {res.passed ? 'Validado en visor' : 'Error de validación'}
                          </span>
                          <span className="font-mono-tabular">{res.durationMs} ms</span>
                        </div>
                        {res.stats && (
                          <div className="mt-1 font-mono-tabular text-[11px] text-emerald-800">
                            {res.stats.meshCount} mallas ·{' '}
                            {res.stats.triangleCount.toLocaleString('es-ES')} triángulos ·{' '}
                            {res.stats.materialCount} mat. · {res.stats.textureCount} tex.
                          </div>
                        )}
                        {res.error && <div className="mt-1">{res.error}</div>}
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleLoadSampleIntoUpload(item.format)}
                        className="text-[11px] font-medium text-violet-700 hover:underline cursor-pointer"
                      >
                        Enviar muestra a pestaña Cargar modelo →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
