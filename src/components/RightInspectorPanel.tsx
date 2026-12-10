import {
  Box,
  BrickWall,
  Camera,
  ChevronRight,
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
import type { UploadGalleryMetadata } from '../lib/projectStorage';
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
  SurfaceTextureStatus,
  UploadGalleryResult,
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
import { InfoTooltip } from './ui/InspectorPrimitives';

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
  onSelectCustomPlatformFile: (file: File) => Promise<void>;
  onRemoveCustomPlatform: () => void;
  onGetModelWorldBounds: () => ModelWorldBoundsSnapshot | null;
  platformTextureError: string | null;
  isUploadingCustomPlatform: boolean;
  customPlatformUploadPercent: number;
  hasPendingLocalCustomPlatform: boolean;

  // Environment Studio
  environmentTab: EnvironmentStudioTab;
  onEnvironmentTabChange: (tab: EnvironmentStudioTab) => void;
  floorSettings: FloorSettings;
  wallSettings: WallSettings;
  sceneBackdropSettings: SceneBackdropSettings;
  galleryImages: PersonalGalleryImage[];
  savedPresets: EnvironmentCombinationPreset[];
  surfaceStatuses: Record<EnvironmentSurfaceTarget, SurfaceTextureStatus>;
  canRestoreSurface: Record<EnvironmentSurfaceTarget, boolean>;
  onRestorePreviousSurface: (surface: EnvironmentSurfaceTarget) => void;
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
  onSelectCustomFloorFile: (file: File) => Promise<void>;
  onRemoveCustomFloor: () => void;
  onUploadGalleryFiles: (
    files: File[],
    initialTarget?: EnvironmentSurfaceTarget,
    metadata?: UploadGalleryMetadata,
  ) => Promise<UploadGalleryResult>;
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
  publishedIsPublic: boolean;
  shareId: string | null;
  publicationStatus: PublicationStatus;
  publishedVersion: number;
  justPublished: boolean;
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
  onPublish: () => Promise<void>;
  onOpenVisitorPreview: () => void;
  onOpenLiveVisitorRoute: (shareId: string) => void;
}

const NODE_META: Record<InspectorNodeId, { title: string; tip: string }> = {
  model: {
    title: 'Modelo 3D y orientación',
    tip: 'Archivo activo, perfil Blender Z-Up, escala y encuadre inicial.',
  },
  platform: {
    title: 'Plataforma 3D',
    tip: 'Base geométrica paramétrica debajo de tu modelo.',
  },
  floor: {
    title: 'Suelo del estudio',
    tip: 'Plano horizontal general y receptor de sombras.',
  },
  wall: {
    title: 'Pared del estudio',
    tip: 'Superficie vertical trasera con desenfoque opcional.',
  },
  scene: {
    title: 'Escenarios',
    tip: 'Ambientes fotográficos y presets combinados.',
  },
  gallery: {
    title: 'Mi galería',
    tip: 'Imágenes reutilizables en plataforma, piso, pared o escena.',
  },
  web: {
    title: 'Buscador web',
    tip: 'Texturas de pisos y fondos libres listos para aplicar en el visor.',
  },
  camera: {
    title: 'Cámara y fondo',
    tip: 'Encuadre inicial para visitantes, grilla y color de fondo.',
  },
  lighting: {
    title: 'Iluminación',
    tip: 'Fuentes de luz, reflejos IBL, sombras y exposición.',
  },
  materials: {
    title: 'Materiales',
    tip: 'Acabados del modelo y accesos directos a las superficies.',
  },
  documentation: {
    title: 'Documentación',
    tip: 'Carpetas, láminas PDF, renders y notas para visitantes.',
  },
  publish: {
    title: 'Publicar proyecto',
    tip: 'Metadatos de presentación y enlace público permanente.',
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
      {/* Level 1 Inspector Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0">{renderNodeIcon()}</span>
          <h2 className="font-display text-sm font-semibold text-slate-950 truncate">
            {meta.title}
          </h2>
          <InfoTooltip text={meta.tip} align="left" />
        </div>
        <button
          type="button"
          onClick={onCollapsePanel}
          title="Ocultar inspector"
          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 shrink-0 cursor-pointer"
        >
          <PanelRightClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Contextual Inspector Body */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3.5 forma-scroll">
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
            customPlatformUploadPercent={props.customPlatformUploadPercent}
            hasPendingLocalCustomPlatform={props.hasPendingLocalCustomPlatform}
            surfaceStatus={props.surfaceStatuses.platform}
            canRestorePrevious={props.canRestoreSurface.platform}
            onRestorePrevious={() => props.onRestorePreviousSurface('platform')}
            onAssignGalleryImage={(img) => props.onAssignGalleryImage(img, 'platform')}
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
            surfaceStatuses={props.surfaceStatuses}
            canRestoreSurface={props.canRestoreSurface}
            onRestorePreviousSurface={props.onRestorePreviousSurface}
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
            {/* Level 2: Model Material Summary / Visual STL Selector */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                  Modelo activo
                </h3>
                {props.stats && (
                  <span className="font-mono-tabular text-[11px] font-semibold text-violet-700">
                    {props.stats.format.toUpperCase()}
                  </span>
                )}
              </div>

              {props.stats?.format === 'stl' ? (
                <div className="rounded-xl border border-slate-200 bg-[#FAF9F6] p-3 space-y-2.5">
                  <div className="text-xs font-medium text-slate-700">Acabado STL</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        props.onTransformChange({ ...props.transformSettings, stlColor: '' })
                      }
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                        !props.transformSettings.stlColor
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {props.stats.stlHasColors ? 'Vértices' : 'Neutro'}
                    </button>
                    {STL_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() =>
                          props.onTransformChange({ ...props.transformSettings, stlColor: sw.hex })
                        }
                        className={`h-6 w-6 rounded-full border transition-transform cursor-pointer ${
                          props.transformSettings.stlColor.toLowerCase() === sw.hex
                            ? 'scale-110 ring-2 ring-violet-600 border-white'
                            : 'border-slate-300 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Color STL personalizado"
                      value={props.transformSettings.stlColor || '#9ca3af'}
                      onChange={(e) =>
                        props.onTransformChange({
                          ...props.transformSettings,
                          stlColor: e.target.value,
                        })
                      }
                      className="h-6 w-6 cursor-pointer rounded border border-slate-200 p-0"
                    />
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-[#FAF9F6] p-3 space-y-2">
                  {props.stats ? (
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          Materiales preservados
                        </div>
                        <div className="font-mono-tabular text-[11px] text-slate-500">
                          {props.stats.meshCount} mallas ·{' '}
                          {props.stats.triangleCount.toLocaleString('es-ES')} triángulos
                        </div>
                      </div>
                      <InfoTooltip text="Texturas, PBR y mapas normales originales del archivo se mantienen intactos." />
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-500">
                      Cargá un modelo 3D para inspeccionar sus materiales.
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Level 2: Visual Presentation Surface Cards */}
            <section className="space-y-2.5 border-t border-slate-200/80 pt-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Superficies de presentación
              </h3>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onSelectNode('platform')}
                  className="group flex flex-col justify-between rounded-xl border border-violet-200 bg-violet-50/50 p-2.5 text-left hover:border-violet-400 hover:bg-violet-50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <CircleDot className="h-4 w-4 text-violet-600" />
                    <span
                      className="h-4 w-4 rounded-full border border-slate-300"
                      style={{ backgroundColor: props.platformSettings.color }}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-950">Plataforma</span>
                    <ChevronRight className="h-3.5 w-3.5 text-violet-600" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    props.onEnvironmentTabChange('floor');
                    onSelectNode('floor');
                  }}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-2.5 text-left hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <Layers className="h-4 w-4 text-slate-600" />
                    <span
                      className="h-4 w-4 rounded-full border border-slate-300"
                      style={{ backgroundColor: props.floorSettings.color }}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">Suelo</span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    props.onEnvironmentTabChange('wall');
                    onSelectNode('wall');
                  }}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-2.5 text-left hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <BrickWall className="h-4 w-4 text-slate-600" />
                    <span
                      className="h-4 w-4 rounded-full border border-slate-300"
                      style={{ backgroundColor: props.wallSettings.color }}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">Pared</span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    props.onEnvironmentTabChange('gallery');
                    onSelectNode('gallery');
                  }}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-2.5 text-left hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <FolderHeart className="h-4 w-4 text-slate-600" />
                    <span className="font-mono-tabular text-[10px] font-semibold text-slate-500">
                      {props.galleryImages.length}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">Mi galería</span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                </button>
              </div>
            </section>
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
            publishedIsPublic={props.publishedIsPublic}
            shareId={props.shareId}
            publicationStatus={props.publicationStatus}
            publishedVersion={props.publishedVersion}
            justPublished={props.justPublished}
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
            onDismissJustPublished={props.onDismissJustPublished}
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
