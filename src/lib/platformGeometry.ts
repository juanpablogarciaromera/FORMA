import * as THREE from 'three';
import {
  DEFAULT_PLATFORM_SETTINGS,
  type PlatformDimensionUnit,
  type PlatformEdgeStyle,
  type PlatformSettings,
  type PlatformShapeType,
} from '../types/model3d';

export const PLATFORM_UNIT_TO_METERS: Record<PlatformDimensionUnit, number> = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
};

export interface PlatformShapeDescriptor {
  id: PlatformShapeType;
  label: string;
  shortLabel: string;
  description: string;
  usesIndependentDepth: boolean;
  usesCornerRadius: boolean;
  usesOrganicControls: boolean;
}

export const PLATFORM_SHAPES: readonly PlatformShapeDescriptor[] = [
  {
    id: 'circle',
    label: 'Círculo',
    shortLabel: 'Círculo',
    description: 'Base cilíndrica circular de exposición',
    usesIndependentDepth: false,
    usesCornerRadius: false,
    usesOrganicControls: false,
  },
  {
    id: 'ellipse',
    label: 'Óvalo / Elipse',
    shortLabel: 'Elipse',
    description: 'Plataforma elíptica con ancho y profundidad propios',
    usesIndependentDepth: true,
    usesCornerRadius: false,
    usesOrganicControls: false,
  },
  {
    id: 'square',
    label: 'Cuadrado',
    shortLabel: 'Cuadrado',
    description: 'Podio cuadrado simétrico de aristas limpias',
    usesIndependentDepth: false,
    usesCornerRadius: false,
    usesOrganicControls: false,
  },
  {
    id: 'rectangle',
    label: 'Rectángulo',
    shortLabel: 'Rectángulo',
    description: 'Plinto rectangular parametrizable',
    usesIndependentDepth: true,
    usesCornerRadius: false,
    usesOrganicControls: false,
  },
  {
    id: 'rounded_rectangle',
    label: 'Rectángulo redondeado',
    shortLabel: 'Redondeado',
    description: 'Rectángulo suave con radio de esquina editable',
    usesIndependentDepth: true,
    usesCornerRadius: true,
    usesOrganicControls: false,
  },
  {
    id: 'triangle',
    label: 'Triángulo',
    shortLabel: 'Triángulo',
    description: 'Base triangular centrada y orientable',
    usesIndependentDepth: true,
    usesCornerRadius: false,
    usesOrganicControls: false,
  },
  {
    id: 'organic',
    label: 'Orgánico / Curvo',
    shortLabel: 'Orgánico',
    description: 'Silueta fluida curva tipo nube/estudio',
    usesIndependentDepth: true,
    usesCornerRadius: false,
    usesOrganicControls: true,
  },
] as const;

export const PLATFORM_EDGE_STYLES: ReadonlyArray<{
  id: PlatformEdgeStyle;
  label: string;
}> = [
  { id: 'sharp', label: 'Recto' },
  { id: 'bevel', label: 'Biselado' },
  { id: 'smooth', label: 'Suavizado' },
];

export function toSceneMeters(value: number, unit: PlatformDimensionUnit): number {
  const numeric = Number.isFinite(value) ? value : 0;
  return numeric * (PLATFORM_UNIT_TO_METERS[unit] ?? 1);
}

export function fromSceneMeters(meters: number, unit: PlatformDimensionUnit): number {
  const numeric = Number.isFinite(meters) ? meters : 0;
  const factor = PLATFORM_UNIT_TO_METERS[unit] ?? 1;
  const converted = numeric / factor;
  if (unit === 'mm') return Math.round(converted);
  if (unit === 'cm') return Math.round(converted * 10) / 10;
  return Math.round(converted * 1000) / 1000;
}

export function getUnitStep(unit: PlatformDimensionUnit, kind: 'span' | 'thickness'): number {
  if (unit === 'mm') return kind === 'span' ? 25 : 2;
  if (unit === 'cm') return kind === 'span' ? 5 : 0.5;
  return kind === 'span' ? 0.05 : 0.01;
}

export function getUnitBoundsMeters(kind: 'span' | 'thickness' | 'radius' | 'offset'): {
  min: number;
  max: number;
} {
  switch (kind) {
    case 'span':
      return { min: 0.15, max: 30 };
    case 'thickness':
      return { min: 0.005, max: 2.5 };
    case 'radius':
      return { min: 0, max: 6 };
    case 'offset':
      return { min: -10, max: 10 };
  }
}

export function clampPlatformMeters(
  meters: number,
  kind: 'span' | 'thickness' | 'radius' | 'offset',
): number {
  const { min, max } = getUnitBoundsMeters(kind);
  if (!Number.isFinite(meters)) return min;
  return Math.max(min, Math.min(max, meters));
}

export function convertPlatformDimensionsUnit(
  settings: PlatformSettings,
  nextUnit: PlatformDimensionUnit,
): PlatformSettings {
  if (settings.dimensionUnit === nextUnit) return settings;
  const prevUnit = settings.dimensionUnit;
  return {
    ...settings,
    dimensionUnit: nextUnit,
    width: fromSceneMeters(toSceneMeters(settings.width, prevUnit), nextUnit),
    depth: fromSceneMeters(toSceneMeters(settings.depth, prevUnit), nextUnit),
    thickness: fromSceneMeters(toSceneMeters(settings.thickness, prevUnit), nextUnit),
    cornerRadius: fromSceneMeters(toSceneMeters(settings.cornerRadius, prevUnit), nextUnit),
    elevation: fromSceneMeters(toSceneMeters(settings.elevation, prevUnit), nextUnit),
    posX: fromSceneMeters(toSceneMeters(settings.posX, prevUnit), nextUnit),
    posZ: fromSceneMeters(toSceneMeters(settings.posZ, prevUnit), nextUnit),
  };
}

export function getPlatformSceneDimensions(settings: PlatformSettings): {
  widthM: number;
  depthM: number;
  thicknessM: number;
  cornerRadiusM: number;
  elevationM: number;
  posXM: number;
  posZM: number;
  topSurfaceY: number;
} {
  const unit = settings.dimensionUnit ?? 'm';
  const rawW = clampPlatformMeters(toSceneMeters(settings.width, unit), 'span');
  const rawD = clampPlatformMeters(toSceneMeters(settings.depth, unit), 'span');
  const isSymmetric = settings.shape === 'circle' || settings.shape === 'square';
  const widthM = rawW;
  const depthM = isSymmetric ? rawW : rawD;
  const thicknessM = clampPlatformMeters(toSceneMeters(settings.thickness, unit), 'thickness');
  const cornerRadiusM = clampPlatformMeters(toSceneMeters(settings.cornerRadius, unit), 'radius');
  const elevationM = clampPlatformMeters(toSceneMeters(settings.elevation, unit), 'offset');
  const posXM = clampPlatformMeters(toSceneMeters(settings.posX, unit), 'offset');
  const posZM = clampPlatformMeters(toSceneMeters(settings.posZ, unit), 'offset');

  return {
    widthM,
    depthM,
    thicknessM,
    cornerRadiusM,
    elevationM,
    posXM,
    posZM,
    topSurfaceY: settings.visible ? elevationM + thicknessM : 0,
  };
}

export function createPlatform2DShape(
  shapeType: PlatformShapeType,
  widthM: number,
  depthM: number,
  cornerRadiusM: number,
  organicLobes: number,
  organicIrregularity: number,
): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = Math.max(widthM * 0.5, 0.05);
  const hd = Math.max(depthM * 0.5, 0.05);

  switch (shapeType) {
    case 'circle': {
      const r = hw;
      shape.absarc(0, 0, r, 0, Math.PI * 2, false);
      return shape;
    }

    case 'ellipse': {
      shape.absellipse(0, 0, hw, hd, 0, Math.PI * 2, false, 0);
      return shape;
    }

    case 'square':
    case 'rectangle': {
      const rx = hw;
      const rz = shapeType === 'square' ? hw : hd;
      shape.moveTo(-rx, -rz);
      shape.lineTo(rx, -rz);
      shape.lineTo(rx, rz);
      shape.lineTo(-rx, rz);
      shape.closePath();
      return shape;
    }

    case 'rounded_rectangle': {
      const maxCorner = Math.min(hw, hd) * 0.94;
      const r = Math.max(0.005, Math.min(cornerRadiusM, maxCorner));
      shape.moveTo(-hw + r, -hd);
      shape.lineTo(hw - r, -hd);
      shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
      shape.lineTo(hw, hd - r);
      shape.quadraticCurveTo(hw, hd, hw - r, hd);
      shape.lineTo(-hw + r, hd);
      shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
      shape.lineTo(-hw, -hd + r);
      shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
      shape.closePath();
      return shape;
    }

    case 'triangle': {
      // Equilateral / proportioned triangle centered cleanly at its geometric centroid (0, 0)
      const h = hd * 2;
      const yTop = (2 / 3) * h;
      const yBase = -(1 / 3) * h;
      shape.moveTo(0, yTop);
      shape.lineTo(-hw, yBase);
      shape.lineTo(hw, yBase);
      shape.closePath();
      return shape;
    }

    case 'organic': {
      // Smooth harmonic closed biomorphic curve clamped safely against self-intersection
      const lobes = Math.max(3, Math.min(8, Math.round(organicLobes || 5)));
      const irr = Math.max(0, Math.min(0.36, Number(organicIrregularity) || 0.16));
      const controlCount = 36;
      const rawPts: THREE.Vector2[] = [];

      for (let i = 0; i < controlCount; i++) {
        const theta = (i / controlCount) * Math.PI * 2;
        const harmonic =
          0.65 * Math.cos(lobes * theta + 0.35) +
          0.35 * Math.sin(Math.max(2, lobes - 1) * theta - 0.5);
        const rNorm = 1 + irr * harmonic;
        rawPts.push(new THREE.Vector2(Math.cos(theta) * hw * rNorm, Math.sin(theta) * hd * rNorm));
      }

      // Normalize bounding center and exact target extents so requested width & depth match cleanly
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of rawPts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const sx = widthM / Math.max(maxX - minX, 1e-4);
      const sy = depthM / Math.max(maxY - minY, 1e-4);

      const fitted = rawPts.map((p) => new THREE.Vector2((p.x - cx) * sx, (p.y - cy) * sy));
      const closedLoop = new THREE.SplineCurve([...fitted, fitted[0]]);
      const sampled = closedLoop.getSpacedPoints(88);
      shape.moveTo(sampled[0].x, sampled[0].y);
      for (let i = 1; i < sampled.length - 1; i++) {
        shape.lineTo(sampled[i].x, sampled[i].y);
      }
      shape.closePath();
      return shape;
    }
  }
}

/**
 * Generates clean non-stretched planar UVs for top/bottom caps (group 0) and
 * triplanar seam-free box UVs for vertical side rims & bevels (group 1).
 */
export function normalizePlatformUVs(
  geometry: THREE.BufferGeometry,
  widthM: number,
  depthM: number,
): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  const uvAttr = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!posAttr || !uvAttr) return;

  const tileSpan = Math.max(widthM, depthM, 0.25);
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fn = new THREE.Vector3();

  const groups =
    geometry.groups.length > 0
      ? geometry.groups
      : [{ start: 0, count: posAttr.count, materialIndex: 0 }];

  for (const group of groups) {
    const start = group.start;
    const end = Math.min(posAttr.count, group.start + group.count);

    if (group.materialIndex === 0) {
      // Top & bottom caps: true 1:1 orthographic planar XZ projection centered at (0.5, 0.5)
      for (let i = start; i < end; i++) {
        const x = posAttr.getX(i);
        const z = posAttr.getZ(i);
        uvAttr.setXY(i, x / tileSpan + 0.5, -z / tileSpan + 0.5);
      }
    } else {
      // Side walls & bevel strips: triplanar face-normal projection so zero wrap seams ever appear
      for (let i = start; i + 2 < end; i += 3) {
        v0.fromBufferAttribute(posAttr, i);
        v1.fromBufferAttribute(posAttr, i + 1);
        v2.fromBufferAttribute(posAttr, i + 2);
        e1.subVectors(v1, v0);
        e2.subVectors(v2, v0);
        fn.crossVectors(e1, e2);

        const useZ = Math.abs(fn.x) >= Math.abs(fn.z);
        for (let k = 0; k < 3; k++) {
          const idx = i + k;
          const px = posAttr.getX(idx);
          const py = posAttr.getY(idx);
          const pz = posAttr.getZ(idx);
          const u = (useZ ? pz : px) / tileSpan + 0.5;
          const v = py / tileSpan;
          uvAttr.setXY(idx, u, v);
        }
      }
    }
  }

  uvAttr.needsUpdate = true;
}

export function buildPlatformGeometry(settings: PlatformSettings): THREE.BufferGeometry {
  const { widthM, depthM, thicknessM, cornerRadiusM } = getPlatformSceneDimensions(settings);

  const minPlanarHalf = Math.min(widthM, depthM) * 0.5;
  const bevelEnabled = settings.edgeStyle !== 'sharp';
  const bevelThickness = bevelEnabled
    ? Math.min(thicknessM * 0.28, settings.edgeStyle === 'smooth' ? 0.045 : 0.025)
    : 0;
  const bevelSize = bevelEnabled
    ? Math.min(minPlanarHalf * 0.14, bevelThickness * 0.95)
    : 0;
  const bevelSegments =
    settings.edgeStyle === 'smooth' ? 8 : settings.edgeStyle === 'bevel' ? 1 : 0;

  // Subtract 2*bevelSize from planar profile & 2*bevelThickness from extrude depth so the extruded geometry keeps target physical dimensions
  const innerWidth = Math.max(0.04, widthM - bevelSize * 2);
  const innerDepth = Math.max(0.04, depthM - bevelSize * 2);
  const innerCorner = Math.max(0, cornerRadiusM - bevelSize);
  const innerDepthExtrude = Math.max(0.002, thicknessM - bevelThickness * 2);

  const shape = createPlatform2DShape(
    settings.shape,
    innerWidth,
    innerDepth,
    innerCorner,
    settings.organicLobes,
    settings.organicIrregularity,
  );

  const curveSegments =
    settings.shape === 'circle' || settings.shape === 'ellipse'
      ? 64
      : settings.shape === 'rounded_rectangle'
        ? 28
        : settings.shape === 'organic'
          ? 24
          : 4;

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepthExtrude,
    bevelEnabled,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments,
    steps: 1,
  });

  // Convert local XY profile + Z extrude into XZ horizontal footprint + Y upward height
  geometry.rotateX(-Math.PI / 2);

  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  if (bb) {
    const measuredW = Math.max(bb.max.x - bb.min.x, 1e-5);
    const measuredH = Math.max(bb.max.y - bb.min.y, 1e-5);
    const measuredD = Math.max(bb.max.z - bb.min.z, 1e-5);

    const cx = (bb.min.x + bb.max.x) * 0.5;
    const cz = (bb.min.z + bb.max.z) * 0.5;

    // Align bottom to Y = 0 and center footprint cleanly at (0, _, 0) before exact dimension fit
    geometry.translate(-cx, -bb.min.y, -cz);
    geometry.scale(widthM / measuredW, thicknessM / measuredH, depthM / measuredD);
  }

  geometry.computeVertexNormals();
  normalizePlatformUVs(geometry, widthM, depthM);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}

export function computeFitPlatformToModel(
  modelBounds: { width: number; height: number; depth: number; centerX?: number; centerZ?: number },
  shape: PlatformShapeType,
  unit: PlatformDimensionUnit,
): Partial<PlatformSettings> {
  const safeW = Math.max(0.1, modelBounds.width);
  const safeD = Math.max(0.1, modelBounds.depth);
  const safeH = Math.max(0.1, modelBounds.height);
  const maxFootprint = Math.max(safeW, safeD);

  let targetWM = safeW * 1.48;
  let targetDM = safeD * 1.48;

  if (shape === 'circle' || shape === 'square') {
    const diag = Math.hypot(safeW, safeD);
    const span = shape === 'circle' ? diag * 1.25 : maxFootprint * 1.45;
    targetWM = span;
    targetDM = span;
  } else if (shape === 'triangle') {
    // Give extra margin so diagonal model corners fit comfortably inside triangular taper
    targetWM = maxFootprint * 1.85;
    targetDM = maxFootprint * 1.85;
  } else if (shape === 'ellipse' || shape === 'organic') {
    targetWM = safeW * 1.62;
    targetDM = safeD * 1.62;
  }

  targetWM = clampPlatformMeters(targetWM, 'span');
  targetDM = clampPlatformMeters(targetDM, 'span');
  const thicknessM = clampPlatformMeters(Math.max(0.04, Math.min(0.24, safeH * 0.065)), 'thickness');

  const cornerRadiusM =
    shape === 'rounded_rectangle'
      ? Math.min(targetWM, targetDM) * 0.14
      : DEFAULT_PLATFORM_SETTINGS.cornerRadius;

  return {
    visible: true,
    width: fromSceneMeters(targetWM, unit),
    depth: fromSceneMeters(targetDM, unit),
    thickness: fromSceneMeters(thicknessM, unit),
    cornerRadius: fromSceneMeters(cornerRadiusM, unit),
    posX: fromSceneMeters(modelBounds.centerX ?? 0, unit),
    posZ: fromSceneMeters(modelBounds.centerZ ?? 0, unit),
    elevation: 0,
  };
}

let cachedShapeThumbnails: Partial<Record<PlatformShapeType, string>> | null = null;

/**
 * Renders genuine Three.js 3D extruded miniatures for all 7 floor geometries
 * using a single transient WebGLRenderer, then immediately disposes it.
 * Never uses placeholder/static PNG files for geometries.
 */
export function renderPlatformShapeThumbnails(): Partial<Record<PlatformShapeType, string>> {
  if (cachedShapeThumbnails) {
    return cachedShapeThumbnails;
  }
  if (typeof document === 'undefined') {
    return {};
  }

  try {
    const size = 120;
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(size, size, false);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.15);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.55);
    key.position.set(3.5, 5.2, 4.0);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xc4b5fd, 0.75);
    rim.position.set(-4.0, 2.2, -3.5);
    scene.add(rim);

    const topMat = new THREE.MeshStandardMaterial({
      color: 0xf4f2ef,
      roughness: 0.42,
      metalness: 0.04,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0xd6d3d1,
      roughness: 0.55,
      metalness: 0.08,
    });

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
    camera.position.set(3.15, 2.45, 3.25);
    camera.lookAt(0, 0.05, 0);

    const result: Partial<Record<PlatformShapeType, string>> = {};

    for (const desc of PLATFORM_SHAPES) {
      const geo = buildPlatformGeometry({
        ...DEFAULT_PLATFORM_SETTINGS,
        shape: desc.id,
        dimensionUnit: 'm',
        width: desc.usesIndependentDepth ? 2.3 : 2.1,
        depth: desc.usesIndependentDepth ? 1.55 : 2.1,
        thickness: 0.24,
        cornerRadius: 0.34,
        edgeStyle: 'bevel',
      });
      // Center vertically on lookAt target
      geo.translate(0, -0.06, 0);

      const mesh = new THREE.Mesh(geo, [topMat, sideMat]);
      scene.add(mesh);
      renderer.render(scene, camera);
      result[desc.id] = renderer.domElement.toDataURL('image/png');
      scene.remove(mesh);
      geo.dispose();
    }

    topMat.dispose();
    sideMat.dispose();
    renderer.dispose();
    renderer.getContext()?.getExtension('WEBGL_lose_context')?.loseContext();

    cachedShapeThumbnails = result;
    return result;
  } catch {
    return {};
  }
}
