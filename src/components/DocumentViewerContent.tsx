import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatBytes } from '../lib/modelLoader';
import type { FolderItem } from '../types/model3d';

interface DocumentViewerContentProps {
  item: FolderItem;
  siblingImages?: FolderItem[];
  onSelectSibling?: (item: FolderItem) => void;
}

const ITEM_TYPE_LABEL: Record<FolderItem['type'], string> = {
  pdf: 'Documento PDF',
  image: 'Imagen',
  render: 'Render',
  photo: 'Fotografía',
  text: 'Texto explicativo',
};

export default function DocumentViewerContent({
  item,
  siblingImages = [],
  onSelectSibling,
}: DocumentViewerContentProps) {
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);

  const isVisualMedia =
    item.type === 'image' || item.type === 'render' || item.type === 'photo';
  const currentImgIndex = isVisualMedia
    ? siblingImages.findIndex((s) => s.id === item.id)
    : -1;
  const hasPrev = isVisualMedia && currentImgIndex > 0;
  const hasNext =
    isVisualMedia && currentImgIndex >= 0 && currentImgIndex < siblingImages.length - 1;

  return (
    <div
      className={`flex flex-col bg-white ${
        expanded ? 'fixed inset-4 z-50 rounded-2xl border border-slate-200 shadow-2xl' : 'h-full'
      }`}
    >
      {/* Document Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0">
          <div className="text-xs font-mono-tabular text-violet-700">
            {ITEM_TYPE_LABEL[item.type]}
            {item.sizeBytes > 0 && item.type !== 'text' && (
              <span className="text-slate-400"> · {formatBytes(item.sizeBytes)}</span>
            )}
          </div>
          <h3 className="text-sm font-semibold text-slate-950 truncate">
            {item.title || item.name}
          </h3>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(item.type === 'pdf' || isVisualMedia) && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="p-1.5 text-slate-600 hover:text-slate-950 rounded-md hover:bg-slate-100 cursor-pointer"
                title="Alejar"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="w-11 text-center text-xs font-mono-tabular text-slate-600">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                className="p-1.5 text-slate-600 hover:text-slate-950 rounded-md hover:bg-slate-100 cursor-pointer"
                title="Acercar"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </>
          )}

          {item.downloadUrl && (
            <>
              <a
                href={item.downloadUrl}
                target="_blank"
                rel="noreferrer"
                className="p-1.5 text-slate-600 hover:text-slate-950 rounded-md hover:bg-slate-100"
                title="Abrir en nueva pestaña"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
              {item.allowDownload && (
                <a
                  href={item.downloadUrl}
                  download={item.name}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar
                </a>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1.5 text-slate-600 hover:text-slate-950 rounded-md hover:bg-slate-100 cursor-pointer"
            title={expanded ? 'Restaurar tamaño' : 'Ampliar vista'}
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Document Body */}
      <div className="relative flex-1 min-h-0 overflow-auto bg-slate-50/70">
        {item.type === 'text' && (
          <div className="mx-auto max-w-2xl p-5 sm:p-6">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
                <FileText className="h-3.5 w-3.5 text-violet-600" />
                <span>Documentación escrita</span>
              </div>
              <h4 className="font-display text-lg font-semibold text-slate-950">
                {item.title || item.name}
              </h4>
              <div className="mt-3 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {item.content || 'Sin contenido adicional.'}
              </div>
            </div>
          </div>
        )}

        {item.type === 'pdf' && item.downloadUrl && (
          <div className="flex h-full min-h-[380px] flex-col">
            <div className="flex-1 overflow-auto p-3 flex justify-center">
              <div
                style={{
                  width: `${Math.round(zoom * 100)}%`,
                  minWidth: '100%',
                  height: '100%',
                }}
              >
                <iframe
                  title={item.title || item.name}
                  src={`${item.downloadUrl}#toolbar=1&view=FitH`}
                  className="h-full min-h-[420px] w-full rounded-lg border border-slate-200 bg-white"
                />
              </div>
            </div>
          </div>
        )}

        {isVisualMedia && item.downloadUrl && (
          <div className="relative flex h-full min-h-[320px] flex-col items-center justify-center p-4 overflow-auto">
            <img
              src={item.downloadUrl}
              alt={item.title || item.name}
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'center center',
              }}
              className="max-h-full max-w-full rounded-lg border border-slate-200 bg-white object-contain shadow-xs transition-transform duration-150"
            />

            {siblingImages.length > 1 && onSelectSibling && (
              <div className="mt-4 flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-xs text-xs">
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={() => hasPrev && onSelectSibling(siblingImages[currentImgIndex - 1])}
                  className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Anterior
                </button>
                <span className="font-mono-tabular text-slate-500">
                  {currentImgIndex + 1} / {siblingImages.length}
                </span>
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={() => hasNext && onSelectSibling(siblingImages[currentImgIndex + 1])}
                  className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 disabled:opacity-35 cursor-pointer"
                >
                  Siguiente
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
