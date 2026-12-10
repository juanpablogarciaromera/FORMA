import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Eye,
  Grid3x3,
  Sun,
  Moon,
  Box,
  Compass,
  Palette,
  Maximize2,
  Minimize2,
  Camera,
} from 'lucide-react';
import {
  computeOrientedBounds,
  getRotationForProfile,
  normalizeDegrees,
  UNIT_TO_METERS,
} from '../lib/modelLoader';
import {
  buildStudioEnvironmentScene,
  computeFillLightPosition,
  computeSphericalLightPosition,
  disposeEnvironmentScene,
  isHexColorDark,
  resolveBackgroundHex,
} from '../lib/studioLighting';
import {
  computeFloorUvTransform,
  getFloorMaterialById,
} from '../lib/floorMaterials';
import {
  computeSurfaceUvTransform,
  getPhotoSceneById,
  getRenderableImageUrl,
  getWallMaterialById,
} from '../lib/environmentLibrary';
import {
  buildPlatformGeometry,
  getPlatformSceneDimensions,
} from '../lib/platformGeometry';
import {
  DEFAULT_CAMERA_SETTINGS,
  DEFAULT_ENVIRONMENT_SETTINGS,
  DEFAULT_FLOOR_SETTINGS,
  DEFAULT_LIGHTING_SETTINGS,
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_SCENE_BACKDROP_SETTINGS,
  DEFAULT_TRANSFORM_SETTINGS,
  DEFAULT_VIEWER_SETTINGS,
  DEFAULT_WALL_SETTINGS,
  type CameraPreset,
  type CameraSettings,
  type EnvironmentPreset,
  type EnvironmentSettings,
  type FloorSettings,
  type LightingSettings,
  type LoadedModelStats,
  type ModelTransformSettings,
  type OrientationProfile,
  type PlatformSettings,
  type SceneBackdropSettings,
  type SourceUnit,
  type StudioBackdrop,
  type SurfaceTextureStatus,
  type ViewerSettings,
  type WallSettings,
} from '../types/model3d';

export interface ModelWorldBoundsSnapshot {
  width: number;
  height: number;
  depth: number;
  centerX: number;
  centerZ: number;
}

export interface FormaViewportHandle {
  captureCamera: () => CameraSettings;
  applyCamera: (settings: CameraSettings, immediate?: boolean) => void;
  resetToInitialCamera: () => void;
  framePreset: (preset: CameraPreset, immediate?: boolean) => void;
  toggleFullscreen: () => void;
  getModelWorldBounds: () => ModelWorldBoundsSnapshot | null;
  getPlatformTopY: () => number;
}

interface FormaViewport3DProps {
  mode?: 'studio' | 'editor' | 'visitor';
  modelObject: THREE.Group | null;
  animations?: THREE.AnimationClip[];
  stats: LoadedModelStats | null;
  modelLabel: string | null;
  sourceUnit: SourceUnit;
  scaleFactor: number;
  onSourceUnitChange: (unit: SourceUnit) => void;
  onScaleFactorChange: (scale: number) => void;
  onResetScale: () => void;
  transformSettings?: ModelTransformSettings;
  onTransformSettingsChange?: (next: ModelTransformSettings) => void;
  onResetTransform?: () => void;
  viewerSettings?: ViewerSettings;
  cameraSettings?: CameraSettings;
  lightingSettings?: LightingSettings;
  environmentSettings?: EnvironmentSettings;
  floorSettings?: FloorSettings;
  platformSettings?: PlatformSettings;
  wallSettings?: WallSettings;
  sceneBackdropSettings?: SceneBackdropSettings;
  onFloorTextureError?: (message: string | null) => void;
  onPlatformTextureError?: (message: string | null) => void;
  onWallTextureError?: (message: string | null) => void;
  onSceneBackdropError?: (message: string | null) => void;
  onFloorTextureStatus?: (status: SurfaceTextureStatus) => void;
  onPlatformTextureStatus?: (status: SurfaceTextureStatus) => void;
  onWallTextureStatus?: (status: SurfaceTextureStatus) => void;
  onSceneBackdropStatus?: (status: SurfaceTextureStatus) => void;
  onCameraMove?: (cam: CameraSettings) => void;
  onGridToggle?: (visible: boolean) => void;
  onModelBoundsChange?: (bounds: ModelWorldBoundsSnapshot | null) => void;
  isLoading: boolean;
  loadingLabel?: string;
  loadingPercent?: number;
  errorMessage?: string | null;
  onOpenUploadDrawer: () => void;
  hideEmptyAction?: boolean;
  hideTopInfo?: boolean;
}

const STL_COLOR_SWATCHES = [
  { label: 'Gris neutro', hex: '#9ca3af' },
  { label: 'Marfil estudio', hex: '#e2e8f0' },
  { label: 'Grafito', hex: '#334155' },
  { label: 'Azul técnico', hex: '#2563eb' },
  { label: 'Terracota', hex: '#c2410c' },
] as const;

const PROFILE_LABELS: Record<OrientationProfile, string> = {
  blender_z_up: 'Blender (Z-Up)',
  threejs_y_up: 'Three.js (Y-Up)',
  original: 'Original',
  custom: 'Personalizada',
};

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _controlsTargetPos = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

const FormaViewport3D = forwardRef<FormaViewportHandle, FormaViewport3DProps>(
  function FormaViewport3D(
    {
      mode = 'studio',
      modelObject,
      animations = [],
      stats,
      modelLabel,
      sourceUnit,
      scaleFactor,
      onSourceUnitChange,
      onScaleFactorChange,
      onResetScale,
      transformSettings,
      onTransformSettingsChange,
      onResetTransform,
      viewerSettings,
      cameraSettings,
      lightingSettings,
      environmentSettings,
      floorSettings,
      platformSettings,
      wallSettings,
      sceneBackdropSettings,
      onFloorTextureError,
      onPlatformTextureError,
      onWallTextureError,
      onSceneBackdropError,
      onFloorTextureStatus,
      onPlatformTextureStatus,
      onWallTextureStatus,
      onSceneBackdropStatus,
      onCameraMove,
      onGridToggle,
      onModelBoundsChange,
      isLoading,
      loadingLabel = 'Cargando modelo 3D...',
      loadingPercent = 0,
      errorMessage,
      onOpenUploadDrawer,
      hideEmptyAction = false,
      hideTopInfo = false,
    },
    ref,
  ) {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const mountRef = useRef<HTMLDivElement | null>(null);
    const sceneBackdropImgRef = useRef<HTMLImageElement | null>(null);

    const [internalShowGrid, setInternalShowGrid] = useState(true);
    const [wireframe, setWireframe] = useState(false);
    const [internalShadowsEnabled, setInternalShadowsEnabled] = useState(true);
    const [autoRotate, setAutoRotate] = useState(false);
    const [internalBackdrop, setInternalBackdrop] = useState<StudioBackdrop>('light');
    const [hudCollapsed, setHudCollapsed] = useState(false);
    const [transformPopoverOpen, setTransformPopoverOpen] = useState(false);
    const [contextLost, setContextLost] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);

    const activeTransform = transformSettings ?? DEFAULT_TRANSFORM_SETTINGS;
    const activeTransformRef = useRef<ModelTransformSettings>(activeTransform);
    activeTransformRef.current = activeTransform;
    const activeViewer = viewerSettings ?? {
      ...DEFAULT_VIEWER_SETTINGS,
      showGrid: internalShowGrid,
      shadowsEnabled: internalShadowsEnabled,
      backgroundPreset: internalBackdrop === 'dark' ? 'black' : 'light_gray',
      backgroundColor: internalBackdrop === 'dark' ? '#11141a' : '#f1f3f6',
      sourceUnit,
      scaleFactor,
    };
    const activeLighting = lightingSettings ?? DEFAULT_LIGHTING_SETTINGS;
    const activeLightingRef = useRef<LightingSettings>(activeLighting);
    activeLightingRef.current = activeLighting;
    const activeEnvironment = environmentSettings ?? DEFAULT_ENVIRONMENT_SETTINGS;
    const activeFloor = floorSettings ?? DEFAULT_FLOOR_SETTINGS;
    const activePlatform: PlatformSettings = platformSettings ?? {
      ...DEFAULT_PLATFORM_SETTINGS,
      visible: mode !== 'studio' && Boolean(platformSettings),
    };
    const activeWall = wallSettings ?? DEFAULT_WALL_SETTINGS;
    const activeSceneBackdrop = sceneBackdropSettings ?? DEFAULT_SCENE_BACKDROP_SETTINGS;

    const activeFloorRef = useRef<FloorSettings>(activeFloor);
    activeFloorRef.current = activeFloor;
    const activePlatformRef = useRef<PlatformSettings>(activePlatform);
    activePlatformRef.current = activePlatform;
    const activeWallRef = useRef<WallSettings>(activeWall);
    activeWallRef.current = activeWall;

    const resolvedSceneImageUrl = (() => {
      if (!activeSceneBackdrop.visible) return '';
      if (activeSceneBackdrop.customImageUrl?.trim()) {
        return activeSceneBackdrop.customImageUrl.trim();
      }
      if (activeSceneBackdrop.sceneId) {
        return getPhotoSceneById(activeSceneBackdrop.sceneId)?.imagePath ?? '';
      }
      return '';
    })();
    const renderableSceneImageUrl = resolvedSceneImageUrl
      ? getRenderableImageUrl(resolvedSceneImageUrl)
      : '';
    const hasActivePhotoBackdrop = Boolean(activeSceneBackdrop.visible && resolvedSceneImageUrl);
    const hasActivePhotoBackdropRef = useRef<boolean>(hasActivePhotoBackdrop);
    hasActivePhotoBackdropRef.current = hasActivePhotoBackdrop;

    const onFloorTextureErrorRef = useRef(onFloorTextureError);
    onFloorTextureErrorRef.current = onFloorTextureError;
    const onPlatformTextureErrorRef = useRef(onPlatformTextureError);
    onPlatformTextureErrorRef.current = onPlatformTextureError;
    const onWallTextureErrorRef = useRef(onWallTextureError);
    onWallTextureErrorRef.current = onWallTextureError;
    const onSceneBackdropErrorRef = useRef(onSceneBackdropError);
    onSceneBackdropErrorRef.current = onSceneBackdropError;

    const onFloorTextureStatusRef = useRef(onFloorTextureStatus);
    onFloorTextureStatusRef.current = onFloorTextureStatus;
    const onPlatformTextureStatusRef = useRef(onPlatformTextureStatus);
    onPlatformTextureStatusRef.current = onPlatformTextureStatus;
    const onWallTextureStatusRef = useRef(onWallTextureStatus);
    onWallTextureStatusRef.current = onWallTextureStatus;
    const onSceneBackdropStatusRef = useRef(onSceneBackdropStatus);
    onSceneBackdropStatusRef.current = onSceneBackdropStatus;

    const activeCameraRef = useRef<CameraSettings | undefined>(cameraSettings);
    activeCameraRef.current = cameraSettings;

    const onCameraMoveRef = useRef(onCameraMove);
    onCameraMoveRef.current = onCameraMove;
    const onModelBoundsChangeRef = useRef(onModelBoundsChange);
    onModelBoundsChangeRef.current = onModelBoundsChange;

    const bgHex = viewerSettings
      ? resolveBackgroundHex(viewerSettings.backgroundPreset, viewerSettings.backgroundColor)
      : internalBackdrop === 'dark'
        ? '#11141a'
        : '#f1f3f6';
    const isDarkBg = hasActivePhotoBackdrop ? false : isHexColorDark(bgHex);

    const effectiveShowGrid = viewerSettings ? viewerSettings.showGrid : internalShowGrid;
    const effectiveShadowsEnabled = viewerSettings
      ? viewerSettings.shadowsEnabled
      : internalShadowsEnabled;

    const sceneRef = useRef<{
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      renderer: THREE.WebGLRenderer;
      controls: OrbitControls;
      pivotGroup: THREE.Group;
      gridHelper: THREE.GridHelper;
      shadowPlane: THREE.Mesh;
      floorMesh: THREE.Mesh;
      floorMaterial: THREE.MeshStandardMaterial;
      floorTexture: THREE.Texture | null;
      floorTextureUrl: string;
      floorRequestToken: number;
      platformMesh: THREE.Mesh;
      platformTopMat: THREE.MeshStandardMaterial;
      platformSideMat: THREE.MeshStandardMaterial;
      platformTexture: THREE.Texture | null;
      platformSideTexture: THREE.Texture | null;
      platformTextureUrl: string;
      platformRequestToken: number;
      platformGeometrySignature: string;
      wallMesh: THREE.Mesh;
      wallMaterial: THREE.MeshStandardMaterial;
      wallBlurUniform: { value: number };
      wallTexture: THREE.Texture | null;
      wallTextureUrl: string;
      wallRequestToken: number;
      textureLoader: THREE.TextureLoader;
      keyLight: THREE.DirectionalLight;
      fillLight: THREE.DirectionalLight;
      hemiLight: THREE.HemisphereLight;
      envTexture: THREE.Texture | null;
      currentEnvPreset: EnvironmentPreset | null;
      mixer: THREE.AnimationMixer | null;
      isSoftwareGl: boolean;
      requestRender: (onFrameRendered?: () => void) => void;
      transitionActive: boolean;
      targetCamPos: THREE.Vector3;
      targetLookAt: THREE.Vector3;
      modelRadius: number;
      modelHeight: number;
      modelLocalCenterY: number;
      modelCenter: THREE.Vector3;
      modelWorldBounds: ModelWorldBoundsSnapshot | null;
      applyBackgroundHex: (hex: string) => void;
      applyFloorSettings: (settings: FloorSettings, shadowsActive: boolean) => void;
      applyPlatformSettings: (settings: PlatformSettings, shadowsActive: boolean) => void;
      syncModelBaseWithPlatform: () => void;
      applyWallSettings: (settings: WallSettings, shadowsActive: boolean) => void;
      applyEnvironmentPreset: (preset: EnvironmentPreset) => void;
      applyWireframe: (enabled: boolean) => void;
      framePreset: (preset: CameraPreset, immediate?: boolean) => void;
      applyCameraState: (cam: CameraSettings, immediate?: boolean) => void;
      captureCameraState: () => CameraSettings;
    } | null>(null);

    const originalWireframeMap = useRef<WeakMap<THREE.Material, boolean>>(new WeakMap());
    const lastModelRef = useRef<THREE.Group | null>(null);
    const lastUnitRef = useRef<SourceUnit>(sourceUnit);

    const handleToggleFullscreen = () => {
      const el = rootRef.current;
      if (!el) return;
      if (!document.fullscreenElement) {
        void el.requestFullscreen?.().catch(() => {});
      } else {
        void document.exitFullscreen?.().catch(() => {});
      }
    };

    useEffect(() => {
      const onFsChange = () => {
        setIsFullscreen(Boolean(document.fullscreenElement));
      };
      document.addEventListener('fullscreenchange', onFsChange);
      return () => document.removeEventListener('fullscreenchange', onFsChange);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        captureCamera: () => {
          if (!sceneRef.current) return DEFAULT_CAMERA_SETTINGS;
          return sceneRef.current.captureCameraState();
        },
        applyCamera: (settings, immediate = false) => {
          sceneRef.current?.applyCameraState(settings, immediate);
        },
        resetToInitialCamera: () => {
          const api = sceneRef.current;
          if (!api) return;
          if (activeCameraRef.current?.hasCustomInitialView) {
            api.applyCameraState(activeCameraRef.current, false);
          } else {
            api.framePreset('iso', false);
          }
        },
        framePreset: (preset, immediate = false) => {
          sceneRef.current?.framePreset(preset, immediate);
        },
        toggleFullscreen: handleToggleFullscreen,
        getModelWorldBounds: () => sceneRef.current?.modelWorldBounds ?? null,
        getPlatformTopY: () => {
          const p = activePlatformRef.current;
          if (!p.visible) return 0;
          const unitMult = p.dimensionUnit === 'mm' ? 0.001 : p.dimensionUnit === 'cm' ? 0.01 : 1;
          return p.elevation * unitMult + Math.max(0.005, p.thickness * unitMult);
        },
      }),
      [],
    );

    // Initialize Three.js Studio Viewport once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = activeViewer.exposure;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = activeViewer.shadowsEnabled && !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      if (hasActivePhotoBackdropRef.current) {
        scene.background = null;
        scene.fog = null;
        renderer.setClearColor(0x000000, 0);
      } else {
        scene.background = new THREE.Color(bgHex);
        scene.fog = new THREE.FogExp2(bgHex, 0.018);
        renderer.setClearColor(new THREE.Color(bgHex), 1);
      }

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremGenerator.compileEquirectangularShader();

      const generateEnvTexture = (preset: EnvironmentPreset): THREE.Texture => {
        const envScene = buildStudioEnvironmentScene(preset);
        const rt = pmremGenerator.fromScene(envScene, 0.04);
        disposeEnvironmentScene(envScene);
        return rt.texture;
      };

      const initialEnvTexture = generateEnvTexture(activeEnvironment.preset);
      scene.environment = initialEnvTexture;
      scene.environmentIntensity = activeEnvironment.intensity;
      scene.environmentRotation.set(
        0,
        THREE.MathUtils.degToRad(activeEnvironment.rotationDeg),
        0,
      );

      const camera = new THREE.PerspectiveCamera(
        activeCameraRef.current?.fov ?? 42,
        width / height,
        0.01,
        5000,
      );
      camera.position.set(3.2, 2.2, 3.6);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableRotate = true;
      controls.enableZoom = true;
      controls.enablePan = true;
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.autoRotate = false;
      controls.autoRotateSpeed = 1.4;
      controls.minDistance = 0.05;
      controls.maxDistance = 1000;
      controls.target.set(0, 0.6, 0);

      // Subtle ambient hemisphere base + calibrated Key & Fill directional lights
      const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 0.22);
      hemiLight.position.set(0, 20, 0);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(
        activeLighting.keyColor,
        activeLighting.keyEnabled ? activeLighting.keyIntensity : 0,
      );
      keyLight.castShadow =
        activeLighting.keyEnabled && activeLighting.keyCastShadows && !isSoftwareGl;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.02;
      keyLight.shadow.radius = activeViewer.shadowSoftness;
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 40;
      keyLight.shadow.camera.left = -4;
      keyLight.shadow.camera.right = 4;
      keyLight.shadow.camera.top = 4;
      keyLight.shadow.camera.bottom = -4;
      scene.add(keyLight);
      scene.add(keyLight.target);

      const fillLight = new THREE.DirectionalLight(
        activeLighting.fillColor,
        activeLighting.fillEnabled ? activeLighting.fillIntensity : 0,
      );
      fillLight.castShadow = false;
      scene.add(fillLight);
      scene.add(fillLight.target);

      // Independent Physical Studio Floor Mesh at Y = 0 (never part of user model geometry)
      const floorMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color(activeFloorRef.current.color),
        roughness: activeFloorRef.current.roughness,
        metalness: activeFloorRef.current.metalness,
        envMapIntensity: activeFloorRef.current.reflectivity,
      });
      const floorGeometry = new THREE.PlaneGeometry(1, 1, 1, 1);
      const floorMesh = new THREE.Mesh(floorGeometry, floorMaterial);
      floorMesh.name = 'FORMA_Studio_Floor';
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = 0;
      floorMesh.scale.set(28, 28, 1);
      floorMesh.castShadow = false;
      floorMesh.receiveShadow =
        activeViewer.shadowsEnabled &&
        activeLighting.keyEnabled &&
        activeLighting.keyCastShadows &&
        !isSoftwareGl;
      floorMesh.visible = activeFloorRef.current.visible;
      scene.add(floorMesh);

      // Transparent shadow catcher (used only when physical floor is hidden)
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(400, 400),
        new THREE.ShadowMaterial({ opacity: activeViewer.shadowIntensity }),
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = -0.001;
      shadowPlane.receiveShadow = true;
      shadowPlane.visible = !activeFloorRef.current.visible && floorMesh.receiveShadow;
      scene.add(shadowPlane);

      // Independent Configurable 3D Presentation Platform Mesh (extruded geometry + dual top/side materials)
      const initPlatform = activePlatformRef.current;
      const initPlatformDims = getPlatformSceneDimensions(initPlatform);
      const buildPlatformGeomSignature = (s: PlatformSettings) =>
        [
          s.shape,
          s.dimensionUnit,
          s.width,
          s.depth,
          s.thickness,
          s.edgeStyle,
          s.cornerRadius,
          s.organicLobes,
          s.organicIrregularity,
        ].join('|');

      const platformTopMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(initPlatform.color || '#ffffff'),
        roughness: initPlatform.roughness,
        metalness: initPlatform.metalness,
        envMapIntensity: initPlatform.reflectivity,
      });
      const platformSideMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(initPlatform.color || '#ffffff'),
        roughness: Math.min(1, initPlatform.roughness + 0.08),
        metalness: initPlatform.metalness,
        envMapIntensity: initPlatform.reflectivity * 0.85,
      });
      const platformGeometry = buildPlatformGeometry(initPlatform);
      const platformMesh = new THREE.Mesh(platformGeometry, [platformTopMat, platformSideMat]);
      platformMesh.name = 'FORMA_Display_Platform';
      platformMesh.position.set(
        initPlatformDims.posXM,
        Math.abs(initPlatformDims.elevationM) < 0.0001 ? 0.0005 : initPlatformDims.elevationM,
        initPlatformDims.posZM,
      );
      platformMesh.rotation.y = THREE.MathUtils.degToRad(initPlatform.rotationDeg || 0);
      platformMesh.visible = initPlatform.visible;
      platformMesh.castShadow = initPlatform.visible && initPlatform.castShadow && floorMesh.receiveShadow;
      platformMesh.receiveShadow = initPlatform.visible && initPlatform.receiveShadow && floorMesh.receiveShadow;
      scene.add(platformMesh);

      // Independent Vertical Studio Wall Mesh (FrontSide only so 360° back orbit never blocks model)
      const wallBlurUniform = {
        value: Math.max(0, Math.min(1, (activeWallRef.current.blur || 0) / 100)),
      };
      const wallMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color(activeWallRef.current.color),
        roughness: activeWallRef.current.roughness,
        metalness: activeWallRef.current.metalness,
        envMapIntensity: activeWallRef.current.reflectivity,
        side: THREE.FrontSide,
      });
      wallMaterial.customProgramCacheKey = () => 'forma_wall_blur_v1';
      wallMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.uWallBlur = wallBlurUniform;
        shader.fragmentShader =
          'uniform float uWallBlur;\n' +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
              vec4 sampledDiffuseColor;
              if ( uWallBlur > 0.005 ) {
                float r = uWallBlur * 0.022;
                vec4 c = texture2D( map, vMapUv ) * 0.20;
                c += texture2D( map, vMapUv + vec2( r, 0.0 ) ) * 0.10;
                c += texture2D( map, vMapUv + vec2( -r, 0.0 ) ) * 0.10;
                c += texture2D( map, vMapUv + vec2( 0.0, r ) ) * 0.10;
                c += texture2D( map, vMapUv + vec2( 0.0, -r ) ) * 0.10;
                c += texture2D( map, vMapUv + vec2( r * 0.707, r * 0.707 ) ) * 0.10;
                c += texture2D( map, vMapUv + vec2( -r * 0.707, r * 0.707 ) ) * 0.10;
                c += texture2D( map, vMapUv + vec2( r * 0.707, -r * 0.707 ) ) * 0.10;
                c += texture2D( map, vMapUv + vec2( -r * 0.707, -r * 0.707 ) ) * 0.10;
                sampledDiffuseColor = c;
              } else {
                sampledDiffuseColor = texture2D( map, vMapUv );
              }
              diffuseColor *= sampledDiffuseColor;
            #endif`,
          );
      };
      const wallGeometry = new THREE.PlaneGeometry(1, 1, 1, 1);
      const wallMesh = new THREE.Mesh(wallGeometry, wallMaterial);
      wallMesh.name = 'FORMA_Studio_Wall';
      wallMesh.scale.set(28, 13.5, 1);
      wallMesh.position.set(0, 13.5 * 0.5, -4.8);
      wallMesh.castShadow = false;
      wallMesh.receiveShadow = floorMesh.receiveShadow && activeWallRef.current.visible;
      wallMesh.visible = activeWallRef.current.visible;
      scene.add(wallMesh);

      const gridHelper = new THREE.GridHelper(12, 24, 0x94a3b8, 0xdbe0e8);
      gridHelper.position.y = 0.003;
      const gridMats = Array.isArray(gridHelper.material)
        ? gridHelper.material
        : [gridHelper.material];
      gridMats.forEach((m) => {
        m.transparent = true;
        m.opacity = 0.52;
        m.depthWrite = false;
        m.polygonOffset = true;
        m.polygonOffsetFactor = -1;
        m.polygonOffsetUnits = -1;
      });
      scene.add(gridHelper);

      const textureLoader = new THREE.TextureLoader();
      textureLoader.setCrossOrigin('anonymous');

      const pivotGroup = new THREE.Group();
      pivotGroup.name = 'FORMA_Model_Pivot';
      scene.add(pivotGroup);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let lastTime = performance.now();
      let disposed = false;
      const postRenderQueue: Array<() => void> = [];

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) return;
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 80);
            }
          };
          frameId = window.setTimeout(poll, 5);
        } else {
          frameId = window.setTimeout(cb, 80);
        }
      };

      const targetCamPos = new THREE.Vector3(3.2, 2.2, 3.6);
      const targetLookAt = new THREE.Vector3(0, 0.6, 0);

      const requestRender = (onFrameRendered?: () => void) => {
        if (disposed) return;
        if (onFrameRendered) {
          postRenderQueue.push(onFrameRendered);
        }
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;

        frameId = requestAnimationFrame((now) => {
          if (disposed) return;
          renderDirty = false;
          const callbacksToFlush = postRenderQueue.splice(0, postRenderQueue.length);
          const delta = Math.min((now - lastTime) / 1000, 0.1);
          lastTime = now;

          const api = sceneRef.current;
          let needsAnotherFrame = false;

          if (api) {
            if (api.mixer) {
              api.mixer.update(delta);
              needsAnotherFrame = true;
            }

            if (api.transitionActive) {
              if (api.isSoftwareGl) {
                camera.position.copy(api.targetCamPos);
                controls.target.copy(api.targetLookAt);
                api.transitionActive = false;
              } else {
                const lambda = 10;
                camera.position.x = THREE.MathUtils.damp(
                  camera.position.x,
                  api.targetCamPos.x,
                  lambda,
                  delta,
                );
                camera.position.y = THREE.MathUtils.damp(
                  camera.position.y,
                  api.targetCamPos.y,
                  lambda,
                  delta,
                );
                camera.position.z = THREE.MathUtils.damp(
                  camera.position.z,
                  api.targetCamPos.z,
                  lambda,
                  delta,
                );
                controls.target.x = THREE.MathUtils.damp(
                  controls.target.x,
                  api.targetLookAt.x,
                  lambda,
                  delta,
                );
                controls.target.y = THREE.MathUtils.damp(
                  controls.target.y,
                  api.targetLookAt.y,
                  lambda,
                  delta,
                );
                controls.target.z = THREE.MathUtils.damp(
                  controls.target.z,
                  api.targetLookAt.z,
                  lambda,
                  delta,
                );

                const distCam = camera.position.distanceTo(api.targetCamPos);
                const distTarget = controls.target.distanceTo(api.targetLookAt);
                if (distCam < 0.002 && distTarget < 0.002) {
                  camera.position.copy(api.targetCamPos);
                  controls.target.copy(api.targetLookAt);
                  api.transitionActive = false;
                } else {
                  needsAnotherFrame = true;
                }
              }
            }

            if (controls.autoRotate && !api.isSoftwareGl) {
              needsAnotherFrame = true;
            }
          }

          const changed = controls.update();
          if (changed && !isSoftwareGl) {
            needsAnotherFrame = true;
          }

          renderer.render(scene, camera);

          const done = () => {
            renderBusy = false;
            callbacksToFlush.forEach((fn) => {
              try {
                fn();
              } catch {
                // Ignore status listener error
              }
            });
            if (renderDirty || needsAnotherFrame || postRenderQueue.length > 0) {
              requestRender();
            }
          };

          if (isSoftwareGl) {
            afterDraw(done);
          } else {
            done();
          }
        });
      };

      const captureCameraState = (): CameraSettings => {
        const dist = camera.position.distanceTo(controls.target);
        return {
          position: [round4(camera.position.x), round4(camera.position.y), round4(camera.position.z)],
          target: [round4(controls.target.x), round4(controls.target.y), round4(controls.target.z)],
          distance: Math.max(0.01, round4(dist)),
          fov: Math.round(camera.fov),
          hasCustomInitialView: true,
        };
      };

      let cameraReportTimer = 0;
      const emitCameraMove = () => {
        if (!onCameraMoveRef.current) return;
        window.clearTimeout(cameraReportTimer);
        cameraReportTimer = window.setTimeout(() => {
          onCameraMoveRef.current?.(captureCameraState());
        }, 90);
      };

      const onControlsStart = () => {
        if (sceneRef.current) {
          sceneRef.current.transitionActive = false;
        }
      };
      const onControlsChange = () => {
        requestRender();
        emitCameraMove();
      };
      controls.addEventListener('start', onControlsStart);
      controls.addEventListener('change', onControlsChange);

      const applyCameraState = (cam: CameraSettings, immediate = false) => {
        const api = sceneRef.current;
        if (!api) return;

        const targetPos = new THREE.Vector3(cam.position[0], cam.position[1], cam.position[2]);
        const targetLook = new THREE.Vector3(cam.target[0], cam.target[1], cam.target[2]);

        const nextFov = Math.max(15, Math.min(100, cam.fov || 42));
        if (Math.abs(camera.fov - nextFov) > 0.1) {
          camera.fov = nextFov;
        }

        const radius = Math.max(api.modelRadius, 0.25);
        const dist = Math.max(targetPos.distanceTo(targetLook), 0.1);
        camera.near = Math.max(Math.min(dist, radius) * 0.002, 0.002);
        camera.far = Math.max(dist * 60, radius * 80, 500);
        camera.updateProjectionMatrix();

        controls.minDistance = Math.max(radius * 0.1, 0.01);
        controls.maxDistance = Math.max(dist * 14, radius * 20, 100);

        if (immediate || api.isSoftwareGl) {
          camera.position.copy(targetPos);
          controls.target.copy(targetLook);
          api.transitionActive = false;
        } else {
          api.targetCamPos.copy(targetPos);
          api.targetLookAt.copy(targetLook);
          api.transitionActive = true;
        }
        requestRender();
      };

      const framePreset = (preset: CameraPreset, immediate = false) => {
        const api = sceneRef.current;
        if (!api) return;
        const radius = Math.max(api.modelRadius, 0.25);
        const lookX = api.modelCenter.x;
        const lookY = api.modelCenter.y;
        const lookZ = api.modelCenter.z;
        const fovRad = THREE.MathUtils.degToRad(camera.fov);
        const fitDist = (radius / Math.sin(fovRad / 2)) * 1.15;

        _controlsTargetPos.set(lookX, lookY, lookZ);

        switch (preset) {
          case 'front':
            _camTargetPos.set(lookX, lookY, lookZ + fitDist);
            break;
          case 'side':
            _camTargetPos.set(lookX + fitDist, lookY, lookZ);
            break;
          case 'top':
            _camTargetPos.set(lookX, lookY + fitDist, lookZ + 0.001);
            break;
          case 'iso':
          case 'fit':
          default:
            _camTargetPos.set(
              lookX + fitDist * 0.68,
              lookY + fitDist * 0.45,
              lookZ + fitDist * 0.72,
            );
            break;
        }

        camera.near = Math.max(fitDist * 0.001, 0.002);
        camera.far = Math.max(fitDist * 80, 500);
        camera.updateProjectionMatrix();

        controls.minDistance = Math.max(radius * 0.12, 0.01);
        controls.maxDistance = Math.max(fitDist * 14, 100);

        if (immediate || api.isSoftwareGl) {
          camera.position.copy(_camTargetPos);
          controls.target.copy(_controlsTargetPos);
          api.transitionActive = false;
        } else {
          api.targetCamPos.copy(_camTargetPos);
          api.targetLookAt.copy(_controlsTargetPos);
          api.transitionActive = true;
        }
        requestRender();
        emitCameraMove();
      };

      const applyBackgroundHex = (hex: string) => {
        const bg = new THREE.Color(hex);
        if (hasActivePhotoBackdropRef.current) {
          scene.background = null;
          scene.fog = null;
          renderer.setClearColor(0x000000, 0);
        } else {
          scene.background = bg;
          const radius = sceneRef.current ? Math.max(sceneRef.current.modelRadius, 0.5) : 1.5;
          const fogDensity = Math.max(0.002, Math.min(0.032, 0.024 / (radius / 1.5)));
          scene.fog = new THREE.FogExp2(bg.getHex(), fogDensity);
          renderer.setClearColor(bg, 1);
        }

        const dark = hasActivePhotoBackdropRef.current ? false : isHexColorDark(hex);
        const gridColor = dark ? 0x475569 : 0x94a3b8;
        const mats = Array.isArray(gridHelper.material)
          ? gridHelper.material
          : [gridHelper.material];
        if (mats[0]) {
          (mats[0] as THREE.LineBasicMaterial).color.setHex(gridColor);
        }
        requestRender();
      };

      const applyFloorTextureUv = (tex: THREE.Texture, settings: FloorSettings) => {
        const img = tex.image as { width?: number; height?: number } | undefined;
        const uv = computeFloorUvTransform(
          settings,
          img?.width ?? 1024,
          img?.height ?? 1024,
        );
        const wrap = uv.wrapMode === 'clamp' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        tex.wrapS = wrap;
        tex.wrapT = wrap;
        tex.repeat.set(uv.repeatX, uv.repeatY);
        tex.offset.set(uv.offsetX, uv.offsetY);
        tex.center.set(0.5, 0.5);
        tex.rotation = uv.rotationRad;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        tex.needsUpdate = true;
      };

      const TEXTURE_LOAD_ERROR_MSG =
        'No se pudo cargar esta imagen. Comprobá su disponibilidad o seleccioná otra.';

      const hasValidTexImage = (tex: THREE.Texture): boolean => {
        const img = tex.image as { width?: number; height?: number } | undefined;
        return Boolean(img && typeof img.width === 'number' && img.width > 0 && typeof img.height === 'number' && img.height > 0);
      };

      const applyFloorSettings = (settings: FloorSettings, shadowsActive: boolean) => {
        const api = sceneRef.current;
        if (!api) return;

        api.floorMesh.visible = settings.visible;
        api.floorMesh.receiveShadow = shadowsActive && settings.visible;
        api.shadowPlane.visible = shadowsActive && !settings.visible;

        api.floorMaterial.roughness = Math.max(0, Math.min(1, settings.roughness));
        api.floorMaterial.metalness = Math.max(0, Math.min(1, settings.metalness));
        api.floorMaterial.envMapIntensity = Math.max(0, Math.min(2, settings.reflectivity));

        if (!settings.visible || settings.mode === 'solid') {
          onFloorTextureErrorRef.current?.(null);
          onFloorTextureStatusRef.current?.({ status: 'idle', targetUrl: '' });
          api.floorMaterial.map = null;
          api.floorMaterial.color.set(settings.color || '#e5e7eb');
          api.floorMaterial.needsUpdate = true;
          requestRender();
          return;
        }

        let targetUrl = '';
        let fallbackHex = settings.color || '#e5e7eb';

        if (settings.mode === 'material') {
          const matDef = getFloorMaterialById(settings.materialId);
          if (matDef) {
            targetUrl = matDef.texturePath;
            fallbackHex = matDef.fallbackColor;
          }
        } else if (settings.mode === 'custom') {
          targetUrl = (settings.customTextureUrl || '').trim();
        }

        if (!targetUrl) {
          onFloorTextureErrorRef.current?.(null);
          onFloorTextureStatusRef.current?.({ status: 'idle', targetUrl: '' });
          api.floorMaterial.map = null;
          api.floorMaterial.color.set(fallbackHex);
          api.floorMaterial.needsUpdate = true;
          requestRender();
          return;
        }

        // Fast path: reuse already loaded GPU texture when adjusting sliders/UVs
        if (api.floorTexture && api.floorTextureUrl === targetUrl && hasValidTexImage(api.floorTexture)) {
          onFloorTextureErrorRef.current?.(null);
          onFloorTextureStatusRef.current?.({ status: 'loaded', targetUrl });
          applyFloorTextureUv(api.floorTexture, settings);
          api.floorMaterial.map = api.floorTexture;
          api.floorMaterial.color.setHex(0xffffff);
          api.floorMaterial.needsUpdate = true;
          requestRender(() => {
            if (!disposed) {
              onFloorTextureStatusRef.current?.({ status: 'applied', targetUrl });
            }
          });
          return;
        }

        const loadUrl = getRenderableImageUrl(targetUrl);
        const token = ++api.floorRequestToken;
        onFloorTextureStatusRef.current?.({ status: 'loading', targetUrl });
        if (!api.floorMaterial.map) {
          api.floorMaterial.color.set(fallbackHex);
        }

        const handleFloorError = () => {
          if (disposed || !sceneRef.current || sceneRef.current.floorRequestToken !== token) {
            return;
          }
          onFloorTextureErrorRef.current?.(TEXTURE_LOAD_ERROR_MSG);
          onFloorTextureStatusRef.current?.({
            status: 'error',
            targetUrl,
            message: TEXTURE_LOAD_ERROR_MSG,
          });
          sceneRef.current.floorMaterial.map = null;
          sceneRef.current.floorMaterial.color.set(fallbackHex);
          sceneRef.current.floorMaterial.needsUpdate = true;
          requestRender();
        };

        api.textureLoader.load(
          loadUrl,
          (loadedTex) => {
            if (disposed || !sceneRef.current || sceneRef.current.floorRequestToken !== token) {
              loadedTex.dispose();
              return;
            }
            if (!hasValidTexImage(loadedTex)) {
              loadedTex.dispose();
              handleFloorError();
              return;
            }
            onFloorTextureErrorRef.current?.(null);
            onFloorTextureStatusRef.current?.({ status: 'loaded', targetUrl });
            applyFloorTextureUv(loadedTex, activeFloorRef.current);

            const prevTex = sceneRef.current.floorTexture;
            sceneRef.current.floorTexture = loadedTex;
            sceneRef.current.floorTextureUrl = targetUrl;

            sceneRef.current.floorMaterial.map = loadedTex;
            sceneRef.current.floorMaterial.color.setHex(0xffffff);
            sceneRef.current.floorMaterial.needsUpdate = true;

            if (prevTex && prevTex !== loadedTex) {
              prevTex.dispose();
            }
            requestRender(() => {
              if (!disposed && sceneRef.current && sceneRef.current.floorRequestToken === token) {
                onFloorTextureStatusRef.current?.({ status: 'applied', targetUrl });
              }
            });
          },
          undefined,
          handleFloorError,
        );
      };

      const applyPlatformTextureUv = (
        tex: THREE.Texture,
        settings: PlatformSettings,
        surface: 'top' | 'side',
      ) => {
        const img = tex.image as { width?: number; height?: number } | undefined;
        const uv = computeFloorUvTransform(
          {
            textureScale: settings.textureScale,
            repeatX: settings.repeatX,
            repeatY: settings.repeatY,
            rotationDeg: settings.textureRotationDeg,
            textureFit: surface === 'side' && settings.textureFit === 'fit' ? 'repeat' : settings.textureFit,
          },
          img?.width ?? 1024,
          img?.height ?? 1024,
        );
        const wrap = uv.wrapMode === 'clamp' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        tex.wrapS = wrap;
        tex.wrapT = wrap;
        tex.repeat.set(uv.repeatX, uv.repeatY);
        tex.offset.set(uv.offsetX, uv.offsetY);
        tex.center.set(0.5, 0.5);
        tex.rotation = uv.rotationRad;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        tex.needsUpdate = true;
      };

      const syncModelBaseWithPlatform = () => {
        const api = sceneRef.current;
        if (!api) return;
        const hasModel = api.pivotGroup.children.length > 0;
        const dims = getPlatformSceneDimensions(activePlatformRef.current);
        const targetPivotY =
          hasModel && activeTransformRef.current.alignToBase ? dims.topSurfaceY : 0;
        api.pivotGroup.position.set(0, targetPivotY, 0);
        api.pivotGroup.updateMatrixWorld(true);

        if (!hasModel) {
          api.modelWorldBounds = null;
          onModelBoundsChangeRef.current?.(null);
          return;
        }

        _box.setFromObject(api.pivotGroup);
        _box.getSize(_size);
        _box.getCenter(_center);

        api.modelCenter.set(_center.x, targetPivotY + api.modelLocalCenterY, _center.z);
        api.modelWorldBounds = {
          width: _size.x,
          height: _size.y,
          depth: _size.z,
          centerX: _center.x,
          centerZ: _center.z,
        };
        onModelBoundsChangeRef.current?.(api.modelWorldBounds);

        const d = Math.max(api.modelRadius * 1.45, 2);
        const lightDist = d * 2.8;
        const keyPos = computeSphericalLightPosition(
          api.modelCenter,
          activeLightingRef.current.keyAzimuth,
          activeLightingRef.current.keyElevation,
          lightDist,
        );
        api.keyLight.target.position.copy(api.modelCenter);
        api.keyLight.target.updateMatrixWorld();
        api.keyLight.position.set(keyPos.x, keyPos.y, keyPos.z);

        const fillPos = computeFillLightPosition(
          api.modelCenter,
          activeLightingRef.current.keyAzimuth,
          activeLightingRef.current.keyElevation,
          lightDist,
        );
        api.fillLight.target.position.copy(api.modelCenter);
        api.fillLight.target.updateMatrixWorld();
        api.fillLight.position.set(fillPos.x, fillPos.y, fillPos.z);
      };

      const applyPlatformSettings = (settings: PlatformSettings, shadowsActive: boolean) => {
        const api = sceneRef.current;
        if (!api) return;

        const dims = getPlatformSceneDimensions(settings);
        const nextSig = buildPlatformGeomSignature(settings);
        if (api.platformGeometrySignature !== nextSig) {
          const nextGeom = buildPlatformGeometry(settings);
          api.platformMesh.geometry.dispose();
          api.platformMesh.geometry = nextGeom;
          api.platformGeometrySignature = nextSig;
        }

        api.platformMesh.visible = settings.visible;
        api.platformMesh.position.set(
          dims.posXM,
          Math.abs(dims.elevationM) < 0.0001 ? 0.0005 : dims.elevationM,
          dims.posZM,
        );
        api.platformMesh.rotation.y = THREE.MathUtils.degToRad(settings.rotationDeg || 0);
        api.platformMesh.castShadow = settings.visible && settings.castShadow && shadowsActive;
        api.platformMesh.receiveShadow = settings.visible && settings.receiveShadow && shadowsActive;

        const r = Math.max(0, Math.min(1, settings.roughness));
        const m = Math.max(0, Math.min(1, settings.metalness));
        const env = Math.max(0, Math.min(2, settings.reflectivity));
        api.platformTopMat.roughness = r;
        api.platformTopMat.metalness = m;
        api.platformTopMat.envMapIntensity = env;
        api.platformSideMat.roughness = Math.min(1, r + 0.08);
        api.platformSideMat.metalness = m;
        api.platformSideMat.envMapIntensity = env * 0.85;

        syncModelBaseWithPlatform();

        if (!settings.visible || settings.mode === 'solid') {
          onPlatformTextureErrorRef.current?.(null);
          onPlatformTextureStatusRef.current?.({ status: 'idle', targetUrl: '' });
          api.platformTopMat.map = null;
          api.platformSideMat.map = null;
          const solidHex = settings.color || '#ffffff';
          api.platformTopMat.color.set(solidHex);
          api.platformSideMat.color.set(solidHex).offsetHSL(0, 0, -0.04);
          api.platformTopMat.needsUpdate = true;
          api.platformSideMat.needsUpdate = true;
          requestRender();
          return;
        }

        let targetUrl = '';
        let fallbackHex = settings.color || '#eae7e1';

        if (settings.mode === 'material') {
          const matDef = getFloorMaterialById(settings.materialId);
          if (matDef) {
            targetUrl = matDef.texturePath;
            fallbackHex = matDef.fallbackColor;
          }
        } else if (settings.mode === 'custom') {
          targetUrl = (settings.customTextureUrl || '').trim();
        }

        if (!targetUrl) {
          onPlatformTextureErrorRef.current?.(null);
          onPlatformTextureStatusRef.current?.({ status: 'idle', targetUrl: '' });
          api.platformTopMat.map = null;
          api.platformSideMat.map = null;
          api.platformTopMat.color.set(fallbackHex);
          api.platformSideMat.color.set(fallbackHex).offsetHSL(0, 0, -0.04);
          api.platformTopMat.needsUpdate = true;
          api.platformSideMat.needsUpdate = true;
          requestRender();
          return;
        }

        if (
          api.platformTexture &&
          api.platformTextureUrl === targetUrl &&
          hasValidTexImage(api.platformTexture)
        ) {
          onPlatformTextureErrorRef.current?.(null);
          onPlatformTextureStatusRef.current?.({ status: 'loaded', targetUrl });
          applyPlatformTextureUv(api.platformTexture, settings, 'top');
          api.platformTopMat.map = api.platformTexture;
          api.platformSideMat.map = null;
          api.platformTopMat.color.setHex(0xffffff);
          api.platformSideMat.color.set(fallbackHex).offsetHSL(0, 0, -0.06);
          api.platformTopMat.needsUpdate = true;
          api.platformSideMat.needsUpdate = true;
          requestRender(() => {
            if (!disposed) {
              onPlatformTextureStatusRef.current?.({ status: 'applied', targetUrl });
            }
          });
          return;
        }

        const loadUrl = getRenderableImageUrl(targetUrl);
        const token = ++api.platformRequestToken;
        onPlatformTextureStatusRef.current?.({ status: 'loading', targetUrl });
        if (!api.platformTopMat.map) {
          api.platformTopMat.color.set(fallbackHex);
          api.platformSideMat.color.set(fallbackHex).offsetHSL(0, 0, -0.06);
        }

        const handlePlatformError = () => {
          if (disposed || !sceneRef.current || sceneRef.current.platformRequestToken !== token) {
            return;
          }
          onPlatformTextureErrorRef.current?.(TEXTURE_LOAD_ERROR_MSG);
          onPlatformTextureStatusRef.current?.({
            status: 'error',
            targetUrl,
            message: TEXTURE_LOAD_ERROR_MSG,
          });
          sceneRef.current.platformTopMat.map = null;
          sceneRef.current.platformSideMat.map = null;
          sceneRef.current.platformTopMat.color.set(fallbackHex);
          sceneRef.current.platformSideMat.color.set(fallbackHex).offsetHSL(0, 0, -0.04);
          sceneRef.current.platformTopMat.needsUpdate = true;
          sceneRef.current.platformSideMat.needsUpdate = true;
          requestRender();
        };

        api.textureLoader.load(
          loadUrl,
          (loadedTex) => {
            if (disposed || !sceneRef.current || sceneRef.current.platformRequestToken !== token) {
              loadedTex.dispose();
              return;
            }
            if (!hasValidTexImage(loadedTex)) {
              loadedTex.dispose();
              handlePlatformError();
              return;
            }
            onPlatformTextureErrorRef.current?.(null);
            onPlatformTextureStatusRef.current?.({ status: 'loaded', targetUrl });

            // Apply texture exclusively to top cap material, keeping side bevel clean and coordinated
            applyPlatformTextureUv(loadedTex, activePlatformRef.current, 'top');

            const prevTop = sceneRef.current.platformTexture;
            const prevSide = sceneRef.current.platformSideTexture;
            sceneRef.current.platformTexture = loadedTex;
            sceneRef.current.platformSideTexture = null;
            sceneRef.current.platformTextureUrl = targetUrl;

            sceneRef.current.platformTopMat.map = loadedTex;
            sceneRef.current.platformSideMat.map = null;
            sceneRef.current.platformTopMat.color.setHex(0xffffff);
            sceneRef.current.platformSideMat.color.set(fallbackHex).offsetHSL(0, 0, -0.06);
            sceneRef.current.platformTopMat.needsUpdate = true;
            sceneRef.current.platformSideMat.needsUpdate = true;

            if (prevTop && prevTop !== loadedTex) prevTop.dispose();
            if (prevSide) prevSide.dispose();

            requestRender(() => {
              if (
                !disposed &&
                sceneRef.current &&
                sceneRef.current.platformRequestToken === token
              ) {
                onPlatformTextureStatusRef.current?.({ status: 'applied', targetUrl });
              }
            });
          },
          undefined,
          handlePlatformError,
        );
      };

      const applyWallTextureUv = (tex: THREE.Texture, settings: WallSettings) => {
        const img = tex.image as { width?: number; height?: number } | undefined;
        const api = sceneRef.current;
        const wallAspect = api
          ? Math.max(0.25, api.wallMesh.scale.x / Math.max(api.wallMesh.scale.y, 0.1))
          : 28 / 13.5;
        const uv = computeSurfaceUvTransform(
          settings,
          img?.width ?? 1024,
          img?.height ?? 1024,
          wallAspect,
        );
        const wrap = uv.wrapMode === 'clamp' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        tex.wrapS = wrap;
        tex.wrapT = wrap;
        tex.repeat.set(uv.repeatX, uv.repeatY);
        tex.offset.set(uv.offsetX, uv.offsetY);
        tex.center.set(0.5, 0.5);
        tex.rotation = uv.rotationRad;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        tex.needsUpdate = true;
      };

      const applyWallSettings = (settings: WallSettings, shadowsActive: boolean) => {
        const api = sceneRef.current;
        if (!api) return;

        api.wallMesh.visible = settings.visible;
        api.wallMesh.receiveShadow = shadowsActive && settings.visible;

        api.wallMaterial.roughness = Math.max(0, Math.min(1, settings.roughness));
        api.wallMaterial.metalness = Math.max(0, Math.min(1, settings.metalness));
        api.wallMaterial.envMapIntensity = Math.max(0, Math.min(2, settings.reflectivity));
        api.wallBlurUniform.value = Math.max(0, Math.min(1, (settings.blur || 0) / 100));

        if (!settings.visible || settings.mode === 'solid') {
          onWallTextureErrorRef.current?.(null);
          onWallTextureStatusRef.current?.({ status: 'idle', targetUrl: '' });
          api.wallMaterial.map = null;
          api.wallMaterial.color.set(settings.color || '#faf6f0');
          api.wallMaterial.needsUpdate = true;
          requestRender();
          return;
        }

        let targetUrl = '';
        let fallbackHex = settings.color || '#faf6f0';

        if (settings.mode === 'material') {
          const matDef = getWallMaterialById(settings.materialId);
          if (matDef) {
            targetUrl = matDef.texturePath;
            fallbackHex = matDef.fallbackColor;
          }
        } else if (settings.mode === 'custom') {
          targetUrl = (settings.customTextureUrl || '').trim();
        }

        if (!targetUrl) {
          onWallTextureErrorRef.current?.(null);
          onWallTextureStatusRef.current?.({ status: 'idle', targetUrl: '' });
          api.wallMaterial.map = null;
          api.wallMaterial.color.set(fallbackHex);
          api.wallMaterial.needsUpdate = true;
          requestRender();
          return;
        }

        if (
          api.wallTexture &&
          api.wallTextureUrl === targetUrl &&
          hasValidTexImage(api.wallTexture)
        ) {
          onWallTextureErrorRef.current?.(null);
          onWallTextureStatusRef.current?.({ status: 'loaded', targetUrl });
          applyWallTextureUv(api.wallTexture, settings);
          api.wallMaterial.map = api.wallTexture;
          api.wallMaterial.color.setHex(0xffffff);
          api.wallMaterial.needsUpdate = true;
          requestRender(() => {
            if (!disposed) {
              onWallTextureStatusRef.current?.({ status: 'applied', targetUrl });
            }
          });
          return;
        }

        const loadUrl = getRenderableImageUrl(targetUrl);
        const token = ++api.wallRequestToken;
        onWallTextureStatusRef.current?.({ status: 'loading', targetUrl });
        if (!api.wallMaterial.map) {
          api.wallMaterial.color.set(fallbackHex);
        }

        const handleWallError = () => {
          if (disposed || !sceneRef.current || sceneRef.current.wallRequestToken !== token) {
            return;
          }
          onWallTextureErrorRef.current?.(TEXTURE_LOAD_ERROR_MSG);
          onWallTextureStatusRef.current?.({
            status: 'error',
            targetUrl,
            message: TEXTURE_LOAD_ERROR_MSG,
          });
          sceneRef.current.wallMaterial.map = null;
          sceneRef.current.wallMaterial.color.set(fallbackHex);
          sceneRef.current.wallMaterial.needsUpdate = true;
          requestRender();
        };

        api.textureLoader.load(
          loadUrl,
          (loadedTex) => {
            if (disposed || !sceneRef.current || sceneRef.current.wallRequestToken !== token) {
              loadedTex.dispose();
              return;
            }
            if (!hasValidTexImage(loadedTex)) {
              loadedTex.dispose();
              handleWallError();
              return;
            }
            onWallTextureErrorRef.current?.(null);
            onWallTextureStatusRef.current?.({ status: 'loaded', targetUrl });
            applyWallTextureUv(loadedTex, activeWallRef.current);

            const prevTex = sceneRef.current.wallTexture;
            sceneRef.current.wallTexture = loadedTex;
            sceneRef.current.wallTextureUrl = targetUrl;

            sceneRef.current.wallMaterial.map = loadedTex;
            sceneRef.current.wallMaterial.color.setHex(0xffffff);
            sceneRef.current.wallMaterial.needsUpdate = true;

            if (prevTex && prevTex !== loadedTex) {
              prevTex.dispose();
            }
            requestRender(() => {
              if (!disposed && sceneRef.current && sceneRef.current.wallRequestToken === token) {
                onWallTextureStatusRef.current?.({ status: 'applied', targetUrl });
              }
            });
          },
          undefined,
          handleWallError,
        );
      };

      const applyEnvironmentPreset = (preset: EnvironmentPreset) => {
        const api = sceneRef.current;
        if (!api || api.currentEnvPreset === preset) return;
        const nextTex = generateEnvTexture(preset);
        scene.environment = nextTex;
        api.envTexture?.dispose();
        api.envTexture = nextTex;
        api.currentEnvPreset = preset;
        requestRender();
      };

      const applyWireframe = (enabled: boolean) => {
        pivotGroup.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || !mesh.material) return;
          const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          list.forEach((mat) => {
            const std = mat as THREE.MeshStandardMaterial;
            if ('wireframe' in std) {
              if (!originalWireframeMap.current.has(mat)) {
                originalWireframeMap.current.set(mat, Boolean(std.wireframe));
              }
              std.wireframe = enabled ? true : Boolean(originalWireframeMap.current.get(mat));
            }
          });
        });
        requestRender();
      };

      sceneRef.current = {
        scene,
        camera,
        renderer,
        controls,
        pivotGroup,
        gridHelper,
        shadowPlane,
        floorMesh,
        floorMaterial,
        floorTexture: null,
        floorTextureUrl: '',
        floorRequestToken: 0,
        platformMesh,
        platformTopMat,
        platformSideMat,
        platformTexture: null,
        platformSideTexture: null,
        platformTextureUrl: '',
        platformRequestToken: 0,
        platformGeometrySignature: buildPlatformGeomSignature(initPlatform),
        wallMesh,
        wallMaterial,
        wallBlurUniform,
        wallTexture: null,
        wallTextureUrl: '',
        wallRequestToken: 0,
        textureLoader,
        keyLight,
        fillLight,
        hemiLight,
        envTexture: initialEnvTexture,
        currentEnvPreset: activeEnvironment.preset,
        mixer: null,
        isSoftwareGl,
        requestRender,
        transitionActive: false,
        targetCamPos,
        targetLookAt,
        modelRadius: 1.5,
        modelHeight: 1.2,
        modelLocalCenterY: 0.6,
        modelCenter: new THREE.Vector3(0, 0.6, 0),
        modelWorldBounds: null,
        applyBackgroundHex,
        applyFloorSettings,
        applyPlatformSettings,
        syncModelBaseWithPlatform,
        applyWallSettings,
        applyEnvironmentPreset,
        applyWireframe,
        framePreset,
        applyCameraState,
        captureCameraState,
      };

      const initShadowsActive =
        activeViewer.shadowsEnabled &&
        activeLighting.keyEnabled &&
        activeLighting.keyCastShadows &&
        !isSoftwareGl;
      applyFloorSettings(activeFloorRef.current, initShadowsActive);
      applyPlatformSettings(activePlatformRef.current, initShadowsActive);
      applyWallSettings(activeWallRef.current, initShadowsActive);

      const onResize = () => {
        if (!container) return;
        const w = Math.max(container.clientWidth, 1);
        const h = Math.max(container.clientHeight, 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      };

      const resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(container);

      const onContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const onContextRestored = () => {
        setContextLost(false);
        requestRender();
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      requestRender();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        window.clearTimeout(cameraReportTimer);
        resizeObserver.disconnect();
        controls.removeEventListener('start', onControlsStart);
        controls.removeEventListener('change', onControlsChange);
        controls.dispose();
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

        sceneRef.current?.floorTexture?.dispose();
        floorMesh.geometry.dispose();
        floorMaterial.dispose();
        sceneRef.current?.platformTexture?.dispose();
        sceneRef.current?.platformSideTexture?.dispose();
        platformMesh.geometry.dispose();
        platformTopMat.dispose();
        platformSideMat.dispose();
        sceneRef.current?.wallTexture?.dispose();
        wallMesh.geometry.dispose();
        wallMaterial.dispose();
        sceneRef.current?.envTexture?.dispose();
        pmremGenerator.dispose();
        shadowPlane.geometry.dispose();
        (shadowPlane.material as THREE.Material).dispose();
        gridHelper.geometry.dispose();
        const gMats = Array.isArray(gridHelper.material)
          ? gridHelper.material
          : [gridHelper.material];
        gMats.forEach((m) => m.dispose());
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        sceneRef.current = null;
      };
    }, []);

    // Update model in pivotGroup: orientation -> scale -> center/align -> camera frame
    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;

      const isNewModel = lastModelRef.current !== modelObject;
      const unitChanged = lastUnitRef.current !== sourceUnit;
      lastModelRef.current = modelObject;
      lastUnitRef.current = sourceUnit;

      while (api.pivotGroup.children.length > 0) {
        api.pivotGroup.remove(api.pivotGroup.children[0]);
      }
      if (api.mixer) {
        api.mixer.stopAllAction();
        api.mixer = null;
      }

      if (!modelObject) {
        api.pivotGroup.position.set(0, 0, 0);
        api.modelRadius = 1.5;
        api.modelHeight = 1.2;
        api.modelLocalCenterY = 0.6;
        api.modelCenter.set(0, 0.6, 0);
        api.modelWorldBounds = null;
        onModelBoundsChangeRef.current?.(null);
        api.framePreset('iso', true);
        return;
      }

      // 1. Apply configured display orientation without touching original file bytes
      modelObject.position.set(0, 0, 0);
      modelObject.scale.set(1, 1, 1);
      modelObject.rotation.set(
        THREE.MathUtils.degToRad(activeTransform.rotationX),
        THREE.MathUtils.degToRad(activeTransform.rotationY),
        THREE.MathUtils.degToRad(activeTransform.rotationZ),
        'XYZ',
      );
      modelObject.updateMatrixWorld(true);

      // 2. Measure oriented bounds and apply unit/scale multiplier
      _box.setFromObject(modelObject);
      _box.getSize(_size);
      const maxDim = Math.max(_size.x, _size.y, _size.z, 1e-6);
      const unitScale = sourceUnit === 'auto' ? 2.4 / maxDim : UNIT_TO_METERS[sourceUnit];
      modelObject.scale.setScalar(unitScale * scaleFactor);
      modelObject.updateMatrixWorld(true);

      // 3. Center X/Z & align base onto Y = 0
      _box.setFromObject(modelObject);
      _box.getSize(_size);
      _box.getCenter(_center);

      const posX = activeTransform.centerModel ? -_center.x : 0;
      const posZ = activeTransform.centerModel ? -_center.z : 0;
      const posY = activeTransform.alignToBase
        ? -_box.min.y
        : activeTransform.centerModel
          ? -_center.y
          : 0;

      modelObject.position.set(posX, posY, posZ);
      modelObject.updateMatrixWorld(true);

      // 4. Local bounds inside pivotGroup (base at local y = 0), then align pivotGroup atop active platform
      _box.setFromObject(modelObject);
      _box.getSize(_size);
      _box.getCenter(_center);

      const radius = Math.max(_size.length() * 0.5, 0.2);
      api.modelRadius = radius;
      api.modelHeight = Math.max(_size.y, 0.2);
      api.modelLocalCenterY = _center.y;
      api.modelCenter.copy(_center);

      api.pivotGroup.add(modelObject);
      api.applyWireframe(wireframe);

      const shadowsActive =
        effectiveShadowsEnabled &&
        activeLighting.keyEnabled &&
        activeLighting.keyCastShadows &&
        !api.isSoftwareGl;

      modelObject.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = shadowsActive;
          mesh.receiveShadow = shadowsActive;
        }
      });

      api.syncModelBaseWithPlatform();

      // Update directional light frustum and positions cleanly
      const d = Math.max(radius * 1.45, 2);
      const lightDist = d * 2.8;
      const keyPos = computeSphericalLightPosition(
        _center,
        activeLighting.keyAzimuth,
        activeLighting.keyElevation,
        lightDist,
      );
      api.keyLight.target.position.copy(_center);
      api.keyLight.target.updateMatrixWorld();
      api.keyLight.position.set(keyPos.x, keyPos.y, keyPos.z);
      api.keyLight.shadow.camera.left = -d;
      api.keyLight.shadow.camera.right = d;
      api.keyLight.shadow.camera.top = d;
      api.keyLight.shadow.camera.bottom = -d;
      api.keyLight.shadow.camera.near = Math.max(lightDist * 0.05, 0.1);
      api.keyLight.shadow.camera.far = lightDist * 4;
      api.keyLight.shadow.camera.updateProjectionMatrix();

      const fillPos = computeFillLightPosition(
        _center,
        activeLighting.keyAzimuth,
        activeLighting.keyElevation,
        lightDist,
      );
      api.fillLight.target.position.copy(_center);
      api.fillLight.target.updateMatrixWorld();
      api.fillLight.position.set(fillPos.x, fillPos.y, fillPos.z);

      const gridScale = Math.max(
        0.25,
        Math.min(200, Math.pow(10, Math.floor(Math.log10(Math.max(radius, 0.5))))),
      );
      api.gridHelper.scale.setScalar(gridScale);
      api.gridHelper.position.y = Math.max(0.002, radius * 0.0015);

      // Scale independent studio floor & vertical rear wall harmoniously around model
      const floorSize = Math.max(radius * 18, 28);
      api.floorMesh.scale.set(floorSize, floorSize, 1);
      api.floorMesh.receiveShadow = shadowsActive && activeFloorRef.current.visible;
      api.shadowPlane.visible = shadowsActive && !activeFloorRef.current.visible;

      const wallWidth = floorSize;
      const wallHeight = Math.max(radius * 8.5, 13.5);
      const wallDistance = Math.max(radius * 3.4, 4.6);
      api.wallMesh.scale.set(wallWidth, wallHeight, 1);
      api.wallMesh.position.set(0, wallHeight * 0.5, -wallDistance);
      api.wallMesh.receiveShadow = shadowsActive && activeWallRef.current.visible;
      if (api.wallTexture && activeWallRef.current.visible && activeWallRef.current.mode !== 'solid') {
        api.applyWallSettings(activeWallRef.current, shadowsActive);
      }

      api.applyBackgroundHex(bgHex);

      if (animations.length > 0 && !api.isSoftwareGl) {
        const mixer = new THREE.AnimationMixer(modelObject);
        animations.forEach((clip) => mixer.clipAction(clip).play());
        api.mixer = mixer;
      }

      if (isNewModel) {
        if (activeCameraRef.current?.hasCustomInitialView) {
          api.applyCameraState(activeCameraRef.current, true);
        } else {
          api.framePreset('iso', mode === 'visitor');
        }
      } else if (unitChanged && !activeCameraRef.current?.hasCustomInitialView) {
        api.framePreset('iso', false);
      } else {
        api.requestRender();
      }
    }, [
      modelObject,
      animations,
      sourceUnit,
      scaleFactor,
      activeTransform.rotationX,
      activeTransform.rotationY,
      activeTransform.rotationZ,
      activeTransform.centerModel,
      activeTransform.alignToBase,
    ]);

    // Real-time Key & Fill Light updates (spherical azimuth/elevation + color + intensity)
    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;
      const d = Math.max(api.modelRadius * 1.45, 2);
      const lightDist = d * 2.8;

      const keyPos = computeSphericalLightPosition(
        api.modelCenter,
        activeLighting.keyAzimuth,
        activeLighting.keyElevation,
        lightDist,
      );
      api.keyLight.visible = activeLighting.keyEnabled;
      api.keyLight.intensity = activeLighting.keyEnabled ? activeLighting.keyIntensity : 0;
      api.keyLight.color.set(activeLighting.keyColor);
      api.keyLight.target.position.copy(api.modelCenter);
      api.keyLight.target.updateMatrixWorld();
      api.keyLight.position.set(keyPos.x, keyPos.y, keyPos.z);

      const fillPos = computeFillLightPosition(
        api.modelCenter,
        activeLighting.keyAzimuth,
        activeLighting.keyElevation,
        lightDist,
      );
      api.fillLight.visible = activeLighting.fillEnabled;
      api.fillLight.intensity = activeLighting.fillEnabled ? activeLighting.fillIntensity : 0;
      api.fillLight.color.set(activeLighting.fillColor);
      api.fillLight.target.position.copy(api.modelCenter);
      api.fillLight.target.updateMatrixWorld();
      api.fillLight.position.set(fillPos.x, fillPos.y, fillPos.z);

      const shadowsActive =
        effectiveShadowsEnabled &&
        activeLighting.keyEnabled &&
        activeLighting.keyCastShadows &&
        !api.isSoftwareGl;
      api.renderer.shadowMap.enabled = effectiveShadowsEnabled && !api.isSoftwareGl;
      api.keyLight.castShadow = shadowsActive;
      api.floorMesh.receiveShadow = shadowsActive && activeFloorRef.current.visible;
      api.platformMesh.castShadow =
        shadowsActive && activePlatformRef.current.visible && activePlatformRef.current.castShadow;
      api.platformMesh.receiveShadow =
        shadowsActive && activePlatformRef.current.visible && activePlatformRef.current.receiveShadow;
      api.wallMesh.receiveShadow = shadowsActive && activeWallRef.current.visible;
      api.shadowPlane.visible = shadowsActive && !activeFloorRef.current.visible;
      api.pivotGroup.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = shadowsActive;
          mesh.receiveShadow = shadowsActive;
        }
      });

      api.requestRender();
    }, [
      activeLighting.keyEnabled,
      activeLighting.keyIntensity,
      activeLighting.keyColor,
      activeLighting.keyAzimuth,
      activeLighting.keyElevation,
      activeLighting.keyCastShadows,
      activeLighting.fillEnabled,
      activeLighting.fillIntensity,
      activeLighting.fillColor,
      effectiveShadowsEnabled,
    ]);

    // Real-time Environment Studio Floor updates (color, material preset, custom texture, UV, PBR)
    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;
      const shadowsActive =
        effectiveShadowsEnabled &&
        activeLighting.keyEnabled &&
        activeLighting.keyCastShadows &&
        !api.isSoftwareGl;
      api.applyFloorSettings(activeFloor, shadowsActive);
    }, [
      activeFloor.mode,
      activeFloor.visible,
      activeFloor.color,
      activeFloor.materialId,
      activeFloor.customTextureUrl,
      activeFloor.textureScale,
      activeFloor.repeatX,
      activeFloor.repeatY,
      activeFloor.rotationDeg,
      activeFloor.textureFit,
      activeFloor.roughness,
      activeFloor.metalness,
      activeFloor.reflectivity,
      effectiveShadowsEnabled,
      activeLighting.keyEnabled,
      activeLighting.keyCastShadows,
    ]);

    // Real-time Configurable 3D Presentation Platform updates (geometry, dimensions, position, UV, materiality)
    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;
      const shadowsActive =
        effectiveShadowsEnabled &&
        activeLighting.keyEnabled &&
        activeLighting.keyCastShadows &&
        !api.isSoftwareGl;
      api.applyPlatformSettings(activePlatform, shadowsActive);
    }, [
      activePlatform.visible,
      activePlatform.shape,
      activePlatform.dimensionUnit,
      activePlatform.width,
      activePlatform.depth,
      activePlatform.thickness,
      activePlatform.edgeStyle,
      activePlatform.cornerRadius,
      activePlatform.organicLobes,
      activePlatform.organicIrregularity,
      activePlatform.elevation,
      activePlatform.posX,
      activePlatform.posZ,
      activePlatform.rotationDeg,
      activePlatform.mode,
      activePlatform.color,
      activePlatform.materialId,
      activePlatform.customTextureUrl,
      activePlatform.textureScale,
      activePlatform.repeatX,
      activePlatform.repeatY,
      activePlatform.textureRotationDeg,
      activePlatform.textureFit,
      activePlatform.roughness,
      activePlatform.metalness,
      activePlatform.reflectivity,
      activePlatform.receiveShadow,
      activePlatform.castShadow,
      effectiveShadowsEnabled,
      activeLighting.keyEnabled,
      activeLighting.keyCastShadows,
    ]);

    // Real-time Environment Studio Wall updates (color, material preset, custom texture, UV, PBR, selective shader blur)
    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;
      const shadowsActive =
        effectiveShadowsEnabled &&
        activeLighting.keyEnabled &&
        activeLighting.keyCastShadows &&
        !api.isSoftwareGl;
      api.applyWallSettings(activeWall, shadowsActive);
    }, [
      activeWall.mode,
      activeWall.visible,
      activeWall.color,
      activeWall.materialId,
      activeWall.customTextureUrl,
      activeWall.textureScale,
      activeWall.repeatX,
      activeWall.repeatY,
      activeWall.rotationDeg,
      activeWall.textureFit,
      activeWall.roughness,
      activeWall.metalness,
      activeWall.reflectivity,
      activeWall.blur,
      effectiveShadowsEnabled,
      activeLighting.keyEnabled,
      activeLighting.keyCastShadows,
    ]);

    // Sync transparent WebGL background and emit verified status when photographic scene backdrop toggles or changes
    useEffect(() => {
      const api = sceneRef.current;
      if (api) {
        api.applyBackgroundHex(bgHex);
      }

      if (!hasActivePhotoBackdrop || !resolvedSceneImageUrl) {
        onSceneBackdropErrorRef.current?.(null);
        onSceneBackdropStatusRef.current?.({ status: 'idle', targetUrl: '' });
        return;
      }

      const imgEl = sceneBackdropImgRef.current;
      if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
        onSceneBackdropErrorRef.current?.(null);
        onSceneBackdropStatusRef.current?.({
          status: 'loaded',
          targetUrl: resolvedSceneImageUrl,
        });
        const raf = requestAnimationFrame(() => {
          onSceneBackdropStatusRef.current?.({
            status: 'applied',
            targetUrl: resolvedSceneImageUrl,
          });
        });
        return () => cancelAnimationFrame(raf);
      }

      onSceneBackdropStatusRef.current?.({
        status: 'loading',
        targetUrl: resolvedSceneImageUrl,
      });
    }, [hasActivePhotoBackdrop, resolvedSceneImageUrl, renderableSceneImageUrl, bgHex]);

    // Environment reflections (preset + intensity + rotation) & exposure/shadows
    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;
      api.applyEnvironmentPreset(activeEnvironment.preset);
      api.scene.environmentIntensity = activeEnvironment.intensity;
      api.scene.environmentRotation.set(
        0,
        THREE.MathUtils.degToRad(activeEnvironment.rotationDeg),
        0,
      );
      api.hemiLight.intensity = 0.08 + activeEnvironment.intensity * 0.14;
      api.requestRender();
    }, [activeEnvironment.preset, activeEnvironment.intensity, activeEnvironment.rotationDeg]);

    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;
      api.renderer.toneMappingExposure = activeViewer.exposure;
      (api.shadowPlane.material as THREE.ShadowMaterial).opacity = activeViewer.shadowIntensity;
      api.keyLight.shadow.radius = activeViewer.shadowSoftness;
      api.requestRender();
    }, [activeViewer.exposure, activeViewer.shadowIntensity, activeViewer.shadowSoftness]);

    // Sync FOV changes in real time from camera settings
    useEffect(() => {
      const api = sceneRef.current;
      if (!api || !cameraSettings) return;
      const nextFov = Math.max(15, Math.min(100, cameraSettings.fov));
      if (Math.abs(api.camera.fov - nextFov) > 0.05) {
        api.camera.fov = nextFov;
        api.camera.updateProjectionMatrix();
        api.requestRender();
      }
    }, [cameraSettings?.fov]);

    // Apply STL visual color override without resetting camera or touching GLB/GLTF/OBJ materials
    useEffect(() => {
      const api = sceneRef.current;
      if (!api || !modelObject || stats?.format !== 'stl') return;

      const hexColor =
        activeTransform.stlColor && /^#[0-9a-fA-F]{6}$/.test(activeTransform.stlColor)
          ? activeTransform.stlColor
          : '';

      modelObject.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.userData.isStlMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          const std = m as THREE.MeshStandardMaterial;
          if (!std || !('color' in std)) return;
          const hasVC = Boolean(mesh.userData.stlHasColors);
          const alpha =
            typeof mesh.userData.stlAlpha === 'number' ? mesh.userData.stlAlpha : 1;
          const isTransparent = hasVC && alpha < 0.999;

          if (hexColor) {
            std.vertexColors = false;
            std.color.set(hexColor);
            std.opacity = isTransparent ? alpha : 1;
            std.transparent = isTransparent;
            std.depthWrite = !isTransparent;
          } else {
            std.vertexColors = hasVC;
            std.color.setHex(hasVC ? 0xffffff : 0x9ca3af);
            std.opacity = hasVC ? alpha : 1;
            std.transparent = isTransparent;
            std.depthWrite = !isTransparent;
          }
          std.needsUpdate = true;
        });
      });
      api.requestRender();
    }, [modelObject, stats?.format, activeTransform.stlColor]);

    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;
      api.gridHelper.visible = effectiveShowGrid;
      api.requestRender();
    }, [effectiveShowGrid]);

    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;
      api.applyWireframe(wireframe);
    }, [wireframe]);

    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;
      api.controls.autoRotate = autoRotate && !api.isSoftwareGl;
      api.requestRender();
    }, [autoRotate]);

    useEffect(() => {
      const api = sceneRef.current;
      if (!api) return;
      api.applyBackgroundHex(bgHex);
    }, [bgHex]);

    // Keyboard shortcut 'H' to collapse/expand bottom HUD
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (
          e.key.toLowerCase() === 'h' &&
          !(e.target instanceof HTMLInputElement) &&
          !(e.target instanceof HTMLTextAreaElement) &&
          !(e.target instanceof HTMLSelectElement)
        ) {
          setHudCollapsed((prev) => !prev);
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    const displayDimensions = (() => {
      if (!modelObject || !stats) return null;
      const oriented = computeOrientedBounds(
        modelObject,
        activeTransform.rotationX,
        activeTransform.rotationY,
        activeTransform.rotationZ,
      );
      const mult = scaleFactor;
      const w = (oriented.width * mult).toFixed(2);
      const h = (oriented.height * mult).toFixed(2);
      const d = (oriented.depth * mult).toFixed(2);
      const unitSuffix = sourceUnit === 'auto' ? 'u' : sourceUnit;
      return `${w} × ${h} × ${d} ${unitSuffix}`;
    })();

    const handleSelectProfile = (profile: OrientationProfile) => {
      if (!onTransformSettingsChange) return;
      if (profile === 'custom') {
        onTransformSettingsChange({
          ...activeTransform,
          orientationProfile: 'custom',
        });
        return;
      }
      const rot = getRotationForProfile(profile);
      onTransformSettingsChange({
        ...activeTransform,
        orientationProfile: profile,
        ...rot,
      });
    };

    const handleStepAxis = (axis: 'rotationX' | 'rotationY' | 'rotationZ', deltaDeg: number) => {
      if (!onTransformSettingsChange) return;
      const nextVal = normalizeDegrees(activeTransform[axis] + deltaDeg);
      onTransformSettingsChange({
        ...activeTransform,
        orientationProfile: 'custom',
        [axis]: nextVal,
      });
    };

    return (
      <div ref={rootRef} className="relative w-full h-full overflow-hidden select-none">
        {/* Independent Behind-Canvas Photographic Scene Backdrop Layer (blur applies ONLY here) */}
        {hasActivePhotoBackdrop && renderableSceneImageUrl && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
            style={{ backgroundColor: bgHex }}
          >
            <img
              ref={sceneBackdropImgRef}
              src={renderableSceneImageUrl}
              alt={activeSceneBackdrop.customImageName || 'Escenario fotográfico'}
              referrerPolicy="no-referrer"
              onLoad={(e) => {
                const el = e.currentTarget;
                if (!el.naturalWidth || !el.naturalHeight) {
                  const errMsg =
                    'No se pudo cargar esta imagen. Comprobá su disponibilidad o seleccioná otra.';
                  onSceneBackdropErrorRef.current?.(errMsg);
                  onSceneBackdropStatusRef.current?.({
                    status: 'error',
                    targetUrl: resolvedSceneImageUrl,
                    message: errMsg,
                  });
                  return;
                }
                onSceneBackdropErrorRef.current?.(null);
                onSceneBackdropStatusRef.current?.({
                  status: 'loaded',
                  targetUrl: resolvedSceneImageUrl,
                });
                requestAnimationFrame(() => {
                  onSceneBackdropStatusRef.current?.({
                    status: 'applied',
                    targetUrl: resolvedSceneImageUrl,
                  });
                });
              }}
              onError={() => {
                const errMsg =
                  'No se pudo cargar esta imagen. Comprobá su disponibilidad o seleccioná otra.';
                onSceneBackdropErrorRef.current?.(errMsg);
                onSceneBackdropStatusRef.current?.({
                  status: 'error',
                  targetUrl: resolvedSceneImageUrl,
                  message: errMsg,
                });
              }}
              className={
                activeSceneBackdrop.imageFit === 'contain'
                  ? 'h-full w-full object-contain'
                  : activeSceneBackdrop.imageFit === 'cover'
                    ? 'h-full w-full object-cover'
                    : 'h-full w-full object-contain'
              }
              style={{
                transform: `translate(${activeSceneBackdrop.posX * 0.5}%, ${activeSceneBackdrop.posY * 0.5}%) scale(${
                  activeSceneBackdrop.backgroundBlur > 0 &&
                  activeSceneBackdrop.imageFit === 'cover'
                    ? activeSceneBackdrop.zoom * (1 + activeSceneBackdrop.backgroundBlur * 0.0012)
                    : activeSceneBackdrop.zoom
                })`,
                filter:
                  activeSceneBackdrop.backgroundBlur > 0
                    ? `blur(${(activeSceneBackdrop.backgroundBlur * 0.28).toFixed(1)}px)`
                    : 'none',
                transformOrigin: 'center center',
                willChange: 'transform, filter',
              }}
            />
          </div>
        )}

        {/* Isolated WebGL canvas mount strictly above scene backdrop */}
        <div ref={mountRef} className="relative z-10 w-full h-full" />

        {/* Top-Left Minimal Model Info Readout (Studio/Editor only — hidden in visitor presentation mode) */}
        {!hideTopInfo && mode !== 'visitor' && modelObject && stats && (
          <div
            className={`pointer-events-none absolute top-4 left-5 z-10 max-w-lg transition-opacity ${
              isDarkBg ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            <div className="text-sm font-semibold tracking-tight truncate">
              {modelLabel || 'Vista previa del modelo'}
            </div>
            <div
              className={`mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono-tabular ${
                isDarkBg ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              <span>{stats.format.toUpperCase()}</span>
              <span aria-hidden="true">·</span>
              <span>{stats.meshCount} mallas</span>
              <span aria-hidden="true">·</span>
              <span>{stats.triangleCount.toLocaleString('es-ES')} triángulos</span>
              {displayDimensions && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{displayDimensions}</span>
                </>
              )}
              {(activeTransform.orientationProfile !== 'original' ||
                activeTransform.rotationX !== 0 ||
                activeTransform.rotationY !== 0 ||
                activeTransform.rotationZ !== 0) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{PROFILE_LABELS[activeTransform.orientationProfile]}</span>
                </>
              )}
            </div>
            {stats.missingReferences.length > 0 && (
              <div className="mt-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1 pointer-events-auto">
                Referencias no encontradas: {stats.missingReferences.slice(0, 3).join(', ')}
              </div>
            )}
          </div>
        )}

        {/* Empty State Prompt when no model loaded */}
        {!modelObject && !isLoading && !errorMessage && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
            <div className="pointer-events-auto max-w-md w-full rounded-xl bg-white/95 border border-slate-200 shadow-sm p-6 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <Box className="h-5 w-5" />
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Visor 3D de FORMA listo
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Carga un modelo en formato GLB, GLTF, STL u OBJ (con archivo MTL y texturas
                opcionales) para configurarlo en el estudio.
              </p>
              {!hideEmptyAction && (
                <div className="mt-5 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onOpenUploadDrawer}
                    className="px-4 py-2 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Cargar modelo 3D
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Loading Indicator */}
        {isLoading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-900/25">
            <div className="w-80 rounded-xl bg-white border border-slate-200 shadow-lg p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                <span className="truncate pr-3">{loadingLabel}</span>
                <span className="font-mono-tabular text-slate-900">{loadingPercent}%</span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-violet-600 transition-all duration-150"
                  style={{ width: `${Math.max(6, loadingPercent)}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* WebGL Context Lost Fallback */}
        {contextLost && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/70 p-6">
            <div className="max-w-sm rounded-xl bg-white p-5 text-center shadow-lg">
              <p className="text-sm font-semibold text-slate-900">
                Contexto WebGL suspendido temporalmente
              </p>
              <p className="mt-1 text-xs text-slate-600">
                El navegador liberó recursos gráficos. Recargá o volvé a seleccionar el modelo para
                restaurar la vista.
              </p>
            </div>
          </div>
        )}

        {/* MODE: VISITOR — Clean minimal gallery controls only (never editor controls) */}
        {mode === 'visitor' && modelObject && (
          <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 -translate-x-1/2 flex items-center gap-1 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 py-1.5 shadow-md">
            <button
              type="button"
              onClick={() => {
                if (activeCameraRef.current?.hasCustomInitialView) {
                  sceneRef.current?.applyCameraState(activeCameraRef.current, false);
                } else {
                  sceneRef.current?.framePreset('iso', false);
                }
              }}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Volver a la vista inicial del proyecto"
            >
              <Camera className="h-3.5 w-3.5 text-violet-600" />
              Vista inicial
            </button>
            <button
              type="button"
              onClick={() => sceneRef.current?.framePreset('fit', false)}
              className="pointer-events-auto px-2.5 py-1.5 text-xs font-medium text-slate-700 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Encuadrar
            </button>
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`pointer-events-auto px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                autoRotate ? 'bg-slate-950 text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Auto-rotar
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="pointer-events-auto p-1.5 text-slate-600 hover:text-slate-950 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
              title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        )}

        {/* MODE: EDITOR — Compact viewport camera/aid bar leaving full editing in surrounding studio panels */}
        {mode === 'editor' && (
          <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 -translate-x-1/2 flex flex-wrap items-center justify-center gap-1 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 py-1.5 shadow-md max-w-[calc(100%-24px)]">
            {(
              [
                { id: 'iso', label: 'Iso' },
                { id: 'front', label: 'Frontal' },
                { id: 'top', label: 'Superior' },
                { id: 'side', label: 'Lateral' },
                { id: 'fit', label: 'Encuadrar' },
              ] as const
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => sceneRef.current?.framePreset(cam.id, false)}
                className="pointer-events-auto px-2 py-1 text-xs font-medium text-slate-700 rounded-md hover:bg-slate-100 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {cam.label}
              </button>
            ))}
            <span className="h-4 w-px bg-slate-200 mx-0.5" aria-hidden="true" />
            <button
              type="button"
              onClick={() => {
                const next = !effectiveShowGrid;
                if (onGridToggle) {
                  onGridToggle(next);
                } else {
                  setInternalShowGrid(next);
                }
              }}
              className={`pointer-events-auto inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                effectiveShowGrid ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Grid3x3 className="h-3.5 w-3.5" />
              Grilla
            </button>
            <button
              type="button"
              onClick={() => setWireframe((v) => !v)}
              className={`pointer-events-auto inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                wireframe ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Malla
            </button>
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`pointer-events-auto px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                autoRotate ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Rotar
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="pointer-events-auto p-1.5 text-slate-600 hover:text-slate-950 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
              title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        )}

        {/* MODE: STUDIO (Default backward-compatible collapsible bottom control dock) */}
        {mode === 'studio' && (
          <div
            className="pointer-events-none absolute bottom-4 left-1/2 z-20 -translate-x-1/2 flex flex-col items-center transition-transform duration-200"
            style={{
              maxWidth: 'min(980px, calc(100% - 24px))',
              transform: `translate(-50%, ${hudCollapsed ? 'calc(100% - 34px)' : '0px'})`,
            }}
          >
            {!hudCollapsed && transformPopoverOpen && modelObject && onTransformSettingsChange && (
              <div className="pointer-events-auto mb-2 w-full max-w-2xl rounded-xl border border-slate-200 bg-white/95 p-3.5 shadow-lg text-xs text-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <Compass className="h-3.5 w-3.5 text-violet-600" />
                    <span>Orientación y alineación</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onResetTransform
                        ? onResetTransform()
                        : onTransformSettingsChange(DEFAULT_TRANSFORM_SETTINGS)
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-950 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restablecer orientación
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                      Perfil de importación
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'blender_z_up', label: 'Blender (Z-Up)' },
                          { id: 'threejs_y_up', label: 'Three.js (Y-Up)' },
                          { id: 'original', label: 'Original' },
                          { id: 'custom', label: 'Personalizada' },
                        ] as const
                      ).map((prof) => (
                        <button
                          key={prof.id}
                          type="button"
                          onClick={() => handleSelectProfile(prof.id)}
                          className={`px-2 py-1.5 text-[11px] font-medium rounded-md border text-left transition-colors cursor-pointer ${
                            activeTransform.orientationProfile === prof.id
                              ? 'border-violet-600 bg-violet-50 text-violet-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {prof.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-medium text-slate-500">
                      Rotación en pasos de 90°
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { key: 'rotationX', label: 'X' },
                          { key: 'rotationY', label: 'Y' },
                          { key: 'rotationZ', label: 'Z' },
                        ] as const
                      ).map((axis) => (
                        <div
                          key={axis.key}
                          className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1"
                        >
                          <button
                            type="button"
                            onClick={() => handleStepAxis(axis.key, -90)}
                            className="px-1 text-[11px] font-mono-tabular text-slate-600 hover:text-slate-950 cursor-pointer"
                            title={`Rotar ${axis.label} -90°`}
                          >
                            -90
                          </button>
                          <span className="font-mono-tabular text-[11px] font-semibold text-slate-900">
                            {axis.label} {activeTransform[axis.key]}°
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStepAxis(axis.key, 90)}
                            className="px-1 text-[11px] font-mono-tabular text-slate-600 hover:text-slate-950 cursor-pointer"
                            title={`Rotar ${axis.label} +90°`}
                          >
                            +90
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-0.5">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeTransform.centerModel}
                          onChange={(e) =>
                            onTransformSettingsChange({
                              ...activeTransform,
                              centerModel: e.target.checked,
                            })
                          }
                          className="accent-violet-600 rounded"
                        />
                        Centrar modelo
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeTransform.alignToBase}
                          onChange={(e) =>
                            onTransformSettingsChange({
                              ...activeTransform,
                              alignToBase: e.target.checked,
                            })
                          }
                          className="accent-violet-600 rounded"
                        />
                        Alinear base
                      </label>
                    </div>
                  </div>
                </div>

                {stats?.format === 'stl' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                      <Palette className="h-3.5 w-3.5 text-slate-500" />
                      <span>
                        Color visual STL (
                        {stats.stlHasColors
                          ? `vértices${stats.stlAlpha < 0.999 ? ` · α ${stats.stlAlpha.toFixed(2)}` : ''}`
                          : 'gris neutro'}
                        ):
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onTransformSettingsChange({ ...activeTransform, stlColor: '' })
                        }
                        className={`px-2 py-1 text-[11px] rounded-md border cursor-pointer ${
                          !activeTransform.stlColor
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {stats.stlHasColors ? 'Vértices' : 'Gris neutro'}
                      </button>
                      {STL_COLOR_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() =>
                            onTransformSettingsChange({ ...activeTransform, stlColor: sw.hex })
                          }
                          title={sw.label}
                          aria-label={sw.label}
                          className={`h-5 w-5 rounded-md border transition-transform cursor-pointer ${
                            activeTransform.stlColor.toLowerCase() === sw.hex
                              ? 'ring-2 ring-violet-600 border-white scale-110'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      ))}
                      <label
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 cursor-pointer"
                        title="Color personalizado"
                      >
                        <span>Otro</span>
                        <input
                          type="color"
                          value={activeTransform.stlColor || '#9ca3af'}
                          onChange={(e) =>
                            onTransformSettingsChange({
                              ...activeTransform,
                              stlColor: e.target.value,
                            })
                          }
                          className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setHudCollapsed((prev) => !prev)}
              className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-t-lg border border-b-0 border-slate-200 bg-white/95 px-3 py-1 text-xs font-medium text-slate-700 shadow-sm hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Atajo: tecla H"
            >
              {hudCollapsed ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  Mostrar controles
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  Ocultar controles
                </>
              )}
            </button>

            <div className="pointer-events-auto w-full rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'iso', label: 'Iso' },
                      { id: 'front', label: 'Frontal' },
                      { id: 'top', label: 'Superior' },
                      { id: 'side', label: 'Lateral' },
                      { id: 'fit', label: 'Encuadrar' },
                    ] as const
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => sceneRef.current?.framePreset(cam.id, false)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>

                <div className="h-5 w-px bg-slate-200 hidden sm:block" />

                <div className="flex items-center gap-2">
                  <label htmlFor="unit-select" className="text-xs font-medium text-slate-600 whitespace-nowrap">
                    Unidad
                  </label>
                  <select
                    id="unit-select"
                    value={sourceUnit}
                    onChange={(e) => onSourceUnitChange(e.target.value as SourceUnit)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-600"
                  >
                    <option value="auto">Autoajustar</option>
                    <option value="mm">Milímetros (mm)</option>
                    <option value="cm">Centímetros (cm)</option>
                    <option value="m">Metros (m)</option>
                    <option value="in">Pulgadas (in)</option>
                    <option value="ft">Pies (ft)</option>
                  </select>

                  <label htmlFor="scale-range" className="text-xs font-medium text-slate-600 whitespace-nowrap ml-1">
                    Escala
                  </label>
                  <input
                    id="scale-range"
                    type="range"
                    min={0.1}
                    max={5}
                    step={0.1}
                    value={scaleFactor}
                    onChange={(e) => onScaleFactorChange(parseFloat(e.target.value))}
                    className="w-20 accent-violet-600 cursor-pointer"
                  />
                  <span className="w-10 text-right text-xs font-mono-tabular text-slate-700">
                    {scaleFactor.toFixed(1)}×
                  </span>
                  {scaleFactor !== 1 && (
                    <button
                      type="button"
                      onClick={onResetScale}
                      className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
                      title="Restablecer escala 1.0×"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="h-5 w-px bg-slate-200 hidden sm:block" />

                <div className="flex items-center gap-1">
                  {modelObject && onTransformSettingsChange && (
                    <button
                      type="button"
                      onClick={() => setTransformPopoverOpen((v) => !v)}
                      className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        transformPopoverOpen
                          ? 'bg-violet-600 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                      title="Orientación Blender, rotación 90°, centrado y color STL"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      Orientación
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setInternalShowGrid((v) => !v)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      internalShowGrid ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Grid3x3 className="h-3.5 w-3.5" />
                    Grilla
                  </button>
                  <button
                    type="button"
                    onClick={() => setWireframe((v) => !v)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      wireframe ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Malla
                  </button>
                  <button
                    type="button"
                    onClick={() => setInternalShadowsEnabled((v) => !v)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      internalShadowsEnabled ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Sombras
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoRotate((v) => !v)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      autoRotate ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Rotar
                  </button>
                  <button
                    type="button"
                    onClick={() => setInternalBackdrop((b) => (b === 'light' ? 'dark' : 'light'))}
                    className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 rounded-md transition-colors cursor-pointer"
                    title={internalBackdrop === 'light' ? 'Fondo oscuro' : 'Fondo claro'}
                  >
                    {internalBackdrop === 'light' ? (
                      <Moon className="h-3.5 w-3.5" />
                    ) : (
                      <Sun className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  },
);

export default FormaViewport3D;
