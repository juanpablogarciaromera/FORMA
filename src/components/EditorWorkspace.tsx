import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  Eye,
  FolderOpen,
  Layers,
  PanelLeftOpen,
  PanelRightOpen,
  Redo2,
  Rocket,
  Save,
  Undo2,
  X,
} from 'lucide-react';
import type * as THREE from 'three';
import { readImageDimensions } from '../lib/environmentLibrary';
import {
  deleteLocalGalleryEntry,
  loadAllLocalGalleryEntries,
  saveLocalGalleryEntry,
  updateLocalGalleryEntryUsages,
} from '../lib/localGalleryStorage';
import { computeOrientedBounds } from '../lib/modelLoader';
import { getSafeErrorMessage } from '../lib/firebase';
import {
  createFolderTextItem,
  createProjectFolder,
  deleteCustomFloorTexture,
  deleteEnvironmentPreset,
  deleteFolderItem,
  deleteGalleryImage,
  deleteProjectFolder,
  fetchEditorProjectById,
  listEnvironmentPresets,
  listProjectGalleryImages,
  publishProjectSnapshot,
  reorderFolderItems,
  reorderProjectFolders,
  replaceFolderItemFile,
  replaceProjectModelAssets,
  sanitizeFloorSettings,
  sanitizePlatformSettings,
  sanitizeSceneBackdropSettings,
  sanitizeWallSettings,
  saveEditorDraftState,
  saveEnvironmentPreset,
  updateFolderItem,
  updateGalleryImageUsages,
  updateProjectFolder,
  uploadCustomFloorTexture,
  uploadFolderFileItem,
  uploadGalleryImage,
  type UploadGalleryMetadata,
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
  type EnvironmentCombinationPreset,
  type EnvironmentSettings,
  type EnvironmentSurfaceTarget,
  type FloorSettings,
  type FolderIconId,
  type FolderItem,
  type FolderItemType,
  type LightingSettings,
  type LoadedModelStats,
  type LoadProgress,
  type ModelBundle,
  type ModelTransformSettings,
  type PersonalGalleryImage,
  type PlatformSettings,
  type ProjectFolder,
  type PublicationStatus,
  type SavedProject,
  type SceneBackdropSettings,
  type SourceUnit,
  type SurfaceTextureStatus,
  type UploadGalleryResult,
  type ViewerSettings,
  type WallSettings,
} from '../types/model3d';
import type { EnvironmentStudioTab } from './EditorEnvironmentPanel';
import FormaViewport3D, { type FormaViewportHandle } from './FormaViewport3D';
import ProjectHierarchyPanel, { type InspectorNodeId } from './ProjectHierarchyPanel';
import RightInspectorPanel from './RightInspectorPanel';
import VisitorGalleryShell from './VisitorGalleryShell';

export type EditorWorkspaceTab = 'scene' | 'lighting' | 'materials' | 'environment' | 'content';

interface StudioHistorySnapshot {
  viewerSettings: ViewerSettings;
  cameraSettings: CameraSettings;
  lightingSettings: LightingSettings;
  environmentSettings: EnvironmentSettings;
  floorSettings: FloorSettings;
  platformSettings: PlatformSettings;
  wallSettings: WallSettings;
  sceneBackdropSettings: SceneBackdropSettings;
  transformSettings: ModelTransformSettings;
  sourceUnit: SourceUnit;
  scaleFactor: number;
}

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
    floorSettings: FloorSettings;
    platformSettings?: PlatformSettings;
    wallSettings?: WallSettings;
    sceneBackdropSettings?: SceneBackdropSettings;
  }) => Promise<SavedProject>;
  onSourceUnitChange: (unit: SourceUnit) => void;
  onScaleFactorChange: (scale: number) => void;
  onResetScale: () => void;
  onTransformSettingsChange: (next: ModelTransformSettings) => void;
  onResetTransform: () => void;
  onBatchModelStateChange?: (
    unit: SourceUnit,
    scale: number,
    transform: ModelTransformSettings,
  ) => void;
  onRefreshProjects: () => Promise<void>;
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;
const LOCAL_PRESETS_STORAGE_KEY = 'forma_env_presets';
const MAX_UNDO_HISTORY = 40;

const WORKSPACE_TABS: Array<{ id: EditorWorkspaceTab; label: string }> = [
  { id: 'scene', label: 'Escena' },
  { id: 'lighting', label: 'Iluminación' },
  { id: 'materials', label: 'Materiales' },
  { id: 'environment', label: 'Entorno' },
  { id: 'content', label: 'Contenido' },
];

function loadLocalEnvironmentPresets(): EnvironmentCombinationPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is EnvironmentCombinationPreset =>
        Boolean(
          item &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            item.floorSettings &&
            item.wallSettings &&
            item.sceneBackdropSettings,
        ),
    );
  } catch {
    return [];
  }
}

function saveLocalEnvironmentPresets(presets: EnvironmentCombinationPreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    const localOnly = presets.filter((p) => p.id.startsWith('local_pre_'));
    window.localStorage.setItem(LOCAL_PRESETS_STORAGE_KEY, JSON.stringify(localOnly));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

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
  onBatchModelStateChange,
  onRefreshProjects,
}: EditorWorkspaceProps) {
  const prefersReducedMotion = useReducedMotion();
  const viewportRef = useRef<FormaViewportHandle | null>(null);

  // 3-zone workspace layout state (Left Hierarchy + Right Inspector + Resizable widths)
  const [selectedNode, setSelectedNode] = useState<InspectorNodeId>('platform');
  const [environmentTab, setEnvironmentTab] = useState<EnvironmentStudioTab>('floor');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState(256);
  const [rightWidth, setRightWidth] = useState(348);
  const [mobileDrawer, setMobileDrawer] = useState<'none' | 'hierarchy' | 'inspector'>('none');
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
  const [floorSettings, setFloorSettings] = useState<FloorSettings>(DEFAULT_FLOOR_SETTINGS);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(
    DEFAULT_PLATFORM_SETTINGS,
  );
  const [wallSettings, setWallSettings] = useState<WallSettings>(DEFAULT_WALL_SETTINGS);
  const [sceneBackdropSettings, setSceneBackdropSettings] = useState<SceneBackdropSettings>(
    DEFAULT_SCENE_BACKDROP_SETTINGS,
  );

  // Personal Gallery & Environment Combination Presets
  const [galleryImages, setGalleryImages] = useState<PersonalGalleryImage[]>([]);
  const galleryImagesRef = useRef<PersonalGalleryImage[]>(galleryImages);
  galleryImagesRef.current = galleryImages;
  const [savedPresets, setSavedPresets] = useState<EnvironmentCombinationPreset[]>(() =>
    loadLocalEnvironmentPresets(),
  );
  const localGalleryFilesRef = useRef<Map<string, File>>(new Map());
  const managedBlobUrlsRef = useRef<Set<string>>(new Set());

  // Custom floor & platform upload & error lifecycle
  const localFloorBlobUrlRef = useRef<string | null>(null);
  const pendingCustomFloorFileRef = useRef<File | null>(null);
  const [hasPendingLocalCustomFloor, setHasPendingLocalCustomFloor] = useState(false);
  const [isUploadingCustomFloor, setIsUploadingCustomFloor] = useState(false);
  const [customFloorUploadPercent, setCustomFloorUploadPercent] = useState(0);
  const [floorTextureError, setFloorTextureError] = useState<string | null>(null);

  const localPlatformBlobUrlRef = useRef<string | null>(null);
  const pendingCustomPlatformFileRef = useRef<File | null>(null);
  const [hasPendingLocalCustomPlatform, setHasPendingLocalCustomPlatform] = useState(false);
  const [isUploadingCustomPlatform, setIsUploadingCustomPlatform] = useState(false);
  const [customPlatformUploadPercent, setCustomPlatformUploadPercent] = useState(0);
  const [platformTextureError, setPlatformTextureError] = useState<string | null>(null);

  const [wallTextureError, setWallTextureError] = useState<string | null>(null);
  const [sceneBackdropError, setSceneBackdropError] = useState<string | null>(null);
  const [isUploadingGallery, setIsUploadingGallery] = useState(false);
  const [galleryUploadPercent, setGalleryUploadPercent] = useState(0);
  const [galleryError, setGalleryError] = useState<string | null>(null);

  // Verified 3D texture render status + async waiters + restore snapshots per surface
  const [surfaceStatuses, setSurfaceStatuses] = useState<
    Record<EnvironmentSurfaceTarget, SurfaceTextureStatus>
  >({
    floor: { status: 'idle' },
    platform: { status: 'idle' },
    wall: { status: 'idle' },
    scene: { status: 'idle' },
  });
  const surfaceStatusesRef = useRef<Record<EnvironmentSurfaceTarget, SurfaceTextureStatus>>({
    floor: { status: 'idle' },
    platform: { status: 'idle' },
    wall: { status: 'idle' },
    scene: { status: 'idle' },
  });
  const surfaceWaitersRef = useRef<
    Record<
      EnvironmentSurfaceTarget,
      Array<{
        expectedUrl: string;
        resolve: () => void;
        reject: (err: Error) => void;
        timer: number;
      }>
    >
  >({
    floor: [],
    platform: [],
    wall: [],
    scene: [],
  });
  const previousSurfaceSnapshotsRef = useRef<{
    floor?: FloorSettings;
    platform?: PlatformSettings;
    wall?: WallSettings;
    scene?: SceneBackdropSettings;
  }>({});
  const [canRestoreSurface, setCanRestoreSurface] = useState<
    Record<EnvironmentSurfaceTarget, boolean>
  >({
    floor: false,
    platform: false,
    wall: false,
    scene: false,
  });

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
  const [publishedIsPublic, setPublishedIsPublic] = useState(false);
  const [justPublished, setJustPublished] = useState(false);
  const [draftVersion, setDraftVersion] = useState(1);

  // Folders & Documentation Items
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [items, setItems] = useState<FolderItem[]>([]);

  // Operation feedback
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isReplacingModel, setIsReplacingModel] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [projectLoadError, setProjectLoadError] = useState<string | null>(null);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [visitorPreviewOpen, setVisitorPreviewOpen] = useState(false);

  // Latest surface ref for safe async blob/storage reference checks
  const currentSurfacesRef = useRef({
    floor: floorSettings,
    platform: platformSettings,
    wall: wallSettings,
    scene: sceneBackdropSettings,
  });
  currentSurfacesRef.current = {
    floor: floorSettings,
    platform: platformSettings,
    wall: wallSettings,
    scene: sceneBackdropSettings,
  };

  // Undo / Redo History Stack
  const historyPastRef = useRef<StudioHistorySnapshot[]>([]);
  const historyFutureRef = useRef<StudioHistorySnapshot[]>([]);
  const lastHistoryPushMsRef = useRef<number>(0);
  const [, setHistoryTick] = useState(0);

  const trackBlobUrl = useCallback((url: string | null | undefined) => {
    if (url && url.startsWith('blob:')) {
      managedBlobUrlsRef.current.add(url);
    }
  }, []);

  const collectReferencedBlobUrls = useCallback(
    (overrides?: {
      floorUrl?: string;
      platformUrl?: string;
      wallUrl?: string;
      sceneUrl?: string;
      ignoreGalleryIds?: Set<string>;
    }): Set<string> => {
      const refs = new Set<string>();
      const addIfBlob = (url: string | null | undefined) => {
        if (url && url.startsWith('blob:')) {
          refs.add(url);
        }
      };

      const current = currentSurfacesRef.current;
      addIfBlob(overrides?.floorUrl ?? current.floor.customTextureUrl);
      addIfBlob(overrides?.platformUrl ?? current.platform.customTextureUrl);
      addIfBlob(overrides?.wallUrl ?? current.wall.customTextureUrl);
      addIfBlob(overrides?.sceneUrl ?? current.scene.customImageUrl);

      addIfBlob(localFloorBlobUrlRef.current);
      addIfBlob(localPlatformBlobUrlRef.current);

      for (const img of galleryImagesRef.current) {
        if (overrides?.ignoreGalleryIds?.has(img.id)) continue;
        addIfBlob(img.downloadUrl);
      }

      const prevSnap = previousSurfaceSnapshotsRef.current;
      addIfBlob(prevSnap.floor?.customTextureUrl);
      addIfBlob(prevSnap.platform?.customTextureUrl);
      addIfBlob(prevSnap.wall?.customTextureUrl);
      addIfBlob(prevSnap.scene?.customImageUrl);

      for (const snap of historyPastRef.current) {
        addIfBlob(snap.floorSettings.customTextureUrl);
        addIfBlob(snap.platformSettings.customTextureUrl);
        addIfBlob(snap.wallSettings.customTextureUrl);
        addIfBlob(snap.sceneBackdropSettings.customImageUrl);
      }
      for (const snap of historyFutureRef.current) {
        addIfBlob(snap.floorSettings.customTextureUrl);
        addIfBlob(snap.platformSettings.customTextureUrl);
        addIfBlob(snap.wallSettings.customTextureUrl);
        addIfBlob(snap.sceneBackdropSettings.customImageUrl);
      }

      return refs;
    },
    [],
  );

  const pruneUnusedBlobUrls = useCallback(
    (overrides?: {
      floorUrl?: string;
      platformUrl?: string;
      wallUrl?: string;
      sceneUrl?: string;
      ignoreGalleryIds?: Set<string>;
    }) => {
      const activeRefs = collectReferencedBlobUrls(overrides);
      for (const tracked of Array.from(managedBlobUrlsRef.current)) {
        if (!activeRefs.has(tracked)) {
          URL.revokeObjectURL(tracked);
          managedBlobUrlsRef.current.delete(tracked);
          localGalleryFilesRef.current.delete(tracked);
        }
      }
    },
    [collectReferencedBlobUrls],
  );

  const isStoragePathReferenced = useCallback(
    (
      storagePath: string | null | undefined,
      overrides?: {
        floorStoragePath?: string;
        platformStoragePath?: string;
      },
    ): boolean => {
      if (!storagePath || !storagePath.startsWith('users/')) return false;
      const current = currentSurfacesRef.current;
      if ((overrides?.floorStoragePath ?? current.floor.customTextureStoragePath) === storagePath) {
        return true;
      }
      if (
        (overrides?.platformStoragePath ?? current.platform.customTextureStoragePath) ===
        storagePath
      ) {
        return true;
      }
      if (current.wall.customTextureStoragePath === storagePath) return true;
      if (current.scene.customImageStoragePath === storagePath) return true;
      if (galleryImagesRef.current.some((g) => g.storagePath === storagePath)) return true;

      const prev = previousSurfaceSnapshotsRef.current;
      if (
        prev.floor?.customTextureStoragePath === storagePath ||
        prev.platform?.customTextureStoragePath === storagePath ||
        prev.wall?.customTextureStoragePath === storagePath ||
        prev.scene?.customImageStoragePath === storagePath
      ) {
        return true;
      }
      if (
        historyPastRef.current.some(
          (s) =>
            s.floorSettings.customTextureStoragePath === storagePath ||
            s.platformSettings.customTextureStoragePath === storagePath ||
            s.wallSettings.customTextureStoragePath === storagePath ||
            s.sceneBackdropSettings.customImageStoragePath === storagePath,
        )
      ) {
        return true;
      }
      if (
        historyFutureRef.current.some(
          (s) =>
            s.floorSettings.customTextureStoragePath === storagePath ||
            s.platformSettings.customTextureStoragePath === storagePath ||
            s.wallSettings.customTextureStoragePath === storagePath ||
            s.sceneBackdropSettings.customImageStoragePath === storagePath,
        )
      ) {
        return true;
      }
      return false;
    },
    [],
  );

  const replaceBlobUrlInHistoryAndSnapshots = useCallback(
    (
      blobUrl: string | null | undefined,
      uploadedUrl: string,
      uploadedStoragePath: string,
      uploadedFileName: string,
    ) => {
      if (!blobUrl || !blobUrl.startsWith('blob:')) return;

      const patchSnapshot = (snap: StudioHistorySnapshot): StudioHistorySnapshot => {
        let changed = false;
        let nextFloor = snap.floorSettings;
        if (nextFloor.customTextureUrl === blobUrl) {
          nextFloor = {
            ...nextFloor,
            customTextureUrl: uploadedUrl,
            customTextureStoragePath: uploadedStoragePath,
            customTextureName: uploadedFileName || nextFloor.customTextureName,
          };
          changed = true;
        }
        let nextPlatform = snap.platformSettings;
        if (nextPlatform.customTextureUrl === blobUrl) {
          nextPlatform = {
            ...nextPlatform,
            customTextureUrl: uploadedUrl,
            customTextureStoragePath: uploadedStoragePath,
            customTextureName: uploadedFileName || nextPlatform.customTextureName,
          };
          changed = true;
        }
        let nextWall = snap.wallSettings;
        if (nextWall.customTextureUrl === blobUrl) {
          nextWall = {
            ...nextWall,
            customTextureUrl: uploadedUrl,
            customTextureStoragePath: uploadedStoragePath,
            customTextureName: uploadedFileName || nextWall.customTextureName,
          };
          changed = true;
        }
        let nextScene = snap.sceneBackdropSettings;
        if (nextScene.customImageUrl === blobUrl) {
          nextScene = {
            ...nextScene,
            customImageUrl: uploadedUrl,
            customImageStoragePath: uploadedStoragePath,
            customImageName: uploadedFileName || nextScene.customImageName,
          };
          changed = true;
        }
        return changed
          ? {
              ...snap,
              floorSettings: nextFloor,
              platformSettings: nextPlatform,
              wallSettings: nextWall,
              sceneBackdropSettings: nextScene,
            }
          : snap;
      };

      historyPastRef.current = historyPastRef.current.map(patchSnapshot);
      historyFutureRef.current = historyFutureRef.current.map(patchSnapshot);

      const prev = previousSurfaceSnapshotsRef.current;
      if (prev.floor?.customTextureUrl === blobUrl) {
        prev.floor = {
          ...prev.floor,
          customTextureUrl: uploadedUrl,
          customTextureStoragePath: uploadedStoragePath,
          customTextureName: uploadedFileName || prev.floor.customTextureName,
        };
      }
      if (prev.platform?.customTextureUrl === blobUrl) {
        prev.platform = {
          ...prev.platform,
          customTextureUrl: uploadedUrl,
          customTextureStoragePath: uploadedStoragePath,
          customTextureName: uploadedFileName || prev.platform.customTextureName,
        };
      }
      if (prev.wall?.customTextureUrl === blobUrl) {
        prev.wall = {
          ...prev.wall,
          customTextureUrl: uploadedUrl,
          customTextureStoragePath: uploadedStoragePath,
          customTextureName: uploadedFileName || prev.wall.customTextureName,
        };
      }
      if (prev.scene?.customImageUrl === blobUrl) {
        prev.scene = {
          ...prev.scene,
          customImageUrl: uploadedUrl,
          customImageStoragePath: uploadedStoragePath,
          customImageName: uploadedFileName || prev.scene.customImageName,
        };
      }
    },
    [],
  );

  const scrubDeletedImageFromHistoryAndSnapshots = useCallback(
    (deletedUrl: string, deletedStoragePath?: string) => {
      const matchesSurface = (url?: string, storagePath?: string) =>
        (Boolean(deletedUrl) && url === deletedUrl) ||
        (Boolean(deletedStoragePath) && storagePath === deletedStoragePath);

      const clearSnapshot = (snap: StudioHistorySnapshot): StudioHistorySnapshot => {
        let changed = false;
        let nextFloor = snap.floorSettings;
        if (matchesSurface(nextFloor.customTextureUrl, nextFloor.customTextureStoragePath)) {
          nextFloor = {
            ...nextFloor,
            mode: 'solid',
            customTextureUrl: '',
            customTextureStoragePath: '',
            customTextureName: '',
          };
          changed = true;
        }
        let nextPlatform = snap.platformSettings;
        if (
          matchesSurface(nextPlatform.customTextureUrl, nextPlatform.customTextureStoragePath)
        ) {
          nextPlatform = {
            ...nextPlatform,
            mode: 'solid',
            customTextureUrl: '',
            customTextureStoragePath: '',
            customTextureName: '',
          };
          changed = true;
        }
        let nextWall = snap.wallSettings;
        if (matchesSurface(nextWall.customTextureUrl, nextWall.customTextureStoragePath)) {
          nextWall = {
            ...nextWall,
            mode: 'solid',
            customTextureUrl: '',
            customTextureStoragePath: '',
            customTextureName: '',
          };
          changed = true;
        }
        let nextScene = snap.sceneBackdropSettings;
        if (matchesSurface(nextScene.customImageUrl, nextScene.customImageStoragePath)) {
          nextScene = {
            ...nextScene,
            visible: false,
            sceneId: '',
            customImageUrl: '',
            customImageStoragePath: '',
            customImageName: '',
          };
          changed = true;
        }
        return changed
          ? {
              ...snap,
              floorSettings: nextFloor,
              platformSettings: nextPlatform,
              wallSettings: nextWall,
              sceneBackdropSettings: nextScene,
            }
          : snap;
      };

      historyPastRef.current = historyPastRef.current.map(clearSnapshot);
      historyFutureRef.current = historyFutureRef.current.map(clearSnapshot);

      const prev = previousSurfaceSnapshotsRef.current;
      if (
        prev.floor &&
        matchesSurface(prev.floor.customTextureUrl, prev.floor.customTextureStoragePath)
      ) {
        prev.floor = {
          ...prev.floor,
          mode: 'solid',
          customTextureUrl: '',
          customTextureStoragePath: '',
          customTextureName: '',
        };
      }
      if (
        prev.platform &&
        matchesSurface(prev.platform.customTextureUrl, prev.platform.customTextureStoragePath)
      ) {
        prev.platform = {
          ...prev.platform,
          mode: 'solid',
          customTextureUrl: '',
          customTextureStoragePath: '',
          customTextureName: '',
        };
      }
      if (
        prev.wall &&
        matchesSurface(prev.wall.customTextureUrl, prev.wall.customTextureStoragePath)
      ) {
        prev.wall = {
          ...prev.wall,
          mode: 'solid',
          customTextureUrl: '',
          customTextureStoragePath: '',
          customTextureName: '',
        };
      }
      if (
        prev.scene &&
        matchesSurface(prev.scene.customImageUrl, prev.scene.customImageStoragePath)
      ) {
        prev.scene = {
          ...prev.scene,
          visible: false,
          sceneId: '',
          customImageUrl: '',
          customImageStoragePath: '',
          customImageName: '',
        };
      }
    },
    [],
  );

  const captureStudioSnapshot = useCallback((): StudioHistorySnapshot => {
    return {
      viewerSettings,
      cameraSettings,
      lightingSettings,
      environmentSettings,
      floorSettings,
      platformSettings,
      wallSettings,
      sceneBackdropSettings,
      transformSettings,
      sourceUnit,
      scaleFactor,
    };
  }, [
    viewerSettings,
    cameraSettings,
    lightingSettings,
    environmentSettings,
    floorSettings,
    platformSettings,
    wallSettings,
    sceneBackdropSettings,
    transformSettings,
    sourceUnit,
    scaleFactor,
  ]);

  const applyStudioSnapshot = useCallback(
    (snap: StudioHistorySnapshot) => {
      setViewerSettings({
        ...snap.viewerSettings,
        sourceUnit: snap.sourceUnit,
        scaleFactor: snap.scaleFactor,
      });
      setCameraSettings(snap.cameraSettings);
      setLightingSettings(snap.lightingSettings);
      setEnvironmentSettings(snap.environmentSettings);
      setFloorSettings(snap.floorSettings);
      setPlatformSettings(snap.platformSettings);
      setWallSettings(snap.wallSettings);
      setSceneBackdropSettings(snap.sceneBackdropSettings);
      if (onBatchModelStateChange) {
        onBatchModelStateChange(snap.sourceUnit, snap.scaleFactor, snap.transformSettings);
      } else {
        onTransformSettingsChange(snap.transformSettings);
        onSourceUnitChange(snap.sourceUnit);
        onScaleFactorChange(snap.scaleFactor);
      }
    },
    [
      onBatchModelStateChange,
      onTransformSettingsChange,
      onSourceUnitChange,
      onScaleFactorChange,
    ],
  );

  const markPendingIfPublished = useCallback(() => {
    setDraftVersion((v) => v + 1);
    setPublicationStatus((prev) =>
      prev === 'published' || publishedVersion > 0 ? 'pending_changes' : prev,
    );
  }, [publishedVersion]);

  const recordUndoSnapshot = useCallback(() => {
    const now = Date.now();
    const snap = captureStudioSnapshot();
    const past = historyPastRef.current;
    // Coalesce rapid pointer drags (< 350ms apart) into the current step
    if (now - lastHistoryPushMsRef.current > 350 || past.length === 0) {
      past.push(snap);
      if (past.length > MAX_UNDO_HISTORY) {
        past.shift();
      }
      historyFutureRef.current = [];
      lastHistoryPushMsRef.current = now;
      setHistoryTick((t) => t + 1);
      pruneUnusedBlobUrls();
    }
  }, [captureStudioSnapshot, pruneUnusedBlobUrls]);

  const handleUndo = useCallback(() => {
    const past = historyPastRef.current;
    if (past.length === 0) return;
    const prev = past.pop()!;
    historyFutureRef.current.push(captureStudioSnapshot());
    applyStudioSnapshot(prev);
    markPendingIfPublished();
    lastHistoryPushMsRef.current = 0;
    setHistoryTick((t) => t + 1);
  }, [captureStudioSnapshot, applyStudioSnapshot, markPendingIfPublished]);

  const handleRedo = useCallback(() => {
    const future = historyFutureRef.current;
    if (future.length === 0) return;
    const next = future.pop()!;
    historyPastRef.current.push(captureStudioSnapshot());
    applyStudioSnapshot(next);
    markPendingIfPublished();
    lastHistoryPushMsRef.current = 0;
    setHistoryTick((t) => t + 1);
  }, [captureStudioSnapshot, applyStudioSnapshot, markPendingIfPublished]);

  const canUndo = historyPastRef.current.length > 0;
  const canRedo = historyFutureRef.current.length > 0;

  // Keyboard shortcuts for Undo / Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Desktop Panel Pointer Resizing
  const startResizeLeft = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = leftWidth;
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(220, Math.min(360, startW + (ev.clientX - startX)));
      setLeftWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResizeRight = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightWidth;
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(300, Math.min(440, startW - (ev.clientX - startX)));
      setRightWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Sync studio state when activeProject changes
  const hydratedProjectIdRef = useRef<string | null>(null);

  // Hydrate persistent local IndexedDB gallery on mount & clean up blob URLs on unmount
  useEffect(() => {
    let cancelled = false;
    void loadAllLocalGalleryEntries()
      .then((entries) => {
        if (cancelled) {
          entries.forEach(({ image }) => {
            if (image.downloadUrl.startsWith('blob:')) {
              URL.revokeObjectURL(image.downloadUrl);
            }
          });
          return;
        }
        if (entries.length === 0) return;
        entries.forEach(({ image, file }) => {
          if (image.downloadUrl.startsWith('blob:')) {
            trackBlobUrl(image.downloadUrl);
            if (file) {
              localGalleryFilesRef.current.set(image.downloadUrl, file);
            }
          }
        });
        setGalleryImages((prev) => {
          const existingIds = new Set(prev.map((item) => item.id));
          const existingSources = new Set(
            prev.map((item) => item.sourceUrl).filter((u): u is string => Boolean(u)),
          );
          const toAdd = entries
            .map((e) => e.image)
            .filter(
              (item) =>
                !existingIds.has(item.id) &&
                !(item.sourceUrl && existingSources.has(item.sourceUrl)),
            );
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setGalleryError(
            getSafeErrorMessage(err, 'No se pudieron cargar las texturas guardadas localmente.'),
          );
        }
      });

    const localFilesMap = localGalleryFilesRef.current;
    const managedBlobs = managedBlobUrlsRef.current;
    const waitersMap = surfaceWaitersRef.current;
    return () => {
      cancelled = true;
      if (localFloorBlobUrlRef.current) {
        URL.revokeObjectURL(localFloorBlobUrlRef.current);
        localFloorBlobUrlRef.current = null;
      }
      if (localPlatformBlobUrlRef.current) {
        URL.revokeObjectURL(localPlatformBlobUrlRef.current);
        localPlatformBlobUrlRef.current = null;
      }
      localFilesMap.forEach((_, blobUrl) => {
        if (blobUrl.startsWith('blob:')) {
          URL.revokeObjectURL(blobUrl);
        }
      });
      localFilesMap.clear();
      managedBlobs.forEach((blobUrl) => {
        URL.revokeObjectURL(blobUrl);
      });
      managedBlobs.clear();
      (['floor', 'platform', 'wall', 'scene'] as const).forEach((key) => {
        waitersMap[key].forEach((w) => window.clearTimeout(w.timer));
        waitersMap[key] = [];
      });
    };
  }, [trackBlobUrl]);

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
    const hydratedVersion = activeProject.publishedVersion ?? 0;
    const hydratedIsPublic = hydratedVersion > 0 ? Boolean(activeProject.isPublic) : true;
    setIsPublic(hydratedIsPublic);
    setPublishedIsPublic(hydratedVersion > 0 ? Boolean(activeProject.isPublic) : false);
    setJustPublished(false);
    setShareId(activeProject.shareId ?? null);
    setPublicationStatus(activeProject.publicationStatus ?? 'draft');
    setPublishedVersion(hydratedVersion);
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
    setFloorSettings(activeProject.floorSettings ?? DEFAULT_FLOOR_SETTINGS);
    setPlatformSettings(activeProject.platformSettings ?? DEFAULT_PLATFORM_SETTINGS);
    setWallSettings(activeProject.wallSettings ?? DEFAULT_WALL_SETTINGS);
    setSceneBackdropSettings(
      activeProject.sceneBackdropSettings ?? DEFAULT_SCENE_BACKDROP_SETTINGS,
    );

    historyPastRef.current = [];
    historyFutureRef.current = [];
    previousSurfaceSnapshotsRef.current = {};
    setCanRestoreSurface({ floor: false, platform: false, wall: false, scene: false });
    setHistoryTick((t) => t + 1);
    setProjectLoadError(null);
    pruneUnusedBlobUrls({
      floorUrl: activeProject.floorSettings?.customTextureUrl ?? '',
      platformUrl: activeProject.platformSettings?.customTextureUrl ?? '',
      wallUrl: activeProject.wallSettings?.customTextureUrl ?? '',
      sceneUrl: activeProject.sceneBackdropSettings?.customImageUrl ?? '',
    });

    if (user && user.uid === activeProject.ownerId) {
      let stale = false;
      void Promise.allSettled([
        fetchEditorProjectById(activeProject.id),
        listProjectGalleryImages(activeProject.id),
        listEnvironmentPresets(activeProject.id),
      ]).then(([projectRes, galleryRes, presetsRes]) => {
        if (stale || hydratedProjectIdRef.current !== activeProject.id) return;

        if (projectRes.status === 'fulfilled') {
          setFolders(projectRes.value.folders);
          setItems(projectRes.value.items);
        } else {
          setProjectLoadError(
            getSafeErrorMessage(
              projectRes.reason,
              'No se pudieron cargar las carpetas y archivos del proyecto.',
            ),
          );
        }

        if (galleryRes.status === 'fulfilled') {
          const fetchedGallery = galleryRes.value;
          setGalleryImages((prev) => {
            const localOnly = prev.filter((item) => item.projectId === 'local');
            const cloudUrls = new Set(fetchedGallery.map((g) => g.sourceUrl || g.downloadUrl));
            const keepLocal = localOnly.filter(
              (item) => !cloudUrls.has(item.sourceUrl || item.downloadUrl),
            );
            return [...fetchedGallery, ...keepLocal];
          });
        } else {
          setGalleryError(
            getSafeErrorMessage(galleryRes.reason, 'No se pudo cargar la galería en la nube.'),
          );
        }

        if (presetsRes.status === 'fulfilled') {
          setSavedPresets(presetsRes.value);
        } else {
          setProjectLoadError((prev) =>
            prev ||
            getSafeErrorMessage(
              presetsRes.reason,
              'No se pudieron cargar las combinaciones de ambiente guardadas.',
            ),
          );
        }
      });
      return () => {
        stale = true;
      };
    }
  }, [activeProject, modelLabel, title, authorName, user, pruneUnusedBlobUrls]);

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
      floorSettings,
      platformSettings,
      wallSettings,
      sceneBackdropSettings,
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
    floorSettings,
    platformSettings,
    wallSettings,
    sceneBackdropSettings,
    user?.displayName,
  ]);

  const handleSurfaceStatus = useCallback(
    (surface: EnvironmentSurfaceTarget, nextStatus: SurfaceTextureStatus) => {
      surfaceStatusesRef.current[surface] = nextStatus;
      setSurfaceStatuses((prev) => ({ ...prev, [surface]: nextStatus }));

      const queue = surfaceWaitersRef.current[surface];
      if (queue.length === 0) return;

      const remaining: typeof queue = [];
      for (const waiter of queue) {
        const matchesUrl = !nextStatus.targetUrl || nextStatus.targetUrl === waiter.expectedUrl;
        if (nextStatus.status === 'applied' && nextStatus.targetUrl === waiter.expectedUrl) {
          window.clearTimeout(waiter.timer);
          waiter.resolve();
        } else if (nextStatus.status === 'error' && matchesUrl) {
          window.clearTimeout(waiter.timer);
          waiter.reject(
            new Error(
              nextStatus.message ||
                'No se pudo cargar esta imagen. Comprobá su disponibilidad o seleccioná otra.',
            ),
          );
        } else {
          remaining.push(waiter);
        }
      }
      surfaceWaitersRef.current[surface] = remaining;
    },
    [],
  );

  const waitForSurfaceApply = useCallback(
    (
      surface: EnvironmentSurfaceTarget,
      expectedUrl: string,
      timeoutMs = 15000,
    ): Promise<void> => {
      const current = surfaceStatusesRef.current[surface];
      if (current.status === 'applied' && current.targetUrl === expectedUrl) {
        return new Promise((resolve) => {
          requestAnimationFrame(() => resolve());
        });
      }

      return new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => {
          surfaceWaitersRef.current[surface] = surfaceWaitersRef.current[surface].filter(
            (w) => w.timer !== timer,
          );
          reject(
            new Error(
              'No se pudo confirmar el renderizado de esta textura en el visor 3D. Seleccioná otra imagen.',
            ),
          );
        }, timeoutMs);

        surfaceWaitersRef.current[surface].push({
          expectedUrl,
          resolve,
          reject,
          timer,
        });
      });
    },
    [],
  );

  const safeRevokeBlobUrl = useCallback(
    (
      blobUrl: string | null | undefined,
      overrides?: {
        floorUrl?: string;
        platformUrl?: string;
        wallUrl?: string;
        sceneUrl?: string;
      },
    ) => {
      trackBlobUrl(blobUrl);
      pruneUnusedBlobUrls(overrides);
    },
    [trackBlobUrl, pruneUnusedBlobUrls],
  );

  const flushPendingCustomFloorUpload = useCallback(
    async (projectId: string, currentFloor: FloorSettings): Promise<FloorSettings> => {
      const pendingFile = pendingCustomFloorFileRef.current;
      if (!pendingFile || !user) return currentFloor;

      setIsUploadingCustomFloor(true);
      setCustomFloorUploadPercent(10);
      try {
        const previousPath = currentFloor.customTextureStoragePath;
        const uploaded = await uploadCustomFloorTexture(projectId, pendingFile, (pct) => {
          setCustomFloorUploadPercent(pct);
        });
        const oldBlob = localFloorBlobUrlRef.current;
        localFloorBlobUrlRef.current = null;
        pendingCustomFloorFileRef.current = null;
        setHasPendingLocalCustomFloor(false);

        replaceBlobUrlInHistoryAndSnapshots(
          oldBlob,
          uploaded.downloadUrl,
          uploaded.storagePath,
          uploaded.fileName,
        );

        const nextFloor: FloorSettings = {
          ...currentFloor,
          mode: 'custom',
          visible: true,
          customTextureUrl: uploaded.downloadUrl,
          customTextureStoragePath: uploaded.storagePath,
          customTextureName: uploaded.fileName,
        };
        setFloorSettings(nextFloor);

        if (
          publishedVersion === 0 &&
          previousPath &&
          previousPath !== uploaded.storagePath &&
          !isStoragePathReferenced(previousPath, { floorStoragePath: uploaded.storagePath })
        ) {
          void deleteCustomFloorTexture(previousPath);
        }

        safeRevokeBlobUrl(oldBlob, { floorUrl: uploaded.downloadUrl });
        return nextFloor;
      } finally {
        setIsUploadingCustomFloor(false);
        setCustomFloorUploadPercent(0);
      }
    },
    [
      user,
      publishedVersion,
      replaceBlobUrlInHistoryAndSnapshots,
      isStoragePathReferenced,
      safeRevokeBlobUrl,
    ],
  );

  const flushPendingCustomPlatformUpload = useCallback(
    async (projectId: string, currentPlatform: PlatformSettings): Promise<PlatformSettings> => {
      const pendingFile = pendingCustomPlatformFileRef.current;
      if (!pendingFile || !user) return currentPlatform;

      setIsUploadingCustomPlatform(true);
      setCustomPlatformUploadPercent(10);
      try {
        const previousPath = currentPlatform.customTextureStoragePath;
        const uploaded = await uploadCustomFloorTexture(projectId, pendingFile, (pct) => {
          setCustomPlatformUploadPercent(pct);
        });
        const oldBlob = localPlatformBlobUrlRef.current;
        localPlatformBlobUrlRef.current = null;
        pendingCustomPlatformFileRef.current = null;
        setHasPendingLocalCustomPlatform(false);

        replaceBlobUrlInHistoryAndSnapshots(
          oldBlob,
          uploaded.downloadUrl,
          uploaded.storagePath,
          uploaded.fileName,
        );

        const nextPlatform: PlatformSettings = {
          ...currentPlatform,
          mode: 'custom',
          visible: true,
          customTextureUrl: uploaded.downloadUrl,
          customTextureStoragePath: uploaded.storagePath,
          customTextureName: uploaded.fileName,
        };
        setPlatformSettings(nextPlatform);

        if (
          publishedVersion === 0 &&
          previousPath &&
          previousPath !== uploaded.storagePath &&
          !isStoragePathReferenced(previousPath, { platformStoragePath: uploaded.storagePath })
        ) {
          void deleteCustomFloorTexture(previousPath);
        }

        safeRevokeBlobUrl(oldBlob, { platformUrl: uploaded.downloadUrl });
        return nextPlatform;
      } finally {
        setIsUploadingCustomPlatform(false);
        setCustomPlatformUploadPercent(0);
      }
    },
    [
      user,
      publishedVersion,
      replaceBlobUrlInHistoryAndSnapshots,
      isStoragePathReferenced,
      safeRevokeBlobUrl,
    ],
  );

  const flushPendingEnvironmentUploads = useCallback(
    async (
      projectId: string,
      currentFloor: FloorSettings,
      currentPlatform: PlatformSettings,
      currentWall: WallSettings,
      currentScene: SceneBackdropSettings,
    ): Promise<{
      floor: FloorSettings;
      platform: PlatformSettings;
      wall: WallSettings;
      scene: SceneBackdropSettings;
    }> => {
      let nextFloor = await flushPendingCustomFloorUpload(projectId, currentFloor);
      let nextPlatform = await flushPendingCustomPlatformUpload(projectId, currentPlatform);
      let nextWall = currentWall;
      let nextScene = currentScene;

      if (!user) {
        return { floor: nextFloor, platform: nextPlatform, wall: nextWall, scene: nextScene };
      }

      const blobToUploaded = new Map<string, PersonalGalleryImage>();
      const localMap = localGalleryFilesRef.current;

      const resolveLocalBlob = async (
        blobUrl: string,
        target: EnvironmentSurfaceTarget,
      ): Promise<PersonalGalleryImage | null> => {
        if (!blobUrl.startsWith('blob:')) return null;
        const existing = blobToUploaded.get(blobUrl);
        if (existing) {
          if (!existing.usages.includes(target)) {
            const nextUsages = [...existing.usages, target];
            existing.usages = nextUsages;
            try {
              await updateGalleryImageUsages(projectId, existing.id, nextUsages);
            } catch (usageErr) {
              setGalleryError(
                getSafeErrorMessage(usageErr, 'No se pudo actualizar el uso de la imagen.'),
              );
            }
          }
          return existing;
        }
        const file = localMap.get(blobUrl);
        if (!file) return null;
        const matchingGallery = galleryImagesRef.current.find((g) => g.downloadUrl === blobUrl);
        const uploaded = await uploadGalleryImage(
          projectId,
          file,
          target,
          undefined,
          matchingGallery
            ? {
                originKind: matchingGallery.originKind,
                webSource: matchingGallery.webSource,
                sourceUrl: matchingGallery.sourceUrl,
                author: matchingGallery.author,
                license: matchingGallery.license,
              }
            : undefined,
        );
        blobToUploaded.set(blobUrl, uploaded);
        replaceBlobUrlInHistoryAndSnapshots(
          blobUrl,
          uploaded.downloadUrl,
          uploaded.storagePath,
          uploaded.fileName,
        );
        const nextGallery = [
          uploaded,
          ...galleryImagesRef.current.filter((item) => item.downloadUrl !== blobUrl),
        ];
        galleryImagesRef.current = nextGallery;
        setGalleryImages(nextGallery);
        localMap.delete(blobUrl);
        trackBlobUrl(blobUrl);
        return uploaded;
      };

      if (nextFloor.mode === 'custom' && nextFloor.customTextureUrl.startsWith('blob:')) {
        const uploaded = await resolveLocalBlob(nextFloor.customTextureUrl, 'floor');
        if (uploaded) {
          nextFloor = {
            ...nextFloor,
            customTextureUrl: uploaded.downloadUrl,
            customTextureStoragePath: uploaded.storagePath,
            customTextureName: uploaded.fileName,
          };
          setFloorSettings(nextFloor);
        }
      }

      if (nextPlatform.mode === 'custom' && nextPlatform.customTextureUrl.startsWith('blob:')) {
        const uploaded = await resolveLocalBlob(nextPlatform.customTextureUrl, 'platform');
        if (uploaded) {
          nextPlatform = {
            ...nextPlatform,
            customTextureUrl: uploaded.downloadUrl,
            customTextureStoragePath: uploaded.storagePath,
            customTextureName: uploaded.fileName,
          };
          setPlatformSettings(nextPlatform);
        }
      }

      if (nextWall.mode === 'custom' && nextWall.customTextureUrl.startsWith('blob:')) {
        const uploaded = await resolveLocalBlob(nextWall.customTextureUrl, 'wall');
        if (uploaded) {
          nextWall = {
            ...nextWall,
            customTextureUrl: uploaded.downloadUrl,
            customTextureStoragePath: uploaded.storagePath,
            customTextureName: uploaded.fileName,
          };
          setWallSettings(nextWall);
        }
      }

      if (nextScene.customImageUrl.startsWith('blob:')) {
        const uploaded = await resolveLocalBlob(nextScene.customImageUrl, 'scene');
        if (uploaded) {
          nextScene = {
            ...nextScene,
            sceneId: '',
            customImageUrl: uploaded.downloadUrl,
            customImageStoragePath: uploaded.storagePath,
            customImageName: uploaded.fileName,
          };
          setSceneBackdropSettings(nextScene);
        }
      }

      pruneUnusedBlobUrls({
        floorUrl: nextFloor.customTextureUrl,
        platformUrl: nextPlatform.customTextureUrl,
        wallUrl: nextWall.customTextureUrl,
        sceneUrl: nextScene.customImageUrl,
      });

      return { floor: nextFloor, platform: nextPlatform, wall: nextWall, scene: nextScene };
    },
    [
      user,
      flushPendingCustomFloorUpload,
      flushPendingCustomPlatformUpload,
      replaceBlobUrlInHistoryAndSnapshots,
      trackBlobUrl,
      pruneUnusedBlobUrls,
    ],
  );

  const registerLocalFileInGallery = useCallback(
    async (
      file: File,
      previewUrl: string,
      dims: { width: number; height: number; detectedMime: string },
      initialTarget: EnvironmentSurfaceTarget,
      metadata?: UploadGalleryMetadata,
    ) => {
      const dup = galleryImagesRef.current.find((item) =>
        metadata?.originKind === 'web' && metadata.sourceUrl
          ? item.sourceUrl === metadata.sourceUrl || item.downloadUrl === metadata.sourceUrl
          : item.fileName === file.name && item.sizeBytes === file.size,
      );
      if (dup) {
        if (!dup.usages.includes(initialTarget)) {
          const nextUsages: EnvironmentSurfaceTarget[] = [...dup.usages, initialTarget];
          setGalleryImages((prev) =>
            prev.map((item) => (item.id === dup.id ? { ...item, usages: nextUsages } : item)),
          );
          await updateLocalGalleryEntryUsages(dup.id, nextUsages).catch(() => {});
        }
        return;
      }

      const id = `local_gal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      trackBlobUrl(previewUrl);
      localGalleryFilesRef.current.set(previewUrl, file);
      const entry: PersonalGalleryImage = {
        id,
        projectId: 'local',
        ownerId: user?.uid || 'guest',
        fileName: file.name,
        storagePath: '',
        downloadUrl: previewUrl,
        mimeType: dims.detectedMime || file.type || 'image/png',
        sizeBytes: file.size,
        width: dims.width,
        height: dims.height,
        usages: [initialTarget],
        originKind: metadata?.originKind ?? 'local',
        webSource: metadata?.webSource,
        sourceUrl: metadata?.sourceUrl,
        author: metadata?.author,
        license: metadata?.license,
      };
      setGalleryImages((prev) => [entry, ...prev]);
      await saveLocalGalleryEntry({
        id,
        fileName: entry.fileName,
        mimeType: entry.mimeType,
        sizeBytes: entry.sizeBytes,
        width: entry.width,
        height: entry.height,
        usages: entry.usages,
        originKind: entry.originKind,
        webSource: entry.webSource,
        sourceUrl: entry.sourceUrl,
        author: entry.author,
        license: entry.license,
        createdAtMs: Date.now(),
        blob: file,
      }).catch((err) => {
        console.warn('Local gallery save failed:', getSafeErrorMessage(err));
      });
    },
    [user?.uid, trackBlobUrl],
  );

  const handleSelectCustomFloorFile = useCallback(
    async (file: File): Promise<void> => {
      setFloorTextureError(null);
      const dims = await readImageDimensions(file);
      recordUndoSnapshot();

      const prevSnapshot = { ...floorSettings };
      previousSurfaceSnapshotsRef.current.floor = prevSnapshot;
      setCanRestoreSurface((prev) => ({ ...prev, floor: true }));

      const oldBlob = localFloorBlobUrlRef.current;
      const previewUrl = URL.createObjectURL(file);
      trackBlobUrl(previewUrl);
      localFloorBlobUrlRef.current = previewUrl;
      pendingCustomFloorFileRef.current = file;
      setHasPendingLocalCustomFloor(true);
      safeRevokeBlobUrl(oldBlob, { floorUrl: previewUrl });

      const optimisticFloor: FloorSettings = {
        ...floorSettings,
        visible: true,
        mode: 'custom',
        customTextureUrl: previewUrl,
        customTextureName: file.name,
      };
      setFloorSettings(optimisticFloor);
      markPendingIfPublished();

      try {
        await waitForSurfaceApply('floor', previewUrl);
      } catch (renderErr) {
        setFloorSettings(prevSnapshot);
        localFloorBlobUrlRef.current = null;
        pendingCustomFloorFileRef.current = null;
        setHasPendingLocalCustomFloor(false);
        safeRevokeBlobUrl(previewUrl, { floorUrl: prevSnapshot.customTextureUrl });
        const msg = getSafeErrorMessage(
          renderErr,
          'No se pudo cargar esta imagen. Comprobá su disponibilidad o seleccioná otra.',
        );
        setFloorTextureError(msg);
        throw new Error(msg);
      }

      await registerLocalFileInGallery(file, previewUrl, dims, 'floor');

      if (user && modelObject && stats) {
        try {
          const proj = await ensureDraftProject();
          await flushPendingCustomFloorUpload(proj.id, optimisticFloor);
        } catch (err) {
          setFloorTextureError(
            getSafeErrorMessage(err, 'No se pudo subir la textura personalizada del piso.'),
          );
        }
      }
    },
    [
      recordUndoSnapshot,
      floorSettings,
      trackBlobUrl,
      safeRevokeBlobUrl,
      markPendingIfPublished,
      waitForSurfaceApply,
      registerLocalFileInGallery,
      user,
      modelObject,
      stats,
      ensureDraftProject,
      flushPendingCustomFloorUpload,
    ],
  );

  const handleRemoveCustomFloor = useCallback(() => {
    recordUndoSnapshot();
    setFloorTextureError(null);
    const oldBlob = localFloorBlobUrlRef.current;
    localFloorBlobUrlRef.current = null;
    pendingCustomFloorFileRef.current = null;
    setHasPendingLocalCustomFloor(false);
    safeRevokeBlobUrl(oldBlob, { floorUrl: '' });

    if (
      publishedVersion === 0 &&
      floorSettings.customTextureStoragePath &&
      !isStoragePathReferenced(floorSettings.customTextureStoragePath, { floorStoragePath: '' })
    ) {
      void deleteCustomFloorTexture(floorSettings.customTextureStoragePath);
    }
    setFloorSettings((prev) => ({
      ...prev,
      mode: 'solid',
      customTextureUrl: '',
      customTextureStoragePath: '',
      customTextureName: '',
    }));
    markPendingIfPublished();
  }, [
    recordUndoSnapshot,
    safeRevokeBlobUrl,
    publishedVersion,
    floorSettings.customTextureStoragePath,
    isStoragePathReferenced,
    markPendingIfPublished,
  ]);

  const handleSelectCustomPlatformFile = useCallback(
    async (file: File): Promise<void> => {
      setPlatformTextureError(null);
      const dims = await readImageDimensions(file);
      recordUndoSnapshot();

      const prevSnapshot = { ...platformSettings };
      previousSurfaceSnapshotsRef.current.platform = prevSnapshot;
      setCanRestoreSurface((prev) => ({ ...prev, platform: true }));

      const oldBlob = localPlatformBlobUrlRef.current;
      const previewUrl = URL.createObjectURL(file);
      trackBlobUrl(previewUrl);
      localPlatformBlobUrlRef.current = previewUrl;
      pendingCustomPlatformFileRef.current = file;
      setHasPendingLocalCustomPlatform(true);
      safeRevokeBlobUrl(oldBlob, { platformUrl: previewUrl });

      const optimisticPlatform: PlatformSettings = {
        ...platformSettings,
        visible: true,
        mode: 'custom',
        customTextureUrl: previewUrl,
        customTextureName: file.name,
      };
      setPlatformSettings(optimisticPlatform);
      markPendingIfPublished();

      try {
        await waitForSurfaceApply('platform', previewUrl);
      } catch (renderErr) {
        setPlatformSettings(prevSnapshot);
        localPlatformBlobUrlRef.current = null;
        pendingCustomPlatformFileRef.current = null;
        setHasPendingLocalCustomPlatform(false);
        safeRevokeBlobUrl(previewUrl, { platformUrl: prevSnapshot.customTextureUrl });
        const msg = getSafeErrorMessage(
          renderErr,
          'No se pudo cargar esta imagen. Comprobá su disponibilidad o seleccioná otra.',
        );
        setPlatformTextureError(msg);
        throw new Error(msg);
      }

      await registerLocalFileInGallery(file, previewUrl, dims, 'platform');

      if (user && modelObject && stats) {
        try {
          const proj = await ensureDraftProject();
          await flushPendingCustomPlatformUpload(proj.id, optimisticPlatform);
        } catch (err) {
          setPlatformTextureError(
            getSafeErrorMessage(
              err,
              'No se pudo subir la textura personalizada de la plataforma.',
            ),
          );
        }
      }
    },
    [
      recordUndoSnapshot,
      platformSettings,
      trackBlobUrl,
      safeRevokeBlobUrl,
      markPendingIfPublished,
      waitForSurfaceApply,
      registerLocalFileInGallery,
      user,
      modelObject,
      stats,
      ensureDraftProject,
      flushPendingCustomPlatformUpload,
    ],
  );

  const handleRemoveCustomPlatform = useCallback(() => {
    recordUndoSnapshot();
    setPlatformTextureError(null);
    const oldBlob = localPlatformBlobUrlRef.current;
    localPlatformBlobUrlRef.current = null;
    pendingCustomPlatformFileRef.current = null;
    setHasPendingLocalCustomPlatform(false);
    safeRevokeBlobUrl(oldBlob, { platformUrl: '' });

    if (
      publishedVersion === 0 &&
      platformSettings.customTextureStoragePath &&
      !isStoragePathReferenced(platformSettings.customTextureStoragePath, {
        platformStoragePath: '',
      })
    ) {
      void deleteCustomFloorTexture(platformSettings.customTextureStoragePath);
    }
    setPlatformSettings((prev) => ({
      ...prev,
      mode: 'solid',
      customTextureUrl: '',
      customTextureStoragePath: '',
      customTextureName: '',
    }));
    markPendingIfPublished();
  }, [
    recordUndoSnapshot,
    safeRevokeBlobUrl,
    publishedVersion,
    platformSettings.customTextureStoragePath,
    isStoragePathReferenced,
    markPendingIfPublished,
  ]);

  const applyAndVerifySurface = useCallback(
    async (image: PersonalGalleryImage, target: EnvironmentSurfaceTarget): Promise<void> => {
      recordUndoSnapshot();
      const expectedUrl = image.downloadUrl;

      if (target === 'floor') {
        const snapshot = { ...floorSettings };
        previousSurfaceSnapshotsRef.current.floor = snapshot;
        setCanRestoreSurface((prev) => ({ ...prev, floor: true }));

        const oldBlob = localFloorBlobUrlRef.current;
        localFloorBlobUrlRef.current = null;
        pendingCustomFloorFileRef.current = null;
        setHasPendingLocalCustomFloor(false);
        setFloorTextureError(null);
        safeRevokeBlobUrl(oldBlob, { floorUrl: expectedUrl });

        setFloorSettings((prev) => ({
          ...prev,
          visible: true,
          mode: 'custom',
          customTextureUrl: expectedUrl,
          customTextureStoragePath: image.storagePath,
          customTextureName: image.fileName,
        }));

        try {
          await waitForSurfaceApply('floor', expectedUrl);
        } catch (err) {
          setFloorSettings(snapshot);
          const msg = getSafeErrorMessage(
            err,
            'No se pudo cargar esta imagen. Comprobá su disponibilidad o seleccioná otra.',
          );
          setFloorTextureError(msg);
          throw new Error(msg);
        }
      } else if (target === 'platform') {
        const snapshot = { ...platformSettings };
        previousSurfaceSnapshotsRef.current.platform = snapshot;
        setCanRestoreSurface((prev) => ({ ...prev, platform: true }));

        const oldBlob = localPlatformBlobUrlRef.current;
        localPlatformBlobUrlRef.current = null;
        pendingCustomPlatformFileRef.current = null;
        setHasPendingLocalCustomPlatform(false);
        setPlatformTextureError(null);
        safeRevokeBlobUrl(oldBlob, { platformUrl: expectedUrl });

        setPlatformSettings((prev) => ({
          ...prev,
          visible: true,
          mode: 'custom',
          customTextureUrl: expectedUrl,
          customTextureStoragePath: image.storagePath,
          customTextureName: image.fileName,
        }));

        try {
          await waitForSurfaceApply('platform', expectedUrl);
        } catch (err) {
          setPlatformSettings(snapshot);
          const msg = getSafeErrorMessage(
            err,
            'No se pudo cargar esta imagen. Comprobá su disponibilidad o seleccioná otra.',
          );
          setPlatformTextureError(msg);
          throw new Error(msg);
        }
      } else if (target === 'wall') {
        const snapshot = { ...wallSettings };
        previousSurfaceSnapshotsRef.current.wall = snapshot;
        setCanRestoreSurface((prev) => ({ ...prev, wall: true }));

        setWallTextureError(null);
        setWallSettings((prev) => ({
          ...prev,
          visible: true,
          mode: 'custom',
          customTextureUrl: expectedUrl,
          customTextureStoragePath: image.storagePath,
          customTextureName: image.fileName,
        }));

        try {
          await waitForSurfaceApply('wall', expectedUrl);
        } catch (err) {
          setWallSettings(snapshot);
          const msg = getSafeErrorMessage(
            err,
            'No se pudo cargar esta imagen. Comprobá su disponibilidad o seleccioná otra.',
          );
          setWallTextureError(msg);
          throw new Error(msg);
        }
      } else {
        const snapshot = { ...sceneBackdropSettings };
        previousSurfaceSnapshotsRef.current.scene = snapshot;
        setCanRestoreSurface((prev) => ({ ...prev, scene: true }));

        setSceneBackdropError(null);
        setSceneBackdropSettings((prev) => ({
          ...prev,
          visible: true,
          sceneId: '',
          customImageUrl: expectedUrl,
          customImageStoragePath: image.storagePath,
          customImageName: image.fileName,
        }));

        try {
          await waitForSurfaceApply('scene', expectedUrl);
        } catch (err) {
          setSceneBackdropSettings(snapshot);
          const msg = getSafeErrorMessage(
            err,
            'No se pudo cargar esta imagen. Comprobá su disponibilidad o seleccioná otra.',
          );
          setSceneBackdropError(msg);
          throw new Error(msg);
        }
      }
      markPendingIfPublished();
    },
    [
      recordUndoSnapshot,
      floorSettings,
      platformSettings,
      wallSettings,
      sceneBackdropSettings,
      safeRevokeBlobUrl,
      waitForSurfaceApply,
      markPendingIfPublished,
    ],
  );

  const handleRestorePreviousSurface = useCallback(
    (surface: EnvironmentSurfaceTarget) => {
      const snap = previousSurfaceSnapshotsRef.current;
      recordUndoSnapshot();
      if (surface === 'floor' && snap.floor) {
        setFloorTextureError(null);
        setFloorSettings(snap.floor);
      } else if (surface === 'platform' && snap.platform) {
        setPlatformTextureError(null);
        setPlatformSettings(snap.platform);
      } else if (surface === 'wall' && snap.wall) {
        setWallTextureError(null);
        setWallSettings(snap.wall);
      } else if (surface === 'scene' && snap.scene) {
        setSceneBackdropError(null);
        setSceneBackdropSettings(snap.scene);
      }
      setCanRestoreSurface((prev) => ({ ...prev, [surface]: false }));
      markPendingIfPublished();
    },
    [recordUndoSnapshot, markPendingIfPublished],
  );

  const handleUploadGalleryFiles = useCallback(
    async (
      files: File[],
      initialTarget?: EnvironmentSurfaceTarget,
      metadata?: UploadGalleryMetadata,
    ): Promise<UploadGalleryResult> => {
      if (files.length === 0) {
        return { uploaded: [], cloudSynced: false, applyStatus: 'not_applied' };
      }
      setGalleryError(null);
      setIsUploadingGallery(true);
      setGalleryUploadPercent(5);

      try {
        const canPersistToCloud = Boolean(user && (activeProject || (modelObject && stats)));
        let proj: SavedProject | null = null;
        let storageWarning: string | undefined;
        let cloudSynced = false;

        if (canPersistToCloud) {
          try {
            proj = await ensureDraftProject();
          } catch (draftErr) {
            storageWarning = getSafeErrorMessage(
              draftErr,
              'No se pudo inicializar el borrador en la nube.',
            );
          }
        }

        const resultItems: PersonalGalleryImage[] = [];
        const newItems: PersonalGalleryImage[] = [];

        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const dims = await readImageDimensions(file);

          // Deduplicate against already saved gallery assets
          const duplicate = galleryImagesRef.current.find((item) =>
            metadata?.originKind === 'web' && metadata.sourceUrl
              ? item.sourceUrl === metadata.sourceUrl || item.downloadUrl === metadata.sourceUrl
              : item.fileName === file.name && item.sizeBytes === file.size,
          );

          if (duplicate) {
            let finalDup = duplicate;
            if (initialTarget && !duplicate.usages.includes(initialTarget)) {
              const nextUsages: EnvironmentSurfaceTarget[] = [...duplicate.usages, initialTarget];
              finalDup = { ...duplicate, usages: nextUsages };
              setGalleryImages((prev) =>
                prev.map((item) => (item.id === duplicate.id ? finalDup : item)),
              );
              await updateLocalGalleryEntryUsages(duplicate.id, nextUsages).catch(() => {});
              if (proj && duplicate.projectId === proj.id) {
                await updateGalleryImageUsages(proj.id, duplicate.id, nextUsages).catch((err) => {
                  setGalleryError(
                    getSafeErrorMessage(err, 'No se pudo actualizar el uso de la imagen.'),
                  );
                });
              }
            }
            if (duplicate.storagePath && !duplicate.storagePath.startsWith('local/')) {
              cloudSynced = true;
            }
            resultItems.push(finalDup);
            setGalleryUploadPercent(Math.round(((i + 1) / files.length) * 100));
            continue;
          }

          if (proj) {
            try {
              const uploaded = await uploadGalleryImage(
                proj.id,
                file,
                initialTarget,
                (pct) => {
                  const overall = Math.round(((i + pct / 100) / files.length) * 100);
                  setGalleryUploadPercent(Math.max(5, Math.min(99, overall)));
                },
                metadata,
              );
              resultItems.push(uploaded);
              newItems.push(uploaded);
              cloudSynced = true;
              continue;
            } catch (cloudErr) {
              storageWarning = getSafeErrorMessage(
                cloudErr,
                'No se pudo subir la imagen a la nube; se guardó localmente.',
              );
            }
          }

          // Local verified fallback (browser session blob + IndexedDB persistence)
          const id = `local_gal_${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 5)}`;
          const blobUrl = URL.createObjectURL(file);
          trackBlobUrl(blobUrl);
          localGalleryFilesRef.current.set(blobUrl, file);
          const localItem: PersonalGalleryImage = {
            id,
            projectId: 'local',
            ownerId: user?.uid || 'guest',
            fileName: file.name,
            storagePath: '',
            downloadUrl: blobUrl,
            mimeType: dims.detectedMime || file.type || 'image/png',
            sizeBytes: file.size,
            width: dims.width,
            height: dims.height,
            usages: initialTarget ? [initialTarget] : [],
            originKind: metadata?.originKind ?? 'local',
            webSource: metadata?.webSource,
            sourceUrl: metadata?.sourceUrl,
            author: metadata?.author,
            license: metadata?.license,
          };

          await saveLocalGalleryEntry({
            id,
            fileName: localItem.fileName,
            mimeType: localItem.mimeType,
            sizeBytes: localItem.sizeBytes,
            width: localItem.width,
            height: localItem.height,
            usages: localItem.usages,
            originKind: localItem.originKind,
            webSource: localItem.webSource,
            sourceUrl: localItem.sourceUrl,
            author: localItem.author,
            license: localItem.license,
            createdAtMs: Date.now() + i,
            blob: file,
          }).catch((err) => {
            console.warn('Local gallery cache error:', getSafeErrorMessage(err));
          });

          resultItems.push(localItem);
          newItems.push(localItem);
          setGalleryUploadPercent(Math.round(((i + 1) / files.length) * 100));
        }

        if (newItems.length > 0) {
          setGalleryImages((prev) => [...[...newItems].reverse(), ...prev]);
        }

        if (storageWarning && !initialTarget) {
          setGalleryError(storageWarning);
        }

        let applyStatus: 'applied' | 'not_applied' = 'not_applied';
        if (initialTarget && resultItems.length > 0) {
          const targetItem = resultItems[resultItems.length - 1];
          await applyAndVerifySurface(targetItem, initialTarget);
          applyStatus = 'applied';
        }

        return {
          uploaded: resultItems,
          cloudSynced,
          storageWarning,
          applyStatus,
          surface: initialTarget,
        };
      } catch (err) {
        const msg = getSafeErrorMessage(err, 'No se pudieron procesar las imágenes.');
        setGalleryError(msg);
        throw new Error(msg);
      } finally {
        setIsUploadingGallery(false);
        setGalleryUploadPercent(0);
      }
    },
    [user, activeProject, modelObject, stats, ensureDraftProject, applyAndVerifySurface, trackBlobUrl],
  );

  const handleAssignGalleryImage = useCallback(
    async (image: PersonalGalleryImage, target: EnvironmentSurfaceTarget) => {
      setGalleryError(null);
      try {
        await applyAndVerifySurface(image, target);

        const nextUsages: EnvironmentSurfaceTarget[] = image.usages.includes(target)
          ? image.usages
          : [...image.usages, target];

        setGalleryImages((prev) =>
          prev.map((item) => (item.id === image.id ? { ...item, usages: nextUsages } : item)),
        );

        await updateLocalGalleryEntryUsages(image.id, nextUsages).catch(() => {});
        if (user && activeProject && image.projectId === activeProject.id) {
          await updateGalleryImageUsages(activeProject.id, image.id, nextUsages);
        }
      } catch (err) {
        const msg = getSafeErrorMessage(err, 'No se pudo asignar la imagen.');
        setGalleryError(msg);
        throw new Error(msg);
      }
    },
    [applyAndVerifySurface, user, activeProject],
  );

  const handleDeleteGalleryImage = useCallback(
    async (image: PersonalGalleryImage) => {
      setGalleryError(null);
      try {
        if (user && activeProject && image.projectId === activeProject.id) {
          await deleteGalleryImage(activeProject.id, image);
        }
        await deleteLocalGalleryEntry(image.id).catch(() => {});

        const nextFloorUrl =
          floorSettings.customTextureUrl === image.downloadUrl
            ? ''
            : floorSettings.customTextureUrl;
        const nextPlatformUrl =
          platformSettings.customTextureUrl === image.downloadUrl
            ? ''
            : platformSettings.customTextureUrl;
        const nextWallUrl =
          wallSettings.customTextureUrl === image.downloadUrl
            ? ''
            : wallSettings.customTextureUrl;
        const nextSceneUrl =
          sceneBackdropSettings.customImageUrl === image.downloadUrl
            ? ''
            : sceneBackdropSettings.customImageUrl;

        scrubDeletedImageFromHistoryAndSnapshots(image.downloadUrl, image.storagePath);

        if (floorSettings.customTextureUrl === image.downloadUrl) {
          setFloorSettings((prev) => ({
            ...prev,
            mode: 'solid',
            customTextureUrl: '',
            customTextureStoragePath: '',
            customTextureName: '',
          }));
        }
        if (platformSettings.customTextureUrl === image.downloadUrl) {
          setPlatformSettings((prev) => ({
            ...prev,
            mode: 'solid',
            customTextureUrl: '',
            customTextureStoragePath: '',
            customTextureName: '',
          }));
        }
        if (wallSettings.customTextureUrl === image.downloadUrl) {
          setWallSettings((prev) => ({
            ...prev,
            mode: 'solid',
            customTextureUrl: '',
            customTextureStoragePath: '',
            customTextureName: '',
          }));
        }
        if (sceneBackdropSettings.customImageUrl === image.downloadUrl) {
          setSceneBackdropSettings((prev) => ({
            ...prev,
            visible: false,
            sceneId: '',
            customImageUrl: '',
            customImageStoragePath: '',
            customImageName: '',
          }));
        }

        const nextGallery = galleryImagesRef.current.filter((item) => item.id !== image.id);
        galleryImagesRef.current = nextGallery;
        setGalleryImages(nextGallery);

        if (image.downloadUrl.startsWith('blob:')) {
          trackBlobUrl(image.downloadUrl);
          localGalleryFilesRef.current.delete(image.downloadUrl);
        }
        pruneUnusedBlobUrls({
          floorUrl: nextFloorUrl,
          platformUrl: nextPlatformUrl,
          wallUrl: nextWallUrl,
          sceneUrl: nextSceneUrl,
          ignoreGalleryIds: new Set([image.id]),
        });

        markPendingIfPublished();
      } catch (err) {
        setGalleryError(getSafeErrorMessage(err, 'No se pudo eliminar la imagen de la galería.'));
      }
    },
    [
      user,
      activeProject,
      floorSettings.customTextureUrl,
      platformSettings.customTextureUrl,
      wallSettings.customTextureUrl,
      sceneBackdropSettings.customImageUrl,
      scrubDeletedImageFromHistoryAndSnapshots,
      trackBlobUrl,
      pruneUnusedBlobUrls,
      markPendingIfPublished,
    ],
  );

  const handleApplyPreset = useCallback(
    (preset: EnvironmentCombinationPreset) => {
      recordUndoSnapshot();
      setFloorTextureError(null);
      setWallTextureError(null);
      setSceneBackdropError(null);
      setFloorSettings(preset.floorSettings);
      if (preset.platformSettings) {
        setPlatformSettings(preset.platformSettings);
      }
      setWallSettings(preset.wallSettings);
      setSceneBackdropSettings(preset.sceneBackdropSettings);
      markPendingIfPublished();
    },
    [recordUndoSnapshot, markPendingIfPublished],
  );

  const handleSavePreset = useCallback(
    async (name: string) => {
      setGalleryError(null);
      const canPersistToCloud = Boolean(user && (activeProject || (modelObject && stats)));
      if (canPersistToCloud) {
        const proj = await ensureDraftProject();
        const resolved = await flushPendingEnvironmentUploads(
          proj.id,
          floorSettings,
          platformSettings,
          wallSettings,
          sceneBackdropSettings,
        );
        const created = await saveEnvironmentPreset(proj.id, {
          name,
          floorSettings: resolved.floor,
          platformSettings: resolved.platform,
          wallSettings: resolved.wall,
          sceneBackdropSettings: resolved.scene,
        });
        setSavedPresets((prev) => [created, ...prev]);
        return;
      }

      const localPreset: EnvironmentCombinationPreset = {
        id: `local_pre_${Date.now().toString(36)}`,
        projectId: 'local',
        ownerId: user?.uid || 'guest',
        name: name.trim().slice(0, 80) || 'Combinación guardada',
        floorSettings: sanitizeFloorSettings(floorSettings),
        platformSettings: sanitizePlatformSettings(platformSettings),
        wallSettings: sanitizeWallSettings(wallSettings),
        sceneBackdropSettings: sanitizeSceneBackdropSettings(sceneBackdropSettings),
      };
      setSavedPresets((prev) => {
        const next = [localPreset, ...prev];
        saveLocalEnvironmentPresets(next);
        return next;
      });
    },
    [
      user,
      activeProject,
      modelObject,
      stats,
      ensureDraftProject,
      flushPendingEnvironmentUploads,
      floorSettings,
      platformSettings,
      wallSettings,
      sceneBackdropSettings,
    ],
  );

  const handleDeletePreset = useCallback(
    async (presetId: string) => {
      if (user && activeProject && !presetId.startsWith('local_pre_')) {
        await deleteEnvironmentPreset(activeProject.id, presetId);
      }
      setSavedPresets((prev) => {
        const next = prev.filter((item) => item.id !== presetId);
        saveLocalEnvironmentPresets(next);
        return next;
      });
    },
    [user, activeProject],
  );

  const handleResetAllEnvironment = useCallback(() => {
    recordUndoSnapshot();
    setFloorTextureError(null);
    setPlatformTextureError(null);
    setWallTextureError(null);
    setSceneBackdropError(null);
    setFloorSettings(DEFAULT_FLOOR_SETTINGS);
    setPlatformSettings(DEFAULT_PLATFORM_SETTINGS);
    setWallSettings(DEFAULT_WALL_SETTINGS);
    setSceneBackdropSettings(DEFAULT_SCENE_BACKDROP_SETTINGS);
    markPendingIfPublished();
  }, [recordUndoSnapshot, markPendingIfPublished]);

  const handleSaveDraft = useCallback(async () => {
    if (!user) {
      await onSignIn();
      return;
    }
    setIsSavingDraft(true);
    setPublishError(null);
    try {
      const proj = await ensureDraftProject();
      const resolvedEnv = await flushPendingEnvironmentUploads(
        proj.id,
        floorSettings,
        platformSettings,
        wallSettings,
        sceneBackdropSettings,
      );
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
        floorSettings: resolvedEnv.floor,
        platformSettings: resolvedEnv.platform,
        wallSettings: resolvedEnv.wall,
        sceneBackdropSettings: resolvedEnv.scene,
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
      setPublishError(getSafeErrorMessage(err, 'No se pudo guardar el borrador del proyecto.'));
    } finally {
      setIsSavingDraft(false);
    }
  }, [
    user,
    onSignIn,
    ensureDraftProject,
    flushPendingEnvironmentUploads,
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
    floorSettings,
    platformSettings,
    wallSettings,
    sceneBackdropSettings,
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
      setSelectedNode('publish');
      setRightOpen(true);
      setPublishError('Debés tener un modelo 3D cargado para poder publicar.');
      return;
    }

    setIsPublishing(true);
    setPublishError(null);

    try {
      const proj = await ensureDraftProject();
      const resolvedEnv = await flushPendingEnvironmentUploads(
        proj.id,
        floorSettings,
        platformSettings,
        wallSettings,
        sceneBackdropSettings,
      );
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
        floorSettings: resolvedEnv.floor,
        platformSettings: resolvedEnv.platform,
        wallSettings: resolvedEnv.wall,
        sceneBackdropSettings: resolvedEnv.scene,
        orientedBounds,
      });

      setShareId(res.shareId);
      setPublishedVersion(res.publishedVersion);
      setPublishedIsPublic(isPublic);
      setJustPublished(true);
      setPublicationStatus('published');
      setSelectedNode('publish');
      setRightOpen(true);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileDrawer('inspector');
      }
      setDraftNotice(`Publicado v${res.publishedVersion}`);
      window.setTimeout(() => setDraftNotice(null), 2800);
      await onRefreshProjects();
    } catch (err) {
      const msg = getSafeErrorMessage(err, 'No se pudo publicar el proyecto.');
      setPublishError(msg);
      setPublicationStatus('publish_error');
      setSelectedNode('publish');
      setRightOpen(true);
    } finally {
      setIsPublishing(false);
    }
  }, [
    user,
    onSignIn,
    modelObject,
    stats,
    ensureDraftProject,
    flushPendingEnvironmentUploads,
    floorSettings,
    platformSettings,
    wallSettings,
    sceneBackdropSettings,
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
        setPublishError(
          getSafeErrorMessage(err, 'No se pudieron reemplazar los archivos del modelo 3D.'),
        );
      } finally {
        setIsReplacingModel(false);
      }
    }
  };

  const handleEditorSourceUnitChange = useCallback(
    (u: SourceUnit) => {
      recordUndoSnapshot();
      onSourceUnitChange(u);
      setViewerSettings((prev) => ({ ...prev, sourceUnit: u }));
      markPendingIfPublished();
    },
    [recordUndoSnapshot, onSourceUnitChange, markPendingIfPublished],
  );

  const handleEditorScaleFactorChange = useCallback(
    (s: number) => {
      recordUndoSnapshot();
      onScaleFactorChange(s);
      setViewerSettings((prev) => ({ ...prev, scaleFactor: s }));
      markPendingIfPublished();
    },
    [recordUndoSnapshot, onScaleFactorChange, markPendingIfPublished],
  );

  const handleEditorResetScale = useCallback(() => {
    recordUndoSnapshot();
    onResetScale();
    setViewerSettings((prev) => ({ ...prev, scaleFactor: 1 }));
    markPendingIfPublished();
  }, [recordUndoSnapshot, onResetScale, markPendingIfPublished]);

  const handleEditorTransformChange = useCallback(
    (next: ModelTransformSettings) => {
      recordUndoSnapshot();
      onTransformSettingsChange(next);
      markPendingIfPublished();
    },
    [recordUndoSnapshot, onTransformSettingsChange, markPendingIfPublished],
  );

  const handleEditorResetTransform = useCallback(() => {
    recordUndoSnapshot();
    onResetTransform();
    markPendingIfPublished();
  }, [recordUndoSnapshot, onResetTransform, markPendingIfPublished]);

  const handleSaveInitialCamera = () => {
    if (!viewportRef.current) return;
    recordUndoSnapshot();
    const captured = viewportRef.current.captureCamera();
    setCameraSettings(captured);
    markPendingIfPublished();
    setDraftNotice('Vista inicial capturada');
    window.setTimeout(() => setDraftNotice(null), 1800);
  };

  const handleResetInitialCamera = () => {
    recordUndoSnapshot();
    const resetCam: CameraSettings = {
      ...DEFAULT_CAMERA_SETTINGS,
      hasCustomInitialView: false,
    };
    setCameraSettings(resetCam);
    viewportRef.current?.framePreset('iso', false);
    markPendingIfPublished();
  };

  // Top-bar Tab & Hierarchy Selection Coordination
  const activeTopTab: EditorWorkspaceTab = (() => {
    switch (selectedNode) {
      case 'lighting':
        return 'lighting';
      case 'materials':
        return 'materials';
      case 'floor':
      case 'wall':
      case 'scene':
      case 'gallery':
      case 'web':
        return 'environment';
      case 'documentation':
        return 'content';
      default:
        return 'scene';
    }
  })();

  const handleSelectTopTab = (tab: EditorWorkspaceTab) => {
    setRightOpen(true);
    if (window.innerWidth < 1024) {
      setMobileDrawer('inspector');
    }
    switch (tab) {
      case 'scene':
        if (
          selectedNode !== 'model' &&
          selectedNode !== 'platform' &&
          selectedNode !== 'camera'
        ) {
          setSelectedNode('platform');
        }
        break;
      case 'lighting':
        setSelectedNode('lighting');
        break;
      case 'materials':
        setSelectedNode('materials');
        break;
      case 'environment':
        if (
          selectedNode !== 'floor' &&
          selectedNode !== 'wall' &&
          selectedNode !== 'scene' &&
          selectedNode !== 'gallery' &&
          selectedNode !== 'web'
        ) {
          setEnvironmentTab('floor');
          setSelectedNode('floor');
        }
        break;
      case 'content':
        setSelectedNode('documentation');
        break;
    }
  };

  const handleSelectHierarchyNode = (node: InspectorNodeId, folderId?: string | null) => {
    setSelectedNode(node);
    if (node === 'floor') setEnvironmentTab('floor');
    if (node === 'wall') setEnvironmentTab('wall');
    if (node === 'scene') setEnvironmentTab('scenes');
    if (node === 'gallery') setEnvironmentTab('gallery');
    if (node === 'web') setEnvironmentTab('web');
    if (node === 'documentation' && folderId !== undefined) {
      setSelectedFolderId(folderId);
    }
    setRightOpen(true);
    if (window.innerWidth < 1024) {
      setMobileDrawer('inspector');
    }
  };

  const nonEmptyFolders = folders.filter((f) => items.some((it) => it.folderId === f.id));

  const hierarchyContent = (
    <ProjectHierarchyPanel
      projectTitle={title || modelLabel || 'Proyecto 3D'}
      modelLabel={modelLabel}
      stats={stats}
      platformSettings={platformSettings}
      floorSettings={floorSettings}
      wallSettings={wallSettings}
      sceneBackdropSettings={sceneBackdropSettings}
      lightingSettings={lightingSettings}
      folders={folders}
      items={items}
      galleryCount={galleryImages.length}
      publicationStatus={publicationStatus}
      selectedNode={selectedNode}
      selectedFolderId={selectedFolderId}
      onSelectNode={handleSelectHierarchyNode}
      onTogglePlatformVisible={() => {
        recordUndoSnapshot();
        setPlatformSettings((prev) => ({ ...prev, visible: !prev.visible }));
        markPendingIfPublished();
      }}
      onToggleFloorVisible={() => {
        recordUndoSnapshot();
        setFloorSettings((prev) => ({ ...prev, visible: !prev.visible }));
        markPendingIfPublished();
      }}
      onToggleWallVisible={() => {
        recordUndoSnapshot();
        setWallSettings((prev) => ({ ...prev, visible: !prev.visible }));
        markPendingIfPublished();
      }}
      onToggleSceneBackdropVisible={() => {
        recordUndoSnapshot();
        setSceneBackdropSettings((prev) => ({ ...prev, visible: !prev.visible }));
        markPendingIfPublished();
      }}
      onToggleKeyLight={() => {
        recordUndoSnapshot();
        setLightingSettings((prev) => ({ ...prev, keyEnabled: !prev.keyEnabled }));
        markPendingIfPublished();
      }}
      onCollapsePanel={() => {
        setLeftOpen(false);
        setMobileDrawer('none');
      }}
    />
  );

  const inspectorContent = (
    <RightInspectorPanel
      selectedNode={selectedNode}
      onSelectNode={(n) => handleSelectHierarchyNode(n)}
      onCollapsePanel={() => {
        setRightOpen(false);
        setMobileDrawer('none');
      }}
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
      onSourceUnitChange={handleEditorSourceUnitChange}
      onScaleFactorChange={handleEditorScaleFactorChange}
      onTransformChange={handleEditorTransformChange}
      onViewerChange={(next) => {
        recordUndoSnapshot();
        setViewerSettings(next);
        markPendingIfPublished();
      }}
      onSaveInitialCamera={handleSaveInitialCamera}
      onResetInitialCamera={handleResetInitialCamera}
      onCameraFovChange={(fov) => {
        recordUndoSnapshot();
        setCameraSettings((prev) => ({ ...prev, fov }));
        markPendingIfPublished();
      }}
      lightingSettings={lightingSettings}
      environmentSettings={environmentSettings}
      onLightingChange={(next) => {
        recordUndoSnapshot();
        setLightingSettings(next);
        markPendingIfPublished();
      }}
      onEnvironmentChange={(next) => {
        recordUndoSnapshot();
        setEnvironmentSettings(next);
        markPendingIfPublished();
      }}
      platformSettings={platformSettings}
      onPlatformChange={(next) => {
        recordUndoSnapshot();
        setPlatformSettings(next);
        markPendingIfPublished();
      }}
      onSelectCustomPlatformFile={handleSelectCustomPlatformFile}
      onRemoveCustomPlatform={handleRemoveCustomPlatform}
      onGetModelWorldBounds={() => viewportRef.current?.getModelWorldBounds() ?? null}
      platformTextureError={platformTextureError}
      isUploadingCustomPlatform={isUploadingCustomPlatform}
      customPlatformUploadPercent={customPlatformUploadPercent}
      hasPendingLocalCustomPlatform={hasPendingLocalCustomPlatform}
      surfaceStatuses={surfaceStatuses}
      canRestoreSurface={canRestoreSurface}
      onRestorePreviousSurface={handleRestorePreviousSurface}
      environmentTab={environmentTab}
      onEnvironmentTabChange={(t) => {
        setEnvironmentTab(t);
        if (t === 'floor') setSelectedNode('floor');
        if (t === 'wall') setSelectedNode('wall');
        if (t === 'scenes') setSelectedNode('scene');
        if (t === 'gallery') setSelectedNode('gallery');
        if (t === 'web') setSelectedNode('web');
      }}
      floorSettings={floorSettings}
      wallSettings={wallSettings}
      sceneBackdropSettings={sceneBackdropSettings}
      galleryImages={galleryImages}
      savedPresets={savedPresets}
      isAuthenticated={Boolean(user)}
      isUploadingCustomFloor={isUploadingCustomFloor}
      customFloorUploadPercent={customFloorUploadPercent}
      floorTextureError={floorTextureError}
      hasPendingLocalCustomFloor={hasPendingLocalCustomFloor}
      isUploadingGallery={isUploadingGallery}
      galleryUploadPercent={galleryUploadPercent}
      galleryError={galleryError}
      wallTextureError={wallTextureError}
      sceneBackdropError={sceneBackdropError}
      onFloorChange={(next) => {
        recordUndoSnapshot();
        setFloorSettings(next);
        markPendingIfPublished();
      }}
      onWallChange={(next) => {
        recordUndoSnapshot();
        setWallSettings(next);
        markPendingIfPublished();
      }}
      onSceneBackdropChange={(next) => {
        recordUndoSnapshot();
        setSceneBackdropSettings(next);
        markPendingIfPublished();
      }}
      onResetAllEnvironment={handleResetAllEnvironment}
      onSelectCustomFloorFile={handleSelectCustomFloorFile}
      onRemoveCustomFloor={handleRemoveCustomFloor}
      onUploadGalleryFiles={handleUploadGalleryFiles}
      onAssignGalleryImage={handleAssignGalleryImage}
      onDeleteGalleryImage={handleDeleteGalleryImage}
      onApplyPreset={handleApplyPreset}
      onSavePreset={handleSavePreset}
      onDeletePreset={handleDeletePreset}
      projectId={activeProject?.id ?? null}
      folders={folders}
      items={items}
      selectedFolderId={selectedFolderId}
      onSelectFolder={setSelectedFolderId}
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
        setSelectedFolderId(created.id);
        markPendingIfPublished();
      }}
      onUpdateFolder={async (folderId, name, icon, order) => {
        if (!activeProject) return;
        await updateProjectFolder(activeProject.id, folderId, { name, icon, order });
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
        if (selectedFolderId === folderId) setSelectedFolderId(null);
        markPendingIfPublished();
      }}
      onUploadFiles={async (folderId, files, defaultImageType, onFileProgress) => {
        if (!activeProject) return;
        let orderCounter = items.filter((it) => it.folderId === folderId).length;
        for (const file of files) {
          const ext = file.name.split('.').pop()?.toLowerCase() || '';
          const isPdf = ext === 'pdf' || file.type === 'application/pdf';
          const itemType: Exclude<FolderItemType, 'text'> = isPdf ? 'pdf' : defaultImageType;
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
        const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
        const nextType: Exclude<FolderItemType, 'text'> = isPdf
          ? 'pdf'
          : item.type === 'pdf' || item.type === 'text'
            ? 'image'
            : item.type;
        const updated = await replaceFolderItemFile(activeProject.id, item, file, nextType);
        setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
        markPendingIfPublished();
      }}
      onReorderItems={async (ordered) => {
        if (!activeProject) return;
        const updatedMap = new Map(ordered.map((it, idx) => [it.id, { ...it, order: idx }]));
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
      title={title}
      category={category}
      authorName={authorName}
      description={description}
      documentation={documentation}
      isPublic={isPublic}
      publishedIsPublic={publishedIsPublic}
      shareId={shareId}
      publicationStatus={publicationStatus}
      publishedVersion={publishedVersion}
      justPublished={justPublished}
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
        if (!v) setJustPublished(false);
        markPendingIfPublished();
      }}
      onDismissJustPublished={() => setJustPublished(false)}
      onPublish={handlePublish}
      onOpenVisitorPreview={() => setVisitorPreviewOpen(true)}
      onOpenLiveVisitorRoute={(sid) => onNavigate({ name: 'public-share', shareId: sid })}
    />
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0.1 : 0.25, ease: EASE_OUT_EXPO }}
      className="flex h-screen w-screen flex-col overflow-hidden bg-[#FAF9F6] text-slate-900"
    >
      {/* Slim Vectary-Inspired 3-Zone Top Studio Header */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 sm:gap-3 border-b border-slate-200/80 bg-white px-3 sm:px-4 z-40">
        {/* Left Zone: Back, Brand, Editable Project Name, Projects Popover */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate({ name: 'home' })}
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 hover:bg-[#F4F3EF] hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Inicio</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ name: 'home' })}
            className="font-display text-sm font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
          >
            FORMA
          </button>

          <span className="hidden sm:inline text-slate-300">/</span>

          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              markPendingIfPublished();
            }}
            placeholder={modelLabel ? modelLabel.replace(/\.[^/.]+$/, '') : 'Proyecto 3D'}
            maxLength={120}
            aria-label="Título del proyecto"
            className="hidden sm:block w-32 md:w-44 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-medium text-slate-800 hover:border-slate-200 focus:border-violet-600 focus:bg-white focus:outline-none truncate"
          />

          {savedProjects.length > 0 && (
            <button
              type="button"
              onClick={() => setProjectPickerOpen((v) => !v)}
              className="hidden xl:inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#FAF9F6] px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-[#F4F3EF] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="h-3 w-3 text-violet-600" />
              Mis proyectos
            </button>
          )}
        </div>

        {/* Center Zone: Clean Single-Line Workspace Mode Switcher */}
        <nav
          aria-label="Modo del espacio de trabajo"
          className="hidden lg:flex items-center rounded-lg border border-slate-200/80 bg-[#F4F3EF] p-0.5"
        >
          {WORKSPACE_TABS.map((tab) => {
            const active = activeTopTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTopTab(tab.id)}
                className={`rounded-md px-3 py-1 text-[11px] font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-violet-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Right Zone: Undo/Redo, Save Draft, Preview, Publish CTA, Auth */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Undo / Redo */}
          <div className="hidden sm:flex items-center border-r border-slate-200 pr-1.5 mr-0.5 gap-0.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={handleUndo}
              title="Deshacer (Ctrl+Z)"
              aria-label="Deshacer"
              className="rounded-md p-1.5 text-slate-600 hover:bg-[#F4F3EF] hover:text-slate-950 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={handleRedo}
              title="Rehacer (Ctrl+Shift+Z)"
              aria-label="Rehacer"
              className="rounded-md p-1.5 text-slate-600 hover:bg-[#F4F3EF] hover:text-slate-950 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            disabled={!modelObject || isSavingDraft}
            onClick={() => void handleSaveDraft()}
            className="hidden md:inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-[#FAF9F6] disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            <Save className="h-3 w-3 text-slate-500" />
            {isSavingDraft ? 'Guardando...' : 'Guardar borrador'}
          </button>

          <button
            type="button"
            disabled={!modelObject}
            onClick={() => setVisitorPreviewOpen(true)}
            className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-[#FAF9F6] disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            <Eye className="h-3 w-3 text-slate-500" />
            Vista previa
          </button>

          <button
            type="button"
            disabled={!modelObject || isPublishing}
            onClick={() => void handlePublish()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-[11px] font-semibold text-white shadow-xs hover:bg-violet-700 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Rocket className="h-3 w-3" />
            {isPublishing ? 'Publicando...' : 'Publicar'}
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="hidden md:inline-flex rounded-lg bg-[#F4F3EF] px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200 whitespace-nowrap cursor-pointer"
              title={user.email || ''}
            >
              Salir
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="inline-flex h-8 items-center rounded-lg bg-slate-950 px-2.5 text-[11px] font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Iniciar sesión
            </button>
          )}
        </div>
      </header>

      {/* Compact Mobile / Tablet Mode Strip with >=44px Tap Targets */}
      <div className="flex lg:hidden h-13 items-center justify-between gap-2 border-b border-slate-200/80 bg-[#FAF9F6] px-2.5 py-1 shrink-0">
        <button
          type="button"
          onClick={() =>
            setMobileDrawer((d) => (d === 'hierarchy' ? 'none' : 'hierarchy'))
          }
          className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
            mobileDrawer === 'hierarchy'
              ? 'border-violet-600 bg-violet-50 text-violet-950'
              : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Proyecto
        </button>

        <div className="flex flex-1 min-w-0 items-center gap-1 overflow-x-auto forma-scroll pr-4 [mask-image:linear-gradient(to_right,black_calc(100%-14px),transparent)]">
          {WORKSPACE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTopTab(tab.id)}
              className={`min-h-[44px] rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                activeTopTab === tab.id
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            setMobileDrawer((d) => (d === 'inspector' ? 'none' : 'inspector'))
          }
          className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
            mobileDrawer === 'inspector'
              ? 'border-violet-600 bg-violet-50 text-violet-950'
              : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          Ajustes
        </button>
      </div>

      {/* Saved Projects Switcher Popover */}
      {projectPickerOpen && (
        <div className="fixed top-12 left-4 z-50 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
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

      {/* Subtle Non-Obstructive Floating Toast Notification */}
      {draftNotice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-20 left-1/2 z-50 -translate-x-1/2 forma-reveal"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white/95 px-3.5 py-1.5 text-xs font-medium text-emerald-800 shadow-lg backdrop-blur-sm whitespace-nowrap">
            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <span>{draftNotice}</span>
          </div>
        </div>
      )}

      {/* Non-intrusive visible error banner for project load / draft / replace failures */}
      {(projectLoadError || (publishError && selectedNode !== 'publish')) && (
        <div
          role="alert"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 max-w-md w-[92vw] rounded-xl border border-rose-200 bg-rose-50/95 px-4 py-2.5 text-xs text-rose-900 shadow-lg backdrop-blur-sm flex items-start justify-between gap-3"
        >
          <span className="leading-relaxed">
            {projectLoadError || publishError}
          </span>
          <button
            type="button"
            onClick={() => {
              if (projectLoadError) setProjectLoadError(null);
              else setPublishError(null);
            }}
            aria-label="Cerrar aviso de error"
            className="text-rose-700 hover:text-rose-950 p-0.5 shrink-0 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Zone Studio Body: Left Hierarchy | Central Viewport | Right Inspector */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Desktop Left Hierarchy Panel */}
        {leftOpen && (
          <>
            <aside
              style={{ width: `${leftWidth}px` }}
              className="hidden lg:flex shrink-0 flex-col border-r border-slate-200/80 bg-white z-20"
            >
              {hierarchyContent}
            </aside>
            <div
              role="separator"
              aria-orientation="vertical"
              onPointerDown={startResizeLeft}
              className="hidden lg:block w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-violet-500/40 transition-colors z-30"
              title="Arrastrá para ajustar el ancho"
            />
          </>
        )}

        {/* Dominant Central 3D Viewport */}
        <main className="relative flex-1 min-w-0 min-h-0 bg-[#ECEEF2]">
          {!leftOpen && (
            <button
              type="button"
              onClick={() => setLeftOpen(true)}
              title="Mostrar panel Proyecto"
              className="hidden lg:inline-flex items-center gap-1.5 absolute top-3 left-3 z-20 rounded-lg border border-slate-200 bg-white/95 backdrop-blur-sm px-2.5 py-1.5 text-[11px] font-medium text-slate-700 shadow-xs hover:text-slate-950 cursor-pointer"
            >
              <PanelLeftOpen className="h-3.5 w-3.5 text-violet-600" />
              Proyecto
            </button>
          )}

          {!rightOpen && (
            <button
              type="button"
              onClick={() => setRightOpen(true)}
              title="Mostrar Inspector"
              className="hidden lg:inline-flex items-center gap-1.5 absolute top-3 right-3 z-20 rounded-lg border border-slate-200 bg-white/95 backdrop-blur-sm px-2.5 py-1.5 text-[11px] font-medium text-slate-700 shadow-xs hover:text-slate-950 cursor-pointer"
            >
              Inspector
              <PanelRightOpen className="h-3.5 w-3.5 text-violet-600" />
            </button>
          )}

          <FormaViewport3D
            ref={viewportRef}
            mode="editor"
            modelObject={modelObject}
            animations={animations}
            stats={stats}
            modelLabel={title || modelLabel}
            hideTopInfo
            sourceUnit={sourceUnit}
            scaleFactor={scaleFactor}
            onSourceUnitChange={handleEditorSourceUnitChange}
            onScaleFactorChange={handleEditorScaleFactorChange}
            onResetScale={handleEditorResetScale}
            transformSettings={transformSettings}
            onTransformSettingsChange={handleEditorTransformChange}
            onResetTransform={handleEditorResetTransform}
            viewerSettings={{ ...viewerSettings, sourceUnit, scaleFactor }}
            cameraSettings={cameraSettings}
            lightingSettings={lightingSettings}
            environmentSettings={environmentSettings}
            floorSettings={floorSettings}
            platformSettings={platformSettings}
            wallSettings={wallSettings}
            sceneBackdropSettings={sceneBackdropSettings}
            onFloorTextureError={setFloorTextureError}
            onPlatformTextureError={setPlatformTextureError}
            onWallTextureError={setWallTextureError}
            onSceneBackdropError={setSceneBackdropError}
            onFloorTextureStatus={(s) => handleSurfaceStatus('floor', s)}
            onPlatformTextureStatus={(s) => handleSurfaceStatus('platform', s)}
            onWallTextureStatus={(s) => handleSurfaceStatus('wall', s)}
            onSceneBackdropStatus={(s) => handleSurfaceStatus('scene', s)}
            onCameraMove={setLiveCamera}
            onGridToggle={(vis) => {
              recordUndoSnapshot();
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

        {/* Desktop Right Inspector Panel */}
        {rightOpen && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              onPointerDown={startResizeRight}
              className="hidden lg:block w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-violet-500/40 transition-colors z-30"
              title="Arrastrá para ajustar el ancho"
            />
            <aside
              style={{ width: `${rightWidth}px` }}
              className="hidden lg:flex shrink-0 flex-col border-l border-slate-200/80 bg-white z-20"
            >
              {inspectorContent}
            </aside>
          </>
        )}

        {/* Mobile / Tablet Slide-over Drawers */}
        {mobileDrawer !== 'none' && (
          <div className="lg:hidden fixed inset-0 top-[100px] z-40 flex">
            {mobileDrawer === 'hierarchy' && (
              <>
                <div className="w-[min(86vw,300px)] h-full border-r border-slate-200 bg-white shadow-2xl">
                  {hierarchyContent}
                </div>
                <button
                  type="button"
                  aria-label="Cerrar panel"
                  onClick={() => setMobileDrawer('none')}
                  className="flex-1 bg-slate-950/25 backdrop-blur-[1px]"
                />
              </>
            )}

            {mobileDrawer === 'inspector' && (
              <>
                <button
                  type="button"
                  aria-label="Cerrar inspector"
                  onClick={() => setMobileDrawer('none')}
                  className="flex-1 bg-slate-950/25 backdrop-blur-[1px]"
                />
                <div className="w-[min(92vw,360px)] h-full border-l border-slate-200 bg-white shadow-2xl">
                  {inspectorContent}
                </div>
              </>
            )}
          </div>
        )}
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
              floorSettings={floorSettings}
              platformSettings={platformSettings}
              wallSettings={wallSettings}
              sceneBackdropSettings={sceneBackdropSettings}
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
