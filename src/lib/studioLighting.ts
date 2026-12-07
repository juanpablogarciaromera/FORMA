import * as THREE from 'three';
import { BACKGROUND_PRESETS, type EnvironmentPreset } from '../types/model3d';

/**
 * Converts spherical key light controls (azimuth 0..360 deg, elevation 0..90 deg)
 * and distance around a world-space target into Cartesian XYZ coordinates.
 *
 * - azimuth 0° => +Z front; 90° => +X right; 180° => -Z back; 270° => -X left
 * - elevation 0° => horizon plane (Y = target.y); 90° => directly overhead (+Y)
 */
export function computeSphericalLightPosition(
  target: { x: number; y: number; z: number },
  azimuthDeg: number,
  elevationDeg: number,
  distance: number,
): { x: number; y: number; z: number } {
  const safeDist = Math.max(distance, 0.5);
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(Math.max(0, Math.min(90, elevationDeg)));

  const horizontalRadius = safeDist * Math.cos(el);
  const y = target.y + safeDist * Math.sin(el);
  const x = target.x + horizontalRadius * Math.sin(az);
  const z = target.z + horizontalRadius * Math.cos(az);

  return { x, y, z };
}

/**
 * Computes a soft secondary fill light positioned roughly opposite the key light
 * so shadow areas stay readable without flattening relief.
 */
export function computeFillLightPosition(
  target: { x: number; y: number; z: number },
  keyAzimuthDeg: number,
  keyElevationDeg: number,
  distance: number,
): { x: number; y: number; z: number } {
  const fillAz = (keyAzimuthDeg + 150) % 360;
  const fillEl = Math.max(12, Math.min(55, 65 - keyElevationDeg * 0.45));
  return computeSphericalLightPosition(target, fillAz, fillEl, distance * 1.15);
}

/**
 * Determines whether a hex background color is perceptually dark for foreground contrast.
 */
export function isHexColorDark(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance < 0.48;
}

export function normalizeHexColor(hex: string, fallback = '#f1f3f6'): string {
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  return fallback;
}

export function resolveBackgroundHex(preset: string, customHex: string): string {
  const found = BACKGROUND_PRESETS.find((p) => p.id === preset);
  if (found) return found.hex;
  return normalizeHexColor(customHex, '#f1f3f6');
}

/**
 * Builds a customized studio procedural environment scene for PMREMGenerator
 * supporting 3 distinct calibrated studio presets (no external HDR downloads required).
 */
export function buildStudioEnvironmentScene(preset: EnvironmentPreset): THREE.Scene {
  const envScene = new THREE.Scene();

  const floorMat = new THREE.MeshBasicMaterial({
    color: preset === 'studio_contrast' ? 0x111827 : preset === 'studio_neutral' ? 0x64748b : 0x94a3b8,
    side: THREE.DoubleSide,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  envScene.add(floor);

  const ceilingColor =
    preset === 'studio_contrast' ? 0xffffff : preset === 'studio_neutral' ? 0xf8fafc : 0xfff7ed;
  const ceilingIntensity =
    preset === 'studio_contrast' ? 3.4 : preset === 'studio_neutral' ? 1.8 : 2.3;

  const topPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(ceilingColor).multiplyScalar(ceilingIntensity),
      side: THREE.DoubleSide,
    }),
  );
  topPanel.rotation.x = Math.PI / 2;
  topPanel.position.y = 6;
  envScene.add(topPanel);

  // Key softbox strip (+X +Z)
  const keyStripColor =
    preset === 'studio_soft' ? 0xfff1d6 : preset === 'studio_contrast' ? 0xffffff : 0xf1f5f9;
  const keyStripMult =
    preset === 'studio_contrast' ? 4.2 : preset === 'studio_soft' ? 2.6 : 2.1;
  const keyStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 9),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(keyStripColor).multiplyScalar(keyStripMult),
      side: THREE.DoubleSide,
    }),
  );
  keyStrip.position.set(7, 2.5, 6);
  keyStrip.lookAt(0, 0, 0);
  envScene.add(keyStrip);

  // Fill / rim strip (-X -Z)
  const fillStripColor =
    preset === 'studio_contrast' ? 0x60a5fa : preset === 'studio_soft' ? 0xe0f2fe : 0xe2e8f0;
  const fillStripMult =
    preset === 'studio_contrast' ? 1.4 : preset === 'studio_soft' ? 1.8 : 1.7;
  const fillStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 6),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(fillStripColor).multiplyScalar(fillStripMult),
      side: THREE.DoubleSide,
    }),
  );
  fillStrip.position.set(-7, 2, -5);
  fillStrip.lookAt(0, 0, 0);
  envScene.add(fillStrip);

  // Ambient enclosure sphere so soft metallic gradients never hit black voids
  const domeColor =
    preset === 'studio_contrast' ? 0x0f172a : preset === 'studio_neutral' ? 0xcbd5e1 : 0xe2e8f0;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(20, 16, 12),
    new THREE.MeshBasicMaterial({ color: domeColor, side: THREE.BackSide }),
  );
  envScene.add(dome);

  return envScene;
}

export function disposeEnvironmentScene(envScene: THREE.Scene): void {
  envScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => m?.dispose());
    }
  });
}
