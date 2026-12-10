import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Link2,
  Lock,
  Pipette,
  QrCode,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  buildProjectQrSvgString,
  buildPublicProjectUrl,
  buildQrDownloadFilename,
  DEFAULT_QR_SHARE_CUSTOMIZATION,
  evaluateQrColorContrast,
  generateProjectQrMatrix,
  QR_CODE_COLOR_PRESETS,
  QR_EXPORT_SIZE_OPTIONS,
  renderProjectQrToPngBlob,
  triggerBlobDownload,
  type QrBackgroundMode,
  type QrExportSize,
  type QrShareCustomization,
} from '../lib/qrProjectShare';
import type { PublicationStatus } from '../types/model3d';
import { AdvancedAccordion, InfoTooltip } from './ui/InspectorPrimitives';

interface ShareProjectSectionProps {
  title: string;
  shareId: string | null;
  publishedVersion: number;
  isPublic: boolean;
  publishedIsPublic: boolean;
  publicationStatus: PublicationStatus;
  justPublished: boolean;
  onDismissJustPublished?: () => void;
  onOpenLiveVisitorRoute: (shareId: string) => void;
}

type ExportFeedback =
  | { state: 'idle' }
  | { state: 'exporting'; format: 'png' | 'svg' }
  | { state: 'downloaded'; format: 'png' | 'svg'; filename: string }
  | { state: 'error'; message: string };

export default function ShareProjectSection({
  title,
  shareId,
  publishedVersion,
  isPublic,
  publishedIsPublic,
  publicationStatus,
  justPublished,
  onDismissJustPublished,
  onOpenLiveVisitorRoute,
}: ShareProjectSectionProps) {
  const [customization, setCustomization] = useState<QrShareCustomization>(
    DEFAULT_QR_SHARE_CUSTOMIZATION,
  );
  const [copiedTarget, setCopiedTarget] = useState<'link' | 'qr' | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<ExportFeedback>({ state: 'idle' });
  const copyTimerRef = useRef<number | null>(null);
  const exportTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (exportTimerRef.current) window.clearTimeout(exportTimerRef.current);
    };
  }, []);

  const publicUrl = useMemo(() => buildPublicProjectUrl(shareId), [shareId]);

  const isPublishedSnapshot = Boolean(shareId && publishedVersion > 0 && publicUrl);
  const canSharePublicQr = Boolean(isPublishedSnapshot && isPublic && publishedIsPublic);

  const contrast = useMemo(
    () => evaluateQrColorContrast(customization.codeColor),
    [customization.codeColor],
  );

  const qrResult = useMemo(() => {
    if (!canSharePublicQr || !publicUrl) {
      return { matrix: null, error: null as string | null };
    }
    try {
      const matrix = generateProjectQrMatrix(publicUrl);
      return { matrix, error: null as string | null };
    } catch (err) {
      return {
        matrix: null,
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo generar el código QR para este enlace.',
      };
    }
  }, [canSharePublicQr, publicUrl]);

  const projectDisplayTitle = title.trim() || 'Proyecto FORMA';
  const truncatedSvgTitle =
    projectDisplayTitle.length > 26
      ? `${projectDisplayTitle.slice(0, 25).trimEnd()}…`
      : projectDisplayTitle;

  const handleCopyLink = async (source: 'link' | 'qr') => {
    if (!publicUrl || !canSharePublicQr) return;
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedTarget(source);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedTarget(null), 2200);
    } catch {
      setCopyError('El navegador bloqueó el acceso al portapapeles.');
    }
  };

  const scheduleExportReset = () => {
    if (exportTimerRef.current) window.clearTimeout(exportTimerRef.current);
    exportTimerRef.current = window.setTimeout(() => {
      setExportFeedback({ state: 'idle' });
    }, 3200);
  };

  const handleDownloadSvg = () => {
    if (!qrResult.matrix || !canSharePublicQr || !contrast.valid) return;
    setExportFeedback({ state: 'exporting', format: 'svg' });
    try {
      const svgContent = buildProjectQrSvgString({
        matrix: qrResult.matrix,
        projectTitle: projectDisplayTitle,
        customization,
      });
      const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
      const filename = buildQrDownloadFilename(projectDisplayTitle, 'svg');
      triggerBlobDownload(blob, filename);
      setExportFeedback({ state: 'downloaded', format: 'svg', filename });
      scheduleExportReset();
    } catch (err) {
      setExportFeedback({
        state: 'error',
        message: err instanceof Error ? err.message : 'Error al exportar el archivo SVG.',
      });
    }
  };

  const handleDownloadPng = async () => {
    if (!qrResult.matrix || !canSharePublicQr || !contrast.valid) return;
    setExportFeedback({ state: 'exporting', format: 'png' });
    try {
      const blob = await renderProjectQrToPngBlob({
        matrix: qrResult.matrix,
        projectTitle: projectDisplayTitle,
        customization,
      });
      const filename = buildQrDownloadFilename(projectDisplayTitle, 'png');
      triggerBlobDownload(blob, filename);
      setExportFeedback({ state: 'downloaded', format: 'png', filename });
      scheduleExportReset();
    } catch (err) {
      setExportFeedback({
        state: 'error',
        message: err instanceof Error ? err.message : 'Error al exportar el archivo PNG.',
      });
    }
  };

  const matrix = qrResult.matrix;
  const scaleUnit = 10;
  const vbWidth = matrix ? matrix.totalModules * scaleUnit : 370;
  const footerUnits = customization.includeProjectName ? Math.round(vbWidth * 0.14) : 0;
  const vbHeight = vbWidth + footerUnits;
  const paddingX = matrix ? matrix.quietZoneModules * scaleUnit : 40;
  const dividerY = vbWidth - Math.round(scaleUnit * 0.6);
  const footerBaselineY = vbWidth + Math.round(footerUnits * 0.48);

  return (
    <section
      aria-labelledby="share-project-heading"
      className="space-y-3 border-t border-slate-200/80 pt-3.5"
    >
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <QrCode className="h-3.5 w-3.5 text-violet-600 shrink-0" />
          <h3
            id="share-project-heading"
            className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600 truncate"
          >
            SHARE PROJECT
          </h3>
        </div>
        <InfoTooltip text="Enlace público permanente y código QR listos para abrir el visor 3D desde teléfonos o presentaciones sin iniciar sesión." />
      </div>

      {/* Post-Publish Confirmation Card */}
      {justPublished && publishedVersion > 0 && (
        <div
          role="status"
          className={`rounded-xl border px-3 py-2.5 space-y-1.5 forma-reveal ${
            canSharePublicQr
              ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
              : 'border-slate-200 bg-slate-50 text-slate-900'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-xs">
              <CheckCircle2
                className={`h-3.5 w-3.5 shrink-0 ${
                  canSharePublicQr ? 'text-emerald-600' : 'text-slate-600'
                }`}
              />
              <span>
                {canSharePublicQr
                  ? `Publicado v${publishedVersion} · Listo para compartir`
                  : `Versión privada v${publishedVersion} guardada`}
              </span>
            </div>
            {onDismissJustPublished && (
              <button
                type="button"
                onClick={onDismissJustPublished}
                aria-label="Cerrar aviso de publicación"
                className="rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <p className="text-[11px] leading-snug opacity-85">
            {canSharePublicQr
              ? 'El enlace público y el código QR ya reflejan tu escena y documentación más reciente.'
              : 'La visibilidad está en Privado; los visitantes externos no pueden acceder.'}
          </p>
        </div>
      )}

      {/* Guardrail States: Draft / Private / Pending Visibility Activation */}
      {!isPublishedSnapshot ? (
        <div className="rounded-xl border border-slate-200 bg-[#FAF9F6] px-3 py-3 text-[11px] text-slate-600 space-y-1">
          <div className="font-medium text-slate-800">Sin enlace público todavía</div>
          <p className="leading-relaxed">
            Publicá tu proyecto en modo público para generar su URL permanente y código QR compartible.
          </p>
        </div>
      ) : !isPublic ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-3 text-[11px] text-amber-950 space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold">
            <Lock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span>Compartir bloqueado en modo privado</span>
          </div>
          <p className="leading-relaxed text-amber-900">
            {publishedIsPublic
              ? 'Activaste visibilidad privada. Hacé clic en «Actualizar publicación» para desactivar el enlace público para visitantes.'
              : 'Este proyecto está publicado como privado. Cambiá visibilidad a «Público» y actualizá la publicación para habilitar enlace y QR.'}
          </p>
        </div>
      ) : !publishedIsPublic ? (
        <div className="rounded-xl border border-violet-200 bg-violet-50/60 px-3 py-3 text-[11px] text-violet-950 space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold">
            <Clock className="h-3.5 w-3.5 text-violet-600 shrink-0" />
            <span>Activación pública pendiente</span>
          </div>
          <p className="leading-relaxed">
            Hacé clic en «Actualizar publicación» arriba para activar el enlace público y generar un QR válido para visitantes.
          </p>
        </div>
      ) : qrResult.error || !matrix || !publicUrl || !shareId ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[11px] text-rose-900 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
            <span>No se pudo generar el código QR</span>
          </div>
          <p>{qrResult.error || 'Error inesperado al construir la matriz QR.'}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {publicationStatus === 'pending_changes' && (
            <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[10px] text-amber-900">
              <Clock className="h-3 w-3 text-amber-600 shrink-0" />
              <span>
                El QR conserva el enlace permanente. Actualizá para publicar tus últimos ajustes.
              </span>
            </div>
          )}

          {/* A. SHARE LINK */}
          <div className="rounded-xl border border-violet-200 bg-[#F7F5FF] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.07em] text-violet-900">
                SHARE LINK
              </span>
              <span className="font-mono-tabular text-[10px] text-violet-700">
                v{publishedVersion}
              </span>
            </div>

            <div
              title={publicUrl}
              className="rounded-lg border border-violet-200 bg-white px-2.5 py-1.5 font-mono-tabular text-[11px] text-slate-800 truncate select-all"
            >
              {publicUrl}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyLink('link')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-violet-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-violet-950 hover:bg-violet-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedTarget === 'link' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onOpenLiveVisitorRoute(shareId)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Abrir</span>
              </button>
            </div>
          </div>

          {/* B. SHARE QR */}
          <div className="rounded-xl border border-slate-200/90 bg-[#FAF9F6] p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.07em] text-slate-600">
                SHARE QR
              </span>
              <span className="font-mono-tabular text-[10px] text-slate-500">
                {customization.exportSize} px ·{' '}
                {customization.backgroundMode === 'white' ? 'Blanco' : 'Transparente'}
              </span>
            </div>

            {/* Crisp High-Contrast QR Preview */}
            <div
              className={`mx-auto flex items-center justify-center rounded-xl border border-slate-200 p-3 shadow-2xs ${
                customization.backgroundMode === 'transparent'
                  ? 'bg-white bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%,transparent_75%,#e2e8f0_75%,#e2e8f0),linear-gradient(45deg,#e2e8f0_25%,transparent_25%,transparent_75%,#e2e8f0_75%,#e2e8f0)] bg-[length:14px_14px] bg-[position:0_0,7px_7px]'
                  : 'bg-white'
              }`}
            >
              {contrast.valid ? (
                <svg
                  viewBox={`0 0 ${vbWidth} ${vbHeight}`}
                  shapeRendering="crispEdges"
                  role="img"
                  aria-label={`Código QR público de ${projectDisplayTitle}`}
                  className="w-full max-w-[196px] h-auto"
                >
                  {customization.backgroundMode === 'white' && (
                    <rect width={vbWidth} height={vbHeight} fill="#FFFFFF" />
                  )}
                  <g transform={`scale(${scaleUnit})`}>
                    <path d={matrix.pathData} fill={contrast.normalized} />
                  </g>
                  {customization.includeProjectName && (
                    <>
                      <line
                        x1={paddingX}
                        y1={dividerY}
                        x2={vbWidth - paddingX}
                        y2={dividerY}
                        stroke={contrast.normalized}
                        strokeOpacity={0.14}
                        strokeWidth={Number((vbWidth * 0.0022).toFixed(2))}
                      />
                      <text
                        x={paddingX}
                        y={footerBaselineY}
                        fill={contrast.normalized}
                        fontFamily="Inter, ui-sans-serif, system-ui, -apple-system, sans-serif"
                        fontSize={Number((vbWidth * 0.035).toFixed(1))}
                        fontWeight={600}
                        dominantBaseline="middle"
                      >
                        {truncatedSvgTitle}
                      </text>
                      <text
                        x={vbWidth - paddingX}
                        y={footerBaselineY}
                        fill={contrast.normalized}
                        fillOpacity={0.62}
                        fontFamily="Inter, ui-sans-serif, system-ui, -apple-system, sans-serif"
                        fontSize={Number((vbWidth * 0.024).toFixed(1))}
                        fontWeight={700}
                        letterSpacing={Number((vbWidth * 0.005).toFixed(2))}
                        textAnchor="end"
                        dominantBaseline="middle"
                      >
                        FORMA
                      </text>
                    </>
                  )}
                </svg>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 py-8 px-3 text-center">
                  <AlertTriangle className="h-5 w-5 text-amber-600" />
                  <p className="text-[11px] font-medium text-amber-950">
                    {contrast.warning}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setCustomization((prev) => ({ ...prev, codeColor: '#0F172A' }))
                    }
                    className="rounded-md bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Usar Negro FORMA
                  </button>
                </div>
              )}
            </div>

            {/* Download & Copy Controls */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!contrast.valid || exportFeedback.state === 'exporting'}
                  onClick={() => void handleDownloadPng()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Descargar PNG</span>
                </button>
                <button
                  type="button"
                  disabled={!contrast.valid || exportFeedback.state === 'exporting'}
                  onClick={handleDownloadSvg}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileCode2 className="h-3.5 w-3.5 text-violet-600" />
                  <span>Descargar SVG</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyLink('qr')}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {copiedTarget === 'qr' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Enlace asociado copiado</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5 text-slate-500" />
                    <span>Copiar enlace asociado</span>
                  </>
                )}
              </button>
            </div>

            {copyError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                {copyError}
              </div>
            )}

            {exportFeedback.state === 'downloaded' && (
              <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-900">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span className="truncate font-mono-tabular">
                  {exportFeedback.filename}
                </span>
              </div>
            )}

            {exportFeedback.state === 'error' && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                {exportFeedback.message}
              </div>
            )}

            {/* Progressive QR Customization Accordion */}
            <AdvancedAccordion
              title="Personalizar QR"
              summary={`${customization.exportSize}px`}
              icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
            >
              {/* Code Color */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-700">Color del código</span>
                  <span className="font-mono-tabular text-[10px] text-slate-500">
                    {contrast.normalized}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {QR_CODE_COLOR_PRESETS.map((preset) => {
                    const selected =
                      contrast.normalized.toLowerCase() === preset.hex.toLowerCase();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.label}
                        aria-label={`Color QR: ${preset.label}`}
                        aria-pressed={selected}
                        onClick={() =>
                          setCustomization((prev) => ({ ...prev, codeColor: preset.hex }))
                        }
                        className={`h-6 w-6 rounded-full border transition-transform cursor-pointer ${
                          selected
                            ? 'scale-110 border-white ring-2 ring-violet-600'
                            : 'border-slate-300 hover:scale-105'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      />
                    );
                  })}
                  <label
                    className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-dashed border-slate-400 bg-white text-slate-600 hover:border-violet-600 hover:text-violet-700 cursor-pointer"
                    title="Color personalizado"
                  >
                    <Pipette className="pointer-events-none h-3 w-3 relative z-10" />
                    <input
                      type="color"
                      aria-label="Color personalizado del QR"
                      value={contrast.normalized}
                      onChange={(e) =>
                        setCustomization((prev) => ({ ...prev, codeColor: e.target.value }))
                      }
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
                {!contrast.valid && (
                  <p className="text-[10px] text-amber-800 leading-snug">
                    {contrast.warning}
                  </p>
                )}
              </div>

              {/* Background Mode */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium text-slate-700">Fondo</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'white', label: 'Fondo blanco' },
                      { id: 'transparent', label: 'Transparente' },
                    ] as Array<{ id: QrBackgroundMode; label: string }>
                  ).map((bg) => {
                    const active = customization.backgroundMode === bg.id;
                    return (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() =>
                          setCustomization((prev) => ({ ...prev, backgroundMode: bg.id }))
                        }
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                          active
                            ? 'border-violet-600 bg-violet-50 text-violet-950'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {bg.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Export Size */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-700">
                    Tamaño de exportación
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {
                      QR_EXPORT_SIZE_OPTIONS.find(
                        (opt) => opt.size === customization.exportSize,
                      )?.hint
                    }
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {QR_EXPORT_SIZE_OPTIONS.map((opt) => {
                    const active = customization.exportSize === opt.size;
                    return (
                      <button
                        key={opt.size}
                        type="button"
                        onClick={() =>
                          setCustomization((prev) => ({
                            ...prev,
                            exportSize: opt.size as QrExportSize,
                          }))
                        }
                        className={`rounded-lg border px-2 py-1.5 font-mono-tabular text-[11px] font-medium cursor-pointer transition-colors ${
                          active
                            ? 'border-violet-600 bg-violet-50 text-violet-950'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Include Project Name Toggle */}
              <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#FAF9F6] px-2.5 py-2 cursor-pointer">
                <span className="text-[11px] font-medium text-slate-700">
                  Incluir nombre del proyecto debajo
                </span>
                <input
                  type="checkbox"
                  checked={customization.includeProjectName}
                  onChange={(e) =>
                    setCustomization((prev) => ({
                      ...prev,
                      includeProjectName: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 text-violet-600 focus:ring-violet-600"
                />
              </label>
            </AdvancedAccordion>
          </div>
        </div>
      )}
    </section>
  );
}
