import type {
  FloorMaterialCategory,
  FloorSettings,
  FloorTextureFit,
} from '../types/model3d';

export interface FloorColorPreset {
  id: string;
  label: string;
  hex: string;
}

export const FLOOR_COLOR_PRESETS: readonly FloorColorPreset[] = [
  { id: 'blanco', label: 'Blanco', hex: '#ffffff' },
  { id: 'blanco_calido', label: 'Blanco cálido', hex: '#faf6f0' },
  { id: 'gris_claro', label: 'Gris claro', hex: '#e5e7eb' },
  { id: 'gris_cemento', label: 'Gris cemento', hex: '#9ca3af' },
  { id: 'gris_oscuro', label: 'Gris oscuro', hex: '#374151' },
  { id: 'negro', label: 'Negro', hex: '#111827' },
  { id: 'beige', label: 'Beige', hex: '#e6dccf' },
  { id: 'arena', label: 'Arena', hex: '#dfd0b8' },
  { id: 'marron', label: 'Marrón', hex: '#6b4423' },
  { id: 'verde', label: 'Verde', hex: '#3b6e52' },
  { id: 'azul', label: 'Azul', hex: '#2c4f7c' },
  { id: 'violeta', label: 'Violeta', hex: '#6d28d9' },
] as const;

export interface FloorMaterialDefinition {
  id: string;
  name: string;
  category: FloorMaterialCategory;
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
 * Strictly backed by the real floor material files present in /public/assets/aistudio/.
 */
export const FLOOR_MATERIALS: readonly FloorMaterialDefinition[] = [
  {
    id: 'ceramica_blanca',
    name: 'Cerámica blanca',
    category: 'Ceramic',
    texturePath: '/assets/aistudio/image_b0fdb0bd.png',
    fileName: 'image_b0fdb0bd.png',
    description: 'Porcelanato mate con juntas finas cuadradas 3×3',
    defaultRoughness: 0.36,
    defaultMetalness: 0,
    defaultReflectivity: 0.65,
    defaultRepeatX: 6,
    defaultRepeatY: 6,
    fallbackColor: '#ececeb',
  },
  {
    id: 'nogal_oscuro',
    name: 'Nogal oscuro',
    category: 'Wood',
    texturePath: '/assets/aistudio/image_44ab3c36.png',
    fileName: 'image_44ab3c36.png',
    description: 'Tablas verticales de madera nogal con veta natural',
    defaultRoughness: 0.54,
    defaultMetalness: 0,
    defaultReflectivity: 0.38,
    defaultRepeatX: 5,
    defaultRepeatY: 5,
    fallbackColor: '#3f281b',
  },
  {
    id: 'terrazo_beige',
    name: 'Terrazo beige',
    category: 'Stone',
    texturePath: '/assets/aistudio/image_2fecdd90.png',
    fileName: 'image_2fecdd90.png',
    description: 'Piedra terrazo cálida con áridos minerales crema',
    defaultRoughness: 0.32,
    defaultMetalness: 0,
    defaultReflectivity: 0.6,
    defaultRepeatX: 6,
    defaultRepeatY: 6,
    fallbackColor: '#e8dfd3',
  },
  {
    id: 'hormigon_pulido',
    name: 'Hormigón pulido',
    category: 'Concrete',
    texturePath: '/assets/aistudio/image_dcf968a4.png',
    fileName: 'image_dcf968a4.png',
    description: 'Losa arquitectónica de cemento alisado gris neutro',
    defaultRoughness: 0.72,
    defaultMetalness: 0,
    defaultReflectivity: 0.25,
    defaultRepeatX: 5,
    defaultRepeatY: 5,
    fallbackColor: '#9a9d9e',
  },
] as const;

export const FLOOR_CATEGORY_LABELS: Record<'All' | FloorMaterialCategory, string> = {
  All: 'Todos',
  Ceramic: 'Cerámica',
  Wood: 'Madera',
  Concrete: 'Hormigón',
  Stone: 'Piedra',
  Marble: 'Mármol',
  Outdoor: 'Exterior',
  Other: 'Otros',
};

export const POPULATED_FLOOR_CATEGORIES: readonly ('All' | FloorMaterialCategory)[] = [
  'All',
  ...Array.from(new Set(FLOOR_MATERIALS.map((m) => m.category))),
];

export function getFloorMaterialById(id: string): FloorMaterialDefinition | undefined {
  return FLOOR_MATERIALS.find((m) => m.id === id);
}

export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim();
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) {
    return withHash.toLowerCase();
  }
  return null;
}

export interface RgbChannels {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RgbChannels | null {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;
  const int = parseInt(normalized.slice(1), 16);
  return {
    r: (int >> 16) & 255,
    g: (int >> 8) & 255,
    b: int & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function parseRgbChannel(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 0 || num > 255) return null;
  return num;
}

export interface FloorUvTransformResult {
  wrapMode: 'repeat' | 'clamp';
  repeatX: number;
  repeatY: number;
  offsetX: number;
  offsetY: number;
  rotationRad: number;
}

export function computeFloorUvTransform(
  settings: Pick<
    FloorSettings,
    'textureScale' | 'repeatX' | 'repeatY' | 'rotationDeg' | 'textureFit'
  >,
  imageWidth = 1024,
  imageHeight = 1024,
): FloorUvTransformResult {
  const scale = Math.max(0.1, Math.min(10, Number(settings.textureScale) || 1));
  const baseRepX = Math.max(0.25, Math.min(40, Number(settings.repeatX) || 1));
  const baseRepY = Math.max(0.25, Math.min(40, Number(settings.repeatY) || 1));
  const safeW = Math.max(1, Number(imageWidth) || 1);
  const safeH = Math.max(1, Number(imageHeight) || 1);
  const imageAspect = safeW / safeH;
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
    // Aspect-ratio-preserving single/scaled projection without distortion
    let rx = 1 / scale;
    let ry = 1 / scale;
    if (imageAspect > 1) {
      rx = (1 / scale) / imageAspect;
    } else if (imageAspect < 1) {
      ry = (1 / scale) * imageAspect;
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

  // 'repeat': tile uniformly divided by textureScale, compensating non-square textures
  const repX = (baseRepX / scale) / (imageAspect > 1 ? imageAspect : 1);
  const repY = (baseRepY / scale) * (imageAspect < 1 ? imageAspect : 1);

  return {
    wrapMode: 'repeat',
    repeatX: Math.max(0.1, Math.min(100, repX)),
    repeatY: Math.max(0.1, Math.min(100, repY)),
    offsetX: 0,
    offsetY: 0,
    rotationRad,
  };
}

export const ACCEPTED_CUSTOM_FLOOR_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'] as const;

export function validateCustomFloorImageFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const validExt = ACCEPTED_CUSTOM_FLOOR_EXTENSIONS.some((ext) => lower.endsWith(ext));
  const validMime = /^image\/(png|jpeg|jpg|webp)$/i.test(file.type || '');
  if (!validExt && !validMime) {
    return `Formato de imagen no compatible ("${file.name}"). Usá PNG, JPG, JPEG o WEBP.`;
  }
  const maxBytes = 25 * 1024 * 1024;
  if (file.size > maxBytes) {
    return 'La imagen del piso supera el límite de 25 MB.';
  }
  return null;
}
