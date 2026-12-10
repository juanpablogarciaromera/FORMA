import { useState, type ReactNode } from 'react';
import {
  Box,
  BrickWall,
  Camera,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  FolderHeart,
  Globe,
  Image as ImageIcon,
  Layers,
  Palette,
  PanelLeftClose,
  Rocket,
  Search,
  Sun,
} from 'lucide-react';
import type {
  FolderItem,
  LoadedModelStats,
  PlatformSettings,
  ProjectFolder,
  PublicationStatus,
  FloorSettings,
  LightingSettings,
  SceneBackdropSettings,
  WallSettings,
} from '../types/model3d';
import { renderFolderIcon } from './EditorContentPanel';

export type InspectorNodeId =
  | 'model'
  | 'platform'
  | 'floor'
  | 'wall'
  | 'scene'
  | 'camera'
  | 'lighting'
  | 'materials'
  | 'gallery'
  | 'web'
  | 'documentation'
  | 'publish';

interface ProjectHierarchyPanelProps {
  projectTitle: string;
  modelLabel: string | null;
  stats: LoadedModelStats | null;
  platformSettings: PlatformSettings;
  floorSettings: FloorSettings;
  wallSettings: WallSettings;
  sceneBackdropSettings: SceneBackdropSettings;
  lightingSettings: LightingSettings;
  folders: ProjectFolder[];
  items: FolderItem[];
  galleryCount: number;
  publicationStatus: PublicationStatus;
  selectedNode: InspectorNodeId;
  selectedFolderId: string | null;
  onSelectNode: (node: InspectorNodeId, folderId?: string | null) => void;
  onTogglePlatformVisible: () => void;
  onToggleFloorVisible: () => void;
  onToggleWallVisible: () => void;
  onToggleSceneBackdropVisible: () => void;
  onToggleKeyLight: () => void;
  onCollapsePanel: () => void;
}

interface TreeRowProps {
  label: string;
  icon: ReactNode;
  selected: boolean;
  onClick: () => void;
  badge?: string;
  depth?: 1 | 2;
  visible?: boolean;
  onToggleVisible?: () => void;
}

function TreeRow({
  label,
  icon,
  selected,
  onClick,
  badge,
  depth = 2,
  visible,
  onToggleVisible,
}: TreeRowProps) {
  return (
    <div
      className={`group flex min-h-[34px] lg:min-h-[30px] items-center justify-between gap-1 rounded-lg px-2 py-1 text-xs transition-colors duration-150 ${
        depth === 1 ? 'pl-2' : 'pl-5'
      } ${
        selected
          ? 'bg-violet-50 text-violet-950 font-semibold ring-1 ring-violet-200/70'
          : 'text-slate-700 hover:bg-[#F4F3EF] hover:text-slate-950'
      }`}
    >
      <button
        type="button"
        onClick={onClick}
        className="flex flex-1 items-center gap-2 min-w-0 text-left cursor-pointer"
      >
        <span
          className={`shrink-0 transition-colors ${
            selected ? 'text-violet-600' : 'text-slate-400 group-hover:text-slate-700'
          }`}
        >
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </button>

      <div className="flex items-center gap-1 shrink-0">
        {badge && (
          <span
            className={`font-mono-tabular text-[10px] ${
              selected ? 'text-violet-700' : 'text-slate-400'
            }`}
          >
            {badge}
          </span>
        )}
        {onToggleVisible !== undefined && visible !== undefined && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleVisible();
            }}
            title={visible ? 'Ocultar' : 'Mostrar'}
            aria-label={visible ? `Ocultar ${label}` : `Mostrar ${label}`}
            className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors cursor-pointer ${
              visible
                ? 'text-slate-400 hover:bg-white hover:text-slate-900 opacity-75 group-hover:opacity-100'
                : 'text-amber-500 bg-amber-50/70 hover:text-amber-700'
            }`}
          >
            {visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
}

export default function ProjectHierarchyPanel({
  projectTitle,
  modelLabel,
  stats,
  platformSettings,
  floorSettings,
  wallSettings,
  sceneBackdropSettings,
  lightingSettings,
  folders,
  items,
  galleryCount,
  publicationStatus,
  selectedNode,
  selectedFolderId,
  onSelectNode,
  onTogglePlatformVisible,
  onToggleFloorVisible,
  onToggleWallVisible,
  onToggleSceneBackdropVisible,
  onToggleKeyLight,
  onCollapsePanel,
}: ProjectHierarchyPanelProps) {
  const [search, setSearch] = useState('');
  const [openGroups, setOpenGroups] = useState({
    scene: true,
    materials: true,
    docs: true,
    resources: true,
  });

  const q = search.trim().toLowerCase();
  const matches = (label: string) => !q || label.toLowerCase().includes(q);
  const hasSceneImage = Boolean(sceneBackdropSettings.customImageUrl || sceneBackdropSettings.sceneId);

  const publishDotClass =
    publicationStatus === 'published'
      ? 'bg-emerald-500'
      : publicationStatus === 'pending_changes'
        ? 'bg-amber-500'
        : 'bg-slate-300';

  return (
    <div className="flex h-full flex-col bg-[#FAF9F6]/65 text-slate-800 select-none">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-3 py-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="h-3.5 w-3.5 text-violet-600 shrink-0" />
          <span className="font-display text-xs font-semibold tracking-tight text-slate-950 truncate">
            Proyecto
          </span>
        </div>
        <button
          type="button"
          onClick={onCollapsePanel}
          title="Ocultar jerarquía"
          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Search */}
      <div className="border-b border-slate-200/60 bg-white/80 px-2.5 py-2 shrink-0">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar estructura..."
            className="w-full rounded-lg border border-slate-200 bg-[#FAF9F6] pl-8 pr-2.5 py-1.5 text-[11px] text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-600"
          />
        </div>
      </div>

      {/* Hierarchy Tree */}
      <div className="flex-1 overflow-y-auto forma-scroll px-2 py-2.5 space-y-2.5">
        {/* Project Root Summary */}
        <div className="px-2 py-0.5 text-[11px] font-semibold text-slate-900 truncate">
          {projectTitle || 'Proyecto sin título'}
        </div>

        {/* 1. Primary 3D Model */}
        {matches(`modelo 3d ${modelLabel || ''}`) && (
          <TreeRow
            depth={1}
            label={modelLabel || 'Modelo 3D'}
            icon={<Box className="h-3.5 w-3.5" />}
            badge={stats ? stats.format.toUpperCase() : 'Vacío'}
            selected={selectedNode === 'model'}
            onClick={() => onSelectNode('model')}
          />
        )}

        {/* 2. Escena Group */}
        <div>
          <button
            type="button"
            onClick={() => setOpenGroups((s) => ({ ...s, scene: !s.scene }))}
            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400 hover:text-slate-800 cursor-pointer"
          >
            {openGroups.scene ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            Escena
          </button>

          {openGroups.scene && (
            <div className="mt-0.5 space-y-0.5">
              {matches('plataforma 3d base geometría') && (
                <TreeRow
                  label="Plataforma 3D"
                  icon={<CircleDot className="h-3.5 w-3.5" />}
                  selected={selectedNode === 'platform'}
                  onClick={() => onSelectNode('platform')}
                  visible={platformSettings.visible}
                  onToggleVisible={onTogglePlatformVisible}
                />
              )}
              {matches('suelo general floor') && (
                <TreeRow
                  label="Suelo general"
                  icon={<Layers className="h-3.5 w-3.5" />}
                  selected={selectedNode === 'floor'}
                  onClick={() => onSelectNode('floor')}
                  visible={floorSettings.visible}
                  onToggleVisible={onToggleFloorVisible}
                />
              )}
              {matches('pared vertical wall') && (
                <TreeRow
                  label="Pared"
                  icon={<BrickWall className="h-3.5 w-3.5" />}
                  selected={selectedNode === 'wall'}
                  onClick={() => onSelectNode('wall')}
                  visible={wallSettings.visible}
                  onToggleVisible={onToggleWallVisible}
                />
              )}
              {matches('escenario fondo backdrop') && (
                <TreeRow
                  label="Fondo / Escenario"
                  icon={<ImageIcon className="h-3.5 w-3.5" />}
                  selected={selectedNode === 'scene'}
                  onClick={() => onSelectNode('scene')}
                  visible={sceneBackdropSettings.visible && hasSceneImage}
                  onToggleVisible={hasSceneImage ? onToggleSceneBackdropVisible : undefined}
                />
              )}
              {matches('cámara encuadre vista') && (
                <TreeRow
                  label="Cámara"
                  icon={<Camera className="h-3.5 w-3.5" />}
                  selected={selectedNode === 'camera'}
                  onClick={() => onSelectNode('camera')}
                />
              )}
              {matches('iluminación luz key fill') && (
                <TreeRow
                  label="Iluminación"
                  icon={<Sun className="h-3.5 w-3.5" />}
                  selected={selectedNode === 'lighting'}
                  onClick={() => onSelectNode('lighting')}
                  visible={lightingSettings.keyEnabled}
                  onToggleVisible={onToggleKeyLight}
                />
              )}
            </div>
          )}
        </div>

        {/* 3. Materiales Group */}
        <div>
          <button
            type="button"
            onClick={() => setOpenGroups((s) => ({ ...s, materials: !s.materials }))}
            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            {openGroups.materials ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            Materiales y galería
          </button>

          {openGroups.materials && (
            <div className="mt-0.5 space-y-0.5">
              {matches('materiales acabado modelo') && (
                <TreeRow
                  label="Acabado del modelo"
                  icon={<Palette className="h-3.5 w-3.5" />}
                  badge={stats ? stats.format.toUpperCase() : undefined}
                  selected={selectedNode === 'materials'}
                  onClick={() => onSelectNode('materials')}
                />
              )}
              {matches('mi galería imagenes texturas') && (
                <TreeRow
                  label="Mi galería"
                  icon={<FolderHeart className="h-3.5 w-3.5" />}
                  badge={galleryCount > 0 ? String(galleryCount) : undefined}
                  selected={selectedNode === 'gallery'}
                  onClick={() => onSelectNode('gallery')}
                />
              )}
              {matches('buscar web online texturas fondos') && (
                <TreeRow
                  label="Buscador web"
                  icon={<Globe className="h-3.5 w-3.5" />}
                  selected={selectedNode === 'web'}
                  onClick={() => onSelectNode('web')}
                />
              )}
            </div>
          )}
        </div>

        {/* 4. Documentación Group */}
        <div>
          <button
            type="button"
            onClick={() => setOpenGroups((s) => ({ ...s, docs: !s.docs }))}
            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            {openGroups.docs ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            Documentación
          </button>

          {openGroups.docs && (
            <div className="mt-0.5 space-y-0.5">
              {matches('documentación carpetas archivos') && (
                <TreeRow
                  label="Carpetas y archivos"
                  icon={<FileText className="h-3.5 w-3.5" />}
                  badge={String(items.length)}
                  selected={selectedNode === 'documentation' && !selectedFolderId}
                  onClick={() => onSelectNode('documentation', null)}
                />
              )}

              {folders.map((folder) => {
                if (!matches(folder.name)) return null;
                const count = items.filter((it) => it.folderId === folder.id).length;
                return (
                  <TreeRow
                    key={folder.id}
                    label={folder.name}
                    icon={renderFolderIcon(folder.icon, 'h-3.5 w-3.5')}
                    badge={String(count)}
                    selected={selectedNode === 'documentation' && selectedFolderId === folder.id}
                    onClick={() => onSelectNode('documentation', folder.id)}
                  />
                );
              })}

              {folders.length === 0 && (
                <button
                  type="button"
                  onClick={() => onSelectNode('documentation')}
                  className="ml-6 flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] text-slate-400 hover:text-violet-700 cursor-pointer"
                >
                  <FolderOpen className="h-3 w-3" />
                  Crear carpeta...
                </button>
              )}
            </div>
          )}
        </div>

        {/* 5. Publicación / Recursos */}
        <div>
          <button
            type="button"
            onClick={() => setOpenGroups((s) => ({ ...s, resources: !s.resources }))}
            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            {openGroups.resources ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            Publicación
          </button>

          {openGroups.resources && matches('publicación enlace compartir') && (
            <div className="mt-0.5 space-y-0.5">
              <TreeRow
                label="Publicación y enlace"
                icon={<Rocket className="h-3.5 w-3.5" />}
                selected={selectedNode === 'publish'}
                onClick={() => onSelectNode('publish')}
              />
              <div className="flex items-center gap-2 pl-6 pr-2 py-1 text-[10px] text-slate-500">
                <span className={`h-2 w-2 rounded-full ${publishDotClass}`} />
                <span>
                  {publicationStatus === 'published'
                    ? 'Enlace público activo'
                    : publicationStatus === 'pending_changes'
                      ? 'Cambios pendientes'
                      : 'Borrador privado'}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
