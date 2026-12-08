import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Copy,
  FileImage,
  FileText,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Link2,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
} from 'lucide-react';
import type * as THREE from 'three';
import { formatBytes } from '../lib/modelLoader';
import { isHexColorDark, resolveBackgroundHex } from '../lib/studioLighting';
import type {
  CameraSettings,
  EnvironmentSettings,
  FloorSettings,
  FolderIconId,
  FolderItem,
  LightingSettings,
  LoadedModelStats,
  ModelFormat,
  ModelTransformSettings,
  PlatformSettings,
  ProjectFolder,
  SceneBackdropSettings,
  SourceUnit,
  ViewerSettings,
  WallSettings,
} from '../types/model3d';
import DocumentViewerContent from './DocumentViewerContent';
import FormaViewport3D, { type FormaViewportHandle } from './FormaViewport3D';

export interface VisitorGalleryShellProps {
  title: string;
  category?: string;
  authorName?: string;
  description?: string;
  documentation?: string;
  format: ModelFormat;
  fileSizeBytes?: number;
  stats: LoadedModelStats | null;
  modelObject: THREE.Group | null;
  animations?: THREE.AnimationClip[];
  sourceUnit: SourceUnit;
  scaleFactor: number;
  transformSettings: ModelTransformSettings;
  viewerSettings: ViewerSettings;
  cameraSettings: CameraSettings;
  lightingSettings: LightingSettings;
  environmentSettings: EnvironmentSettings;
  floorSettings?: FloorSettings;
  platformSettings?: PlatformSettings;
  wallSettings?: WallSettings;
  sceneBackdropSettings?: SceneBackdropSettings;
  folders: ProjectFolder[];
  items: FolderItem[];
  isLoading: boolean;
  loadingLabel?: string;
  loadingPercent?: number;
  errorMessage?: string | null;
  shareUrl?: string | null;
  onBackHome?: () => void;
  onOpenAnotherLink?: () => void;
}

const FOLDER_ICONS: Record<FolderIconId, typeof Folder> = {
  folder: Folder,
  layers: Layers,
  'file-text': FileText,
  image: ImageIcon,
  compass: Compass,
  book: BookOpen,
  sparkles: Sparkles,
};

const ITEM_TYPE_LABEL: Record<FolderItem['type'], string> = {
  pdf: 'PDF',
  image: 'Imagen',
  render: 'Render',
  photo: 'Foto',
  text: 'Texto',
};

export default function VisitorGalleryShell({
  title,
  category,
  authorName,
  description,
  documentation,
  format,
  fileSizeBytes = 0,
  stats,
  modelObject,
  animations = [],
  sourceUnit,
  scaleFactor,
  transformSettings,
  viewerSettings,
  cameraSettings,
  lightingSettings,
  environmentSettings,
  floorSettings,
  platformSettings,
  wallSettings,
  sceneBackdropSettings,
  folders,
  items,
  isLoading,
  loadingLabel,
  loadingPercent,
  errorMessage,
  shareUrl,
  onBackHome,
  onOpenAnotherLink,
}: VisitorGalleryShellProps) {
  const viewportRef = useRef<FormaViewportHandle | null>(null);

  const nonEmptyFolders = useMemo(() => {
    return folders
      .filter((f) => items.some((it) => it.folderId === f.id))
      .sort((a, b) => a.order - b.order);
  }, [folders, items]);

  const hasDocumentationContent = Boolean(
    nonEmptyFolders.length > 0 || description?.trim() || documentation?.trim(),
  );

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(hasDocumentationContent);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(
    nonEmptyFolders[0]?.id ?? null,
  );
  const [activeItem, setActiveItem] = useState<FolderItem | null>(null);
  const [techDetailsOpen, setTechDetailsOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const bgHex = resolveBackgroundHex(
    viewerSettings.backgroundPreset,
    viewerSettings.backgroundColor,
  );
  const hasPhotoBackdrop = Boolean(
    sceneBackdropSettings?.visible &&
      (sceneBackdropSettings.customImageUrl || sceneBackdropSettings.sceneId),
  );
  const isDarkCanvas = hasPhotoBackdrop ? false : isHexColorDark(bgHex);

  const effectiveSelectedFolderId = useMemo(() => {
    if (selectedFolderId && nonEmptyFolders.some((f) => f.id === selectedFolderId)) {
      return selectedFolderId;
    }
    return nonEmptyFolders[0]?.id ?? null;
  }, [nonEmptyFolders, selectedFolderId]);

  const activeFolder = useMemo(
    () => nonEmptyFolders.find((f) => f.id === effectiveSelectedFolderId) ?? null,
    [nonEmptyFolders, effectiveSelectedFolderId],
  );

  const folderItems = useMemo(() => {
    if (!effectiveSelectedFolderId) return [];
    return items
      .filter((it) => it.folderId === effectiveSelectedFolderId)
      .sort((a, b) => a.order - b.order);
  }, [items, effectiveSelectedFolderId]);

  const siblingVisualItems = useMemo(
    () =>
      folderItems.filter(
        (it) => it.type === 'image' || it.type === 'render' || it.type === 'photo',
      ),
    [folderItems],
  );

  const handleCopyShareUrl = async () => {
    const target = shareUrl || (typeof window !== 'undefined' ? window.location.href : '');
    if (!target) return;
    try {
      await navigator.clipboard.writeText(target);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#F3F4F6] text-slate-900">
      {/* Independent Visitor Gallery Header (Zero editor controls) */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 z-30">
        <div className="flex items-center gap-3 min-w-0">
          {onBackHome && (
            <>
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Inicio</span>
              </button>
              <span className="h-4 w-px bg-slate-200 shrink-0" aria-hidden="true" />
            </>
          )}
          <span className="font-display text-base font-bold tracking-tight text-slate-950 shrink-0">
            FORMA
          </span>
          <span className="text-slate-300 shrink-0">/</span>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
              {title || 'Proyecto 3D'}
            </div>
            {(authorName || category) && (
              <div className="hidden sm:block text-[11px] text-slate-500 truncate">
                {[authorName, category].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenAnotherLink && (
            <button
              type="button"
              onClick={onOpenAnotherLink}
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5" />
              Otro enlace
            </button>
          )}

          {shareUrl !== null && (
            <button
              type="button"
              onClick={() => void handleCopyShareUrl()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Copiar enlace</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => viewportRef.current?.toggleFullscreen()}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            title="Pantalla completa"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          {hasDocumentationContent && (
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                sidebarOpen
                  ? 'bg-slate-950 text-white'
                  : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
              }`}
            >
              {sidebarOpen ? (
                <PanelRightClose className="h-3.5 w-3.5" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" />
              )}
              <span>Documentación</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Body: 3D Presentation Viewport + Documentation Panel (Desktop right / Mobile bottom) */}
      <div className="relative flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* Dominant Interactive 3D Viewport */}
        <main className="relative flex-1 min-h-0">
          <FormaViewport3D
            ref={viewportRef}
            mode="visitor"
            modelObject={modelObject}
            animations={animations}
            stats={stats}
            modelLabel={title}
            sourceUnit={sourceUnit}
            scaleFactor={scaleFactor}
            onSourceUnitChange={() => {}}
            onScaleFactorChange={() => {}}
            onResetScale={() => {}}
            transformSettings={transformSettings}
            viewerSettings={viewerSettings}
            cameraSettings={cameraSettings}
            lightingSettings={lightingSettings}
            environmentSettings={environmentSettings}
            floorSettings={floorSettings}
            platformSettings={platformSettings}
            wallSettings={wallSettings}
            sceneBackdropSettings={sceneBackdropSettings}
            isLoading={isLoading}
            loadingLabel={loadingLabel}
            loadingPercent={loadingPercent}
            errorMessage={errorMessage}
            onOpenUploadDrawer={() => {}}
            hideEmptyAction={true}
            hideTopInfo={true}
          />

          {/* Clean Presentation Info + Collapsible "Detalles técnicos" Accordion (No blur over WebGL) */}
          <div className="pointer-events-none absolute top-4 left-4 z-20 max-w-xs sm:max-w-sm">
            <div
              className={`pointer-events-auto rounded-xl border px-4 py-3 shadow-sm ${
                isDarkCanvas
                  ? 'border-white/15 bg-slate-950/92 text-white'
                  : 'border-slate-200 bg-white/95 text-slate-950'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {category && (
                    <div
                      className={`text-[10px] font-medium uppercase tracking-wider ${
                        isDarkCanvas ? 'text-violet-300' : 'text-violet-700'
                      }`}
                    >
                      {category}
                    </div>
                  )}
                  <h1 className="font-display text-sm sm:text-base font-semibold truncate">
                    {title || 'Proyecto 3D'}
                  </h1>
                  {authorName && (
                    <div
                      className={`text-xs ${
                        isDarkCanvas ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      por {authorName}
                    </div>
                  )}
                </div>
              </div>

              {/* Collapsible Technical Details Accordion */}
              <div
                className={`mt-2.5 border-t pt-2 ${
                  isDarkCanvas ? 'border-white/12' : 'border-slate-200/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setTechDetailsOpen((v) => !v)}
                  className={`flex w-full items-center justify-between text-[11px] font-medium cursor-pointer ${
                    isDarkCanvas
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  <span>Detalles técnicos</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      techDetailsOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {techDetailsOpen && (
                  <dl
                    className={`mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] ${
                      isDarkCanvas ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    <div>
                      <dt className="text-[10px] opacity-70">Formato</dt>
                      <dd className="font-mono-tabular font-semibold uppercase">{format}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] opacity-70">Triángulos</dt>
                      <dd className="font-mono-tabular font-semibold">
                        {stats ? stats.triangleCount.toLocaleString('es-ES') : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] opacity-70">Dimensiones</dt>
                      <dd className="font-mono-tabular font-semibold">
                        {stats
                          ? `${stats.rawBounds.width.toFixed(1)} × ${stats.rawBounds.height.toFixed(1)} × ${stats.rawBounds.depth.toFixed(1)}`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] opacity-70">Tamaño</dt>
                      <dd className="font-mono-tabular font-semibold">
                        {fileSizeBytes > 0 ? formatBytes(fileSizeBytes) : '—'}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>
            </div>
          </div>
        </main>

        {/* Right Documentation Gallery Panel (Desktop) / Bottom Drawer (Mobile) */}
        {sidebarOpen && hasDocumentationContent && (
          <aside
            aria-label="Galería de documentación publicada"
            className="flex w-full lg:w-[410px] xl:w-[450px] max-h-[54vh] lg:max-h-none shrink-0 flex-col border-t lg:border-t-0 lg:border-l border-slate-200 bg-white z-20"
          >
            {activeItem ? (
              <div className="flex h-full flex-col min-h-0">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveItem(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Volver a {activeFolder?.name || 'carpetas'}
                  </button>
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    {ITEM_TYPE_LABEL[activeItem.type]}
                  </span>
                </div>
                <div className="flex-1 min-h-0">
                  <DocumentViewerContent
                    item={activeItem}
                    siblingImages={siblingVisualItems}
                    onSelectSibling={(nextItem) => setActiveItem(nextItem)}
                  />
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {/* Project Description & Notes */}
                {(description?.trim() || documentation?.trim()) && (
                  <section className="space-y-3">
                    {description?.trim() && (
                      <div>
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Descripción
                        </h2>
                        <p className="mt-1.5 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                          {description}
                        </p>
                      </div>
                    )}
                    {documentation?.trim() && (
                      <div>
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Notas del proyecto
                        </h2>
                        <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                          {documentation}
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {/* Published Non-Empty Folders */}
                {nonEmptyFolders.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Documentación y archivos
                      </h2>
                      <span className="font-mono-tabular text-[11px] text-slate-500">
                        {nonEmptyFolders.length}{' '}
                        {nonEmptyFolders.length === 1 ? 'carpeta' : 'carpetas'}
                      </span>
                    </div>

                    {/* Folder Tabs / Selector */}
                    <div className="space-y-2">
                      {nonEmptyFolders.map((folder) => {
                        const FolderIcon = FOLDER_ICONS[folder.icon] || Folder;
                        const count = items.filter((it) => it.folderId === folder.id).length;
                        const isSelected = folder.id === effectiveSelectedFolderId;
                        return (
                          <div
                            key={folder.id}
                            className={`rounded-xl border transition-colors ${
                              isSelected
                                ? 'border-violet-300 bg-violet-50/40'
                                : 'border-slate-200 bg-white'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedFolderId(isSelected ? null : folder.id)
                              }
                              className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {isSelected ? (
                                  <FolderOpen className="h-4 w-4 text-violet-600 shrink-0" />
                                ) : (
                                  <FolderIcon className="h-4 w-4 text-slate-500 shrink-0" />
                                )}
                                <span className="text-xs font-semibold text-slate-900 truncate">
                                  {folder.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-mono-tabular text-slate-500">
                                <span>{count}</span>
                                <ChevronRight
                                  className={`h-3.5 w-3.5 transition-transform ${
                                    isSelected ? 'rotate-90 text-violet-600' : ''
                                  }`}
                                />
                              </div>
                            </button>

                            {/* Folder Items */}
                            {isSelected && (
                              <div className="border-t border-slate-200/80 bg-white p-2 space-y-1.5 rounded-b-xl">
                                {folderItems.map((item) => {
                                  const isImage =
                                    item.type === 'image' ||
                                    item.type === 'render' ||
                                    item.type === 'photo';
                                  return (
                                    <button
                                      key={item.id}
                                      type="button"
                                      onClick={() => setActiveItem(item)}
                                      className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                                    >
                                      {isImage && item.downloadUrl ? (
                                        <img
                                          src={item.downloadUrl}
                                          alt={item.title || item.name}
                                          className="h-10 w-10 rounded-md object-cover border border-slate-200 shrink-0"
                                        />
                                      ) : (
                                        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-100 text-slate-600 shrink-0">
                                          {isImage ? (
                                            <FileImage className="h-4 w-4" />
                                          ) : (
                                            <FileText className="h-4 w-4 text-violet-600" />
                                          )}
                                        </div>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <div className="text-xs font-medium text-slate-900 truncate">
                                          {item.title || item.name}
                                        </div>
                                        <div className="font-mono-tabular text-[10px] text-slate-500">
                                          {ITEM_TYPE_LABEL[item.type]}
                                          {item.sizeBytes > 0 && item.type !== 'text'
                                            ? ` · ${formatBytes(item.sizeBytes)}`
                                            : ''}
                                        </div>
                                      </div>
                                      <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
