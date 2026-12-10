export type ModelFormat = 'glb' | 'gltf' | 'stl' | 'obj';

export type SourceUnit = 'auto' | 'mm' | 'cm' | 'm' | 'in' | 'ft';

export type OrientationProfile = 'blender_z_up' | 'threejs_y_up' | 'original' | 'custom';

export interface ModelTransformSettings {
  orientationProfile: OrientationProfile;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  centerModel: boolean;
  alignToBase: boolean;
  stlColor: string;
}

export type OrientationSettings = ModelTransformSettings;

export const DEFAULT_TRANSFORM_SETTINGS: ModelTransformSettings = {
  orientationProfile: 'original',
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
  centerModel: true,
  alignToBase: true,
  stlColor: '',
};

export type AssetRole = 'model' | 'material' | 'texture' | 'buffer';

export type CameraPreset = 'iso' | 'front' | 'top' | 'side' | 'fit';

export type StudioBackdrop = 'light' | 'dark';

export type BackgroundPreset =
  | 'white'
  | 'light_gray'
  | 'dark_gray'
  | 'black'
  | 'lavender'
  | 'violet'
  | 'blue'
  | 'custom';

export interface BackgroundPresetOption {
  id: Exclude<BackgroundPreset, 'custom'>;
  label: string;
  hex: string;
  isDark: boolean;
}

export const BACKGROUND_PRESETS: readonly BackgroundPresetOption[] = [
  { id: 'white', label: 'Blanco', hex: '#ffffff', isDark: false },
  { id: 'light_gray', label: 'Gris claro', hex: '#f1f3f6', isDark: false },
  { id: 'dark_gray', label: 'Gris oscuro', hex: '#272b33', isDark: true },
  { id: 'black', label: 'Negro', hex: '#0b0d12', isDark: true },
  { id: 'lavender', label: 'Lavanda', hex: '#ede9fe', isDark: false },
  { id: 'violet', label: 'Violeta', hex: '#4c1d95', isDark: true },
  { id: 'blue', label: 'Azul', hex: '#1e3a8a', isDark: true },
] as const;

export interface ViewerSettings {
  backgroundPreset: BackgroundPreset;
  backgroundColor: string;
  showGrid: boolean;
  shadowsEnabled: boolean;
  shadowIntensity: number;
  shadowSoftness: number;
  exposure: number;
  sourceUnit: SourceUnit;
  scaleFactor: number;
}

export const DEFAULT_VIEWER_SETTINGS: ViewerSettings = {
  backgroundPreset: 'light_gray',
  backgroundColor: '#f1f3f6',
  showGrid: true,
  shadowsEnabled: true,
  shadowIntensity: 0.22,
  shadowSoftness: 4,
  exposure: 1.08,
  sourceUnit: 'auto',
  scaleFactor: 1,
};

export interface CameraSettings {
  position: [number, number, number];
  target: [number, number, number];
  distance: number;
  fov: number;
  hasCustomInitialView: boolean;
}

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  position: [3.2, 2.2, 3.6],
  target: [0, 0.6, 0],
  distance: 5.2,
  fov: 42,
  hasCustomInitialView: false,
};

export interface LightingSettings {
  keyEnabled: boolean;
  keyIntensity: number;
  keyColor: string;
  keyAzimuth: number;
  keyElevation: number;
  keyCastShadows: boolean;
  fillEnabled: boolean;
  fillIntensity: number;
  fillColor: string;
}

export const DEFAULT_LIGHTING_SETTINGS: LightingSettings = {
  keyEnabled: true,
  keyIntensity: 2.1,
  keyColor: '#fff7ed',
  keyAzimuth: 45,
  keyElevation: 52,
  keyCastShadows: true,
  fillEnabled: true,
  fillIntensity: 0.75,
  fillColor: '#e0f2fe',
};

export type EnvironmentPreset = 'studio_soft' | 'studio_contrast' | 'studio_neutral';

export interface EnvironmentSettings {
  preset: EnvironmentPreset;
  intensity: number;
  rotationDeg: number;
}

export const DEFAULT_ENVIRONMENT_SETTINGS: EnvironmentSettings = {
  preset: 'studio_soft',
  intensity: 0.9,
  rotationDeg: 0,
};

export type FloorMode = 'solid' | 'material' | 'custom';

export type FloorTextureFit = 'repeat' | 'fit' | 'stretch';

export type FloorMaterialCategory =
  | 'Ceramic'
  | 'Wood'
  | 'Concrete'
  | 'Stone'
  | 'Marble'
  | 'Outdoor'
  | 'Other';

export interface FloorSettings {
  mode: FloorMode;
  visible: boolean;
  color: string;
  materialId: string;
  customTextureUrl: string;
  customTextureStoragePath: string;
  customTextureName: string;
  textureScale: number;
  repeatX: number;
  repeatY: number;
  rotationDeg: number;
  textureFit: FloorTextureFit;
  roughness: number;
  metalness: number;
  reflectivity: number;
}

export const DEFAULT_FLOOR_SETTINGS: FloorSettings = {
  mode: 'solid',
  visible: true,
  color: '#e5e7eb',
  materialId: 'ceramica_blanca',
  customTextureUrl: '',
  customTextureStoragePath: '',
  customTextureName: '',
  textureScale: 1,
  repeatX: 6,
  repeatY: 6,
  rotationDeg: 0,
  textureFit: 'repeat',
  roughness: 0.65,
  metalness: 0,
  reflectivity: 0.45,
};

export type WallMode = 'solid' | 'material' | 'custom';

export type WallMaterialCategory = 'Neutral' | 'Ceramic' | 'Industrial' | 'Wood';

export interface WallSettings {
  mode: WallMode;
  visible: boolean;
  color: string;
  materialId: string;
  customTextureUrl: string;
  customTextureStoragePath: string;
  customTextureName: string;
  textureScale: number;
  repeatX: number;
  repeatY: number;
  rotationDeg: number;
  textureFit: FloorTextureFit;
  roughness: number;
  metalness: number;
  reflectivity: number;
  blur: number;
}

export const DEFAULT_WALL_SETTINGS: WallSettings = {
  mode: 'solid',
  visible: false,
  color: '#faf6f0',
  materialId: 'pared_hormigon_arq',
  customTextureUrl: '',
  customTextureStoragePath: '',
  customTextureName: '',
  textureScale: 1,
  repeatX: 6,
  repeatY: 6,
  rotationDeg: 0,
  textureFit: 'repeat',
  roughness: 0.78,
  metalness: 0,
  reflectivity: 0.28,
  blur: 0,
};

export type SceneCategory = 'All' | 'Interiores' | 'Exteriores' | 'Industriales';

export type SceneImageFit = 'cover' | 'contain' | 'manual';

export interface SceneBackdropSettings {
  visible: boolean;
  sceneId: string;
  category: Exclude<SceneCategory, 'All'>;
  customImageUrl: string;
  customImageStoragePath: string;
  customImageName: string;
  imageFit: SceneImageFit;
  posX: number;
  posY: number;
  zoom: number;
  backgroundBlur: number;
}

export const DEFAULT_SCENE_BACKDROP_SETTINGS: SceneBackdropSettings = {
  visible: false,
  sceneId: '',
  category: 'Interiores',
  customImageUrl: '',
  customImageStoragePath: '',
  customImageName: '',
  imageFit: 'cover',
  posX: 0,
  posY: 0,
  zoom: 1,
  backgroundBlur: 0,
};

export type EnvironmentSurfaceTarget = 'floor' | 'wall' | 'scene' | 'platform';

export type PlatformShapeType =
  | 'circle'
  | 'ellipse'
  | 'square'
  | 'rectangle'
  | 'rounded_rectangle'
  | 'triangle'
  | 'organic';

export type PlatformMode = FloorMode;

export type PlatformEdgeStyle = 'sharp' | 'smooth' | 'bevel';

export type PlatformDimensionUnit = 'mm' | 'cm' | 'm';

export interface PlatformSettings {
  visible: boolean;
  shape: PlatformShapeType;
  dimensionUnit: PlatformDimensionUnit;
  width: number;
  depth: number;
  thickness: number;
  lockAspectRatio: boolean;
  edgeStyle: PlatformEdgeStyle;
  cornerRadius: number;
  organicLobes: number;
  organicIrregularity: number;
  elevation: number;
  posX: number;
  posZ: number;
  rotationDeg: number;
  mode: FloorMode;
  color: string;
  materialId: string;
  customTextureUrl: string;
  customTextureStoragePath: string;
  customTextureName: string;
  textureScale: number;
  repeatX: number;
  repeatY: number;
  textureRotationDeg: number;
  textureFit: FloorTextureFit;
  roughness: number;
  metalness: number;
  reflectivity: number;
  receiveShadow: boolean;
  castShadow: boolean;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  visible: true,
  shape: 'circle',
  dimensionUnit: 'm',
  width: 3.2,
  depth: 3.2,
  thickness: 0.08,
  lockAspectRatio: true,
  edgeStyle: 'bevel',
  cornerRadius: 0.24,
  organicLobes: 5,
  organicIrregularity: 0.16,
  elevation: 0,
  posX: 0,
  posZ: 0,
  rotationDeg: 0,
  mode: 'solid',
  color: '#eae7e1',
  materialId: 'terrazo_beige',
  customTextureUrl: '',
  customTextureStoragePath: '',
  customTextureName: '',
  textureScale: 1,
  repeatX: 3,
  repeatY: 3,
  textureRotationDeg: 0,
  textureFit: 'repeat',
  roughness: 0.58,
  metalness: 0,
  reflectivity: 0.48,
  receiveShadow: true,
  castShadow: true,
};

export type TextureApplyLifecycleStatus =
  | 'idle'
  | 'loading'
  | 'loaded'
  | 'applied'
  | 'error';

export interface SurfaceTextureStatus {
  status: TextureApplyLifecycleStatus;
  targetUrl?: string;
  label?: string;
  message?: string;
  isLocalOnly?: boolean;
}

export interface PersonalGalleryImage {
  id: string;
  projectId: string;
  ownerId: string;
  fileName: string;
  storagePath: string;
  downloadUrl: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  usages: EnvironmentSurfaceTarget[];
  originKind?: 'local' | 'web';
  webSource?: string;
  sourceUrl?: string;
  author?: string;
  license?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UploadGalleryResult {
  uploaded: PersonalGalleryImage[];
  cloudSynced: boolean;
  storageWarning?: string;
  applyStatus: 'applied' | 'not_applied';
  surface?: EnvironmentSurfaceTarget;
}

export interface EnvironmentCombinationPreset {
  id: string;
  projectId?: string;
  ownerId?: string;
  name: string;
  description?: string;
  isBuiltin?: boolean;
  floorSettings: FloorSettings;
  wallSettings: WallSettings;
  sceneBackdropSettings: SceneBackdropSettings;
  platformSettings?: PlatformSettings;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EnvironmentStudioConfig {
  floor: FloorSettings;
  wall: WallSettings;
  sceneBackdrop: SceneBackdropSettings;
  platform?: PlatformSettings;
}

export type PublicationStatus = 'draft' | 'published' | 'pending_changes' | 'publish_error';

export type FolderIconId =
  | 'folder'
  | 'layers'
  | 'file-text'
  | 'image'
  | 'compass'
  | 'book'
  | 'sparkles';

export interface ProjectFolder {
  id: string;
  projectId: string;
  ownerId: string;
  name: string;
  icon: FolderIconId;
  order: number;
  isPublished?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FolderItemType = 'pdf' | 'image' | 'render' | 'photo' | 'text';

export interface FolderItem {
  id: string;
  projectId: string;
  folderId: string;
  ownerId: string;
  name: string;
  type: FolderItemType;
  storagePath: string;
  downloadUrl: string;
  mimeType: string;
  sizeBytes: number;
  title: string;
  content: string;
  allowDownload: boolean;
  order: number;
  isPublished?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LocalModelAsset {
  id: string;
  file: File;
  fileName: string;
  relativePath: string;
  extension: string;
  role: AssetRole;
  sizeBytes: number;
  mimeType: string;
}

export interface ModelBundle {
  primaryAsset: LocalModelAsset;
  format: ModelFormat;
  companions: LocalModelAsset[];
  hasMtl: boolean;
  totalSizeBytes: number;
  warnings: string[];
}

export interface LoadedModelStats {
  format: ModelFormat;
  meshCount: number;
  materialCount: number;
  textureCount: number;
  normalMapCount: number;
  vertexCount: number;
  triangleCount: number;
  rawBounds: {
    width: number;
    height: number;
    depth: number;
  };
  hasVertexColors: boolean;
  stlHasColors: boolean;
  stlAlpha: number;
  hasAnimations: boolean;
  animationCount: number;
  usedDefaultMaterial: boolean;
  mtlApplied: boolean;
  missingReferences: string[];
}

export interface SavedProjectAsset {
  id: string;
  projectId: string;
  ownerId: string;
  isPublic: boolean;
  role: AssetRole;
  fileName: string;
  relativePath: string;
  storagePath: string;
  downloadUrl: string;
  mimeType: string;
  sizeBytes: number;
}

export interface SavedProject {
  id: string;
  ownerId: string;
  shareUsername: string;
  isPublic: boolean;
  name: string;
  description: string;
  documentation: string;
  format: ModelFormat;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  orientationProfile?: OrientationProfile;
  rotationX?: number;
  rotationY?: number;
  rotationZ?: number;
  centerModel?: boolean;
  alignToBase?: boolean;
  stlColor?: string;
  storagePrefix: string;
  primaryFileName: string;
  primaryFilePath: string;
  primaryStoragePath: string;
  primaryDownloadUrl: string;
  primarySizeBytes: number;
  hasMtl: boolean;
  companionCount: number;
  meshCount: number;
  vertexCount: number;
  triangleCount: number;
  boundsWidth: number;
  boundsHeight: number;
  boundsDepth: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  assets?: SavedProjectAsset[];
  // FORMA 2.0 Editor Draft & Publication Extensions
  studioVersion?: number;
  shareId?: string;
  category?: string;
  authorName?: string;
  publicationStatus?: PublicationStatus;
  draftVersion?: number;
  publishedVersion?: number;
  publishedAt?: unknown;
  viewerSettings?: ViewerSettings;
  cameraSettings?: CameraSettings;
  lightingSettings?: LightingSettings;
  environmentSettings?: EnvironmentSettings;
  floorSettings?: FloorSettings;
  wallSettings?: WallSettings;
  sceneBackdropSettings?: SceneBackdropSettings;
  platformSettings?: PlatformSettings;
}

export interface PublishedProject {
  shareId: string;
  projectId: string;
  ownerId: string;
  shareUsername: string;
  isPublished: boolean;
  title: string;
  category: string;
  authorName: string;
  description: string;
  documentation: string;
  format: ModelFormat;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  orientationProfile: OrientationProfile;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  centerModel: boolean;
  alignToBase: boolean;
  stlColor: string;
  primaryFileName: string;
  primaryFilePath: string;
  primaryStoragePath: string;
  primaryDownloadUrl: string;
  primarySizeBytes: number;
  hasMtl: boolean;
  companionCount: number;
  meshCount: number;
  vertexCount: number;
  triangleCount: number;
  boundsWidth: number;
  boundsHeight: number;
  boundsDepth: number;
  viewerSettings: ViewerSettings;
  cameraSettings: CameraSettings;
  lightingSettings: LightingSettings;
  environmentSettings: EnvironmentSettings;
  floorSettings?: FloorSettings;
  wallSettings?: WallSettings;
  sceneBackdropSettings?: SceneBackdropSettings;
  platformSettings?: PlatformSettings;
  publishedVersion: number;
  publishedAt?: unknown;
  updatedAt?: unknown;
}

export interface LoadProgress {
  phase: 'reading' | 'parsing' | 'materials' | 'ready';
  percent: number;
  label: string;
}

export interface ValidationResult {
  format: ModelFormat;
  label: string;
  passed: boolean;
  durationMs: number;
  stats?: LoadedModelStats;
  error?: string;
}
