import * as THREE from 'three';
import { buildSurfaceMaterial, type TexturedSurface } from './SurfaceTextures';

export type MaterialKey =
  | 'wall_plaster'
  | 'wall_tile_lower'
  | 'wall_concrete'
  | 'floor_tile'
  | 'floor_industrial'
  | 'ceiling_panel'
  | 'metal_dark'
  | 'metal_brushed'
  | 'metal_rusted'
  | 'wood_desk'
  | 'glass_tinted'
  | 'medical_fabric'
  | 'blood_grime'
  | 'emissive_red'
  | 'emissive_green'
  | 'emissive_cyan'
  | 'emissive_amber'
  | 'paper_note'
  | 'hazard_stripe';

const SURFACE_LABELS: Record<TexturedSurface, string> = {
  wall_plaster: '剥蚀石膏墙',
  wall_tile_lower: '釉面瓷砖',
  wall_concrete: '混凝土墙',
  floor_tile: '水磨石地砖',
  floor_industrial: '潮湿工业地面',
  ceiling_panel: '吸音吊顶',
  metal_dark: '深色涂层金属',
  metal_brushed: '拉丝钢材',
  metal_rusted: '氧化锈蚀金属',
  wood_desk: '老化木饰面',
  medical_fabric: '医疗织物',
  hazard_stripe: '磨损警示条纹'
};

export class AssetManager {
  private materials: Map<MaterialKey, THREE.Material> = new Map();
  private textures: THREE.Texture[] = [];
  private geometries: Map<string, THREE.BufferGeometry> = new Map();
  private progress = 0;
  private maxAnisotropy = 8;

  setMaxAnisotropy(anisotropy: number): void {
    this.maxAnisotropy = Math.max(1, anisotropy);
    for (const tex of this.textures) {
      tex.anisotropy = this.maxAnisotropy;
      tex.needsUpdate = true;
    }
  }

  async initialize(onProgress?: (pct: number, label: string) => void): Promise<void> {
    const preview = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
    const surfaceKeys = Object.keys(SURFACE_LABELS) as TexturedSurface[];
    const steps = surfaceKeys.map((key) => ({
      label: `正在合成${SURFACE_LABELS[key]}贴图...`,
      run: () => {
        const { material, textures } = buildSurfaceMaterial(key, this.maxAnisotropy, preview);
        this.textures.push(...textures);
        this.materials.set(key, material);
      }
    }));
    steps.push(
      { label: '正在准备玻璃与自发光材质...', run: () => this.buildUntexturedMaterials() },
      { label: '正在缓存模块化设施几何体...', run: () => this.buildSharedGeometries() }
    );

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      step.run();
      this.progress = Math.round(((i + 1) / steps.length) * 100);
      onProgress?.(this.progress, step.label);
      if (!preview) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
  }

  getProgress(): number {
    return this.progress;
  }

  getMaterial(key: MaterialKey): THREE.Material {
    const mat = this.materials.get(key);
    if (!mat) {
      const fallback = new THREE.MeshStandardMaterial({ color: 0x46505a, roughness: 0.75 });
      this.materials.set(key, fallback);
      return fallback;
    }
    return mat;
  }

  getBoxGeometry(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `box_${w.toFixed(2)}_${h.toFixed(2)}_${d.toFixed(2)}`;
    let geo = this.geometries.get(key) as THREE.BoxGeometry | undefined;
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      this.geometries.set(key, geo);
    }
    return geo;
  }

  getCylinderGeometry(rt: number, rb: number, h: number, segs = 16): THREE.CylinderGeometry {
    const key = `cyl_${rt.toFixed(2)}_${rb.toFixed(2)}_${h.toFixed(2)}_${segs}`;
    let geo = this.geometries.get(key) as THREE.CylinderGeometry | undefined;
    if (!geo) {
      geo = new THREE.CylinderGeometry(rt, rb, h, segs);
      this.geometries.set(key, geo);
    }
    return geo;
  }

  private buildUntexturedMaterials(): void {
    this.materials.set(
      'glass_tinted',
      new THREE.MeshStandardMaterial({
        color: 0x68a0b0,
        roughness: 0.12,
        transparent: true,
        opacity: 0.46
      })
    );

    this.materials.set(
      'blood_grime',
      new THREE.MeshStandardMaterial({
        color: 0x4a1414,
        roughness: 0.35
      })
    );

    this.materials.set(
      'paper_note',
      new THREE.MeshStandardMaterial({
        color: 0xede6d6,
        emissive: 0x383428,
        emissiveIntensity: 0.45,
        roughness: 0.72
      })
    );

    this.materials.set(
      'emissive_red',
      new THREE.MeshStandardMaterial({
        color: 0xff3b3b,
        emissive: 0xff2222,
        emissiveIntensity: 2.2,
        roughness: 0.25
      })
    );

    this.materials.set(
      'emissive_green',
      new THREE.MeshStandardMaterial({
        color: 0x38ff88,
        emissive: 0x1ee068,
        emissiveIntensity: 2.0,
        roughness: 0.25
      })
    );

    this.materials.set(
      'emissive_cyan',
      new THREE.MeshStandardMaterial({
        color: 0x5cf0ff,
        emissive: 0x28c8e0,
        emissiveIntensity: 1.9,
        roughness: 0.22
      })
    );

    this.materials.set(
      'emissive_amber',
      new THREE.MeshStandardMaterial({
        color: 0xffb838,
        emissive: 0xf09000,
        emissiveIntensity: 2.0,
        roughness: 0.25
      })
    );
  }

  private buildSharedGeometries(): void {
    this.getBoxGeometry(1, 1, 1);
    this.getCylinderGeometry(0.08, 0.08, 1, 12);
  }

  dispose(): void {
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures = [];
    for (const mat of this.materials.values()) {
      mat.dispose();
    }
    this.materials.clear();
    for (const geo of this.geometries.values()) {
      geo.dispose();
    }
    this.geometries.clear();
  }
}
