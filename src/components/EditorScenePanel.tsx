import { useRef } from 'react';
import {
  Camera,
  Check,
  Compass,
  Grid3x3,
  Palette,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import {
  getRotationForProfile,
  normalizeDegrees,
} from '../lib/modelLoader';
import {
  BACKGROUND_PRESETS,
  DEFAULT_TRANSFORM_SETTINGS,
  type CameraSettings,
  type LoadedModelStats,
  type ModelTransformSettings,
  type OrientationProfile,
  type SourceUnit,
  type ViewerSettings,
} from '../types/model3d';
import { AdvancedAccordion, InfoTooltip } from './ui/InspectorPrimitives';

interface EditorScenePanelProps {
  modelLabel: string | null;
  stats: LoadedModelStats | null;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  transformSettings: ModelTransformSettings;
  viewerSettings: ViewerSettings;
  cameraSettings: CameraSettings;
  liveCamera: CameraSettings | null;
  isUploadingModel: boolean;
  onSelectModelFiles: (files: File[]) => void;
  onSourceUnitChange: (unit: SourceUnit) => void;
  onScaleFactorChange: (scale: number) => void;
  onTransformChange: (next: ModelTransformSettings) => void;
  onViewerChange: (next: ViewerSettings) => void;
  onSaveInitialCamera: () => void;
  onResetInitialCamera: () => void;
  onCameraFovChange: (fov: number) => void;
}

const STL_SWATCHES = [
  { label: 'Gris neutro', hex: '#9ca3af' },
  { label: 'Marfil', hex: '#e2e8f0' },
  { label: 'Grafito', hex: '#334155' },
  { label: 'Azul', hex: '#2563eb' },
  { label: 'Terracota', hex: '#c2410c' },
] as const;

export default function EditorScenePanel({
  modelLabel,
  stats,
  sourceUnit,
  scaleFactor,
  transformSettings,
  viewerSettings,
  cameraSettings,
  liveCamera,
  isUploadingModel,
  onSelectModelFiles,
  onSourceUnitChange,
  onScaleFactorChange,
  onTransformChange,
  onViewerChange,
  onSaveInitialCamera,
  onResetInitialCamera,
  onCameraFovChange,
}: EditorScenePanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const displayCam = liveCamera ?? cameraSettings;

  const handleSelectProfile = (profile: OrientationProfile) => {
    if (profile === 'custom') {
      onTransformChange({ ...transformSettings, orientationProfile: 'custom' });
      return;
    }
    const rot = getRotationForProfile(profile);
    onTransformChange({
      ...transformSettings,
      orientationProfile: profile,
      ...rot,
    });
  };

  const handleAxisDelta = (axis: 'rotationX' | 'rotationY' | 'rotationZ', delta: number) => {
    onTransformChange({
      ...transformSettings,
      orientationProfile: 'custom',
      [axis]: normalizeDegrees(transformSettings[axis] + delta),
    });
  };

  return (
    <div className="space-y-4 text-xs text-slate-800">
      {/* LEVEL 2: Modelo 3D activo */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              Modelo 3D
            </h3>
            <InfoTooltip
              text="Compatible con GLB, GLTF, STL, OBJ y sus archivos MTL o texturas asociadas."
              align="left"
            />
          </div>
          {stats && (
            <span className="font-mono-tabular text-[11px] font-semibold text-violet-700">
              {stats.format.toUpperCase()}
            </span>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-[#FAF9F6] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-slate-900 truncate">
              {modelLabel || 'Sin modelo cargado'}
            </span>
            {stats && (
              <span className="font-mono-tabular text-[10px] text-slate-500 shrink-0">
                {stats.triangleCount.toLocaleString('es-ES')} tri.
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={isUploadingModel}
            onClick={() => fileInputRef.current?.click()}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-violet-600" />
            {isUploadingModel
              ? 'Actualizando modelo...'
              : modelLabel
                ? 'Reemplazar archivo 3D'
                : 'Seleccionar archivo 3D'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".glb,.gltf,.stl,.obj,.mtl,.bin,.png,.jpg,.jpeg,.webp,.tga,.bmp"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length > 0) onSelectModelFiles(files);
              e.target.value = '';
            }}
          />
        </div>
      </section>

      {/* LEVEL 2: Orientación y Escala */}
      <section className="space-y-2.5 border-t border-slate-200/80 pt-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5 text-violet-600" />
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              Orientación y escala
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onTransformChange(DEFAULT_TRANSFORM_SETTINGS)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-950 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Restablecer
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: 'blender_z_up', label: 'Blender (Z-Up)' },
              { id: 'threejs_y_up', label: 'Three.js (Y-Up)' },
              { id: 'original', label: 'Original' },
              { id: 'custom', label: 'Personalizada' },
            ] as const
          ).map((prof) => (
            <button
              key={prof.id}
              type="button"
              onClick={() => handleSelectProfile(prof.id)}
              className={`px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-medium transition-colors cursor-pointer ${
                transformSettings.orientationProfile === prof.id
                  ? 'border-violet-600 bg-violet-50 text-violet-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {prof.label}
            </button>
          ))}
        </div>

        {/* Units & Scale */}
        <div className="rounded-xl border border-slate-200 bg-[#FAF9F6] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700">
              <Ruler className="h-3.5 w-3.5 text-slate-500" />
              Unidades
            </span>
            <select
              value={sourceUnit}
              onChange={(e) => onSourceUnitChange(e.target.value as SourceUnit)}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800"
            >
              <option value="auto">Autoajustar</option>
              <option value="mm">Milímetros (mm)</option>
              <option value="cm">Centímetros (cm)</option>
              <option value="m">Metros (m)</option>
              <option value="in">Pulgadas (in)</option>
              <option value="ft">Pies (ft)</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-600">Escala</span>
            <input
              type="range"
              min={0.1}
              max={5}
              step={0.1}
              value={scaleFactor}
              onChange={(e) => onScaleFactorChange(parseFloat(e.target.value))}
              className="flex-1 accent-violet-600 cursor-pointer"
            />
            <span className="w-9 text-right font-mono-tabular text-[11px] font-semibold">
              {scaleFactor.toFixed(1)}×
            </span>
          </div>
        </div>

        {/* Progressive Disclosure for Detailed X/Y/Z Rotations */}
        <AdvancedAccordion
          title="Rotación y alineación manual"
          summary={`${transformSettings.rotationX}°/${transformSettings.rotationY}°/${transformSettings.rotationZ}°`}
          icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
        >
          <div className="space-y-2">
            {(
              [
                { key: 'rotationX', label: 'Eje X' },
                { key: 'rotationY', label: 'Eje Y' },
                { key: 'rotationZ', label: 'Eje Z' },
              ] as const
            ).map((axis) => (
              <div key={axis.key} className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-700">{axis.label}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleAxisDelta(axis.key, -90)}
                      className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      -90°
                    </button>
                    <span className="w-10 text-center font-mono-tabular text-[11px] font-semibold text-slate-900">
                      {transformSettings[axis.key]}°
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAxisDelta(axis.key, 90)}
                      className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      +90°
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={5}
                  value={transformSettings[axis.key]}
                  onChange={(e) =>
                    onTransformChange({
                      ...transformSettings,
                      orientationProfile: 'custom',
                      [axis.key]: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full accent-violet-600 cursor-pointer"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-100">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={transformSettings.centerModel}
                onChange={(e) =>
                  onTransformChange({ ...transformSettings, centerModel: e.target.checked })
                }
                className="accent-violet-600 rounded"
              />
              Centrar objeto
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={transformSettings.alignToBase}
                onChange={(e) =>
                  onTransformChange({ ...transformSettings, alignToBase: e.target.checked })
                }
                className="accent-violet-600 rounded"
              />
              Alinear base al suelo
            </label>
          </div>
        </AdvancedAccordion>

        {/* STL visual tint */}
        {stats?.format === 'stl' && (
          <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
              <Palette className="h-3.5 w-3.5 text-slate-500" />
              <span>Color STL</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onTransformChange({ ...transformSettings, stlColor: '' })}
                className={`px-2 py-1 text-[11px] rounded border cursor-pointer ${
                  !transformSettings.stlColor
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                {stats.stlHasColors ? 'Vértices' : 'Neutro'}
              </button>
              {STL_SWATCHES.map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  onClick={() => onTransformChange({ ...transformSettings, stlColor: sw.hex })}
                  title={sw.label}
                  className={`h-6 w-6 rounded-full border cursor-pointer ${
                    transformSettings.stlColor.toLowerCase() === sw.hex
                      ? 'ring-2 ring-violet-600 border-white'
                      : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              ))}
              <input
                type="color"
                value={transformSettings.stlColor || '#9ca3af'}
                onChange={(e) =>
                  onTransformChange({ ...transformSettings, stlColor: e.target.value })
                }
                className="h-6 w-6 cursor-pointer rounded border border-slate-200 p-0"
              />
            </div>
          </div>
        )}
      </section>

      {/* LEVEL 2: Cámara inicial */}
      <section className="space-y-2.5 border-t border-slate-200/80 pt-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Camera className="h-3.5 w-3.5 text-violet-600" />
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              Cámara inicial
            </h3>
            <InfoTooltip
              text="Orbitá o acercá el modelo en el visor y guardá el encuadre inicial para visitantes."
              align="left"
            />
          </div>
          <span className="text-[10px] font-mono-tabular text-slate-500">
            {cameraSettings.hasCustomInitialView ? 'Guardada' : 'Auto'}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-[#FAF9F6] p-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-600">
            <span>Dist: {displayCam.distance.toFixed(2)}</span>
            <span>FOV: {cameraSettings.fov}°</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-600 whitespace-nowrap">Perspectiva</span>
            <input
              type="range"
              min={22}
              max={80}
              step={1}
              value={cameraSettings.fov}
              onChange={(e) => onCameraFovChange(parseInt(e.target.value, 10))}
              className="flex-1 accent-violet-600 cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onSaveInitialCamera}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 py-2 text-[11px] font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            Guardar vista
          </button>
          <button
            type="button"
            onClick={onResetInitialCamera}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restablecer
          </button>
        </div>
      </section>

      {/* LEVEL 2: Fondo del estudio */}
      <section className="space-y-2.5 border-t border-slate-200/80 pt-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              Fondo
            </h3>
            <span className="font-mono-tabular text-[10px] text-slate-400">
              {viewerSettings.backgroundColor.toUpperCase()}
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              onViewerChange({ ...viewerSettings, showGrid: !viewerSettings.showGrid })
            }
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
              viewerSettings.showGrid
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <Grid3x3 className="h-3 w-3" />
            Grilla
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {BACKGROUND_PRESETS.map((preset) => {
            const active =
              viewerSettings.backgroundPreset === preset.id ||
              viewerSettings.backgroundColor.toLowerCase() === preset.hex;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onViewerChange({
                    ...viewerSettings,
                    backgroundPreset: preset.id,
                    backgroundColor: preset.hex,
                  })
                }
                className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-violet-600 bg-violet-50 text-violet-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span
                  className="h-5 w-full rounded border border-slate-300/80"
                  style={{ backgroundColor: preset.hex }}
                />
                <span className="truncate w-full text-center">{preset.label}</span>
              </button>
            );
          })}

          <label className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 bg-white p-1.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
            <input
              type="color"
              value={viewerSettings.backgroundColor}
              onChange={(e) =>
                onViewerChange({
                  ...viewerSettings,
                  backgroundPreset: 'custom',
                  backgroundColor: e.target.value,
                })
              }
              className="h-5 w-full cursor-pointer border-0 bg-transparent p-0"
            />
            <span>Otro</span>
          </label>
        </div>
      </section>
    </div>
  );
}
