import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const USER_AGENT = 'FORMA-3D-Workspace/2.0 (https://github.com/forma-3d)';

export interface WebSearchItem {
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

interface PolyHavenAssetEntry {
  name?: string;
  categories?: string[];
  tags?: string[];
  authors?: Record<string, string>;
}

const SPANISH_TO_ENGLISH: Record<string, string> = {
  piso: 'floor',
  pisos: 'floor',
  suelo: 'floor',
  madera: 'wood',
  roble: 'oak',
  nogal: 'walnut',
  pino: 'pine',
  parquet: 'parquet wood',
  marmol: 'marble',
  mármol: 'marble',
  piedra: 'stone',
  granito: 'granite',
  terrazo: 'terrazzo',
  terrazzo: 'terrazzo',
  hormigon: 'concrete',
  hormigón: 'concrete',
  cemento: 'concrete',
  concreto: 'concrete',
  ceramica: 'ceramic',
  cerámica: 'ceramic',
  azulejo: 'tile',
  azulejos: 'tiles',
  baldosa: 'tile',
  baldosas: 'tiles',
  ladrillo: 'brick',
  ladrillos: 'bricks',
  pared: 'wall',
  paredes: 'wall',
  muro: 'wall',
  metal: 'metal',
  acero: 'steel',
  hierro: 'iron',
  cobre: 'copper',
  oro: 'gold',
  bronce: 'bronze',
  tela: 'fabric',
  alfombra: 'carpet',
  cuero: 'leather',
  arena: 'sand',
  tierra: 'ground',
  pasto: 'grass',
  cesped: 'grass',
  césped: 'grass',
  grava: 'gravel',
  asfalto: 'asphalt',
  vidrio: 'glass',
  fondo: 'background',
  fondos: 'background',
  escenario: 'studio',
  estudio: 'studio',
  interior: 'interior',
  interiores: 'interior',
  moderno: 'modern',
  moderna: 'modern',
  exterior: 'outdoor',
  exteriores: 'outdoor',
  arquitectura: 'architecture',
  paisaje: 'landscape',
  ciudad: 'city',
  urbano: 'urban',
  bosque: 'forest',
  naturaleza: 'nature',
  montana: 'mountain',
  montaña: 'mountain',
  playa: 'beach',
  cielo: 'sky',
  noche: 'night',
  minimalista: 'minimalist',
  industrial: 'industrial',
  galeria: 'gallery',
  galería: 'gallery',
  blanco: 'white',
  negro: 'black',
  gris: 'gray',
  beige: 'beige',
  oscuro: 'dark',
  claro: 'light',
};

function expandBilingualQuery(raw: string): { raw: string; english: string; tokens: string[] } {
  const normalized = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const words = normalized
    .split(/[^a-z0-9]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);

  const rawWords = raw
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9áéíóúüñ]+/i)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);

  const translatedParts: string[] = [];
  const tokenSet = new Set<string>();

  for (const w of [...rawWords, ...words]) {
    tokenSet.add(w.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    const mapped = SPANISH_TO_ENGLISH[w];
    if (mapped) {
      translatedParts.push(mapped);
      for (const mw of mapped.split(/\s+/)) {
        tokenSet.add(mw);
      }
    } else {
      const clean = w.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      translatedParts.push(clean);
    }
  }

  const uniqueEnglish = Array.from(new Set(translatedParts.join(' ').split(/\s+/).filter(Boolean))).join(' ');
  return {
    raw: raw.trim(),
    english: uniqueEnglish || raw.trim(),
    tokens: Array.from(tokenSet),
  };
}

let polyHavenCache: { fetchedAt: number; data: Record<string, PolyHavenAssetEntry> } | null = null;
const polyHavenDiffuseCache = new Map<string, string>();
const MAX_DIFFUSE_CACHE_ENTRIES = 1000;

function setPolyHavenDiffuseCache(assetId: string, url: string): void {
  if (polyHavenDiffuseCache.size >= MAX_DIFFUSE_CACHE_ENTRIES && !polyHavenDiffuseCache.has(assetId)) {
    const oldestKey = polyHavenDiffuseCache.keys().next().value;
    if (oldestKey !== undefined) {
      polyHavenDiffuseCache.delete(oldestKey);
    }
  }
  polyHavenDiffuseCache.set(assetId, url);
}

async function getPolyHavenCatalog(): Promise<Record<string, PolyHavenAssetEntry>> {
  const now = Date.now();
  if (polyHavenCache && now - polyHavenCache.fetchedAt < 30 * 60 * 1000) {
    return polyHavenCache.data;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch('https://api.polyhaven.com/assets?t=textures', {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return polyHavenCache?.data ?? {};
    const json = (await res.json()) as Record<string, PolyHavenAssetEntry>;
    polyHavenCache = { fetchedAt: now, data: json };
    return json;
  } catch {
    return polyHavenCache?.data ?? {};
  } finally {
    clearTimeout(timeout);
  }
}

async function resolvePolyHavenDiffuse(assetId: string): Promise<string | null> {
  const cached = polyHavenDiffuseCache.get(assetId);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`https://api.polyhaven.com/files/${encodeURIComponent(assetId)}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const files = (await res.json()) as Record<string, Record<string, Record<string, { url?: string }>>>;
    const candidate =
      files.Diffuse?.['1k']?.jpg?.url ||
      files.Diffuse?.['1k']?.png?.url ||
      files.diff?.['1k']?.jpg?.url ||
      files.Albedo?.['1k']?.jpg?.url ||
      files.Diffuse?.['2k']?.jpg?.url;
    if (candidate && /^https:\/\//i.test(candidate)) {
      setPolyHavenDiffuseCache(assetId, candidate);
      return candidate;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function searchPolyHavenTextures(
  tokens: string[],
  page: number,
  limit: number,
): Promise<WebSearchItem[]> {
  const catalog = await getPolyHavenCatalog();
  const entries = Object.entries(catalog);
  if (entries.length === 0) return [];

  const scored: Array<{ id: string; entry: PolyHavenAssetEntry; score: number }> = [];

  for (const [id, entry] of entries) {
    const name = (entry.name || id).toLowerCase();
    const cats = (entry.categories || []).map((c) => c.toLowerCase());
    const tags = (entry.tags || []).map((t) => t.toLowerCase());
    const haystack = `${id.toLowerCase()} ${name} ${cats.join(' ')} ${tags.join(' ')}`;

    if (tokens.length === 0) {
      scored.push({ id, entry, score: 1 });
      continue;
    }

    let score = 0;
    for (const token of tokens) {
      if (id.toLowerCase().includes(token)) score += 4;
      if (name.includes(token)) score += 4;
      if (cats.some((c) => c.includes(token))) score += 3;
      if (tags.some((t) => t.includes(token))) score += 3;
      else if (haystack.includes(token)) score += 1;
    }

    if (score > 0) {
      scored.push({ id, entry, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const start = (page - 1) * limit;
  const slice = scored.slice(start, start + limit);

  const resolved = await Promise.all(
    slice.map(async ({ id, entry }) => {
      const diffuseUrl = await resolvePolyHavenDiffuse(id);
      if (!diffuseUrl) return null;
      const item: WebSearchItem = {
        id: `ph_${id}`,
        title: entry.name || id.replace(/_/g, ' '),
        source: 'Poly Haven',
        kind: 'texture',
        thumbUrl: `https://cdn.polyhaven.com/asset_img/thumbs/${encodeURIComponent(id)}.png?height=300`,
        imageUrl: diffuseUrl,
        width: 1024,
        height: 1024,
        license: 'CC0',
        author: entry.authors ? Object.keys(entry.authors)[0] : undefined,
        tags: (entry.tags || []).slice(0, 4),
        categories: (entry.categories || []).slice(0, 3),
      };
      return item;
    }),
  );

  return resolved.filter((item): item is WebSearchItem => item !== null);
}

async function searchOpenverseImages(
  query: string,
  page: number,
  limit: number,
  kind: 'texture' | 'background',
): Promise<WebSearchItem[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const params = new URLSearchParams({
      q: query,
      page: String(page),
      page_size: String(Math.min(20, limit + 4)),
      mature: 'false',
    });
    const res = await fetch(`https://api.openverse.org/v1/images/?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{
        id?: string;
        title?: string;
        url?: string;
        thumbnail?: string;
        width?: number;
        height?: number;
        license?: string;
        creator?: string;
        filetype?: string;
        tags?: Array<{ name?: string }>;
      }>;
    };

    const list: WebSearchItem[] = [];
    for (const r of data.results || []) {
      const imageUrl = (r.url || '').trim();
      const thumbUrl = (r.thumbnail || imageUrl).trim();
      const ft = (r.filetype || '').toLowerCase();
      if (!/^https:\/\//i.test(imageUrl) || !/^https:\/\//i.test(thumbUrl)) continue;
      if (ft === 'svg' || /\.svg(\?|$)/i.test(imageUrl)) continue;
      if ((r.width && r.width < 320) || (r.height && r.height < 320)) continue;

      list.push({
        id: `ov_${r.id || list.length}`,
        title: (r.title || query).slice(0, 80),
        source: 'Openverse',
        kind,
        thumbUrl,
        imageUrl,
        width: r.width,
        height: r.height,
        license: r.license ? r.license.toUpperCase() : undefined,
        author: r.creator || undefined,
        tags: (r.tags || [])
          .map((t) => t.name || '')
          .filter(Boolean)
          .slice(0, 4),
        categories: [],
      });
      if (list.length >= limit) break;
    }
    return list;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function searchWikimediaImages(
  query: string,
  page: number,
  limit: number,
  kind: 'texture' | 'background',
): Promise<WebSearchItem[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const offset = Math.max(0, (page - 1) * limit);
    const params = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrnamespace: '6',
      gsrsearch: query,
      gsrlimit: String(limit + 6),
      gsroffset: String(offset),
      prop: 'imageinfo',
      iiprop: 'url|mime|size',
      iiurlwidth: '1280',
      format: 'json',
      origin: '*',
    });
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid?: number;
            title?: string;
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              mime?: string;
              width?: number;
              height?: number;
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages || {});
    const items: WebSearchItem[] = [];
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info) continue;
      const mime = (info.mime || '').toLowerCase();
      if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') continue;
      if ((info.width && info.width < 400) || (info.height && info.height < 400)) continue;
      const imageUrl = (info.thumburl || info.url || '').trim();
      const thumbUrl = (info.thumburl || imageUrl).trim();
      if (!/^https:\/\//i.test(imageUrl)) continue;

      items.push({
        id: `wm_${p.pageid || items.length}`,
        title: (p.title || 'Imagen Wikimedia')
          .replace(/^File:/i, '')
          .replace(/\.[^.]+$/, '')
          .replace(/_/g, ' ')
          .slice(0, 80),
        source: 'Wikimedia',
        kind,
        thumbUrl,
        imageUrl,
        width: info.width,
        height: info.height,
        license: 'Wikimedia Commons',
        tags: [],
        categories: [],
      });
      if (items.length >= limit) break;
    }
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

function isBlockedIpAddress(ip: string): boolean {
  if (!net.isIP(ip)) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => !Number.isFinite(p))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  if (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  ) {
    return true;
  }
  if (lower.startsWith('::ffff:')) {
    return isBlockedIpAddress(lower.slice(7));
  }
  return false;
}

async function assertSafeExternalHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL inválida.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Solo se permiten URLs HTTPS seguras.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Host no permitido.');
  }
  if (net.isIP(host)) {
    if (isBlockedIpAddress(host)) {
      throw new Error('Dirección IP restringida.');
    }
    return parsed;
  }
  const lookup = await dns.lookup(host, { all: true });
  if (!lookup.length || lookup.some((entry) => isBlockedIpAddress(entry.address))) {
    throw new Error('Destino de red bloqueado.');
  }
  return parsed;
}

const MAX_PROXY_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_PROXY_REDIRECTS = 3;

function createSlidingRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  maxTrackedKeys?: number;
}) {
  const hits = new Map<string, number[]>();
  const maxKeys = options.maxTrackedKeys ?? 2000;

  return (req: Request, res: Response, next: () => void) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';

    const existing = hits.get(clientKey) ?? [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= options.maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Demasiadas solicitudes en poco tiempo. Esperá unos segundos e intentá nuevamente.',
      });
      return;
    }

    recent.push(now);
    hits.set(clientKey, recent);

    if (hits.size > maxKeys) {
      for (const [key, timestamps] of hits) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          hits.delete(key);
        }
        if (hits.size <= maxKeys) break;
      }
      while (hits.size > maxKeys) {
        const oldestKey = hits.keys().next().value;
        if (oldestKey === undefined) break;
        hits.delete(oldestKey);
      }
    }

    next();
  };
}

class ProxyHttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readStreamWithByteLimit(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
  controller: AbortController,
): Promise<Buffer> {
  const reader = body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        controller.abort();
        await reader.cancel().catch(() => undefined);
        throw new ProxyHttpError(413, 'La imagen supera el límite de 25 MB.');
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, totalBytes);
  } finally {
    reader.releaseLock();
  }
}

async function fetchSafeRemoteImage(
  initialUrl: string,
): Promise<{ contentType: string; buffer: Buffer }> {
  let currentUrl = initialUrl;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    for (let hop = 0; hop <= MAX_PROXY_REDIRECTS; hop++) {
      const safeUrl = await assertSafeExternalHttpsUrl(currentUrl);
      const upstream = await fetch(safeUrl.toString(), {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        await upstream.body?.cancel().catch(() => undefined);
        if (!location) {
          throw new ProxyHttpError(502, 'Redirección remota inválida.');
        }
        if (hop >= MAX_PROXY_REDIRECTS) {
          throw new ProxyHttpError(502, 'Demasiadas redirecciones al descargar la imagen.');
        }
        currentUrl = new URL(location, safeUrl).toString();
        continue;
      }

      if (!upstream.ok) {
        await upstream.body?.cancel().catch(() => undefined);
        throw new ProxyHttpError(
          upstream.status,
          `No se pudo descargar la imagen (${upstream.status}).`,
        );
      }

      const contentType = (upstream.headers.get('content-type') || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
        await upstream.body?.cancel().catch(() => undefined);
        throw new ProxyHttpError(
          415,
          'El recurso remoto no es una imagen raster válida (PNG/JPG/WEBP).',
        );
      }

      const declaredLength = Number(upstream.headers.get('content-length') || 0);
      if (declaredLength > MAX_PROXY_IMAGE_BYTES) {
        await upstream.body?.cancel().catch(() => undefined);
        throw new ProxyHttpError(413, 'La imagen supera el límite de 25 MB.');
      }

      if (!upstream.body) {
        throw new ProxyHttpError(502, 'La respuesta remota no contiene datos de imagen.');
      }

      const buffer = await readStreamWithByteLimit(
        upstream.body,
        MAX_PROXY_IMAGE_BYTES,
        controller,
      );
      if (buffer.byteLength === 0) {
        throw new ProxyHttpError(502, 'La imagen remota devolvió un archivo vacío.');
      }
      return { contentType, buffer };
    }

    throw new ProxyHttpError(502, 'Demasiadas redirecciones al descargar la imagen.');
  } finally {
    clearTimeout(timeout);
  }
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const webSearchRateLimiter = createSlidingRateLimiter({
    windowMs: 60_000,
    maxRequests: 45,
  });
  const imageProxyRateLimiter = createSlidingRateLimiter({
    windowMs: 60_000,
    maxRequests: 90,
  });

  app.get('/api/web-search', webSearchRateLimiter, async (req: Request, res: Response) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const rawKind = typeof req.query.kind === 'string' ? req.query.kind : 'all';
    const kind =
      rawKind === 'textures' || rawKind === 'backgrounds' || rawKind === 'all'
        ? rawKind
        : 'all';
    const pageRaw = typeof req.query.page === 'string' ? parseInt(req.query.page, 10) : 1;
    const page = Number.isFinite(pageRaw) ? Math.max(1, Math.min(10, pageRaw)) : 1;

    const effectiveQuery =
      rawQuery || (kind === 'backgrounds' ? 'modern architecture studio interior' : 'floor texture');
    const expanded = expandBilingualQuery(effectiveQuery);

    try {
      let textures: WebSearchItem[] = [];
      let backgrounds: WebSearchItem[] = [];

      if (kind === 'textures') {
        const [ph, ov] = await Promise.all([
          searchPolyHavenTextures(expanded.tokens, page, 10),
          searchOpenverseImages(`${expanded.english} seamless texture`, page, 6, 'texture'),
        ]);
        textures = [...ph, ...ov];
        if (textures.length < 4) {
          const wm = await searchWikimediaImages(`${expanded.english} texture`, page, 6, 'texture');
          textures.push(...wm);
        }
      } else if (kind === 'backgrounds') {
        const [ov, wm] = await Promise.all([
          searchOpenverseImages(expanded.english, page, 12, 'background'),
          searchWikimediaImages(expanded.english, page, 8, 'background'),
        ]);
        backgrounds = [...ov, ...wm];
        if (backgrounds.length < 4 && expanded.english.includes(' ')) {
          const shortQuery = expanded.english.split(/\s+/).slice(0, 2).join(' ');
          const extra = await searchOpenverseImages(shortQuery, page, 10, 'background');
          backgrounds.push(...extra);
        }
      } else {
        const [ph, ov] = await Promise.all([
          searchPolyHavenTextures(expanded.tokens, page, 8),
          searchOpenverseImages(expanded.english, page, 8, 'background'),
        ]);
        textures = ph;
        backgrounds = ov;
        if (textures.length + backgrounds.length < 6) {
          const wm = await searchWikimediaImages(expanded.english, page, 6, 'background');
          backgrounds.push(...wm);
        }
      }

      // Deduplicate by imageUrl while interleaving textures + backgrounds nicely
      const seenUrls = new Set<string>();
      const combined: WebSearchItem[] = [];
      const maxLen = Math.max(textures.length, backgrounds.length);
      for (let i = 0; i < maxLen; i++) {
        if (textures[i] && !seenUrls.has(textures[i].imageUrl)) {
          seenUrls.add(textures[i].imageUrl);
          combined.push(textures[i]);
        }
        if (backgrounds[i] && !seenUrls.has(backgrounds[i].imageUrl)) {
          seenUrls.add(backgrounds[i].imageUrl);
          combined.push(backgrounds[i]);
        }
      }

      res.json({
        query: effectiveQuery,
        translatedQuery: expanded.english,
        kind,
        page,
        results: combined,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'No se pudo completar la búsqueda web.',
        results: [],
      });
    }
  });

  app.get('/api/image-proxy', imageProxyRateLimiter, async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ error: 'URL requerida.' });
      return;
    }

    try {
      const { contentType, buffer } = await fetchSafeRemoteImage(rawUrl);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.send(buffer);
    } catch (err) {
      const status = err instanceof ProxyHttpError ? err.status : 400;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'No se pudo obtener la imagen remota.',
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FORMA server listening on http://0.0.0.0:${PORT}`);
  });
}

void createApp();
