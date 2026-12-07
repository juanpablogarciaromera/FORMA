import { useCallback, useRef, type PointerEvent } from 'react';
import { RotateCcw, Sparkles, Sun, SunDim } from 'lucide-react';
import {
  DEFAULT_ENVIRONMENT_SETTINGS,
  DEFAULT_LIGHTING_SETTINGS,
  type EnvironmentPreset,
  type EnvironmentSettings,
  type LightingSettings,
  type ViewerSettings,
} from '../types/model3d';

interface EditorLightingPanelProps {
  lightingSettings: LightingSettings;
  environmentSettings: EnvironmentSettings;
  viewerSettings: ViewerSettings;
  onLightingChange: (next: LightingSettings) => void;
  onEnvironmentChange: (next: EnvironmentSettings) => void;
  onViewerChange: (next: ViewerSettings) => void;
}

const LIGHT_TEMPERATURE_PRESETS = [
  { label: 'Cálida', hex: '#ffedd5' },
  { label: 'Estudio', hex: '#ffffff' },
  { label: 'Fría', hex: '#dbeafe' },
] as const;

const ENVIRONMENT_PRESETS: Array<{ id: EnvironmentPreset; label: string; desc: string }> = [
  { id: 'studio_soft', label: 'STUDIO SOFT', desc: 'Difusión suave balanceada' },
  { id: 'studio_contrast', label: 'STUDIO CONTRAST', desc: 'Reflejos marcados de galería' },
  { id: 'studio_neutral', label: 'STUDIO NEUTRAL', desc: 'Iluminación técnica uniforme' },
];

export default function EditorLightingPanel({
  lightingSettings,
  environmentSettings,
  viewerSettings,
  onLightingChange,
  onEnvironmentChange,
  onViewerChange,
}: EditorLightingPanelProps) {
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

      // Azimuth: 0° bottom (+Z front), 90° right (+X), 180° top (-Z back), 270° left (-X)
      let azDeg = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
      if (azDeg < 0) azDeg += 360;

      // Distance from center controls elevation: center = 90° overhead, outer rim = 5° horizon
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

  // Compute dial handle coordinates for SVG 160x160 (center 80,80, radius 64)
  const azRad = (lightingSettings.keyAzimuth * Math.PI) / 180;
  const elRatio = (90 - lightingSettings.keyElevation) / 85;
  const handleR = Math.max(0, Math.min(1, elRatio)) * 62;
  const handleX = 80 + Math.sin(azRad) * handleR;
  const handleY = 80 + Math.cos(azRad) * handleR;

  return (
    <div className="space-y-6 text-xs text-slate-800">
      {/* 1. Key Light + Interactive Circular Azimuth/Elevation Dial */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-slate-950">
            <Sun className="h-4 w-4 text-violet-600" />
            <span>Luz principal (Key Light)</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onLightingChange({
                  ...lightingSettings,
                  keyEnabled: !lightingSettings.keyEnabled,
                })
              }
              className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer ${
                lightingSettings.keyEnabled
                  ? 'border-violet-600 bg-violet-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              {lightingSettings.keyEnabled ? 'Activa' : 'Apagada'}
            </button>
            <button
              type="button"
              onClick={() => onLightingChange(DEFAULT_LIGHTING_SETTINGS)}
              className="p-1 text-slate-500 hover:text-slate-950 rounded hover:bg-slate-100 cursor-pointer"
              title="Restablecer iluminación"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Circular Light Direction Control */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col items-center gap-2.5">
          <div className="flex w-full items-center justify-between text-[11px] text-slate-500">
            <span>Control direccional 360°</span>
            <span className="font-mono-tabular text-slate-800">
              Az {lightingSettings.keyAzimuth}° · El {lightingSettings.keyElevation}°
            </span>
          </div>

          <svg
            ref={dialRef}
            width="160"
            height="160"
            viewBox="0 0 160 160"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="touch-none select-none cursor-crosshair"
            role="slider"
            aria-label="Dirección de la luz principal"
            aria-valuetext={`Azimut ${lightingSettings.keyAzimuth} grados, elevación ${lightingSettings.keyElevation} grados`}
          >
            <circle cx="80" cy="80" r="66" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.5" />
            <circle
              cx="80"
              cy="80"
              r="42"
              fill="none"
              stroke="#e2e8f0"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <circle
              cx="80"
              cy="80"
              r="20"
              fill="none"
              stroke="#ede9fe"
              strokeWidth="1"
            />
            <line x1="80" y1="14" x2="80" y2="146" stroke="#f1f5f9" strokeWidth="1" />
            <line x1="14" y1="80" x2="146" y2="80" stroke="#f1f5f9" strokeWidth="1" />

            {/* Cardinal orientation hints */}
            <text x="80" y="10" textAnchor="middle" fontSize="8" fill="#94a3b8">
              ATRÁS
            </text>
            <text x="80" y="157" textAnchor="middle" fontSize="8" fill="#64748b">
              FRENTE
            </text>

            {/* Light vector ray */}
            <line
              x1="80"
              y1="80"
              x2={handleX}
              y2={handleY}
              stroke="#7c3aed"
              strokeWidth="2"
              strokeOpacity={lightingSettings.keyEnabled ? 0.7 : 0.25}
            />

            {/* Center 3D object marker */}
            <circle cx="80" cy="80" r="5" fill="#0f172a" />

            {/* Draggable light source handle */}
            <circle
              cx={handleX}
              cy={handleY}
              r="9"
              fill={lightingSettings.keyColor}
              stroke="#6d28d9"
              strokeWidth="2.5"
            />
          </svg>

          {/* Precision Azimuth & Elevation Sliders */}
          <div className="w-full space-y-2 pt-1">
            <div className="flex items-center gap-2">
              <span className="w-16 text-[11px] text-slate-600">Azimut</span>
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
                className="flex-1 accent-violet-600 cursor-pointer"
              />
              <span className="w-9 text-right font-mono-tabular text-[11px]">
                {lightingSettings.keyAzimuth}°
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="w-16 text-[11px] text-slate-600">Elevación</span>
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
                className="flex-1 accent-violet-600 cursor-pointer"
              />
              <span className="w-9 text-right font-mono-tabular text-[11px]">
                {lightingSettings.keyElevation}°
              </span>
            </div>
          </div>
        </div>

        {/* Key Light Intensity, Color & Shadow Toggle */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="w-16 text-[11px] text-slate-600">Intensidad</span>
            <input
              type="range"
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
              className="flex-1 accent-violet-600 cursor-pointer"
            />
            <span className="w-9 text-right font-mono-tabular text-[11px] font-semibold">
              {lightingSettings.keyIntensity.toFixed(2)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-600">Color de luz</span>
            <div className="flex items-center gap-1.5">
              {LIGHT_TEMPERATURE_PRESETS.map((p) => (
                <button
                  key={p.hex}
                  type="button"
                  onClick={() => onLightingChange({ ...lightingSettings, keyColor: p.hex })}
                  className={`px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer ${
                    lightingSettings.keyColor.toLowerCase() === p.hex
                      ? 'border-violet-600 bg-violet-50 text-violet-900'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <input
                type="color"
                value={lightingSettings.keyColor}
                onChange={(e) =>
                  onLightingChange({ ...lightingSettings, keyColor: e.target.value })
                }
                className="h-5 w-6 cursor-pointer rounded border border-slate-200 p-0"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={lightingSettings.keyCastShadows}
              onChange={(e) =>
                onLightingChange({ ...lightingSettings, keyCastShadows: e.target.checked })
              }
              className="accent-violet-600 rounded"
            />
            Proyectar sombras desde la luz principal
          </label>
        </div>
      </section>

      {/* 2. Fill Light */}
      <section className="space-y-2.5 border-t border-slate-200 pt-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-slate-950">
            <SunDim className="h-4 w-4 text-slate-600" />
            <span>Luz de relleno (Fill Light)</span>
          </div>
          <button
            type="button"
            onClick={() =>
              onLightingChange({
                ...lightingSettings,
                fillEnabled: !lightingSettings.fillEnabled,
              })
            }
            className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer ${
              lightingSettings.fillEnabled
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            {lightingSettings.fillEnabled ? 'Activa' : 'Apagada'}
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="w-16 text-[11px] text-slate-600">Intensidad</span>
            <input
              type="range"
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
              className="flex-1 accent-violet-600 cursor-pointer"
            />
            <span className="w-9 text-right font-mono-tabular text-[11px] font-semibold">
              {lightingSettings.fillIntensity.toFixed(2)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-600">Tinte de relleno</span>
            <input
              type="color"
              value={lightingSettings.fillColor}
              onChange={(e) =>
                onLightingChange({ ...lightingSettings, fillColor: e.target.value })
              }
              className="h-5 w-8 cursor-pointer rounded border border-slate-200 p-0"
            />
          </div>
        </div>
      </section>

      {/* 3. Entorno & Reflejos (Environment IBL + Rotation) */}
      <section className="space-y-3 border-t border-slate-200 pt-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-slate-950">
            <Sparkles className="h-4 w-4 text-violet-600" />
            <span>Entorno y reflejos</span>
          </div>
          <button
            type="button"
            onClick={() => onEnvironmentChange(DEFAULT_ENVIRONMENT_SETTINGS)}
            className="text-[11px] text-slate-500 hover:text-slate-950 cursor-pointer"
          >
            Restablecer
          </button>
        </div>

        <div className="space-y-1.5">
          {ENVIRONMENT_PRESETS.map((env) => (
            <button
              key={env.id}
              type="button"
              onClick={() =>
                onEnvironmentChange({ ...environmentSettings, preset: env.id })
              }
              className={`w-full rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                environmentSettings.preset === env.id
                  ? 'border-violet-600 bg-violet-50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-semibold text-slate-950">{env.label}</div>
              <div className="text-[11px] text-slate-500">{env.desc}</div>
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-center gap-2">
            <span className="w-20 text-[11px] text-slate-600">Intensidad</span>
            <input
              type="range"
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
              className="flex-1 accent-violet-600 cursor-pointer"
            />
            <span className="w-9 text-right font-mono-tabular text-[11px]">
              {environmentSettings.intensity.toFixed(2)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-20 text-[11px] text-slate-600">Rotación env</span>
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
              className="flex-1 accent-violet-600 cursor-pointer"
            />
            <span className="w-9 text-right font-mono-tabular text-[11px]">
              {environmentSettings.rotationDeg}°
            </span>
          </div>
        </div>
      </section>

      {/* 4. Sombras y Exposición ACES */}
      <section className="space-y-2.5 border-t border-slate-200 pt-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-950">
            Sombras y exposición
          </h2>
          <button
            type="button"
            onClick={() =>
              onViewerChange({
                ...viewerSettings,
                shadowsEnabled: !viewerSettings.shadowsEnabled,
              })
            }
            className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer ${
              viewerSettings.shadowsEnabled
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            {viewerSettings.shadowsEnabled ? 'Sombras ON' : 'Sombras OFF'}
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-center gap-2">
            <span className="w-24 text-[11px] text-slate-600">Intensidad suelo</span>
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
              className="flex-1 accent-violet-600 cursor-pointer"
            />
            <span className="w-9 text-right font-mono-tabular text-[11px]">
              {Math.round(viewerSettings.shadowIntensity * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-24 text-[11px] text-slate-600">Suavizado</span>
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
              className="flex-1 accent-violet-600 cursor-pointer"
            />
            <span className="w-9 text-right font-mono-tabular text-[11px]">
              {viewerSettings.shadowSoftness.toFixed(1)}
            </span>
          </div>

          <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
            <span className="w-24 text-[11px] font-medium text-slate-700">Exposición</span>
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
              className="flex-1 accent-violet-600 cursor-pointer"
            />
            <span className="w-9 text-right font-mono-tabular text-[11px] font-semibold">
              {viewerSettings.exposure.toFixed(2)}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
