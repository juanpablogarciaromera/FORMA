import {
  Box,
  Camera,
  CircleDot,
  FileText,
  FolderHeart,
  Globe,
  Layers,
  Palette,
  PanelRightClose,
  Rocket,
  Sun,
} from 'lucide-react';
import type {
  CameraSettings,
  EnvironmentCombinationPreset,
  EnvironmentSettings,
  EnvironmentSurfaceTarget,
  FloorSettings,
  FolderIconId,
  FolderItem,
  LightingSettings,
  LoadedModelStats,
  ModelTransformSettings,
  PersonalGalleryImage,
  PlatformSettings,
  ProjectFolder,
  PublicationStatus,
  SceneBackdropSettings,
  SourceUnit,
  ViewerSettings,
  WallSettings,
} from '../types/model3d';
import EditorContentPanel from './EditorContentPanel';
import EditorEnvironmentPanel, { type EnvironmentStudioTab } from './EditorEnvironmentPanel';
import EditorLightingPanel from './EditorLightingPanel';
import EditorPublishPanel from './EditorPublishPanel';
import EditorScenePanel from './EditorScenePanel';
import type { ModelWorldBoundsSnapshot } from './FormaViewport3D';
import PlatformInspectorSection from './PlatformInspectorSection';
import type { InspectorNodeId } from './ProjectHierarchyPanel';

interface RightInspectorPanelProps {
  selectedNode: InspectorNodeId;
  onSelectNode: (node: InspectorNodeId) => void;
  onCollapsePanel: () => void;

  // Model & Scene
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

  // Lighting
  lightingSettings: LightingSettings;
  environmentSettings: EnvironmentSettings;
  onLightingChange: (next: LightingSettings) => void;
  onEnvironmentChange: (next: EnvironmentSettings) => void;

  // Platform 3D
  platformSettings: PlatformSettings;
  onPlatformChange: (next: PlatformSettings) => void;
  onSelectCustomPlatformFile: (file: File) => void;
  onRemoveCustomPlatform: () => void;
  onGetModelWorldBounds: () => ModelWorldBoundsSnapshot | null;
  platformTextureError: string | null;
  isUploadingCustomPlatform: boolean;
  hasPendingLocalCustomPlatform: boolean;

  // Environment Studio
  environmentTab: EnvironmentStudioTab;
  onEnvironmentTabChange: (tab: EnvironmentStudioTab) => void;
  floorSettings: FloorSettings;
  wallSettings: WallSettings;
  sceneBackdropSettings: SceneBackdropSettings;
  galleryImages: PersonalGalleryImage[];
  savedPresets: EnvironmentCombinationPreset[];
  isUploadingCustomFloor: boolean;
  customFloorUploadPercent: number;
  floorTextureError: string | null;
  hasPendingLocalCustomFloor: boolean;
  isUploadingGallery: boolean;
  galleryUploadPercent: number;
  galleryError: string | null;
  wallTextureError: string | null;
  sceneBackdropError: string | null;
  onFloorChange: (next: FloorSettings) => void;
  onWallChange: (next: WallSettings) => void;
  onSceneBackdropChange: (next: SceneBackdropSettings) => void;
  onResetAllEnvironment: () => void;
  onSelectCustomFloorFile: (file: File) => void;
  onRemoveCustomFloor: () => void;
  onUploadGalleryFiles: (files: File[], initialTarget?: EnvironmentSurfaceTarget) => Promise<void>;
  onAssignGalleryImage: (image: PersonalGalleryImage, target: EnvironmentSurfaceTarget) => Promise<void>;
  onDeleteGalleryImage: (image: PersonalGalleryImage) => Promise<void>;
  onApplyPreset: (preset: EnvironmentCombinationPreset) => void;
  onSavePreset: (name: string) => Promise<void>;
  onDeletePreset: (presetId: string) => Promise<void>;

  // Documentation
  projectId: string | null;
  isAuthenticated: boolean;
  folders: ProjectFolder[];
  items: FolderItem[];
  selectedFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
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

  // Publish
  title: string;
  category: string;
  authorName: string;
  description: string;
  documentation: string;
  isPublic: boolean;
  shareId: string | null;
  publicationStatus: PublicationStatus;
  publishedVersion: number;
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
  onPublish: () => Promise<void>;
  onOpenVisitorPreview: () => void;
  onOpenLiveVisitorRoute: (shareId: string) => void;
}

const NODE_META: Record<InspectorNodeId, { title: string; subtitle: string }> = {
  model: {
    title: 'Modelo 3D y orientación',
    subtitle: 'Archivo activo, perfil Blender Z-Up y escala',
  },
  platform: {
    title: 'Plataforma 3D',
    subtitle: 'Geometría paramétrica de piso y dimensiones',
  },
  floor: {
    title: 'Entorno · Suelo general',
    subtitle: 'Plano horizontal independiente del estudio',
  },
  wall: {
    title: 'Entorno · Pared',
    subtitle: 'Superficie vertical y desenfoque selectivo',
  },
  scene: {
    title: 'Entorno · Escenarios',
    subtitle: 'Ambientes fotográficos y combinaciones rápidas',
  },
  gallery: {
    title: 'Mi galería',
    subtitle: 'Biblioteca personal para piso, plataforma, pared o escena',
  },
  web: {
    title: 'Buscador web',
    subtitle: 'Texturas PBR de pisos y escenarios fotográficos en línea',
  },
  camera: {
    title: 'Cámara y fondo',
    subtitle: 'Encuadre inicial para visitantes y grilla',
  },
  lighting: {
    title: 'Iluminación y estudio',
    subtitle: 'Luz principal, relleno, reflejos IBL y sombras',
  },
  materials: {
    title: 'Materiales y acabados',
    subtitle: 'Preservación del modelo original y superficies',
  },
  documentation: {
    title: 'Documentación',
    subtitle: 'Carpetas, láminas PDF, renders y memorias',
  },
  publish: {
    title: 'Publicación y enlace',
    subtitle: 'Metadatos y enlace permanente de presentación',
  },
};

const STL_SWATCHES = [
  { label: 'Gris neutro', hex: '#9ca3af' },
  { label: 'Marfil', hex: '#e2e8f0' },
  { label: 'Grafito', hex: '#334155' },
  { label: 'Azul', hex: '#2563eb' },
  { label: 'Terracota', hex: '#c2410c' },
  { label: 'Violeta', hex: '#6d28d9' },
] as const;

export default function RightInspectorPanel(props: RightInspectorPanelProps) {
  const { selectedNode, onSelectNode, onCollapsePanel } = props;
  const meta = NODE_META[selectedNode];

  const renderNodeIcon = () => {
    switch (selectedNode) {
      case 'platform':
        return <CircleDot className="h-4 w-4 text-violet-600" />;
      case 'floor':
      case 'wall':
      case 'scene':
        return <Layers className="h-4 w-4 text-violet-600" />;
      case 'gallery':
        return <FolderHeart className="h-4 w-4 text-violet-600" />;
      case 'web':
        return <Globe className="h-4 w-4 text-violet-600" />;
      case 'camera':
        return <Camera className="h-4 w-4 text-violet-600" />;
      case 'lighting':
        return <Sun className="h-4 w-4 text-violet-600" />;
      case 'materials':
        return <Palette className="h-4 w-4 text-violet-600" />;
      case 'documentation':
        return <FileText className="h-4 w-4 text-violet-600" />;
      case 'publish':
        return <Rocket className="h-4 w-4 text-violet-600" />;
      default:
        return <Box className="h-4 w-4 text-violet-600" />;
    }
  };

  return (
    <div className="flex h-full flex-col bg-white text-slate-900">
      {/* Inspector Contextual Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 shrink-0">
        <div className="flex items-start gap-2 min-w-0">
          <div className="mt-0.5 shrink-0">{renderNodeIcon()}</div>
          <div className="min-w-0">
            <h2 className="font-display text-xs font-semibold text-slate-950 truncate">
              {meta.title}
            </h2>
            <p className="text-[10px] text-slate-500 truncate">{meta.subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCollapsePanel}
          title="Ocultar inspector"
          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900 shrink-0 cursor-pointer"
        >
          <PanelRightClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Contextual Inspector Body */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3.5">
        {selectedNode === 'platform' && (
          <PlatformInspectorSection
            platformSettings={props.platformSettings}
            alignToBase={props.transformSettings.alignToBase}
            onAlignToBaseChange={(align) =>
              props.onTransformChange({ ...props.transformSettings, alignToBase: align })
            }
            onChange={props.onPlatformChange}
            onSelectCustomPlatformFile={props.onSelectCustomPlatformFile}
            onRemoveCustomPlatform={props.onRemoveCustomPlatform}
            onGetModelWorldBounds={props.onGetModelWorldBounds}
            galleryImages={props.galleryImages}
            platformTextureError={props.platformTextureError}
            isUploadingCustomPlatform={props.isUploadingCustomPlatform}
            hasPendingLocalCustomPlatform={props.hasPendingLocalCustomPlatform}
            onOpenWebSearch={() => {
              props.onEnvironmentTabChange('web');
              onSelectNode('web');
            }}
          />
        )}

        {(selectedNode === 'model' || selectedNode === 'camera') && (
          <EditorScenePanel
            modelLabel={props.modelLabel}
            stats={props.stats}
            sourceUnit={props.sourceUnit}
            scaleFactor={props.scaleFactor}
            transformSettings={props.transformSettings}
            viewerSettings={props.viewerSettings}
            cameraSettings={props.cameraSettings}
            liveCamera={props.liveCamera}
            isUploadingModel={props.isUploadingModel}
            onSelectModelFiles={props.onSelectModelFiles}
            onSourceUnitChange={props.onSourceUnitChange}
            onScaleFactorChange={props.onScaleFactorChange}
            onTransformChange={props.onTransformChange}
            onViewerChange={props.onViewerChange}
            onSaveInitialCamera={props.onSaveInitialCamera}
            onResetInitialCamera={props.onResetInitialCamera}
            onCameraFovChange={props.onCameraFovChange}
          />
        )}

        {selectedNode === 'lighting' && (
          <EditorLightingPanel
            lightingSettings={props.lightingSettings}
            environmentSettings={props.environmentSettings}
            viewerSettings={props.viewerSettings}
            onLightingChange={props.onLightingChange}
            onEnvironmentChange={props.onEnvironmentChange}
            onViewerChange={props.onViewerChange}
          />
        )}

        {(selectedNode === 'floor' ||
          selectedNode === 'wall' ||
          selectedNode === 'scene' ||
          selectedNode === 'gallery' ||
          selectedNode === 'web') && (
          <EditorEnvironmentPanel
            floorSettings={props.floorSettings}
            platformSettings={props.platformSettings}
            wallSettings={props.wallSettings}
            sceneBackdropSettings={props.sceneBackdropSettings}
            controlledTab={props.environmentTab}
            onTabChange={props.onEnvironmentTabChange}
            galleryImages={props.galleryImages}
            savedPresets={props.savedPresets}
            isAuthenticated={props.isAuthenticated}
            isUploadingCustomFloor={props.isUploadingCustomFloor}
            customFloorUploadPercent={props.customFloorUploadPercent}
            floorTextureError={props.floorTextureError}
            hasPendingLocalCustomFloor={props.hasPendingLocalCustomFloor}
            isUploadingGallery={props.isUploadingGallery}
            galleryUploadPercent={props.galleryUploadPercent}
            galleryError={props.galleryError}
            wallTextureError={props.wallTextureError}
            sceneBackdropError={props.sceneBackdropError}
            onFloorChange={props.onFloorChange}
            onWallChange={props.onWallChange}
            onSceneBackdropChange={props.onSceneBackdropChange}
            onResetAllEnvironment={props.onResetAllEnvironment}
            onSelectCustomFloorFile={props.onSelectCustomFloorFile}
            onRemoveCustomFloor={props.onRemoveCustomFloor}
            onUploadGalleryFiles={props.onUploadGalleryFiles}
            onAssignGalleryImage={props.onAssignGalleryImage}
            onDeleteGalleryImage={props.onDeleteGalleryImage}
            onApplyPreset={props.onApplyPreset}
            onSavePreset={props.onSavePreset}
            onDeletePreset={props.onDeletePreset}
            onSignIn={props.onSignIn}
          />
        )}

        {selectedNode === 'materials' && (
          <div className="space-y-4 text-xs text-slate-800">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-semibold text-slate-950">
                  Materiales del modelo
                </span>
                {props.stats && (
                  <span className="font-mono-tabular text-[11px] font-semibold text-violet-700">
                    {props.stats.format.toUpperCase()}
                  </span>
                )}
              </div>

              {props.stats?.format === 'stl' ? (
                <div className="space-y-2.5 pt-1">
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Elegí el acabado visual del STL o conservá sus colores de vértices originales.
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        props.onTransformChange({ ...props.transformSettings, stlColor: '' })
                      }
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                        !props.transformSettings.stlColor
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {props.stats.stlHasColors ? 'Vértices' : 'Gris neutro'}
                    </button>
                    {STL_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() =>
                          props.onTransformChange({ ...props.transformSettings, stlColor: sw.hex })
                        }
                        className={`h-6 w-6 rounded-md border cursor-pointer ${
                          props.transformSettings.stlColor.toLowerCase() === sw.hex
                            ? 'ring-2 ring-violet-600 border-white'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={props.transformSettings.stlColor || '#9ca3af'}
                      onChange={(e) =>
                        props.onTransformChange({
                          ...props.transformSettings,
                          stlColor: e.target.value,
                        })
                      }
                      className="h-6 w-7 cursor-pointer rounded border border-slate-200 p-0"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2 pt-1 text-[11px] text-slate-600 leading-relaxed">
                  {props.stats ? (
                    <>
                      <p>
                        FORMA preserva intactos los materiales, texturas y mapas normales
                        originales de archivos <strong>{props.stats.format.toUpperCase()}</strong>{' '}
                        ({props.stats.meshCount} mallas).
                      </p>
                      <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-2 font-mono-tabular text-[11px]">
                        <div>
                          <span className="text-slate-400">Mallas:</span>{' '}
                          <span className="font-semibold text-slate-900">
                            {props.stats.meshCount}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">Triángulos:</span>{' '}
                          <span className="font-semibold text-slate-900">
                            {props.stats.triangleCount.toLocaleString('es-ES')}
                          </span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <p>Cargá un modelo 3D para inspeccionar su estructura y acabados.</p>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
              <div className="font-display text-xs font-semibold text-slate-950">
                Superficies de presentación
              </div>
              <p className="text-[11px] text-slate-500">
                Editá los materiales físicos de la plataforma, piso y pared del estudio.
              </p>
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectNode('platform')}
                  className="flex items-center justify-between rounded-lg border border-violet-200 bg-violet-50/70 px-3 py-2 text-left text-[11px] font-medium text-violet-950 hover:bg-violet-100 cursor-pointer"
                >
                  <span>Material y geometría de Plataforma 3D</span>
                  <span className="font-mono-tabular text-[10px] text-violet-700">Editar →</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectNode('floor')}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  <span>Suelo general (Floor)</span>
                  <span className="font-mono-tabular text-[10px] text-slate-500">Editar →</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectNode('wall')}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  <span>Pared de estudio (Wall)</span>
                  <span className="font-mono-tabular text-[10px] text-slate-500">Editar →</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectNode('gallery')}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  <span>Mi galería de texturas ({props.galleryImages.length})</span>
                  <span className="font-mono-tabular text-[10px] text-slate-500">Abrir →</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {selectedNode === 'documentation' && (
          <EditorContentPanel
            projectId={props.projectId}
            isAuthenticated={props.isAuthenticated}
            hasLoadedModel={Boolean(props.stats)}
            folders={props.folders}
            items={props.items}
            controlledSelectedFolderId={props.selectedFolderId}
            onSelectFolder={props.onSelectFolder}
            onSignIn={props.onSignIn}
            onInitializeDraftProject={props.onInitializeDraftProject}
            onCreateFolder={props.onCreateFolder}
            onUpdateFolder={props.onUpdateFolder}
            onReorderFolders={props.onReorderFolders}
            onDeleteFolder={props.onDeleteFolder}
            onUploadFiles={props.onUploadFiles}
            onCreateTextItem={props.onCreateTextItem}
            onUpdateItem={props.onUpdateItem}
            onReplaceItemFile={props.onReplaceItemFile}
            onReorderItems={props.onReorderItems}
            onDeleteItem={props.onDeleteItem}
          />
        )}

        {selectedNode === 'publish' && (
          <EditorPublishPanel
            title={props.title}
            category={props.category}
            authorName={props.authorName}
            description={props.description}
            documentation={props.documentation}
            isPublic={props.isPublic}
            shareId={props.shareId}
            publicationStatus={props.publicationStatus}
            publishedVersion={props.publishedVersion}
            hasLoadedModel={Boolean(props.stats)}
            isAuthenticated={props.isAuthenticated}
            isPublishing={props.isPublishing}
            publishError={props.publishError}
            nonEmptyFoldersCount={props.nonEmptyFoldersCount}
            totalItemsCount={props.totalItemsCount}
            onTitleChange={props.onTitleChange}
            onCategoryChange={props.onCategoryChange}
            onAuthorChange={props.onAuthorChange}
            onDescriptionChange={props.onDescriptionChange}
            onDocumentationChange={props.onDocumentationChange}
            onIsPublicChange={props.onIsPublicChange}
            onSignIn={props.onSignIn}
            onPublish={props.onPublish}
            onOpenVisitorPreview={props.onOpenVisitorPreview}
            onOpenLiveVisitorRoute={props.onOpenLiveVisitorRoute}
          />
        )}
      </div>
    </div>
  );
}
