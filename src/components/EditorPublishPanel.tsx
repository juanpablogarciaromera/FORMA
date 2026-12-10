import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  FileEdit,
  FileText,
  Globe,
  Lock,
  Rocket,
} from 'lucide-react';
import type { PublicationStatus } from '../types/model3d';
import ShareProjectSection from './ShareProjectSection';
import { AdvancedAccordion, InfoTooltip } from './ui/InspectorPrimitives';

interface EditorPublishPanelProps {
  title: string;
  category: string;
  authorName: string;
  description: string;
  documentation: string;
  isPublic: boolean;
  publishedIsPublic: boolean;
  shareId: string | null;
  publicationStatus: PublicationStatus;
  publishedVersion: number;
  justPublished: boolean;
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
  onDismissJustPublished?: () => void;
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
  publishedIsPublic,
  shareId,
  publicationStatus,
  publishedVersion,
  justPublished,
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
  onDismissJustPublished,
  onSignIn,
  onPublish,
  onOpenVisitorPreview,
  onOpenLiveVisitorRoute,
}: EditorPublishPanelProps) {

  const statusDisplay = (() => {
    switch (publicationStatus) {
      case 'published':
        return {
          icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />,
          label: `Publicado · v${publishedVersion}`,
          detail: 'Los visitantes ven exactamente esta versión.',
          tone: 'border-emerald-200 bg-emerald-50/70 text-emerald-950',
        };
      case 'pending_changes':
        return {
          icon: <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />,
          label: 'Cambios sin publicar',
          detail: 'El enlace público muestra la versión anterior hasta actualizar.',
          tone: 'border-amber-200 bg-amber-50/70 text-amber-950',
        };
      case 'publish_error':
        return {
          icon: <AlertCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />,
          label: 'Error al publicar',
          detail: publishError || 'No se pudo publicar la actualización.',
          tone: 'border-rose-200 bg-rose-50 text-rose-900',
        };
      default:
        return {
          icon: <FileEdit className="h-3.5 w-3.5 text-slate-600 shrink-0" />,
          label: 'Borrador privado',
          detail: 'Todavía no existe un enlace público activo.',
          tone: 'border-slate-200 bg-[#FAF9F6] text-slate-900',
        };
    }
  })();

  return (
    <div className="space-y-4 text-xs text-slate-800">
      {/* Compact Visual Status Bar */}
      <div
        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${statusDisplay.tone}`}
      >
        <div className="flex items-center gap-2 font-medium min-w-0">
          {statusDisplay.icon}
          <span className="truncate">{statusDisplay.label}</span>
        </div>
        <InfoTooltip text={statusDisplay.detail} />
      </div>

      {/* Project Metadata */}
      <section className="space-y-2.5">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
          Ficha de presentación
        </h2>

        <div>
          <label htmlFor="pub-title" className="block text-[11px] font-medium text-slate-700 mb-1">
            Título
          </label>
          <input
            id="pub-title"
            type="text"
            maxLength={120}
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Nombre del proyecto"
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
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
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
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
              Autor
            </label>
            <input
              id="pub-author"
              type="text"
              maxLength={120}
              value={authorName}
              onChange={(e) => onAuthorChange(e.target.value)}
              placeholder="Tu nombre"
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>
        </div>

        <div>
          <label htmlFor="pub-desc" className="block text-[11px] font-medium text-slate-700 mb-1">
            Descripción
          </label>
          <textarea
            id="pub-desc"
            rows={2}
            maxLength={500}
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            placeholder="Concepto o materiales principales..."
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
          />
        </div>

        <AdvancedAccordion
          title="Notas de presentación"
          summary={documentation.trim() ? 'Con notas' : 'Opcional'}
          icon={<FileText className="h-3.5 w-3.5" />}
        >
          <textarea
            id="pub-notes"
            rows={3}
            maxLength={4000}
            value={documentation}
            onChange={(e) => onDocumentationChange(e.target.value)}
            placeholder="Notas generales visibles junto a las carpetas..."
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
          />
        </AdvancedAccordion>

        {/* Visibility */}
        <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-[#FAF9F6] px-3 py-2.5">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            {isPublic ? (
              <Globe className="h-4 w-4 text-violet-600 shrink-0" />
            ) : (
              <Lock className="h-4 w-4 text-slate-500 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-medium text-slate-900">
                {isPublic ? 'Enlace público' : 'Solo privado'}
              </div>
              <div className="font-mono-tabular text-[10px] text-slate-500 truncate">
                {nonEmptyFoldersCount} carpeta(s) · {totalItemsCount} archivo(s)
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onIsPublicChange(!isPublic)}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium shrink-0 whitespace-nowrap cursor-pointer transition-colors ${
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
      <section className="space-y-2 border-t border-slate-200/80 pt-3.5">
        <button
          type="button"
          disabled={!hasLoadedModel}
          onClick={onOpenVisitorPreview}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Eye className="h-3.5 w-3.5 text-violet-600" />
          Vista previa visitante
        </button>

        {isAuthenticated ? (
          <button
            type="button"
            disabled={!hasLoadedModel || isPublishing}
            onClick={() => void onPublish()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-violet-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Rocket className="h-3.5 w-3.5" />
            {isPublishing
              ? 'Publicando...'
              : publishedVersion > 0
                ? 'Actualizar publicación'
                : 'Publicar proyecto'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="w-full rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            Iniciar sesión con Google
          </button>
        )}

        {publishError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {publishError}
          </div>
        )}
      </section>

      {/* SHARE PROJECT: Public Link + QR Generator & Export */}
      <ShareProjectSection
        title={title}
        shareId={shareId}
        publishedVersion={publishedVersion}
        isPublic={isPublic}
        publishedIsPublic={publishedIsPublic}
        publicationStatus={publicationStatus}
        justPublished={justPublished}
        onDismissJustPublished={onDismissJustPublished}
        onOpenLiveVisitorRoute={onOpenLiveVisitorRoute}
      />
    </div>
  );
}
