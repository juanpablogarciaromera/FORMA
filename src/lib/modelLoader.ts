import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import type {
  AssetRole,
  LoadedModelStats,
  LoadProgress,
  LocalModelAsset,
  ModelBundle,
  ModelFormat,
  OrientationProfile,
  SavedProjectAsset,
  SourceUnit,
} from '../types/model3d';

type STLBufferGeometry = THREE.BufferGeometry & {
  hasColors?: boolean;
  alpha?: number;
};

export const LARGE_FILE_THRESHOLD_BYTES = 50 * 1024 * 1024; // 50 MB

export function normalizeDegrees(deg: number): number {
  const wrapped = ((Math.round(deg) % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

export function getRotationForProfile(profile: OrientationProfile): {
  rotationX: number;
  rotationY: number;
  rotationZ: number;
} {
  if (profile === 'blender_z_up') {
    return { rotationX: -90, rotationY: 0, rotationZ: 0 };
  }
  return { rotationX: 0, rotationY: 0, rotationZ: 0 };
}

export function computeOrientedBounds(
  root: THREE.Object3D,
  rotationX: number,
  rotationY: number,
  rotationZ: number,
): { width: number; height: number; depth: number } {
  const prevPos = root.position.clone();
  const prevRot = root.rotation.clone();
  const prevScale = root.scale.clone();

  root.position.set(0, 0, 0);
  root.scale.set(1, 1, 1);
  root.rotation.set(
    THREE.MathUtils.degToRad(rotationX),
    THREE.MathUtils.degToRad(rotationY),
    THREE.MathUtils.degToRad(rotationZ),
    'XYZ',
  );
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const size = box.isEmpty() ? new THREE.Vector3(0, 0, 0) : box.getSize(new THREE.Vector3());

  root.position.copy(prevPos);
  root.rotation.copy(prevRot);
  root.scale.copy(prevScale);
  root.updateMatrixWorld(true);

  return {
    width: size.x,
    height: size.y,
    depth: size.z,
  };
}

const PRIMARY_FORMATS: ReadonlySet<string> = new Set(['glb', 'gltf', 'stl', 'obj']);
const MATERIAL_EXTENSIONS: ReadonlySet<string> = new Set(['mtl']);
const BUFFER_EXTENSIONS: ReadonlySet<string> = new Set(['bin']);
const TEXTURE_EXTENSIONS: ReadonlySet<string> = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'tga',
  'bmp',
  'gif',
]);

export const UNIT_TO_METERS: Record<Exclude<SourceUnit, 'auto'>, number> = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  in: 0.0254,
  ft: 0.3048,
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getExtension(fileName: string): string {
  const clean = fileName.split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

export function normalizeRelativePath(rawPath: string): string {
  return rawPath
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '');
}

function stripCommonRootFolder(paths: string[]): string[] {
  if (paths.length <= 1) return paths;
  const split = paths.map((p) => p.split('/'));
  if (split.some((parts) => parts.length <= 1)) return paths;
  const firstRoot = split[0][0];
  if (split.every((parts) => parts[0] === firstRoot)) {
    return split.map((parts) => parts.slice(1).join('/'));
  }
  return paths;
}

function inferMimeType(ext: string, fallback: string): string {
  if (fallback) return fallback;
  switch (ext) {
    case 'glb':
      return 'model/gltf-binary';
    case 'gltf':
      return 'model/gltf+json';
    case 'stl':
      return 'model/stl';
    case 'obj':
      return 'text/plain';
    case 'mtl':
      return 'text/plain';
    case 'bin':
      return 'application/octet-stream';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    default:
      return 'application/octet-stream';
  }
}

export function classifyFilesToBundle(files: File[]): ModelBundle {
  if (!files || files.length === 0) {
    throw new Error('No se seleccionó ningún archivo para cargar.');
  }

  const rawPaths = files.map((file) => {
    const withRel = file as File & { webkitRelativePath?: string };
    return normalizeRelativePath(withRel.webkitRelativePath || file.name);
  });
  const normalizedPaths = stripCommonRootFolder(rawPaths);

  const primaryAssets: LocalModelAsset[] = [];
  const companions: LocalModelAsset[] = [];
  const warnings: string[] = [];
  const unsupported: string[] = [];

  files.forEach((file, index) => {
    const relativePath = normalizedPaths[index];
    const ext = getExtension(file.name);

    if (file.size === 0) {
      throw new Error(`El archivo "${file.name}" está vacío (0 bytes) o dañado.`);
    }

    let role: AssetRole | null = null;
    if (PRIMARY_FORMATS.has(ext)) {
      role = 'model';
    } else if (MATERIAL_EXTENSIONS.has(ext)) {
      role = 'material';
    } else if (BUFFER_EXTENSIONS.has(ext)) {
      role = 'buffer';
    } else if (TEXTURE_EXTENSIONS.has(ext)) {
      role = 'texture';
    }

    if (!role) {
      unsupported.push(file.name);
      return;
    }

    const asset: LocalModelAsset = {
      id: `asset_${index}_${file.name.replace(/[^a-zA-Z0-9_\-]/g, '_')}`,
      file,
      fileName: file.name,
      relativePath,
      extension: ext,
      role,
      sizeBytes: file.size,
      mimeType: inferMimeType(ext, file.type),
    };

    if (role === 'model') {
      primaryAssets.push(asset);
    } else {
      companions.push(asset);
    }
  });

  if (primaryAssets.length === 0) {
    if (unsupported.length > 0) {
      throw new Error(
        `Formato no compatible (${unsupported.join(', ')}). FORMA admite modelos .glb, .gltf, .stl y .obj (con .mtl y texturas opcionales).`,
      );
    }
    throw new Error(
      'No se encontró un archivo 3D principal (.glb, .gltf, .stl o .obj) en la selección.',
    );
  }

  if (primaryAssets.length > 1) {
    warnings.push(
      `Se detectaron ${primaryAssets.length} archivos 3D principales; se cargará "${primaryAssets[0].fileName}".`,
    );
  }

  if (unsupported.length > 0) {
    warnings.push(
      `Se omitieron ${unsupported.length} archivo(s) con formato no compatible: ${unsupported.join(', ')}.`,
    );
  }

  const primaryAsset = primaryAssets[0];
  const format = primaryAsset.extension as ModelFormat;
  const hasMtl = companions.some((c) => c.role === 'material');
  const totalSizeBytes =
    primaryAsset.sizeBytes + companions.reduce((sum, item) => sum + item.sizeBytes, 0);

  if (format === 'obj' && !hasMtl && companions.some((c) => c.role === 'texture')) {
    warnings.push(
      'Se incluyeron texturas pero falta el archivo .mtl; para aplicarlas en OBJ, adjunta también su archivo .mtl.',
    );
  }

  return {
    primaryAsset,
    format,
    companions,
    hasMtl,
    totalSizeBytes,
    warnings,
  };
}

export class BlobUrlRegistry {
  private urls: string[] = [];

  create(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    this.urls.push(url);
    return url;
  }

  revokeAll(): void {
    for (const url of this.urls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore already revoked URLs
      }
    }
    this.urls = [];
  }
}

export function disposeObject3D(root: THREE.Object3D | null | undefined): void {
  if (!root) return;

  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    const matOrList = mesh.material;
    if (Array.isArray(matOrList)) {
      matOrList.forEach((m) => m && materials.add(m));
    } else if (matOrList) {
      materials.add(matOrList);
    }
  });

  materials.forEach((mat) => {
    const record = mat as unknown as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) {
        textures.add(value as THREE.Texture);
      }
    }
    mat.dispose();
  });

  textures.forEach((tex) => tex.dispose());
  geometries.forEach((geo) => geo.dispose());
}

function buildLookupMap(
  entries: Array<{ relativePath: string; fileName: string; url: string }>,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of entries) {
    const norm = normalizeRelativePath(entry.relativePath).toLowerCase();
    const base = entry.fileName.toLowerCase();
    map.set(norm, entry.url);
    if (!map.has(base)) {
      map.set(base, entry.url);
    }
  }
  return map;
}

function resolveMappedUrl(
  requestedUrl: string,
  lookup: Map<string, string>,
  exactUrls: Set<string>,
  missingReferences: Set<string>,
): string {
  if (exactUrls.has(requestedUrl) || requestedUrl.startsWith('data:')) {
    return requestedUrl;
  }
  if (requestedUrl.startsWith('https://www.gstatic.com/draco/')) {
    return requestedUrl;
  }

  let candidate = requestedUrl;
  if (candidate.startsWith('blob:')) {
    // Three.js resolves relative texture URLs against "blob:https://host/<uuid>", leaving "blob:https://host/textures/a.png"
    candidate = candidate.replace(/^blob:https?:\/\/[^/]+\//i, '');
  } else if (/^https?:\/\//i.test(candidate)) {
    // Strip protocol+host+path prefix up to '/o/' (Firebase Storage) or try progressively shorter path suffixes
    const withoutQuery = candidate.split('?')[0].split('#')[0];
    const parts = withoutQuery.replace(/^https?:\/\/[^/]+\//i, '').split('/');
    for (let i = 0; i < parts.length; i++) {
      const suffix = normalizeRelativePath(parts.slice(i).join('/')).toLowerCase();
      if (lookup.has(suffix)) {
        return lookup.get(suffix)!;
      }
    }
    return requestedUrl;
  }

  let cleaned = candidate;
  try {
    cleaned = decodeURIComponent(cleaned);
  } catch {
    // Keep raw
  }
  cleaned = normalizeRelativePath(cleaned.split('?')[0].split('#')[0]).toLowerCase();

  if (lookup.has(cleaned)) {
    return lookup.get(cleaned)!;
  }

  // Try stripping leading ../ segments
  const withoutParent = cleaned.replace(/^(\.\.\/)+/, '');
  if (lookup.has(withoutParent)) {
    return lookup.get(withoutParent)!;
  }

  // Fallback to basename match
  const base = cleaned.split('/').pop() || cleaned;
  if (lookup.has(base)) {
    return lookup.get(base)!;
  }

  if (cleaned && !cleaned.endsWith('.glb') && !cleaned.endsWith('.gltf')) {
    missingReferences.add(requestedUrl);
  }
  return requestedUrl;
}

function createNeutralStudioMaterial(
  hasVertexColors: boolean,
  alpha = 1,
): THREE.MeshStandardMaterial {
  const safeAlpha = Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1;
  const isTransparent = hasVertexColors && safeAlpha < 0.999;

  return new THREE.MeshStandardMaterial({
    color: hasVertexColors ? 0xffffff : 0x9ca3af,
    roughness: 0.45,
    metalness: 0.08,
    vertexColors: hasVertexColors,
    transparent: isTransparent,
    opacity: hasVertexColors ? safeAlpha : 1,
    depthWrite: !isTransparent,
    side: THREE.DoubleSide,
  });
}

function configureTextureColorSpaces(material: THREE.Material, maxAnisotropy: number): void {
  const std = material as THREE.MeshStandardMaterial;
  const colorMaps = [std.map, std.emissiveMap];
  for (const tex of colorMaps) {
    if (tex) {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAnisotropy;
      tex.needsUpdate = true;
    }
  }
  const linearMaps = [std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap];
  for (const tex of linearMaps) {
    if (tex) {
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = maxAnisotropy;
      tex.needsUpdate = true;
    }
  }
}

async function validatePrimaryFileIntegrity(
  format: ModelFormat,
  source: File | ArrayBuffer | string,
): Promise<void> {
  if (source instanceof File) {
    if (source.size === 0) {
      throw new Error('El archivo seleccionado está vacío.');
    }

    if (format === 'glb') {
      const header = await source.slice(0, 12).arrayBuffer();
      if (header.byteLength < 12) {
        throw new Error('El archivo GLB está incompleto o dañado.');
      }
      const view = new DataView(header);
      const magic = view.getUint32(0, true);
      if (magic !== 0x46546c67) {
        throw new Error('El archivo GLB está dañado (cabecera binaria glTF inválida).');
      }
    } else if (format === 'gltf') {
      const text = await source.text();
      let parsed: { asset?: { version?: string } };
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error('El archivo GLTF está dañado o no contiene JSON válido.');
      }
      if (!parsed || typeof parsed !== 'object' || !parsed.asset) {
        throw new Error('El archivo GLTF no cumple con la estructura mínima requerida (campo "asset").');
      }
    } else if (format === 'stl') {
      const slice = await source.slice(0, Math.min(source.size, 256)).arrayBuffer();
      const bytes = new Uint8Array(slice);
      const headText = new TextDecoder().decode(bytes.slice(0, Math.min(bytes.length, 80))).trimStart();
      const isAscii = headText.toLowerCase().startsWith('solid');
      if (!isAscii && source.size < 84) {
        throw new Error('El archivo STL binario está incompleto o dañado.');
      }
      if (!isAscii && source.size >= 84) {
        const view = new DataView(slice);
        const triCount = view.getUint32(80, true);
        const expectedMinSize = 84 + triCount * 50;
        if (triCount === 0 || source.size < expectedMinSize) {
          // Some exporters leave padding or unusual header; only fail if triCount is absurd or 0
          if (triCount === 0) {
            throw new Error('El archivo STL no contiene triángulos.');
          }
        }
      }
    } else if (format === 'obj') {
      const text = await source.text();
      if (!/\b(v|vn|vt|f)\s+/m.test(text)) {
        throw new Error('El archivo OBJ está vacío o no contiene geometría válida.');
      }
    }
  }
}

export interface LoadedModelResult {
  object: THREE.Group;
  stats: LoadedModelStats;
  animations: THREE.AnimationClip[];
}

export interface LoadModelOptions {
  maxAnisotropy?: number;
  onProgress?: (progress: LoadProgress) => void;
}

function extractStats(
  root: THREE.Object3D,
  format: ModelFormat,
  animations: THREE.AnimationClip[],
  usedDefaultMaterial: boolean,
  mtlApplied: boolean,
  missingReferences: string[],
  stlHasColors: boolean,
  stlAlpha: number,
): LoadedModelStats {
  let meshCount = 0;
  let vertexCount = 0;
  let triangleCount = 0;
  let hasVertexColors = false;
  const materialSet = new Set<THREE.Material>();
  const textureSet = new Set<THREE.Texture>();
  const normalMapSet = new Set<THREE.Texture>();

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.isEmpty() ? new THREE.Vector3(0, 0, 0) : box.getSize(new THREE.Vector3());

  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount += 1;

    const geom = mesh.geometry;
    if (geom) {
      const pos = geom.getAttribute('position');
      if (pos) {
        vertexCount += pos.count;
        if (geom.index) {
          triangleCount += Math.floor(geom.index.count / 3);
        } else {
          triangleCount += Math.floor(pos.count / 3);
        }
      }
      if (geom.getAttribute('color')) {
        hasVertexColors = true;
      }
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      if (!m) return;
      materialSet.add(m);
      const std = m as THREE.MeshStandardMaterial;
      if (std.normalMap) {
        normalMapSet.add(std.normalMap);
      }
      const record = m as unknown as Record<string, unknown>;
      for (const k of Object.keys(record)) {
        const v = record[k];
        if (v && typeof v === 'object' && (v as THREE.Texture).isTexture) {
          textureSet.add(v as THREE.Texture);
        }
      }
    });
  });

  if (meshCount === 0 || vertexCount === 0) {
    throw new Error('El modelo no contiene mallas o vértices visibles.');
  }

  return {
    format,
    meshCount,
    materialCount: materialSet.size,
    textureCount: textureSet.size,
    normalMapCount: normalMapSet.size,
    vertexCount,
    triangleCount,
    rawBounds: {
      width: size.x,
      height: size.y,
      depth: size.z,
    },
    hasVertexColors,
    stlHasColors,
    stlAlpha,
    hasAnimations: animations.length > 0,
    animationCount: animations.length,
    usedDefaultMaterial,
    mtlApplied,
    missingReferences,
  };
}

async function parseLoadedScene(
  format: ModelFormat,
  primaryUrl: string,
  mtlUrl: string | null,
  manager: THREE.LoadingManager,
  missingReferences: Set<string>,
  options: LoadModelOptions,
): Promise<LoadedModelResult> {
  const maxAnisotropy = options.maxAnisotropy ?? 4;
  const onProgress = options.onProgress;

  onProgress?.({ phase: 'parsing', percent: 35, label: `Procesando formato ${format.toUpperCase()}...` });

  let rootGroup = new THREE.Group();
  let animations: THREE.AnimationClip[] = [];
  let usedDefaultMaterial = false;
  let mtlApplied = false;
  let stlHasColors = false;
  let stlAlpha = 1;

  if (format === 'glb' || format === 'gltf') {
    const loader = new GLTFLoader(manager);
    loader.setCrossOrigin('anonymous');
    const dracoLoader = new DRACOLoader(manager);
    dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
    loader.setDRACOLoader(dracoLoader);

    const gltf = await new Promise<GLTF>((resolve, reject) => {
      loader.load(
        primaryUrl,
        resolve,
        (evt) => {
          if (evt.total > 0) {
            const pct = 35 + Math.round((evt.loaded / evt.total) * 50);
            onProgress?.({ phase: 'parsing', percent: Math.min(85, pct), label: 'Cargando escena glTF...' });
          }
        },
        (err) => reject(err),
      );
    }).finally(() => {
      dracoLoader.dispose();
    });

    rootGroup = gltf.scene || new THREE.Group();
    animations = gltf.animations || [];

    rootGroup.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (m) configureTextureColorSpaces(m, maxAnisotropy);
      });
    });
  } else if (format === 'stl') {
    const loader = new STLLoader(manager);
    loader.setCrossOrigin('anonymous');
    const geometry = await new Promise<STLBufferGeometry>((resolve, reject) => {
      loader.load(
        primaryUrl,
        (geo) => resolve(geo as STLBufferGeometry),
        (evt) => {
          if (evt.total > 0) {
            const pct = 35 + Math.round((evt.loaded / evt.total) * 50);
            onProgress?.({ phase: 'parsing', percent: Math.min(85, pct), label: 'Leyendo geometría STL...' });
          }
        },
        (err) => reject(err),
      );
    });

    const posAttr = geometry.getAttribute('position');
    if (!posAttr || posAttr.count === 0) {
      geometry.dispose();
      throw new Error('El archivo STL no contiene geometría válida.');
    }

    if (!geometry.getAttribute('normal')) {
      geometry.computeVertexNormals();
    }

    stlHasColors = Boolean(geometry.hasColors || geometry.getAttribute('color'));
    stlAlpha =
      stlHasColors && typeof geometry.alpha === 'number' && Number.isFinite(geometry.alpha)
        ? Math.min(1, Math.max(0, geometry.alpha))
        : 1;

    const material = createNeutralStudioMaterial(stlHasColors, stlAlpha);
    usedDefaultMaterial = !stlHasColors;

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'STL_Mesh';
    mesh.userData.isStlMesh = true;
    mesh.userData.stlHasColors = stlHasColors;
    mesh.userData.stlAlpha = stlAlpha;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    rootGroup.add(mesh);
  } else if (format === 'obj') {
    const objLoader = new OBJLoader(manager);
    objLoader.setCrossOrigin('anonymous');

    if (mtlUrl) {
      onProgress?.({ phase: 'materials', percent: 50, label: 'Cargando materiales MTL y texturas...' });
      const mtlLoader = new MTLLoader(manager);
      mtlLoader.setCrossOrigin('anonymous');
      const materials = await new Promise<MTLLoader.MaterialCreator>((resolve, reject) => {
        mtlLoader.load(mtlUrl, resolve, undefined, reject);
      });
      materials.preload();

      Object.values(materials.materials).forEach((mat) => {
        configureTextureColorSpaces(mat, maxAnisotropy);
      });

      objLoader.setMaterials(materials);
      mtlApplied = true;
    }

    const obj = await new Promise<THREE.Group>((resolve, reject) => {
      objLoader.load(
        primaryUrl,
        resolve,
        (evt) => {
          if (evt.total > 0) {
            const pct = 55 + Math.round((evt.loaded / evt.total) * 35);
            onProgress?.({ phase: 'parsing', percent: Math.min(90, pct), label: 'Construyendo mallas OBJ...' });
          }
        },
        (err) => reject(err),
      );
    });

    rootGroup = obj;
    rootGroup.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (!mesh.geometry.getAttribute('normal')) {
        mesh.geometry.computeVertexNormals();
      }
      if (!mtlApplied || !mesh.material) {
        const hasColors = Boolean(mesh.geometry.getAttribute('color'));
        mesh.material = createNeutralStudioMaterial(hasColors, 1);
        usedDefaultMaterial = true;
      } else {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (m) configureTextureColorSpaces(m, maxAnisotropy);
        });
      }
    });
  }

  const stats = extractStats(
    rootGroup,
    format,
    animations,
    usedDefaultMaterial,
    mtlApplied,
    Array.from(missingReferences),
    stlHasColors,
    stlAlpha,
  );

  onProgress?.({ phase: 'ready', percent: 100, label: 'Modelo listo en el visor' });

  return {
    object: rootGroup,
    stats,
    animations,
  };
}

export async function loadModelFromBundle(
  bundle: ModelBundle,
  blobRegistry: BlobUrlRegistry,
  options: LoadModelOptions = {},
): Promise<LoadedModelResult> {
  options.onProgress?.({ phase: 'reading', percent: 10, label: 'Validando archivo...' });

  await validatePrimaryFileIntegrity(bundle.format, bundle.primaryAsset.file);

  const primaryUrl = blobRegistry.create(bundle.primaryAsset.file);
  let mtlUrl: string | null = null;

  const entries: Array<{ relativePath: string; fileName: string; url: string }> = [
    {
      relativePath: bundle.primaryAsset.relativePath,
      fileName: bundle.primaryAsset.fileName,
      url: primaryUrl,
    },
  ];

  for (const companion of bundle.companions) {
    const url = blobRegistry.create(companion.file);
    entries.push({
      relativePath: companion.relativePath,
      fileName: companion.fileName,
      url,
    });
    if (companion.role === 'material' && !mtlUrl) {
      mtlUrl = url;
    }
  }

  const lookup = buildLookupMap(entries);
  const exactUrls = new Set(entries.map((e) => e.url));
  const missingReferences = new Set<string>();

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => resolveMappedUrl(url, lookup, exactUrls, missingReferences));

  try {
    return await parseLoadedScene(
      bundle.format,
      primaryUrl,
      mtlUrl,
      manager,
      missingReferences,
      options,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `No se pudo cargar el archivo ${bundle.format.toUpperCase()}: ${message}`,
    );
  }
}

export async function loadModelFromRemoteAssets(
  format: ModelFormat,
  primaryDownloadUrl: string,
  assets: SavedProjectAsset[],
  options: LoadModelOptions = {},
): Promise<LoadedModelResult> {
  options.onProgress?.({ phase: 'reading', percent: 15, label: 'Descargando modelo desde Storage...' });

  const entries = assets.map((a) => ({
    relativePath: a.relativePath,
    fileName: a.fileName,
    url: a.downloadUrl,
  }));

  const lookup = buildLookupMap(entries);
  const exactUrls = new Set(entries.map((e) => e.url));
  const missingReferences = new Set<string>();

  const mtlAsset = assets.find((a) => a.role === 'material');
  const mtlUrl = mtlAsset ? mtlAsset.downloadUrl : null;

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => resolveMappedUrl(url, lookup, exactUrls, missingReferences));

  try {
    return await parseLoadedScene(
      format,
      primaryDownloadUrl,
      mtlUrl,
      manager,
      missingReferences,
      options,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Error al abrir el proyecto guardado (${format.toUpperCase()}): ${message}`);
  }
}
