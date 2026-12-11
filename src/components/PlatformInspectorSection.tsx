import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Link2,
  Link2Off,
  Loader2,
  Maximize2,
  Move,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { getRenderableImageUrl, readImageDimensions } from '../lib/environmentLibrary';
import {
  FLOOR_COLOR_PRESETS,
  FLOOR_MATERIALS,
  getFloorMaterialById,
} from '../lib/floorMaterials';
import { getSafeErrorMessage } from '../lib/firebase';
import { formatBytes } from '../lib/modelLoader';
import {
  PLATFORM_EDGE_STYLES,
  PLATFORM_SHAPES,
  computeFitPlatformToModel,
  convertPlatformDimensionsUnit,
  fromSceneMeters,
  getUnitStep,
  renderPlatformShapeThumbnails,
  toSceneMeters,
} from '../lib/platformGeometry';
import {
  DEFAULT_PLATFORM_SETTINGS,
  type FloorTextureFit,
  type PersonalGalleryImage,
  type PlatformDimensionUnit,
  type PlatformSettings,
  type PlatformShapeType,
  type SurfaceTextureStatus,
} from '../types/model3d';
import type { ModelWorldBoundsSnapshot } from './FormaViewport3D';
import {
  AdvancedAccordion,
  ColorSwatchSelector,
  InfoTooltip,
  SurfaceModeSelector,
} from './ui/InspectorPrimitives';

interface PlatformInspectorSectionProps {
  platformSettings: PlatformSettings;
  alignToBase: boolean;
  onAlignToBaseChange: (align: boolean) => void;
  onChange: (next: PlatformSettings) => void;
  onSelectCustomPlatformFile: (file: File) => Promise<void>;
  onRemoveCustomPlatform: () => void;
  onGetModelWorldBounds: () => ModelWorldBoundsSnapshot | null;
  galleryImages: PersonalGalleryImage[];
  platformTextureError: string | null;
  isUploadingCustomPlatform: boolean;
  customPlatformUploadPercent?: number;
  hasPendingLocalCustomPlatform: boolean;
  surfaceStatus?: SurfaceTextureStatus;
  canRestorePrevious?: boolean;
  onRestorePrevious?: () => void;
  onAssignGalleryImage?: (image: PersonalGalleryImage, target: 'platform') => Promise<void>;
  onOpenWebSearch?: () => void;
}

const FIT_OPTIONS: Array<{ id: FloorTextureFit; label: string }> = [
  { id: 'repeat', label: 'Repetir' },
  { id: 'fit', label: 'Ajustar' },
  { id: 'stretch', label: 'Estirar' },
];

const UNIT_OPTIONS: PlatformDimensionUnit[] = ['mm', 'cm', 'm'];

export default function PlatformInspectorSection({
  platformSettings,
  alignToBase,
  onAlignToBaseChange,
  onChange,
  onSelectCustomPlatformFile,
  onRemoveCustomPlatform,
  onGetModelWorldBounds,
  galleryImages,
  platformTextureError,
  isUploadingCustomPlatform,
  customPlatformUploadPercent = 0,
  hasPendingLocalCustomPlatform,
  surfaceStatus,
  canRestorePrevious = false,
  onRestorePrevious,
  onAssignGalleryImage,
  onOpenWebSearch,
}: PlatformInspectorSectionProps) {
  const [shapeThumbs, setShapeThumbs] = useState<Partial<Record<PlatformShapeType, string>>>({});
  const [isDragOver, setIsDragOver] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isValidatingFile, setIsValidatingFile] = useState(false);
  const [stagedFile, setStagedFile] = useState<{
    file: File;
    previewUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const stagedPreviewUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setShapeThumbs(renderPlatformShapeThumbnails());
  }, []);

  useEffect(() => {
    return () => {
      if (stagedPreviewUrlRef.current) {
        URL.revokeObjectURL(stagedPreviewUrlRef.current);
        stagedPreviewUrlRef.current = null;
      }
    };
  }, []);

  const shapeDesc =
    PLATFORM_SHAPES.find((s) => s.id === platformSettings.shape) ?? PLATFORM_SHAPES[0];
  const unit = platformSettings.dimensionUnit;

  const spanMin = fromSceneMeters(0.25, unit);
  const spanMax = fromSceneMeters(12, unit);
  const thickMin = fromSceneMeters(0.008, unit);
  const thickMax = fromSceneMeters(0.8, unit);
  const offsetMin = fromSceneMeters(-4, unit);
  const offsetMax = fromSceneMeters(4, unit);
  const cornerMax = Math.max(
    spanMin,
    Math.min(platformSettings.width, platformSettings.depth) * 0.48,
  );
  const spanStep = getUnitStep(unit, 'span');
  const thickStep = getUnitStep(unit, 'thickness');

  const handleSelectShape = (nextShape: PlatformShapeType) => {
    const desc = PLATFORM_SHAPES.find((s) => s.id === nextShape);
    const nextDepth =
      desc && !desc.usesIndependentDepth ? platformSettings.width : platformSettings.depth;
    onChange({
      ...platformSettings,
      visible: true,
      shape: nextShape,
      depth: nextDepth,
    });
  };

  const handleUnitChange = (nextUnit: PlatformDimensionUnit) => {
    onChange(convertPlatformDimensionsUnit(platformSettings, nextUnit));
  };

  const handleWidthChange = (rawVal: number) => {
    if (!Number.isFinite(rawVal)) return;
    const clamped = Math.max(spanMin, Math.min(spanMax, rawVal));
    const isSymmetric = !shapeDesc.usesIndependentDepth;
    if (isSymmetric) {
      onChange({ ...platformSettings, width: clamped, depth: clamped });
      return;
    }
    if (platformSettings.lockAspectRatio && platformSettings.width > 0) {
      const ratio = platformSettings.depth / platformSettings.width;
      const nextDepth = Math.max(
        spanMin,
        Math.min(spanMax, fromSceneMeters(toSceneMeters(clamped * ratio, unit), unit)),
      );
      onChange({ ...platformSettings, width: clamped, depth: nextDepth });
      return;
    }
    onChange({ ...platformSettings, width: clamped });
  };

  const handleDepthChange = (rawVal: number) => {
    if (!Number.isFinite(rawVal)) return;
    const clamped = Math.max(spanMin, Math.min(spanMax, rawVal));
    if (platformSettings.lockAspectRatio && platformSettings.depth > 0) {
      const ratio = platformSettings.width / platformSettings.depth;
      const nextWidth = Math.max(
        spanMin,
        Math.min(spanMax, fromSceneMeters(toSceneMeters(clamped * ratio, unit), unit)),
      );
      onChange({ ...platformSettings, width: nextWidth, depth: clamped });
      return;
    }
    onChange({ ...platformSettings, depth: clamped });
  };

  const handleCenterUnderModel = () => {
    const bounds = onGetModelWorldBounds();
    onChange({
      ...platformSettings,
      visible: true,
      posX: bounds ? fromSceneMeters(bounds.centerX, unit) : 0,
      posZ: bounds ? fromSceneMeters(bounds.centerZ, unit) : 0,
      elevation: 0,
    });
  };

  const handleFitToModel = () => {
    const bounds = onGetModelWorldBounds();
    if (!bounds) {
      handleCenterUnderModel();
      return;
    }
    const patch = computeFitPlatformToModel(bounds, platformSettings.shape, unit);
    onChange({
      ...platformSettings,
      ...patch,
    });
  };

  const applyHex = (hex: string) => {
    onChange({
      ...platformSettings,
      visible: true,
      mode: 'solid',
      color: hex.toLowerCase(),
    });
  };

  const clearStagedFile = () => {
    if (stagedPreviewUrlRef.current) {
      URL.revokeObjectURL(stagedPreviewUrlRef.current);
      stagedPreviewUrlRef.current = null;
    }
    setStagedFile(null);
  };

  const stagePlatformImageFile = async (file: File) => {
    setFileError(null);
    setIsValidatingFile(true);
    try {
      const dims = await readImageDimensions(file);
      const previewUrl = URL.createObjectURL(file);
      if (stagedPreviewUrlRef.current) {
        URL.revokeObjectURL(stagedPreviewUrlRef.current);
      }
      stagedPreviewUrlRef.current = previewUrl;
      setStagedFile({ file, previewUrl, width: dims.width, height: dims.height });
    } catch (err) {
      setFileError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer la imagen. Verificá que sea PNG, JPG o WEBP válido.',
      );
    } finally {
      setIsValidatingFile(false);
    }
  };

  const confirmStagedPlatformFile = async () => {
    if (!stagedFile) return;
    const pending = stagedFile;
    setFileError(null);
    try {
      await onSelectCustomPlatformFile(pending.file);
      clearStagedFile();
    } catch (err) {
      setFileError(
        getSafeErrorMessage(err, 'No se pudo aplicar la textura en la plataforma.'),
      );
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void stagePlatformImageFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    void stagePlatformImageFile(file);
  };

  const activeMaterial = getFloorMaterialById(platformSettings.materialId);
  const showUvControls =
    platformSettings.visible &&
    (platformSettings.mode === 'material' ||
      (platformSettings.mode === 'custom' && Boolean(platformSettings.customTextureUrl)));

  const activeShapeThumb = shapeThumbs[platformSettings.shape];
  const primaryDimLabel =
    platformSettings.shape === 'circle'
      ? 'Diámetro'
      : platformSettings.shape === 'square'
        ? 'Lado'
        : 'Ancho';

  const dimensionsSummary = shapeDesc.usesIndependentDepth
    ? `${platformSettings.width}×${platformSettings.depth}×${platformSettings.thickness} ${unit}`
    : `${platformSettings.width}×${platformSettings.thickness} ${unit}`;

  return (
    <div className="space-y-4 text-xs text-slate-800">
      {/* Level 1 Header Actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onChange({ ...platformSettings, visible: !platformSettings.visible })
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              platformSettings.visible
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {platformSettings.visible ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
            <span>{platformSettings.visible ? 'Activa' : 'Oculta'}</span>
          </button>
          <InfoTooltip
            text="Base paramétrica independiente del modelo 3D. Se guarda automáticamente con tu proyecto."
            align="left"
          />
        </div>

        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_PLATFORM_SETTINGS })}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          Restablecer
        </button>
      </div>

      {/* Compact Hidden Banner */}
      {!platformSettings.visible && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-900 uppercase shrink-0">
              Plataforma oculta
            </span>
            <InfoTooltip
              text="La geometría está oculta en el visor. Al mostrarla conservará sus medidas y material."
              align="left"
            />
          </div>
          <button
            type="button"
            onClick={() => onChange({ ...platformSettings, visible: true })}
            className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Mostrar plataforma
          </button>
        </div>
      )}

      {/* Quick Model Framing Actions */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={handleCenterUnderModel}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Crosshair className="h-3.5 w-3.5 text-violet-600" />
          Centrar base
        </button>
        <button
          type="button"
          onClick={handleFitToModel}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[11px] font-medium text-violet-900 hover:bg-violet-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5 text-violet-600" />
          Ajustar al modelo
        </button>
      </div>

      {/* LEVEL 2: Forma (Visual 3D Thumbnail Selector) */}
      <section className="space-y-2.5 border-t border-slate-200/80 pt-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
            Forma
          </h3>
          <span className="font-mono-tabular text-[11px] font-medium text-violet-700">
            {shapeDesc.shortLabel}
          </span>
        </div>

        {/* Instant Live Mini-Preview Card of Selected Geometry */}
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-[#FAF9F6] px-2.5 py-2">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white overflow-hidden">
            {activeShapeThumb ? (
              <img
                src={activeShapeThumb}
                alt={shapeDesc.label}
                className="h-10 w-10 object-contain"
              />
            ) : (
              <span className="font-mono-tabular text-[10px] text-slate-400">3D</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-900 truncate">{shapeDesc.label}</div>
            <div className="font-mono-tabular text-[11px] text-slate-500">{dimensionsSummary}</div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {PLATFORM_SHAPES.map((shape) => {
            const active = platformSettings.shape === shape.id;
            const thumb = shapeThumbs[shape.id];
            return (
              <button
                key={shape.id}
                type="button"
                onClick={() => handleSelectShape(shape.id)}
                title={shape.label}
                aria-pressed={active}
                className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 transition-all duration-150 cursor-pointer ${
                  active
                    ? 'border-violet-600 bg-violet-50/75 text-violet-950 ring-1 ring-violet-600'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex h-10 w-full items-center justify-center rounded-lg bg-[#FAF9F6] overflow-hidden">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={shape.label}
                      className="h-9 w-9 object-contain"
                    />
                  ) : (
                    <span className="text-[10px] font-mono-tabular text-slate-400">3D</span>
                  )}
                </div>
                <span className="w-full truncate text-center text-[10px] font-medium">
                  {shape.id === 'rounded_rectangle' ? 'Curvo' : shape.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* LEVEL 2: Dimensiones contextuales */}
      <section className="space-y-2.5 border-t border-slate-200/80 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
            Dimensiones
          </h3>
          <div className="flex items-center gap-1.5">
            {shapeDesc.usesIndependentDepth && (
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...platformSettings,
                    lockAspectRatio: !platformSettings.lockAspectRatio,
                  })
                }
                title="Bloquear proporción Ancho / Profundidad"
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-medium cursor-pointer ${
                  platformSettings.lockAspectRatio
                    ? 'border-violet-600 bg-violet-50 text-violet-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {platformSettings.lockAspectRatio ? (
                  <Link2 className="h-3 w-3" />
                ) : (
                  <Link2Off className="h-3 w-3" />
                )}
              </button>
            )}
            <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-slate-100 p-0.5">
              {UNIT_OPTIONS.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => handleUnitChange(u)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-mono-tabular font-semibold cursor-pointer ${
                    unit === u
                      ? 'bg-white text-slate-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {/* Primary Span: Diameter / Side / Width */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">{primaryDimLabel}</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  aria-label={primaryDimLabel}
                  step={spanStep}
                  min={spanMin}
                  max={spanMax}
                  value={platformSettings.width}
                  onChange={(e) => handleWidthChange(parseFloat(e.target.value))}
                  className="w-16 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono-tabular text-[11px] focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
                <span className="w-5 font-mono-tabular text-[10px] text-slate-400">{unit}</span>
              </div>
            </div>
            <input
              type="range"
              aria-label={`Deslizador ${primaryDimLabel}`}
              min={spanMin}
              max={spanMax}
              step={spanStep}
              value={Math.min(spanMax, Math.max(spanMin, platformSettings.width))}
              onChange={(e) => handleWidthChange(parseFloat(e.target.value))}
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          {/* Independent Depth ONLY for Ellipse / Rect / Rounded / Triangle / Organic */}
          {shapeDesc.usesIndependentDepth && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">Profundidad</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    aria-label="Profundidad"
                    step={spanStep}
                    min={spanMin}
                    max={spanMax}
                    value={platformSettings.depth}
                    onChange={(e) => handleDepthChange(parseFloat(e.target.value))}
                    className="w-16 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono-tabular text-[11px] focus:outline-none focus:ring-2 focus:ring-violet-600"
                  />
                  <span className="w-5 font-mono-tabular text-[10px] text-slate-400">{unit}</span>
                </div>
              </div>
              <input
                type="range"
                aria-label="Deslizador Profundidad"
                min={spanMin}
                max={spanMax}
                step={spanStep}
                value={Math.min(spanMax, Math.max(spanMin, platformSettings.depth))}
                onChange={(e) => handleDepthChange(parseFloat(e.target.value))}
                className="w-full accent-violet-600 cursor-pointer"
              />
            </div>
          )}

          {/* Thickness (All Shapes) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">Espesor</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  aria-label="Espesor"
                  step={thickStep}
                  min={thickMin}
                  max={thickMax}
                  value={platformSettings.thickness}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) {
                      onChange({
                        ...platformSettings,
                        thickness: Math.max(thickMin, Math.min(thickMax, v)),
                      });
                    }
                  }}
                  className="w-16 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono-tabular text-[11px] focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
                <span className="w-5 font-mono-tabular text-[10px] text-slate-400">{unit}</span>
              </div>
            </div>
            <input
              type="range"
              aria-label="Deslizador Espesor"
              min={thickMin}
              max={thickMax}
              step={thickStep}
              value={Math.min(thickMax, Math.max(thickMin, platformSettings.thickness))}
              onChange={(e) =>
                onChange({ ...platformSettings, thickness: parseFloat(e.target.value) })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          {/* Conditional Corner Radius ONLY for Rounded Rect */}
          {shapeDesc.usesCornerRadius && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">Radio de esquina</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    aria-label="Radio de esquina"
                    step={spanStep}
                    min={0}
                    max={cornerMax}
                    value={platformSettings.cornerRadius}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (Number.isFinite(v)) {
                        onChange({
                          ...platformSettings,
                          cornerRadius: Math.max(0, Math.min(cornerMax, v)),
                        });
                      }
                    }}
                    className="w-16 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono-tabular text-[11px] focus:outline-none focus:ring-2 focus:ring-violet-600"
                  />
                  <span className="w-5 font-mono-tabular text-[10px] text-slate-400">{unit}</span>
                </div>
              </div>
              <input
                type="range"
                aria-label="Deslizador Radio de esquina"
                min={0}
                max={cornerMax}
                step={spanStep * 0.5}
                value={Math.min(platformSettings.cornerRadius, cornerMax)}
                onChange={(e) =>
                  onChange({ ...platformSettings, cornerRadius: parseFloat(e.target.value) })
                }
                className="w-full accent-violet-600 cursor-pointer"
              />
            </div>
          )}

          {/* Conditional Organic Curvature & Irregularity ONLY for Organic */}
          {shapeDesc.usesOrganicControls && (
            <div className="space-y-2 pt-0.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">Curvatura</span>
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    {platformSettings.organicLobes} lóbulos
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Curvatura lóbulos"
                  min={3}
                  max={8}
                  step={1}
                  value={platformSettings.organicLobes}
                  onChange={(e) =>
                    onChange({ ...platformSettings, organicLobes: parseInt(e.target.value, 10) })
                  }
                  className="w-full accent-violet-600 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">Irregularidad</span>
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    {Math.round(platformSettings.organicIrregularity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Irregularidad orgánica"
                  min={0.04}
                  max={0.34}
                  step={0.02}
                  value={platformSettings.organicIrregularity}
                  onChange={(e) =>
                    onChange({
                      ...platformSettings,
                      organicIrregularity: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-violet-600 cursor-pointer"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* LEVEL 2: Superficie / Materialidad */}
      <section className="space-y-2.5 border-t border-slate-200/80 pt-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
            Superficie
          </h3>
          <span className="font-mono-tabular text-[10px] text-slate-500 truncate max-w-[140px]">
            {platformSettings.mode === 'solid'
              ? platformSettings.color.toUpperCase()
              : platformSettings.mode === 'material'
                ? activeMaterial?.name
                : platformSettings.customTextureName || 'Mi imagen'}
          </span>
        </div>

        <SurfaceModeSelector
          mode={platformSettings.mode}
          onChange={(m) => onChange({ ...platformSettings, visible: true, mode: m })}
        />

        {/* SOLID COLOR */}
        {platformSettings.mode === 'solid' && (
          <ColorSwatchSelector
            color={platformSettings.color}
            presets={FLOOR_COLOR_PRESETS}
            onColorChange={applyHex}
            labelPrefix="Color base"
            idPrefix="platform-color"
          />
        )}

        {/* MATERIAL PRESETS (Visual-first thumbnails, no paragraphs) */}
        {platformSettings.mode === 'material' && (
          <div className="grid grid-cols-2 gap-2">
            {FLOOR_MATERIALS.map((mat) => {
              const selected = platformSettings.materialId === mat.id;
              return (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() =>
                    onChange({
                      ...platformSettings,
                      visible: true,
                      mode: 'material',
                      materialId: mat.id,
                      roughness: mat.defaultRoughness,
                      metalness: mat.defaultMetalness,
                      reflectivity: mat.defaultReflectivity,
                      repeatX: Math.max(1, Math.round(mat.defaultRepeatX * 0.45)),
                      repeatY: Math.max(1, Math.round(mat.defaultRepeatY * 0.45)),
                    })
                  }
                  className={`group relative overflow-hidden rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                    selected
                      ? 'border-violet-600 ring-1 ring-violet-600 bg-violet-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="relative h-16 w-full overflow-hidden bg-slate-100">
                    <img
                      src={mat.texturePath}
                      alt={mat.name}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                    {selected && (
                      <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-violet-600 text-white shadow-xs">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <div className="px-2 py-1.5">
                    <div className="truncate text-[11px] font-medium text-slate-900">
                      {mat.name}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* CUSTOM TEXTURE */}
        {platformSettings.mode === 'custom' && (
          <div className="space-y-2.5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-xl border border-dashed p-3 text-center transition-colors cursor-pointer ${
                isDragOver
                  ? 'border-violet-600 bg-violet-50'
                  : 'border-slate-300 bg-[#FAF9F6] hover:bg-slate-100/70'
              }`}
            >
              {isValidatingFile ? (
                <Loader2 className="mx-auto mb-1 h-4 w-4 animate-spin text-violet-600" />
              ) : (
                <Upload className="mx-auto mb-1 h-4 w-4 text-violet-600" />
              )}
              <div className="text-[11px] font-medium text-slate-800">
                {isValidatingFile
                  ? 'Validando imagen...'
                  : isUploadingCustomPlatform
                    ? `Subiendo ${customPlatformUploadPercent}%`
                    : 'Subir imagen PNG / JPG / WEBP'}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                onChange={handleFileInput}
                className="hidden"
              />
            </div>

            {stagedFile && (
              <div className="rounded-xl border border-violet-300 bg-violet-50/60 p-2.5 space-y-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src={stagedFile.previewUrl}
                    alt={stagedFile.file.name}
                    className="h-11 w-11 rounded-lg object-cover border border-violet-200 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-semibold text-slate-950">
                      {stagedFile.file.name}
                    </div>
                    <div className="font-mono-tabular text-[10px] text-slate-500">
                      {stagedFile.width}×{stagedFile.height} px · {formatBytes(stagedFile.file.size)}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={isUploadingCustomPlatform}
                    onClick={() => void confirmStagedPlatformFile()}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                  >
                    {isUploadingCustomPlatform ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    Aplicar
                  </button>
                  <button
                    type="button"
                    disabled={isUploadingCustomPlatform}
                    onClick={clearStagedFile}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            {isUploadingCustomPlatform && (
              <div className="rounded-lg border border-violet-200 bg-violet-50 p-2 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-medium text-violet-900">
                  <span>Aplicando textura...</span>
                  <span className="font-mono-tabular">{customPlatformUploadPercent}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-violet-200">
                  <div
                    className="h-full bg-violet-600 transition-all"
                    style={{ width: `${Math.max(10, customPlatformUploadPercent)}%` }}
                  />
                </div>
              </div>
            )}

            {onOpenWebSearch && (
              <button
                type="button"
                onClick={onOpenWebSearch}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-900 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5 text-violet-600" />
                Buscar texturas en la web
              </button>
            )}

            {surfaceStatus && (surfaceStatus.status === 'loading' || surfaceStatus.status === 'loaded') && (
              <div className="flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[11px] font-medium text-violet-900">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span>Aplicando material...</span>
              </div>
            )}

            {surfaceStatus?.status === 'applied' && platformSettings.customTextureUrl && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Material aplicado</span>
                </span>
                {canRestorePrevious && onRestorePrevious && (
                  <button
                    type="button"
                    onClick={onRestorePrevious}
                    className="shrink-0 text-[10px] font-semibold underline hover:text-emerald-950 cursor-pointer"
                  >
                    Deshacer
                  </button>
                )}
              </div>
            )}

            {platformSettings.customTextureUrl && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={getRenderableImageUrl(platformSettings.customTextureUrl)}
                    alt={platformSettings.customTextureName || 'Textura'}
                    className="h-8 w-8 rounded object-cover border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-medium text-slate-800">
                      {platformSettings.customTextureName || 'Textura personalizada'}
                    </div>
                    {hasPendingLocalCustomPlatform && (
                      <div className="text-[10px] text-amber-700">Local</div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRemoveCustomPlatform}
                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  title="Quitar textura"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {galleryImages.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                  Mi galería
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {galleryImages.slice(0, 8).map((img) => {
                    const active = platformSettings.customTextureUrl === img.downloadUrl;
                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => {
                          if (onAssignGalleryImage) {
                            void onAssignGalleryImage(img, 'platform');
                          } else {
                            onChange({
                              ...platformSettings,
                              visible: true,
                              mode: 'custom',
                              customTextureUrl: img.downloadUrl,
                              customTextureName: img.fileName,
                              customTextureStoragePath: img.storagePath,
                            });
                          }
                        }}
                        title={img.fileName}
                        className={`h-11 overflow-hidden rounded-lg border cursor-pointer ${
                          active
                            ? 'border-violet-600 ring-2 ring-violet-600'
                            : 'border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        <img
                          src={getRenderableImageUrl(img.downloadUrl)}
                          alt={img.fileName}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(fileError || platformTextureError) && (
              <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-700">
                <span className="flex items-start gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{fileError || platformTextureError}</span>
                </span>
                {canRestorePrevious && onRestorePrevious && (
                  <button
                    type="button"
                    onClick={onRestorePrevious}
                    className="shrink-0 font-semibold underline hover:text-rose-900 cursor-pointer"
                  >
                    Restaurar
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* LEVEL 4 / PROGRESSIVE DISCLOSURE: Propiedades avanzadas */}
      <AdvancedAccordion
        title="Posición y bordes"
        summary={PLATFORM_EDGE_STYLES.find((e) => e.id === platformSettings.edgeStyle)?.label}
        icon={<Move className="h-3.5 w-3.5" />}
      >
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-slate-600">Bordes</span>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5">
            {PLATFORM_EDGE_STYLES.map((st) => {
              const active = platformSettings.edgeStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onChange({ ...platformSettings, edgeStyle: st.id })}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-slate-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[10px] font-medium text-slate-500">Posición X ({unit})</span>
            <input
              type="number"
              step={spanStep}
              min={offsetMin}
              max={offsetMax}
              value={platformSettings.posX}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) {
                  onChange({ ...platformSettings, posX: Math.max(offsetMin, Math.min(offsetMax, v)) });
                }
              }}
              className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono-tabular text-[11px]"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[10px] font-medium text-slate-500">Posición Z ({unit})</span>
            <input
              type="number"
              step={spanStep}
              min={offsetMin}
              max={offsetMax}
              value={platformSettings.posZ}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) {
                  onChange({ ...platformSettings, posZ: Math.max(offsetMin, Math.min(offsetMax, v)) });
                }
              }}
              className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono-tabular text-[11px]"
            />
          </label>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-600">Elevación Y</span>
            <span className="font-mono-tabular text-slate-700">
              {platformSettings.elevation} {unit}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={fromSceneMeters(1.2, unit)}
            step={thickStep}
            value={Math.max(0, platformSettings.elevation)}
            onChange={(e) =>
              onChange({ ...platformSettings, elevation: parseFloat(e.target.value) })
            }
            className="w-full accent-violet-600 cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-600">Rotación Y</span>
            <span className="font-mono-tabular text-slate-700">
              {platformSettings.rotationDeg}°
            </span>
          </div>
          <input
            type="range"
            min={-180}
            max={180}
            step={5}
            value={platformSettings.rotationDeg}
            onChange={(e) =>
              onChange({ ...platformSettings, rotationDeg: parseInt(e.target.value, 10) })
            }
            className="w-full accent-violet-600 cursor-pointer"
          />
        </div>

        <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-[#FAF9F6] px-2.5 py-2 cursor-pointer">
          <span className="text-[11px] font-medium text-slate-700">
            Apoyar modelo sobre plataforma
          </span>
          <input
            type="checkbox"
            checked={alignToBase}
            onChange={(e) => onAlignToBaseChange(e.target.checked)}
            className="accent-violet-600 rounded"
          />
        </label>
      </AdvancedAccordion>

      <AdvancedAccordion
        title="Propiedades avanzadas"
        summary={`Rug ${Math.round(platformSettings.roughness * 100)}%`}
        icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
      >
        {showUvControls && (
          <div className="space-y-2.5 pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <Layers className="h-3.5 w-3.5 text-violet-600" />
              <span>Mapeo UV</span>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5">
              {FIT_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onChange({ ...platformSettings, textureFit: f.id })}
                  className={`rounded-md py-1 text-[10px] font-medium cursor-pointer ${
                    platformSettings.textureFit === f.id
                      ? 'bg-white text-slate-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-600">Escala</span>
                <span className="font-mono-tabular text-slate-700">
                  {platformSettings.textureScale.toFixed(1)}×
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={4}
                step={0.1}
                value={platformSettings.textureScale}
                onChange={(e) =>
                  onChange({ ...platformSettings, textureScale: parseFloat(e.target.value) })
                }
                className="w-full accent-violet-600 cursor-pointer"
              />
            </div>

            {platformSettings.textureFit === 'repeat' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block text-[10px] text-slate-500">Rep X</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={platformSettings.repeatX}
                    onChange={(e) =>
                      onChange({
                        ...platformSettings,
                        repeatX: Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1)),
                      })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono-tabular text-[11px]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[10px] text-slate-500">Rep Y</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={platformSettings.repeatY}
                    onChange={(e) =>
                      onChange({
                        ...platformSettings,
                        repeatY: Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1)),
                      })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono-tabular text-[11px]"
                  />
                </label>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-600">Rotación UV</span>
                <span className="font-mono-tabular text-slate-700">
                  {platformSettings.textureRotationDeg}°
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={15}
                value={platformSettings.textureRotationDeg}
                onChange={(e) =>
                  onChange({
                    ...platformSettings,
                    textureRotationDeg: parseInt(e.target.value, 10),
                  })
                }
                className="w-full accent-violet-600 cursor-pointer"
              />
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-600">Rugosidad</span>
              <span className="font-mono-tabular text-slate-700">
                {Math.round(platformSettings.roughness * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={platformSettings.roughness}
              onChange={(e) =>
                onChange({ ...platformSettings, roughness: parseFloat(e.target.value) })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-600">Metalidad</span>
              <span className="font-mono-tabular text-slate-700">
                {Math.round(platformSettings.metalness * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={platformSettings.metalness}
              onChange={(e) =>
                onChange({ ...platformSettings, metalness: parseFloat(e.target.value) })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-600">Brillo / Reflectividad</span>
              <span className="font-mono-tabular text-slate-700">
                {Math.round(platformSettings.reflectivity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={platformSettings.reflectivity}
              onChange={(e) =>
                onChange({ ...platformSettings, reflectivity: parseFloat(e.target.value) })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={platformSettings.receiveShadow}
                onChange={(e) =>
                  onChange({ ...platformSettings, receiveShadow: e.target.checked })
                }
                className="accent-violet-600 rounded"
              />
              Recibir sombras
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={platformSettings.castShadow}
                onChange={(e) =>
                  onChange({ ...platformSettings, castShadow: e.target.checked })
                }
                className="accent-violet-600 rounded"
              />
              Proyectar sombras
            </label>
          </div>
        </div>
      </AdvancedAccordion>
    </div>
  );
}
