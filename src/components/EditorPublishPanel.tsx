import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileEdit,
  Globe,
  Lock,
  Rocket,
} from 'lucide-react';
import type { PublicationStatus } from '../types/model3d';

interface EditorPublishPanelProps {
  title: string;
  category: string;
  authorName: string;
  description: string;
  documentation: string;
  isPublic: boolean;
  shareId: string | null;
  publicationStatus: PublicationStatus;
  publishedVersion: number;
  hasLoadedModel: boolean;
  isAuthenticated: boolean;
  isPublishing: boolean;
  publishError: string | null;
  nonEmptyFoldersCount: number;
  totalItemsCount: number;
  onTitleChange: (val: string) => void;
  onCategoryChange: (val: string) => void;
  onAuthorChange: (val: string) => void;
  onDescriptionChange: (val: string) => void;
  onDocumentationChange: (val: string) => void;
  onIsPublicChange: (val: boolean) => void;
  onSignIn: () => Promise<void>;
  onPublish: () => Promise<void>;
  onOpenVisitorPreview: () => void;
  onOpenLiveVisitorRoute: (shareId: string) => void;
}

const CATEGORIES = [
  'Arquitectura',
  'Diseño Industrial',
  'Ingeniería Mecánica',
  'Producto',
  'Arte 3D / Escultura',
  'Proyecto Académico',
  'Otro',
] as const;

export default function EditorPublishPanel({
  title,
  category,
  authorName,
  description,
  documentation,
  isPublic,
  shareId,
  publicationStatus,
  publishedVersion,
  hasLoadedModel,
  isAuthenticated,
  isPublishing,
  publishError,
  nonEmptyFoldersCount,
  totalItemsCount,
  onTitleChange,
  onCategoryChange,
  onAuthorChange,
  onDescriptionChange,
  onDocumentationChange,
  onIsPublicChange,
  onSignIn,
  onPublish,
  onOpenVisitorPreview,
  onOpenLiveVisitorRoute,
}: EditorPublishPanelProps) {
  const [copied, setCopied] = useState(false);

  const shareUrl =
    shareId && publishedVersion > 0
      ? `${window.location.origin}/p/${shareId}`
      : null;

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const statusDisplay = (() => {
    switch (publicationStatus) {
      case 'published':
        return {
          icon: <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />,
          label: `Publicado · Versión ${publishedVersion}`,
          detail: 'Los visitantes ven exactamente esta configuración.',
          tone: 'border-emerald-200 bg-emerald-50/70 text-emerald-950',
        };
      case 'pending_changes':
        return {
          icon: <Clock className="h-4 w-4 text-amber-600 shrink-0" />,
          label: 'Cambios pendientes por publicar',
          detail:
            'El enlace público sigue mostrando la versión anterior hasta actualizar.',
          tone: 'border-amber-200 bg-amber-50/70 text-amber-950',
        };
      case 'publish_error':
        return {
          icon: <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />,
          label: 'Error al publicar',
          detail: publishError || 'No se pudo publicar la actualización.',
          tone: 'border-red-200 bg-red-50 text-red-900',
        };
      default:
        return {
          icon: <FileEdit className="h-4 w-4 text-slate-600 shrink-0" />,
          label: 'Borrador privado',
          detail: 'Aún no hay una versión publicada para visitantes.',
          tone: 'border-slate-200 bg-slate-50 text-slate-900',
        };
    }
  })();

  return (
    <div className="space-y-5 text-xs text-slate-800">
      {/* Status Summary */}
      <div className={`rounded-xl border p-3 ${statusDisplay.tone}`}>
        <div className="flex items-center gap-2 font-semibold">
          {statusDisplay.icon}
          <span>{statusDisplay.label}</span>
        </div>
        <p className="mt-1 text-[11px] opacity-85 leading-relaxed">{statusDisplay.detail}</p>
      </div>

      {/* Project Metadata Form */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-semibold text-slate-950">
          Información de presentación
        </h2>

        <div>
          <label htmlFor="pub-title" className="block text-[11px] font-medium text-slate-700 mb-1">
            Título del proyecto
          </label>
          <input
            id="pub-title"
            type="text"
            maxLength={120}
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Ej. Pabellón Modular Madera-Acero"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="pub-category"
              className="block text-[11px] font-medium text-slate-700 mb-1"
            >
              Categoría
            </label>
            <select
              id="pub-category"
              value={category}
              onChange={(e) => onCategoryChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
            >
              <option value="">Seleccionar...</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pub-author" className="block text-[11px] font-medium text-slate-700 mb-1">
              Autor / Estudiante
            </label>
            <input
              id="pub-author"
              type="text"
              maxLength={120}
              value={authorName}
              onChange={(e) => onAuthorChange(e.target.value)}
              placeholder="Tu nombre"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>
        </div>

        <div>
          <label htmlFor="pub-desc" className="block text-[11px] font-medium text-slate-700 mb-1">
            Descripción breve
          </label>
          <textarea
            id="pub-desc"
            rows={2}
            maxLength={500}
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            placeholder="Concepto principal, contexto de entrega o materiales destacados"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
          />
        </div>

        <div>
          <label htmlFor="pub-notes" className="block text-[11px] font-medium text-slate-700 mb-1">
            Notas generales de presentación (opcional)
          </label>
          <textarea
            id="pub-notes"
            rows={2}
            maxLength={4000}
            value={documentation}
            onChange={(e) => onDocumentationChange(e.target.value)}
            placeholder="Texto introductorio general visible junto a las carpetas del proyecto"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
          />
        </div>

        {/* Visibility */}
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            {isPublic ? (
              <Globe className="h-4 w-4 text-violet-600 shrink-0" />
            ) : (
              <Lock className="h-4 w-4 text-slate-500 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-medium text-slate-900">
                {isPublic ? 'Acceso público por enlace' : 'Presentación pausada (privada)'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {nonEmptyFoldersCount} carpeta(s) publicables · {totalItemsCount} archivo(s)
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onIsPublicChange(!isPublic)}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium shrink-0 cursor-pointer ${
              isPublic
                ? 'border-violet-600 bg-violet-600 text-white'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            {isPublic ? 'Público' : 'Privado'}
          </button>
        </div>
      </section>

      {/* Actions: Live Visitor Preview & Publish Snapshot */}
      <section className="space-y-2.5 border-t border-slate-200 pt-4">
        <button
          type="button"
          disabled={!hasLoadedModel}
          onClick={onOpenVisitorPreview}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Eye className="h-4 w-4 text-violet-600" />
          Vista previa visitante
        </button>

        {isAuthenticated ? (
          <button
            type="button"
            disabled={!hasLoadedModel || isPublishing}
            onClick={() => void onPublish()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-xs font-semibold tracking-wide text-white shadow-sm hover:bg-violet-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Rocket className="h-4 w-4" />
            {isPublishing ? 'PUBLICANDO ACTUALIZACIÓN...' : 'GUARDAR Y ACTUALIZAR ENLACE'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="w-full rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            Iniciar sesión con Google para publicar
          </button>
        )}

        {publishError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {publishError}
          </div>
        )}
      </section>

      {/* Permanent Public Share Link Card */}
      {shareUrl && shareId && (
        <section className="rounded-xl border border-violet-200 bg-violet-50/60 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-violet-950">Enlace público permanente</span>
            <span className="font-mono-tabular text-[10px] text-violet-700">
              Siempre actualizado al publicar
            </span>
          </div>
          <div className="rounded-lg border border-violet-200 bg-white px-2.5 py-1.5 font-mono-tabular text-[11px] text-slate-800 truncate">
            {shareUrl}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-[11px] font-medium text-violet-950 hover:bg-violet-50 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copiar enlace
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onOpenLiveVisitorRoute(shareId)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir visitante
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
