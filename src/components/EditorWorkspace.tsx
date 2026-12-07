import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Box,
  Check,
  FolderOpen,
  Layers,
  Rocket,
  Save,
  Send,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import type * as THREE from 'three';
import { computeOrientedBounds } from '../lib/modelLoader';
import {
  createFolderTextItem,
  createProjectFolder,
  deleteFolderItem,
  deleteProjectFolder,
  fetchEditorProjectById,
  publishProjectSnapshot,
  reorderFolderItems,
  reorderProjectFolders,
  replaceFolderItemFile,
  replaceProjectModelAssets,
  saveEditorDraftState,
  updateFolderItem,
  updateProjectFolder,
  uploadFolderFileItem,
} from '../lib/projectStorage';
import type { AppRoute } from '../lib/router';
import {
  DEFAULT_CAMERA_SETTINGS,
  DEFAULT_ENVIRONMENT_SETTINGS,
  DEFAULT_LIGHTING_SETTINGS,
  DEFAULT_TRANSFORM_SETTINGS,
  DEFAULT_VIEWER_SETTINGS,
  type CameraSettings,
  type EnvironmentSettings,
  type FolderIconId,
  type FolderItem,
  type FolderItemType,
  type LightingSettings,
  type LoadedModelStats,
  type LoadProgress,
  type ModelBundle,
  type ModelTransformSettings,
  type ProjectFolder,
  type PublicationStatus,
  type SavedProject,
  type SourceUnit,
  type ViewerSettings,
} from '../types/model3d';
import EditorContentPanel from './EditorContentPanel';
import EditorLightingPanel from './EditorLightingPanel';
import EditorPublishPanel from './EditorPublishPanel';
import EditorScenePanel from './EditorScenePanel';
import FormaViewport3D, { type FormaViewportHandle } from './FormaViewport3D';
import VisitorGalleryShell from './VisitorGalleryShell';

export type EditorSection = 'scene' | 'lighting' | 'content' | 'publish';

interface EditorWorkspaceProps {
  user: User | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNavigate: (route: AppRoute) => void;
  routeProjectId?: string;
  modelObject: THREE.Group | null;
  animations: THREE.AnimationClip[];
  stats: LoadedModelStats | null;
  modelLabel: string | null;
  pendingBundle: ModelBundle | null;
  activeProject: SavedProject | null;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  transformSettings: ModelTransformSettings;
  isLoadingModel: boolean;
  loadProgress: LoadProgress | null;
  loadError: string | null;
  savedProjects: SavedProject[];
  onPreviewFiles: (files: File[]) => Promise<ModelBundle | undefined>;
  onOpenSavedProjectInEditor: (project: SavedProject) => Promise<void>;
  onCreateInitialDraftProject: (overrides: {
    name: string;
    category: string;
    authorName: string;
    description: string;
    documentation: string;
    viewerSettings: ViewerSettings;
    cameraSettings: CameraSettings;
    lightingSettings: LightingSettings;
    environmentSettings: EnvironmentSettings;
  }) => Promise<SavedProject>;
  onSourceUnitChange: (unit: SourceUnit) => void;
  onScaleFactorChange: (scale: number) => void;
  onResetScale: () => void;
  onTransformSettingsChange: (next: ModelTransformSettings) => void;
  onResetTransform: () => void;
  onRefreshProjects: () => Promise<void>;
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export default function EditorWorkspace({
  user,
  onSignIn,
  onSignOut,
  onNavigate,
  routeProjectId,
  modelObject,
  animations,
  stats,
  modelLabel,
  pendingBundle,
  activeProject,
  sourceUnit,
  scaleFactor,
  transformSettings,
  isLoadingModel,
  loadProgress,
  loadError,
  savedProjects,
  onPreviewFiles,
  onOpenSavedProjectInEditor,
  onCreateInitialDraftProject,
  onSourceUnitChange,
  onScaleFactorChange,
  onResetScale,
  onTransformSettingsChange,
  onResetTransform,
  onRefreshProjects,
}: EditorWorkspaceProps) {
  const prefersReducedMotion = useReducedMotion();
  const viewportRef = useRef<FormaViewportHandle | null>(null);

  const [activeSection, setActiveSection] = useState<EditorSection>('scene');
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);

  // Studio configuration state (Draft)
  const [viewerSettings, setViewerSettings] = useState<ViewerSettings>(DEFAULT_VIEWER_SETTINGS);
  const [cameraSettings, setCameraSettings] = useState<CameraSettings>(DEFAULT_CAMERA_SETTINGS);
  const [liveCamera, setLiveCamera] = useState<CameraSettings | null>(null);
  const [lightingSettings, setLightingSettings] =
    useState<LightingSettings>(DEFAULT_LIGHTING_SETTINGS);
  const [environmentSettings, setEnvironmentSettings] = useState<EnvironmentSettings>(
    DEFAULT_ENVIRONMENT_SETTINGS,
  );

  // Metadata state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [description, setDescription] = useState('');
  const [documentation, setDocumentation] = useState('');
  const [isPublic, setIsPublic] = useState(true);

  // Publication & Draft tracking
  const [shareId, setShareId] = useState<string | null>(null);
  const [publicationStatus, setPublicationStatus] = useState<PublicationStatus>('draft');
  const [publishedVersion, setPublishedVersion] = useState(0);
  const [draftVersion, setDraftVersion] = useState(1);

  // Folders & Documentation Items
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [items, setItems] = useState<FolderItem[]>([]);

  // Operation feedback
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isReplacingModel, setIsReplacingModel] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [visitorPreviewOpen, setVisitorPreviewOpen] = useState(false);

  // Sync studio state when activeProject changes
  const hydratedProjectIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (routeProjectId && user && activeProject?.id !== routeProjectId) {
      const found = savedProjects.find((p) => p.id === routeProjectId);
      if (found) {
        void onOpenSavedProjectInEditor(found);
      }
    }
  }, [routeProjectId, user, activeProject?.id, savedProjects, onOpenSavedProjectInEditor]);

  useEffect(() => {
    if (!activeProject) {
      if (modelLabel && !title) {
        setTitle(modelLabel.replace(/\.[^/.]+$/, ''));
      }
      if (user?.displayName && !authorName) {
        setAuthorName(user.displayName);
      }
      return;
    }

    if (hydratedProjectIdRef.current === activeProject.id) return;
    hydratedProjectIdRef.current = activeProject.id;

    setTitle(activeProject.name);
    setCategory(activeProject.category ?? '');
    setAuthorName(
      activeProject.authorName || user?.displayName || activeProject.shareUsername || '',
    );
    setDescription(activeProject.description || '');
    setDocumentation(activeProject.documentation || '');
    setIsPublic(activeProject.publishedVersion ? activeProject.isPublic : true);
    setShareId(activeProject.shareId ?? null);
    setPublicationStatus(activeProject.publicationStatus ?? 'draft');
    setPublishedVersion(activeProject.publishedVersion ?? 0);
    setDraftVersion(activeProject.draftVersion ?? 1);

    setViewerSettings(
      activeProject.viewerSettings ?? {
        ...DEFAULT_VIEWER_SETTINGS,
        sourceUnit: activeProject.sourceUnit,
        scaleFactor: activeProject.scaleFactor,
      },
    );
    setCameraSettings(activeProject.cameraSettings ?? DEFAULT_CAMERA_SETTINGS);
    setLightingSettings(activeProject.lightingSettings ?? DEFAULT_LIGHTING_SETTINGS);
    setEnvironmentSettings(
      activeProject.environmentSettings ?? DEFAULT_ENVIRONMENT_SETTINGS,
    );

    if (user && user.uid === activeProject.ownerId) {
      void fetchEditorProjectById(activeProject.id)
        .then((res) => {
          setFolders(res.folders);
          setItems(res.items);
        })
        .catch(() => {
          setFolders([]);
          setItems([]);
        });
    }
  }, [activeProject, modelLabel, title, authorName, user]);

  const markPendingIfPublished = useCallback(() => {
    setDraftVersion((v) => v + 1);
    setPublicationStatus((prev) => (prev === 'published' ? 'pending_changes' : prev));
  }, []);

  const ensureDraftProject = useCallback(async (): Promise<SavedProject> => {
    if (activeProject) return activeProject;
    if (!pendingBundle || !stats) {
      throw new Error('Cargá primero un modelo 3D antes de guardar el proyecto.');
    }
    const created = await onCreateInitialDraftProject({
      name: title.trim() || pendingBundle.primaryAsset.fileName.replace(/\.[^/.]+$/, ''),
      category,
      authorName: authorName.trim() || user?.displayName || '',
      description,
      documentation,
      viewerSettings: { ...viewerSettings, sourceUnit, scaleFactor },
      cameraSettings,
      lightingSettings,
      environmentSettings,
    });
    hydratedProjectIdRef.current = created.id;
    setShareId(created.shareId ?? null);
    return created;
  }, [
    activeProject,
    pendingBundle,
    stats,
    onCreateInitialDraftProject,
    title,
    category,
    authorName,
    description,
    documentation,
    viewerSettings,
    sourceUnit,
    scaleFactor,
    cameraSettings,
    lightingSettings,
    environmentSettings,
    user?.displayName,
  ]);

  const handleSaveDraft = useCallback(async () => {
    if (!user) {
      await onSignIn();
      return;
    }
    setIsSavingDraft(true);
    setPublishError(null);
    try {
      const proj = await ensureDraftProject();
      const nextStatus: PublicationStatus =
        publishedVersion > 0 ? 'pending_changes' : 'draft';
      const orientedBounds = modelObject
        ? computeOrientedBounds(
            modelObject,
            transformSettings.rotationX,
            transformSettings.rotationY,
            transformSettings.rotationZ,
          )
        : undefined;
      const ensuredShareId = await saveEditorDraftState(proj.id, {
        name: title || proj.name,
        category,
        authorName,
        description,
        documentation,
        isPublic,
        sourceUnit,
        scaleFactor,
        transformSettings,
        viewerSettings: { ...viewerSettings, sourceUnit, scaleFactor },
        cameraSettings,
        lightingSettings,
        environmentSettings,
        orientedBounds,
        publicationStatus: nextStatus,
        draftVersion: draftVersion + 1,
        shareId: shareId ?? proj.shareId,
      });
      setShareId(ensuredShareId);
      setPublicationStatus(nextStatus);
      setDraftNotice('Borrador guardado');
      window.setTimeout(() => setDraftNotice(null), 2400);
      await onRefreshProjects();
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSavingDraft(false);
    }
  }, [
    user,
    onSignIn,
    ensureDraftProject,
    publishedVersion,
    modelObject,
    transformSettings,
    title,
    category,
    authorName,
    description,
    documentation,
    isPublic,
    sourceUnit,
    scaleFactor,
    viewerSettings,
    cameraSettings,
    lightingSettings,
    environmentSettings,
    draftVersion,
    shareId,
    onRefreshProjects,
  ]);

  const handlePublish = useCallback(async () => {
    if (!user) {
      await onSignIn();
      return;
    }
    if (!modelObject || !stats) {
      setPublishError('Debés tener un modelo 3D cargado para poder publicar.');
      return;
    }

    setIsPublishing(true);
    setPublishError(null);

    try {
      const proj = await ensureDraftProject();
      const orientedBounds = computeOrientedBounds(
        modelObject,
        transformSettings.rotationX,
        transformSettings.rotationY,
        transformSettings.rotationZ,
      );

      const res = await publishProjectSnapshot({
        project: {
          ...proj,
          shareId: shareId ?? proj.shareId,
          publishedVersion,
        },
        name: title || proj.name,
        category,
        authorName,
        description,
        documentation,
        isPublic,
        sourceUnit,
        scaleFactor,
        transformSettings,
        viewerSettings: { ...viewerSettings, sourceUnit, scaleFactor },
        cameraSettings,
        lightingSettings,
        environmentSettings,
        orientedBounds,
      });

      setShareId(res.shareId);
      setPublishedVersion(res.publishedVersion);
      setPublicationStatus('published');
      setDraftNotice(`Publicado v${res.publishedVersion}`);
      window.setTimeout(() => setDraftNotice(null), 2800);
      await onRefreshProjects();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPublishError(msg);
      setPublicationStatus('publish_error');
    } finally {
      setIsPublishing(false);
    }
  }, [
    user,
    onSignIn,
    modelObject,
    stats,
    ensureDraftProject,
    transformSettings,
    shareId,
    publishedVersion,
    title,
    category,
    authorName,
    description,
    documentation,
    isPublic,
    sourceUnit,
    scaleFactor,
    viewerSettings,
    cameraSettings,
    lightingSettings,
    environmentSettings,
    onRefreshProjects,
  ]);

  const handleSelectModelFiles = async (files: File[]) => {
    const bundle = await onPreviewFiles(files);
    if (!bundle) return;

    if (activeProject && user && stats) {
      setIsReplacingModel(true);
      try {
        const bounds = modelObject
          ? computeOrientedBounds(
              modelObject,
              transformSettings.rotationX,
              transformSettings.rotationY,
              transformSettings.rotationZ,
            )
          : stats.rawBounds;
        await replaceProjectModelAssets(
          activeProject.id,
          activeProject.storagePrefix,
          bundle,
          stats,
          bounds,
          draftVersion + 1,
        );
        markPendingIfPublished();
      } catch (err) {
        setPublishError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsReplacingModel(false);
      }
    }
  };

  const handleSaveInitialCamera = () => {
    if (!viewportRef.current) return;
    const captured = viewportRef.current.captureCamera();
    setCameraSettings(captured);
    markPendingIfPublished();
    setDraftNotice('Vista inicial capturada');
    window.setTimeout(() => setDraftNotice(null), 1800);
  };

  const handleResetInitialCamera = () => {
    const resetCam: CameraSettings = {
      ...DEFAULT_CAMERA_SETTINGS,
      hasCustomInitialView: false,
    };
    setCameraSettings(resetCam);
    viewportRef.current?.framePreset('iso', false);
    markPendingIfPublished();
  };

  const nonEmptyFolders = folders.filter((f) => items.some((it) => it.folderId === f.id));

  const sections: Array<{ id: EditorSection; label: string; icon: typeof Box }> = [
    { id: 'scene', label: 'Escena', icon: Box },
    { id: 'lighting', label: 'Iluminación', icon: Sun },
    { id: 'content', label: 'Contenido', icon: Layers },
    { id: 'publish', label: 'Publicar', icon: Send },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0.1 : 0.3, ease: EASE_OUT_EXPO }}
      className="flex h-screen w-screen flex-col overflow-hidden bg-[#F3F4F6] text-slate-900"
    >
      {/* Editor Top Studio Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 z-40">
        <div className="flex items-center gap-3 min-w-0">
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
          <span className="hidden sm:inline text-slate-300">/</span>
          <span className="hidden sm:inline text-xs font-medium text-slate-600 truncate max-w-[200px]">
            {title || modelLabel || 'Estudio 3D'}
          </span>

          {savedProjects.length > 0 && (
            <button
              type="button"
              onClick={() => setProjectPickerOpen((v) => !v)}
              className="hidden md:inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <FolderOpen className="h-3 w-3 text-violet-600" />
              Mis proyectos ({savedProjects.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {draftNotice && (
            <span className="hidden lg:inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
              <Check className="h-3.5 w-3.5" />
              {draftNotice}
            </span>
          )}

          {publicationStatus === 'pending_changes' && !draftNotice && (
            <span className="hidden lg:inline text-[11px] font-medium text-amber-700">
              Cambios sin publicar
            </span>
          )}

          <button
            type="button"
            disabled={!modelObject || isSavingDraft}
            onClick={() => void handleSaveDraft()}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5 text-slate-600" />
            {isSavingDraft ? 'Guardando...' : 'Guardar borrador'}
          </button>

          <button
            type="button"
            disabled={!modelObject || isPublishing}
            onClick={() => void handlePublish()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Rocket className="h-3.5 w-3.5" />
            {isPublishing ? 'Publicando...' : 'Publicar'}
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="hidden md:inline-flex px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
              title={user.email || ''}
            >
              Salir
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="px-3 py-1.5 text-xs font-medium text-white bg-slate-950 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Iniciar sesión
            </button>
          )}
        </div>
      </header>

      {/* Saved Projects Switcher Popover */}
      {projectPickerOpen && (
        <div className="fixed top-14 left-4 z-50 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
            <span className="text-xs font-semibold text-slate-900">Tus proyectos guardados</span>
            <button
              type="button"
              onClick={() => setProjectPickerOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {savedProjects.map((proj) => (
              <button
                key={proj.id}
                type="button"
                onClick={() => {
                  setProjectPickerOpen(false);
                  hydratedProjectIdRef.current = null;
                  void onOpenSavedProjectInEditor(proj);
                }}
                className={`w-full py-2 px-2 text-left rounded-lg hover:bg-slate-50 cursor-pointer ${
                  activeProject?.id === proj.id ? 'bg-violet-50' : ''
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 truncate">{proj.name}</div>
                <div className="font-mono-tabular text-[10px] text-slate-500">
                  {proj.format.toUpperCase()} ·{' '}
                  {proj.publishedVersion ? `Publicado v${proj.publishedVersion}` : 'Borrador'}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Studio Body: Left Navigation Rail + Active Panel + Central 3D Viewport */}
      <div className="relative flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* Left Navigation Rail + Drawer Panel */}
        <aside
          className={`flex shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white z-30 transition-all ${
            panelCollapsed ? 'lg:w-14' : 'w-full lg:w-[400px] max-h-[46vh] lg:max-h-none'
          }`}
        >
          {/* Section Rail */}
          <nav
            aria-label="Secciones del editor"
            className="flex lg:flex-col items-center justify-around lg:justify-start gap-1 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 p-1.5 lg:w-16 shrink-0"
          >
            {sections.map((sec) => {
              const Icon = sec.icon;
              const isActive = activeSection === sec.id && !panelCollapsed;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(sec.id);
                    setPanelCollapsed(false);
                  }}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-[10px] font-medium transition-colors cursor-pointer lg:w-full ${
                    isActive
                      ? 'bg-violet-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-950'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{sec.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setPanelCollapsed((v) => !v)}
              className="hidden lg:flex mt-auto flex-col items-center gap-1 rounded-xl px-2 py-2 text-[10px] text-slate-500 hover:bg-slate-200/70 cursor-pointer w-full"
              title={panelCollapsed ? 'Expandir herramientas' : 'Contraer panel'}
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>{panelCollapsed ? 'Abrir' : 'Ocultar'}</span>
            </button>
          </nav>

          {/* Active Section Tool Panel */}
          {!panelCollapsed && (
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
              {activeSection === 'scene' && (
                <EditorScenePanel
                  modelLabel={modelLabel}
                  stats={stats}
                  sourceUnit={sourceUnit}
                  scaleFactor={scaleFactor}
                  transformSettings={transformSettings}
                  viewerSettings={viewerSettings}
                  cameraSettings={cameraSettings}
                  liveCamera={liveCamera}
                  isUploadingModel={isReplacingModel}
                  onSelectModelFiles={(files) => void handleSelectModelFiles(files)}
                  onSourceUnitChange={(u) => {
                    onSourceUnitChange(u);
                    setViewerSettings((prev) => ({ ...prev, sourceUnit: u }));
                    markPendingIfPublished();
                  }}
                  onScaleFactorChange={(s) => {
                    onScaleFactorChange(s);
                    setViewerSettings((prev) => ({ ...prev, scaleFactor: s }));
                    markPendingIfPublished();
                  }}
                  onTransformChange={(next) => {
                    onTransformSettingsChange(next);
                    markPendingIfPublished();
                  }}
                  onViewerChange={(next) => {
                    setViewerSettings(next);
                    markPendingIfPublished();
                  }}
                  onSaveInitialCamera={handleSaveInitialCamera}
                  onResetInitialCamera={handleResetInitialCamera}
                  onCameraFovChange={(fov) => {
                    setCameraSettings((prev) => ({ ...prev, fov }));
                    markPendingIfPublished();
                  }}
                />
              )}

              {activeSection === 'lighting' && (
                <EditorLightingPanel
                  lightingSettings={lightingSettings}
                  environmentSettings={environmentSettings}
                  viewerSettings={viewerSettings}
                  onLightingChange={(next) => {
                    setLightingSettings(next);
                    markPendingIfPublished();
                  }}
                  onEnvironmentChange={(next) => {
                    setEnvironmentSettings(next);
                    markPendingIfPublished();
                  }}
                  onViewerChange={(next) => {
                    setViewerSettings(next);
                    markPendingIfPublished();
                  }}
                />
              )}

              {activeSection === 'content' && (
                <EditorContentPanel
                  projectId={activeProject?.id ?? null}
                  isAuthenticated={Boolean(user)}
                  hasLoadedModel={Boolean(modelObject && stats)}
                  folders={folders}
                  items={items}
                  onSignIn={onSignIn}
                  onInitializeDraftProject={async () => {
                    await ensureDraftProject();
                  }}
                  onCreateFolder={async (name: string, icon: FolderIconId) => {
                    const proj = await ensureDraftProject();
                    const created = await createProjectFolder(proj.id, {
                      name,
                      icon,
                      order: folders.length,
                    });
                    setFolders((prev) => [...prev, created]);
                    markPendingIfPublished();
                  }}
                  onUpdateFolder={async (folderId, name, icon, order) => {
                    if (!activeProject) return;
                    await updateProjectFolder(activeProject.id, folderId, {
                      name,
                      icon,
                      order,
                    });
                    setFolders((prev) =>
                      prev.map((f) => (f.id === folderId ? { ...f, name, icon, order } : f)),
                    );
                    markPendingIfPublished();
                  }}
                  onReorderFolders={async (ordered) => {
                    if (!activeProject) return;
                    const normalized = ordered.map((f, idx) => ({ ...f, order: idx }));
                    setFolders(normalized);
                    await reorderProjectFolders(activeProject.id, normalized);
                    markPendingIfPublished();
                  }}
                  onDeleteFolder={async (folderId) => {
                    if (!activeProject) return;
                    const inFolder = items.filter((it) => it.folderId === folderId);
                    await deleteProjectFolder(activeProject.id, folderId, inFolder);
                    setFolders((prev) => prev.filter((f) => f.id !== folderId));
                    setItems((prev) => prev.filter((it) => it.folderId !== folderId));
                    markPendingIfPublished();
                  }}
                  onUploadFiles={async (folderId, files, defaultImageType, onFileProgress) => {
                    if (!activeProject) return;
                    let orderCounter = items.filter((it) => it.folderId === folderId).length;
                    for (const file of files) {
                      const ext = file.name.split('.').pop()?.toLowerCase() || '';
                      const isPdf = ext === 'pdf' || file.type === 'application/pdf';
                      const itemType: Exclude<FolderItemType, 'text'> = isPdf
                        ? 'pdf'
                        : defaultImageType;
                      const created = await uploadFolderFileItem(
                        activeProject.id,
                        folderId,
                        file,
                        itemType,
                        orderCounter++,
                        (pct) => onFileProgress(file.name, pct),
                      );
                      setItems((prev) => [...prev, created]);
                    }
                    markPendingIfPublished();
                  }}
                  onCreateTextItem={async (folderId, itemTitle, content) => {
                    if (!activeProject) return;
                    const order = items.filter((it) => it.folderId === folderId).length;
                    const created = await createFolderTextItem(activeProject.id, folderId, {
                      title: itemTitle,
                      content,
                      order,
                    });
                    setItems((prev) => [...prev, created]);
                    markPendingIfPublished();
                  }}
                  onUpdateItem={async (item, updates) => {
                    if (!activeProject) return;
                    const updated = await updateFolderItem(activeProject.id, item, updates);
                    setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
                    markPendingIfPublished();
                  }}
                  onReplaceItemFile={async (item, file) => {
                    if (!activeProject) return;
                    const isPdf =
                      file.name.toLowerCase().endsWith('.pdf') ||
                      file.type === 'application/pdf';
                    const nextType: Exclude<FolderItemType, 'text'> = isPdf
                      ? 'pdf'
                      : item.type === 'pdf' || item.type === 'text'
                        ? 'image'
                        : item.type;
                    const updated = await replaceFolderItemFile(
                      activeProject.id,
                      item,
                      file,
                      nextType,
                    );
                    setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
                    markPendingIfPublished();
                  }}
                  onReorderItems={async (ordered) => {
                    if (!activeProject) return;
                    const updatedMap = new Map(
                      ordered.map((it, idx) => [it.id, { ...it, order: idx }]),
                    );
                    setItems((prev) => prev.map((it) => updatedMap.get(it.id) ?? it));
                    await reorderFolderItems(activeProject.id, ordered);
                    markPendingIfPublished();
                  }}
                  onDeleteItem={async (item) => {
                    if (!activeProject) return;
                    await deleteFolderItem(activeProject.id, item);
                    setItems((prev) => prev.filter((it) => it.id !== item.id));
                    markPendingIfPublished();
                  }}
                />
              )}

              {activeSection === 'publish' && (
                <EditorPublishPanel
                  title={title}
                  category={category}
                  authorName={authorName}
                  description={description}
                  documentation={documentation}
                  isPublic={isPublic}
                  shareId={shareId}
                  publicationStatus={publicationStatus}
                  publishedVersion={publishedVersion}
                  hasLoadedModel={Boolean(modelObject && stats)}
                  isAuthenticated={Boolean(user)}
                  isPublishing={isPublishing}
                  publishError={publishError}
                  nonEmptyFoldersCount={nonEmptyFolders.length}
                  totalItemsCount={items.length}
                  onTitleChange={(v) => {
                    setTitle(v);
                    markPendingIfPublished();
                  }}
                  onCategoryChange={(v) => {
                    setCategory(v);
                    markPendingIfPublished();
                  }}
                  onAuthorChange={(v) => {
                    setAuthorName(v);
                    markPendingIfPublished();
                  }}
                  onDescriptionChange={(v) => {
                    setDescription(v);
                    markPendingIfPublished();
                  }}
                  onDocumentationChange={(v) => {
                    setDocumentation(v);
                    markPendingIfPublished();
                  }}
                  onIsPublicChange={(v) => {
                    setIsPublic(v);
                    markPendingIfPublished();
                  }}
                  onSignIn={onSignIn}
                  onPublish={handlePublish}
                  onOpenVisitorPreview={() => setVisitorPreviewOpen(true)}
                  onOpenLiveVisitorRoute={(sid) =>
                    onNavigate({ name: 'public-share', shareId: sid })
                  }
                />
              )}
            </div>
          )}
        </aside>

        {/* Central Dominant 3D Viewport */}
        <main className="relative flex-1 min-h-0">
          <FormaViewport3D
            ref={viewportRef}
            mode="editor"
            modelObject={modelObject}
            animations={animations}
            stats={stats}
            modelLabel={title || modelLabel}
            sourceUnit={sourceUnit}
            scaleFactor={scaleFactor}
            onSourceUnitChange={onSourceUnitChange}
            onScaleFactorChange={onScaleFactorChange}
            onResetScale={onResetScale}
            transformSettings={transformSettings}
            onTransformSettingsChange={onTransformSettingsChange}
            onResetTransform={onResetTransform}
            viewerSettings={{ ...viewerSettings, sourceUnit, scaleFactor }}
            cameraSettings={cameraSettings}
            lightingSettings={lightingSettings}
            environmentSettings={environmentSettings}
            onCameraMove={setLiveCamera}
            onGridToggle={(vis) => {
              setViewerSettings((prev) => ({ ...prev, showGrid: vis }));
              markPendingIfPublished();
            }}
            isLoading={isLoadingModel}
            loadingLabel={loadProgress?.label}
            loadingPercent={loadProgress?.percent}
            errorMessage={loadError}
            onOpenUploadDrawer={() => onNavigate({ name: 'upload' })}
          />
        </main>
      </div>

      {/* Live Visitor Preview Modal inside Editor */}
      {visitorPreviewOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-white">
          <div className="flex h-11 shrink-0 items-center justify-between bg-slate-950 px-5 text-xs text-white">
            <span>
              Vista previa en modo VISITANTE (solo carpetas con contenido · configuración actual)
            </span>
            <button
              type="button"
              onClick={() => setVisitorPreviewOpen(false)}
              className="inline-flex items-center gap-1 rounded-md bg-white/15 px-3 py-1 font-medium hover:bg-white/25 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Volver al editor
            </button>
          </div>
          <div className="flex-1 min-h-0">
            <VisitorGalleryShell
              title={title || modelLabel || 'Proyecto 3D'}
              category={category}
              authorName={authorName || user?.displayName || 'Creador FORMA'}
              description={description}
              documentation={documentation}
              format={stats?.format || 'glb'}
              fileSizeBytes={
                pendingBundle?.primaryAsset.sizeBytes ?? activeProject?.primarySizeBytes ?? 0
              }
              stats={stats}
              modelObject={modelObject}
              animations={animations}
              sourceUnit={sourceUnit}
              scaleFactor={scaleFactor}
              transformSettings={transformSettings}
              viewerSettings={{ ...viewerSettings, sourceUnit, scaleFactor }}
              cameraSettings={cameraSettings}
              lightingSettings={lightingSettings}
              environmentSettings={environmentSettings}
              folders={nonEmptyFolders}
              items={items}
              isLoading={false}
              onBackHome={() => setVisitorPreviewOpen(false)}
            />
          </div>
        </div>
      )}
    </motion.div>
  );
}
