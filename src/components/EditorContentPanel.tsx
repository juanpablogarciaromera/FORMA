import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Compass,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getSafeErrorMessage } from '../lib/firebase';
import { formatBytes } from '../lib/modelLoader';
import type {
  FolderIconId,
  FolderItem,
  FolderItemType,
  ProjectFolder,
} from '../types/model3d';
import DocumentViewerContent from './DocumentViewerContent';
import { InfoTooltip } from './ui/InspectorPrimitives';

interface EditorContentPanelProps {
  projectId: string | null;
  isAuthenticated: boolean;
  hasLoadedModel: boolean;
  folders: ProjectFolder[];
  items: FolderItem[];
  controlledSelectedFolderId?: string | null;
  onSelectFolder?: (folderId: string | null) => void;
  onSignIn: () => Promise<void>;
  onInitializeDraftProject: () => Promise<void>;
  onCreateFolder: (name: string, icon: FolderIconId) => Promise<void>;
  onUpdateFolder: (folderId: string, name: string, icon: FolderIconId, order: number) => Promise<void>;
  onReorderFolders: (ordered: ProjectFolder[]) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
  onUploadFiles: (
    folderId: string,
    files: File[],
    defaultImageType: 'image' | 'render' | 'photo',
    onFileProgress: (fileName: string, percent: number) => void,
  ) => Promise<void>;
  onCreateTextItem: (folderId: string, title: string, content: string) => Promise<void>;
  onUpdateItem: (
    item: FolderItem,
    updates: Partial<Pick<FolderItem, 'name' | 'type' | 'title' | 'content' | 'allowDownload' | 'order'>>,
  ) => Promise<void>;
  onReplaceItemFile: (item: FolderItem, file: File) => Promise<void>;
  onReorderItems: (ordered: FolderItem[]) => Promise<void>;
  onDeleteItem: (item: FolderItem) => Promise<void>;
}

const FOLDER_ICONS: Array<{ id: FolderIconId; label: string }> = [
  { id: 'folder', label: 'Carpeta' },
  { id: 'layers', label: 'Planos' },
  { id: 'image', label: 'Renders' },
  { id: 'file-text', label: 'Docs' },
  { id: 'compass', label: 'Técnico' },
  { id: 'book', label: 'Memoria' },
  { id: 'sparkles', label: 'Proceso' },
];

export function renderFolderIcon(icon: FolderIconId, className = 'h-4 w-4') {
  switch (icon) {
    case 'layers':
      return <Layers className={className} />;
    case 'image':
      return <ImageIcon className={className} />;
    case 'file-text':
      return <FileText className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    default:
      return <Folder className={className} />;
  }
}

export default function EditorContentPanel({
  projectId,
  isAuthenticated,
  hasLoadedModel,
  folders,
  items,
  controlledSelectedFolderId,
  onSelectFolder,
  onSignIn,
  onInitializeDraftProject,
  onCreateFolder,
  onUpdateFolder,
  onReorderFolders,
  onDeleteFolder,
  onUploadFiles,
  onCreateTextItem,
  onUpdateItem,
  onReplaceItemFile,
  onReorderItems,
  onDeleteItem,
}: EditorContentPanelProps) {
  const [selectedFolderId, setSelectedFolderIdState] = useState<string | null>(
    controlledSelectedFolderId ?? null,
  );
  useEffect(() => {
    if (controlledSelectedFolderId !== undefined && controlledSelectedFolderId !== selectedFolderId) {
      setSelectedFolderIdState(controlledSelectedFolderId);
    }
  }, [controlledSelectedFolderId, selectedFolderId]);
  const setSelectedFolderId = (id: string | null) => {
    setSelectedFolderIdState(id);
    onSelectFolder?.(id);
  };
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderIcon, setNewFolderIcon] = useState<FolderIconId>('folder');
  const [showNewIconPicker, setShowNewIconPicker] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editFolderName, setEditFolderName] = useState('');
  const [editFolderIcon, setEditFolderIcon] = useState<FolderIconId>('folder');

  const [uploadImageRole, setUploadImageRole] = useState<'image' | 'render' | 'photo'>('render');
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ label: string; percent: number } | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);

  // Text creator modal / inline drawer
  const [showTextForm, setShowTextForm] = useState(false);
  const [textTitle, setTextTitle] = useState('');
  const [textContent, setTextContent] = useState('');

  // Item editor state
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemTitle, setEditItemTitle] = useState('');
  const [editItemContent, setEditItemContent] = useState('');
  const [editItemType, setEditItemType] = useState<FolderItemType>('image');
  const [editItemAllowDownload, setEditItemAllowDownload] = useState(true);

  // Live preview modal
  const [previewItem, setPreviewItem] = useState<FolderItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceTargetItem, setReplaceTargetItem] = useState<FolderItem | null>(null);

  const activeFolder =
    folders.find((f) => f.id === selectedFolderId) ?? folders[0] ?? null;
  const folderItems = activeFolder
    ? items
        .filter((it) => it.folderId === activeFolder.id)
        .sort((a, b) => a.order - b.order)
    : [];

  if (!isAuthenticated) {
    return (
      <div className="rounded-xl border border-slate-200/80 bg-[#FAF9F6] p-5 text-center space-y-3">
        <FolderPlus className="mx-auto h-7 w-7 text-violet-600" />
        <div className="space-y-1">
          <h3 className="font-display text-sm font-semibold text-slate-950">
            Carpetas y documentación
          </h3>
          <p className="text-[11px] text-slate-500">
            Iniciá sesión para adjuntar PDFs, renders, fotos y notas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onSignIn()}
          className="w-full rounded-lg bg-slate-950 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
        >
          Iniciar sesión con Google
        </button>
      </div>
    );
  }

  if (!projectId) {
    return (
      <div className="rounded-xl border border-slate-200/80 bg-[#FAF9F6] p-5 text-center space-y-3">
        <FolderPlus className="mx-auto h-7 w-7 text-violet-600" />
        <div className="space-y-1">
          <h3 className="font-display text-sm font-semibold text-slate-950">
            Guardá el borrador inicial
          </h3>
          <p className="text-[11px] text-slate-500">
            {hasLoadedModel
              ? 'Necesario para habilitar carpetas, PDFs y renders.'
              : 'Cargá un modelo 3D primero.'}
          </p>
        </div>
        {actionError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-left text-xs text-rose-800">
            {actionError}
          </div>
        )}
        {hasLoadedModel && (
          <button
            type="button"
            onClick={async () => {
              setActionError(null);
              try {
                await onInitializeDraftProject();
              } catch (err) {
                setActionError(
                  getSafeErrorMessage(err, 'No se pudo guardar el borrador en la nube.'),
                );
              }
            }}
            className="w-full rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-700 cursor-pointer"
          >
            Guardar borrador en la nube
          </button>
        )}
      </div>
    );
  }

  const handleCreateFolderSubmit = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setActionError(null);
    try {
      await onCreateFolder(trimmed, newFolderIcon);
      setNewFolderName('');
    } catch (err) {
      setActionError(getSafeErrorMessage(err, 'No se pudo crear la carpeta.'));
    }
  };

  const handleMoveFolder = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= folders.length) return;
    const copy = [...folders];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    setActionError(null);
    try {
      await onReorderFolders(copy);
    } catch (err) {
      setActionError(getSafeErrorMessage(err, 'No se pudo reordenar las carpetas.'));
    }
  };

  const handleMoveItem = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= folderItems.length) return;
    const copy = [...folderItems];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    setActionError(null);
    try {
      await onReorderItems(copy);
    } catch (err) {
      setActionError(getSafeErrorMessage(err, 'No se pudo reordenar los archivos.'));
    }
  };

  const handleIncomingDocFiles = async (files: File[]) => {
    if (!activeFolder || files.length === 0) return;
    setActionError(null);
    try {
      await onUploadFiles(activeFolder.id, files, uploadImageRole, (fileName, percent) => {
        setUploadProgress({ label: `Subiendo ${fileName}`, percent });
      });
    } catch (err) {
      setActionError(getSafeErrorMessage(err, 'No se pudieron subir los archivos.'));
    } finally {
      setUploadProgress(null);
    }
  };

  const handleDropFiles = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    const files = Array.from(e.dataTransfer.files || []);
    void handleIncomingDocFiles(files);
  };

  const siblingImages = previewItem
    ? folderItems.filter(
        (it) => it.type === 'image' || it.type === 'render' || it.type === 'photo',
      )
    : [];

  return (
    <div className="space-y-5 text-xs text-slate-800">
      {/* Create Folder */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              Carpetas
            </h2>
            <InfoTooltip
              align="left"
              text="Organizá planos, renders y memorias. Solo las carpetas con archivos se ven en el enlace público."
            />
          </div>
          <span className="font-mono-tabular text-[11px] text-slate-500">
            {folders.length}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-[#FAF9F6] p-2 space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowNewIconPicker((v) => !v)}
              title="Elegir ícono"
              aria-label="Elegir ícono de carpeta"
              aria-expanded={showNewIconPicker}
              className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors shrink-0 cursor-pointer ${
                showNewIconPicker
                  ? 'border-violet-600 bg-violet-50 text-violet-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {renderFolderIcon(newFolderIcon, 'h-3.5 w-3.5')}
            </button>
            <input
              type="text"
              value={newFolderName}
              maxLength={80}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleCreateFolderSubmit();
                }
              }}
              placeholder="Nueva carpeta (ej. Planos)"
              className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
            <button
              type="button"
              onClick={() => void handleCreateFolderSubmit()}
              disabled={!newFolderName.trim()}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Crear
            </button>
          </div>

          {showNewIconPicker && (
            <div className="flex flex-wrap items-center gap-1 pt-0.5 forma-reveal">
              {FOLDER_ICONS.map((ic) => (
                <button
                  key={ic.id}
                  type="button"
                  onClick={() => {
                    setNewFolderIcon(ic.id);
                    setShowNewIconPicker(false);
                  }}
                  title={ic.label}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                    newFolderIcon === ic.id
                      ? 'border-violet-600 bg-violet-50 text-violet-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {renderFolderIcon(ic.id, 'h-3 w-3')}
                  <span>{ic.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {actionError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {actionError}
          </div>
        )}

        {/* Folders list */}
        {folders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-[#FAF9F6] p-4 text-center text-[11px] text-slate-500">
            Creá una carpeta para subir PDFs, renders o notas.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {folders.map((folder, idx) => {
              const count = items.filter((it) => it.folderId === folder.id).length;
              const isSelected = activeFolder?.id === folder.id;
              const isEditing = editingFolderId === folder.id;

              return (
                <div
                  key={folder.id}
                  className={`p-2.5 transition-colors ${
                    isSelected ? 'bg-violet-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={editFolderName}
                        maxLength={80}
                        onChange={(e) => setEditFolderName(e.target.value)}
                        className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                      <div className="flex flex-wrap gap-1">
                        {FOLDER_ICONS.map((ic) => (
                          <button
                            key={ic.id}
                            type="button"
                            onClick={() => setEditFolderIcon(ic.id)}
                            className={`rounded border p-1 cursor-pointer ${
                              editFolderIcon === ic.id
                                ? 'border-violet-600 bg-violet-100 text-violet-900'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            {renderFolderIcon(ic.id, 'h-3.5 w-3.5')}
                          </button>
                        ))}
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingFolderId(null)}
                          className="px-2 py-1 text-[11px] text-slate-600 hover:underline cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setActionError(null);
                            try {
                              await onUpdateFolder(
                                folder.id,
                                editFolderName,
                                editFolderIcon,
                                folder.order,
                              );
                              setEditingFolderId(null);
                            } catch (err) {
                              setActionError(
                                getSafeErrorMessage(err, 'No se pudo actualizar la carpeta.'),
                              );
                            }
                          }}
                          className="rounded bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
                        >
                          Guardar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedFolderId(folder.id)}
                        className="flex flex-1 items-center gap-2 text-left min-w-0 cursor-pointer"
                      >
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-lg border shrink-0 ${
                            isSelected
                              ? 'border-violet-300 bg-violet-600 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          {renderFolderIcon(folder.icon, 'h-3.5 w-3.5')}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            {folder.name}
                          </div>
                          <div className="font-mono-tabular text-[10px] text-slate-500">
                            {count === 0 ? 'Vacía' : `${count} archivo(s)`}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void handleMoveFolder(idx, -1)}
                          className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                          title="Subir carpeta"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === folders.length - 1}
                          onClick={() => void handleMoveFolder(idx, 1)}
                          className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                          title="Bajar carpeta"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFolderId(folder.id);
                            setEditFolderName(folder.name);
                            setEditFolderIcon(folder.icon);
                          }}
                          className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                          title="Renombrar carpeta"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setActionError(null);
                            try {
                              await onDeleteFolder(folder.id);
                            } catch (err) {
                              setActionError(
                                getSafeErrorMessage(err, 'No se pudo eliminar la carpeta.'),
                              );
                            }
                          }}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Eliminar carpeta"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Folder Content Manager */}
      {activeFolder && (
        <section className="space-y-3 border-t border-slate-200/80 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 truncate">
              Contenido · {activeFolder.name}
            </h3>
            <button
              type="button"
              onClick={() => setShowTextForm((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <FileText className="h-3 w-3 text-violet-600" />
              Texto
            </button>
          </div>

          {/* Inline Add Text Form */}
          {showTextForm && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-3 space-y-2 forma-reveal">
              <div className="text-[11px] font-semibold text-slate-900">
                Nota o texto
              </div>
              <input
                type="text"
                maxLength={160}
                value={textTitle}
                onChange={(e) => setTextTitle(e.target.value)}
                placeholder="Título (ej. Proceso)"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
              <textarea
                rows={4}
                maxLength={20000}
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                placeholder="Contenido..."
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTextForm(false)}
                  className="px-2.5 py-1 text-[11px] text-slate-600 hover:underline cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!textTitle.trim() && !textContent.trim()}
                  onClick={async () => {
                    setActionError(null);
                    try {
                      await onCreateTextItem(activeFolder.id, textTitle, textContent);
                      setTextTitle('');
                      setTextContent('');
                      setShowTextForm(false);
                    } catch (err) {
                      setActionError(
                        getSafeErrorMessage(err, 'No se pudo guardar la nota de texto.'),
                      );
                    }
                  }}
                  className="rounded-lg bg-violet-600 px-3 py-1 text-[11px] font-medium text-white disabled:opacity-40 cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </div>
          )}

          {/* Drag & Drop File Uploader for PDF & Images/Renders/Photos */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFiles(true);
            }}
            onDragLeave={() => setIsDraggingFiles(false)}
            onDrop={handleDropFiles}
            className={`rounded-xl border border-dashed p-3 text-center transition-colors ${
              isDraggingFiles
                ? 'border-violet-600 bg-violet-50'
                : 'border-slate-300 bg-[#FAF9F6]'
            }`}
          >
            <div className="flex items-center justify-center gap-2">
              <Upload className="h-3.5 w-3.5 text-slate-500" />
              <span className="text-xs font-medium text-slate-800">
                Subir PDF o imágenes
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
              <select
                value={uploadImageRole}
                onChange={(e) =>
                  setUploadImageRole(e.target.value as 'image' | 'render' | 'photo')
                }
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700"
                title="Tipo de imagen"
              >
                <option value="render">Tipo: Render</option>
                <option value="photo">Tipo: Fotografía</option>
                <option value="image">Tipo: Imagen</option>
              </select>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-md bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Seleccionar
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,application/pdf,.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                if (files.length > 0) void handleIncomingDocFiles(files);
                e.target.value = '';
              }}
            />
          </div>

          {uploadProgress && (
            <div className="rounded-lg border border-violet-200 bg-violet-50 p-2.5">
              <div className="flex justify-between text-[11px] font-medium text-violet-950">
                <span className="truncate pr-2">{uploadProgress.label}</span>
                <span className="font-mono-tabular">{uploadProgress.percent}%</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-violet-200">
                <div
                  className="h-full bg-violet-600 transition-all"
                  style={{ width: `${uploadProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Folder Items List */}
          {folderItems.length === 0 ? (
            <div className="rounded-lg border border-slate-200/80 bg-[#FAF9F6] p-3 text-center text-[11px] text-slate-500">
              Carpeta vacía.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {folderItems.map((item, idx) => {
                const isEditing = editingItemId === item.id;
                return (
                  <div key={item.id} className="p-2.5 space-y-2">
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editItemTitle}
                          maxLength={160}
                          onChange={(e) => setEditItemTitle(e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          placeholder="Nombre o título visible"
                        />
                        {item.type !== 'text' && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <select
                              value={editItemType}
                              onChange={(e) => setEditItemType(e.target.value as FolderItemType)}
                              className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]"
                            >
                              <option value="pdf">PDF</option>
                              <option value="render">Render</option>
                              <option value="photo">Fotografía</option>
                              <option value="image">Imagen</option>
                            </select>
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editItemAllowDownload}
                                onChange={(e) => setEditItemAllowDownload(e.target.checked)}
                                className="accent-violet-600"
                              />
                              Permitir descarga
                            </label>
                          </div>
                        )}
                        {item.type === 'text' && (
                          <textarea
                            rows={4}
                            value={editItemContent}
                            maxLength={20000}
                            onChange={(e) => setEditItemContent(e.target.value)}
                            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          />
                        )}
                        <div className="flex items-center justify-between gap-2">
                          {item.type !== 'text' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReplaceTargetItem(item);
                                replaceInputRef.current?.click();
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 hover:underline cursor-pointer"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Reemplazar archivo
                            </button>
                          ) : (
                            <span />
                          )}
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingItemId(null)}
                              className="px-2 py-1 text-[11px] text-slate-600 cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                setActionError(null);
                                try {
                                  await onUpdateItem(item, {
                                    name: editItemTitle || item.name,
                                    title: editItemTitle,
                                    type: editItemType,
                                    content: editItemContent,
                                    allowDownload: editItemAllowDownload,
                                  });
                                  setEditingItemId(null);
                                } catch (err) {
                                  setActionError(
                                    getSafeErrorMessage(err, 'No se pudo actualizar el elemento.'),
                                  );
                                }
                              }}
                              className="rounded bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
                            >
                              Guardar
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-slate-900 truncate">
                            {item.title || item.name}
                          </div>
                          <div className="font-mono-tabular text-[10px] text-slate-500">
                            {item.type.toUpperCase()}
                            {item.type !== 'text' && ` · ${formatBytes(item.sizeBytes)}`}
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className="p-1 text-slate-500 hover:text-violet-700 cursor-pointer"
                            title="Previsualizar elemento"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void handleMoveItem(idx, -1)}
                            className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                            title="Subir"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === folderItems.length - 1}
                            onClick={() => void handleMoveItem(idx, 1)}
                            className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                            title="Bajar"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItemId(item.id);
                              setEditItemTitle(item.title || item.name);
                              setEditItemContent(item.content);
                              setEditItemType(item.type);
                              setEditItemAllowDownload(item.allowDownload);
                            }}
                            className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                            title="Editar"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setActionError(null);
                              try {
                                await onDeleteItem(item);
                              } catch (err) {
                                setActionError(
                                  getSafeErrorMessage(err, 'No se pudo eliminar el elemento.'),
                                );
                              }
                            }}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Eliminar"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <input
            ref={replaceInputRef}
            type="file"
            accept=".pdf,application/pdf,.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file && replaceTargetItem) {
                setActionError(null);
                try {
                  await onReplaceItemFile(replaceTargetItem, file);
                  setEditingItemId(null);
                } catch (err) {
                  setActionError(
                    getSafeErrorMessage(err, 'No se pudo reemplazar el archivo.'),
                  );
                }
              }
              setReplaceTargetItem(null);
              e.target.value = '';
            }}
          />
        </section>
      )}

      {/* Modal Preview for PDF / Image / Render / Text inside Editor */}
      {previewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="relative flex h-[84vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
              <span className="text-xs font-semibold text-slate-700">
                Vista previa · {activeFolder?.name}
              </span>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 text-slate-500 hover:text-slate-950 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <DocumentViewerContent
                item={previewItem}
                siblingImages={siblingImages}
                onSelectSibling={(next) => setPreviewItem(next)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
