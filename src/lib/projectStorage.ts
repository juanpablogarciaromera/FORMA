import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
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
  type ModelBundle,
  type ModelTransformSettings,
  type PersonalGalleryImage,
  type PlatformSettings,
  type ProjectFolder,
  type PublicationStatus,
  type PublishedProject,
  type SavedProject,
  type SavedProjectAsset,
  type SceneBackdropSettings,
  type SourceUnit,
  type ViewerSettings,
  type WallSettings,
} from '../types/model3d';
import { readImageDimensions } from './environmentLibrary';
import {
  auth,
  db,
  getSafeErrorMessage,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase';

export const FIRESTORE_BATCH_LIMIT = 400;

export const STORAGE_UPLOAD_LIMITS = {
  imageBytes: 25 * 1024 * 1024,
  documentBytes: 100 * 1024 * 1024,
  modelAssetBytes: 250 * 1024 * 1024,
} as const;

export function assertFileWithinStorageLimit(
  fileName: string,
  sizeBytes: number,
  maxBytes: number,
): void {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new Error(`El archivo "${fileName}" está vacío y no puede subirse.`);
  }
  if (sizeBytes > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(
      `El archivo "${fileName}" supera el límite máximo permitido de ${maxMb} MB.`,
    );
  }
}

export type FirestoreBatchOp =
  | { type: 'set'; ref: DocumentReference; data: Record<string, unknown> }
  | { type: 'update'; ref: DocumentReference; data: Record<string, unknown> }
  | { type: 'delete'; ref: DocumentReference };

/**
 * Splits large Firestore write sets into sequential chunks below Firestore's 500-op batch ceiling.
 */
export async function commitFirestoreBatchChunks(
  ops: FirestoreBatchOp[],
  chunkSize = FIRESTORE_BATCH_LIMIT,
): Promise<void> {
  if (ops.length === 0) return;
  const safeSize = Math.max(1, Math.min(450, Math.floor(chunkSize)));
  for (let i = 0; i < ops.length; i += safeSize) {
    const chunk = ops.slice(i, i + safeSize);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.type === 'set') {
        batch.set(op.ref, op.data);
      } else if (op.type === 'update') {
        batch.update(op.ref, op.data);
      } else {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
  }
}

function isRealStoragePath(storagePath: string | null | undefined): storagePath is string {
  return Boolean(storagePath && storagePath.startsWith('users/'));
}

async function deleteStoragePathsBestEffort(
  paths: Iterable<string | null | undefined>,
  concurrency = 6,
): Promise<void> {
  const uniquePaths = Array.from(
    new Set(Array.from(paths).filter((p): p is string => isRealStoragePath(p))),
  );
  if (uniquePaths.length === 0) return;

  for (let i = 0; i < uniquePaths.length; i += concurrency) {
    const slice = uniquePaths.slice(i, i + concurrency);
    await Promise.allSettled(slice.map((p) => deleteObject(ref(storage, p))));
  }
}

async function getPublishedProtectedAssetPaths(
  projectId: string,
  ownerId: string,
): Promise<Set<string>> {
  const protectedPaths = new Set<string>();
  try {
    const projSnap = await getDoc(doc(db, 'projects', projectId));
    if (!projSnap.exists()) return protectedPaths;
    const proj = projSnap.data() as SavedProject;
    if (!proj.shareId || (proj.publishedVersion ?? 0) <= 0) return protectedPaths;

    const [pubSnap, pubAssetsSnap] = await Promise.all([
      getDoc(doc(db, 'publishedProjects', proj.shareId)),
      getDocs(
        query(
          collection(db, 'publishedProjects', proj.shareId, 'assets'),
          where('ownerId', '==', ownerId),
          limit(500),
        ),
      ),
    ]);
    if (pubSnap.exists()) {
      const pubData = pubSnap.data() as PublishedProject;
      if (pubData.primaryStoragePath) protectedPaths.add(pubData.primaryStoragePath);
    }
    pubAssetsSnap.docs.forEach((d) => {
      const data = d.data() as SavedProjectAsset;
      if (data.storagePath) protectedPaths.add(data.storagePath);
    });
  } catch {
    // Non-fatal: keep empty set if check fails
  }
  return protectedPaths;
}

async function isStoragePathUsedByPublishedItems(
  projectId: string,
  ownerId: string,
  storagePaths: string[],
): Promise<Set<string>> {
  const used = new Set<string>();
  const targets = new Set(storagePaths.filter((p) => isRealStoragePath(p)));
  if (targets.size === 0) return used;
  try {
    const projSnap = await getDoc(doc(db, 'projects', projectId));
    if (!projSnap.exists()) return used;
    const proj = projSnap.data() as SavedProject;
    if (!proj.shareId || (proj.publishedVersion ?? 0) <= 0) return used;

    const pubItemsSnap = await getDocs(
      query(
        collection(db, 'publishedProjects', proj.shareId, 'items'),
        where('ownerId', '==', ownerId),
        limit(500),
      ),
    );
    pubItemsSnap.docs.forEach((d) => {
      const data = d.data() as FolderItem;
      if (data.storagePath && targets.has(data.storagePath)) {
        used.add(data.storagePath);
      }
    });
  } catch {
    // If check fails, err on the side of preserving live paths
    targets.forEach((p) => used.add(p));
  }
  return used;
}

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
}

export function generatePermanentShareId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let token = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(14);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      token += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
  return `fm_${token}`;
}

export function deriveShareUsername(
  email?: string | null,
  displayName?: string | null,
  uid?: string | null,
): string {
  const rawBase =
    (email && email.split('@')[0]) ||
    displayName ||
    (uid && uid.slice(0, 10)) ||
    'creador';
  const slug = rawBase
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_\-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'creador';
}

export function buildPublicProjectPath(
  project: Pick<SavedProject, 'shareUsername' | 'id' | 'shareId'>,
): string {
  if (project.shareId) {
    return `/p/${project.shareId}`;
  }
  const username = project.shareUsername || 'creador';
  return `/p/${username}/${project.id}`;
}

export function sanitizeViewerSettings(input?: Partial<ViewerSettings>): ViewerSettings {
  const base = { ...DEFAULT_VIEWER_SETTINGS, ...input };
  const bg = /^#[0-9a-fA-F]{6}$/.test(base.backgroundColor) ? base.backgroundColor : '#f1f3f6';
  return {
    backgroundPreset: base.backgroundPreset,
    backgroundColor: bg,
    showGrid: Boolean(base.showGrid),
    shadowsEnabled: Boolean(base.shadowsEnabled),
    shadowIntensity: Math.max(0, Math.min(1, Number(base.shadowIntensity) || 0)),
    shadowSoftness: Math.max(0, Math.min(16, Number(base.shadowSoftness) || 0)),
    exposure: Math.max(0.1, Math.min(4, Number(base.exposure) || 1)),
    sourceUnit: base.sourceUnit,
    scaleFactor: Math.max(0.05, Math.min(1000, Number(base.scaleFactor) || 1)),
  };
}

export function sanitizeCameraSettings(input?: Partial<CameraSettings>): CameraSettings {
  const base = { ...DEFAULT_CAMERA_SETTINGS, ...input };
  const clampCoord = (v: number) => Math.max(-10000, Math.min(10000, Number(v) || 0));
  return {
    position: [
      clampCoord(base.position[0]),
      clampCoord(base.position[1]),
      clampCoord(base.position[2]),
    ],
    target: [clampCoord(base.target[0]), clampCoord(base.target[1]), clampCoord(base.target[2])],
    distance: Math.max(0.01, Math.min(50000, Number(base.distance) || 5)),
    fov: Math.max(15, Math.min(100, Math.round(Number(base.fov) || 42))),
    hasCustomInitialView: Boolean(base.hasCustomInitialView),
  };
}

export function sanitizeLightingSettings(input?: Partial<LightingSettings>): LightingSettings {
  const base = { ...DEFAULT_LIGHTING_SETTINGS, ...input };
  return {
    keyEnabled: Boolean(base.keyEnabled),
    keyIntensity: Math.max(0, Math.min(10, Number(base.keyIntensity) || 0)),
    keyColor: /^#[0-9a-fA-F]{6}$/.test(base.keyColor) ? base.keyColor : '#fff7ed',
    keyAzimuth: Math.max(0, Math.min(360, Number(base.keyAzimuth) || 0)),
    keyElevation: Math.max(0, Math.min(90, Number(base.keyElevation) || 0)),
    keyCastShadows: Boolean(base.keyCastShadows),
    fillEnabled: Boolean(base.fillEnabled),
    fillIntensity: Math.max(0, Math.min(10, Number(base.fillIntensity) || 0)),
    fillColor: /^#[0-9a-fA-F]{6}$/.test(base.fillColor) ? base.fillColor : '#e0f2fe',
  };
}

export function sanitizeEnvironmentSettings(
  input?: Partial<EnvironmentSettings>,
): EnvironmentSettings {
  const base = { ...DEFAULT_ENVIRONMENT_SETTINGS, ...input };
  return {
    preset: base.preset,
    intensity: Math.max(0, Math.min(5, Number(base.intensity) || 0)),
    rotationDeg: Math.max(0, Math.min(360, Number(base.rotationDeg) || 0)),
  };
}

export function sanitizeFloorSettings(input?: Partial<FloorSettings>): FloorSettings {
  const base = { ...DEFAULT_FLOOR_SETTINGS, ...input };
  const mode =
    base.mode === 'solid' || base.mode === 'material' || base.mode === 'custom'
      ? base.mode
      : 'solid';
  const textureFit =
    base.textureFit === 'repeat' || base.textureFit === 'fit' || base.textureFit === 'stretch'
      ? base.textureFit
      : 'repeat';
  const color = /^#[0-9a-fA-F]{6}$/.test(base.color) ? base.color.toLowerCase() : '#e5e7eb';
  const materialId = /^[a-zA-Z0-9_\-]{0,64}$/.test(base.materialId || '')
    ? base.materialId
    : 'ceramica_blanca';

  // Never persist ephemeral browser blob:/data: URLs into Firestore
  const rawUrl = (base.customTextureUrl || '').trim();
  const safeCustomUrl =
    /^https?:\/\//i.test(rawUrl) && rawUrl.length <= 2048 ? rawUrl : '';
  const safeStoragePath = safeCustomUrl
    ? (base.customTextureStoragePath || '').trim().slice(0, 400)
    : '';
  const safeTextureName = safeCustomUrl
    ? (base.customTextureName || '').trim().slice(0, 160)
    : '';

  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };

  return {
    mode: mode === 'custom' && !safeCustomUrl ? 'solid' : mode,
    visible: Boolean(base.visible),
    color,
    materialId,
    customTextureUrl: safeCustomUrl,
    customTextureStoragePath: safeStoragePath,
    customTextureName: safeTextureName,
    textureScale: Number(clamp(base.textureScale, 1, 0.1, 10).toFixed(3)),
    repeatX: Number(clamp(base.repeatX, 6, 0.25, 40).toFixed(2)),
    repeatY: Number(clamp(base.repeatY, 6, 0.25, 40).toFixed(2)),
    rotationDeg: Math.round(clamp(base.rotationDeg, 0, 0, 360)),
    textureFit,
    roughness: Number(clamp(base.roughness, 0.65, 0, 1).toFixed(3)),
    metalness: Number(clamp(base.metalness, 0, 0, 1).toFixed(3)),
    reflectivity: Number(clamp(base.reflectivity, 0.45, 0, 2).toFixed(3)),
  };
}

export async function uploadCustomFloorTexture(
  projectId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<{ storagePath: string; downloadUrl: string; fileName: string }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Iniciá sesión para subir la textura de piso personalizada a Storage.');
  }

  assertFileWithinStorageLimit(file.name, file.size, STORAGE_UPLOAD_LIMITS.imageBytes);
  const dims = await readImageDimensions(file);
  const safeName = file.name.replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 120);
  const storagePath = `users/${user.uid}/projects/${projectId}/environment/floor/${Date.now().toString(36)}_${safeName}`;
  const contentType = dims.detectedMime || file.type || 'image/png';

  try {
    const downloadUrl = await uploadFileToStorage(storagePath, file, contentType, (loaded) => {
      const pct = Math.min(99, Math.round((loaded / Math.max(1, file.size)) * 100));
      onProgress?.(pct);
    });

    onProgress?.(100);
    return {
      storagePath,
      downloadUrl,
      fileName: file.name.slice(0, 160),
    };
  } catch (err) {
    throw new Error(formatStorageErrorMessage(err, `"${file.name}"`));
  }
}

export async function deleteCustomFloorTexture(storagePath: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Ignore missing Storage object
  }
}

export function sanitizePlatformSettings(input?: Partial<PlatformSettings>): PlatformSettings {
  const base = { ...DEFAULT_PLATFORM_SETTINGS, ...input };
  const shape =
    base.shape === 'circle' ||
    base.shape === 'ellipse' ||
    base.shape === 'square' ||
    base.shape === 'rectangle' ||
    base.shape === 'rounded_rectangle' ||
    base.shape === 'triangle' ||
    base.shape === 'organic'
      ? base.shape
      : 'circle';
  const dimensionUnit =
    base.dimensionUnit === 'mm' || base.dimensionUnit === 'cm' || base.dimensionUnit === 'm'
      ? base.dimensionUnit
      : 'm';
  const edgeStyle =
    base.edgeStyle === 'sharp' || base.edgeStyle === 'smooth' || base.edgeStyle === 'bevel'
      ? base.edgeStyle
      : 'bevel';
  const mode =
    base.mode === 'solid' || base.mode === 'material' || base.mode === 'custom'
      ? base.mode
      : 'solid';
  const textureFit =
    base.textureFit === 'repeat' || base.textureFit === 'fit' || base.textureFit === 'stretch'
      ? base.textureFit
      : 'repeat';
  const color = /^#[0-9a-fA-F]{6}$/.test(base.color) ? base.color.toLowerCase() : '#eae7e1';
  const materialId = /^[a-zA-Z0-9_\-]{0,64}$/.test(base.materialId || '')
    ? base.materialId
    : 'terrazo_beige';

  const rawUrl = (base.customTextureUrl || '').trim();
  const safeCustomUrl =
    /^https?:\/\//i.test(rawUrl) && rawUrl.length <= 2048 ? rawUrl : '';
  const safeStoragePath = safeCustomUrl
    ? (base.customTextureStoragePath || '').trim().slice(0, 400)
    : '';
  const safeTextureName = safeCustomUrl
    ? (base.customTextureName || '').trim().slice(0, 160)
    : '';

  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };

  return {
    visible: Boolean(base.visible),
    shape,
    dimensionUnit,
    width: Number(clamp(base.width, 3.2, 0.15, 30000).toFixed(3)),
    depth: Number(clamp(base.depth, 3.2, 0.15, 30000).toFixed(3)),
    thickness: Number(clamp(base.thickness, 0.08, 0.005, 2500).toFixed(3)),
    lockAspectRatio: Boolean(base.lockAspectRatio),
    edgeStyle,
    cornerRadius: Number(clamp(base.cornerRadius, 0.24, 0, 15000).toFixed(3)),
    organicLobes: Math.round(clamp(base.organicLobes, 5, 3, 8)),
    organicIrregularity: Number(clamp(base.organicIrregularity, 0.16, 0, 0.38).toFixed(3)),
    elevation: Number(clamp(base.elevation, 0, -10000, 10000).toFixed(3)),
    posX: Number(clamp(base.posX, 0, -10000, 10000).toFixed(3)),
    posZ: Number(clamp(base.posZ, 0, -10000, 10000).toFixed(3)),
    rotationDeg: Math.round(clamp(base.rotationDeg, 0, -360, 360)),
    mode: mode === 'custom' && !safeCustomUrl ? 'solid' : mode,
    color,
    materialId,
    customTextureUrl: safeCustomUrl,
    customTextureStoragePath: safeStoragePath,
    customTextureName: safeTextureName,
    textureScale: Number(clamp(base.textureScale, 1, 0.1, 10).toFixed(3)),
    repeatX: Number(clamp(base.repeatX, 3, 0.25, 40).toFixed(2)),
    repeatY: Number(clamp(base.repeatY, 3, 0.25, 40).toFixed(2)),
    textureRotationDeg: Math.round(clamp(base.textureRotationDeg, 0, 0, 360)),
    textureFit,
    roughness: Number(clamp(base.roughness, 0.58, 0, 1).toFixed(3)),
    metalness: Number(clamp(base.metalness, 0, 0, 1).toFixed(3)),
    reflectivity: Number(clamp(base.reflectivity, 0.48, 0, 2).toFixed(3)),
    receiveShadow: Boolean(base.receiveShadow),
    castShadow: Boolean(base.castShadow),
  };
}

export function sanitizeWallSettings(input?: Partial<WallSettings>): WallSettings {
  const base = { ...DEFAULT_WALL_SETTINGS, ...input };
  const mode =
    base.mode === 'solid' || base.mode === 'material' || base.mode === 'custom'
      ? base.mode
      : 'solid';
  const textureFit =
    base.textureFit === 'repeat' || base.textureFit === 'fit' || base.textureFit === 'stretch'
      ? base.textureFit
      : 'repeat';
  const color = /^#[0-9a-fA-F]{6}$/.test(base.color) ? base.color.toLowerCase() : '#faf6f0';
  const materialId = /^[a-zA-Z0-9_\-]{0,64}$/.test(base.materialId || '')
    ? base.materialId
    : 'pared_hormigon_arq';

  const rawUrl = (base.customTextureUrl || '').trim();
  const safeCustomUrl =
    /^https?:\/\//i.test(rawUrl) && rawUrl.length <= 2048 ? rawUrl : '';
  const safeStoragePath = safeCustomUrl
    ? (base.customTextureStoragePath || '').trim().slice(0, 400)
    : '';
  const safeTextureName = safeCustomUrl
    ? (base.customTextureName || '').trim().slice(0, 160)
    : '';

  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };

  return {
    mode: mode === 'custom' && !safeCustomUrl ? 'solid' : mode,
    visible: Boolean(base.visible),
    color,
    materialId,
    customTextureUrl: safeCustomUrl,
    customTextureStoragePath: safeStoragePath,
    customTextureName: safeTextureName,
    textureScale: Number(clamp(base.textureScale, 1, 0.1, 10).toFixed(3)),
    repeatX: Number(clamp(base.repeatX, 6, 0.25, 40).toFixed(2)),
    repeatY: Number(clamp(base.repeatY, 6, 0.25, 40).toFixed(2)),
    rotationDeg: Math.round(clamp(base.rotationDeg, 0, 0, 360)),
    textureFit,
    roughness: Number(clamp(base.roughness, 0.78, 0, 1).toFixed(3)),
    metalness: Number(clamp(base.metalness, 0, 0, 1).toFixed(3)),
    reflectivity: Number(clamp(base.reflectivity, 0.28, 0, 2).toFixed(3)),
    blur: Math.round(clamp(base.blur, 0, 0, 100)),
  };
}

export function sanitizeSceneBackdropSettings(
  input?: Partial<SceneBackdropSettings>,
): SceneBackdropSettings {
  const base = { ...DEFAULT_SCENE_BACKDROP_SETTINGS, ...input };
  const category =
    base.category === 'Interiores' ||
    base.category === 'Exteriores' ||
    base.category === 'Industriales'
      ? base.category
      : 'Interiores';
  const imageFit =
    base.imageFit === 'cover' || base.imageFit === 'contain' || base.imageFit === 'manual'
      ? base.imageFit
      : 'cover';
  const sceneId = /^[a-zA-Z0-9_\-]{0,64}$/.test(base.sceneId || '') ? base.sceneId : '';

  const rawUrl = (base.customImageUrl || '').trim();
  const safeCustomUrl =
    /^https?:\/\//i.test(rawUrl) && rawUrl.length <= 2048 ? rawUrl : '';
  const safeStoragePath = safeCustomUrl
    ? (base.customImageStoragePath || '').trim().slice(0, 400)
    : '';
  const safeImageName = safeCustomUrl
    ? (base.customImageName || '').trim().slice(0, 160)
    : '';

  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };

  return {
    visible: Boolean(base.visible) && (Boolean(sceneId) || Boolean(safeCustomUrl)),
    sceneId,
    category,
    customImageUrl: safeCustomUrl,
    customImageStoragePath: safeStoragePath,
    customImageName: safeImageName,
    imageFit,
    posX: Math.round(clamp(base.posX, 0, -100, 100)),
    posY: Math.round(clamp(base.posY, 0, -100, 100)),
    zoom: Number(clamp(base.zoom, 1, 0.5, 3).toFixed(2)),
    backgroundBlur: Math.round(clamp(base.backgroundBlur, 0, 0, 100)),
  };
}

function normalizeUsages(usages?: EnvironmentSurfaceTarget[]): EnvironmentSurfaceTarget[] {
  const allowed: EnvironmentSurfaceTarget[] = ['floor', 'wall', 'scene', 'platform'];
  const unique = new Set<EnvironmentSurfaceTarget>();
  (usages || []).forEach((u) => {
    if (allowed.includes(u)) unique.add(u);
  });
  return Array.from(unique);
}

export async function listProjectGalleryImages(
  projectId: string,
): Promise<PersonalGalleryImage[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = `projects/${projectId}/galleryImages`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'galleryImages'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PersonalGalleryImage);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface UploadGalleryMetadata {
  originKind?: 'local' | 'web';
  webSource?: string;
  sourceUrl?: string;
  author?: string;
  license?: string;
}

function formatStorageErrorMessage(err: unknown, contextLabel: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const safeMsg = getSafeErrorMessage(err, 'No se pudo completar la operación.');

  if (
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    (code === 'storage/unknown' && /404|not found/i.test(safeMsg))
  ) {
    return `Firebase Storage no está habilitado o su bucket no existe en el proyecto (${contextLabel}).`;
  }
  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
    return `Permisos insuficientes en Firebase Storage (${contextLabel}).`;
  }
  if (code === 'storage/quota-exceeded') {
    return `Se superó la cuota de Firebase Storage (${contextLabel}).`;
  }
  return `Error al subir ${contextLabel} a Firebase Storage: ${safeMsg}`;
}

export async function uploadGalleryImage(
  projectId: string,
  file: File,
  initialUsage?: EnvironmentSurfaceTarget,
  onProgress?: (percent: number) => void,
  metadata?: UploadGalleryMetadata,
): Promise<PersonalGalleryImage> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Iniciá sesión para guardar imágenes en MY GALLERY.');
  }

  assertFileWithinStorageLimit(file.name, file.size, STORAGE_UPLOAD_LIMITS.imageBytes);
  const imageId = makeSafeId('gal');
  const safeName = file.name.replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 120);
  const storagePath = `users/${user.uid}/projects/${projectId}/gallery/${imageId}_${safeName}`;
  const dims = await readImageDimensions(file);
  const mimeType = (dims.detectedMime || file.type || 'image/png').slice(0, 120);

  let finalStoragePath = storagePath;
  let finalDownloadUrl = '';

  try {
    finalDownloadUrl = await uploadFileToStorage(storagePath, file, mimeType, (loaded) => {
      const pct = Math.min(96, Math.round((loaded / Math.max(1, file.size)) * 96));
      onProgress?.(pct);
    });
  } catch (storageErr) {
    // For web-sourced HTTPS images, keep the verified remote sourceUrl as durable URL when Storage bucket is unavailable
    if (
      metadata?.originKind === 'web' &&
      metadata.sourceUrl &&
      /^https:\/\//i.test(metadata.sourceUrl) &&
      metadata.sourceUrl.length <= 2048
    ) {
      finalStoragePath = `web/${imageId}`.slice(0, 400);
      finalDownloadUrl = metadata.sourceUrl;
      onProgress?.(96);
    } else {
      throw new Error(formatStorageErrorMessage(storageErr, `"${file.name}"`));
    }
  }

  const usages = normalizeUsages(initialUsage ? [initialUsage] : []);
  const originKind = metadata?.originKind === 'web' ? 'web' : 'local';
  const payload: PersonalGalleryImage = {
    id: imageId,
    projectId,
    ownerId: user.uid,
    fileName: file.name.slice(0, 160) || safeName,
    storagePath: finalStoragePath,
    downloadUrl: finalDownloadUrl,
    mimeType,
    sizeBytes: file.size,
    width: Math.max(1, Math.round(dims.width)),
    height: Math.max(1, Math.round(dims.height)),
    usages,
    originKind,
    ...(metadata?.webSource ? { webSource: metadata.webSource.slice(0, 64) } : {}),
    ...(metadata?.sourceUrl ? { sourceUrl: metadata.sourceUrl.slice(0, 2048) } : {}),
    ...(metadata?.author ? { author: metadata.author.slice(0, 160) } : {}),
    ...(metadata?.license ? { license: metadata.license.slice(0, 80) } : {}),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'galleryImages', imageId), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    onProgress?.(100);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}/galleryImages/${imageId}`);
  }
}

export async function updateGalleryImageUsages(
  projectId: string,
  imageId: string,
  usages: EnvironmentSurfaceTarget[],
): Promise<EnvironmentSurfaceTarget[]> {
  const cleaned = normalizeUsages(usages);
  try {
    await updateDoc(doc(db, 'projects', projectId, 'galleryImages', imageId), {
      usages: cleaned,
      updatedAt: serverTimestamp(),
    });
    return cleaned;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}/galleryImages/${imageId}`);
  }
}

export async function deleteGalleryImage(
  projectId: string,
  image: Pick<PersonalGalleryImage, 'id' | 'storagePath'>,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'galleryImages', image.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}/galleryImages/${image.id}`);
  }
  if (isRealStoragePath(image.storagePath)) {
    await deleteStoragePathsBestEffort([image.storagePath]);
  }
}

export async function listEnvironmentPresets(
  projectId: string,
): Promise<EnvironmentCombinationPreset[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = `projects/${projectId}/presets`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'presets'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as EnvironmentCombinationPreset);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveEnvironmentPreset(
  projectId: string,
  input: {
    name: string;
    description?: string;
    floorSettings: FloorSettings;
    platformSettings?: PlatformSettings;
    wallSettings: WallSettings;
    sceneBackdropSettings: SceneBackdropSettings;
  },
): Promise<EnvironmentCombinationPreset> {
  const user = auth.currentUser;
  if (!user) throw new Error('Iniciá sesión para guardar combinaciones de ambiente.');

  const presetId = makeSafeId('pre');
  const payload = {
    id: presetId,
    projectId,
    ownerId: user.uid,
    name: input.name.trim().slice(0, 80) || 'Combinación de ambiente',
    description: (input.description || '').trim().slice(0, 200),
    floorSettings: sanitizeFloorSettings(input.floorSettings),
    platformSettings: sanitizePlatformSettings(input.platformSettings),
    wallSettings: sanitizeWallSettings(input.wallSettings),
    sceneBackdropSettings: sanitizeSceneBackdropSettings(input.sceneBackdropSettings),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'presets', presetId), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}/presets/${presetId}`);
  }
}

export async function deleteEnvironmentPreset(
  projectId: string,
  presetId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'presets', presetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}/presets/${presetId}`);
  }
}

export interface SaveProjectInput {
  name: string;
  category?: string;
  authorName?: string;
  description: string;
  documentation?: string;
  isPublic?: boolean;
  bundle: ModelBundle;
  stats: LoadedModelStats;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  transformSettings?: ModelTransformSettings;
  viewerSettings?: ViewerSettings;
  cameraSettings?: CameraSettings;
  lightingSettings?: LightingSettings;
  environmentSettings?: EnvironmentSettings;
  floorSettings?: FloorSettings;
  platformSettings?: PlatformSettings;
  wallSettings?: WallSettings;
  sceneBackdropSettings?: SceneBackdropSettings;
  orientedBounds?: { width: number; height: number; depth: number };
  onUploadProgress?: (percent: number, label: string) => void;
}

function uploadFileToStorage(
  storagePath: string,
  file: File,
  contentType: string,
  onProgress: (loadedBytes: number) => void,
): Promise<string> {
  const storageRef = ref(storage, storagePath);
  const task = uploadBytesResumable(storageRef, file, {
    contentType,
    customMetadata: {
      originalName: file.name,
    },
  });

  return new Promise((resolve, reject) => {
    task.on(
      'state_changed',
      (snapshot) => {
        onProgress(snapshot.bytesTransferred);
      },
      (error) => {
        reject(error);
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      },
    );
  });
}

/**
 * Uploads all original 3D files (primary model + companion MTL/BIN/textures)
 * to Firebase Storage preserving relative paths, then creates the private editor
 * draft in Firestore (`projects/{projectId}`) with a permanent shareId.
 */
export async function saveModelProjectToFirebase(
  input: SaveProjectInput,
): Promise<SavedProject> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión con Google para guardar el proyecto en Firebase.');
  }

  const projectId = makeSafeId('proj');
  const shareId = generatePermanentShareId();
  const shareUsername = deriveShareUsername(user.email, user.displayName, user.uid);
  const isPublic = input.isPublic ?? false;
  const storagePrefix = `users/${user.uid}/projects/${projectId}`;

  const allLocalAssets = [input.bundle.primaryAsset, ...input.bundle.companions];
  for (const local of allLocalAssets) {
    assertFileWithinStorageLimit(
      local.relativePath,
      local.sizeBytes,
      STORAGE_UPLOAD_LIMITS.modelAssetBytes,
    );
  }
  const totalBytes = Math.max(
    1,
    allLocalAssets.reduce((sum, item) => sum + item.sizeBytes, 0),
  );
  const loadedByIndex = new Array<number>(allLocalAssets.length).fill(0);

  const reportAggregateProgress = (currentFileName: string) => {
    const loadedSum = loadedByIndex.reduce((a, b) => a + b, 0);
    const pct = Math.min(95, Math.round((loadedSum / totalBytes) * 90));
    input.onUploadProgress?.(pct, `Subiendo a Storage: ${currentFileName}`);
  };

  const uploadedAssets: SavedProjectAsset[] = [];
  const uploadedStoragePaths: string[] = [];

  for (let i = 0; i < allLocalAssets.length; i++) {
    const local = allLocalAssets[i];
    const cleanRel = local.relativePath.replace(/^\/+/, '');
    const storagePath = `${storagePrefix}/${cleanRel}`;

    let downloadUrl: string;
    try {
      downloadUrl = await uploadFileToStorage(
        storagePath,
        local.file,
        local.mimeType,
        (bytes) => {
          loadedByIndex[i] = bytes;
          reportAggregateProgress(local.fileName);
        },
      );
      uploadedStoragePaths.push(storagePath);
    } catch (err) {
      await deleteStoragePathsBestEffort(uploadedStoragePaths);
      throw new Error(formatStorageErrorMessage(err, `"${local.relativePath}"`));
    }

    uploadedAssets.push({
      id: makeSafeId(`ast_${i}`),
      projectId,
      ownerId: user.uid,
      isPublic,
      role: local.role,
      fileName: local.fileName,
      relativePath: cleanRel,
      storagePath,
      downloadUrl,
      mimeType: local.mimeType,
      sizeBytes: local.sizeBytes,
    });
  }

  const primaryUploaded = uploadedAssets[0];
  input.onUploadProgress?.(96, 'Guardando borrador del estudio en Firestore...');

  const trimmedName = input.name.trim().slice(0, 120) || input.bundle.primaryAsset.fileName;
  const trimmedCategory = (input.category ?? '').trim().slice(0, 64);
  const trimmedAuthor = (input.authorName ?? user.displayName ?? shareUsername)
    .trim()
    .slice(0, 120);
  const trimmedDescription = input.description.trim().slice(0, 500);
  const trimmedDocs = (input.documentation ?? '').trim().slice(0, 4000);

  const transform = input.transformSettings ?? DEFAULT_TRANSFORM_SETTINGS;
  const safeStlColor = /^#[0-9a-fA-F]{6}$/.test(transform.stlColor) ? transform.stlColor : '';
  const bounds = input.orientedBounds ?? input.stats.rawBounds;

  const viewerSettings = sanitizeViewerSettings({
    ...input.viewerSettings,
    sourceUnit: input.sourceUnit,
    scaleFactor: input.scaleFactor,
  });
  const cameraSettings = sanitizeCameraSettings(input.cameraSettings);
  const lightingSettings = sanitizeLightingSettings(input.lightingSettings);
  const environmentSettings = sanitizeEnvironmentSettings(input.environmentSettings);
  const floorSettings = sanitizeFloorSettings(input.floorSettings);
  const platformSettings = sanitizePlatformSettings(input.platformSettings);
  const wallSettings = sanitizeWallSettings(input.wallSettings);
  const sceneBackdropSettings = sanitizeSceneBackdropSettings(input.sceneBackdropSettings);

  const projectDocData = {
    id: projectId,
    ownerId: user.uid,
    shareUsername,
    shareId,
    studioVersion: 2,
    isPublic,
    publicationStatus: 'draft' as PublicationStatus,
    draftVersion: 1,
    publishedVersion: 0,
    publishedAt: null,
    name: trimmedName,
    category: trimmedCategory,
    authorName: trimmedAuthor,
    description: trimmedDescription,
    documentation: trimmedDocs,
    format: input.bundle.format,
    sourceUnit: input.sourceUnit,
    scaleFactor: input.scaleFactor,
    orientationProfile: transform.orientationProfile,
    rotationX: Math.max(-360, Math.min(360, Math.round(transform.rotationX))),
    rotationY: Math.max(-360, Math.min(360, Math.round(transform.rotationY))),
    rotationZ: Math.max(-360, Math.min(360, Math.round(transform.rotationZ))),
    centerModel: Boolean(transform.centerModel),
    alignToBase: Boolean(transform.alignToBase),
    stlColor: safeStlColor,
    storagePrefix,
    primaryFileName: primaryUploaded.fileName,
    primaryFilePath: primaryUploaded.relativePath,
    primaryStoragePath: primaryUploaded.storagePath,
    primaryDownloadUrl: primaryUploaded.downloadUrl,
    primarySizeBytes: primaryUploaded.sizeBytes,
    hasMtl: input.bundle.hasMtl,
    companionCount: input.bundle.companions.length,
    meshCount: input.stats.meshCount,
    vertexCount: input.stats.vertexCount,
    triangleCount: input.stats.triangleCount,
    boundsWidth: Number(bounds.width.toFixed(4)),
    boundsHeight: Number(bounds.height.toFixed(4)),
    boundsDepth: Number(bounds.depth.toFixed(4)),
    viewerSettings,
    cameraSettings,
    lightingSettings,
    environmentSettings,
    floorSettings,
    platformSettings,
    wallSettings,
    sceneBackdropSettings,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId), projectDocData);

    const ops: FirestoreBatchOp[] = uploadedAssets.map((asset) => ({
      type: 'set',
      ref: doc(db, 'projects', projectId, 'assets', asset.id),
      data: {
        ...asset,
        createdAt: serverTimestamp(),
      },
    }));
    await commitFirestoreBatchChunks(ops);
  } catch (err) {
    await deleteStoragePathsBestEffort(uploadedStoragePaths);
    handleFirestoreError(err, OperationType.WRITE, `projects/${projectId}`);
  }

  input.onUploadProgress?.(100, 'Borrador guardado correctamente');

  return {
    ...projectDocData,
    assets: uploadedAssets,
  };
}

export async function listUserProjects(): Promise<SavedProject[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];

  const path = 'projects';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SavedProject);
  } catch (err) {
    try {
      const qFallback = query(collection(db, path), where('ownerId', '==', uid), limit(30));
      const snap = await getDocs(qFallback);
      return snap.docs.map((d) => d.data() as SavedProject);
    } catch (innerErr) {
      handleFirestoreError(innerErr ?? err, OperationType.LIST, path);
    }
  }
}

export async function fetchProjectAssets(projectId: string): Promise<SavedProjectAsset[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];

  const path = `projects/${projectId}/assets`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'assets'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SavedProjectAsset);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchProjectFolders(projectId: string): Promise<ProjectFolder[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = `projects/${projectId}/folders`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'folders'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ProjectFolder)
      .sort((a, b) => a.order - b.order);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchProjectFolderItems(projectId: string): Promise<FolderItem[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = `projects/${projectId}/items`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'items'),
      where('ownerId', '==', uid),
      limit(500),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as FolderItem)
      .sort((a, b) => a.order - b.order);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchEditorProjectById(projectId: string): Promise<{
  project: SavedProject;
  assets: SavedProjectAsset[];
  folders: ProjectFolder[];
  items: FolderItem[];
}> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Debes iniciar sesión para abrir el editor del proyecto.');
  }

  const path = `projects/${projectId}`;
  let snap;
  try {
    snap = await getDoc(doc(db, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!snap.exists()) {
    throw new Error('No se encontró el proyecto solicitado.');
  }
  const project = snap.data() as SavedProject;
  if (project.ownerId !== uid) {
    throw new Error('No tienes permisos de editor sobre este proyecto.');
  }

  const [assets, folders, items] = await Promise.all([
    fetchProjectAssets(projectId),
    fetchProjectFolders(projectId),
    fetchProjectFolderItems(projectId),
  ]);

  return { project, assets, folders, items };
}

export interface SaveEditorDraftInput {
  name: string;
  category: string;
  authorName: string;
  description: string;
  documentation: string;
  isPublic: boolean;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  transformSettings: ModelTransformSettings;
  viewerSettings: ViewerSettings;
  cameraSettings: CameraSettings;
  lightingSettings: LightingSettings;
  environmentSettings: EnvironmentSettings;
  floorSettings?: FloorSettings;
  platformSettings?: PlatformSettings;
  wallSettings?: WallSettings;
  sceneBackdropSettings?: SceneBackdropSettings;
  orientedBounds?: { width: number; height: number; depth: number };
  publicationStatus: PublicationStatus;
  draftVersion: number;
  shareId?: string;
}

export async function saveEditorDraftState(
  projectId: string,
  input: SaveEditorDraftInput,
): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Iniciá sesión para guardar cambios del borrador.');
  }

  const safeStlColor = /^#[0-9a-fA-F]{6}$/.test(input.transformSettings.stlColor)
    ? input.transformSettings.stlColor
    : '';
  const ensuredShareId = input.shareId || generatePermanentShareId();

  const payload: Record<string, unknown> = {
    studioVersion: 2,
    shareId: ensuredShareId,
    name: input.name.trim().slice(0, 120) || 'Proyecto 3D',
    category: input.category.trim().slice(0, 64),
    authorName: input.authorName.trim().slice(0, 120),
    description: input.description.trim().slice(0, 500),
    documentation: input.documentation.trim().slice(0, 4000),
    isPublic: Boolean(input.isPublic),
    sourceUnit: input.sourceUnit,
    scaleFactor: input.scaleFactor,
    orientationProfile: input.transformSettings.orientationProfile,
    rotationX: Math.max(-360, Math.min(360, Math.round(input.transformSettings.rotationX))),
    rotationY: Math.max(-360, Math.min(360, Math.round(input.transformSettings.rotationY))),
    rotationZ: Math.max(-360, Math.min(360, Math.round(input.transformSettings.rotationZ))),
    centerModel: Boolean(input.transformSettings.centerModel),
    alignToBase: Boolean(input.transformSettings.alignToBase),
    stlColor: safeStlColor,
    viewerSettings: sanitizeViewerSettings({
      ...input.viewerSettings,
      sourceUnit: input.sourceUnit,
      scaleFactor: input.scaleFactor,
    }),
    cameraSettings: sanitizeCameraSettings(input.cameraSettings),
    lightingSettings: sanitizeLightingSettings(input.lightingSettings),
    environmentSettings: sanitizeEnvironmentSettings(input.environmentSettings),
    floorSettings: sanitizeFloorSettings(input.floorSettings),
    platformSettings: sanitizePlatformSettings(input.platformSettings),
    wallSettings: sanitizeWallSettings(input.wallSettings),
    sceneBackdropSettings: sanitizeSceneBackdropSettings(input.sceneBackdropSettings),
    publicationStatus: input.publicationStatus,
    draftVersion: Math.max(1, Math.round(input.draftVersion)),
    updatedAt: serverTimestamp(),
  };

  if (input.orientedBounds) {
    payload.boundsWidth = Number(input.orientedBounds.width.toFixed(4));
    payload.boundsHeight = Number(input.orientedBounds.height.toFixed(4));
    payload.boundsDepth = Number(input.orientedBounds.depth.toFixed(4));
  }

  try {
    await updateDoc(doc(db, 'projects', projectId), payload);
    return ensuredShareId;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
  }
}

export async function replaceProjectModelAssets(
  projectId: string,
  storagePrefix: string,
  bundle: ModelBundle,
  stats: LoadedModelStats,
  orientedBounds: { width: number; height: number; depth: number },
  draftVersion: number,
  onUploadProgress?: (percent: number, label: string) => void,
): Promise<{
  primaryFileName: string;
  primaryFilePath: string;
  primaryStoragePath: string;
  primaryDownloadUrl: string;
  primarySizeBytes: number;
  assets: SavedProjectAsset[];
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sesión requerida para reemplazar el modelo.');

  const oldAssets = await fetchProjectAssets(projectId);
  const protectedPaths = await getPublishedProtectedAssetPaths(projectId, user.uid);
  const allLocalAssets = [bundle.primaryAsset, ...bundle.companions];
  for (const local of allLocalAssets) {
    assertFileWithinStorageLimit(
      local.relativePath,
      local.sizeBytes,
      STORAGE_UPLOAD_LIMITS.modelAssetBytes,
    );
  }
  const totalBytes = Math.max(
    1,
    allLocalAssets.reduce((sum, item) => sum + item.sizeBytes, 0),
  );
  const loadedByIndex = new Array<number>(allLocalAssets.length).fill(0);
  const versionTag = `v_${Date.now().toString(36)}`;

  const uploadedAssets: SavedProjectAsset[] = [];
  const newlyUploadedPaths: string[] = [];
  for (let i = 0; i < allLocalAssets.length; i++) {
    const local = allLocalAssets[i];
    const cleanRel = local.relativePath.replace(/^\/+/, '');
    const storagePath = `${storagePrefix}/${versionTag}/${cleanRel}`;
    try {
      const downloadUrl = await uploadFileToStorage(
        storagePath,
        local.file,
        local.mimeType,
        (bytes) => {
          loadedByIndex[i] = bytes;
          const sum = loadedByIndex.reduce((a, b) => a + b, 0);
          onUploadProgress?.(
            Math.min(90, Math.round((sum / totalBytes) * 90)),
            `Subiendo nuevo modelo: ${local.fileName}`,
          );
        },
      );
      newlyUploadedPaths.push(storagePath);
      uploadedAssets.push({
        id: makeSafeId(`ast_${i}`),
        projectId,
        ownerId: user.uid,
        isPublic: false,
        role: local.role,
        fileName: local.fileName,
        relativePath: cleanRel,
        storagePath,
        downloadUrl,
        mimeType: local.mimeType,
        sizeBytes: local.sizeBytes,
      });
    } catch (err) {
      await deleteStoragePathsBestEffort(newlyUploadedPaths);
      throw new Error(formatStorageErrorMessage(err, `"${local.relativePath}"`));
    }
  }

  const primary = uploadedAssets[0];
  try {
    const ops: FirestoreBatchOp[] = [
      ...oldAssets.map((oldAsset) => ({
        type: 'delete' as const,
        ref: doc(db, 'projects', projectId, 'assets', oldAsset.id),
      })),
      ...uploadedAssets.map((asset) => ({
        type: 'set' as const,
        ref: doc(db, 'projects', projectId, 'assets', asset.id),
        data: {
          ...asset,
          createdAt: serverTimestamp(),
        },
      })),
      {
        type: 'update',
        ref: doc(db, 'projects', projectId),
        data: {
          format: bundle.format,
          primaryFileName: primary.fileName,
          primaryFilePath: primary.relativePath,
          primaryStoragePath: primary.storagePath,
          primaryDownloadUrl: primary.downloadUrl,
          primarySizeBytes: primary.sizeBytes,
          hasMtl: bundle.hasMtl,
          companionCount: bundle.companions.length,
          meshCount: stats.meshCount,
          vertexCount: stats.vertexCount,
          triangleCount: stats.triangleCount,
          boundsWidth: Number(orientedBounds.width.toFixed(4)),
          boundsHeight: Number(orientedBounds.height.toFixed(4)),
          boundsDepth: Number(orientedBounds.depth.toFixed(4)),
          publicationStatus: 'pending_changes',
          draftVersion,
          updatedAt: serverTimestamp(),
        },
      },
    ];
    await commitFirestoreBatchChunks(ops);
  } catch (err) {
    await deleteStoragePathsBestEffort(newlyUploadedPaths);
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
  }

  // Clean up obsolete Storage files that are not used by the new model or live published snapshot
  const newPathSet = new Set(newlyUploadedPaths);
  const obsoleteOldPaths = oldAssets
    .map((a) => a.storagePath)
    .filter((p) => isRealStoragePath(p) && !newPathSet.has(p) && !protectedPaths.has(p));
  void deleteStoragePathsBestEffort(obsoleteOldPaths);

  onUploadProgress?.(100, 'Modelo reemplazado en el borrador');
  return {
    primaryFileName: primary.fileName,
    primaryFilePath: primary.relativePath,
    primaryStoragePath: primary.storagePath,
    primaryDownloadUrl: primary.downloadUrl,
    primarySizeBytes: primary.sizeBytes,
    assets: uploadedAssets,
  };
}

// ==========================================
// FOLDERS & DOCUMENTATION ITEMS (CRUD)
// ==========================================

export async function createProjectFolder(
  projectId: string,
  input: { name: string; icon: FolderIconId; order: number },
): Promise<ProjectFolder> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sesión requerida.');

  const folderId = makeSafeId('fld');
  const trimmedName = input.name.trim().slice(0, 80) || 'Nueva carpeta';
  const payload = {
    id: folderId,
    projectId,
    ownerId: user.uid,
    name: trimmedName,
    icon: input.icon,
    order: Math.max(0, Math.round(input.order)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'folders', folderId), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}/folders/${folderId}`);
  }
}

export async function updateProjectFolder(
  projectId: string,
  folderId: string,
  updates: { name: string; icon: FolderIconId; order: number },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'projects', projectId, 'folders', folderId), {
      name: updates.name.trim().slice(0, 80) || 'Carpeta',
      icon: updates.icon,
      order: Math.max(0, Math.round(updates.order)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}/folders/${folderId}`);
  }
}

export async function reorderProjectFolders(
  projectId: string,
  orderedFolders: ProjectFolder[],
): Promise<void> {
  try {
    const ops: FirestoreBatchOp[] = orderedFolders.map((folder, index) => ({
      type: 'update',
      ref: doc(db, 'projects', projectId, 'folders', folder.id),
      data: {
        order: index,
        updatedAt: serverTimestamp(),
      },
    }));
    await commitFirestoreBatchChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}/folders`);
  }
}

export async function deleteProjectFolder(
  projectId: string,
  folderId: string,
  itemsInFolder: FolderItem[],
): Promise<void> {
  const uid = auth.currentUser?.uid || '';
  const candidatePaths = itemsInFolder
    .map((item) => item.storagePath)
    .filter((p): p is string => isRealStoragePath(p));
  const publishedUsed = uid
    ? await isStoragePathUsedByPublishedItems(projectId, uid, candidatePaths)
    : new Set<string>();

  try {
    const ops: FirestoreBatchOp[] = [
      ...itemsInFolder.map((item) => ({
        type: 'delete' as const,
        ref: doc(db, 'projects', projectId, 'items', item.id),
      })),
      {
        type: 'delete',
        ref: doc(db, 'projects', projectId, 'folders', folderId),
      },
    ];
    await commitFirestoreBatchChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}/folders/${folderId}`);
  }

  const removablePaths = candidatePaths.filter((p) => !publishedUsed.has(p));
  void deleteStoragePathsBestEffort(removablePaths);
}

export async function uploadFolderFileItem(
  projectId: string,
  folderId: string,
  file: File,
  itemType: Exclude<FolderItemType, 'text'>,
  order: number,
  onProgress?: (percent: number) => void,
): Promise<FolderItem> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sesión requerida.');

  assertFileWithinStorageLimit(file.name, file.size, STORAGE_UPLOAD_LIMITS.documentBytes);
  const itemId = makeSafeId('itm');
  const safeName = file.name.replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 120);
  const storagePath = `users/${user.uid}/projects/${projectId}/docs/${folderId}/${itemId}_${safeName}`;
  const mimeType =
    file.type || (itemType === 'pdf' ? 'application/pdf' : 'image/png');

  let downloadUrl = '';
  try {
    downloadUrl = await uploadFileToStorage(storagePath, file, mimeType, (loaded) => {
      const pct = Math.min(99, Math.round((loaded / Math.max(1, file.size)) * 100));
      onProgress?.(pct);
    });
  } catch (err) {
    throw new Error(formatStorageErrorMessage(err, `"${file.name}"`));
  }

  const payload = {
    id: itemId,
    projectId,
    folderId,
    ownerId: user.uid,
    name: file.name.slice(0, 160),
    type: itemType,
    storagePath,
    downloadUrl,
    mimeType: mimeType.slice(0, 120),
    sizeBytes: file.size,
    title: file.name.replace(/\.[^/.]+$/, '').slice(0, 160),
    content: '',
    allowDownload: true,
    order: Math.max(0, Math.round(order)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'items', itemId), payload);
    onProgress?.(100);
    return payload;
  } catch (err) {
    await deleteStoragePathsBestEffort([storagePath]);
    handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}/items/${itemId}`);
  }
}

export async function createFolderTextItem(
  projectId: string,
  folderId: string,
  input: { title: string; content: string; order: number },
): Promise<FolderItem> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sesión requerida.');

  const itemId = makeSafeId('itm');
  const title = input.title.trim().slice(0, 160) || 'Nota técnica';
  const content = input.content.trim().slice(0, 20000);

  const payload = {
    id: itemId,
    projectId,
    folderId,
    ownerId: user.uid,
    name: title,
    type: 'text' as FolderItemType,
    storagePath: '',
    downloadUrl: '',
    mimeType: 'text/plain',
    sizeBytes: content.length,
    title,
    content,
    allowDownload: false,
    order: Math.max(0, Math.round(input.order)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'items', itemId), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}/items/${itemId}`);
  }
}

export async function updateFolderItem(
  projectId: string,
  item: FolderItem,
  updates: Partial<
    Pick<FolderItem, 'name' | 'type' | 'title' | 'content' | 'allowDownload' | 'order' | 'folderId'>
  >,
): Promise<FolderItem> {
  const merged = {
    ...item,
    ...updates,
    name: (updates.name ?? item.name).trim().slice(0, 160) || 'Elemento',
    title: (updates.title ?? item.title).trim().slice(0, 160),
    content: (updates.content ?? item.content).slice(0, 20000),
    allowDownload: Boolean(updates.allowDownload ?? item.allowDownload),
    order: Math.max(0, Math.round(updates.order ?? item.order)),
  };

  try {
    await updateDoc(doc(db, 'projects', projectId, 'items', item.id), {
      folderId: merged.folderId,
      name: merged.name,
      type: merged.type,
      storagePath: merged.storagePath,
      downloadUrl: merged.downloadUrl,
      mimeType: merged.mimeType,
      sizeBytes: merged.sizeBytes,
      title: merged.title,
      content: merged.content,
      allowDownload: merged.allowDownload,
      order: merged.order,
      updatedAt: serverTimestamp(),
    });
    return merged;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}/items/${item.id}`);
  }
}

export async function replaceFolderItemFile(
  projectId: string,
  item: FolderItem,
  newFile: File,
  newType: Exclude<FolderItemType, 'text'>,
  onProgress?: (percent: number) => void,
): Promise<FolderItem> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sesión requerida.');

  assertFileWithinStorageLimit(
    newFile.name,
    newFile.size,
    STORAGE_UPLOAD_LIMITS.documentBytes,
  );
  const safeName = newFile.name.replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 120);
  const newStoragePath = `users/${user.uid}/projects/${projectId}/docs/${item.folderId}/${item.id}_${Date.now().toString(36)}_${safeName}`;
  const mimeType = (newFile.type || (newType === 'pdf' ? 'application/pdf' : 'image/png')).slice(
    0,
    120,
  );

  let downloadUrl = '';
  try {
    downloadUrl = await uploadFileToStorage(newStoragePath, newFile, mimeType, (loaded) => {
      onProgress?.(Math.min(99, Math.round((loaded / Math.max(1, newFile.size)) * 100)));
    });
  } catch (err) {
    throw new Error(formatStorageErrorMessage(err, `"${newFile.name}"`));
  }

  const nextItem: FolderItem = {
    ...item,
    name: newFile.name.slice(0, 160),
    type: newType,
    storagePath: newStoragePath,
    downloadUrl,
    mimeType,
    sizeBytes: newFile.size,
    title: item.title || newFile.name.replace(/\.[^/.]+$/, '').slice(0, 160),
  };

  try {
    await updateDoc(doc(db, 'projects', projectId, 'items', item.id), {
      folderId: nextItem.folderId,
      name: nextItem.name,
      type: nextItem.type,
      storagePath: nextItem.storagePath,
      downloadUrl: nextItem.downloadUrl,
      mimeType: nextItem.mimeType,
      sizeBytes: nextItem.sizeBytes,
      title: nextItem.title,
      content: nextItem.content,
      allowDownload: nextItem.allowDownload,
      order: nextItem.order,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    await deleteStoragePathsBestEffort([newStoragePath]);
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}/items/${item.id}`);
  }

  if (isRealStoragePath(item.storagePath) && item.storagePath !== newStoragePath) {
    const usedByPub = await isStoragePathUsedByPublishedItems(projectId, user.uid, [
      item.storagePath,
    ]);
    if (!usedByPub.has(item.storagePath)) {
      void deleteStoragePathsBestEffort([item.storagePath]);
    }
  }

  onProgress?.(100);
  return nextItem;
}

export async function reorderFolderItems(
  projectId: string,
  orderedItems: FolderItem[],
): Promise<void> {
  try {
    const ops: FirestoreBatchOp[] = orderedItems.map((item, index) => ({
      type: 'update',
      ref: doc(db, 'projects', projectId, 'items', item.id),
      data: {
        order: index,
        updatedAt: serverTimestamp(),
      },
    }));
    await commitFirestoreBatchChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}/items`);
  }
}

export async function deleteFolderItem(projectId: string, item: FolderItem): Promise<void> {
  const uid = auth.currentUser?.uid || '';
  const usedByPub =
    uid && isRealStoragePath(item.storagePath)
      ? await isStoragePathUsedByPublishedItems(projectId, uid, [item.storagePath])
      : new Set<string>();

  try {
    await deleteDoc(doc(db, 'projects', projectId, 'items', item.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}/items/${item.id}`);
  }

  if (isRealStoragePath(item.storagePath) && !usedByPub.has(item.storagePath)) {
    void deleteStoragePathsBestEffort([item.storagePath]);
  }
}

// ==========================================
// PUBLISH IMMUTABLE-LINK SNAPSHOT
// ==========================================

export interface PublishProjectSnapshotInput {
  project: SavedProject;
  name: string;
  category: string;
  authorName: string;
  description: string;
  documentation: string;
  isPublic: boolean;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  transformSettings: ModelTransformSettings;
  viewerSettings: ViewerSettings;
  cameraSettings: CameraSettings;
  lightingSettings: LightingSettings;
  environmentSettings: EnvironmentSettings;
  floorSettings?: FloorSettings;
  platformSettings?: PlatformSettings;
  wallSettings?: WallSettings;
  sceneBackdropSettings?: SceneBackdropSettings;
  orientedBounds: { width: number; height: number; depth: number };
}

export async function publishProjectSnapshot(
  input: PublishProjectSnapshotInput,
): Promise<{
  shareId: string;
  sharePath: string;
  publishedVersion: number;
}> {
  const user = auth.currentUser;
  if (!user || user.uid !== input.project.ownerId) {
    throw new Error('Debes iniciar sesión como propietario para publicar este proyecto.');
  }

  const projectId = input.project.id;
  const shareId = input.project.shareId || generatePermanentShareId();
  const nextVersion = (input.project.publishedVersion ?? 0) + 1;

  const prePublishStatus: PublicationStatus =
    (input.project.publishedVersion ?? 0) > 0 ? 'pending_changes' : 'draft';

  // 1. Save latest draft first so /projects/{projectId} is fully synced and has shareId
  // Keep publicationStatus non-published until snapshot commit succeeds in step 5
  await saveEditorDraftState(projectId, {
    name: input.name,
    category: input.category,
    authorName: input.authorName,
    description: input.description,
    documentation: input.documentation,
    isPublic: input.isPublic,
    sourceUnit: input.sourceUnit,
    scaleFactor: input.scaleFactor,
    transformSettings: input.transformSettings,
    viewerSettings: input.viewerSettings,
    cameraSettings: input.cameraSettings,
    lightingSettings: input.lightingSettings,
    environmentSettings: input.environmentSettings,
    floorSettings: input.floorSettings,
    platformSettings: input.platformSettings,
    wallSettings: input.wallSettings,
    sceneBackdropSettings: input.sceneBackdropSettings,
    orientedBounds: input.orientedBounds,
    publicationStatus: prePublishStatus,
    draftVersion: (input.project.draftVersion ?? 1) + 1,
    shareId,
  });

  // 2. Fetch fresh draft assets, folders, and items
  const [assets, folders, items] = await Promise.all([
    fetchProjectAssets(projectId),
    fetchProjectFolders(projectId),
    fetchProjectFolderItems(projectId),
  ]);

  // Only non-empty folders are exposed to visitors
  const nonEmptyFolders = folders.filter((f) => items.some((it) => it.folderId === f.id));
  const publishedFolderIds = new Set(nonEmptyFolders.map((f) => f.id));
  const publishableItems = items.filter((it) => publishedFolderIds.has(it.folderId));

  const safeStlColor = /^#[0-9a-fA-F]{6}$/.test(input.transformSettings.stlColor)
    ? input.transformSettings.stlColor
    : '';

  const snapshotBase = {
    shareId,
    projectId,
    ownerId: user.uid,
    shareUsername: input.project.shareUsername,
    isPublished: Boolean(input.isPublic),
    title: input.name.trim().slice(0, 120) || input.project.primaryFileName,
    category: input.category.trim().slice(0, 64),
    authorName:
      input.authorName.trim().slice(0, 120) ||
      user.displayName ||
      input.project.shareUsername,
    description: input.description.trim().slice(0, 500),
    documentation: input.documentation.trim().slice(0, 4000),
    format: input.project.format,
    sourceUnit: input.sourceUnit,
    scaleFactor: input.scaleFactor,
    orientationProfile: input.transformSettings.orientationProfile,
    rotationX: Math.max(-360, Math.min(360, Math.round(input.transformSettings.rotationX))),
    rotationY: Math.max(-360, Math.min(360, Math.round(input.transformSettings.rotationY))),
    rotationZ: Math.max(-360, Math.min(360, Math.round(input.transformSettings.rotationZ))),
    centerModel: Boolean(input.transformSettings.centerModel),
    alignToBase: Boolean(input.transformSettings.alignToBase),
    stlColor: safeStlColor,
    primaryFileName: input.project.primaryFileName,
    primaryFilePath: input.project.primaryFilePath,
    primaryStoragePath: input.project.primaryStoragePath,
    primaryDownloadUrl: input.project.primaryDownloadUrl,
    primarySizeBytes: input.project.primarySizeBytes,
    hasMtl: input.project.hasMtl,
    companionCount: input.project.companionCount,
    meshCount: input.project.meshCount,
    vertexCount: input.project.vertexCount,
    triangleCount: input.project.triangleCount,
    boundsWidth: Number(input.orientedBounds.width.toFixed(4)),
    boundsHeight: Number(input.orientedBounds.height.toFixed(4)),
    boundsDepth: Number(input.orientedBounds.depth.toFixed(4)),
    viewerSettings: sanitizeViewerSettings({
      ...input.viewerSettings,
      sourceUnit: input.sourceUnit,
      scaleFactor: input.scaleFactor,
    }),
    cameraSettings: sanitizeCameraSettings(input.cameraSettings),
    lightingSettings: sanitizeLightingSettings(input.lightingSettings),
    environmentSettings: sanitizeEnvironmentSettings(input.environmentSettings),
    floorSettings: sanitizeFloorSettings(input.floorSettings),
    platformSettings: sanitizePlatformSettings(input.platformSettings),
    wallSettings: sanitizeWallSettings(input.wallSettings),
    sceneBackdropSettings: sanitizeSceneBackdropSettings(input.sceneBackdropSettings),
    publishedVersion: nextVersion,
  };

  // 3. Commit parent publishedProjects/{shareId} doc FIRST so exists() succeeds for subcollections
  const pubRef = doc(db, 'publishedProjects', shareId);
  try {
    const existingPub = await getDoc(pubRef);
    if (existingPub.exists()) {
      await updateDoc(pubRef, {
        ...snapshotBase,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(pubRef, {
        ...snapshotBase,
        publishedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publishedProjects/${shareId}`);
  }

  // 4. Sync published subcollections (assets, non-empty folders, items) using chunked batches
  const stalePublishedStoragePaths: string[] = [];
  try {
    const [existingAssetsSnap, existingFoldersSnap, existingItemsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'publishedProjects', shareId, 'assets'),
          where('ownerId', '==', user.uid),
          limit(500),
        ),
      ),
      getDocs(
        query(
          collection(db, 'publishedProjects', shareId, 'folders'),
          where('ownerId', '==', user.uid),
          limit(500),
        ),
      ),
      getDocs(
        query(
          collection(db, 'publishedProjects', shareId, 'items'),
          where('ownerId', '==', user.uid),
          limit(500),
        ),
      ),
    ]);

    const nextAssetIds = new Set(assets.map((a) => a.id));
    const nextAssetStoragePaths = new Set(assets.map((a) => a.storagePath));
    const nextFolderIds = new Set(nonEmptyFolders.map((f) => f.id));
    const nextItemIds = new Set(publishableItems.map((i) => i.id));
    const activeDraftItemStoragePaths = new Set(
      items.map((i) => i.storagePath).filter((p): p is string => Boolean(p)),
    );

    const ops: FirestoreBatchOp[] = [];

    existingAssetsSnap.docs.forEach((d) => {
      const oldAsset = d.data() as SavedProjectAsset;
      if (oldAsset.storagePath && !nextAssetStoragePaths.has(oldAsset.storagePath)) {
        stalePublishedStoragePaths.push(oldAsset.storagePath);
      }
      if (!nextAssetIds.has(d.id)) {
        ops.push({ type: 'delete', ref: d.ref });
      }
    });
    existingFoldersSnap.docs.forEach((d) => {
      if (!nextFolderIds.has(d.id)) {
        ops.push({ type: 'delete', ref: d.ref });
      }
    });
    existingItemsSnap.docs.forEach((d) => {
      const oldItem = d.data() as FolderItem;
      if (
        oldItem.storagePath &&
        !activeDraftItemStoragePaths.has(oldItem.storagePath)
      ) {
        stalePublishedStoragePaths.push(oldItem.storagePath);
      }
      if (!nextItemIds.has(d.id)) {
        ops.push({ type: 'delete', ref: d.ref });
      }
    });

    assets.forEach((asset) => {
      ops.push({
        type: 'set',
        ref: doc(db, 'publishedProjects', shareId, 'assets', asset.id),
        data: {
          id: asset.id,
          shareId,
          projectId,
          ownerId: user.uid,
          isPublished: Boolean(input.isPublic),
          role: asset.role,
          fileName: asset.fileName,
          relativePath: asset.relativePath,
          storagePath: asset.storagePath,
          downloadUrl: asset.downloadUrl,
          mimeType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          createdAt: serverTimestamp(),
        },
      });
    });

    nonEmptyFolders.forEach((folder, idx) => {
      ops.push({
        type: 'set',
        ref: doc(db, 'publishedProjects', shareId, 'folders', folder.id),
        data: {
          id: folder.id,
          shareId,
          projectId,
          ownerId: user.uid,
          isPublished: Boolean(input.isPublic),
          name: folder.name,
          icon: folder.icon,
          order: idx,
          updatedAt: serverTimestamp(),
        },
      });
    });

    publishableItems.forEach((item) => {
      ops.push({
        type: 'set',
        ref: doc(db, 'publishedProjects', shareId, 'items', item.id),
        data: {
          id: item.id,
          shareId,
          projectId,
          folderId: item.folderId,
          ownerId: user.uid,
          isPublished: Boolean(input.isPublic),
          name: item.name,
          type: item.type,
          storagePath: item.storagePath,
          downloadUrl: item.downloadUrl,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          title: item.title,
          content: item.content,
          allowDownload: item.allowDownload,
          order: item.order,
          updatedAt: serverTimestamp(),
        },
      });
    });

    await commitFirestoreBatchChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publishedProjects/${shareId}/snapshot`);
  }

  // 5. Record publishedVersion & publishedAt on draft project only after snapshot is committed
  try {
    const projectUpdate: Record<string, unknown> = {
      publicationStatus: 'published',
      publishedVersion: nextVersion,
      updatedAt: serverTimestamp(),
    };
    if (!input.project.publishedAt) {
      projectUpdate.publishedAt = serverTimestamp();
    }
    await updateDoc(doc(db, 'projects', projectId), projectUpdate);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
  }

  // 6. Clean up previous published asset/item Storage files that are no longer referenced
  if (stalePublishedStoragePaths.length > 0) {
    void deleteStoragePathsBestEffort(stalePublishedStoragePaths);
  }

  return {
    shareId,
    sharePath: `/p/${shareId}`,
    publishedVersion: nextVersion,
  };
}

// ==========================================
// PUBLIC VISITOR FETCH (SHARE ID + LEGACY)
// ==========================================

export async function fetchPublishedProjectByShareId(shareId: string): Promise<{
  published: PublishedProject;
  assets: SavedProjectAsset[];
  folders: ProjectFolder[];
  items: FolderItem[];
}> {
  const cleanShareId = shareId.trim();
  if (!/^[a-zA-Z0-9_\-]{8,128}$/.test(cleanShareId)) {
    throw new Error('El código del proyecto en el enlace no es válido.');
  }

  let snap;
  try {
    snap = await getDoc(doc(db, 'publishedProjects', cleanShareId));
  } catch (err) {
    const msg = getSafeErrorMessage(err, 'No se pudo consultar el proyecto.');
    if (msg.toLowerCase().includes('permiso') || msg.toLowerCase().includes('privado')) {
      throw new Error(
        'Este proyecto es privado o aún no fue publicado para acceso público.',
      );
    }
    throw new Error(msg);
  }

  if (!snap.exists()) {
    throw new Error('No encontramos ningún proyecto publicado asociado a este enlace.');
  }

  const published = snap.data() as PublishedProject;
  const isOwner = Boolean(auth.currentUser?.uid && auth.currentUser.uid === published.ownerId);

  if (!published.isPublished && !isOwner) {
    throw new Error('Este proyecto se encuentra en modo privado.');
  }

  try {
    const assetsQuery = published.isPublished
      ? query(
          collection(db, 'publishedProjects', cleanShareId, 'assets'),
          where('isPublished', '==', true),
          limit(100),
        )
      : query(
          collection(db, 'publishedProjects', cleanShareId, 'assets'),
          where('ownerId', '==', auth.currentUser?.uid || ''),
          limit(100),
        );

    const foldersQuery = published.isPublished
      ? query(
          collection(db, 'publishedProjects', cleanShareId, 'folders'),
          where('isPublished', '==', true),
          limit(200),
        )
      : query(
          collection(db, 'publishedProjects', cleanShareId, 'folders'),
          where('ownerId', '==', auth.currentUser?.uid || ''),
          limit(200),
        );

    const itemsQuery = published.isPublished
      ? query(
          collection(db, 'publishedProjects', cleanShareId, 'items'),
          where('isPublished', '==', true),
          limit(500),
        )
      : query(
          collection(db, 'publishedProjects', cleanShareId, 'items'),
          where('ownerId', '==', auth.currentUser?.uid || ''),
          limit(500),
        );

    const [assetsSnap, foldersSnap, itemsSnap] = await Promise.all([
      getDocs(assetsQuery),
      getDocs(foldersQuery),
      getDocs(itemsQuery),
    ]);

    const assets = assetsSnap.docs.map((d) => d.data() as SavedProjectAsset);
    const items = itemsSnap.docs
      .map((d) => d.data() as FolderItem)
      .sort((a, b) => a.order - b.order);
    const folders = foldersSnap.docs
      .map((d) => d.data() as ProjectFolder)
      .filter((f) => items.some((it) => it.folderId === f.id))
      .sort((a, b) => a.order - b.order);

    return { published, assets, folders, items };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `publishedProjects/${cleanShareId}`);
  }
}

/**
 * Legacy route compatibility (/p/:username/:id).
 * Works for pre-v2 public projects without sharing draft v2 state.
 */
export async function fetchPublicProjectByRoute(
  username: string,
  projectId: string,
): Promise<{ project: SavedProject; assets: SavedProjectAsset[] }> {
  const cleanId = projectId.trim();
  const cleanUser = username.trim().toLowerCase();

  if (!/^[a-zA-Z0-9_\-]+$/.test(cleanId) || cleanId.length > 128) {
    throw new Error('El identificador del proyecto en el enlace no es válido.');
  }

  const projectPath = `projects/${cleanId}`;
  let snap;
  try {
    snap = await getDoc(doc(db, 'projects', cleanId));
  } catch (err) {
    const msg = getSafeErrorMessage(err, 'No se pudo consultar el proyecto.');
    if (msg.toLowerCase().includes('permiso') || msg.toLowerCase().includes('privado')) {
      throw new Error(
        'Este proyecto es privado o requiere su enlace permanente publicado (/p/...).',
      );
    }
    throw new Error(msg);
  }

  if (!snap.exists()) {
    throw new Error('No encontramos ningún proyecto asociado a este enlace.');
  }

  const project = snap.data() as SavedProject;
  const isOwner = Boolean(auth.currentUser?.uid && auth.currentUser.uid === project.ownerId);

  if (!project.isPublic && !isOwner) {
    throw new Error('Este proyecto no está publicado para acceso público.');
  }

  if (
    project.shareUsername &&
    cleanUser &&
    project.shareUsername.toLowerCase() !== cleanUser
  ) {
    throw new Error(
      `El enlace no coincide con el propietario del proyecto (@${cleanUser}).`,
    );
  }

  const assetsPath = `${projectPath}/assets`;
  try {
    const assetsQuery = project.isPublic
      ? query(
          collection(db, 'projects', cleanId, 'assets'),
          where('isPublic', '==', true),
          limit(100),
        )
      : query(
          collection(db, 'projects', cleanId, 'assets'),
          where('ownerId', '==', auth.currentUser?.uid || ''),
          limit(100),
        );
    const assetsSnap = await getDocs(assetsQuery);
    const assets = assetsSnap.docs.map((d) => d.data() as SavedProjectAsset);
    return { project, assets };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, assetsPath);
  }
}

export async function updateProjectTransformSettings(
  projectId: string,
  sourceUnit: SourceUnit,
  scaleFactor: number,
  transformSettings: ModelTransformSettings,
  orientedBounds?: { width: number; height: number; depth: number },
): Promise<void> {
  const path = `projects/${projectId}`;
  const safeStlColor = /^#[0-9a-fA-F]{6}$/.test(transformSettings.stlColor)
    ? transformSettings.stlColor
    : '';
  const payload: Record<string, unknown> = {
    sourceUnit,
    scaleFactor,
    orientationProfile: transformSettings.orientationProfile,
    rotationX: Math.max(-360, Math.min(360, Math.round(transformSettings.rotationX))),
    rotationY: Math.max(-360, Math.min(360, Math.round(transformSettings.rotationY))),
    rotationZ: Math.max(-360, Math.min(360, Math.round(transformSettings.rotationZ))),
    centerModel: Boolean(transformSettings.centerModel),
    alignToBase: Boolean(transformSettings.alignToBase),
    stlColor: safeStlColor,
    updatedAt: serverTimestamp(),
  };
  if (orientedBounds) {
    payload.boundsWidth = Number(orientedBounds.width.toFixed(4));
    payload.boundsHeight = Number(orientedBounds.height.toFixed(4));
    payload.boundsDepth = Number(orientedBounds.depth.toFixed(4));
  }
  try {
    await updateDoc(doc(db, 'projects', projectId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setProjectVisibility(
  projectId: string,
  isPublic: boolean,
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    const [projSnap, assets] = await Promise.all([
      getDoc(doc(db, 'projects', projectId)),
      fetchProjectAssets(projectId),
    ]);
    const proj = projSnap.data() as SavedProject | undefined;
    const ops: FirestoreBatchOp[] = [
      {
        type: 'update',
        ref: doc(db, 'projects', projectId),
        data: {
          isPublic,
          updatedAt: serverTimestamp(),
        },
      },
      ...assets.map((asset) => ({
        type: 'update' as const,
        ref: doc(db, 'projects', projectId, 'assets', asset.id),
        data: { isPublic },
      })),
    ];
    await commitFirestoreBatchChunks(ops);

    if (proj?.shareId && (proj.publishedVersion ?? 0) > 0) {
      const pubRef = doc(db, 'publishedProjects', proj.shareId);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists()) {
        await updateDoc(pubRef, {
          isPublished: isPublic,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSavedProject(project: SavedProject): Promise<void> {
  const uid = auth.currentUser?.uid || '';
  if (!uid) {
    throw new Error('Debes iniciar sesión para eliminar este proyecto.');
  }

  const [assets, folders, items, galleryImages, presets] = await Promise.all([
    fetchProjectAssets(project.id),
    fetchProjectFolders(project.id),
    fetchProjectFolderItems(project.id),
    listProjectGalleryImages(project.id),
    listEnvironmentPresets(project.id),
  ]);

  const ops: FirestoreBatchOp[] = [];
  const storagePathsToDelete: Array<string | undefined> = [
    project.primaryStoragePath,
    project.floorSettings?.customTextureStoragePath,
    project.platformSettings?.customTextureStoragePath,
    project.wallSettings?.customTextureStoragePath,
    project.sceneBackdropSettings?.customImageStoragePath,
    ...assets.map((a) => a.storagePath),
    ...items.map((i) => i.storagePath),
    ...galleryImages.map((g) => g.storagePath),
    ...presets.flatMap((p) => [
      p.floorSettings?.customTextureStoragePath,
      p.platformSettings?.customTextureStoragePath,
      p.wallSettings?.customTextureStoragePath,
      p.sceneBackdropSettings?.customImageStoragePath,
    ]),
  ];

  assets.forEach((a) =>
    ops.push({ type: 'delete', ref: doc(db, 'projects', project.id, 'assets', a.id) }),
  );
  items.forEach((i) =>
    ops.push({ type: 'delete', ref: doc(db, 'projects', project.id, 'items', i.id) }),
  );
  folders.forEach((f) =>
    ops.push({ type: 'delete', ref: doc(db, 'projects', project.id, 'folders', f.id) }),
  );
  galleryImages.forEach((g) =>
    ops.push({ type: 'delete', ref: doc(db, 'projects', project.id, 'galleryImages', g.id) }),
  );
  presets.forEach((p) =>
    ops.push({ type: 'delete', ref: doc(db, 'projects', project.id, 'presets', p.id) }),
  );

  let pubRefToDelete: DocumentReference | null = null;
  if (project.shareId) {
    const [pubSnap, pubAssets, pubFolders, pubItems] = await Promise.all([
      getDoc(doc(db, 'publishedProjects', project.shareId)),
      getDocs(
        query(
          collection(db, 'publishedProjects', project.shareId, 'assets'),
          where('ownerId', '==', uid),
          limit(500),
        ),
      ),
      getDocs(
        query(
          collection(db, 'publishedProjects', project.shareId, 'folders'),
          where('ownerId', '==', uid),
          limit(500),
        ),
      ),
      getDocs(
        query(
          collection(db, 'publishedProjects', project.shareId, 'items'),
          where('ownerId', '==', uid),
          limit(500),
        ),
      ),
    ]);
    if (pubSnap.exists()) {
      const pubData = pubSnap.data() as PublishedProject;
      storagePathsToDelete.push(
        pubData.primaryStoragePath,
        pubData.floorSettings?.customTextureStoragePath,
        pubData.platformSettings?.customTextureStoragePath,
        pubData.wallSettings?.customTextureStoragePath,
        pubData.sceneBackdropSettings?.customImageStoragePath,
      );
      pubRefToDelete = doc(db, 'publishedProjects', project.shareId);
    }
    pubAssets.docs.forEach((d) => {
      const data = d.data() as SavedProjectAsset;
      storagePathsToDelete.push(data.storagePath);
      ops.push({ type: 'delete', ref: d.ref });
    });
    pubFolders.docs.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));
    pubItems.docs.forEach((d) => {
      const data = d.data() as FolderItem;
      storagePathsToDelete.push(data.storagePath);
      ops.push({ type: 'delete', ref: d.ref });
    });
  }

  // Delete parent documents strictly in the final position so subcollections are removed first
  if (pubRefToDelete) {
    ops.push({ type: 'delete', ref: pubRefToDelete });
  }
  ops.push({ type: 'delete', ref: doc(db, 'projects', project.id) });

  try {
    await commitFirestoreBatchChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${project.id}`);
  }

  await deleteStoragePathsBestEffort(storagePathsToDelete);
}
