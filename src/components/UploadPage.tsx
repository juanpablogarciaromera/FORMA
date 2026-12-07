import { motion, useReducedMotion } from 'motion/react';
import type { User } from 'firebase/auth';
import { ArrowLeft, Maximize2, SlidersHorizontal } from 'lucide-react';
import type * as THREE from 'three';
import type { AppRoute } from '../lib/router';
import type {
  LoadedModelStats,
  LoadProgress,
  ModelBundle,
  ModelTransformSettings,
  SavedProject,
  SourceUnit,
} from '../types/model3d';
import AtmosphericBackground from './AtmosphericBackground';
import FormaViewport3D from './FormaViewport3D';
import ModelUploadPanel from './ModelUploadPanel';

interface UploadPageProps {
  user: User | null;
  onSignIn: () => Promise<void>;
  onNavigate: (route: AppRoute) => void;
  modelObject: THREE.Group | null;
  animations: THREE.AnimationClip[];
  stats: LoadedModelStats | null;
  modelLabel: string | null;
  pendingBundle: ModelBundle | null;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  onSourceUnitChange: (unit: SourceUnit) => void;
  onScaleFactorChange: (scale: number) => void;
  onResetScale: () => void;
  transformSettings: ModelTransformSettings;
  onTransformSettingsChange: (next: ModelTransformSettings) => void;
  onResetTransform: () => void;
  isLoading: boolean;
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
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export default function UploadPage({
  user,
  onSignIn,
  onNavigate,
  modelObject,
  animations,
  stats,
  modelLabel,
  pendingBundle,
  sourceUnit,
  scaleFactor,
  onSourceUnitChange,
  onScaleFactorChange,
  onResetScale,
  transformSettings,
  onTransformSettingsChange,
  onResetTransform,
  isLoading,
  loadProgress,
  loadError,
  onPreviewFiles,
  onSaveProject,
  isSaving,
  saveProgress,
  saveError,
  saveSuccessMessage,
  lastSavedProject,
}: UploadPageProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -10 }}
      transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
      className="relative min-h-screen w-full flex flex-col text-slate-900"
    >
      <AtmosphericBackground variant="subpage" />

      {/* Header */}
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-6 border-b border-slate-200/80 bg-white/85 px-6">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate({ name: 'home' })}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Inicio
          </button>
          <span className="h-4 w-px bg-slate-200 shrink-0" aria-hidden="true" />
          <button
            type="button"
            onClick={() => onNavigate({ name: 'home' })}
            className="font-display text-base font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
          >
            FORMA
          </button>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              onNavigate({ name: 'editor', projectId: lastSavedProject?.id })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-600 rounded-lg hover:bg-violet-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Abrir en Editor 2.0
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'viewer' })}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Visor rápido
          </button>
        </div>
      </header>

      {/* Split Workspace: Upload Panel + Live 3D Preview */}
      <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-5 sm:p-8 min-h-0">
        <motion.section
          layoutId="forma-action-upload"
          className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white/95 p-5 sm:p-6 shadow-sm overflow-y-auto lg:max-h-[calc(100vh-8rem)]"
        >
          <div className="mb-5">
            <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-950">
              Cargar modelo 3D
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              Seleccioná o arrastrá archivos GLB, GLTF, STL u OBJ (con MTL y texturas) para
              previsualizar en tiempo real antes de guardar.
            </p>
          </div>

          <ModelUploadPanel
            pendingBundle={pendingBundle}
            previewStats={stats}
            sourceUnit={sourceUnit}
            scaleFactor={scaleFactor}
            onSourceUnitChange={onSourceUnitChange}
            transformSettings={transformSettings}
            onTransformSettingsChange={onTransformSettingsChange}
            onResetTransform={onResetTransform}
            isPreviewLoading={isLoading}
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
            onOpenViewer={() => onNavigate({ name: 'viewer' })}
            onOpenPublicProject={(proj) =>
              onNavigate({
                name: 'public-project',
                username: proj.shareUsername,
                projectId: proj.id,
              })
            }
          />
        </motion.section>

        <section className="lg:col-span-7 min-h-[420px] lg:min-h-0 lg:h-[calc(100vh-8rem)] rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
          <FormaViewport3D
            modelObject={modelObject}
            animations={animations}
            stats={stats}
            modelLabel={modelLabel}
            sourceUnit={sourceUnit}
            scaleFactor={scaleFactor}
            onSourceUnitChange={onSourceUnitChange}
            onScaleFactorChange={onScaleFactorChange}
            onResetScale={onResetScale}
            transformSettings={transformSettings}
            onTransformSettingsChange={onTransformSettingsChange}
            onResetTransform={onResetTransform}
            isLoading={isLoading}
            loadingLabel={loadProgress?.label}
            loadingPercent={loadProgress?.percent}
            errorMessage={loadError}
            onOpenUploadDrawer={() => {}}
            hideEmptyAction={true}
          />
        </section>
      </main>
    </motion.div>
  );
}
