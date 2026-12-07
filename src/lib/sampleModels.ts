import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import type { ModelFormat } from '../types/model3d';

function buildIndustrialTurbineGroup(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'FORMA_Turbine_Assembly';

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.85,
    roughness: 0.25,
  });
  const cobaltMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    metalness: 0.45,
    roughness: 0.35,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.6,
    roughness: 0.5,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 0.28, 32), darkMat);
  base.position.y = 0.14;
  group.add(base);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.9, 28), steelMat);
  hub.position.y = 0.72;
  group.add(hub);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.45, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), cobaltMat);
  cap.position.y = 1.17;
  group.add(cap);

  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.34, 0.08), steelMat);
    blade.position.set(Math.cos(angle) * 0.72, 0.76, Math.sin(angle) * 0.72);
    blade.rotation.y = -angle;
    blade.rotation.x = 0.35;
    group.add(blade);
  }

  return group;
}

function buildArchitecturalPavilionGroup(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'FORMA_Pavilion';

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.82,
    metalness: 0.05,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    color: 0xb45309,
    roughness: 0.68,
    metalness: 0.05,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.55,
  });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 1.9), concreteMat);
  plinth.position.y = 0.09;
  group.add(plinth);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 2.1), concreteMat);
  roof.position.y = 1.48;
  group.add(roof);

  const glassCore = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.22, 1.15), glassMat);
  glassCore.position.y = 0.79;
  group.add(glassCore);

  const pillarOffsets = [
    [-1.12, -0.78],
    [1.12, -0.78],
    [-1.12, 0.78],
    [1.12, 0.78],
  ];
  for (const [x, z] of pillarOffsets) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.25, 16), timberMat);
    col.position.set(x, 0.8, z);
    group.add(col);
  }

  return group;
}

function createProceduralTextureBlob(): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, '#1d4ed8');
    grad.addColorStop(0.5, '#3b82f6');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  }
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve(blob || new Blob([], { type: 'image/png' }));
    }, 'image/png');
  });
}

function buildTexturedObjBundleText(): { obj: string; mtl: string } {
  // Architectural stepped plinth/monolith with UVs and normals referencing MTL + texture
  const obj = `# FORMA Validation OBJ Sample
mtllib monolith_sample.mtl
o Monolith_Sample
usemtl StudioBlueTile

v -0.6 0.0 0.6
v 0.6 0.0 0.6
v 0.6 1.5 0.6
v -0.6 1.5 0.6
v -0.6 0.0 -0.6
v 0.6 0.0 -0.6
v 0.6 1.5 -0.6
v -0.6 1.5 -0.6

vt 0.0 0.0
vt 1.0 0.0
vt 1.0 1.0
vt 0.0 1.0

vn 0.0 0.0 1.0
vn 0.0 0.0 -1.0
vn 1.0 0.0 0.0
vn -1.0 0.0 0.0
vn 0.0 1.0 0.0
vn 0.0 -1.0 0.0

f 1/1/1 2/2/1 3/3/1
f 1/1/1 3/3/1 4/4/1
f 6/1/2 5/2/2 8/3/2
f 6/1/2 8/3/2 7/4/2
f 2/1/3 6/2/3 7/3/3
f 2/1/3 7/3/3 3/4/3
f 5/1/4 1/2/4 4/3/4
f 5/1/4 4/3/4 8/4/4
f 4/1/5 3/2/5 7/3/5
f 4/1/5 7/3/5 8/4/5
f 5/1/6 6/2/6 2/3/6
f 5/1/6 2/3/6 1/4/6
`;

  const mtl = `# FORMA Validation MTL Sample
newmtl StudioBlueTile
Ka 0.2 0.2 0.2
Kd 0.95 0.95 0.98
Ks 0.35 0.35 0.35
Ns 64.0
d 1.0
illum 2
map_Kd textures/studio_grid.png
`;

  return { obj, mtl };
}

export async function generateSampleFilesForFormat(format: ModelFormat): Promise<File[]> {
  if (format === 'glb') {
    const group = buildIndustrialTurbineGroup();
    const exporter = new GLTFExporter();
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        group,
        (result) => resolve(result as ArrayBuffer),
        reject,
        { binary: true },
      );
    });
    return [new File([buffer], 'turbina_muestra.glb', { type: 'model/gltf-binary' })];
  }

  if (format === 'gltf') {
    const group = buildArchitecturalPavilionGroup();
    const exporter = new GLTFExporter();
    const json = await new Promise<Record<string, unknown>>((resolve, reject) => {
      exporter.parse(
        group,
        (result) => resolve(result as Record<string, unknown>),
        reject,
        { binary: false },
      );
    });
    const text = JSON.stringify(json, null, 2);
    return [new File([text], 'pabellon_muestra.gltf', { type: 'model/gltf+json' })];
  }

  if (format === 'stl') {
    const group = buildIndustrialTurbineGroup();
    // Scale to ~120mm to test real millimeter-scale STL handling!
    group.scale.setScalar(60);
    group.updateMatrixWorld(true);
    const exporter = new STLExporter();
    const result = exporter.parse(group, { binary: true });
    const bytes = result instanceof DataView ? result.buffer : result;
    return [new File([bytes as ArrayBuffer], 'rotor_120mm.stl', { type: 'model/stl' })];
  }

  // OBJ + MTL + nested texture path
  const { obj, mtl } = buildTexturedObjBundleText();
  const textureBlob = await createProceduralTextureBlob();
  const objFile = new File([obj], 'monolito_muestra.obj', { type: 'text/plain' });
  const mtlFile = new File([mtl], 'monolith_sample.mtl', { type: 'text/plain' });
  const texFile = new File([textureBlob], 'studio_grid.png', { type: 'image/png' });

  // Attach relative path metadata so classifyFilesToBundle preserves textures/studio_grid.png
  Object.defineProperty(objFile, 'webkitRelativePath', { value: 'sample/monolito_muestra.obj' });
  Object.defineProperty(mtlFile, 'webkitRelativePath', { value: 'sample/monolith_sample.mtl' });
  Object.defineProperty(texFile, 'webkitRelativePath', {
    value: 'sample/textures/studio_grid.png',
  });

  return [objFile, mtlFile, texFile];
}
