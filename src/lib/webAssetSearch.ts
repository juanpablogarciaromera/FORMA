import { verifyRasterImageMagicBytes } from './floorMaterials';

export type WebAssetSearchKind = 'all' | 'textures' | 'backgrounds';

export interface WebAssetSearchResult {
  id: string;
  title: string;
  source: 'Poly Haven' | 'Openverse' | 'Wikimedia';
  kind: 'texture' | 'background';
  thumbUrl: string;
  imageUrl: string;
  width?: number;
  height?: number;
  license?: string;
  author?: string;
  tags: string[];
  categories: string[];
}

export interface WebAssetSearchResponse {
  query: string;
  translatedQuery: string;
  kind: WebAssetSearchKind;
  page: number;
  results: WebAssetSearchResult[];
  error?: string;
}

export interface WebSearchQuickChip {
  label: string;
  query: string;
  kind: WebAssetSearchKind;
}

export const WEB_SEARCH_QUICK_CHIPS: readonly WebSearchQuickChip[] = [
  { label: 'Madera / Parquet', query: 'madera roble', kind: 'textures' },
  { label: 'Mármol / Piedra', query: 'mármol piedra', kind: 'textures' },
  { label: 'Hormigón / Cemento', query: 'hormigón pulido', kind: 'textures' },
  { label: 'Terrazo / Cerámica', query: 'terrazo cerámica', kind: 'textures' },
  { label: 'Estudio minimalista', query: 'estudio blanco', kind: 'backgrounds' },
  { label: 'Interiores', query: 'interior moderno', kind: 'backgrounds' },
  { label: 'Exteriores', query: 'paisaje arquitectura exterior', kind: 'backgrounds' },
  { label: 'Industrial / Metal', query: 'metal acero', kind: 'textures' },
] as const;

export async function searchWebEnvironmentAssets(
  query: string,
  kind: WebAssetSearchKind = 'all',
  page = 1,
  signal?: AbortSignal,
): Promise<WebAssetSearchResponse> {
  const params = new URLSearchParams({
    q: query.trim(),
    kind,
    page: String(page),
  });

  const res = await fetch(`/api/web-search?${params.toString()}`, { signal });
  const json = (await res.json()) as WebAssetSearchResponse;
  if (!res.ok) {
    throw new Error(json.error || 'No se pudo consultar el buscador web de texturas y fondos.');
  }
  return json;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function getWebAssetProxyUrl(imageUrl: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(imageUrl)}`;
}

export async function fetchWebAssetAsFile(item: WebAssetSearchResult): Promise<File> {
  const proxyUrl = getWebAssetProxyUrl(item.imageUrl);
  const res = await fetch(proxyUrl);
  if (!res.ok) {
    let message = 'No se pudo descargar la imagen seleccionada desde el servidor web.';
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson.error) message = errJson.error;
    } catch {
      // Ignore parse failure
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  if (!blob || blob.size === 0) {
    throw new Error('La imagen seleccionada devolvió un archivo vacío. Elegí otra textura.');
  }
  const detectedMime = await verifyRasterImageMagicBytes(blob, item.title || 'web_asset');
  const ext = MIME_TO_EXT[detectedMime] || 'jpg';
  const baseSlug = item.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const fileName = `${baseSlug || 'web_asset'}_${item.source.toLowerCase().replace(/\s+/g, '')}.${ext}`;
  return new File([blob], fileName, { type: detectedMime });
}
