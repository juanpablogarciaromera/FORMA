import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
import * as THREE from 'three';
import { ErrorBoundary } from './components/ErrorBoundary';
import EditorWorkspace from './components/EditorWorkspace';
import FormaViewport3D from './components/FormaViewport3D';
import LandingPage from './components/LandingPage';
import ModelUploadDrawer, { type DrawerTab } from './components/ModelUploadDrawer';
import OpenProjectPage from './components/OpenProjectPage';
import PublicProjectPage from './components/PublicProjectPage';
import UploadPage from './components/UploadPage';
import { auth, getSafeErrorMessage, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  BlobUrlRegistry,
  classifyFilesToBundle,
  computeOrientedBounds,
  disposeObject3D,
  loadModelFromBundle,
  loadModelFromRemoteAssets,
} from './lib/modelLoader';
import {
  deleteSavedProject,
  fetchProjectAssets,
  listUserProjects,
  saveModelProjectToFirebase,
  setProjectVisibility,
  updateProjectTransformSettings,
} from './lib/projectStorage';
import { parsePathname, routeToPath, type AppRoute } from './lib/router';
import { generateSampleFilesForFormat } from './lib/sampleModels';
import {
  DEFAULT_TRANSFORM_SETTINGS,
  type CameraSettings,
  type EnvironmentSettings,
  type FloorSettings,
  type LightingSettings,
  type LoadedModelStats,
  type LoadProgress,
  type ModelBundle,
  type ModelFormat,
  type ModelTransformSettings,
  type PlatformSettings,
  type SavedProject,
  type SceneBackdropSettings,
  type SourceUnit,
  type ValidationResult,
  type ViewerSettings,
  type WallSettings,
} from './types/model3d';

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

function FormaStudioApp() {
  const prefersReducedMotion = useReducedMotion();

  // Client-side routing starting at current pathname (defaults to '/' LandingPage)
  const [route, setRoute] = useState<AppRoute>(() =>
    parsePathname(typeof window !== 'undefined' ? window.location.pathname : '/'),
  );

  const navigate = useCallback((nextRoute: AppRoute) => {
    const targetPath = routeToPath(nextRoute);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(nextRoute);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parsePathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DrawerTab>('upload');

  // Active 3D scene state (shared seamlessly between /upload and /viewer)
  const [modelObject, setModelObject] = useState<THREE.Group | null>(null);
  const [animations, setAnimations] = useState<THREE.AnimationClip[]>([]);
  const [stats, setStats] = useState<LoadedModelStats | null>(null);
  const [modelLabel, setModelLabel] = useState<string | null>(null);
  const [pendingBundle, setPendingBundle] = useState<ModelBundle | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<SavedProject | null>(null);

  // Scale, Unit & Orientation/Material controls
  const [sourceUnit, setSourceUnit] = useState<SourceUnit>('auto');
  const [scaleFactor, setScaleFactor] = useState<number>(1);
  const [transformSettings, setTransformSettings] = useState<ModelTransformSettings>(
    DEFAULT_TRANSFORM_SETTINGS,
  );

  // Loading & Error states
  const [isLoading, setIsLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState<LoadProgress | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Firebase Auth & Saving state
  const [user, setUser] = useState<User | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{ percent: number; label: string } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [lastSavedProject, setLastSavedProject] = useState<SavedProject | null>(null);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);

  // Validation bench state
  const [validationResults, setValidationResults] = useState<
    Record<ModelFormat, ValidationResult | undefined>
  >({
    glb: undefined,
    gltf: undefined,
    stl: undefined,
    obj: undefined,
  });

  // Resource & Blob URL lifecycle management
  const blobRegistryRef = useRef<BlobUrlRegistry>(new BlobUrlRegistry());
  const currentModelRef = useRef<THREE.Group | null>(null);

  const releaseActiveResources = useCallback(() => {
    if (currentModelRef.current) {
      disposeObject3D(currentModelRef.current);
      currentModelRef.current = null;
    }
    blobRegistryRef.current.revokeAll();
  }, []);

  useEffect(() => {
    return () => {
      releaseActiveResources();
    };
  }, [releaseActiveResources]);

  const refreshProjects = useCallback(async () => {
    if (!auth.currentUser) {
      setSavedProjects([]);
      return;
    }
    setIsLoadingProjects(true);
    try {
      const items = await listUserProjects();
      setSavedProjects(items);
    } catch (err) {
      console.error('Error al listar proyectos:', getSafeErrorMessage(err, 'Error al listar proyectos.'));
    } finally {
      setIsLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        void refreshProjects();
      } else {
        setSavedProjects([]);
      }
    });
    return unsub;
  }, [refreshProjects]);

  const handlePreviewFiles = useCallback(
    async (files: File[]): Promise<ModelBundle | undefined> => {
      setLoadError(null);
      setSaveError(null);
      setSaveSuccessMessage(null);
      setLastSavedProject(null);
      setIsLoading(true);
      setLoadProgress({ phase: 'reading', percent: 5, label: 'Analizando archivos...' });

      try {
        const bundle = classifyFilesToBundle(files);
        releaseActiveResources();

        const loaded = await loadModelFromBundle(bundle, blobRegistryRef.current, {
          onProgress: (p) => setLoadProgress(p),
        });

        currentModelRef.current = loaded.object;
        setModelObject(loaded.object);
        setAnimations(loaded.animations);
        setStats(loaded.stats);
        setModelLabel(bundle.primaryAsset.fileName);
        setPendingBundle(bundle);
        setActiveProjectId(null);
        setActiveProject(null);
        setSourceUnit('auto');
        setScaleFactor(1);
        setTransformSettings(DEFAULT_TRANSFORM_SETTINGS);
        return bundle;
      } catch (err) {
        setLoadError(getSafeErrorMessage(err, 'No se pudo cargar el modelo 3D.'));
        return undefined;
      } finally {
        setIsLoading(false);
      }
    },
    [releaseActiveResources],
  );

  const handleSaveProject = useCallback(
    async (input: {
      name: string;
      description: string;
      documentation: string;
      isPublic: boolean;
    }) => {
      if (!pendingBundle || !stats) return;
      setIsSaving(true);
      setSaveError(null);
      setSaveSuccessMessage(null);
      setSaveProgress({ percent: 5, label: 'Preparando archivos originales...' });

      try {
        const orientedBounds = currentModelRef.current
          ? computeOrientedBounds(
              currentModelRef.current,
              transformSettings.rotationX,
              transformSettings.rotationY,
              transformSettings.rotationZ,
            )
          : stats.rawBounds;

        const saved = await saveModelProjectToFirebase({
          name: input.name,
          description: input.description,
          documentation: input.documentation,
          isPublic: input.isPublic,
          bundle: pendingBundle,
          stats,
          sourceUnit,
          scaleFactor,
          transformSettings,
          orientedBounds,
          onUploadProgress: (percent, label) => setSaveProgress({ percent, label }),
        });
        setActiveProjectId(saved.id);
        setActiveProject(saved);
        setLastSavedProject(saved);
        setSaveSuccessMessage(
          `Proyecto "${saved.name}" guardado en Firebase Storage (${1 + saved.companionCount} archivo/s) y Firestore.`,
        );
        await refreshProjects();
      } catch (err) {
        setSaveError(getSafeErrorMessage(err, 'No se pudo guardar el proyecto en Firebase.'));
      } finally {
        setIsSaving(false);
      }
    },
    [pendingBundle, stats, sourceUnit, scaleFactor, transformSettings, refreshProjects],
  );

  const handleCreateInitialDraftProject = useCallback(
    async (overrides: {
      name: string;
      category: string;
      authorName: string;
      description: string;
      documentation: string;
      viewerSettings: ViewerSettings;
      cameraSettings: CameraSettings;
      lightingSettings: LightingSettings;
      environmentSettings: EnvironmentSettings;
      floorSettings: FloorSettings;
      platformSettings?: PlatformSettings;
      wallSettings?: WallSettings;
      sceneBackdropSettings?: SceneBackdropSettings;
    }): Promise<SavedProject> => {
      if (!pendingBundle || !stats) {
        throw new Error('Cargá primero un modelo 3D antes de crear el proyecto.');
      }
      const orientedBounds = currentModelRef.current
        ? computeOrientedBounds(
            currentModelRef.current,
            transformSettings.rotationX,
            transformSettings.rotationY,
            transformSettings.rotationZ,
          )
        : stats.rawBounds;

      const saved = await saveModelProjectToFirebase({
        name: overrides.name,
        category: overrides.category,
        authorName: overrides.authorName,
        description: overrides.description,
        documentation: overrides.documentation,
        isPublic: false,
        bundle: pendingBundle,
        stats,
        sourceUnit,
        scaleFactor,
        transformSettings,
        orientedBounds,
        viewerSettings: overrides.viewerSettings,
        cameraSettings: overrides.cameraSettings,
        lightingSettings: overrides.lightingSettings,
        environmentSettings: overrides.environmentSettings,
        floorSettings: overrides.floorSettings,
        platformSettings: overrides.platformSettings,
        wallSettings: overrides.wallSettings,
        sceneBackdropSettings: overrides.sceneBackdropSettings,
      });
      setActiveProjectId(saved.id);
      setActiveProject(saved);
      setLastSavedProject(saved);
      await refreshProjects();
      return saved;
    },
    [pendingBundle, stats, sourceUnit, scaleFactor, transformSettings, refreshProjects],
  );

  const loadProjectIntoStudio = useCallback(
    async (project: SavedProject, targetRoute: AppRoute) => {
      setLoadError(null);
      setIsLoading(true);
      setLoadProgress({ phase: 'reading', percent: 10, label: 'Consultando manifiesto...' });

      try {
        const assets = await fetchProjectAssets(project.id);
        releaseActiveResources();

        const loaded = await loadModelFromRemoteAssets(
          project.format,
          project.primaryDownloadUrl,
          assets,
          { onProgress: (p) => setLoadProgress(p) },
        );

        currentModelRef.current = loaded.object;
        setModelObject(loaded.object);
        setAnimations(loaded.animations);
        setStats(loaded.stats);
        setModelLabel(project.name);
        setPendingBundle(null);
        setActiveProjectId(project.id);
        setActiveProject(project);
        setSourceUnit(project.sourceUnit);
        setScaleFactor(project.scaleFactor);
        setTransformSettings({
          orientationProfile: project.orientationProfile ?? 'original',
          rotationX: project.rotationX ?? 0,
          rotationY: project.rotationY ?? 0,
          rotationZ: project.rotationZ ?? 0,
          centerModel: project.centerModel ?? true,
          alignToBase: project.alignToBase ?? true,
          stlColor: project.stlColor ?? '',
        });
        setDrawerOpen(false);
        navigate(targetRoute);
      } catch (err) {
        setLoadError(getSafeErrorMessage(err, 'No se pudo abrir el proyecto guardado.'));
      } finally {
        setIsLoading(false);
      }
    },
    [releaseActiveResources, navigate],
  );

  const handleOpenSavedProject = useCallback(
    async (project: SavedProject) => {
      await loadProjectIntoStudio(project, { name: 'viewer' });
    },
    [loadProjectIntoStudio],
  );

  const handleOpenSavedProjectInEditor = useCallback(
    async (project: SavedProject) => {
      await loadProjectIntoStudio(project, { name: 'editor', projectId: project.id });
    },
    [loadProjectIntoStudio],
  );

  const handleToggleVisibility = useCallback(
    async (project: SavedProject) => {
      try {
        await setProjectVisibility(project.id, !project.isPublic);
        await refreshProjects();
      } catch (err) {
        setSaveError(getSafeErrorMessage(err, 'No se pudo actualizar la visibilidad del proyecto.'));
      }
    },
    [refreshProjects],
  );

  const handleDeleteSavedProject = useCallback(
    async (project: SavedProject) => {
      try {
        await deleteSavedProject(project);
        if (activeProjectId === project.id) {
          setActiveProjectId(null);
          setActiveProject(null);
        }
        await refreshProjects();
      } catch (err) {
        setSaveError(getSafeErrorMessage(err, 'No se pudo eliminar el proyecto.'));
      }
    },
    [activeProjectId, refreshProjects],
  );

  const handleTransformOrScalePersist = useCallback(
    (nextUnit: SourceUnit, nextScale: number, nextTransform: ModelTransformSettings) => {
      if (activeProjectId && auth.currentUser) {
        const orientedBounds = currentModelRef.current
          ? computeOrientedBounds(
              currentModelRef.current,
              nextTransform.rotationX,
              nextTransform.rotationY,
              nextTransform.rotationZ,
            )
          : undefined;
        void updateProjectTransformSettings(
          activeProjectId,
          nextUnit,
          nextScale,
          nextTransform,
          orientedBounds,
        ).catch(() => {
          // Non-blocking background sync
        });
      }
    },
    [activeProjectId],
  );

  const handleBatchModelStateChange = useCallback(
    (nextUnit: SourceUnit, nextScale: number, nextTransform: ModelTransformSettings) => {
      setSourceUnit(nextUnit);
      setScaleFactor(nextScale);
      setTransformSettings(nextTransform);
      handleTransformOrScalePersist(nextUnit, nextScale, nextTransform);
    },
    [handleTransformOrScalePersist],
  );

  const handleValidateFormat = useCallback(
    async (format: ModelFormat): Promise<ValidationResult> => {
      const start = performance.now();
      try {
        const files = await generateSampleFilesForFormat(format);
        const bundle = classifyFilesToBundle(files);
        releaseActiveResources();
        const loaded = await loadModelFromBundle(bundle, blobRegistryRef.current, {
          onProgress: (p) => setLoadProgress(p),
        });

        currentModelRef.current = loaded.object;
        setModelObject(loaded.object);
        setAnimations(loaded.animations);
        setStats(loaded.stats);
        setModelLabel(bundle.primaryAsset.fileName);
        setPendingBundle(bundle);
        setActiveProjectId(null);
        setSourceUnit(format === 'stl' ? 'mm' : 'auto');
        setScaleFactor(1);
        setTransformSettings(DEFAULT_TRANSFORM_SETTINGS);

        const result: ValidationResult = {
          format,
          label: format.toUpperCase(),
          passed: true,
          durationMs: Math.round(performance.now() - start),
          stats: loaded.stats,
        };
        setValidationResults((prev) => ({ ...prev, [format]: result }));
        return result;
      } catch (err) {
        const result: ValidationResult = {
          format,
          label: format.toUpperCase(),
          passed: false,
          durationMs: Math.round(performance.now() - start),
          error: getSafeErrorMessage(err, 'No se pudo validar este formato.'),
        };
        setValidationResults((prev) => ({ ...prev, [format]: result }));
        return result;
      }
    },
    [releaseActiveResources],
  );

  const handleOpenPublicProject = useCallback(
    (proj: SavedProject) => {
      if (proj.shareId && (proj.publishedVersion ?? 0) > 0) {
        navigate({
          name: 'public-share',
          shareId: proj.shareId,
        });
        return;
      }
      navigate({
        name: 'public-project',
        username: proj.shareUsername || 'creador',
        projectId: proj.id,
      });
    },
    [navigate],
  );

  const userPublicProjects = savedProjects.filter(
    (p) => p.isPublic && ((p.publishedVersion ?? 0) > 0 || !p.studioVersion),
  );

  return (
    <AnimatePresence mode="wait">
      {route.name === 'home' && (
        <LandingPage
          key="route-home"
          user={user}
          onSignIn={async () => {
            await signInWithGoogle();
          }}
          onSignOut={signOutUser}
          onNavigate={navigate}
        />
      )}

      {route.name === 'upload' && (
        <UploadPage
          key="route-upload"
          user={user}
          onSignIn={async () => {
            await signInWithGoogle();
          }}
          onNavigate={navigate}
          modelObject={modelObject}
          animations={animations}
          stats={stats}
          modelLabel={modelLabel}
          pendingBundle={pendingBundle}
          sourceUnit={sourceUnit}
          scaleFactor={scaleFactor}
          onSourceUnitChange={(u) => {
            setSourceUnit(u);
            handleTransformOrScalePersist(u, scaleFactor, transformSettings);
          }}
          onScaleFactorChange={(s) => {
            setScaleFactor(s);
            handleTransformOrScalePersist(sourceUnit, s, transformSettings);
          }}
          onResetScale={() => {
            setScaleFactor(1);
            handleTransformOrScalePersist(sourceUnit, 1, transformSettings);
          }}
          transformSettings={transformSettings}
          onTransformSettingsChange={(next) => {
            setTransformSettings(next);
            handleTransformOrScalePersist(sourceUnit, scaleFactor, next);
          }}
          onResetTransform={() => {
            setTransformSettings(DEFAULT_TRANSFORM_SETTINGS);
            handleTransformOrScalePersist(sourceUnit, scaleFactor, DEFAULT_TRANSFORM_SETTINGS);
          }}
          isLoading={isLoading}
          loadProgress={loadProgress}
          loadError={loadError}
          onPreviewFiles={handlePreviewFiles}
          onSaveProject={handleSaveProject}
          isSaving={isSaving}
          saveProgress={saveProgress}
          saveError={saveError}
          saveSuccessMessage={saveSuccessMessage}
          lastSavedProject={lastSavedProject}
        />
      )}

      {route.name === 'open' && (
        <OpenProjectPage
          key="route-open"
          onNavigate={navigate}
          userPublicProjects={userPublicProjects}
        />
      )}

      {route.name === 'editor' && (
        <EditorWorkspace
          key={`route-editor-${route.projectId ?? 'new'}`}
          user={user}
          onSignIn={async () => {
            await signInWithGoogle();
          }}
          onSignOut={signOutUser}
          onNavigate={navigate}
          routeProjectId={route.projectId}
          modelObject={modelObject}
          animations={animations}
          stats={stats}
          modelLabel={modelLabel}
          pendingBundle={pendingBundle}
          activeProject={activeProject}
          sourceUnit={sourceUnit}
          scaleFactor={scaleFactor}
          transformSettings={transformSettings}
          isLoadingModel={isLoading}
          loadProgress={loadProgress}
          loadError={loadError}
          savedProjects={savedProjects}
          onPreviewFiles={handlePreviewFiles}
          onOpenSavedProjectInEditor={handleOpenSavedProjectInEditor}
          onCreateInitialDraftProject={handleCreateInitialDraftProject}
          onSourceUnitChange={(u) => {
            setSourceUnit(u);
            handleTransformOrScalePersist(u, scaleFactor, transformSettings);
          }}
          onScaleFactorChange={(s) => {
            setScaleFactor(s);
            handleTransformOrScalePersist(sourceUnit, s, transformSettings);
          }}
          onResetScale={() => {
            setScaleFactor(1);
            handleTransformOrScalePersist(sourceUnit, 1, transformSettings);
          }}
          onTransformSettingsChange={(next) => {
            setTransformSettings(next);
            handleTransformOrScalePersist(sourceUnit, scaleFactor, next);
          }}
          onResetTransform={() => {
            setTransformSettings(DEFAULT_TRANSFORM_SETTINGS);
            handleTransformOrScalePersist(
              sourceUnit,
              scaleFactor,
              DEFAULT_TRANSFORM_SETTINGS,
            );
          }}
          onBatchModelStateChange={handleBatchModelStateChange}
          onRefreshProjects={refreshProjects}
        />
      )}

      {route.name === 'public-share' && (
        <PublicProjectPage
          key={`route-share-${route.shareId}`}
          shareId={route.shareId}
          onNavigate={navigate}
        />
      )}

      {route.name === 'public-project' && (
        <PublicProjectPage
          key={`route-public-${route.username}-${route.projectId}`}
          username={route.username}
          projectId={route.projectId}
          onNavigate={navigate}
        />
      )}

      {route.name === 'viewer' && (
        <motion.div
          key="route-viewer"
          initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.99 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.99 }}
          transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
          className="flex h-screen w-screen flex-col overflow-hidden bg-[#F3F4F6]"
        >
          {/* Strict 3-Zone Top Bar */}
          <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 z-40">
            {/* Zone 1: Back to Home + Brand wordmark */}
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate({ name: 'home' })}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Inicio
              </button>
              <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
              <button
                type="button"
                onClick={() => navigate({ name: 'home' })}
                className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                FORMA
              </button>
            </div>

            {/* Zone 2: Clean single-line navigation links */}
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !drawerOpen ? 'text-slate-900 underline underline-offset-4' : ''
                }`}
              >
                Visor 3D
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('upload');
                  setDrawerOpen(true);
                }}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  drawerOpen && activeTab === 'upload'
                    ? 'text-slate-900 underline underline-offset-4'
                    : ''
                }`}
              >
                Cargar modelo
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('projects');
                  setDrawerOpen(true);
                }}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  drawerOpen && activeTab === 'projects'
                    ? 'text-slate-900 underline underline-offset-4'
                    : ''
                }`}
              >
                Proyectos
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('validate');
                  setDrawerOpen(true);
                }}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  drawerOpen && activeTab === 'validate'
                    ? 'text-slate-900 underline underline-offset-4'
                    : ''
                }`}
              >
                Validación
              </button>
              <button
                type="button"
                onClick={() =>
                  navigate({ name: 'editor', projectId: activeProjectId ?? undefined })
                }
                className="text-violet-700 hover:text-violet-900 font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Editor 2.0
              </button>
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="flex items-center shrink-0">
              {user ? (
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title={user.email || 'Sesión iniciada'}
                >
                  Cerrar sesión
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Iniciar sesión
                </button>
              )}
            </div>
          </header>

          {/* Main Studio 3D Viewport */}
          <main className="relative flex-1 min-h-0">
            <FormaViewport3D
              modelObject={modelObject}
              animations={animations}
              stats={stats}
              modelLabel={modelLabel}
              sourceUnit={sourceUnit}
              scaleFactor={scaleFactor}
              onSourceUnitChange={(u) => {
                setSourceUnit(u);
                handleTransformOrScalePersist(u, scaleFactor, transformSettings);
              }}
              onScaleFactorChange={(s) => {
                setScaleFactor(s);
                handleTransformOrScalePersist(sourceUnit, s, transformSettings);
              }}
              onResetScale={() => {
                setScaleFactor(1);
                handleTransformOrScalePersist(sourceUnit, 1, transformSettings);
              }}
              transformSettings={transformSettings}
              onTransformSettingsChange={(next) => {
                setTransformSettings(next);
                handleTransformOrScalePersist(sourceUnit, scaleFactor, next);
              }}
              onResetTransform={() => {
                setTransformSettings(DEFAULT_TRANSFORM_SETTINGS);
                handleTransformOrScalePersist(
                  sourceUnit,
                  scaleFactor,
                  DEFAULT_TRANSFORM_SETTINGS,
                );
              }}
              isLoading={isLoading}
              loadingLabel={loadProgress?.label}
              loadingPercent={loadProgress?.percent}
              errorMessage={loadError}
              onOpenUploadDrawer={() => {
                setActiveTab('upload');
                setDrawerOpen(true);
              }}
            />

            <ModelUploadDrawer
              open={drawerOpen}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              onClose={() => setDrawerOpen(false)}
              pendingBundle={pendingBundle}
              previewStats={stats}
              sourceUnit={sourceUnit}
              scaleFactor={scaleFactor}
              onSourceUnitChange={(u) => {
                setSourceUnit(u);
                handleTransformOrScalePersist(u, scaleFactor, transformSettings);
              }}
              transformSettings={transformSettings}
              onTransformSettingsChange={(next) => {
                setTransformSettings(next);
                handleTransformOrScalePersist(sourceUnit, scaleFactor, next);
              }}
              onResetTransform={() => {
                setTransformSettings(DEFAULT_TRANSFORM_SETTINGS);
                handleTransformOrScalePersist(
                  sourceUnit,
                  scaleFactor,
                  DEFAULT_TRANSFORM_SETTINGS,
                );
              }}
              isPreviewLoading={isLoading}
              loadProgress={loadProgress}
              loadError={loadError}
              onPreviewFiles={handlePreviewFiles}
              onSaveProject={handleSaveProject}
              isSaving={isSaving}
              saveProgress={saveProgress}
              saveError={saveError}
              saveSuccessMessage={saveSuccessMessage}
              lastSavedProject={lastSavedProject}
              user={user}
              onSignIn={async () => {
                await signInWithGoogle();
              }}
              savedProjects={savedProjects}
              isLoadingProjects={isLoadingProjects}
              onRefreshProjects={refreshProjects}
              onOpenSavedProject={handleOpenSavedProject}
              onOpenPublicProject={handleOpenPublicProject}
              onToggleVisibility={handleToggleVisibility}
              onDeleteSavedProject={handleDeleteSavedProject}
              onValidateFormat={handleValidateFormat}
              validationResults={validationResults}
            />
          </main>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FormaStudioApp />
    </ErrorBoundary>
  );
}
