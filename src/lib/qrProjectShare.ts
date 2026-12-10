import QRCode from 'qrcode';

export type QrBackgroundMode = 'white' | 'transparent';
export type QrExportSize = 512 | 1024 | 2048;

export interface QrShareCustomization {
  codeColor: string;
  backgroundMode: QrBackgroundMode;
  exportSize: QrExportSize;
  includeProjectName: boolean;
}

export const QR_CODE_COLOR_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  hex: string;
}> = [
  { id: 'forma-ink', label: 'Negro FORMA', hex: '#0F172A' },
  { id: 'graphite', label: 'Grafito', hex: '#1E293B' },
  { id: 'violet', label: 'Violeta', hex: '#5B21B6' },
  { id: 'cobalt', label: 'Azul técnico', hex: '#1E3A8A' },
  { id: 'forest', label: 'Verde pino', hex: '#14532D' },
];

export const QR_EXPORT_SIZE_OPTIONS: ReadonlyArray<{
  size: QrExportSize;
  label: string;
  hint: string;
}> = [
  { size: 512, label: '512 px', hint: 'Web / Digital' },
  { size: 1024, label: '1024 px', hint: 'Presentación' },
  { size: 2048, label: '2048 px', hint: 'Impresión' },
];

export const DEFAULT_QR_SHARE_CUSTOMIZATION: QrShareCustomization = {
  codeColor: '#0F172A',
  backgroundMode: 'white',
  exportSize: 1024,
  includeProjectName: true,
};

const QUIET_ZONE_MODULES = 4;
const MIN_CONTRAST_RATIO = 4.5;

export function buildPublicProjectUrl(
  shareId: string | null | undefined,
  originOverride?: string,
): string | null {
  if (!shareId || typeof shareId !== 'string') return null;
  const cleanShareId = shareId.trim();
  if (cleanShareId.length < 4 || /[\s/?#]/.test(cleanShareId)) {
    return null;
  }

  const rawOrigin =
    originOverride ??
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  if (!rawOrigin) return null;

  const baseOrigin = rawOrigin.replace(/\/+$/, '');
  return `${baseOrigin}/p/${encodeURIComponent(cleanShareId)}`;
}

export function sanitizeQrFilenameSegment(projectTitle: string): string {
  const normalized = projectTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48)
    .replace(/_+$/g, '');

  return normalized || 'proyecto';
}

export function buildQrDownloadFilename(projectTitle: string, ext: 'png' | 'svg'): string {
  return `FORMA_QR_${sanitizeQrFilenameSegment(projectTitle)}.${ext}`;
}

export function normalizeHexColor(input: string): string | null {
  const trimmed = input.trim();
  const shortMatch = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const fullMatch = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (fullMatch) {
    return `#${fullMatch[1].toUpperCase()}`;
  }
  return null;
}

function srgbChannelToLinear(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function computeRelativeLuminance(hex: string): number {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return 1;
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

export function evaluateQrColorContrast(hex: string): {
  valid: boolean;
  normalized: string;
  contrastRatio: number;
  warning?: string;
} {
  const normalized = normalizeHexColor(hex) ?? '#0F172A';
  const lum = computeRelativeLuminance(normalized);
  // Relative contrast against white (#FFFFFF, L = 1.0)
  const contrastRatio = Number((1.05 / (lum + 0.05)).toFixed(2));
  if (contrastRatio < MIN_CONTRAST_RATIO) {
    return {
      valid: false,
      normalized,
      contrastRatio,
      warning: `Contraste insuficiente (${contrastRatio}:1). Elegí un tono más oscuro para garantizar lectura móvil.`,
    };
  }
  return {
    valid: true,
    normalized,
    contrastRatio,
  };
}

export interface GeneratedQrMatrix {
  url: string;
  size: number;
  data: Uint8Array;
  pathData: string;
  totalModules: number;
  quietZoneModules: number;
}

export function generateProjectQrMatrix(url: string): GeneratedQrMatrix {
  if (!url || !/^https?:\/\/.+\/p\/[^/\s]+/i.test(url)) {
    throw new Error('La URL pública del proyecto no es válida para generar el código QR.');
  }

  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const data = qr.modules.data;

  if (!size || size < 21 || !data || data.length !== size * size) {
    throw new Error('No se pudo construir la matriz del código QR.');
  }

  // Build one unified SVG path for all dark modules (with quiet zone offset baked in)
  const commands: string[] = [];
  for (let row = 0; row < size; row++) {
    let col = 0;
    while (col < size) {
      if (data[row * size + col]) {
        const startCol = col;
        while (col < size && data[row * size + col]) {
          col++;
        }
        const runLen = col - startCol;
        const x = QUIET_ZONE_MODULES + startCol;
        const y = QUIET_ZONE_MODULES + row;
        commands.push(`M${x} ${y}h${runLen}v1h-${runLen}z`);
      } else {
        col++;
      }
    }
  }

  return {
    url,
    size,
    data,
    pathData: commands.join(''),
    totalModules: size + QUIET_ZONE_MODULES * 2,
    quietZoneModules: QUIET_ZONE_MODULES,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateLabel(value: string, maxLen: number): string {
  const clean = value.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export interface QrRenderOptions {
  matrix: GeneratedQrMatrix;
  projectTitle: string;
  customization: QrShareCustomization;
}

export function buildProjectQrSvgString({
  matrix,
  projectTitle,
  customization,
}: QrRenderOptions): string {
  const contrast = evaluateQrColorContrast(customization.codeColor);
  if (!contrast.valid) {
    throw new Error(contrast.warning || 'El color elegido no tiene suficiente contraste para un QR.');
  }

  const fg = contrast.normalized;
  const isWhiteBg = customization.backgroundMode === 'white';
  const widthPx = customization.exportSize;
  const scaleUnit = 10; // High-precision integer grid per QR module
  const vbWidth = matrix.totalModules * scaleUnit;
  const footerUnits = customization.includeProjectName ? Math.round(vbWidth * 0.14) : 0;
  const vbHeight = vbWidth + footerUnits;
  const heightPx = Math.round((widthPx * vbHeight) / vbWidth);

  const safeTitle = truncateLabel(projectTitle || 'Proyecto FORMA', 26);
  const paddingX = matrix.quietZoneModules * scaleUnit;
  const footerBaselineY = vbWidth + Math.round(footerUnits * 0.48);
  const titleFontSize = Number((vbWidth * 0.035).toFixed(1));
  const brandFontSize = Number((vbWidth * 0.024).toFixed(1));
  const brandLetterSpacing = Number((vbWidth * 0.005).toFixed(2));
  const dividerStroke = Number((vbWidth * 0.0022).toFixed(2));
  const dividerY = vbWidth - Math.round(scaleUnit * 0.6);

  const bgElement = isWhiteBg
    ? `<rect width="${vbWidth}" height="${vbHeight}" fill="#FFFFFF" />`
    : '';

  const footerElement = customization.includeProjectName
    ? [
        `<line x1="${paddingX}" y1="${dividerY}" x2="${vbWidth - paddingX}" y2="${dividerY}" stroke="${fg}" stroke-opacity="0.14" stroke-width="${dividerStroke}" />`,
        `<text x="${paddingX}" y="${footerBaselineY}" fill="${fg}" font-family="Inter, ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="${titleFontSize}" font-weight="600" dominant-baseline="middle">${escapeXml(safeTitle)}</text>`,
        `<text x="${vbWidth - paddingX}" y="${footerBaselineY}" fill="${fg}" fill-opacity="0.62" font-family="Inter, ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="${brandFontSize}" font-weight="700" letter-spacing="${brandLetterSpacing}" text-anchor="end" dominant-baseline="middle">FORMA</text>`,
      ].join('\n  ')
    : '';

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${vbWidth} ${vbHeight}" shape-rendering="crispEdges" role="img" aria-label="${escapeXml(`Código QR de ${safeTitle}`)}">`,
    bgElement ? `  ${bgElement}` : '',
    `  <g transform="scale(${scaleUnit})">`,
    `    <path d="${matrix.pathData}" fill="${fg}" />`,
    `  </g>`,
    footerElement ? `  ${footerElement}` : '',
    `</svg>`,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function renderProjectQrToPngBlob({
  matrix,
  projectTitle,
  customization,
}: QrRenderOptions): Promise<Blob> {
  const contrast = evaluateQrColorContrast(customization.codeColor);
  if (!contrast.valid) {
    throw new Error(contrast.warning || 'El color elegido no tiene suficiente contraste para un QR.');
  }

  const fg = contrast.normalized;
  const isWhiteBg = customization.backgroundMode === 'white';
  const widthPx = customization.exportSize;
  const footerPx = customization.includeProjectName ? Math.round(widthPx * 0.14) : 0;
  const heightPx = widthPx + footerPx;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo 2D para exportar el código QR.');
  }

  ctx.imageSmoothingEnabled = false;
  if (isWhiteBg) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, widthPx, heightPx);
  } else {
    ctx.clearRect(0, 0, widthPx, heightPx);
  }

  // Compute integer module pixel size so every module has razor-sharp edges
  const modulePx = Math.max(1, Math.floor(widthPx / matrix.totalModules));
  const qrBlockSize = modulePx * matrix.totalModules;
  const extraMargin = Math.floor((widthPx - qrBlockSize) / 2);
  const originOffset = extraMargin + matrix.quietZoneModules * modulePx;

  ctx.fillStyle = fg;
  for (let row = 0; row < matrix.size; row++) {
    let col = 0;
    while (col < matrix.size) {
      if (matrix.data[row * matrix.size + col]) {
        const startCol = col;
        while (col < matrix.size && matrix.data[row * matrix.size + col]) {
          col++;
        }
        const runLen = col - startCol;
        ctx.fillRect(
          originOffset + startCol * modulePx,
          originOffset + row * modulePx,
          runLen * modulePx,
          modulePx,
        );
      } else {
        col++;
      }
    }
  }

  if (customization.includeProjectName && footerPx > 0) {
    const padX = originOffset;
    const dividerY = widthPx - Math.max(4, Math.round(modulePx * 0.45));
    const textCenterY = widthPx + Math.round(footerPx * 0.45);
    const titleSize = Math.max(16, Math.round(widthPx * 0.036));
    const brandSize = Math.max(12, Math.round(widthPx * 0.024));

    ctx.save();
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = Math.max(1, Math.round(widthPx / 512));
    ctx.beginPath();
    ctx.moveTo(padX, dividerY);
    ctx.lineTo(widthPx - padX, dividerY);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.fillStyle = fg;
    ctx.textBaseline = 'middle';

    // Brand tag on the right
    ctx.font = `700 ${brandSize}px Inter, system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'right';
    ctx.globalAlpha = 0.62;
    const brandText = 'FORMA';
    const brandMeasured = ctx.measureText(brandText).width;
    ctx.fillText(brandText, widthPx - padX, textCenterY);

    // Project title on the left, clamped cleanly so it never collides with FORMA label
    ctx.globalAlpha = 1;
    ctx.font = `600 ${titleSize}px Inter, system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'left';
    const maxTitleWidth = Math.max(80, widthPx - padX * 2 - brandMeasured - Math.round(widthPx * 0.04));
    let displayTitle = (projectTitle || 'Proyecto FORMA').trim().replace(/\s+/g, ' ');
    while (displayTitle.length > 3 && ctx.measureText(displayTitle).width > maxTitleWidth) {
      displayTitle = `${displayTitle.slice(0, -2).trimEnd()}…`;
    }
    ctx.fillText(displayTitle, padX, textCenterY);
    ctx.restore();
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('No se pudo generar el archivo PNG del código QR.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
