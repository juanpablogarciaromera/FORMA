import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  BrickWall,
  Camera,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  FolderHeart,
  Globe,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BUILTIN_ENVIRONMENT_COMBINATIONS,
  PHOTO_SCENES,
  POPULATED_WALL_CATEGORIES,
  SCENE_CATEGORIES,
  SCENE_CATEGORY_LABELS,
  WALL_CATEGORY_LABELS,
  WALL_COLOR_PRESETS,
  WALL_MATERIALS,
  getRenderableImageUrl,
  getWallMaterialById,
  readImageDimensions,
} from '../lib/environmentLibrary';
import {
  FLOOR_CATEGORY_LABELS,
  FLOOR_COLOR_PRESETS,
  FLOOR_MATERIALS,
  POPULATED_FLOOR_CATEGORIES,
  getFloorMaterialById,
} from '../lib/floorMaterials';
import { formatBytes } from '../lib/modelLoader';
import type { UploadGalleryMetadata } from '../lib/projectStorage';
import {
  WEB_SEARCH_QUICK_CHIPS,
  fetchWebAssetAsFile,
  getWebAssetProxyUrl,
  searchWebEnvironmentAssets,
  type WebAssetSearchKind,
  type WebAssetSearchResult,
} from '../lib/webAssetSearch';
import {
  DEFAULT_FLOOR_SETTINGS,
  DEFAULT_SCENE_BACKDROP_SETTINGS,
  DEFAULT_WALL_SETTINGS,
  type EnvironmentCombinationPreset,
  type EnvironmentSurfaceTarget,
  type FloorMaterialCategory,
  type FloorSettings,
  type FloorTextureFit,
  type PersonalGalleryImage,
  type PlatformSettings,
  type SceneBackdropSettings,
  type SceneCategory,
  type SceneImageFit,
  type SurfaceTextureStatus,
  type UploadGalleryResult,
  type WallMaterialCategory,
} from '../types/model3d';
import {
  AdvancedAccordion,
  ColorSwatchSelector,
  InfoTooltip,
  SurfaceModeSelector,
} from './ui/InspectorPrimitives';

export type EnvironmentStudioTab = 'floor' | 'wall' | 'scenes' | 'gallery' | 'web';

interface StagedLocalImage {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
}

interface EditorEnvironmentPanelProps {
  floorSettings: FloorSettings;
  platformSettings?: PlatformSettings;
  wallSettings: FloorSettings extends never ? never : import('../types/model3d').WallSettings;
  sceneBackdropSettings: SceneBackdropSettings;
  controlledTab?: EnvironmentStudioTab;
  onTabChange?: (tab: EnvironmentStudioTab) => void;
  galleryImages: PersonalGalleryImage[];
  savedPresets: EnvironmentCombinationPreset[];
  surfaceStatuses?: Record<EnvironmentSurfaceTarget, SurfaceTextureStatus>;
  canRestoreSurface?: Record<EnvironmentSurfaceTarget, boolean>;
  onRestorePreviousSurface?: (surface: EnvironmentSurfaceTarget) => void;
  isAuthenticated: boolean;
  isUploadingCustomFloor: boolean;
  customFloorUploadPercent: number;
  floorTextureError: string | null;
  hasPendingLocalCustomFloor: boolean;
  isUploadingGallery: boolean;
  galleryUploadPercent: number;
  galleryError: string | null;
  wallTextureError: string | null;
  sceneBackdropError: string | null;
  onFloorChange: (next: FloorSettings) => void;
  onWallChange: (next: import('../types/model3d').WallSettings) => void;
  onSceneBackdropChange: (next: SceneBackdropSettings) => void;
  onResetAllEnvironment: () => void;
  onSelectCustomFloorFile: (file: File) => Promise<void>;
  onRemoveCustomFloor: () => void;
  onUploadGalleryFiles: (
    files: File[],
    initialTarget?: EnvironmentSurfaceTarget,
    metadata?: UploadGalleryMetadata,
  ) => Promise<UploadGalleryResult>;
  onAssignGalleryImage: (image: PersonalGalleryImage, target: EnvironmentSurfaceTarget) => Promise<void>;
  onDeleteGalleryImage: (image: PersonalGalleryImage) => Promise<void>;
  onApplyPreset: (preset: EnvironmentCombinationPreset) => void;
  onSavePreset: (name: string) => Promise<void>;
  onDeletePreset: (presetId: string) => Promise<void>;
  onSignIn: () => Promise<void>;
}

const STUDIO_TABS: Array<{ id: EnvironmentStudioTab; label: string }> = [
  { id: 'floor', label: 'Piso' },
  { id: 'wall', label: 'Pared' },
  { id: 'scenes', label: 'Escenas' },
  { id: 'gallery', label: 'Galería' },
  { id: 'web', label: 'Web' },
];

const FIT_OPTIONS: Array<{ id: FloorTextureFit; label: string }> = [
  { id: 'repeat', label: 'Repetir' },
  { id: 'fit', label: 'Ajustar' },
  { id: 'stretch', label: 'Estirar' },
];

const SCENE_FIT_OPTIONS: Array<{ id: SceneImageFit; label: string }> = [
  { id: 'cover', label: 'Cubrir' },
  { id: 'contain', label: 'Contener' },
  { id: 'manual', label: 'Manual' },
];

const BLUR_PRESETS = [0, 25, 50, 75, 100] as const;

const USAGE_LABELS: Record<EnvironmentSurfaceTarget, string> = {
  floor: 'Piso',
  platform: 'Plataforma',
  wall: 'Pared',
  scene: 'Escenario',
};

function getPresetSurfacePreview(
  preset: EnvironmentCombinationPreset,
): {
  floorBg: string;
  floorThumb?: string;
  wallBg: string;
  wallThumb?: string;
  affected: Array<{ label: string; detail: string }>;
} {
  const floorMat =
    preset.floorSettings.mode === 'material'
      ? getFloorMaterialById(preset.floorSettings.materialId)
      : undefined;
  const wallMat =
    preset.wallSettings.mode === 'material'
      ? getWallMaterialById(preset.wallSettings.materialId)
      : undefined;

  const floorDetail = !preset.floorSettings.visible
    ? 'Oculto'
    : preset.floorSettings.mode === 'material'
      ? floorMat?.name || 'Material'
      : preset.floorSettings.mode === 'custom'
        ? 'Imagen'
        : preset.floorSettings.color.toUpperCase();

  const wallDetail = !preset.wallSettings.visible
    ? 'Oculta'
    : preset.wallSettings.mode === 'material'
      ? wallMat?.name || 'Material'
      : preset.wallSettings.mode === 'custom'
        ? 'Imagen'
        : preset.wallSettings.color.toUpperCase();

  const affected: Array<{ label: string; detail: string }> = [
    { label: 'Piso', detail: floorDetail },
    { label: 'Pared', detail: wallDetail },
  ];

  if (preset.platformSettings) {
    affected.push({
      label: 'Plataforma',
      detail: preset.platformSettings.visible ? 'Actualizada' : 'Oculta',
    });
  }

  affected.push({
    label: 'Fondo esc.',
    detail: preset.sceneBackdropSettings.visible ? 'Activo' : 'Desactivado',
  });

  return {
    floorBg: floorMat?.fallbackColor || preset.floorSettings.color || '#e5e7eb',
    floorThumb:
      floorMat?.texturePath ||
      (preset.floorSettings.mode === 'custom' && preset.floorSettings.customTextureUrl
        ? getRenderableImageUrl(preset.floorSettings.customTextureUrl)
        : undefined),
    wallBg: wallMat?.fallbackColor || preset.wallSettings.color || '#faf6f0',
    wallThumb:
      wallMat?.texturePath ||
      (preset.wallSettings.mode === 'custom' && preset.wallSettings.customTextureUrl
        ? getRenderableImageUrl(preset.wallSettings.customTextureUrl)
        : undefined),
    affected,
  };
}

export default function EditorEnvironmentPanel({
  floorSettings,
  platformSettings,
  wallSettings,
  sceneBackdropSettings,
  controlledTab,
  onTabChange,
  galleryImages,
  savedPresets,
  surfaceStatuses,
  canRestoreSurface,
  onRestorePreviousSurface,
  isAuthenticated,
  isUploadingCustomFloor,
  customFloorUploadPercent,
  floorTextureError,
  hasPendingLocalCustomFloor,
  isUploadingGallery,
  galleryUploadPercent,
  galleryError,
  wallTextureError,
  sceneBackdropError,
  onFloorChange,
  onWallChange,
  onSceneBackdropChange,
  onResetAllEnvironment,
  onSelectCustomFloorFile,
  onRemoveCustomFloor,
  onUploadGalleryFiles,
  onAssignGalleryImage,
  onDeleteGalleryImage,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onSignIn,
}: EditorEnvironmentPanelProps) {
  const [activeTab, setActiveTabState] = useState<EnvironmentStudioTab>(controlledTab ?? 'floor');
  useEffect(() => {
    if (controlledTab && controlledTab !== activeTab) {
      setActiveTabState(controlledTab);
    }
  }, [controlledTab, activeTab]);
  const setActiveTab = (tab: EnvironmentStudioTab) => {
    setActiveTabState(tab);
    onTabChange?.(tab);
  };

  // Floor state
  const floorFileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFloorCategory, setSelectedFloorCategory] = useState<
    'All' | FloorMaterialCategory
  >('All');
  const [isFloorDragOver, setIsFloorDragOver] = useState(false);
  const [floorFileError, setFloorFileError] = useState<string | null>(null);
  const [isValidatingFloorFile, setIsValidatingFloorFile] = useState(false);
  const [stagedFloorFile, setStagedFloorFile] = useState<StagedLocalImage | null>(null);
  const stagedFloorUrlRef = useRef<string | null>(null);

  // Wall state
  const wallFileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedWallCategory, setSelectedWallCategory] = useState<'All' | WallMaterialCategory>(
    'All',
  );
  const [wallFileError, setWallFileError] = useState<string | null>(null);
  const [isValidatingWallFile, setIsValidatingWallFile] = useState(false);
  const [stagedWallFile, setStagedWallFile] = useState<StagedLocalImage | null>(null);
  const stagedWallUrlRef = useRef<string | null>(null);

  // Scenes state (+ interactive viewport preview with Apply / Cancel)
  const sceneFileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedSceneCategory, setSelectedSceneCategory] = useState<SceneCategory>('All');
  const [sceneFileError, setSceneFileError] = useState<string | null>(null);
  const [isValidatingSceneFile, setIsValidatingSceneFile] = useState(false);
  const [stagedSceneFile, setStagedSceneFile] = useState<StagedLocalImage | null>(null);
  const stagedSceneUrlRef = useRef<string | null>(null);
  const [scenePreviewState, setScenePreviewState] = useState<{
    name: string;
    previous: SceneBackdropSettings;
  } | null>(null);

  // Gallery state
  const galleryFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isGalleryDragOver, setIsGalleryDragOver] = useState(false);
  const [galleryFileError, setGalleryFileError] = useState<string | null>(null);
  const [galleryUploadNotice, setGalleryUploadNotice] = useState<string | null>(null);
  const [isValidatingGalleryFiles, setIsValidatingGalleryFiles] = useState(false);
  const [stagedGalleryFiles, setStagedGalleryFiles] = useState<StagedLocalImage[]>([]);
  const [stagedGalleryTarget, setStagedGalleryTarget] = useState<
    'gallery' | EnvironmentSurfaceTarget
  >('gallery');
  const stagedGalleryUrlsRef = useRef<string[]>([]);
  const [pendingDeleteImageId, setPendingDeleteImageId] = useState<string | null>(null);
  const [deletingImageId, setDeletingImageId] = useState<string | null>(null);

  // Presets drawer & preview confirmation state
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [selectedPresetPreview, setSelectedPresetPreview] =
    useState<EnvironmentCombinationPreset | null>(null);
  const [presetFormOpen, setPresetFormOpen] = useState(false);
  const [presetNameDraft, setPresetNameDraft] = useState('');
  const [isSavingPreset, setIsSavingPreset] = useState(false);

  // Web search state
  const [webQuery, setWebQuery] = useState('');
  const [webKind, setWebKind] = useState<WebAssetSearchKind>('all');
  const [webResults, setWebResults] = useState<WebAssetSearchResult[]>([]);
  const [isSearchingWeb, setIsSearchingWeb] = useState(false);
  const [webSearchError, setWebSearchError] = useState<string | null>(null);
  const [importingWebKey, setImportingWebKey] = useState<string | null>(null);
  const [webImportNotice, setWebImportNotice] = useState<string | null>(null);
  const [lastAppliedWebTarget, setLastAppliedWebTarget] =
    useState<EnvironmentSurfaceTarget | null>(null);
  const [previewWebItem, setPreviewWebItem] = useState<WebAssetSearchResult | null>(null);
  const [hasAutoSearchedWeb, setHasAutoSearchedWeb] = useState(false);
  const webSearchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (stagedFloorUrlRef.current) URL.revokeObjectURL(stagedFloorUrlRef.current);
      if (stagedWallUrlRef.current) URL.revokeObjectURL(stagedWallUrlRef.current);
      if (stagedSceneUrlRef.current) URL.revokeObjectURL(stagedSceneUrlRef.current);
      stagedGalleryUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const runWebSearch = async (queryText: string, kindFilter: WebAssetSearchKind) => {
    webSearchAbortRef.current?.abort();
    const controller = new AbortController();
    webSearchAbortRef.current = controller;
    setIsSearchingWeb(true);
    setWebSearchError(null);
    setWebImportNotice(null);
    setLastAppliedWebTarget(null);

    try {
      const response = await searchWebEnvironmentAssets(
        queryText,
        kindFilter,
        1,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setWebResults(response.results);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setWebSearchError(
          err instanceof Error ? err.message : 'No se pudo buscar en la web.',
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsSearchingWeb(false);
      }
    }
  };

  useEffect(() => {
    if (activeTab === 'web' && !hasAutoSearchedWeb) {
      setHasAutoSearchedWeb(true);
      void runWebSearch(webQuery || 'floor marble wood interior', webKind);
    }
  }, [activeTab, hasAutoSearchedWeb, webQuery, webKind]);

  useEffect(() => {
    return () => {
      webSearchAbortRef.current?.abort();
    };
  }, []);

  const handleImportWebResult = async (
    item: WebAssetSearchResult,
    target?: EnvironmentSurfaceTarget,
  ) => {
    const key = `${item.id}:${target ?? 'gallery'}`;
    setImportingWebKey(key);
    setWebSearchError(null);
    setWebImportNotice(null);
    setLastAppliedWebTarget(null);

    try {
      const file = await fetchWebAssetAsFile(item);
      const res = await onUploadGalleryFiles([file], target, {
        originKind: 'web',
        webSource: item.source,
        sourceUrl: item.imageUrl,
        author: item.author,
        license: item.license,
      });

      if (target) {
        if (res.applyStatus !== 'applied') {
          setWebSearchError(
            'No se pudo cargar esta imagen en el visor 3D. Probá con otra.',
          );
          return;
        }
        setLastAppliedWebTarget(target);
        setWebImportNotice(`Material aplicado en ${USAGE_LABELS[target]}`);
      } else if (res.uploaded.length > 0) {
        setWebImportNotice('Imagen guardada en Galería');
      }
    } catch (err) {
      setWebSearchError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar esta imagen. Probá con otra.',
      );
    } finally {
      setImportingWebKey(null);
    }
  };

  // Floor color & material handlers
  const applyFloorHex = (hex: string) => {
    onFloorChange({
      ...floorSettings,
      visible: true,
      mode: 'solid',
      color: hex.toLowerCase(),
    });
  };

  const applyWallHex = (hex: string) => {
    onWallChange({
      ...wallSettings,
      visible: true,
      mode: 'solid',
      color: hex.toLowerCase(),
    });
  };

  const handleSelectFloorMaterial = (materialId: string) => {
    const mat = getFloorMaterialById(materialId);
    if (!mat) return;
    onFloorChange({
      ...floorSettings,
      visible: true,
      mode: 'material',
      materialId: mat.id,
      roughness: mat.defaultRoughness,
      metalness: mat.defaultMetalness,
      reflectivity: mat.defaultReflectivity,
      repeatX: mat.defaultRepeatX,
      repeatY: mat.defaultRepeatY,
      textureScale: 1,
      textureFit: 'repeat',
    });
  };

  const handleSelectWallMaterial = (materialId: string) => {
    const mat = getWallMaterialById(materialId);
    if (!mat) return;
    onWallChange({
      ...wallSettings,
      visible: true,
      mode: 'material',
      materialId: mat.id,
      roughness: mat.defaultRoughness,
      metalness: mat.defaultMetalness,
      reflectivity: mat.defaultReflectivity,
      repeatX: mat.defaultRepeatX,
      repeatY: mat.defaultRepeatY,
      textureScale: 1,
      textureFit: 'repeat',
    });
  };

  const clearStagedFloorFile = () => {
    if (stagedFloorUrlRef.current) {
      URL.revokeObjectURL(stagedFloorUrlRef.current);
      stagedFloorUrlRef.current = null;
    }
    setStagedFloorFile(null);
  };

  const handleFloorFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setFloorFileError(null);
    setIsValidatingFloorFile(true);
    try {
      const dims = await readImageDimensions(file);
      const previewUrl = URL.createObjectURL(file);
      if (stagedFloorUrlRef.current) URL.revokeObjectURL(stagedFloorUrlRef.current);
      stagedFloorUrlRef.current = previewUrl;
      setStagedFloorFile({ file, previewUrl, width: dims.width, height: dims.height });
    } catch (err) {
      setFloorFileError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer la imagen. Verificá que sea PNG, JPG o WEBP válido.',
      );
    } finally {
      setIsValidatingFloorFile(false);
    }
  };

  const confirmStagedFloorFile = async () => {
    if (!stagedFloorFile) return;
    setFloorFileError(null);
    try {
      await onSelectCustomFloorFile(stagedFloorFile.file);
      clearStagedFloorFile();
    } catch (err) {
      setFloorFileError(
        err instanceof Error ? err.message : 'No se pudo aplicar la textura en el piso.',
      );
    }
  };

  const clearStagedWallFile = () => {
    if (stagedWallUrlRef.current) {
      URL.revokeObjectURL(stagedWallUrlRef.current);
      stagedWallUrlRef.current = null;
    }
    setStagedWallFile(null);
  };

  const handleWallFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setWallFileError(null);
    setIsValidatingWallFile(true);
    try {
      const dims = await readImageDimensions(file);
      const previewUrl = URL.createObjectURL(file);
      if (stagedWallUrlRef.current) URL.revokeObjectURL(stagedWallUrlRef.current);
      stagedWallUrlRef.current = previewUrl;
      setStagedWallFile({ file, previewUrl, width: dims.width, height: dims.height });
    } catch (err) {
      setWallFileError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer la imagen seleccionada para la pared.',
      );
    } finally {
      setIsValidatingWallFile(false);
    }
  };

  const confirmStagedWallFile = async () => {
    if (!stagedWallFile) return;
    setWallFileError(null);
    try {
      const res = await onUploadGalleryFiles([stagedWallFile.file], 'wall');
      if (res.applyStatus !== 'applied') {
        setWallFileError('No se pudo cargar esta imagen en la pared 3D.');
        return;
      }
      clearStagedWallFile();
    } catch (err) {
      setWallFileError(
        err instanceof Error ? err.message : 'No se pudo aplicar la textura en la pared.',
      );
    }
  };

  const clearStagedSceneFile = () => {
    if (stagedSceneUrlRef.current) {
      URL.revokeObjectURL(stagedSceneUrlRef.current);
      stagedSceneUrlRef.current = null;
    }
    setStagedSceneFile(null);
  };

  const handleSceneFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setSceneFileError(null);
    setIsValidatingSceneFile(true);
    try {
      const dims = await readImageDimensions(file);
      const previewUrl = URL.createObjectURL(file);
      if (stagedSceneUrlRef.current) URL.revokeObjectURL(stagedSceneUrlRef.current);
      stagedSceneUrlRef.current = previewUrl;
      setStagedSceneFile({ file, previewUrl, width: dims.width, height: dims.height });
    } catch (err) {
      setSceneFileError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer la fotografía seleccionada.',
      );
    } finally {
      setIsValidatingSceneFile(false);
    }
  };

  const confirmStagedSceneFile = async () => {
    if (!stagedSceneFile) return;
    setSceneFileError(null);
    try {
      const res = await onUploadGalleryFiles([stagedSceneFile.file], 'scene');
      if (res.applyStatus !== 'applied') {
        setSceneFileError('No se pudo aplicar esta fotografía como escenario.');
        return;
      }
      setScenePreviewState(null);
      clearStagedSceneFile();
    } catch (err) {
      setSceneFileError(
        err instanceof Error ? err.message : 'No se pudo cargar la fotografía de escenario.',
      );
    }
  };

  const clearStagedGalleryFiles = () => {
    stagedGalleryUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    stagedGalleryUrlsRef.current = [];
    setStagedGalleryFiles([]);
  };

  const handleGalleryFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setGalleryFileError(null);
    setGalleryUploadNotice(null);
    setIsValidatingGalleryFiles(true);
    const staged: StagedLocalImage[] = [];
    try {
      for (const file of files) {
        const dims = await readImageDimensions(file);
        const previewUrl = URL.createObjectURL(file);
        staged.push({ file, previewUrl, width: dims.width, height: dims.height });
      }
      stagedGalleryUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      stagedGalleryUrlsRef.current = staged.map((s) => s.previewUrl);
      setStagedGalleryFiles(staged);
    } catch (err) {
      staged.forEach((s) => URL.revokeObjectURL(s.previewUrl));
      setGalleryFileError(
        err instanceof Error
          ? err.message
          : 'Imagen no válida o dañada (admite PNG, JPG, WEBP).',
      );
    } finally {
      setIsValidatingGalleryFiles(false);
    }
  };

  const confirmStagedGalleryUpload = async () => {
    if (stagedGalleryFiles.length === 0) return;
    setGalleryFileError(null);
    setGalleryUploadNotice(null);
    const target = stagedGalleryTarget === 'gallery' ? undefined : stagedGalleryTarget;
    try {
      const res = await onUploadGalleryFiles(
        stagedGalleryFiles.map((s) => s.file),
        target,
      );
      clearStagedGalleryFiles();
      if (target) {
        if (res.applyStatus === 'applied') {
          setGalleryUploadNotice(`Material aplicado en ${USAGE_LABELS[target]}`);
        }
      } else {
        setGalleryUploadNotice('Imagen cargada en Galería');
      }
    } catch (err) {
      setGalleryFileError(
        err instanceof Error ? err.message : 'No se pudo completar la importación.',
      );
    }
  };

  const renderSurfaceStatusBanner = (surface: EnvironmentSurfaceTarget) => {
    const st = surfaceStatuses?.[surface];
    const canRestore = Boolean(canRestoreSurface?.[surface] && onRestorePreviousSurface);
    if (!st || st.status === 'idle' || st.status === 'error') {
      return null;
    }
    if (st.status === 'loading' || st.status === 'loaded') {
      return (
        <div className="flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[11px] font-medium text-violet-900">
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          <span>Cargando en {USAGE_LABELS[surface]}...</span>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {surface === 'scene' ? 'Escenario actualizado' : 'Material aplicado'}
          </span>
        </span>
        {canRestore && (
          <button
            type="button"
            onClick={() => onRestorePreviousSurface?.(surface)}
            className="shrink-0 text-[10px] font-semibold underline hover:text-emerald-950 cursor-pointer"
          >
            Deshacer
          </button>
        )}
      </div>
    );
  };

  const getActiveSurfacesForImage = (img: PersonalGalleryImage): EnvironmentSurfaceTarget[] => {
    const active: EnvironmentSurfaceTarget[] = [];
    if (
      floorSettings.visible &&
      floorSettings.mode === 'custom' &&
      floorSettings.customTextureUrl === img.downloadUrl
    ) {
      active.push('floor');
    }
    if (
      platformSettings?.visible &&
      platformSettings.mode === 'custom' &&
      platformSettings.customTextureUrl === img.downloadUrl
    ) {
      active.push('platform');
    }
    if (
      wallSettings.visible &&
      wallSettings.mode === 'custom' &&
      wallSettings.customTextureUrl === img.downloadUrl
    ) {
      active.push('wall');
    }
    if (sceneBackdropSettings.visible && sceneBackdropSettings.customImageUrl === img.downloadUrl) {
      active.push('scene');
    }
    return active;
  };

  const handleRequestDeleteGalleryImage = async (img: PersonalGalleryImage) => {
    const activeIn = getActiveSurfacesForImage(img);
    if (activeIn.length > 0 && pendingDeleteImageId !== img.id) {
      setPendingDeleteImageId(img.id);
      return;
    }
    setDeletingImageId(img.id);
    setPendingDeleteImageId(null);
    try {
      await onDeleteGalleryImage(img);
    } finally {
      setDeletingImageId(null);
    }
  };

  const handleSavePresetSubmit = async () => {
    const clean = presetNameDraft.trim();
    if (!clean) return;
    setIsSavingPreset(true);
    try {
      await onSavePreset(clean);
      setPresetNameDraft('');
      setPresetFormOpen(false);
    } finally {
      setIsSavingPreset(false);
    }
  };

  const handlePreviewGalleryAsScene = async (img: PersonalGalleryImage) => {
    const snapshot = scenePreviewState ? scenePreviewState.previous : sceneBackdropSettings;
    setScenePreviewState({ name: img.fileName, previous: snapshot });
    await onAssignGalleryImage(img, 'scene');
  };

  const filteredFloorMaterials =
    selectedFloorCategory === 'All'
      ? FLOOR_MATERIALS
      : FLOOR_MATERIALS.filter((m) => m.category === selectedFloorCategory);

  const filteredWallMaterials =
    selectedWallCategory === 'All'
      ? WALL_MATERIALS
      : WALL_MATERIALS.filter((m) => m.category === selectedWallCategory);

  const filteredScenes =
    selectedSceneCategory === 'All'
      ? PHOTO_SCENES
      : PHOTO_SCENES.filter((s) => s.category === selectedSceneCategory);

  const showFloorUvControls =
    floorSettings.visible &&
    (floorSettings.mode === 'material' ||
      (floorSettings.mode === 'custom' && Boolean(floorSettings.customTextureUrl)));

  const showWallUvControls =
    wallSettings.visible &&
    (wallSettings.mode === 'material' ||
      (wallSettings.mode === 'custom' && Boolean(wallSettings.customTextureUrl)));

  const hasSceneImage = Boolean(sceneBackdropSettings.customImageUrl || sceneBackdropSettings.sceneId);
  const allPresets = [...savedPresets, ...BUILTIN_ENVIRONMENT_COMBINATIONS];

  return (
    <div className="space-y-3.5 text-xs text-slate-800">
      {/* Compact Visibility & Presets Bar */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <div className="grid grid-cols-3 gap-1 flex-1">
            <button
              type="button"
              onClick={() => onFloorChange({ ...floorSettings, visible: !floorSettings.visible })}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                floorSettings.visible
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >
              {floorSettings.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              <span>Piso</span>
            </button>

            <button
              type="button"
              onClick={() => onWallChange({ ...wallSettings, visible: !wallSettings.visible })}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                wallSettings.visible
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >
              {wallSettings.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              <span>Pared</span>
            </button>

            <button
              type="button"
              disabled={!hasSceneImage && !sceneBackdropSettings.visible}
              onClick={() =>
                onSceneBackdropChange({
                  ...sceneBackdropSettings,
                  visible: !sceneBackdropSettings.visible,
                })
              }
              className={`inline-flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                sceneBackdropSettings.visible && hasSceneImage
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >
              {sceneBackdropSettings.visible && hasSceneImage ? (
                <Eye className="h-3 w-3" />
              ) : (
                <EyeOff className="h-3 w-3" />
              )}
              <span>Escena</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onResetAllEnvironment}
            title="Restablecer entorno completo"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-950 shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Collapsible Visual Presets Trigger */}
        <div className="rounded-xl border border-slate-200/90 bg-[#FAF9F6] overflow-hidden">
          <button
            type="button"
            aria-expanded={presetsOpen}
            onClick={() => setPresetsOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-100/70 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-violet-600" />
              <span className="text-[11px] font-semibold text-slate-900">Presets de entorno</span>
              <span className="font-mono-tabular text-[10px] text-slate-400">
                ({allPresets.length})
              </span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${
                presetsOpen ? 'rotate-180 text-violet-600' : ''
              }`}
            />
          </button>

          {presetsOpen && (
            <div className="border-t border-slate-200/80 bg-white p-2.5 space-y-2.5 forma-reveal">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-medium text-slate-500">
                  Elegí un preset para ver qué elementos cambia
                </span>
                <button
                  type="button"
                  onClick={() => setPresetFormOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 hover:text-violet-900 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BookmarkPlus className="h-3 w-3" />
                  Guardar actual
                </button>
              </div>

              {presetFormOpen && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={presetNameDraft}
                    onChange={(e) => setPresetNameDraft(e.target.value)}
                    maxLength={60}
                    placeholder="Nombre del preset..."
                    className="flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] focus:outline-none focus:ring-2 focus:ring-violet-600"
                  />
                  <button
                    type="button"
                    disabled={!presetNameDraft.trim() || isSavingPreset}
                    onClick={() => void handleSavePresetSubmit()}
                    className="rounded-md bg-violet-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-violet-700 disabled:opacity-45 cursor-pointer"
                  >
                    {isSavingPreset ? '...' : 'Guardar'}
                  </button>
                </div>
              )}

              {/* Visual Preset Thumbnail Cards */}
              <div className="grid grid-cols-2 gap-1.5">
                {allPresets.map((preset) => {
                  const preview = getPresetSurfacePreview(preset);
                  const isPreviewSelected = selectedPresetPreview?.id === preset.id;
                  const isCustom = !preset.isBuiltin;
                  return (
                    <div
                      key={preset.id}
                      className={`group relative overflow-hidden rounded-xl border transition-all duration-150 ${
                        isPreviewSelected
                          ? 'border-violet-600 ring-1 ring-violet-600 bg-violet-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPresetPreview(isPreviewSelected ? null : preset)
                        }
                        className="w-full text-left cursor-pointer"
                      >
                        {/* Split Visual Preview (Wall + Floor Swatch/Texture) */}
                        <div className="flex h-10 w-full border-b border-slate-100">
                          <div
                            className="relative flex-1 overflow-hidden"
                            style={{ backgroundColor: preview.wallBg }}
                          >
                            {preview.wallThumb && (
                              <img
                                src={preview.wallThumb}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            )}
                            <span className="absolute bottom-0.5 left-1 rounded bg-slate-950/60 px-1 text-[8px] font-medium text-white">
                              Pared
                            </span>
                          </div>
                          <div
                            className="relative flex-1 overflow-hidden border-l border-white/60"
                            style={{ backgroundColor: preview.floorBg }}
                          >
                            {preview.floorThumb && (
                              <img
                                src={preview.floorThumb}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            )}
                            <span className="absolute bottom-0.5 right-1 rounded bg-slate-950/60 px-1 text-[8px] font-medium text-white">
                              Piso
                            </span>
                          </div>
                        </div>

                        <div className="p-2">
                          <div className="truncate text-[11px] font-semibold text-slate-900 pr-4">
                            {preset.name}
                          </div>
                          <div className="mt-0.5 truncate font-mono-tabular text-[9px] text-slate-500">
                            {preview.affected.map((a) => a.label).join(' · ')}
                          </div>
                        </div>
                      </button>

                      {isCustom && (
                        <button
                          type="button"
                          onClick={() => void onDeletePreset(preset.id)}
                          className="absolute top-1 right-1 rounded bg-white/90 p-1 text-slate-400 hover:text-rose-600 shadow-2xs cursor-pointer"
                          title="Eliminar preset"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Explicit Impact Summary Before Applying Preset */}
              {selectedPresetPreview && (
                <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-2.5 space-y-2 forma-reveal">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-violet-950 truncate">
                      Aplicar "{selectedPresetPreview.name}"
                    </span>
                    <span className="text-[10px] text-violet-700 shrink-0">
                      Elementos afectados
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[10px]">
                    {getPresetSurfacePreview(selectedPresetPreview).affected.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between rounded-md bg-white px-2 py-1 border border-violet-100"
                      >
                        <span className="text-slate-500">{item.label}</span>
                        <span className="font-medium text-slate-900 truncate max-w-[72px]">
                          {item.detail}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyPreset(selectedPresetPreview);
                        setSelectedPresetPreview(null);
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
                    >
                      <Check className="h-3 w-3" />
                      Aplicar preset
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPresetPreview(null)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5-Tab Clean Studio Navigation */}
        <div
          role="tablist"
          aria-label="Secciones de Entorno"
          className="grid grid-cols-5 border-b border-slate-200"
        >
          {STUDIO_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 px-1 py-2 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-violet-600 font-semibold text-violet-950'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* ==========================================
          TAB 1: PISO (Visual-First + Advanced Accordion)
         ========================================== */}
      {activeTab === 'floor' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Piso
              </h3>
              <InfoTooltip
                text="Superficie horizontal base de la escena. Independiente de la plataforma del producto."
                align="left"
              />
            </div>
            <button
              type="button"
              onClick={() => onFloorChange(DEFAULT_FLOOR_SETTINGS)}
              className="text-[11px] text-slate-500 hover:text-slate-950 cursor-pointer"
            >
              Restablecer
            </button>
          </div>

          {!floorSettings.visible && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-900 uppercase shrink-0">
                  Piso oculto
                </span>
                <InfoTooltip
                  text="Se conserva el receptor invisible de sombras debajo del modelo."
                  align="left"
                />
              </div>
              <button
                type="button"
                onClick={() => onFloorChange({ ...floorSettings, visible: true })}
                className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mostrar piso
              </button>
            </div>
          )}

          <SurfaceModeSelector
            mode={floorSettings.mode}
            onChange={(m) => onFloorChange({ ...floorSettings, visible: true, mode: m })}
          />

          {floorSettings.mode === 'solid' && (
            <ColorSwatchSelector
              color={floorSettings.color}
              presets={FLOOR_COLOR_PRESETS}
              onColorChange={applyFloorHex}
              labelPrefix="Color del piso"
              idPrefix="floor-color"
            />
          )}

          {floorSettings.mode === 'material' && (
            <section className="space-y-2.5">
              <div className="flex flex-wrap gap-1">
                {POPULATED_FLOOR_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedFloorCategory(cat)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      selectedFloorCategory === cat
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {FLOOR_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {filteredFloorMaterials.map((mat) => {
                  const isSelected = floorSettings.visible && floorSettings.materialId === mat.id;
                  return (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => handleSelectFloorMaterial(mat.id)}
                      className={`group overflow-hidden rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                        isSelected
                          ? 'border-violet-600 bg-violet-50/40 ring-1 ring-violet-600'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="relative h-20 w-full overflow-hidden bg-slate-100">
                        <img
                          src={mat.texturePath}
                          alt={mat.name}
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          loading="lazy"
                        />
                        {isSelected && (
                          <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-violet-600 text-white shadow-xs">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                      <div className="px-2 py-1.5 text-[11px] font-medium text-slate-900 truncate">
                        {mat.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {floorSettings.mode === 'custom' && (
            <section className="space-y-2.5">
              <div
                onDragOver={(e: DragEvent<HTMLDivElement>) => {
                  e.preventDefault();
                  setIsFloorDragOver(true);
                }}
                onDragLeave={() => setIsFloorDragOver(false)}
                onDrop={(e: DragEvent<HTMLDivElement>) => {
                  e.preventDefault();
                  setIsFloorDragOver(false);
                  void handleFloorFiles(Array.from(e.dataTransfer.files || []));
                }}
                onClick={() => floorFileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') floorFileInputRef.current?.click();
                }}
                className={`rounded-xl border border-dashed p-3.5 text-center transition-colors cursor-pointer ${
                  isFloorDragOver
                    ? 'border-violet-600 bg-violet-50'
                    : 'border-slate-300 bg-[#FAF9F6] hover:border-slate-400 hover:bg-slate-100/70'
                }`}
              >
                {isValidatingFloorFile ? (
                  <Loader2 className="mx-auto h-4 w-4 animate-spin text-violet-600" />
                ) : (
                  <Upload className="mx-auto h-4 w-4 text-violet-600" />
                )}
                <div className="mt-1 text-[11px] font-medium text-slate-900">
                  {isValidatingFloorFile
                    ? 'Validando imagen...'
                    : 'Subir textura PNG / JPG / WEBP'}
                </div>
              </div>

              <input
                ref={floorFileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handleFloorFiles(Array.from(e.target.files || []));
                  e.target.value = '';
                }}
              />

              {stagedFloorFile && (
                <div className="rounded-xl border border-violet-300 bg-violet-50/60 p-2.5 space-y-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={stagedFloorFile.previewUrl}
                      alt={stagedFloorFile.file.name}
                      className="h-11 w-11 rounded-lg object-cover border border-violet-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-semibold text-slate-950">
                        {stagedFloorFile.file.name}
                      </div>
                      <div className="font-mono-tabular text-[10px] text-slate-500">
                        {stagedFloorFile.width}×{stagedFloorFile.height} px ·{' '}
                        {formatBytes(stagedFloorFile.file.size)}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isUploadingCustomFloor}
                      onClick={() => void confirmStagedFloorFile()}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                    >
                      {isUploadingCustomFloor ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      Aplicar
                    </button>
                    <button
                      type="button"
                      disabled={isUploadingCustomFloor}
                      onClick={clearStagedFloorFile}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setWebKind('textures');
                  setActiveTab('web');
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-900 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5 text-violet-600" />
                Buscar texturas en la web
              </button>

              {renderSurfaceStatusBanner('floor')}

              {isUploadingCustomFloor && (
                <div className="rounded-lg border border-violet-200 bg-violet-50 p-2 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-medium text-violet-900">
                    <span>Subiendo textura...</span>
                    <span className="font-mono-tabular">{customFloorUploadPercent}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-violet-200">
                    <div
                      className="h-full bg-violet-600 transition-all"
                      style={{ width: `${Math.max(8, customFloorUploadPercent)}%` }}
                    />
                  </div>
                </div>
              )}

              {(floorFileError || floorTextureError) && (
                <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-700">
                  <span className="flex items-start gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{floorFileError || floorTextureError}</span>
                  </span>
                  {canRestoreSurface?.floor && onRestorePreviousSurface && (
                    <button
                      type="button"
                      onClick={() => onRestorePreviousSurface('floor')}
                      className="shrink-0 font-semibold underline hover:text-rose-900 cursor-pointer"
                    >
                      Restaurar
                    </button>
                  )}
                </div>
              )}

              {floorSettings.customTextureUrl && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={getRenderableImageUrl(floorSettings.customTextureUrl)}
                      alt={floorSettings.customTextureName || 'Piso'}
                      className="h-9 w-9 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-medium text-slate-900">
                        {floorSettings.customTextureName || 'Textura personalizada'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {hasPendingLocalCustomFloor ? 'Local' : 'Activa'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => floorFileInputRef.current?.click()}
                      title="Reemplazar imagen"
                      className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onRemoveCustomFloor}
                      title="Quitar textura"
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {galleryImages.length > 0 && (
                <div className="space-y-1.5">
                  <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                    Mi galería
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {galleryImages.slice(0, 8).map((img) => {
                      const active = floorSettings.customTextureUrl === img.downloadUrl;
                      return (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => void onAssignGalleryImage(img, 'floor')}
                          title={img.fileName}
                          className={`h-11 overflow-hidden rounded-lg border cursor-pointer ${
                            active
                              ? 'border-violet-600 ring-2 ring-violet-600'
                              : 'border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          <img
                            src={getRenderableImageUrl(img.downloadUrl)}
                            alt={img.fileName}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Floor Progressive Disclosure: Propiedades avanzadas */}
          {floorSettings.visible && (
            <AdvancedAccordion
              title="Propiedades avanzadas"
              summary={`Rug ${floorSettings.roughness.toFixed(2)}`}
              icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
            >
              {showFloorUvControls && (
                <div className="space-y-2.5 pb-2.5 border-b border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700">Mapeo UV</span>
                    <button
                      type="button"
                      onClick={() =>
                        onFloorChange({
                          ...floorSettings,
                          textureScale: 1,
                          repeatX: 6,
                          repeatY: 6,
                          rotationDeg: 0,
                          textureFit: 'repeat',
                        })
                      }
                      className="text-[10px] text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Restablecer UV
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5">
                    {FIT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onFloorChange({ ...floorSettings, textureFit: opt.id })}
                        className={`rounded-md py-1 text-[10px] font-medium cursor-pointer ${
                          floorSettings.textureFit === opt.id
                            ? 'bg-white text-slate-950 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600">Escala</span>
                      <span className="font-mono-tabular text-slate-700">
                        {floorSettings.textureScale.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={4}
                      step={0.05}
                      value={floorSettings.textureScale}
                      onChange={(e) =>
                        onFloorChange({ ...floorSettings, textureScale: parseFloat(e.target.value) })
                      }
                      className="w-full accent-violet-600 cursor-pointer"
                    />
                  </div>

                  {floorSettings.textureFit === 'repeat' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span>Rep X</span>
                          <span className="font-mono-tabular">{floorSettings.repeatX.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={24}
                          step={0.5}
                          value={floorSettings.repeatX}
                          onChange={(e) =>
                            onFloorChange({ ...floorSettings, repeatX: parseFloat(e.target.value) })
                          }
                          className="w-full accent-violet-600 cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span>Rep Y</span>
                          <span className="font-mono-tabular">{floorSettings.repeatY.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={24}
                          step={0.5}
                          value={floorSettings.repeatY}
                          onChange={(e) =>
                            onFloorChange({ ...floorSettings, repeatY: parseFloat(e.target.value) })
                          }
                          className="w-full accent-violet-600 cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600">Rotación</span>
                      <span className="font-mono-tabular text-slate-700">
                        {floorSettings.rotationDeg}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={floorSettings.rotationDeg}
                      onChange={(e) =>
                        onFloorChange({
                          ...floorSettings,
                          rotationDeg: parseInt(e.target.value, 10),
                        })
                      }
                      className="w-full accent-violet-600 cursor-pointer"
                    />
                    <div className="grid grid-cols-4 gap-1">
                      {[0, 90, 180, 270].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => onFloorChange({ ...floorSettings, rotationDeg: deg })}
                          className={`rounded border py-0.5 text-[10px] font-mono-tabular cursor-pointer ${
                            floorSettings.rotationDeg === deg
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-[#FAF9F6] text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">Rugosidad</span>
                    <span className="font-mono-tabular text-slate-700">
                      {floorSettings.roughness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.02}
                    value={floorSettings.roughness}
                    onChange={(e) =>
                      onFloorChange({ ...floorSettings, roughness: parseFloat(e.target.value) })
                    }
                    className="w-full accent-violet-600 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">Metalidad</span>
                    <span className="font-mono-tabular text-slate-700">
                      {floorSettings.metalness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={floorSettings.metalness}
                    onChange={(e) =>
                      onFloorChange({ ...floorSettings, metalness: parseFloat(e.target.value) })
                    }
                    className="w-full accent-violet-600 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">Brillo</span>
                    <span className="font-mono-tabular text-slate-700">
                      {floorSettings.reflectivity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.8}
                    step={0.05}
                    value={floorSettings.reflectivity}
                    onChange={(e) =>
                      onFloorChange({ ...floorSettings, reflectivity: parseFloat(e.target.value) })
                    }
                    className="w-full accent-violet-600 cursor-pointer"
                  />
                </div>
              </div>
            </AdvancedAccordion>
          )}
        </div>
      )}

      {/* ==========================================
          TAB 2: PARED (Mirrors Floor Visual-First System)
         ========================================== */}
      {activeTab === 'wall' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Pared
              </h3>
              <InfoTooltip
                text="Superficie vertical detrás del modelo. Se adapta al orbitar sin obstruir la vista."
                align="left"
              />
            </div>
            <button
              type="button"
              onClick={() => onWallChange(DEFAULT_WALL_SETTINGS)}
              className="text-[11px] text-slate-500 hover:text-slate-950 cursor-pointer"
            >
              Restablecer
            </button>
          </div>

          {!wallSettings.visible && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-900 uppercase shrink-0">
                  Pared oculta
                </span>
                <InfoTooltip
                  text="Elegí cualquier color o material abajo para activarla detrás del modelo."
                  align="left"
                />
              </div>
              <button
                type="button"
                onClick={() => onWallChange({ ...wallSettings, visible: true })}
                className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mostrar pared
              </button>
            </div>
          )}

          <SurfaceModeSelector
            mode={wallSettings.mode}
            onChange={(m) => onWallChange({ ...wallSettings, visible: true, mode: m })}
          />

          {wallSettings.mode === 'solid' && (
            <ColorSwatchSelector
              color={wallSettings.color}
              presets={WALL_COLOR_PRESETS}
              onColorChange={applyWallHex}
              labelPrefix="Color de pared"
              idPrefix="wall-color"
            />
          )}

          {wallSettings.mode === 'material' && (
            <section className="space-y-2.5">
              <div className="flex flex-wrap gap-1">
                {POPULATED_WALL_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedWallCategory(cat)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      selectedWallCategory === cat
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {WALL_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {filteredWallMaterials.map((mat) => {
                  const isSelected = wallSettings.visible && wallSettings.materialId === mat.id;
                  return (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => handleSelectWallMaterial(mat.id)}
                      className={`group overflow-hidden rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                        isSelected
                          ? 'border-violet-600 bg-violet-50/40 ring-1 ring-violet-600'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="relative h-20 w-full overflow-hidden bg-slate-100">
                        <img
                          src={mat.texturePath}
                          alt={mat.name}
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          loading="lazy"
                        />
                        {isSelected && (
                          <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-violet-600 text-white shadow-xs">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                      <div className="px-2 py-1.5 text-[11px] font-medium text-slate-900 truncate">
                        {mat.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {wallSettings.mode === 'custom' && (
            <section className="space-y-2.5">
              <div
                onClick={() => wallFileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') wallFileInputRef.current?.click();
                }}
                className="rounded-xl border border-dashed border-slate-300 bg-[#FAF9F6] p-3.5 text-center hover:border-slate-400 hover:bg-slate-100/70 transition-colors cursor-pointer"
              >
                {isValidatingWallFile ? (
                  <Loader2 className="mx-auto h-4 w-4 animate-spin text-violet-600" />
                ) : (
                  <Upload className="mx-auto h-4 w-4 text-violet-600" />
                )}
                <div className="mt-1 text-[11px] font-medium text-slate-900">
                  {isValidatingWallFile ? 'Validando imagen...' : 'Subir imagen PNG / JPG / WEBP'}
                </div>
              </div>

              <input
                ref={wallFileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handleWallFiles(Array.from(e.target.files || []));
                  e.target.value = '';
                }}
              />

              {stagedWallFile && (
                <div className="rounded-xl border border-violet-300 bg-violet-50/60 p-2.5 space-y-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={stagedWallFile.previewUrl}
                      alt={stagedWallFile.file.name}
                      className="h-11 w-11 rounded-lg object-cover border border-violet-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-semibold text-slate-950">
                        {stagedWallFile.file.name}
                      </div>
                      <div className="font-mono-tabular text-[10px] text-slate-500">
                        {stagedWallFile.width}×{stagedWallFile.height} px ·{' '}
                        {formatBytes(stagedWallFile.file.size)}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isUploadingGallery}
                      onClick={() => void confirmStagedWallFile()}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                    >
                      {isUploadingGallery ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      Aplicar
                    </button>
                    <button
                      type="button"
                      disabled={isUploadingGallery}
                      onClick={clearStagedWallFile}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setWebKind('textures');
                  setActiveTab('web');
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-900 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5 text-violet-600" />
                Buscar texturas en la web
              </button>

              {renderSurfaceStatusBanner('wall')}

              {(wallFileError || wallTextureError) && (
                <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-700">
                  <span className="flex items-start gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{wallFileError || wallTextureError}</span>
                  </span>
                  {canRestoreSurface?.wall && onRestorePreviousSurface && (
                    <button
                      type="button"
                      onClick={() => onRestorePreviousSurface('wall')}
                      className="shrink-0 font-semibold underline hover:text-rose-900 cursor-pointer"
                    >
                      Restaurar
                    </button>
                  )}
                </div>
              )}

              {wallSettings.customTextureUrl && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={getRenderableImageUrl(wallSettings.customTextureUrl)}
                      alt={wallSettings.customTextureName || 'Pared'}
                      className="h-9 w-9 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-medium text-slate-900">
                        {wallSettings.customTextureName || 'Textura personalizada'}
                      </div>
                      <div className="text-[10px] text-slate-400">Activa</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onWallChange({
                        ...wallSettings,
                        mode: 'solid',
                        customTextureUrl: '',
                        customTextureStoragePath: '',
                        customTextureName: '',
                      })
                    }
                    title="Quitar textura"
                    className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {galleryImages.length > 0 && (
                <div className="space-y-1.5">
                  <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                    Mi galería
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {galleryImages.slice(0, 8).map((img) => {
                      const active = wallSettings.customTextureUrl === img.downloadUrl;
                      return (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => void onAssignGalleryImage(img, 'wall')}
                          title={img.fileName}
                          className={`h-11 overflow-hidden rounded-lg border cursor-pointer ${
                            active
                              ? 'border-violet-600 ring-2 ring-violet-600'
                              : 'border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          <img
                            src={getRenderableImageUrl(img.downloadUrl)}
                            alt={img.fileName}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Wall Progressive Disclosure: Propiedades avanzadas */}
          {wallSettings.visible && (
            <AdvancedAccordion
              title="Propiedades avanzadas"
              summary={wallSettings.blur > 0 ? `Blur ${wallSettings.blur}%` : `Rug ${wallSettings.roughness.toFixed(2)}`}
              icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
            >
              {showWallUvControls && (
                <div className="space-y-2.5 pb-2.5 border-b border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700">Mapeo UV</span>
                    <button
                      type="button"
                      onClick={() =>
                        onWallChange({
                          ...wallSettings,
                          textureScale: 1,
                          repeatX: 6,
                          repeatY: 6,
                          rotationDeg: 0,
                          textureFit: 'repeat',
                        })
                      }
                      className="text-[10px] text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Restablecer UV
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5">
                    {FIT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onWallChange({ ...wallSettings, textureFit: opt.id })}
                        className={`rounded-md py-1 text-[10px] font-medium cursor-pointer ${
                          wallSettings.textureFit === opt.id
                            ? 'bg-white text-slate-950 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600">Escala</span>
                      <span className="font-mono-tabular text-slate-700">
                        {wallSettings.textureScale.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={4}
                      step={0.05}
                      value={wallSettings.textureScale}
                      onChange={(e) =>
                        onWallChange({ ...wallSettings, textureScale: parseFloat(e.target.value) })
                      }
                      className="w-full accent-violet-600 cursor-pointer"
                    />
                  </div>

                  {wallSettings.textureFit === 'repeat' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span>Rep X</span>
                          <span className="font-mono-tabular">{wallSettings.repeatX.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={24}
                          step={0.5}
                          value={wallSettings.repeatX}
                          onChange={(e) =>
                            onWallChange({ ...wallSettings, repeatX: parseFloat(e.target.value) })
                          }
                          className="w-full accent-violet-600 cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span>Rep Y</span>
                          <span className="font-mono-tabular">{wallSettings.repeatY.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={24}
                          step={0.5}
                          value={wallSettings.repeatY}
                          onChange={(e) =>
                            onWallChange({ ...wallSettings, repeatY: parseFloat(e.target.value) })
                          }
                          className="w-full accent-violet-600 cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600">Rotación</span>
                      <span className="font-mono-tabular text-slate-700">
                        {wallSettings.rotationDeg}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={wallSettings.rotationDeg}
                      onChange={(e) =>
                        onWallChange({
                          ...wallSettings,
                          rotationDeg: parseInt(e.target.value, 10),
                        })
                      }
                      className="w-full accent-violet-600 cursor-pointer"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">Rugosidad</span>
                    <span className="font-mono-tabular text-slate-700">
                      {wallSettings.roughness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.02}
                    value={wallSettings.roughness}
                    onChange={(e) =>
                      onWallChange({ ...wallSettings, roughness: parseFloat(e.target.value) })
                    }
                    className="w-full accent-violet-600 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">Brillo</span>
                    <span className="font-mono-tabular text-slate-700">
                      {wallSettings.reflectivity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.8}
                    step={0.05}
                    value={wallSettings.reflectivity}
                    onChange={(e) =>
                      onWallChange({ ...wallSettings, reflectivity: parseFloat(e.target.value) })
                    }
                    className="w-full accent-violet-600 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1 font-medium text-slate-700">
                      Desenfoque de pared
                      <InfoTooltip text="Desenfoca solo la pared, manteniendo nítido el modelo." align="left" />
                    </span>
                    <span className="font-mono-tabular font-semibold text-violet-700">
                      {wallSettings.blur}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={wallSettings.blur}
                    onChange={(e) =>
                      onWallChange({ ...wallSettings, blur: parseInt(e.target.value, 10) })
                    }
                    className="w-full accent-violet-600 cursor-pointer"
                  />
                  <div className="grid grid-cols-5 gap-1">
                    {BLUR_PRESETS.map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => onWallChange({ ...wallSettings, blur: pct })}
                        className={`rounded border py-0.5 text-[10px] font-mono-tabular cursor-pointer ${
                          wallSettings.blur === pct
                            ? 'border-violet-600 bg-violet-50 font-semibold text-violet-950'
                            : 'border-slate-200 bg-[#FAF9F6] text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </AdvancedAccordion>
          )}
        </div>
      )}

      {/* ==========================================
          TAB 3: ESCENAS (Visual Cards + Live Preview Confirm + Background Blur)
         ========================================== */}
      {activeTab === 'scenes' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Escenarios
              </h3>
              <InfoTooltip
                text="Elegí o subí una fotografía de ambiente detrás de tu escena 3D."
                align="left"
              />
            </div>
            {hasSceneImage && (
              <button
                type="button"
                onClick={() => {
                  setScenePreviewState(null);
                  onSceneBackdropChange(DEFAULT_SCENE_BACKDROP_SETTINGS);
                }}
                className="text-[11px] text-slate-500 hover:text-slate-950 cursor-pointer"
              >
                Limpiar
              </button>
            )}
          </div>

          {/* Live Scene Preview Confirmation Bar */}
          {scenePreviewState && (
            <div className="rounded-xl border border-violet-300 bg-violet-50/75 p-2.5 space-y-2 forma-reveal">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-violet-950 truncate">
                  Vista previa: {scenePreviewState.name}
                </span>
                <span className="font-mono-tabular text-[10px] text-violet-700 shrink-0">
                  En visor
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setScenePreviewState(null)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
                >
                  <Check className="h-3 w-3" />
                  Aplicar escenario
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSceneBackdropChange(scenePreviewState.previous);
                    setScenePreviewState(null);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* Scene Category Filter Tabs */}
          <div className="flex flex-wrap gap-1">
            {SCENE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedSceneCategory(cat)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  selectedSceneCategory === cat
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {SCENE_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          {/* Built-in Photographic Scenes (when populated) */}
          {filteredScenes.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {filteredScenes.map((scene) => {
                const selected =
                  sceneBackdropSettings.visible && sceneBackdropSettings.sceneId === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => {
                      const prev = scenePreviewState
                        ? scenePreviewState.previous
                        : sceneBackdropSettings;
                      setScenePreviewState({ name: scene.name, previous: prev });
                      onSceneBackdropChange({
                        ...sceneBackdropSettings,
                        visible: true,
                        sceneId: scene.id,
                        category: scene.category,
                        customImageUrl: '',
                        customImageStoragePath: '',
                        customImageName: scene.name,
                      });
                    }}
                    className={`overflow-hidden rounded-xl border text-left cursor-pointer ${
                      selected
                        ? 'border-violet-600 bg-violet-50 ring-1 ring-violet-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <img
                      src={scene.imagePath}
                      alt={scene.name}
                      className="h-20 w-full object-cover"
                    />
                    <div className="p-2 text-[11px] font-medium text-slate-900 truncate">
                      {scene.name}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Compact Upload + Web Search Actions */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => sceneFileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              {isValidatingSceneFile ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-600" />
              ) : (
                <Upload className="h-3.5 w-3.5 text-violet-600" />
              )}
              Subir foto
            </button>
            <button
              type="button"
              onClick={() => {
                setWebKind('backgrounds');
                setActiveTab('web');
                setHasAutoSearchedWeb(true);
                void runWebSearch(webQuery || 'modern studio architecture interior', 'backgrounds');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50/70 px-2.5 py-2 text-[11px] font-medium text-violet-900 hover:bg-violet-100 cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-violet-600" />
              Buscar fondos
            </button>
          </div>
          <input
            ref={sceneFileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              void handleSceneFiles(Array.from(e.target.files || []));
              e.target.value = '';
            }}
          />

          {stagedSceneFile && (
            <div className="rounded-xl border border-violet-300 bg-violet-50/60 p-2.5 space-y-2">
              <div className="flex items-center gap-2.5">
                <img
                  src={stagedSceneFile.previewUrl}
                  alt={stagedSceneFile.file.name}
                  className="h-11 w-11 rounded-lg object-cover border border-violet-200 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-semibold text-slate-950">
                    {stagedSceneFile.file.name}
                  </div>
                  <div className="font-mono-tabular text-[10px] text-slate-500">
                    {stagedSceneFile.width}×{stagedSceneFile.height} px ·{' '}
                    {formatBytes(stagedSceneFile.file.size)}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isUploadingGallery}
                  onClick={() => void confirmStagedSceneFile()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                >
                  {isUploadingGallery ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Check className="h-3 w-3" />
                  )}
                  Aplicar
                </button>
                <button
                  type="button"
                  disabled={isUploadingGallery}
                  onClick={clearStagedSceneFile}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {renderSurfaceStatusBanner('scene')}

          {/* Imported Photos Visual Grid */}
          {galleryImages.length > 0 && (
            <section className="space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                Tus fotografías ({galleryImages.length})
              </div>
              <div className="grid grid-cols-2 gap-2">
                {galleryImages.map((img) => {
                  const isActiveScene =
                    sceneBackdropSettings.visible &&
                    sceneBackdropSettings.customImageUrl === img.downloadUrl;
                  return (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => void handlePreviewGalleryAsScene(img)}
                      className={`group overflow-hidden rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                        isActiveScene
                          ? 'border-violet-600 bg-violet-50 ring-1 ring-violet-600'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="relative h-20 w-full overflow-hidden bg-slate-100">
                        <img
                          src={getRenderableImageUrl(img.downloadUrl)}
                          alt={img.fileName}
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                        {isActiveScene && (
                          <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-violet-600 text-white shadow-xs">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                      <div className="px-2 py-1.5 text-[11px] font-medium text-slate-900 truncate">
                        {img.fileName}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {(sceneFileError || sceneBackdropError) && (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-700">
              <span className="flex items-start gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{sceneFileError || sceneBackdropError}</span>
              </span>
              {canRestoreSurface?.scene && onRestorePreviousSurface && (
                <button
                  type="button"
                  onClick={() => onRestorePreviousSurface('scene')}
                  className="shrink-0 font-semibold underline hover:text-rose-900 cursor-pointer"
                >
                  Restaurar
                </button>
              )}
            </div>
          )}

          {/* Compact Background Blur (Primary Visual Control when Scene is Active) */}
          {hasSceneImage && (
            <div className="space-y-3 border-t border-slate-200/80 pt-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-slate-700">
                    <Camera className="h-3.5 w-3.5 text-violet-600" />
                    Background Blur
                    <InfoTooltip
                      text="Desenfoca la fotografía de fondo manteniendo nítido el producto 3D."
                      align="left"
                    />
                  </span>
                  <span className="font-mono-tabular text-[11px] font-semibold text-violet-700">
                    {sceneBackdropSettings.backgroundBlur}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Background Blur"
                  min={0}
                  max={100}
                  step={1}
                  value={sceneBackdropSettings.backgroundBlur}
                  onChange={(e) =>
                    onSceneBackdropChange({
                      ...sceneBackdropSettings,
                      backgroundBlur: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full accent-violet-600 cursor-pointer"
                />
                <div className="grid grid-cols-5 gap-1">
                  {BLUR_PRESETS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() =>
                        onSceneBackdropChange({ ...sceneBackdropSettings, backgroundBlur: pct })
                      }
                      className={`rounded border py-0.5 text-[10px] font-mono-tabular cursor-pointer ${
                        sceneBackdropSettings.backgroundBlur === pct
                          ? 'border-violet-600 bg-violet-50 font-semibold text-violet-950'
                          : 'border-slate-200 bg-[#FAF9F6] text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <AdvancedAccordion
                title="Propiedades avanzadas"
                summary={`${sceneBackdropSettings.zoom.toFixed(1)}×`}
                icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-700">Encuadre</span>
                  <button
                    type="button"
                    onClick={() =>
                      onSceneBackdropChange({
                        ...sceneBackdropSettings,
                        imageFit: 'cover',
                        posX: 0,
                        posY: 0,
                        zoom: 1,
                      })
                    }
                    className="text-[10px] text-slate-500 hover:text-slate-950 cursor-pointer"
                  >
                    Centrar
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5">
                  {SCENE_FIT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onSceneBackdropChange({
                          ...sceneBackdropSettings,
                          visible: true,
                          imageFit: opt.id,
                        })
                      }
                      className={`rounded-md py-1 text-[10px] font-medium cursor-pointer ${
                        sceneBackdropSettings.imageFit === opt.id
                          ? 'bg-white text-slate-950 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-600">Posición X</span>
                    <span className="font-mono-tabular text-slate-700">
                      {sceneBackdropSettings.posX}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={1}
                    value={sceneBackdropSettings.posX}
                    onChange={(e) =>
                      onSceneBackdropChange({
                        ...sceneBackdropSettings,
                        posX: parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full accent-violet-600 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-600">Posición Y</span>
                    <span className="font-mono-tabular text-slate-700">
                      {sceneBackdropSettings.posY}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={1}
                    value={sceneBackdropSettings.posY}
                    onChange={(e) =>
                      onSceneBackdropChange({
                        ...sceneBackdropSettings,
                        posY: parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full accent-violet-600 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-600">Zoom</span>
                    <span className="font-mono-tabular text-slate-700">
                      {sceneBackdropSettings.zoom.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={3}
                    step={0.05}
                    value={sceneBackdropSettings.zoom}
                    onChange={(e) =>
                      onSceneBackdropChange({
                        ...sceneBackdropSettings,
                        zoom: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-violet-600 cursor-pointer"
                  />
                </div>
              </AdvancedAccordion>
            </div>
          )}
        </div>
      )}

      {/* ==========================================
          TAB 4: MI GALERÍA
         ========================================== */}
      {activeTab === 'gallery' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <FolderHeart className="h-3.5 w-3.5 text-violet-600" />
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Mi galería ({galleryImages.length})
              </h3>
              <InfoTooltip
                text="Biblioteca reutilizable de imágenes y texturas para Plataforma, Piso, Pared o Escenario."
                align="left"
              />
            </div>
            <span className="font-mono-tabular text-[10px] text-slate-400">PNG · JPG · WEBP</span>
          </div>

          {!isAuthenticated && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#FAF9F6] px-3 py-2 text-[11px] text-slate-600">
              <span className="truncate">Guardado local · Iniciá sesión para nube</span>
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 shrink-0 cursor-pointer"
              >
                Ingresar
              </button>
            </div>
          )}

          <div
            onDragOver={(e: DragEvent<HTMLDivElement>) => {
              e.preventDefault();
              setIsGalleryDragOver(true);
            }}
            onDragLeave={() => setIsGalleryDragOver(false)}
            onDrop={(e: DragEvent<HTMLDivElement>) => {
              e.preventDefault();
              setIsGalleryDragOver(false);
              void handleGalleryFiles(Array.from(e.dataTransfer.files || []));
            }}
            onClick={() => galleryFileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') galleryFileInputRef.current?.click();
            }}
            className={`rounded-xl border border-dashed p-3.5 text-center transition-colors cursor-pointer ${
              isGalleryDragOver
                ? 'border-violet-600 bg-violet-50'
                : 'border-slate-300 bg-[#FAF9F6] hover:border-slate-400 hover:bg-slate-100/70'
            }`}
          >
            {isValidatingGalleryFiles ? (
              <Loader2 className="mx-auto h-4 w-4 animate-spin text-violet-600" />
            ) : (
              <Upload className="mx-auto h-4 w-4 text-violet-600" />
            )}
            <div className="mt-1 text-[11px] font-medium text-slate-900">
              {isValidatingGalleryFiles ? 'Validando...' : 'Importar desde tu dispositivo'}
            </div>
          </div>

          <input
            ref={galleryFileInputRef}
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              void handleGalleryFiles(Array.from(e.target.files || []));
              e.target.value = '';
            }}
          />

          {stagedGalleryFiles.length > 0 && (
            <div className="rounded-xl border border-violet-300 bg-violet-50/60 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-950">
                <span>Vista previa ({stagedGalleryFiles.length})</span>
                <button
                  type="button"
                  disabled={isUploadingGallery}
                  onClick={clearStagedGalleryFiles}
                  className="text-[10px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {stagedGalleryFiles.map((item) => (
                  <div
                    key={item.previewUrl}
                    className="flex items-center gap-2 rounded-lg border border-violet-200 bg-white p-1.5"
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="h-8 w-8 rounded object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[10px] font-semibold text-slate-900">
                        {item.file.name}
                      </div>
                      <div className="font-mono-tabular text-[9px] text-slate-500">
                        {item.width}×{item.height} · {formatBytes(item.file.size)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <select
                aria-label="Destino tras importar"
                value={stagedGalleryTarget}
                onChange={(e) =>
                  setStagedGalleryTarget(
                    e.target.value as 'gallery' | EnvironmentSurfaceTarget,
                  )
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
              >
                <option value="gallery">Guardar en Galería</option>
                <option value="platform">Aplicar en Plataforma</option>
                <option value="floor">Aplicar en Piso</option>
                <option value="wall">Aplicar en Pared</option>
                <option value="scene">Aplicar en Escenario</option>
              </select>
              <button
                type="button"
                disabled={isUploadingGallery}
                onClick={() => void confirmStagedGalleryUpload()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
              >
                {isUploadingGallery ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Confirmar ({stagedGalleryFiles.length})
              </button>
            </div>
          )}

          {isUploadingGallery && (
            <div className="rounded-lg border border-violet-200 bg-violet-50 p-2 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-violet-900">
                <span>Cargando imagen...</span>
                <span className="font-mono-tabular">{galleryUploadPercent}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-violet-200">
                <div
                  className="h-full bg-violet-600 transition-all"
                  style={{ width: `${Math.max(8, galleryUploadPercent)}%` }}
                />
              </div>
            </div>
          )}

          {galleryUploadNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{galleryUploadNotice}</span>
            </div>
          )}

          {(galleryFileError || galleryError) && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{galleryFileError || galleryError}</span>
            </div>
          )}

          {galleryImages.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-[11px] text-slate-400">
              Sin imágenes importadas.
            </div>
          ) : (
            <div className="space-y-2">
              {galleryImages.map((img) => {
                const activeSurfaces = getActiveSurfacesForImage(img);
                const awaitingConfirm = pendingDeleteImageId === img.id;

                return (
                  <div
                    key={img.id}
                    className="rounded-xl border border-slate-200 bg-white p-2 space-y-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <img
                        src={getRenderableImageUrl(img.downloadUrl)}
                        alt={img.fileName}
                        className="h-12 w-12 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-slate-950 truncate">
                          {img.fileName}
                        </div>
                        <div className="font-mono-tabular text-[10px] text-slate-400">
                          {img.width}×{img.height} · {formatBytes(img.sizeBytes)}
                        </div>
                        {activeSurfaces.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {activeSurfaces.map((u) => (
                              <span
                                key={u}
                                className="rounded bg-violet-50 px-1.5 py-0.5 text-[9px] font-semibold text-violet-800"
                              >
                                {USAGE_LABELS[u]}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={deletingImageId === img.id}
                        onClick={() => void handleRequestDeleteGalleryImage(img)}
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 shrink-0 cursor-pointer"
                        title="Eliminar imagen"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {awaitingConfirm && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 p-2 space-y-1.5 text-[10px] text-rose-900">
                        <div>
                          Activa en{' '}
                          <strong>
                            {activeSurfaces.map((s) => USAGE_LABELS[s]).join(', ')}
                          </strong>
                          . ¿Eliminar?
                        </div>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPendingDeleteImageId(null)}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRequestDeleteGalleryImage(img)}
                            className="rounded bg-rose-600 px-2 py-0.5 font-semibold text-white cursor-pointer"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          { target: 'platform' as const, label: 'Plataf.' },
                          { target: 'floor' as const, label: 'Piso' },
                          { target: 'wall' as const, label: 'Pared' },
                          { target: 'scene' as const, label: 'Escena' },
                        ] as const
                      ).map((btn) => (
                        <button
                          key={btn.target}
                          type="button"
                          onClick={() => {
                            void onAssignGalleryImage(img, btn.target)
                              .then(() => {
                                if (btn.target === 'floor') setActiveTab('floor');
                                if (btn.target === 'wall') setActiveTab('wall');
                                if (btn.target === 'scene') setActiveTab('scenes');
                              })
                              .catch(() => {});
                          }}
                          className={`rounded-md border px-1 py-1 text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                            activeSurfaces.includes(btn.target)
                              ? 'border-violet-600 bg-violet-50 text-violet-950'
                              : 'border-slate-200 bg-[#FAF9F6] text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==========================================
          TAB 5: BUSCADOR WEB (Clean Thumbnail Grid)
         ========================================== */}
      {activeTab === 'web' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-violet-600" />
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Búsqueda web
              </h3>
              <InfoTooltip
                text="Buscá texturas reales o escenarios arquitectónicos libres para aplicarlos directo al visor."
                align="left"
              />
            </div>
            <span className="font-mono-tabular text-[10px] text-slate-400">CC0 / Libre</span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setHasAutoSearchedWeb(true);
              void runWebSearch(webQuery || 'floor marble wood interior', webKind);
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={webQuery}
                onChange={(e) => setWebQuery(e.target.value)}
                placeholder="Madera, mármol, estudio..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-[11px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>
            <button
              type="submit"
              disabled={isSearchingWeb}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50 shrink-0 cursor-pointer"
            >
              {isSearchingWeb ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Buscar'}
            </button>
          </form>

          {/* Category Filter Pills */}
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5">
            {(
              [
                { id: 'all', label: 'Todo' },
                { id: 'textures', label: 'Texturas' },
                { id: 'backgrounds', label: 'Fondos' },
              ] as Array<{ id: WebAssetSearchKind; label: string }>
            ).map((opt) => {
              const active = webKind === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setWebKind(opt.id);
                    setHasAutoSearchedWeb(true);
                    void runWebSearch(
                      webQuery ||
                        (opt.id === 'backgrounds'
                          ? 'modern architecture studio interior'
                          : 'floor texture'),
                      opt.id,
                    );
                  }}
                  className={`rounded-md px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                    active ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-1">
            {WEB_SEARCH_QUICK_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => {
                  setWebQuery(chip.query);
                  setWebKind(chip.kind);
                  setHasAutoSearchedWeb(true);
                  void runWebSearch(chip.query, chip.kind);
                }}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-violet-400 hover:bg-violet-50 hover:text-violet-900 transition-colors cursor-pointer"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {importingWebKey && (
            <div className="flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[11px] font-medium text-violet-900">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>Aplicando en visor 3D...</span>
            </div>
          )}

          {webImportNotice && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{webImportNotice}</span>
              </span>
              {lastAppliedWebTarget &&
                canRestoreSurface?.[lastAppliedWebTarget] &&
                onRestorePreviousSurface && (
                  <button
                    type="button"
                    onClick={() => onRestorePreviousSurface(lastAppliedWebTarget)}
                    className="shrink-0 text-[10px] font-semibold underline hover:text-emerald-950 cursor-pointer"
                  >
                    Deshacer
                  </button>
                )}
            </div>
          )}

          {webSearchError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{webSearchError}</span>
            </div>
          )}

          {previewWebItem && (
            <div className="rounded-xl border border-violet-300 bg-violet-50/50 p-2.5 space-y-2 forma-reveal">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-950 truncate">
                    {previewWebItem.title}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {previewWebItem.source}
                    {previewWebItem.license ? ` · ${previewWebItem.license}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewWebItem(null)}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
              <div className="overflow-hidden rounded-lg border border-violet-200 bg-slate-100">
                <img
                  src={getRenderableImageUrl(previewWebItem.imageUrl)}
                  onError={(e) => {
                    const el = e.currentTarget;
                    if (!el.dataset.fallbackTried) {
                      el.dataset.fallbackTried = '1';
                      el.src = getWebAssetProxyUrl(previewWebItem.thumbUrl);
                    }
                  }}
                  alt={previewWebItem.title}
                  className="h-32 w-full object-cover"
                />
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    { target: 'platform' as const, label: 'Plataf.' },
                    { target: 'floor' as const, label: 'Piso' },
                    { target: 'wall' as const, label: 'Pared' },
                    { target: 'scene' as const, label: 'Fondo' },
                  ] as const
                ).map((action) => (
                  <button
                    key={action.target}
                    type="button"
                    disabled={Boolean(importingWebKey)}
                    onClick={() => void handleImportWebResult(previewWebItem, action.target)}
                    className="rounded-lg bg-violet-600 px-1 py-1 text-[10px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                  >
                    {action.label}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={Boolean(importingWebKey)}
                  onClick={() => void handleImportWebResult(previewWebItem)}
                  className="rounded-lg border border-violet-300 bg-white px-1 py-1 text-[10px] font-semibold text-violet-900 hover:bg-violet-100 disabled:opacity-50 cursor-pointer"
                >
                  + Gal
                </button>
              </div>
            </div>
          )}

          {isSearchingWeb ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-[#FAF9F6] py-8 text-center">
              <Loader2 className="h-5 w-5 animate-spin text-violet-600" />
              <div className="mt-2 text-[11px] font-medium text-slate-600">
                Buscando en la web...
              </div>
            </div>
          ) : webResults.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-center text-[11px] text-slate-400">
              Sin resultados para esta búsqueda.
            </div>
          ) : (
            <div className="space-y-2">
              {webResults.map((item) => {
                const isImportingAny = importingWebKey?.startsWith(`${item.id}:`) ?? false;
                return (
                  <div
                    key={item.id}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2 space-y-2"
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => setPreviewWebItem(item)}
                        title="Previsualizar imagen"
                        className="relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 cursor-pointer group"
                      >
                        <img
                          src={getRenderableImageUrl(item.thumbUrl)}
                          onError={(e) => {
                            const el = e.currentTarget;
                            if (!el.dataset.fallbackStep) {
                              el.dataset.fallbackStep = '1';
                              const nextUrl = getWebAssetProxyUrl(item.imageUrl);
                              if (nextUrl && el.src !== nextUrl) {
                                el.src = nextUrl;
                              }
                            }
                          }}
                          alt={item.title}
                          loading="lazy"
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-1">
                          <div
                            className="text-[11px] font-semibold text-slate-950 truncate"
                            title={item.title}
                          >
                            {item.title}
                          </div>
                          <button
                            type="button"
                            onClick={() => setPreviewWebItem(item)}
                            className="shrink-0 text-[10px] font-medium text-violet-700 hover:underline cursor-pointer"
                          >
                            Ver
                          </button>
                        </div>
                        <div className="font-mono-tabular text-[10px] text-slate-400 truncate">
                          {item.source}
                          {item.license ? ` · ${item.license}` : ''}
                          {item.width && item.height ? ` · ${item.width}×${item.height}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-5 gap-1">
                      {(
                        [
                          { target: 'platform' as const, label: 'Plataf.' },
                          { target: 'floor' as const, label: 'Piso' },
                          { target: 'wall' as const, label: 'Pared' },
                          { target: 'scene' as const, label: 'Fondo' },
                        ] as const
                      ).map((action) => {
                        const busy = importingWebKey === `${item.id}:${action.target}`;
                        return (
                          <button
                            key={action.target}
                            type="button"
                            disabled={isImportingAny}
                            onClick={() => void handleImportWebResult(item, action.target)}
                            className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-[#FAF9F6] px-1 py-1 text-[10px] font-medium text-slate-800 hover:border-violet-500 hover:bg-violet-50 hover:text-violet-950 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                          >
                            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : action.label}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        disabled={isImportingAny}
                        onClick={() => void handleImportWebResult(item)}
                        title="Guardar en Mi Galería"
                        className="inline-flex items-center justify-center rounded-md border border-violet-200 bg-violet-50/70 px-1 py-1 text-[10px] font-semibold text-violet-900 hover:bg-violet-100 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        {importingWebKey === `${item.id}:gallery` ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          '+ Gal'
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
