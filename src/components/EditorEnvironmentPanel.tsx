import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  BrickWall,
  Camera,
  Check,
  Eye,
  EyeOff,
  FolderHeart,
  Globe,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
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
  getWallMaterialById,
} from '../lib/environmentLibrary';
import {
  FLOOR_CATEGORY_LABELS,
  FLOOR_COLOR_PRESETS,
  FLOOR_MATERIALS,
  POPULATED_FLOOR_CATEGORIES,
  getFloorMaterialById,
  hexToRgb,
  normalizeHexColor,
  parseRgbChannel,
  rgbToHex,
  validateCustomFloorImageFile,
} from '../lib/floorMaterials';
import { formatBytes } from '../lib/modelLoader';
import {
  WEB_SEARCH_QUICK_CHIPS,
  fetchWebAssetAsFile,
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
  type FloorMode,
  type FloorSettings,
  type FloorTextureFit,
  type PersonalGalleryImage,
  type PlatformSettings,
  type SceneBackdropSettings,
  type SceneCategory,
  type SceneImageFit,
  type WallMaterialCategory,
  type WallMode,
  type WallSettings,
} from '../types/model3d';

export type EnvironmentStudioTab = 'floor' | 'wall' | 'scenes' | 'gallery' | 'web';

interface EditorEnvironmentPanelProps {
  floorSettings: FloorSettings;
  platformSettings?: PlatformSettings;
  wallSettings: WallSettings;
  sceneBackdropSettings: SceneBackdropSettings;
  controlledTab?: EnvironmentStudioTab;
  onTabChange?: (tab: EnvironmentStudioTab) => void;
  galleryImages: PersonalGalleryImage[];
  savedPresets: EnvironmentCombinationPreset[];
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
  onWallChange: (next: WallSettings) => void;
  onSceneBackdropChange: (next: SceneBackdropSettings) => void;
  onResetAllEnvironment: () => void;
  onSelectCustomFloorFile: (file: File) => void;
  onRemoveCustomFloor: () => void;
  onUploadGalleryFiles: (files: File[], initialTarget?: EnvironmentSurfaceTarget) => Promise<void>;
  onAssignGalleryImage: (image: PersonalGalleryImage, target: EnvironmentSurfaceTarget) => Promise<void>;
  onDeleteGalleryImage: (image: PersonalGalleryImage) => Promise<void>;
  onApplyPreset: (preset: EnvironmentCombinationPreset) => void;
  onSavePreset: (name: string) => Promise<void>;
  onDeletePreset: (presetId: string) => Promise<void>;
  onSignIn: () => Promise<void>;
}

const STUDIO_TABS: Array<{ id: EnvironmentStudioTab; label: string }> = [
  { id: 'floor', label: 'FLOOR' },
  { id: 'wall', label: 'WALL' },
  { id: 'scenes', label: 'SCENES' },
  { id: 'gallery', label: 'GALERÍA' },
  { id: 'web', label: 'WEB' },
];

const SURFACE_MODES: Array<{ id: FloorMode & WallMode; label: string }> = [
  { id: 'solid', label: 'Color sólido' },
  { id: 'material', label: 'Materiales' },
  { id: 'custom', label: 'Textura propia' },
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

export default function EditorEnvironmentPanel({
  floorSettings,
  platformSettings,
  wallSettings,
  sceneBackdropSettings,
  controlledTab,
  onTabChange,
  galleryImages,
  savedPresets,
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
  const [floorHexDraft, setFloorHexDraft] = useState(floorSettings.color.toUpperCase());
  const [floorHexError, setFloorHexError] = useState<string | null>(null);
  const initialFloorRgb = hexToRgb(floorSettings.color) ?? { r: 229, g: 231, b: 235 };
  const [floorRgbDraft, setFloorRgbDraft] = useState({
    r: String(initialFloorRgb.r),
    g: String(initialFloorRgb.g),
    b: String(initialFloorRgb.b),
  });
  const [floorRgbError, setFloorRgbError] = useState<string | null>(null);

  // Wall state
  const wallFileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedWallCategory, setSelectedWallCategory] = useState<'All' | WallMaterialCategory>(
    'All',
  );
  const [wallFileError, setWallFileError] = useState<string | null>(null);
  const [wallHexDraft, setWallHexDraft] = useState(wallSettings.color.toUpperCase());
  const [wallHexError, setWallHexError] = useState<string | null>(null);
  const initialWallRgb = hexToRgb(wallSettings.color) ?? { r: 250, g: 246, b: 240 };
  const [wallRgbDraft, setWallRgbDraft] = useState({
    r: String(initialWallRgb.r),
    g: String(initialWallRgb.g),
    b: String(initialWallRgb.b),
  });
  const [wallRgbError, setWallRgbError] = useState<string | null>(null);

  // Scenes state
  const [selectedSceneCategory, setSelectedSceneCategory] = useState<SceneCategory>('All');

  // Gallery state
  const galleryFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isGalleryDragOver, setIsGalleryDragOver] = useState(false);
  const [galleryFileError, setGalleryFileError] = useState<string | null>(null);
  const [pendingDeleteImageId, setPendingDeleteImageId] = useState<string | null>(null);
  const [deletingImageId, setDeletingImageId] = useState<string | null>(null);

  // Presets UI state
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
  const [hasAutoSearchedWeb, setHasAutoSearchedWeb] = useState(false);
  const webSearchAbortRef = useRef<AbortController | null>(null);

  const runWebSearch = async (queryText: string, kindFilter: WebAssetSearchKind) => {
    webSearchAbortRef.current?.abort();
    const controller = new AbortController();
    webSearchAbortRef.current = controller;
    setIsSearchingWeb(true);
    setWebSearchError(null);
    setWebImportNotice(null);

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

    try {
      const file = await fetchWebAssetAsFile(item);
      await onUploadGalleryFiles([file], target);
      if (target) {
        setWebImportNotice(`"${item.title}" aplicada en ${USAGE_LABELS[target]} y guardada en Galería.`);
      } else {
        setWebImportNotice(`"${item.title}" guardada en Mi Galería.`);
      }
    } catch (err) {
      setWebSearchError(
        err instanceof Error ? err.message : 'No se pudo importar la imagen seleccionada.',
      );
    } finally {
      setImportingWebKey(null);
    }
  };

  // Sync Floor HEX & RGB
  useEffect(() => {
    setFloorHexDraft(floorSettings.color.toUpperCase());
    setFloorHexError(null);
    const parsed = hexToRgb(floorSettings.color);
    if (parsed) {
      setFloorRgbDraft({
        r: String(parsed.r),
        g: String(parsed.g),
        b: String(parsed.b),
      });
      setFloorRgbError(null);
    }
  }, [floorSettings.color]);

  // Sync Wall HEX & RGB
  useEffect(() => {
    setWallHexDraft(wallSettings.color.toUpperCase());
    setWallHexError(null);
    const parsed = hexToRgb(wallSettings.color);
    if (parsed) {
      setWallRgbDraft({
        r: String(parsed.r),
        g: String(parsed.g),
        b: String(parsed.b),
      });
      setWallRgbError(null);
    }
  }, [wallSettings.color]);

  // Floor color handlers
  const applyFloorHex = (hex: string) => {
    onFloorChange({
      ...floorSettings,
      visible: true,
      mode: 'solid',
      color: hex.toLowerCase(),
    });
  };

  const handleFloorHexInput = (raw: string) => {
    setFloorHexDraft(raw);
    const norm = normalizeHexColor(raw);
    if (!norm) {
      setFloorHexError('Ingresá un código HEX válido de 6 dígitos (ej. #E5E7EB).');
      return;
    }
    setFloorHexError(null);
    applyFloorHex(norm);
  };

  const handleFloorRgbInput = (channel: 'r' | 'g' | 'b', raw: string) => {
    const next = { ...floorRgbDraft, [channel]: raw };
    setFloorRgbDraft(next);
    const r = parseRgbChannel(next.r);
    const g = parseRgbChannel(next.g);
    const b = parseRgbChannel(next.b);
    if (r === null || g === null || b === null) {
      setFloorRgbError('Cada canal RGB debe ser un entero entre 0 y 255.');
      return;
    }
    setFloorRgbError(null);
    applyFloorHex(rgbToHex(r, g, b));
  };

  // Wall color handlers
  const applyWallHex = (hex: string) => {
    onWallChange({
      ...wallSettings,
      visible: true,
      mode: 'solid',
      color: hex.toLowerCase(),
    });
  };

  const handleWallHexInput = (raw: string) => {
    setWallHexDraft(raw);
    const norm = normalizeHexColor(raw);
    if (!norm) {
      setWallHexError('Ingresá un código HEX válido de 6 dígitos (ej. #FAF6F0).');
      return;
    }
    setWallHexError(null);
    applyWallHex(norm);
  };

  const handleWallRgbInput = (channel: 'r' | 'g' | 'b', raw: string) => {
    const next = { ...wallRgbDraft, [channel]: raw };
    setWallRgbDraft(next);
    const r = parseRgbChannel(next.r);
    const g = parseRgbChannel(next.g);
    const b = parseRgbChannel(next.b);
    if (r === null || g === null || b === null) {
      setWallRgbError('Cada canal RGB debe ser un entero entre 0 y 255.');
      return;
    }
    setWallRgbError(null);
    applyWallHex(rgbToHex(r, g, b));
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

  const handleFloorFiles = (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const err = validateCustomFloorImageFile(file);
    if (err) {
      setFloorFileError(err);
      return;
    }
    setFloorFileError(null);
    onSelectCustomFloorFile(file);
  };

  const handleWallFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const err = validateCustomFloorImageFile(file);
    if (err) {
      setWallFileError(err);
      return;
    }
    setWallFileError(null);
    await onUploadGalleryFiles([file], 'wall');
  };

  const handleGalleryFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const valid: File[] = [];
    for (const file of files) {
      const err = validateCustomFloorImageFile(file);
      if (err) {
        setGalleryFileError(err);
        return;
      }
      valid.push(file);
    }
    setGalleryFileError(null);
    await onUploadGalleryFiles(valid);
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

  const activeFloorMaterial = getFloorMaterialById(floorSettings.materialId);
  const activeWallMaterial = getWallMaterialById(wallSettings.materialId);

  const showFloorUvControls =
    floorSettings.visible &&
    (floorSettings.mode === 'material' ||
      (floorSettings.mode === 'custom' && Boolean(floorSettings.customTextureUrl)));

  const showWallUvControls =
    wallSettings.visible &&
    (wallSettings.mode === 'material' ||
      (wallSettings.mode === 'custom' && Boolean(wallSettings.customTextureUrl)));

  const hasSceneImage = Boolean(sceneBackdropSettings.customImageUrl || sceneBackdropSettings.sceneId);

  return (
    <div className="space-y-4 text-xs text-slate-800">
      {/* Studio Header + Quick Surface Layer Controls */}
      <section className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-violet-700">
              Environment Studio
            </div>
            <h2 className="font-display text-sm font-semibold text-slate-950">
              Piso, pared y escenario
            </h2>
          </div>

          <button
            type="button"
            onClick={onResetAllEnvironment}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-950 cursor-pointer"
            title="Restablecer entorno completo"
          >
            <RotateCcw className="h-3 w-3" />
            Restablecer
          </button>
        </div>

        {/* Quick Composition Visibility Toggles */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onFloorChange({ ...floorSettings, visible: !floorSettings.visible })}
            className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
              floorSettings.visible
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {floorSettings.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>Piso</span>
          </button>

          <button
            type="button"
            onClick={() => onWallChange({ ...wallSettings, visible: !wallSettings.visible })}
            className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
              wallSettings.visible
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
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
            className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              sceneBackdropSettings.visible && hasSceneImage
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
            title={
              hasSceneImage
                ? 'Mostrar u ocultar escenario fotográfico'
                : 'Importá o elegí un escenario en SCENES / MY GALLERY'
            }
          >
            {sceneBackdropSettings.visible && hasSceneImage ? (
              <Eye className="h-3 w-3" />
            ) : (
              <EyeOff className="h-3 w-3" />
            )}
            <span>Escena</span>
          </button>
        </div>

        {/* Combination Presets Bar */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-800">
              Combinaciones rápidas
            </span>
            <button
              type="button"
              onClick={() => setPresetFormOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 hover:text-violet-900 cursor-pointer"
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
                placeholder="Nombre de combinación..."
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

          <div className="grid grid-cols-2 gap-1.5">
            {BUILTIN_ENVIRONMENT_COMBINATIONS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-left hover:border-violet-400 hover:bg-violet-50/40 transition-colors cursor-pointer"
                title={preset.description}
              >
                <div className="text-[11px] font-medium text-slate-900 truncate">
                  {preset.name}
                </div>
              </button>
            ))}

            {savedPresets.map((preset) => (
              <div
                key={preset.id}
                className="flex items-center justify-between gap-1 rounded-lg border border-violet-200 bg-violet-50/50 px-2 py-1.5"
              >
                <button
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className="min-w-0 flex-1 text-left text-[11px] font-medium text-violet-950 truncate cursor-pointer"
                >
                  {preset.name}
                </button>
                <button
                  type="button"
                  onClick={() => void onDeletePreset(preset.id)}
                  className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                  title="Eliminar combinación guardada"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* 5-Tab Environment Navigation */}
        <div
          role="tablist"
          aria-label="Secciones de Environment Studio"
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
                className={`border-b-2 px-1 py-2 text-[10px] font-semibold tracking-wide transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-violet-600 text-violet-950'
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
          TAB 1: FLOOR (Phase 1 Preserved + Gallery Link)
         ========================================== */}
      {activeTab === 'floor' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-900">
              Piso horizontal 3D (Floor)
            </span>
            <button
              type="button"
              onClick={() => onFloorChange(DEFAULT_FLOOR_SETTINGS)}
              className="text-[11px] text-slate-500 hover:text-slate-950 cursor-pointer"
            >
              Restablecer piso
            </button>
          </div>

          {!floorSettings.visible && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 leading-relaxed">
              El piso físico está oculto. Se conserva el receptor invisible de sombras. Activá{' '}
              <strong className="text-slate-900">Piso</strong> arriba o elegí una opción abajo para
              mostrarlo.
            </div>
          )}

          {/* Mode Switch */}
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {SURFACE_MODES.map((tab) => {
              const active = floorSettings.mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onFloorChange({ ...floorSettings, visible: true, mode: tab.id })}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {floorSettings.mode === 'solid' && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-slate-950">
                <Palette className="h-3.5 w-3.5 text-violet-600" />
                <span>Paleta de colores del piso</span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {FLOOR_COLOR_PRESETS.map((preset) => {
                  const active = floorSettings.color.toLowerCase() === preset.hex;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyFloorHex(preset.hex)}
                      className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-violet-600 bg-violet-50 text-violet-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="h-5 w-full rounded border border-slate-300/80"
                        style={{ backgroundColor: preset.hex }}
                      />
                      <span className="truncate w-full text-center">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-700">Selector y HEX</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Selector visual de color del piso"
                      value={floorSettings.color}
                      onChange={(e) => applyFloorHex(e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                    />
                    <input
                      type="text"
                      aria-label="Código hexadecimal del piso"
                      value={floorHexDraft}
                      onChange={(e) => handleFloorHexInput(e.target.value)}
                      maxLength={7}
                      placeholder="#E5E7EB"
                      className={`w-24 rounded-md border bg-white px-2 py-1 font-mono-tabular text-[11px] font-medium focus:outline-none focus:ring-2 ${
                        floorHexError
                          ? 'border-rose-400 text-rose-700 focus:ring-rose-500'
                          : 'border-slate-200 text-slate-900 focus:ring-violet-600'
                      }`}
                    />
                  </div>
                </div>
                {floorHexError && <p className="text-[11px] text-rose-600">{floorHexError}</p>}

                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/80">
                  {(['r', 'g', 'b'] as const).map((ch) => (
                    <label key={ch} className="block space-y-1">
                      <span className="block text-[10px] font-medium text-slate-500 uppercase">
                        {ch} (0–255)
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={255}
                        value={floorRgbDraft[ch]}
                        onChange={(e) => handleFloorRgbInput(ch, e.target.value)}
                        className={`w-full rounded-md border bg-white px-2 py-1 font-mono-tabular text-[11px] focus:outline-none focus:ring-2 ${
                          floorRgbError
                            ? 'border-rose-400 text-rose-700 focus:ring-rose-500'
                            : 'border-slate-200 text-slate-900 focus:ring-violet-600'
                        }`}
                      />
                    </label>
                  ))}
                </div>
                {floorRgbError && <p className="text-[11px] text-rose-600">{floorRgbError}</p>}
              </div>
            </section>
          )}

          {floorSettings.mode === 'material' && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-slate-950">
                  <Layers className="h-3.5 w-3.5 text-violet-600" />
                  <span>Materiales de piso</span>
                </div>
                <span className="font-mono-tabular text-[10px] text-slate-500">
                  {FLOOR_MATERIALS.length} texturas
                </span>
              </div>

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
                  const isSelected = floorSettings.materialId === mat.id;
                  return (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => handleSelectFloorMaterial(mat.id)}
                      className={`group overflow-hidden rounded-xl border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-violet-600 bg-violet-50/50 ring-1 ring-violet-600'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="relative aspect-square w-full overflow-hidden bg-slate-100">
                        <img
                          src={mat.texturePath}
                          alt={mat.name}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="lazy"
                        />
                        {isSelected && (
                          <div className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-md bg-violet-600 text-white shadow-xs">
                            <Check className="h-3 w-3" />
                          </div>
                        )}
                      </div>
                      <div className="p-2">
                        <div className="text-[11px] font-semibold text-slate-950 truncate">
                          {mat.name}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {FLOOR_CATEGORY_LABELS[mat.category]}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeFloorMaterial && (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  <strong className="text-slate-800">{activeFloorMaterial.name}:</strong>{' '}
                  {activeFloorMaterial.description}.
                </p>
              )}
            </section>
          )}

          {floorSettings.mode === 'custom' && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-slate-950">
                  <ImagePlus className="h-3.5 w-3.5 text-violet-600" />
                  <span>Textura propia del piso</span>
                </div>
                <span className="font-mono-tabular text-[10px] text-slate-500">
                  PNG · JPG · WEBP
                </span>
              </div>

              <div
                onDragOver={(e: DragEvent<HTMLDivElement>) => {
                  e.preventDefault();
                  setIsFloorDragOver(true);
                }}
                onDragLeave={() => setIsFloorDragOver(false)}
                onDrop={(e: DragEvent<HTMLDivElement>) => {
                  e.preventDefault();
                  setIsFloorDragOver(false);
                  handleFloorFiles(Array.from(e.dataTransfer.files || []));
                }}
                onClick={() => floorFileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') floorFileInputRef.current?.click();
                }}
                className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors cursor-pointer ${
                  isFloorDragOver
                    ? 'border-violet-600 bg-violet-50'
                    : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-100/70'
                }`}
              >
                <Upload className="mx-auto h-5 w-5 text-violet-600" />
                <div className="mt-1.5 text-[11px] font-semibold text-slate-900">
                  Arrastrá tu textura o hacé clic para elegir
                </div>
                <div className="mt-0.5 text-[10px] text-slate-500">
                  PNG, JPG, JPEG, WEBP (máx. 25 MB)
                </div>
              </div>

              <input
                ref={floorFileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleFloorFiles(Array.from(e.target.files || []));
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => {
                  setWebKind('textures');
                  setActiveTab('web');
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50/70 px-3 py-1.5 text-[11px] font-medium text-violet-900 hover:bg-violet-100 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5 text-violet-600" />
                Buscar texturas de pisos en la web
              </button>

              {galleryImages.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    O reutilizá desde MY GALLERY
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {galleryImages.slice(0, 6).map((img) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => void onAssignGalleryImage(img, 'floor')}
                        className="group overflow-hidden rounded-lg border border-slate-200 bg-white text-left hover:border-violet-500 cursor-pointer"
                      >
                        <img
                          src={img.downloadUrl}
                          alt={img.fileName}
                          className="h-12 w-full object-cover"
                        />
                        <div className="px-1.5 py-1 text-[9px] text-slate-700 truncate">
                          {img.fileName}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {isUploadingCustomFloor && (
                <div className="rounded-lg border border-violet-200 bg-violet-50 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-violet-900">
                    <span>Subiendo textura a Firebase Storage...</span>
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

              {floorFileError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-700">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{floorFileError}</span>
                </div>
              )}

              {floorTextureError && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{floorTextureError}</span>
                </div>
              )}

              {floorSettings.customTextureUrl && (
                <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2.5">
                  <div className="flex items-center gap-3">
                    <img
                      src={floorSettings.customTextureUrl}
                      alt={floorSettings.customTextureName || 'Piso personalizado'}
                      className="h-12 w-12 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-slate-900 truncate">
                        {floorSettings.customTextureName || 'Textura personalizada'}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {/^https?:\/\//i.test(floorSettings.customTextureUrl)
                          ? 'Almacenada en Firebase Storage'
                          : 'Vista previa local en el visor'}
                      </div>
                    </div>
                  </div>

                  {hasPendingLocalCustomFloor && !isAuthenticated && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 p-2 text-[10px] text-slate-600">
                      <span>Iniciá sesión para guardar esta imagen al publicar.</span>
                      <button
                        type="button"
                        onClick={() => void onSignIn()}
                        className="rounded bg-slate-950 px-2 py-1 font-medium text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                      >
                        Ingresar
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => floorFileInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Reemplazar
                    </button>
                    <button
                      type="button"
                      onClick={onRemoveCustomFloor}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Quitar
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {showFloorUvControls && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-slate-950">
                  <Sliders className="h-3.5 w-3.5 text-violet-600" />
                  <span>Escala y repetición UV del piso</span>
                </div>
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
                  className="text-[11px] text-slate-500 hover:text-slate-950 cursor-pointer"
                >
                  Restablecer UV
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {FIT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onFloorChange({ ...floorSettings, textureFit: opt.id })}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      floorSettings.textureFit === opt.id
                        ? 'border-violet-600 bg-violet-50 text-violet-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-24 text-[11px] text-slate-600">Escala textura</span>
                  <input
                    type="range"
                    min={0.2}
                    max={4}
                    step={0.05}
                    value={floorSettings.textureScale}
                    onChange={(e) =>
                      onFloorChange({ ...floorSettings, textureScale: parseFloat(e.target.value) })
                    }
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px] font-semibold">
                    {floorSettings.textureScale.toFixed(2)}×
                  </span>
                </div>

                {floorSettings.textureFit === 'repeat' && (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="w-24 text-[11px] text-slate-600">Repetición X</span>
                      <input
                        type="range"
                        min={1}
                        max={24}
                        step={0.5}
                        value={floorSettings.repeatX}
                        onChange={(e) =>
                          onFloorChange({ ...floorSettings, repeatX: parseFloat(e.target.value) })
                        }
                        className="flex-1 accent-violet-600 cursor-pointer"
                      />
                      <span className="w-10 text-right font-mono-tabular text-[11px]">
                        {floorSettings.repeatX.toFixed(1)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="w-24 text-[11px] text-slate-600">Repetición Y</span>
                      <input
                        type="range"
                        min={1}
                        max={24}
                        step={0.5}
                        value={floorSettings.repeatY}
                        onChange={(e) =>
                          onFloorChange({ ...floorSettings, repeatY: parseFloat(e.target.value) })
                        }
                        className="flex-1 accent-violet-600 cursor-pointer"
                      />
                      <span className="w-10 text-right font-mono-tabular text-[11px]">
                        {floorSettings.repeatY.toFixed(1)}
                      </span>
                    </div>
                  </>
                )}

                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="w-24 text-[11px] text-slate-600">Rotación</span>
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
                      className="flex-1 accent-violet-600 cursor-pointer"
                    />
                    <span className="w-10 text-right font-mono-tabular text-[11px]">
                      {floorSettings.rotationDeg}°
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-1">
                    {[0, 90, 180, 270].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => onFloorChange({ ...floorSettings, rotationDeg: deg })}
                        className={`rounded border py-0.5 text-[10px] font-mono-tabular cursor-pointer ${
                          floorSettings.rotationDeg === deg
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {floorSettings.visible && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-slate-950">
                <Sparkles className="h-3.5 w-3.5 text-violet-600" />
                <span>Propiedades físicas del piso</span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-24 text-[11px] text-slate-600">Rugosidad</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.02}
                    value={floorSettings.roughness}
                    onChange={(e) =>
                      onFloorChange({ ...floorSettings, roughness: parseFloat(e.target.value) })
                    }
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px]">
                    {floorSettings.roughness.toFixed(2)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-24 text-[11px] text-slate-600">Metalicidad</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={floorSettings.metalness}
                    onChange={(e) =>
                      onFloorChange({ ...floorSettings, metalness: parseFloat(e.target.value) })
                    }
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px]">
                    {floorSettings.metalness.toFixed(2)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-24 text-[11px] text-slate-600">Intensidad brillo</span>
                  <input
                    type="range"
                    min={0}
                    max={1.8}
                    step={0.05}
                    value={floorSettings.reflectivity}
                    onChange={(e) =>
                      onFloorChange({ ...floorSettings, reflectivity: parseFloat(e.target.value) })
                    }
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px]">
                    {floorSettings.reflectivity.toFixed(2)}
                  </span>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ==========================================
          TAB 2: WALL (Vertical Architectural Surface)
         ========================================== */}
      {activeTab === 'wall' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-900">
              <BrickWall className="h-3.5 w-3.5 text-violet-600" />
              <span>Pared vertical de estudio (Wall)</span>
            </div>
            <button
              type="button"
              onClick={() => onWallChange(DEFAULT_WALL_SETTINGS)}
              className="text-[11px] text-slate-500 hover:text-slate-950 cursor-pointer"
            >
              Restablecer pared
            </button>
          </div>

          {!wallSettings.visible && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 leading-relaxed">
              La pared de fondo está desactivada. Elegí cualquier color, material o activá{' '}
              <strong className="text-slate-900">Pared</strong> arriba para proyectarla detrás del
              modelo sin bloquear la órbita 360°.
            </div>
          )}

          {/* Mode Switch */}
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {SURFACE_MODES.map((tab) => {
              const active = wallSettings.mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onWallChange({ ...wallSettings, visible: true, mode: tab.id })}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* WALL MODE 1: SOLID COLOR (13 Required Swatches) */}
          {wallSettings.mode === 'solid' && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-slate-950">
                <Palette className="h-3.5 w-3.5 text-violet-600" />
                <span>Paleta de colores de pared ({WALL_COLOR_PRESETS.length})</span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {WALL_COLOR_PRESETS.map((preset) => {
                  const active =
                    wallSettings.visible && wallSettings.color.toLowerCase() === preset.hex;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyWallHex(preset.hex)}
                      className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-violet-600 bg-violet-50 text-violet-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="h-5 w-full rounded border border-slate-300/80"
                        style={{ backgroundColor: preset.hex }}
                      />
                      <span className="truncate w-full text-center">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-700">Selector y HEX</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Selector visual de color de pared"
                      value={wallSettings.color}
                      onChange={(e) => applyWallHex(e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                    />
                    <input
                      type="text"
                      aria-label="Código hexadecimal de pared"
                      value={wallHexDraft}
                      onChange={(e) => handleWallHexInput(e.target.value)}
                      maxLength={7}
                      placeholder="#FAF6F0"
                      className={`w-24 rounded-md border bg-white px-2 py-1 font-mono-tabular text-[11px] font-medium focus:outline-none focus:ring-2 ${
                        wallHexError
                          ? 'border-rose-400 text-rose-700 focus:ring-rose-500'
                          : 'border-slate-200 text-slate-900 focus:ring-violet-600'
                      }`}
                    />
                  </div>
                </div>
                {wallHexError && <p className="text-[11px] text-rose-600">{wallHexError}</p>}

                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/80">
                  {(['r', 'g', 'b'] as const).map((ch) => (
                    <label key={ch} className="block space-y-1">
                      <span className="block text-[10px] font-medium text-slate-500 uppercase">
                        {ch} (0–255)
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={255}
                        value={wallRgbDraft[ch]}
                        onChange={(e) => handleWallRgbInput(ch, e.target.value)}
                        className={`w-full rounded-md border bg-white px-2 py-1 font-mono-tabular text-[11px] focus:outline-none focus:ring-2 ${
                          wallRgbError
                            ? 'border-rose-400 text-rose-700 focus:ring-rose-500'
                            : 'border-slate-200 text-slate-900 focus:ring-violet-600'
                        }`}
                      />
                    </label>
                  ))}
                </div>
                {wallRgbError && <p className="text-[11px] text-rose-600">{wallRgbError}</p>}
              </div>
            </section>
          )}

          {/* WALL MODE 2: REAL MATERIALS LIBRARY */}
          {wallSettings.mode === 'material' && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-slate-950">
                  <Layers className="h-3.5 w-3.5 text-violet-600" />
                  <span>Materiales reales de pared</span>
                </div>
                <span className="font-mono-tabular text-[10px] text-slate-500">
                  {WALL_MATERIALS.length} acabados
                </span>
              </div>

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
                      className={`group overflow-hidden rounded-xl border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-violet-600 bg-violet-50/50 ring-1 ring-violet-600'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="relative aspect-square w-full overflow-hidden bg-slate-100">
                        <img
                          src={mat.texturePath}
                          alt={mat.name}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="lazy"
                        />
                        {isSelected && (
                          <div className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-md bg-violet-600 text-white shadow-xs">
                            <Check className="h-3 w-3" />
                          </div>
                        )}
                      </div>
                      <div className="p-2">
                        <div className="text-[11px] font-semibold text-slate-950 truncate">
                          {mat.name}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {WALL_CATEGORY_LABELS[mat.category]}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeWallMaterial && (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  <strong className="text-slate-800">{activeWallMaterial.name}:</strong>{' '}
                  {activeWallMaterial.description}.
                </p>
              )}
            </section>
          )}

          {/* WALL MODE 3: CUSTOM TEXTURE / FROM MY GALLERY */}
          {wallSettings.mode === 'custom' && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-slate-950">
                  <ImagePlus className="h-3.5 w-3.5 text-violet-600" />
                  <span>Textura propia de pared</span>
                </div>
                <button
                  type="button"
                  onClick={() => wallFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Upload className="h-3 w-3 text-violet-600" />
                  Subir imagen
                </button>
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

              {wallFileError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-700">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{wallFileError}</span>
                </div>
              )}

              {wallTextureError && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{wallTextureError}</span>
                </div>
              )}

              {wallSettings.customTextureUrl ? (
                <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
                  <div className="flex items-center gap-3">
                    <img
                      src={wallSettings.customTextureUrl}
                      alt={wallSettings.customTextureName || 'Pared personalizada'}
                      className="h-12 w-12 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-slate-900 truncate">
                        {wallSettings.customTextureName || 'Imagen personalizada'}
                      </div>
                      <div className="text-[10px] text-slate-500">Aplicada en pared vertical</div>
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
                    className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    Quitar textura de pared
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Subí una textura arriba o elegí cualquier imagen guardada en{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab('gallery')}
                    className="font-semibold text-violet-700 hover:underline cursor-pointer"
                  >
                    MY GALLERY
                  </button>
                  .
                </p>
              )}

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWebKind('textures');
                    setActiveTab('web');
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50/70 px-3 py-1.5 text-[11px] font-medium text-violet-900 hover:bg-violet-100 cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5 text-violet-600" />
                  Buscar texturas de pared en la web
                </button>
              </div>

              {galleryImages.length > 0 && (
                <div className="grid grid-cols-3 gap-1.5">
                  {galleryImages.slice(0, 6).map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => void onAssignGalleryImage(img, 'wall')}
                      className="overflow-hidden rounded-lg border border-slate-200 bg-white text-left hover:border-violet-500 cursor-pointer"
                    >
                      <img
                        src={img.downloadUrl}
                        alt={img.fileName}
                        className="h-12 w-full object-cover"
                      />
                      <div className="px-1.5 py-1 text-[9px] text-slate-700 truncate">
                        {img.fileName}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* WALL UV CONTROLS (Aspect-Preserving) */}
          {showWallUvControls && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-slate-950">
                  <Sliders className="h-3.5 w-3.5 text-violet-600" />
                  <span>Escala UV sin deformación</span>
                </div>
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
                  className="text-[11px] text-slate-500 hover:text-slate-950 cursor-pointer"
                >
                  Restablecer UV
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {FIT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onWallChange({ ...wallSettings, textureFit: opt.id })}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      wallSettings.textureFit === opt.id
                        ? 'border-violet-600 bg-violet-50 text-violet-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-24 text-[11px] text-slate-600">Escala</span>
                  <input
                    type="range"
                    min={0.2}
                    max={4}
                    step={0.05}
                    value={wallSettings.textureScale}
                    onChange={(e) =>
                      onWallChange({ ...wallSettings, textureScale: parseFloat(e.target.value) })
                    }
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px] font-semibold">
                    {wallSettings.textureScale.toFixed(2)}×
                  </span>
                </div>

                {wallSettings.textureFit === 'repeat' && (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="w-24 text-[11px] text-slate-600">Repetición X</span>
                      <input
                        type="range"
                        min={1}
                        max={24}
                        step={0.5}
                        value={wallSettings.repeatX}
                        onChange={(e) =>
                          onWallChange({ ...wallSettings, repeatX: parseFloat(e.target.value) })
                        }
                        className="flex-1 accent-violet-600 cursor-pointer"
                      />
                      <span className="w-10 text-right font-mono-tabular text-[11px]">
                        {wallSettings.repeatX.toFixed(1)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="w-24 text-[11px] text-slate-600">Repetición Y</span>
                      <input
                        type="range"
                        min={1}
                        max={24}
                        step={0.5}
                        value={wallSettings.repeatY}
                        onChange={(e) =>
                          onWallChange({ ...wallSettings, repeatY: parseFloat(e.target.value) })
                        }
                        className="flex-1 accent-violet-600 cursor-pointer"
                      />
                      <span className="w-10 text-right font-mono-tabular text-[11px]">
                        {wallSettings.repeatY.toFixed(1)}
                      </span>
                    </div>
                  </>
                )}

                <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                  <span className="w-24 text-[11px] text-slate-600">Rotación</span>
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
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px]">
                    {wallSettings.rotationDeg}°
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* WALL PBR & SELECTIVE BLUR */}
          {wallSettings.visible && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-slate-950">
                <Sparkles className="h-3.5 w-3.5 text-violet-600" />
                <span>Acabado y desenfoque selectivo</span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-24 text-[11px] text-slate-600">Rugosidad</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.02}
                    value={wallSettings.roughness}
                    onChange={(e) =>
                      onWallChange({ ...wallSettings, roughness: parseFloat(e.target.value) })
                    }
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px]">
                    {wallSettings.roughness.toFixed(2)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-24 text-[11px] text-slate-600">Intensidad brillo</span>
                  <input
                    type="range"
                    min={0}
                    max={1.8}
                    step={0.05}
                    value={wallSettings.reflectivity}
                    onChange={(e) =>
                      onWallChange({ ...wallSettings, reflectivity: parseFloat(e.target.value) })
                    }
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px]">
                    {wallSettings.reflectivity.toFixed(2)}
                  </span>
                </div>

                {/* Wall-Only Selective Shader Blur */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-900">
                      Desenfoque de pared (Blur)
                    </span>
                    <span className="font-mono-tabular text-[11px] font-semibold text-violet-700">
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
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Desenfoca únicamente la textura de la pared, sin afectar el modelo 3D ni el
                    piso.
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ==========================================
          TAB 3: SCENES (Photographic Backdrops + Depth Blur)
         ========================================== */}
      {activeTab === 'scenes' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-900">
              <Camera className="h-3.5 w-3.5 text-violet-600" />
              <span>Escenarios fotográficos (Scenes)</span>
            </div>
            <button
              type="button"
              onClick={() => onSceneBackdropChange(DEFAULT_SCENE_BACKDROP_SETTINGS)}
              className="text-[11px] text-slate-500 hover:text-slate-950 cursor-pointer"
            >
              Limpiar escena
            </button>
          </div>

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

          {filteredScenes.length > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              {filteredScenes.map((scene) => {
                const selected =
                  sceneBackdropSettings.visible && sceneBackdropSettings.sceneId === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() =>
                      onSceneBackdropChange({
                        ...sceneBackdropSettings,
                        visible: true,
                        sceneId: scene.id,
                        category: scene.category,
                        customImageUrl: '',
                        customImageStoragePath: '',
                        customImageName: scene.name,
                      })
                    }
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
                    <div className="p-2 text-[11px] font-semibold text-slate-900 truncate">
                      {scene.name}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <ImageIcon className="h-4 w-4 text-violet-600 shrink-0 mt-0.5" />
                <div className="space-y-1 text-[11px] text-slate-600 leading-relaxed">
                  <div className="font-semibold text-slate-900">
                    Sin fotografías prediseñadas en el proyecto
                  </div>
                  <p>
                    Los archivos reales del proyecto incluyen solo texturas de piso y pared. Importá
                    cualquier fotografía real en <strong className="text-slate-900">MY GALLERY</strong>{' '}
                    y aplicala como escenario detrás del modelo 3D.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('gallery')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <FolderHeart className="h-3.5 w-3.5" />
                  Mi Galería
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWebKind('backgrounds');
                    setActiveTab('web');
                    setHasAutoSearchedWeb(true);
                    void runWebSearch(webQuery || 'modern studio architecture interior', 'backgrounds');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1.5 text-[11px] font-semibold text-violet-900 hover:bg-violet-100 cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5 text-violet-600" />
                  Buscar web
                </button>
              </div>
            </div>
          )}

          {/* Quick-Assign Personal Gallery Photos as Scene */}
          {galleryImages.length > 0 && (
            <section className="space-y-2 border-t border-slate-200 pt-3">
              <div className="text-[11px] font-semibold text-slate-800">
                Tus fotografías importadas ({galleryImages.length})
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
                      onClick={() => void onAssignGalleryImage(img, 'scene')}
                      className={`group overflow-hidden rounded-xl border text-left transition-colors cursor-pointer ${
                        isActiveScene
                          ? 'border-violet-600 bg-violet-50 ring-1 ring-violet-600'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="relative h-20 w-full overflow-hidden bg-slate-100">
                        <img
                          src={img.downloadUrl}
                          alt={img.fileName}
                          className="h-full w-full object-cover"
                        />
                        {isActiveScene && (
                          <div className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-violet-600 text-white shadow-xs">
                            <Check className="h-3 w-3" />
                          </div>
                        )}
                      </div>
                      <div className="px-2 py-1.5 text-[10px] font-medium text-slate-900 truncate">
                        {img.fileName}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {sceneBackdropError && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{sceneBackdropError}</span>
            </div>
          )}

          {/* Scene Transform & Depth-of-Field Background Blur Controls */}
          {hasSceneImage && (
            <section className="space-y-3 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between">
                <div className="text-[11px] font-semibold text-slate-900 truncate pr-2">
                  Ajuste de escenario: {sceneBackdropSettings.customImageName || 'Fotografía'}
                </div>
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
                  className="text-[10px] text-slate-500 hover:text-slate-950 shrink-0 cursor-pointer"
                >
                  Centrar
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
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
                    className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      sceneBackdropSettings.imageFit === opt.id
                        ? 'border-violet-600 bg-violet-50 text-violet-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-20 text-[11px] text-slate-600">Posición X</span>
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
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px]">
                    {sceneBackdropSettings.posX}%
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-20 text-[11px] text-slate-600">Posición Y</span>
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
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px]">
                    {sceneBackdropSettings.posY}%
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-20 text-[11px] text-slate-600">Zoom</span>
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
                    className="flex-1 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right font-mono-tabular text-[11px]">
                    {sceneBackdropSettings.zoom.toFixed(2)}×
                  </span>
                </div>

                {/* BACKGROUND BLUR (Selective behind-canvas depth blur) */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-900">
                      Desenfoque de fondo (Background Blur)
                    </span>
                    <span className="font-mono-tabular text-[11px] font-semibold text-violet-700">
                      {sceneBackdropSettings.backgroundBlur}%
                    </span>
                  </div>
                  <input
                    type="range"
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
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Desenfoca únicamente la fotografía de fondo, manteniendo el modelo 3D y las
                    luces HDRI completamente nítidos.
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ==========================================
          TAB 4: MY GALLERY (Personal Image Library)
         ========================================== */}
      {activeTab === 'gallery' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-900">
              <FolderHeart className="h-3.5 w-3.5 text-violet-600" />
              <span>MY GALLERY ({galleryImages.length})</span>
            </div>
            <span className="font-mono-tabular text-[10px] text-slate-500">PNG · JPG · WEBP</span>
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">
            Importá tus propias texturas o fotografías desde la galería de tu computadora o
            celular y reutilizalas en <strong>Piso</strong>, <strong>Pared</strong> o{' '}
            <strong>Escenario</strong> sin duplicar archivos.
          </p>

          {!isAuthenticated && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700">
              <span>
                Iniciá sesión para guardar tu biblioteca personal en Firebase Storage de forma
                permanente.
              </span>
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="rounded-lg bg-slate-950 px-2.5 py-1.5 font-medium text-white hover:bg-slate-800 shrink-0 cursor-pointer"
              >
                Ingresar
              </button>
            </div>
          )}

          {/* Desktop + Mobile Gallery Picker & Dropzone */}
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
            className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors cursor-pointer ${
              isGalleryDragOver
                ? 'border-violet-600 bg-violet-50'
                : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-100/70'
            }`}
          >
            <Upload className="mx-auto h-5 w-5 text-violet-600" />
            <div className="mt-1.5 text-[11px] font-semibold text-slate-900">
              Subir desde galería del dispositivo o arrastrar aquí
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              Admite PNG, JPG, JPEG y WEBP (máx. 25 MB por imagen)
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

          {isUploadingGallery && (
            <div className="rounded-lg border border-violet-200 bg-violet-50 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-violet-900">
                <span>Subiendo imagen a MY GALLERY...</span>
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

          {(galleryFileError || galleryError) && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{galleryFileError || galleryError}</span>
            </div>
          )}

          {galleryImages.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-[11px] text-slate-500">
              Todavía no importaste imágenes en tu galería personal.
            </div>
          ) : (
            <div className="space-y-2.5">
              {galleryImages.map((img) => {
                const activeSurfaces = getActiveSurfacesForImage(img);
                const combinedUsages = Array.from(
                  new Set<EnvironmentSurfaceTarget>([...img.usages, ...activeSurfaces]),
                );
                const awaitingConfirm = pendingDeleteImageId === img.id;

                return (
                  <div
                    key={img.id}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <img
                        src={img.downloadUrl}
                        alt={img.fileName}
                        className="h-14 w-14 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-950 truncate">
                          {img.fileName}
                        </div>
                        <div className="font-mono-tabular text-[10px] text-slate-500">
                          {img.width}×{img.height} px · {formatBytes(img.sizeBytes)}
                        </div>
                        {combinedUsages.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {combinedUsages.map((u) => (
                              <span
                                key={u}
                                className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
                                  activeSurfaces.includes(u)
                                    ? 'border-violet-300 bg-violet-50 text-violet-900'
                                    : 'border-slate-200 bg-slate-50 text-slate-600'
                                }`}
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
                        title="Eliminar imagen de MY GALLERY"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Inline Safe Delete Confirmation When Active on Any Surface */}
                    {awaitingConfirm && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 p-2 space-y-2 text-[10px] text-rose-900">
                        <div>
                          Esta imagen está activa en{' '}
                          <strong>
                            {activeSurfaces.map((s) => USAGE_LABELS[s]).join(', ')}
                          </strong>
                          . ¿Confirmás quitarla y eliminarla de MY GALLERY?
                        </div>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPendingDeleteImageId(null)}
                            className="rounded border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRequestDeleteGalleryImage(img)}
                            className="rounded bg-rose-600 px-2 py-1 font-semibold text-white hover:bg-rose-700 cursor-pointer"
                          >
                            Confirmar eliminación
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 1-Click Reuse Buttons Across Floor / Platform / Wall / Scene */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void onAssignGalleryImage(img, 'platform');
                        }}
                        className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                          activeSurfaces.includes('platform')
                            ? 'border-violet-600 bg-violet-50 text-violet-950'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        Usar Plataforma
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void onAssignGalleryImage(img, 'floor');
                          setActiveTab('floor');
                        }}
                        className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                          activeSurfaces.includes('floor')
                            ? 'border-violet-600 bg-violet-50 text-violet-950'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        Usar Piso
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void onAssignGalleryImage(img, 'wall');
                          setActiveTab('wall');
                        }}
                        className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                          activeSurfaces.includes('wall')
                            ? 'border-violet-600 bg-violet-50 text-violet-950'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        Usar Pared
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void onAssignGalleryImage(img, 'scene');
                          setActiveTab('scenes');
                        }}
                        className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                          activeSurfaces.includes('scene')
                            ? 'border-violet-600 bg-violet-50 text-violet-950'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        Usar Escena
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==========================================
          TAB 5: BUSCAR WEB (Poly Haven + Openverse + Wikimedia)
         ========================================== */}
      {activeTab === 'web' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-900">
              <Globe className="h-3.5 w-3.5 text-violet-600" />
              <span>Buscador web de texturas y fondos</span>
            </div>
            <span className="font-mono-tabular text-[10px] text-slate-400">Online · CC0/Libre</span>
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">
            Buscá pisos, maderas, mármoles, hormigón o escenarios fotográficos reales en la web y
            aplicalos directamente sobre la plataforma, piso, pared o fondo.
          </p>

          {/* Search Input Form */}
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
                placeholder="Ej: madera nogal, mármol, estudio blanco..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-[11px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>
            <button
              type="submit"
              disabled={isSearchingWeb}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-950 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 shrink-0 cursor-pointer"
            >
              {isSearchingWeb ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              Buscar
            </button>
          </form>

          {/* Kind Filter Pills */}
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {(
              [
                { id: 'all', label: 'Todo' },
                { id: 'textures', label: 'Texturas/Pisos' },
                { id: 'backgrounds', label: 'Fondos/Escenas' },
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
                      webQuery || (opt.id === 'backgrounds' ? 'modern architecture studio interior' : 'floor texture'),
                      opt.id,
                    );
                  }}
                  className={`rounded-lg px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Quick Chips */}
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

          {webImportNotice && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-[11px] text-emerald-800">
              <Check className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{webImportNotice}</span>
            </div>
          )}

          {webSearchError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{webSearchError}</span>
            </div>
          )}

          {isSearchingWeb ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/80 py-8 text-center">
              <Loader2 className="h-5 w-5 animate-spin text-violet-600" />
              <div className="mt-2 text-[11px] font-medium text-slate-700">
                Buscando texturas y fondos reales en la web...
              </div>
            </div>
          ) : webResults.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-center text-[11px] text-slate-500">
              No se encontraron imágenes para esta búsqueda. Probá con otro término o categoría.
            </div>
          ) : (
            <div className="space-y-2.5">
              {webResults.map((item) => {
                const isImportingAny = importingWebKey?.startsWith(`${item.id}:`) ?? false;
                return (
                  <div
                    key={item.id}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2 space-y-2"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                        <img
                          src={item.thumbUrl}
                          alt={item.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                        <span
                          className={`absolute bottom-1 left-1 rounded px-1 py-0.5 text-[8px] font-semibold uppercase tracking-wide ${
                            item.kind === 'texture'
                              ? 'bg-slate-950/80 text-white'
                              : 'bg-violet-700/85 text-white'
                          }`}
                        >
                          {item.kind === 'texture' ? 'Textura' : 'Fondo'}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-950 truncate" title={item.title}>
                          {item.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-[9px] text-slate-500">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                            {item.source}
                          </span>
                          {item.license && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono-tabular">
                              {item.license}
                            </span>
                          )}
                          {item.width && item.height && (
                            <span className="font-mono-tabular">
                              {item.width}×{item.height}
                            </span>
                          )}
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
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-1 py-1 text-[10px] font-medium text-slate-800 hover:border-violet-500 hover:bg-violet-50 hover:text-violet-950 disabled:opacity-50 cursor-pointer"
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
                        className="inline-flex items-center justify-center rounded-lg border border-violet-200 bg-violet-50/70 px-1 py-1 text-[10px] font-semibold text-violet-900 hover:bg-violet-100 disabled:opacity-50 cursor-pointer"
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
