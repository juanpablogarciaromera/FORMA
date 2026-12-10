import {
  DEFAULT_FLOOR_SETTINGS,
  DEFAULT_SCENE_BACKDROP_SETTINGS,
  DEFAULT_WALL_SETTINGS,
  type EnvironmentCombinationPreset,
  type FloorTextureFit,
  type SceneCategory,
  type WallMaterialCategory,
} from '../types/model3d';
import {
  validateCustomFloorImageFile,
  verifyRasterImageMagicBytes,
  type FloorColorPreset,
  type FloorUvTransformResult,
} from './floorMaterials';

export const WALL_COLOR_PRESETS: readonly FloorColorPreset[] = [
  { id: 'blanco_puro', label: 'Blanco puro', hex: '#ffffff' },
  { id: 'blanco_calido', label: 'Blanco cálido', hex: '#faf6f0' },
  { id: 'gris_claro', label: 'Gris claro', hex: '#e5e7eb' },
  { id: 'gris_cemento', label: 'Gris cemento', hex: '#9ca3af' },
  { id: 'gris_oscuro', label: 'Gris oscuro', hex: '#374151' },
  { id: 'negro', label: 'Negro', hex: '#111827' },
  { id: 'beige', label: 'Beige', hex: '#e6dccf' },
  { id: 'arena', label: 'Arena', hex: '#dfd0b8' },
  { id: 'verde_salvia', label: 'Verde salvia', hex: '#8fa38f' },
  { id: 'azul', label: 'Azul', hex: '#2c4f7c' },
  { id: 'azul_noche', label: 'Azul noche', hex: '#172554' },
  { id: 'terracota', label: 'Terracota', hex: '#b4533c' },
  { id: 'violeta', label: 'Violeta', hex: '#6d28d9' },
] as const;

export interface WallMaterialDefinition {
  id: string;
  name: string;
  category: WallMaterialCategory;
  texturePath: string;
  fileName: string;
  description: string;
  defaultRoughness: number;
  defaultMetalness: number;
  defaultReflectivity: number;
  defaultRepeatX: number;
  defaultRepeatY: number;
  fallbackColor: string;
}

/**
 * Strictly backed by the real image files on disk inside /public/assets/aistudio/.
 * Never invent external URLs or missing file paths.
 */
export const WALL_MATERIALS: readonly WallMaterialDefinition[] = [
  {
    id: 'pared_hormigon_arq',
    name: 'Hormigón arquitectónico',
    category: 'Neutral',
    texturePath: '/assets/aistudio/image_dcf968a4.png',
    fileName: 'image_dcf968a4.png',
    description: 'Revestimiento mural de hormigón visto gris neutro satinado',
    defaultRoughness: 0.78,
    defaultMetalness: 0,
    defaultReflectivity: 0.22,
    defaultRepeatX: 6,
    defaultRepeatY: 6,
    fallbackColor: '#9a9d9e',
  },
  {
    id: 'pared_travertino_beige',
    name: 'Terrazo / Piedra beige',
    category: 'Neutral',
    texturePath: '/assets/aistudio/image_2fecdd90.png',
    fileName: 'image_2fecdd90.png',
    description: 'Panel mural cálido en piedra mineral crema y beige',
    defaultRoughness: 0.48,
    defaultMetalness: 0,
    defaultReflectivity: 0.4,
    defaultRepeatX: 6,
    defaultRepeatY: 6,
    fallbackColor: '#e8dfd3',
  },
  {
    id: 'pared_azulejos_blancos',
    name: 'Azulejos blancos',
    category: 'Ceramic',
    texturePath: '/assets/aistudio/image_b0fdb0bd.png',
    fileName: 'image_b0fdb0bd.png',
    description: 'Grilla cerámica blanca de junta fina con brillo controlado',
    defaultRoughness: 0.34,
    defaultMetalness: 0,
    defaultReflectivity: 0.58,
    defaultRepeatX: 6,
    defaultRepeatY: 6,
    fallbackColor: '#ececeb',
  },
  {
    id: 'pared_hormigon_industrial',
    name: 'Hormigón industrial',
    category: 'Industrial',
    texturePath: '/assets/aistudio/image_dcf968a4.png',
    fileName: 'image_dcf968a4.png',
    description: 'Muro industrial continuo en cemento alisado de alto contraste',
    defaultRoughness: 0.85,
    defaultMetalness: 0.04,
    defaultReflectivity: 0.18,
    defaultRepeatX: 5,
    defaultRepeatY: 5,
    fallbackColor: '#7b7f82',
  },
  {
    id: 'pared_listones_madera',
    name: 'Listones de nogal',
    category: 'Wood',
    texturePath: '/assets/aistudio/image_44ab3c36.png',
    fileName: 'image_44ab3c36.png',
    description: 'Tablas verticales de nogal oscuro con veta natural continua',
    defaultRoughness: 0.56,
    defaultMetalness: 0,
    defaultReflectivity: 0.34,
    defaultRepeatX: 6,
    defaultRepeatY: 6,
    fallbackColor: '#3f281b',
  },
] as const;

export const WALL_CATEGORY_LABELS: Record<'All' | WallMaterialCategory, string> = {
  All: 'Todos',
  Neutral: 'Paredes neutras',
  Ceramic: 'Cerámicos',
  Industrial: 'Industriales',
  Wood: 'Maderas y acabados',
};

export const POPULATED_WALL_CATEGORIES: readonly ('All' | WallMaterialCategory)[] = [
  'All',
  ...Array.from(new Set(WALL_MATERIALS.map((m) => m.category))),
];

export function getWallMaterialById(id: string): WallMaterialDefinition | undefined {
  return WALL_MATERIALS.find((m) => m.id === id);
}

export interface PhotoSceneDefinition {
  id: string;
  name: string;
  category: Exclude<SceneCategory, 'All'>;
  imagePath: string;
  description: string;
}

/**
 * Only real photographic scene assets present in /public/ belong here.
 * Currently 0 photographic scene files exist on disk, so this stays empty
 * and users assign real photos imported in MY GALLERY.
 */
export const PHOTO_SCENES: readonly PhotoSceneDefinition[] = [];

export const SCENE_CATEGORY_LABELS: Record<SceneCategory, string> = {
  All: 'Todos',
  Interiores: 'Interiores',
  Exteriores: 'Exteriores',
  Industriales: 'Industriales',
};

export const SCENE_CATEGORIES: readonly SceneCategory[] = [
  'All',
  'Interiores',
  'Exteriores',
  'Industriales',
];

export function getPhotoSceneById(id: string): PhotoSceneDefinition | undefined {
  return PHOTO_SCENES.find((s) => s.id === id);
}

export const BUILTIN_ENVIRONMENT_COMBINATIONS: readonly EnvironmentCombinationPreset[] = [
  {
    id: 'preset_studio_minimal',
    name: 'Estudio minimalista',
    description: 'Piso gris claro + pared blanco cálido sin distorsión',
    isBuiltin: true,
    floorSettings: {
      ...DEFAULT_FLOOR_SETTINGS,
      mode: 'solid',
      visible: true,
      color: '#e5e7eb',
      roughness: 0.68,
      reflectivity: 0.4,
    },
    wallSettings: {
      ...DEFAULT_WALL_SETTINGS,
      mode: 'solid',
      visible: true,
      color: '#faf6f0',
      roughness: 0.82,
      blur: 0,
    },
    sceneBackdropSettings: { ...DEFAULT_SCENE_BACKDROP_SETTINGS, visible: false },
  },
  {
    id: 'preset_galeria_ceramica_madera',
    name: 'Galería cerámica y nogal',
    description: 'Porcelanato blanco en piso + muro en listones de nogal',
    isBuiltin: true,
    floorSettings: {
      ...DEFAULT_FLOOR_SETTINGS,
      mode: 'material',
      visible: true,
      materialId: 'ceramica_blanca',
      roughness: 0.36,
      reflectivity: 0.65,
      repeatX: 6,
      repeatY: 6,
    },
    wallSettings: {
      ...DEFAULT_WALL_SETTINGS,
      mode: 'material',
      visible: true,
      materialId: 'pared_listones_madera',
      roughness: 0.56,
      reflectivity: 0.34,
      repeatX: 6,
      repeatY: 6,
      blur: 0,
    },
    sceneBackdropSettings: { ...DEFAULT_SCENE_BACKDROP_SETTINGS, visible: false },
  },
  {
    id: 'preset_hormigon_industrial',
    name: 'Taller hormigón',
    description: 'Losa de hormigón pulido + muro industrial con desenfoque sutil',
    isBuiltin: true,
    floorSettings: {
      ...DEFAULT_FLOOR_SETTINGS,
      mode: 'material',
      visible: true,
      materialId: 'hormigon_pulido',
      roughness: 0.72,
      reflectivity: 0.25,
      repeatX: 5,
      repeatY: 5,
    },
    wallSettings: {
      ...DEFAULT_WALL_SETTINGS,
      mode: 'material',
      visible: true,
      materialId: 'pared_hormigon_industrial',
      roughness: 0.85,
      reflectivity: 0.18,
      repeatX: 5,
      repeatY: 5,
      blur: 20,
    },
    sceneBackdropSettings: { ...DEFAULT_SCENE_BACKDROP_SETTINGS, visible: false },
  },
  {
    id: 'preset_terrazo_calido',
    name: 'Terrazo cálido',
    description: 'Piso terrazo mineral beige + pared arena mate',
    isBuiltin: true,
    floorSettings: {
      ...DEFAULT_FLOOR_SETTINGS,
      mode: 'material',
      visible: true,
      materialId: 'terrazo_beige',
      roughness: 0.34,
      reflectivity: 0.55,
      repeatX: 6,
      repeatY: 6,
    },
    wallSettings: {
      ...DEFAULT_WALL_SETTINGS,
      mode: 'solid',
      visible: true,
      color: '#dfd0b8',
      roughness: 0.8,
      blur: 0,
    },
    sceneBackdropSettings: { ...DEFAULT_SCENE_BACKDROP_SETTINGS, visible: false },
  },
];

/**
 * Aspect-preserving UV calculation for both horizontal Floor (planeAspect = 1)
 * and rectangular vertical Wall (planeAspect = wallWidth / wallHeight).
 * Prevents bricks, tiles, or vertical wood slats from stretching horizontally.
 */
export function computeSurfaceUvTransform(
  settings: {
    textureScale: number;
    repeatX: number;
    repeatY: number;
    rotationDeg: number;
    textureFit: FloorTextureFit;
  },
  imageWidth = 1024,
  imageHeight = 1024,
  planeAspect = 1,
): FloorUvTransformResult {
  const scale = Math.max(0.1, Math.min(10, Number(settings.textureScale) || 1));
  const baseRepX = Math.max(0.25, Math.min(40, Number(settings.repeatX) || 1));
  const baseRepY = Math.max(0.25, Math.min(40, Number(settings.repeatY) || 1));
  const safeW = Math.max(1, Number(imageWidth) || 1);
  const safeH = Math.max(1, Number(imageHeight) || 1);
  const imageAspect = safeW / safeH;
  const safePlaneAspect = Math.max(0.1, Number(planeAspect) || 1);
  const combinedRatio = imageAspect / safePlaneAspect;
  const rotationRad = ((Number(settings.rotationDeg) || 0) * Math.PI) / 180;
  const fit: FloorTextureFit = settings.textureFit || 'repeat';

  if (fit === 'stretch') {
    return {
      wrapMode: 'clamp',
      repeatX: 1,
      repeatY: 1,
      offsetX: 0,
      offsetY: 0,
      rotationRad,
    };
  }

  if (fit === 'fit') {
    let rx = 1 / scale;
    let ry = 1 / scale;
    if (combinedRatio < 1) {
      // Plane is wider relative to image aspect: preserve unstretched centered image width
      rx = (1 / scale) / combinedRatio;
    } else if (combinedRatio > 1) {
      // Image is wider relative to plane aspect
      ry = (1 / scale) * combinedRatio;
    }
    return {
      wrapMode: 'clamp',
      repeatX: rx,
      repeatY: ry,
      offsetX: (1 - rx) * 0.5,
      offsetY: (1 - ry) * 0.5,
      rotationRad,
    };
  }

  // 'repeat': ensure natural world-space texel aspect matches imageAspect on any planeAspect
  const repX = baseRepX / scale;
  const repY = (baseRepY / scale) * combinedRatio;

  return {
    wrapMode: 'repeat',
    repeatX: Math.max(0.1, Math.min(100, repX)),
    repeatY: Math.max(0.1, Math.min(100, repY)),
    offsetX: 0,
    offsetY: 0,
    rotationRad,
  };
}

export async function readImageDimensions(
  file: File,
): Promise<{ width: number; height: number; detectedMime: 'image/png' | 'image/jpeg' | 'image/webp' }> {
  const syncError = validateCustomFloorImageFile(file);
  if (syncError) {
    throw new Error(syncError);
  }
  const detectedMime = await verifyRasterImageMagicBytes(file, file.name);

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    let settled = false;

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
    };

    img.onload = () => {
      if (settled) return;
      settled = true;
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      cleanup();
      if (!w || !h) {
        reject(new Error(`No se pudo decodificar la imagen "${file.name}".`));
        return;
      }
      resolve({ width: w, height: h, detectedMime });
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error(
          `El archivo "${file.name}" está dañado o no puede decodificarse como imagen PNG/JPG/WEBP.`,
        ),
      );
    };
    img.src = objectUrl;
  });
}

/**
 * Resolves external HTTPS URLs through FORMA's CORS-safe image proxy when needed
 * so WebGL TextureLoader and <img> elements never fail with CORS/ORB blocks.
 */
export function getRenderableImageUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('/') ||
    /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com)\//i.test(trimmed)
  ) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}
