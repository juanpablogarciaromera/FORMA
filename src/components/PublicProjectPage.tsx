import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import type * as THREE from 'three';
import { getSafeErrorMessage } from '../lib/firebase';
import { disposeObject3D, loadModelFromRemoteAssets } from '../lib/modelLoader';
import {
  fetchPublicProjectByRoute,
  fetchPublishedProjectByShareId,
} from '../lib/projectStorage';
import type { AppRoute } from '../lib/router';
import {
  DEFAULT_CAMERA_SETTINGS,
  DEFAULT_ENVIRONMENT_SETTINGS,
  DEFAULT_FLOOR_SETTINGS,
  DEFAULT_LIGHTING_SETTINGS,
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_SCENE_BACKDROP_SETTINGS,
  DEFAULT_TRANSFORM_SETTINGS,
  DEFAULT_VIEWER_SETTINGS,
  DEFAULT_WALL_SETTINGS,
  type CameraSettings,
  type EnvironmentSettings,
  type FloorSettings,
  type FolderItem,
  type LightingSettings,
  type LoadedModelStats,
  type LoadProgress,
  type ModelFormat,
  type ModelTransformSettings,
  type PlatformSettings,
  type ProjectFolder,
  type SceneBackdropSettings,
  type SourceUnit,
  type ViewerSettings,
  type WallSettings,
} from '../types/model3d';
import AtmosphericBackground from './AtmosphericBackground';
import VisitorGalleryShell from './VisitorGalleryShell';

interface PublicProjectPageProps {
  shareId?: string;
  username?: string;
  projectId?: string;
  onNavigate: (route: AppRoute) => void;
}

interface ResolvedVisitorData {
  title: string;
  category: string;
  authorName: string;
  description: string;
  documentation: string;
  format: ModelFormat;
  fileSizeBytes: number;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  transformSettings: ModelTransformSettings;
  viewerSettings: ViewerSettings;
  cameraSettings: CameraSettings;
  lightingSettings: LightingSettings;
  environmentSettings: EnvironmentSettings;
  floorSettings: FloorSettings;
  platformSettings: PlatformSettings;
  wallSettings: WallSettings;
  sceneBackdropSettings: SceneBackdropSettings;
  folders: ProjectFolder[];
  items: FolderItem[];
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export default function PublicProjectPage({
  shareId,
  username,
  projectId,
  onNavigate,
}: PublicProjectPageProps) {
  const [resolved, setResolved] = useState<ResolvedVisitorData | null>(null);
  const [modelObject, setModelObject] = useState<THREE.Group | null>(null);
  const [animations, setAnimations] = useState<THREE.AnimationClip[]>([]);
  const [stats, setStats] = useState<LoadedModelStats | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState<LoadProgress | null>({
    phase: 'reading',
    percent: 10,
    label: 'Cargando proyecto compartido...',
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeModelRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadPublicProject = async () => {
      setIsLoading(true);
      setErrorMessage(null);
      setLoadProgress({
        phase: 'reading',
        percent: 12,
        label: 'Consultando proyecto publicado...',
      });

      try {
        if (shareId) {
          const result = await fetchPublishedProjectByShareId(shareId);
          if (cancelled) return;

          const { published, assets, folders, items } = result;
          const restoredTransform: ModelTransformSettings = {
            orientationProfile: published.orientationProfile ?? 'original',
            rotationX: published.rotationX ?? 0,
            rotationY: published.rotationY ?? 0,
            rotationZ: published.rotationZ ?? 0,
            centerModel: published.centerModel ?? true,
            alignToBase: published.alignToBase ?? true,
            stlColor: published.stlColor ?? '',
          };

          setResolved({
            title: published.title,
            category: published.category || '',
            authorName: published.authorName || `@${published.shareUsername}`,
            description: published.description || '',
            documentation: published.documentation || '',
            format: published.format,
            fileSizeBytes: published.primarySizeBytes || 0,
            sourceUnit: published.sourceUnit ?? 'auto',
            scaleFactor: published.scaleFactor ?? 1,
            transformSettings: restoredTransform,
            viewerSettings: published.viewerSettings ?? DEFAULT_VIEWER_SETTINGS,
            cameraSettings: published.cameraSettings ?? DEFAULT_CAMERA_SETTINGS,
            lightingSettings: published.lightingSettings ?? DEFAULT_LIGHTING_SETTINGS,
            environmentSettings: published.environmentSettings ?? DEFAULT_ENVIRONMENT_SETTINGS,
            floorSettings: published.floorSettings ?? DEFAULT_FLOOR_SETTINGS,
            platformSettings: published.platformSettings ?? {
              ...DEFAULT_PLATFORM_SETTINGS,
              visible: false,
            },
            wallSettings: published.wallSettings ?? DEFAULT_WALL_SETTINGS,
            sceneBackdropSettings:
              published.sceneBackdropSettings ?? DEFAULT_SCENE_BACKDROP_SETTINGS,
            folders,
            items,
          });

          const loaded = await loadModelFromRemoteAssets(
            published.format,
            published.primaryDownloadUrl,
            assets,
            { onProgress: (p) => !cancelled && setLoadProgress(p) },
          );

          if (cancelled) {
            disposeObject3D(loaded.object);
            return;
          }

          if (activeModelRef.current) {
            disposeObject3D(activeModelRef.current);
          }
          activeModelRef.current = loaded.object;
          setModelObject(loaded.object);
          setAnimations(loaded.animations);
          setStats(loaded.stats);
        } else if (username && projectId) {
          const result = await fetchPublicProjectByRoute(username, projectId);
          if (cancelled) return;

          const { project, assets } = result;
          const restoredTransform: ModelTransformSettings = {
            orientationProfile: project.orientationProfile ?? 'original',
            rotationX: project.rotationX ?? 0,
            rotationY: project.rotationY ?? 0,
            rotationZ: project.rotationZ ?? 0,
            centerModel: project.centerModel ?? true,
            alignToBase: project.alignToBase ?? true,
            stlColor: project.stlColor ?? '',
          };

          setResolved({
            title: project.name,
            category: project.category || '',
            authorName: project.authorName || `@${project.shareUsername}`,
            description: project.description || '',
            documentation: project.documentation || '',
            format: project.format,
            fileSizeBytes: project.primarySizeBytes || 0,
            sourceUnit: project.sourceUnit ?? 'auto',
            scaleFactor: project.scaleFactor ?? 1,
            transformSettings: restoredTransform,
            viewerSettings: project.viewerSettings ?? DEFAULT_VIEWER_SETTINGS,
            cameraSettings: project.cameraSettings ?? DEFAULT_CAMERA_SETTINGS,
            lightingSettings: project.lightingSettings ?? DEFAULT_LIGHTING_SETTINGS,
            environmentSettings: project.environmentSettings ?? DEFAULT_ENVIRONMENT_SETTINGS,
            floorSettings: project.floorSettings ?? DEFAULT_FLOOR_SETTINGS,
            platformSettings: project.platformSettings ?? {
              ...DEFAULT_PLATFORM_SETTINGS,
              visible: false,
            },
            wallSettings: project.wallSettings ?? DEFAULT_WALL_SETTINGS,
            sceneBackdropSettings:
              project.sceneBackdropSettings ?? DEFAULT_SCENE_BACKDROP_SETTINGS,
            folders: [],
            items: [],
          });

          const loaded = await loadModelFromRemoteAssets(
            project.format,
            project.primaryDownloadUrl,
            assets,
            { onProgress: (p) => !cancelled && setLoadProgress(p) },
          );

          if (cancelled) {
            disposeObject3D(loaded.object);
            return;
          }

          if (activeModelRef.current) {
            disposeObject3D(activeModelRef.current);
          }
          activeModelRef.current = loaded.object;
          setModelObject(loaded.object);
          setAnimations(loaded.animations);
          setStats(loaded.stats);
        } else {
          throw new Error('Enlace de proyecto incompleto.');
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            getSafeErrorMessage(err, 'No se pudo cargar este proyecto compartido.'),
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadPublicProject();

    return () => {
      cancelled = true;
      if (activeModelRef.current) {
        disposeObject3D(activeModelRef.current);
        activeModelRef.current = null;
      }
    };
  }, [shareId, username, projectId]);

  if (errorMessage && !isLoading) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="relative min-h-screen w-full flex flex-col text-slate-900"
      >
        <AtmosphericBackground variant="subpage" />
        <header className="relative z-10 flex h-16 items-center justify-between px-6 sm:px-10">
          <button
            type="button"
            onClick={() => onNavigate({ name: 'home' })}
            className="font-display text-lg font-bold tracking-tight text-slate-950 cursor-pointer"
          >
            FORMA
          </button>
        </header>
        <main className="relative z-10 flex flex-1 items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white/95 p-7 shadow-sm text-center">
            <h1 className="font-display text-xl font-semibold text-slate-950">
              Proyecto no disponible
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{errorMessage}</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate({ name: 'open' })}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-950 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Probar otro enlace
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'home' })}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Volver al inicio
              </button>
            </div>
          </div>
        </main>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
      className="h-screen w-screen overflow-hidden bg-[#F3F4F6]"
    >
      <VisitorGalleryShell
        title={resolved?.title ?? 'Cargando proyecto...'}
        category={resolved?.category}
        authorName={resolved?.authorName}
        description={resolved?.description}
        documentation={resolved?.documentation}
        format={resolved?.format ?? 'glb'}
        fileSizeBytes={resolved?.fileSizeBytes ?? 0}
        stats={stats}
        modelObject={modelObject}
        animations={animations}
        sourceUnit={resolved?.sourceUnit ?? 'auto'}
        scaleFactor={resolved?.scaleFactor ?? 1}
        transformSettings={resolved?.transformSettings ?? DEFAULT_TRANSFORM_SETTINGS}
        viewerSettings={resolved?.viewerSettings ?? DEFAULT_VIEWER_SETTINGS}
        cameraSettings={resolved?.cameraSettings ?? DEFAULT_CAMERA_SETTINGS}
        lightingSettings={resolved?.lightingSettings ?? DEFAULT_LIGHTING_SETTINGS}
        environmentSettings={resolved?.environmentSettings ?? DEFAULT_ENVIRONMENT_SETTINGS}
        floorSettings={resolved?.floorSettings ?? DEFAULT_FLOOR_SETTINGS}
        platformSettings={
          resolved?.platformSettings ?? { ...DEFAULT_PLATFORM_SETTINGS, visible: false }
        }
        wallSettings={resolved?.wallSettings ?? DEFAULT_WALL_SETTINGS}
        sceneBackdropSettings={
          resolved?.sceneBackdropSettings ?? DEFAULT_SCENE_BACKDROP_SETTINGS
        }
        folders={resolved?.folders ?? []}
        items={resolved?.items ?? []}
        isLoading={isLoading}
        loadingLabel={loadProgress?.label}
        loadingPercent={loadProgress?.percent}
        errorMessage={errorMessage}
        shareUrl={typeof window !== 'undefined' ? window.location.href : null}
        onBackHome={() => onNavigate({ name: 'home' })}
        onOpenAnotherLink={() => onNavigate({ name: 'open' })}
      />
    </motion.div>
  );
}
