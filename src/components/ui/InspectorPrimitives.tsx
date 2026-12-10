import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronDown,
  Image as ImageIcon,
  Info,
  Layers,
  Palette,
  SlidersHorizontal,
} from 'lucide-react';
import {
  hexToRgb,
  normalizeHexColor,
  parseRgbChannel,
  rgbToHex,
  type FloorColorPreset,
} from '../../lib/floorMaterials';

/**
 * Subtle contextual (i) tooltip — replaces verbose descriptive paragraphs
 * throughout the inspector without cluttering the visual-first workspace.
 */
export function InfoTooltip({
  text,
  align = 'right',
}: {
  text: string;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center shrink-0"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={text}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 transition-colors duration-150 cursor-pointer"
      >
        <Info className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none absolute top-full z-40 mt-1.5 w-56 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-2 text-[11px] font-normal leading-snug text-slate-100 shadow-lg ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {text}
        </div>
      )}
    </div>
  );
}

/**
 * Progressive-disclosure container for secondary/technical properties
 * ("Propiedades avanzadas", "Posición y bordes", etc.).
 */
export function AdvancedAccordion({
  title,
  summary,
  icon,
  defaultOpen = false,
  children,
}: {
  title: string;
  summary?: string;
  icon?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-xl border border-slate-200/80 bg-[#FAF9F6] overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-100/70 transition-colors duration-150 cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="text-slate-500 shrink-0">
            {icon ?? <SlidersHorizontal className="h-3.5 w-3.5" />}
          </span>
          <span className="text-xs font-medium text-slate-800 truncate">{title}</span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {!open && summary && (
            <span className="font-mono-tabular text-[10px] text-slate-500 max-w-[115px] truncate">
              {summary}
            </span>
          )}
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${
              open ? 'rotate-180 text-violet-600' : ''
            }`}
          />
        </span>
      </button>
      {open && (
        <div className="border-t border-slate-200/70 bg-white px-3 py-3 space-y-3 forma-reveal">
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * Visual 3-mode surface selector ("Color" / "Materiales" / "Mi imagen").
 */
export type SurfaceVisualMode = 'solid' | 'material' | 'custom';

export function SurfaceModeSelector({
  mode,
  onChange,
}: {
  mode: SurfaceVisualMode;
  onChange: (next: SurfaceVisualMode) => void;
}) {
  const options: Array<{ id: SurfaceVisualMode; label: string; icon: ReactNode }> = [
    { id: 'solid', label: 'Color', icon: <Palette className="h-3.5 w-3.5" /> },
    { id: 'material', label: 'Materiales', icon: <Layers className="h-3.5 w-3.5" /> },
    { id: 'custom', label: 'Mi imagen', icon: <ImageIcon className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Modo de superficie">
      {options.map((opt) => {
        const active = mode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.id)}
            className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-medium whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer ${
              active
                ? 'border-violet-600 bg-violet-50 text-violet-950 shadow-xs'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <span className={active ? 'text-violet-600' : 'text-slate-400'}>{opt.icon}</span>
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Visual-first circular swatch selector with active HEX readout and secondary
 * "Personalizar" toggle hiding technical HEX/RGB inputs until needed.
 */
export function ColorSwatchSelector({
  color,
  presets,
  onColorChange,
  labelPrefix = 'Color',
  idPrefix = 'color',
}: {
  color: string;
  presets: readonly FloorColorPreset[];
  onColorChange: (nextHex: string) => void;
  labelPrefix?: string;
  idPrefix?: string;
}) {
  const normalizedColor = normalizeHexColor(color) ?? '#e5e7eb';
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState(normalizedColor);
  const [hexError, setHexError] = useState(false);
  const rgb = hexToRgb(normalizedColor) ?? { r: 229, g: 231, b: 235 };
  const [rDraft, setRDraft] = useState(String(rgb.r));
  const [gDraft, setGDraft] = useState(String(rgb.g));
  const [bDraft, setBDraft] = useState(String(rgb.b));

  useEffect(() => {
    const norm = normalizeHexColor(color);
    if (norm) {
      setHexDraft(norm);
      setHexError(false);
      const channels = hexToRgb(norm);
      if (channels) {
        setRDraft(String(channels.r));
        setGDraft(String(channels.g));
        setBDraft(String(channels.b));
      }
    }
  }, [color]);

  const handleRgbChange = (channel: 'r' | 'g' | 'b', raw: string) => {
    const cleaned = raw.replace(/\D/g, '').slice(0, 3);
    if (channel === 'r') setRDraft(cleaned);
    if (channel === 'g') setGDraft(cleaned);
    if (channel === 'b') setBDraft(cleaned);
    const parsed = parseRgbChannel(cleaned);
    if (parsed !== null) {
      onColorChange(
        rgbToHex(
          channel === 'r' ? parsed : rgb.r,
          channel === 'g' ? parsed : rgb.g,
          channel === 'b' ? parsed : rgb.b,
        ),
      );
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Header row with current swatch + HEX pill + secondary Personalizar toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-5 w-5 rounded-full border border-slate-300 shadow-2xs shrink-0"
            style={{ backgroundColor: normalizedColor }}
            aria-hidden="true"
          />
          <span className="text-xs font-medium text-slate-700 truncate">{labelPrefix}</span>
          <span className="font-mono-tabular text-[11px] text-slate-500 uppercase">
            {normalizedColor}
          </span>
        </div>
        <button
          type="button"
          aria-expanded={customizeOpen}
          onClick={() => setCustomizeOpen((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
            customizeOpen
              ? 'border-violet-600 bg-violet-50 text-violet-900'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <SlidersHorizontal className="h-3 w-3" />
          Personalizar
        </button>
      </div>

      {/* Circular Swatches Grid */}
      <div className="grid grid-cols-6 gap-2 pt-0.5">
        {presets.map((sw) => {
          const selected = normalizedColor.toLowerCase() === sw.hex.toLowerCase();
          return (
            <button
              key={sw.id}
              type="button"
              onClick={() => onColorChange(sw.hex)}
              title={sw.label}
              aria-label={`${labelPrefix}: ${sw.label}`}
              aria-pressed={selected}
              className={`group relative mx-auto h-7 w-7 rounded-full border transition-transform duration-150 cursor-pointer ${
                selected
                  ? 'scale-110 border-white ring-2 ring-violet-600 shadow-xs'
                  : 'border-slate-300/90 hover:scale-105 hover:border-slate-500'
              }`}
              style={{ backgroundColor: sw.hex }}
            >
              {selected && (
                <Check
                  className={`mx-auto h-3.5 w-3.5 ${
                    ['#ffffff', '#faf6f0', '#e5e7eb', '#e6dccf', '#dfd0b8'].includes(
                      sw.hex.toLowerCase(),
                    )
                      ? 'text-slate-900'
                      : 'text-white'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Secondary Custom HEX / RGB Drawer */}
      {customizeOpen && (
        <div className="rounded-xl border border-slate-200 bg-[#FAF9F6] p-2.5 space-y-2 forma-reveal">
          <div className="flex items-center gap-2">
            <label
              className="relative h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-slate-300 cursor-pointer"
              title="Selector visual"
            >
              <input
                type="color"
                aria-label={`Selector de color ${labelPrefix}`}
                value={normalizedColor}
                onChange={(e) => onColorChange(e.target.value)}
                className="absolute -inset-2 h-12 w-12 cursor-pointer border-0 bg-transparent"
              />
            </label>
            <div className="flex-1 min-w-0">
              <label htmlFor={`${idPrefix}-hex-input`} className="sr-only">
                Código HEX
              </label>
              <input
                id={`${idPrefix}-hex-input`}
                type="text"
                value={hexDraft}
                maxLength={7}
                onChange={(e) => {
                  const val = e.target.value;
                  setHexDraft(val);
                  const norm = normalizeHexColor(val);
                  if (norm) {
                    setHexError(false);
                    onColorChange(norm);
                  } else {
                    setHexError(true);
                  }
                }}
                onBlur={() => {
                  const norm = normalizeHexColor(hexDraft);
                  if (!norm) {
                    setHexDraft(normalizedColor);
                    setHexError(false);
                  }
                }}
                placeholder="#e5e7eb"
                className={`w-full rounded-md border bg-white px-2 py-1 font-mono-tabular text-[11px] focus:outline-none focus:ring-2 ${
                  hexError
                    ? 'border-rose-400 focus:ring-rose-500'
                    : 'border-slate-200 focus:ring-violet-600'
                }`}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { key: 'r', label: 'R', value: rDraft },
                { key: 'g', label: 'G', value: gDraft },
                { key: 'b', label: 'B', value: bDraft },
              ] as const
            ).map((ch) => (
              <label key={ch.key} className="block space-y-0.5">
                <span className="block text-[10px] font-medium text-slate-500">{ch.label}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={`${labelPrefix} ${ch.label}`}
                  value={ch.value}
                  onChange={(e) => handleRgbChange(ch.key, e.target.value)}
                  onBlur={() => {
                    setRDraft(String(rgb.r));
                    setGDraft(String(rgb.g));
                    setBDraft(String(rgb.b));
                  }}
                  className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono-tabular text-[11px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
