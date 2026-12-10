import { useCallback, useRef, useState, type PointerEvent } from 'react';
import {
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  SunDim,
} from 'lucide-react';
import {
  DEFAULT_ENVIRONMENT_SETTINGS,
  DEFAULT_LIGHTING_SETTINGS,
  type EnvironmentPreset,
  type EnvironmentSettings,
  type LightingSettings,
  type ViewerSettings,
} from '../types/model3d';
import { AdvancedAccordion, InfoTooltip } from './ui/InspectorPrimitives';

interface EditorLightingPanelProps {
  lightingSettings: LightingSettings;
  environmentSettings: EnvironmentSettings;
  viewerSettings: ViewerSettings;
  onLightingChange: (next: LightingSettings) => void;
  onEnvironmentChange: (next: EnvironmentSettings) => void;
  onViewerChange: (next: ViewerSettings) => void;
}

type ActiveLightBlock = 'key' | 'fill' | 'ambient';

const LIGHT_TEMPERATURE_PRESETS = [
  { label: 'Cálida', hex: '#ffedd5' },
  { label: 'Estudio', hex: '#ffffff' },
  { label: 'Fría', hex: '#dbeafe' },
] as const;

const FILL_TINT_PRESETS = [
  { label: 'Neutro', hex: '#ffffff' },
  { label: 'Cielo', hex: '#dbeafe' },
  { label: 'Marfil', hex: '#fef3c7' },
] as const;

const ENVIRONMENT_PRESETS: Array<{
  id: EnvironmentPreset;
  label: string;
  previewGradient: string;
}> = [
  {
    id: 'studio_soft',
    label: 'Estudio suave',
    previewGradient: 'linear-gradient(135deg, #ffffff 0%, #e2e8f0 100%)',
  },
  {
    id: 'studio_contrast',
    label: 'Contraste galería',
    previewGradient: 'linear-gradient(135deg, #f8fafc 0%, #334155 100%)',
  },
  {
    id: 'studio_neutral',
    label: 'Técnico neutro',
    previewGradient: 'linear-gradient(135deg, #f1f5f9 0%, #cbd5e1 100%)',
  },
];

export default function EditorLightingPanel({
  lightingSettings,
  environmentSettings,
  viewerSettings,
  onLightingChange,
  onEnvironmentChange,
  onViewerChange,
}: EditorLightingPanelProps) {
  const [activeBlock, setActiveBlock] = useState<ActiveLightBlock>('key');
  const dialRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const svg = dialRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.41;

      const dx = clientX - cx;
      const dy = clientY - cy;

      let azDeg = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
      if (azDeg < 0) azDeg += 360;

      const dist = Math.min(maxR, Math.hypot(dx, dy));
      const ratio = dist / maxR;
      const elDeg = Math.round(Math.max(5, Math.min(90, 90 - ratio * 85)));

      onLightingChange({
        ...lightingSettings,
        keyAzimuth: azDeg,
        keyElevation: elDeg,
      });
    },
    [lightingSettings, onLightingChange],
  );

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: PointerEvent<SVGSVGElement>) => {
    draggingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const azRad = (lightingSettings.keyAzimuth * Math.PI) / 180;
  const elRatio = (90 - lightingSettings.keyElevation) / 85;
  const handleR = Math.max(0, Math.min(1, elRatio)) * 52;
  const handleX = 68 + Math.sin(azRad) * handleR;
  const handleY = 68 + Math.cos(azRad) * handleR;

  const lightBlocks: Array<{
    id: ActiveLightBlock;
    label: string;
    isOn: boolean;
    onToggle?: () => void;
    icon: typeof Sun;
  }> = [
    {
      id: 'key',
      label: 'Principal',
      isOn: lightingSettings.keyEnabled,
      onToggle: () =>
        onLightingChange({ ...lightingSettings, keyEnabled: !lightingSettings.keyEnabled }),
      icon: Sun,
    },
    {
      id: 'fill',
      label: 'Relleno',
      isOn: lightingSettings.fillEnabled,
      onToggle: () =>
        onLightingChange({ ...lightingSettings, fillEnabled: !lightingSettings.fillEnabled }),
      icon: SunDim,
    },
    {
      id: 'ambient',
      label: 'Ambiental',
      isOn: environmentSettings.intensity > 0,
      icon: Sparkles,
    },
  ];

  return (
    <div className="space-y-4 text-xs text-slate-800">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
            Fuentes de luz
          </h3>
          <InfoTooltip
            text="Seleccioná una fuente para editar su intensidad, dirección y color."
            align="left"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            onLightingChange(DEFAULT_LIGHTING_SETTINGS);
            onEnvironmentChange(DEFAULT_ENVIRONMENT_SETTINGS);
          }}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-950 cursor-pointer"
          title="Restablecer iluminación"
        >
          <RotateCcw className="h-3 w-3" />
          Restablecer
        </button>
      </div>

      {/* Visual Selectable Light Blocks */}
      <div className="grid grid-cols-3 gap-1.5">
        {lightBlocks.map((block) => {
          const Icon = block.icon;
          const active = activeBlock === block.id;
          return (
            <button
              key={block.id}
              type="button"
              aria-pressed={active}
              onClick={() => setActiveBlock(block.id)}
              className={`flex flex-col items-center gap-1 rounded-xl border p-2 transition-all duration-150 cursor-pointer ${
                active
                  ? 'border-violet-600 bg-violet-50/75 text-violet-950 ring-1 ring-violet-600'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-violet-600' : 'text-slate-500'}`} />
              <span className="text-[11px] font-medium truncate w-full text-center">
                {block.label}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                  block.isOn
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                {block.isOn ? 'ON' : 'OFF'}
              </span>
            </button>
          );
        })}
      </div>

      {/* ACTIVE BLOCK 1: LUZ PRINCIPAL */}
      {activeBlock === 'key' && (
        <section className="space-y-3 border-t border-slate-200/80 pt-3 forma-reveal">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">Luz principal</span>
            <button
              type="button"
              onClick={() =>
                onLightingChange({
                  ...lightingSettings,
                  keyEnabled: !lightingSettings.keyEnabled,
                })
              }
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                lightingSettings.keyEnabled
                  ? 'border-violet-600 bg-violet-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              {lightingSettings.keyEnabled ? 'Activa' : 'Apagada'}
            </button>
          </div>

          {/* Interactive 360° Direction Dial */}
          <div className="rounded-xl border border-slate-200 bg-[#FAF9F6] p-3 flex flex-col items-center gap-2">
            <div className="flex w-full items-center justify-between text-[11px] text-slate-500">
              <span>Dirección 360°</span>
              <span className="font-mono-tabular text-slate-700">
                {lightingSettings.keyAzimuth}° · El {lightingSettings.keyElevation}°
              </span>
            </div>

            <svg
              ref={dialRef}
              width="136"
              height="136"
              viewBox="0 0 136 136"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className="touch-none select-none cursor-crosshair"
              role="slider"
              aria-label="Dirección de la luz principal"
              aria-valuetext={`Azimut ${lightingSettings.keyAzimuth} grados, elevación ${lightingSettings.keyElevation} grados`}
            >
              <circle cx="68" cy="68" r="56" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.5" />
              <circle
                cx="68"
                cy="68"
                r="36"
                fill="none"
                stroke="#e2e8f0"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <line x1="68" y1="12" x2="68" y2="124" stroke="#f1f5f9" strokeWidth="1" />
              <line x1="12" y1="68" x2="124" y2="68" stroke="#f1f5f9" strokeWidth="1" />
              <line
                x1="68"
                y1="68"
                x2={handleX}
                y2={handleY}
                stroke="#7c3aed"
                strokeWidth="2"
                strokeOpacity={lightingSettings.keyEnabled ? 0.75 : 0.25}
              />
              <circle cx="68" cy="68" r="4.5" fill="#0f172a" />
              <circle
                cx={handleX}
                cy={handleY}
                r="8"
                fill={lightingSettings.keyColor}
                stroke="#6d28d9"
                strokeWidth="2.5"
              />
            </svg>
          </div>

          {/* Intensity */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">Intensidad</span>
              <span className="font-mono-tabular text-[11px] font-semibold text-slate-700">
                {lightingSettings.keyIntensity.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              aria-label="Intensidad luz principal"
              min={0}
              max={5}
              step={0.05}
              value={lightingSettings.keyIntensity}
              onChange={(e) =>
                onLightingChange({
                  ...lightingSettings,
                  keyIntensity: parseFloat(e.target.value),
                })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          {/* Temperature / Color */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-700">Temperatura</span>
            <div className="flex items-center gap-1">
              {LIGHT_TEMPERATURE_PRESETS.map((p) => (
                <button
                  key={p.hex}
                  type="button"
                  onClick={() => onLightingChange({ ...lightingSettings, keyColor: p.hex })}
                  className={`rounded-md border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                    lightingSettings.keyColor.toLowerCase() === p.hex
                      ? 'border-violet-600 bg-violet-50 text-violet-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <input
                type="color"
                aria-label="Color luz principal"
                value={lightingSettings.keyColor}
                onChange={(e) =>
                  onLightingChange({ ...lightingSettings, keyColor: e.target.value })
                }
                className="h-6 w-6 cursor-pointer rounded border border-slate-200 p-0"
              />
            </div>
          </div>

          {/* Shadows Switch */}
          <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-[#FAF9F6] px-3 py-2 cursor-pointer">
            <span className="text-[11px] font-medium text-slate-800">Proyectar sombras</span>
            <input
              type="checkbox"
              checked={lightingSettings.keyCastShadows}
              onChange={(e) =>
                onLightingChange({ ...lightingSettings, keyCastShadows: e.target.checked })
              }
              className="accent-violet-600 rounded"
            />
          </label>
        </section>
      )}

      {/* ACTIVE BLOCK 2: LUZ DE RELLENO */}
      {activeBlock === 'fill' && (
        <section className="space-y-3 border-t border-slate-200/80 pt-3 forma-reveal">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">Luz de relleno</span>
            <button
              type="button"
              onClick={() =>
                onLightingChange({
                  ...lightingSettings,
                  fillEnabled: !lightingSettings.fillEnabled,
                })
              }
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                lightingSettings.fillEnabled
                  ? 'border-violet-600 bg-violet-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              {lightingSettings.fillEnabled ? 'Activa' : 'Apagada'}
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">Intensidad</span>
              <span className="font-mono-tabular text-[11px] font-semibold text-slate-700">
                {lightingSettings.fillIntensity.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              aria-label="Intensidad luz de relleno"
              min={0}
              max={3}
              step={0.05}
              value={lightingSettings.fillIntensity}
              onChange={(e) =>
                onLightingChange({
                  ...lightingSettings,
                  fillIntensity: parseFloat(e.target.value),
                })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-700">Tinte</span>
            <div className="flex items-center gap-1">
              {FILL_TINT_PRESETS.map((p) => (
                <button
                  key={p.hex}
                  type="button"
                  onClick={() => onLightingChange({ ...lightingSettings, fillColor: p.hex })}
                  className={`rounded-md border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                    lightingSettings.fillColor.toLowerCase() === p.hex
                      ? 'border-violet-600 bg-violet-50 text-violet-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <input
                type="color"
                aria-label="Tinte de relleno"
                value={lightingSettings.fillColor}
                onChange={(e) =>
                  onLightingChange({ ...lightingSettings, fillColor: e.target.value })
                }
                className="h-6 w-6 cursor-pointer rounded border border-slate-200 p-0"
              />
            </div>
          </div>
        </section>
      )}

      {/* ACTIVE BLOCK 3: LUZ AMBIENTAL / ENTORNO IBL */}
      {activeBlock === 'ambient' && (
        <section className="space-y-3 border-t border-slate-200/80 pt-3 forma-reveal">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">Luz ambiental e IBL</span>
            <button
              type="button"
              onClick={() => onEnvironmentChange(DEFAULT_ENVIRONMENT_SETTINGS)}
              className="text-[11px] text-slate-500 hover:text-slate-950 cursor-pointer"
            >
              Restablecer
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {ENVIRONMENT_PRESETS.map((env) => {
              const active = environmentSettings.preset === env.id;
              return (
                <button
                  key={env.id}
                  type="button"
                  onClick={() =>
                    onEnvironmentChange({ ...environmentSettings, preset: env.id })
                  }
                  className={`overflow-hidden rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-violet-600 ring-1 ring-violet-600 bg-violet-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div
                    className="h-10 w-full border-b border-slate-100"
                    style={{ background: env.previewGradient }}
                  />
                  <div className="px-1.5 py-1.5 text-[10px] font-medium text-slate-900 truncate text-center">
                    {env.label}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">Intensidad entorno</span>
              <span className="font-mono-tabular text-[11px] font-semibold text-slate-700">
                {environmentSettings.intensity.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              aria-label="Intensidad entorno IBL"
              min={0}
              max={2.5}
              step={0.05}
              value={environmentSettings.intensity}
              onChange={(e) =>
                onEnvironmentChange({
                  ...environmentSettings,
                  intensity: parseFloat(e.target.value),
                })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>
        </section>
      )}

      {/* Progressive Disclosure: Propiedades avanzadas (Azimut/Elevación numérico, Rotación IBL, Sombras & Exposición) */}
      <AdvancedAccordion
        title="Propiedades avanzadas"
        summary={`Exp ${viewerSettings.exposure.toFixed(2)}`}
        icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
      >
        <div className="space-y-2 pb-2.5 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600">Azimut principal</span>
              <span className="font-mono-tabular text-slate-700">
                {lightingSettings.keyAzimuth}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={360}
              step={1}
              value={lightingSettings.keyAzimuth}
              onChange={(e) =>
                onLightingChange({
                  ...lightingSettings,
                  keyAzimuth: parseInt(e.target.value, 10),
                })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600">Elevación principal</span>
              <span className="font-mono-tabular text-slate-700">
                {lightingSettings.keyElevation}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={90}
              step={1}
              value={lightingSettings.keyElevation}
              onChange={(e) =>
                onLightingChange({
                  ...lightingSettings,
                  keyElevation: parseInt(e.target.value, 10),
                })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600">Rotación IBL</span>
              <span className="font-mono-tabular text-slate-700">
                {environmentSettings.rotationDeg}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={360}
              step={1}
              value={environmentSettings.rotationDeg}
              onChange={(e) =>
                onEnvironmentChange({
                  ...environmentSettings,
                  rotationDeg: parseInt(e.target.value, 10),
                })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>
        </div>

        {/* Sombras y Exposición ACES */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-700">
              Sombras y exposición
            </span>
            <button
              type="button"
              onClick={() =>
                onViewerChange({
                  ...viewerSettings,
                  shadowsEnabled: !viewerSettings.shadowsEnabled,
                })
              }
              className={`rounded border px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                viewerSettings.shadowsEnabled
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              {viewerSettings.shadowsEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600">Intensidad sombra</span>
              <span className="font-mono-tabular text-slate-700">
                {Math.round(viewerSettings.shadowIntensity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.04}
              max={0.8}
              step={0.02}
              value={viewerSettings.shadowIntensity}
              onChange={(e) =>
                onViewerChange({
                  ...viewerSettings,
                  shadowIntensity: parseFloat(e.target.value),
                })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600">Suavizado sombra</span>
              <span className="font-mono-tabular text-slate-700">
                {viewerSettings.shadowSoftness.toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={viewerSettings.shadowSoftness}
              onChange={(e) =>
                onViewerChange({
                  ...viewerSettings,
                  shadowSoftness: parseFloat(e.target.value),
                })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="font-medium text-slate-700">Exposición ACES</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {viewerSettings.exposure.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.04}
              value={viewerSettings.exposure}
              onChange={(e) =>
                onViewerChange({
                  ...viewerSettings,
                  exposure: parseFloat(e.target.value),
                })
              }
              className="w-full accent-violet-600 cursor-pointer"
            />
          </div>
        </div>
      </AdvancedAccordion>
    </div>
  );
}
