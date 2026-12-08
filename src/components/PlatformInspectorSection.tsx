import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Link2,
  Link2Off,
  Maximize2,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  FLOOR_COLOR_PRESETS,
  FLOOR_MATERIALS,
  getFloorMaterialById,
  hexToRgb,
  normalizeHexColor,
  parseRgbChannel,
  rgbToHex,
  validateCustomFloorImageFile,
} from '../lib/floorMaterials';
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
  type PlatformMode,
  type PlatformSettings,
  type PlatformShapeType,
} from '../types/model3d';
import type { ModelWorldBoundsSnapshot } from './FormaViewport3D';

interface PlatformInspectorSectionProps {
  platformSettings: PlatformSettings;
  alignToBase: boolean;
  onAlignToBaseChange: (align: boolean) => void;
  onChange: (next: PlatformSettings) => void;
  onSelectCustomPlatformFile: (file: File) => void;
  onRemoveCustomPlatform: () => void;
  onGetModelWorldBounds: () => ModelWorldBoundsSnapshot | null;
  galleryImages: PersonalGalleryImage[];
  platformTextureError: string | null;
  isUploadingCustomPlatform: boolean;
  hasPendingLocalCustomPlatform: boolean;
  onOpenWebSearch?: () => void;
}

const SURFACE_MODES: Array<{ id: PlatformMode; label: string }> = [
  { id: 'solid', label: 'Color sólido' },
  { id: 'material', label: 'Materiales' },
  { id: 'custom', label: 'Textura propia' },
];

const FIT_OPTIONS: Array<{ id: FloorTextureFit; label: string }> = [
  { id: 'repeat', label: 'Repetir' },
  { id: 'fit', label: 'Ajustar' },
  { id: 'stretch', label: 'Estirar' },
];

const UNIT_OPTIONS: PlatformDimensionUnit[] = ['mm', 'cm', 'm'];

function AccordionBlock({
  title,
  defaultOpen = true,
  badge,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  badge?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-slate-200 pt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 pb-2.5 text-left cursor-pointer group"
      >
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-800 group-hover:text-slate-950">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          )}
          {title}
        </span>
        {badge && (
          <span className="font-mono-tabular text-[10px] font-medium text-slate-500">
            {badge}
          </span>
        )}
      </button>
      {open && <div className="space-y-3 pb-1">{children}</div>}
    </div>
  );
}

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
  hasPendingLocalCustomPlatform,
  onOpenWebSearch,
}: PlatformInspectorSectionProps) {
  const [shapeThumbs, setShapeThumbs] = useState<Partial<Record<PlatformShapeType, string>>>({});
  const [isDragOver, setIsDragOver] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [hexDraft, setHexDraft] = useState(platformSettings.color.toUpperCase());
  const [hexError, setHexError] = useState<string | null>(null);
  const initialRgb = hexToRgb(platformSettings.color) ?? { r: 244, g: 242, b: 239 };
  const [rgbDraft, setRgbDraft] = useState({
    r: String(initialRgb.r),
    g: String(initialRgb.g),
    b: String(initialRgb.b),
  });
  const [rgbError, setRgbError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setShapeThumbs(renderPlatformShapeThumbnails());
  }, []);

  useEffect(() => {
    setHexDraft(platformSettings.color.toUpperCase());
    setHexError(null);
    const parsed = hexToRgb(platformSettings.color);
    if (parsed) {
      setRgbDraft({
        r: String(parsed.r),
        g: String(parsed.g),
        b: String(parsed.b),
      });
      setRgbError(null);
    }
  }, [platformSettings.color]);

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

  const handleHexInput = (raw: string) => {
    setHexDraft(raw);
    const norm = normalizeHexColor(raw);
    if (!norm) {
      setHexError('HEX inválido (ej. #F4F2EF)');
      return;
    }
    setHexError(null);
    applyHex(norm);
  };

  const handleRgbInput = (channel: 'r' | 'g' | 'b', raw: string) => {
    const nextDraft = { ...rgbDraft, [channel]: raw };
    setRgbDraft(nextDraft);
    const r = parseRgbChannel(nextDraft.r);
    const g = parseRgbChannel(nextDraft.g);
    const b = parseRgbChannel(nextDraft.b);
    if (r === null || g === null || b === null) {
      setRgbError('RGB 0–255');
      return;
    }
    setRgbError(null);
    applyHex(rgbToHex(r, g, b));
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validateCustomFloorImageFile(file);
    if (err) {
      setFileError(err);
      return;
    }
    setFileError(null);
    onSelectCustomPlatformFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const err = validateCustomFloorImageFile(file);
    if (err) {
      setFileError(err);
      return;
    }
    setFileError(null);
    onSelectCustomPlatformFile(file);
  };

  const activeMaterial = getFloorMaterialById(platformSettings.materialId);
  const showUvControls =
    platformSettings.visible &&
    (platformSettings.mode === 'material' ||
      (platformSettings.mode === 'custom' && Boolean(platformSettings.customTextureUrl)));

  return (
    <div className="space-y-3.5 text-xs text-slate-800">
      {/* Visibility & Reset Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onChange({ ...platformSettings, visible: !platformSettings.visible })
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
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
            <span>{platformSettings.visible ? 'Plataforma activa' : 'Plataforma oculta'}</span>
          </button>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_PLATFORM_SETTINGS })}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-950 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          Restablecer
        </button>
      </div>

      {/* Quick Model Actions */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={handleCenterUnderModel}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <Crosshair className="h-3.5 w-3.5 text-violet-600" />
          Centrar bajo modelo
        </button>
        <button
          type="button"
          onClick={handleFitToModel}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[11px] font-medium text-violet-900 hover:bg-violet-100 cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5 text-violet-600" />
          Ajustar al modelo
        </button>
      </div>

      {/* 1. Geometría de plataforma */}
      <AccordionBlock title="Geometría 3D" badge={shapeDesc.shortLabel}>
        <div className="grid grid-cols-3 gap-1.5">
          {PLATFORM_SHAPES.map((shape) => {
            const active = platformSettings.shape === shape.id;
            const thumb = shapeThumbs[shape.id];
            return (
              <button
                key={shape.id}
                type="button"
                onClick={() => handleSelectShape(shape.id)}
                title={shape.description}
                className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 transition-all cursor-pointer ${
                  active
                    ? 'border-violet-600 bg-violet-50/70 text-violet-950 ring-1 ring-violet-600'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex h-12 w-full items-center justify-center rounded-lg bg-slate-100/70 overflow-hidden">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={shape.label}
                      className="h-11 w-11 object-contain"
                    />
                  ) : (
                    <span className="text-[10px] font-mono-tabular text-slate-400">3D</span>
                  )}
                </div>
                <span className="w-full truncate text-center text-[10px] font-semibold">
                  {shape.shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Edge Style */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-600">Bordes</span>
          </div>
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
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Conditional Corner Radius for Rounded Rectangle */}
        {shapeDesc.usesCornerRadius && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-slate-700">Radio de esquina</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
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
                  className="w-16 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono-tabular text-[11px]"
                />
                <span className="font-mono-tabular text-[10px] text-slate-500">{unit}</span>
              </div>
            </div>
            <input
              type="range"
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

        {/* Conditional Organic Lobes & Irregularity */}
        {shapeDesc.usesOrganicControls && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-700">Curvatura (lóbulos)</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {platformSettings.organicLobes}
                </span>
              </div>
              <input
                type="range"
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
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-700">Irregularidad</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {Math.round(platformSettings.organicIrregularity * 100)}%
                </span>
              </div>
              <input
                type="range"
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
      </AccordionBlock>

      {/* 2. Dimensiones paramétricas */}
      <AccordionBlock title="Dimensiones" badge={unit}>
        <div className="flex items-center justify-between gap-2">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5">
            {UNIT_OPTIONS.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => handleUnitChange(u)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-mono-tabular font-semibold cursor-pointer ${
                  unit === u
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {u}
              </button>
            ))}
          </div>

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
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium cursor-pointer ${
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
              Proporción
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          {/* Width / Diameter */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-slate-700">
                {shapeDesc.usesIndependentDepth ? 'Ancho (X)' : 'Diámetro / Lado'}
              </span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step={spanStep}
                  min={spanMin}
                  max={spanMax}
                  value={platformSettings.width}
                  onChange={(e) => handleWidthChange(parseFloat(e.target.value))}
                  className="w-20 rounded border border-slate-200 bg-white px-2 py-0.5 text-right font-mono-tabular text-[11px]"
                />
                <span className="w-5 font-mono-tabular text-[10px] text-slate-500">{unit}</span>
              </div>
            </div>
            <input
              type="range"
              min={spanMin}
              max={spanMax}
              step={spanStep}
              value={Math.min(spanMax, Math.max(spanMin, platformSettings.width))}
              onChange={(e) => handleWidthChange(parseFloat(e.target.value))}
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          {/* Independent Depth */}
          {shapeDesc.usesIndependentDepth && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-700">Profundidad (Z)</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step={spanStep}
                    min={spanMin}
                    max={spanMax}
                    value={platformSettings.depth}
                    onChange={(e) => handleDepthChange(parseFloat(e.target.value))}
                    className="w-20 rounded border border-slate-200 bg-white px-2 py-0.5 text-right font-mono-tabular text-[11px]"
                  />
                  <span className="w-5 font-mono-tabular text-[10px] text-slate-500">{unit}</span>
                </div>
              </div>
              <input
                type="range"
                min={spanMin}
                max={spanMax}
                step={spanStep}
                value={Math.min(spanMax, Math.max(spanMin, platformSettings.depth))}
                onChange={(e) => handleDepthChange(parseFloat(e.target.value))}
                className="w-full accent-violet-600 cursor-pointer"
              />
            </div>
          )}

          {/* Thickness / Height */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-slate-700">Espesor / Altura</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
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
                  className="w-20 rounded border border-slate-200 bg-white px-2 py-0.5 text-right font-mono-tabular text-[11px]"
                />
                <span className="w-5 font-mono-tabular text-[10px] text-slate-500">{unit}</span>
              </div>
            </div>
            <input
              type="range"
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
        </div>
      </AccordionBlock>

      {/* 3. Posición & Rotación */}
      <AccordionBlock title="Posición y rotación" defaultOpen={false}>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[10px] font-medium text-slate-600">Posición X ({unit})</span>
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
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono-tabular text-[11px]"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[10px] font-medium text-slate-600">Posición Z ({unit})</span>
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
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono-tabular text-[11px]"
            />
          </label>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-700">Elevación Y</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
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
            <span className="font-medium text-slate-700">Rotación Y</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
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

        <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 cursor-pointer">
          <span className="text-[11px] font-medium text-slate-800">
            Apoyar modelo sobre la plataforma
          </span>
          <input
            type="checkbox"
            checked={alignToBase}
            onChange={(e) => onAlignToBaseChange(e.target.checked)}
            className="accent-violet-600 rounded"
          />
        </label>
      </AccordionBlock>

      {/* 4. Materialidad de plataforma */}
      <AccordionBlock title="Materialidad" badge={platformSettings.mode === 'solid' ? 'Color' : platformSettings.mode === 'material' ? activeMaterial?.name : 'Textura'}>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5">
          {SURFACE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange({ ...platformSettings, visible: true, mode: m.id })}
              className={`rounded-md px-1.5 py-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
                platformSettings.mode === m.id
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* SOLID COLOR */}
        {platformSettings.mode === 'solid' && (
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                <Palette className="h-3.5 w-3.5 text-violet-600" />
                Color base
              </span>
              <input
                type="color"
                value={platformSettings.color}
                onChange={(e) => applyHex(e.target.value)}
                className="h-6 w-8 cursor-pointer rounded border border-slate-200 p-0"
              />
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {FLOOR_COLOR_PRESETS.map((preset) => {
                const selected =
                  platformSettings.color.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.label}
                    onClick={() => applyHex(preset.hex)}
                    className={`h-6 w-full rounded-md border transition-transform cursor-pointer ${
                      selected
                        ? 'ring-2 ring-violet-600 ring-offset-1 border-white scale-105'
                        : 'border-slate-300/80 hover:scale-105'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  />
                );
              })}
            </div>

            <div className="grid grid-cols-4 gap-1.5 pt-1">
              <label className="col-span-2 space-y-0.5">
                <span className="block text-[9px] font-medium text-slate-500">HEX</span>
                <input
                  type="text"
                  value={hexDraft}
                  onChange={(e) => handleHexInput(e.target.value)}
                  className="w-full rounded border border-slate-200 px-2 py-1 font-mono-tabular text-[11px]"
                />
              </label>
              {(['r', 'g'] as const).map((ch) => (
                <label key={ch} className="space-y-0.5">
                  <span className="block text-[9px] font-medium uppercase text-slate-500">{ch}</span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={rgbDraft[ch]}
                    onChange={(e) => handleRgbInput(ch, e.target.value)}
                    className="w-full rounded border border-slate-200 px-1.5 py-1 font-mono-tabular text-[11px]"
                  />
                </label>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <div className="col-span-3 flex items-center text-[10px] text-rose-600">
                {hexError || rgbError}
              </div>
              <label className="space-y-0.5">
                <span className="block text-[9px] font-medium text-slate-500">B</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={rgbDraft.b}
                  onChange={(e) => handleRgbInput('b', e.target.value)}
                  className="w-full rounded border border-slate-200 px-1.5 py-1 font-mono-tabular text-[11px]"
                />
              </label>
            </div>
          </div>
        )}

        {/* MATERIAL PRESETS */}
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
                  className={`group overflow-hidden rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-violet-600 ring-1 ring-violet-600 bg-violet-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="h-16 w-full overflow-hidden bg-slate-100">
                    <img
                      src={mat.texturePath}
                      alt={mat.name}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                    />
                  </div>
                  <div className="p-1.5">
                    <div className="truncate text-[11px] font-semibold text-slate-900">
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
                  : 'border-slate-300 bg-slate-50/60 hover:bg-slate-50'
              }`}
            >
              <Upload className="mx-auto mb-1 h-4 w-4 text-violet-600" />
              <div className="text-[11px] font-medium text-slate-800">
                {isUploadingCustomPlatform
                  ? 'Subiendo textura...'
                  : 'Subir textura PNG / JPG / WEBP'}
              </div>
              {hasPendingLocalCustomPlatform && (
                <div className="mt-1 text-[10px] text-amber-700">
                  Pendiente de guardar en nube al publicar o guardar borrador
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                onChange={handleFileInput}
                className="hidden"
              />
            </div>

            {onOpenWebSearch && (
              <button
                type="button"
                onClick={onOpenWebSearch}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50/70 px-3 py-1.5 text-[11px] font-medium text-violet-900 hover:bg-violet-100 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5 text-violet-600" />
                Buscar texturas para plataforma en la web
              </button>
            )}

            {platformSettings.customTextureUrl && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={platformSettings.customTextureUrl}
                    alt={platformSettings.customTextureName || 'Textura'}
                    className="h-9 w-9 rounded object-cover border border-slate-200 shrink-0"
                  />
                  <span className="truncate text-[11px] font-medium text-slate-800">
                    {platformSettings.customTextureName || 'Textura personalizada'}
                  </span>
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
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Elegir de MY GALLERY
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {galleryImages.slice(0, 8).map((img) => {
                    const active = platformSettings.customTextureUrl === img.downloadUrl;
                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() =>
                          onChange({
                            ...platformSettings,
                            visible: true,
                            mode: 'custom',
                            customTextureUrl: img.downloadUrl,
                            customTextureName: img.fileName,
                            customTextureStoragePath: img.storagePath,
                          })
                        }
                        title={img.fileName}
                        className={`h-11 overflow-hidden rounded-lg border cursor-pointer ${
                          active
                            ? 'border-violet-600 ring-2 ring-violet-600'
                            : 'border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        <img
                          src={img.downloadUrl}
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
              <div className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[10px] text-rose-700">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{fileError || platformTextureError}</span>
              </div>
            )}
          </div>
        )}

        {/* UV MAPPING CONTROLS */}
        {showUvControls && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
              <Layers className="h-3.5 w-3.5 text-violet-600" />
              <span>Mapeo de textura</span>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-lg bg-white p-0.5 border border-slate-200">
              {FIT_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onChange({ ...platformSettings, textureFit: f.id })}
                  className={`rounded-md py-1 text-[10px] font-medium cursor-pointer ${
                    platformSettings.textureFit === f.id
                      ? 'bg-slate-900 text-white'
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
                <span className="font-mono-tabular font-semibold">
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
                  <span className="block text-[10px] text-slate-600">Repetir X</span>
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
                    className="w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono-tabular text-[11px]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[10px] text-slate-600">Repetir Y</span>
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
                    className="w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono-tabular text-[11px]"
                  />
                </label>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-600">Rotación UV</span>
                <span className="font-mono-tabular font-semibold">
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

        {/* PBR FINISH & SHADOWS */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
            <Sliders className="h-3.5 w-3.5 text-violet-600" />
            <span>Acabado físico</span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-600">Rugosidad</span>
              <span className="font-mono-tabular font-semibold">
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
              <span className="font-mono-tabular font-semibold">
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
              <span className="text-slate-600">Reflectividad</span>
              <span className="font-mono-tabular font-semibold">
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

          <div className="flex flex-wrap items-center gap-3 pt-1">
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
      </AccordionBlock>

      <div className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-2 text-[10px] text-slate-500 border border-slate-200/80">
        <Sparkles className="h-3 w-3 text-violet-600 shrink-0" />
        <span>Geometría independiente del modelo; se guarda con tu proyecto.</span>
      </div>
    </div>
  );
}
