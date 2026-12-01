import * as THREE from 'three';

type Color = readonly [number, number, number];
type SurfacePoint = {
  u: number;
  v: number;
  broad: number;
  mottling: number;
  grain: number;
  grit: number;
  red: number;
  green: number;
  blue: number;
  height: number;
  roughness: number;
  metalness: number;
};

type Surface = {
  size: number;
  repeat: readonly [number, number];
  bumpScale: number;
  seed: number;
  metallic?: boolean;
  sample: (p: SurfacePoint) => void;
};

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const fract = (x: number) => x - Math.floor(x);
const blend = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (x: number) => x * x * (3 - 2 * x);
const mask = (start: number, end: number, x: number) => ease(clamp((x - start) / (end - start)));

function hash(x: number, y: number, seed: number): number {
  let n = Math.imul(x ^ seed, 0x9e3779b1) ^ Math.imul(y ^ (seed << 6), 0x85ebca77);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function noise(u: number, v: number, cols: number, rows: number, seed: number): number {
  const x = u * cols;
  const y = v * rows;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1 === cols ? 0 : x0 + 1;
  const y1 = y0 + 1 === rows ? 0 : y0 + 1;
  const tx = ease(x - x0);
  const ty = ease(y - y0);
  return blend(
    blend(hash(x0, y0, seed), hash(x1, y0, seed), tx),
    blend(hash(x0, y1, seed), hash(x1, y1, seed), tx),
    ty
  );
}

function setSample(
  p: SurfacePoint,
  base: Color,
  altered: Color,
  amount: number,
  tone: number,
  height: number,
  roughness: number,
  metalness = 0
): void {
  p.red = blend(base[0], altered[0], amount) + tone;
  p.green = blend(base[1], altered[1], amount) + tone;
  p.blue = blend(base[2], altered[2], amount) + tone;
  p.height = height;
  p.roughness = roughness;
  p.metalness = metalness;
}

function distanceToJoint(position: number): number {
  return Math.abs(fract(position + 0.5) - 0.5);
}

function mineralChip(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  const col = ((Math.floor(x) % cells) + cells) % cells;
  const row = ((Math.floor(y) % cells) + cells) % cells;
  const shape = hash(col, row, seed);
  const shift = hash(col, row, seed + 1);
  const dx = x - col - blend(0.29, 0.71, shape);
  const dy = y - row - blend(0.26, 0.74, shift);
  const distance = Math.abs(dx + dy * (shift - 0.5)) + Math.abs(dy) * (0.8 + shape);
  const radius = blend(0.075, 0.225, hash(col, row, seed + 2));
  return (1 - mask(radius * 0.58, radius, distance)) * (shape > 0.46 ? 1 : -1);
}

const surfaces = {
  wall_plaster: {
    size: 1024, repeat: [0.28, 0.58], bumpScale: 0.42, seed: 11,
    sample(p) {
      const drips = noise(p.u, p.v, 95, 5, 117);
      const damp = mask(0.61, 0.86, p.broad * 0.64 + p.mottling * 0.19 + drips * 0.17);
      const exposed = mask(0.73, 0.86, p.mottling * 0.64 + p.broad * 0.24 + p.grain * 0.12);
      const paintEdge = exposed * (1 - exposed);
      setSample(p, [139, 146, 147], [89, 99, 98], clamp(damp * 0.3 + exposed * 0.28),
        (p.mottling - 0.5) * 22 + (p.grain - 0.5) * 8 + paintEdge * 12,
        0.58 - exposed * 0.23 + paintEdge * 0.12 + (p.grain - 0.5) * 0.15,
        0.8 + exposed * 0.13 - damp * 0.21 + (p.grit - 0.5) * 0.06);
    }
  },
  wall_tile_lower: {
    size: 1024, repeat: [0.5, 1], bumpScale: 0.64, seed: 23,
    sample(p) {
      const row = Math.floor(p.v * 8);
      const x = p.u * 8 + (row % 2) * 0.5;
      const col = Math.floor(x) % 8;
      const tile = hash(col, row, 411);
      const joint = Math.min(distanceToJoint(x), distanceToJoint(p.v * 8));
      const glazeEdge = mask(0.014, 0.071, joint + (p.grain - 0.5) * 0.014);
      const chip = (1 - mask(0.045, 0.18, joint)) * mask(0.65, 0.82, p.grain * 0.64 + p.mottling * 0.36);
      const crazing = (1 - mask(0.006, 0.029, Math.abs(p.grain - 0.53))) * mask(0.57, 0.82, p.mottling);
      const glaze = glazeEdge * (1 - chip * 0.9);
      const stains = mask(0.45, 0.75, p.broad * 0.63 + p.mottling * 0.37);
      setSample(p, [50, 54, 51], [98, 124, 123], glaze,
        (tile - 0.5) * 24 * glaze + (p.mottling - 0.5) * 18 - stains * 23 - crazing * glaze * 11,
        0.26 + glaze * 0.56 - crazing * glaze * 0.045 + (p.grit - 0.5) * (0.12 - glaze * 0.09),
        blend(0.86, 0.27 + stains * 0.30 + crazing * 0.13 + tile * 0.15, glaze));
    }
  },
  wall_concrete: {
    size: 1024, repeat: [0.5, 0.5], bumpScale: 0.4, seed: 37,
    sample(p) {
      const board = p.v * 6;
      const rawRow = Math.floor(board);
      const row = ((rawRow % 6) + 6) % 6;
      const joint = 1 - mask(0.01, 0.041, distanceToJoint(board) + (p.grain - 0.5) * 0.02);
      const tieX = fract(p.u * 3 + (row % 2) * 0.43) - 0.5;
      const tieY = fract(board) - 0.5;
      const tieDistance = tieX * tieX + tieY * tieY;
      const tie = 1 - mask(0.0008, 0.0024, tieDistance);
      const tieRim = mask(0.0008, 0.0024, tieDistance) * (1 - mask(0.0024, 0.0044, tieDistance));
      const seep = noise(p.u, p.v, 63, 5, 339);
      const wet = mask(0.66, 0.88, p.broad * 0.57 + seep * 0.28 + p.mottling * 0.15);
      const voids = mask(0.79, 0.94, p.grain * 0.78 + p.grit * 0.22);
      setSample(p, [125, 130, 130], [73, 80, 80], clamp(wet * 0.31 + joint * 0.19 + tie * 0.72 + voids * 0.08),
        (hash(0, row, 137) - 0.5) * 18 + (p.mottling - 0.5) * 20 + tieRim * 12,
        0.67 - tie * 0.47 - joint * 0.17 - voids * 0.21 + tieRim * 0.16 + (p.grit - 0.5) * 0.11,
        0.82 + voids * 0.11 - wet * 0.34);
    }
  },
  floor_tile: {
    size: 1024, repeat: [0.5, 0.5], bumpScale: 0.42, seed: 49,
    sample(p) {
      const x = p.u * 4;
      const y = p.v * 4;
      const tile = hash(Math.floor(x), Math.floor(y), 511);
      const distance = Math.min(distanceToJoint(x), distanceToJoint(y));
      const face = mask(0.010, 0.038, distance + (p.grain - 0.5) * 0.013);
      const chip = mineralChip(p.u, p.v, 175, 541) * 0.35 + mineralChip(p.u, p.v, 89, 547) * 0.24;
      const scuffs = noise(p.u, p.v, 31, 120, 553);
      const abrasion = mask(0.59, 0.82, scuffs * 0.43 + p.mottling * 0.57);
      const damp = mask(0.55, 0.81, p.broad * 0.62 + p.mottling * 0.38);
      setSample(p, [45, 49, 50], [119, 127, 131], face,
        ((tile - 0.5) * 30 + chip * 24 - damp * 12 - abrasion * 12) * face + (p.grain - 0.5) * 8,
        0.28 + face * (0.53 + chip * 0.04 - abrasion * 0.07) + (p.grit - 0.5) * (0.12 - face * 0.08),
        blend(0.86, 0.47 - damp * 0.20 + abrasion * 0.25 + Math.abs(chip) * 0.06, face));
    }
  },
  floor_industrial: {
    size: 1024, repeat: [0.31, 0.31], bumpScale: 0.92, seed: 61,
    sample(p) {
      const puddleField = p.broad * 0.67 + p.mottling * 0.26 + p.grain * 0.07;
      const wet = mask(0.49, 0.69, puddleField);
      const puddle = mask(0.65, 0.74, puddleField);
      const wetRim = mask(0.52, 0.58, puddleField) * (1 - mask(0.58, 0.65, puddleField));
      const wander = noise(p.u, p.v, 11, 15, 673) * 0.42 + p.mottling * 0.13;
      const crack = (1 - mask(0.004, 0.022, distanceToJoint(2 * p.u + 3 * p.v + wander))) *
        mask(0.35, 0.75, p.broad);
      const aggregate = mineralChip(p.u, p.v, 156, 681);
      setSample(p, [107, 111, 111], [47, 57, 58], clamp(wet * 0.75 + crack * 0.58),
        (p.mottling - 0.5) * 23 + (p.grain - 0.5) * 14 + aggregate * 29 * (1 - wet * 0.68) + wetRim * 5,
        0.61 + ((p.grain - 0.5) * 0.16 + (p.grit - 0.5) * 0.09 + aggregate * 0.09 - crack * 0.29) *
          (1 - puddle * 0.95),
        blend(0.83 - wet * 0.21 + crack * 0.09, 0.19, puddle));
    }
  },
  ceiling_panel: {
    size: 1024, repeat: [0.5, 0.5], bumpScale: 0.32, seed: 73,
    sample(p) {
      const x = p.u * 4;
      const y = p.v * 4;
      const panel = hash(Math.floor(x), Math.floor(y), 719);
      const distance = Math.min(distanceToJoint(x), distanceToJoint(y));
      const face = mask(0.025, 0.055, distance);
      const rail = 1 - mask(0.008, 0.021, distance);
      const fibers = noise(p.u, p.v, 149, 231, 727);
      const pores = mask(0.79, 0.95, p.grain * 0.58 + fibers * 0.42);
      const moisture = p.broad * 0.72 + p.mottling * 0.25 + p.grain * 0.03;
      const waterMark = mask(0.65, 0.70, moisture) * (1 - mask(0.70, 0.78, moisture));
      const stain = mask(0.68, 0.86, moisture);
      setSample(p, [57, 64, 67], [115, 120, 116], face,
        ((panel - 0.5) * 16 - pores * 18 - waterMark * 10 - stain * 10 + (fibers - 0.5) * 9) * face + rail * 18,
        0.21 + rail * 0.14 + face * (0.48 - pores * 0.18 + (p.grit - 0.5) * 0.08),
        0.67 + face * 0.25 + pores * 0.04 - rail * 0.12);
    }
  },
  metal_dark: {
    size: 512, repeat: [1, 1], bumpScale: 0.49, seed: 89, metallic: true,
    sample(p) {
      const flaking = mask(0.78, 0.9, p.mottling * 0.59 + p.grain * 0.24 + p.broad * 0.17);
      const scuffed = noise(p.u, p.v, 10, 119, 857);
      setSample(p, [72, 81, 86], [125, 129, 123], flaking * 0.36,
        (p.mottling - 0.5) * 20 + (scuffed - 0.5) * 14,
        0.58 - flaking * 0.23 + (p.grain - 0.5) * 0.12,
        0.60 - flaking * 0.10 + (scuffed - 0.5) * 0.16,
        blend(0.07, 0.83, flaking));
    }
  },
  metal_brushed: {
    size: 512, repeat: [1, 1], bumpScale: 0.45, seed: 101, metallic: true,
    sample(p) {
      const brushing = noise(p.u, p.v, 9, 219, 1039);
      const scratches = mask(0.70, 0.89, brushing * 0.63 + p.grain * 0.37);
      const tarnish = mask(0.68, 0.89, p.broad * 0.64 + p.mottling * 0.36);
      setSample(p, [174, 184, 187], [115, 126, 128], tarnish * 0.32,
        (brushing - 0.5) * 23 + scratches * 19,
        0.61 + (brushing - 0.5) * 0.16 - scratches * 0.17,
        0.30 + tarnish * 0.35 + scratches * 0.13 + (brushing - 0.5) * 0.14,
        0.94 - tarnish * 0.36);
    }
  },
  metal_rusted: {
    size: 512, repeat: [1, 1], bumpScale: 0.79, seed: 113, metallic: true,
    sample(p) {
      const corrosion = p.broad * 0.38 + p.mottling * 0.46 + p.grain * 0.16;
      const rust = mask(0.36, 0.59, corrosion);
      const rim = rust * (1 - rust);
      const pits = mask(0.68, 0.88, p.grain * 0.73 + p.grit * 0.27);
      setSample(p, [121, 137, 138], [112, 70, 47], rust,
        (p.mottling - 0.5) * 21 + (p.grain - 0.5) * (16 + 36 * rust) + rim * 40 - pits * rust * 36,
        0.56 + rust * 0.08 + rim * 0.13 + (p.grit - 0.5) * 0.13 - pits * rust * 0.31,
        blend(0.35, 0.88, rust) + pits * 0.09,
        blend(0.91, 0.03, rust));
    }
  },
  wood_desk: {
    size: 512, repeat: [1, 1], bumpScale: 0.46, seed: 131,
    sample(p) {
      const grain = noise(p.u, p.v, 8, 97, 1283);
      const waves = noise(p.u, p.v, 5, 8, 1289);
      const rings = 1 - mask(0.06, 0.37, distanceToJoint(p.v * 34 + waves * 2.2));
      const wear = mask(0.55, 0.79, p.broad * 0.52 + p.mottling * 0.31 + grain * 0.17);
      setSample(p, [111, 86, 66], [148, 126, 97], wear,
        (grain - 0.5) * 35 - rings * 18,
        0.61 - rings * 0.095 - wear * 0.09 + (p.grain - 0.5) * 0.1,
        0.45 + wear * 0.31 + rings * 0.09);
    }
  },
  medical_fabric: {
    size: 512, repeat: [1, 1], bumpScale: 0.56, seed: 149,
    sample(p) {
      const warp = 1 - mask(0.08, 0.47, distanceToJoint(p.u * 64));
      const weft = 1 - mask(0.08, 0.47, distanceToJoint(p.v * 80));
      const weave = blend(warp, weft, (Math.floor(p.u * 64) + Math.floor(p.v * 80)) % 2);
      const stain = mask(0.53, 0.80, p.broad * 0.59 + p.mottling * 0.41);
      setSample(p, [87, 124, 118], [56, 67, 59], stain,
        (weave - 0.5) * 15 + (p.grain - 0.5) * 13,
        0.47 + weave * 0.18 + (p.grit - 0.5) * 0.09,
        0.82 + weave * 0.09 - stain * 0.07);
    }
  },
  hazard_stripe: {
    size: 512, repeat: [2, 1], bumpScale: 0.57, seed: 163, metallic: true,
    sample(p) {
      const stripe = mask(0.02, 0.06, fract(3 * p.u - 3 * p.v)) *
        (1 - mask(0.49, 0.53, fract(3 * p.u - 3 * p.v)));
      const worn = mask(0.65, 0.8, p.broad * 0.28 + p.mottling * 0.34 + p.grain * 0.38);
      const exposed = worn * 0.88;
      const tone = (p.mottling - 0.5) * 22 + (p.grit - 0.5) * 10;
      setSample(p, [32, 35, 36], [197, 151, 55], stripe, tone,
        0.62 - worn * 0.31 + (p.grain - 0.5) * 0.09,
        0.56 + worn * 0.28, blend(0.04, 0.69, exposed));
      p.red = blend(p.red, 105 + tone, exposed);
      p.green = blend(p.green, 104 + tone, exposed);
      p.blue = blend(p.blue, 92 + tone, exposed);
    }
  }
} satisfies Record<string, Surface>;

export type TexturedSurface = keyof typeof surfaces;

export function buildSurfaceMaterial(
  key: TexturedSurface,
  anisotropy: number,
  preview: boolean
): { material: THREE.MeshStandardMaterial; textures: THREE.DataTexture[] } {
  const surface: Surface = surfaces[key];
  const size = preview ? 2 : surface.size;
  const albedo = new Uint8ClampedArray(size * size * 4);
  const relief = new Uint8ClampedArray(albedo.length);
  const p: SurfacePoint = {
    u: 0, v: 0, broad: 0, mottling: 0, grain: 0, grit: 0,
    red: 0, green: 0, blue: 0, height: 0, roughness: 0, metalness: 0
  };
  const { seed, sample } = surface;

  for (let y = 0; y < size; y++) {
    p.v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4;
      p.u = (x + 0.5) / size;
      p.broad = noise(p.u, p.v, 7, 7, seed);
      p.mottling = noise(p.u, p.v, 27, 29, seed + 71);
      p.grain = noise(p.u, p.v, 192, 181, seed + 139);
      p.grit = noise(p.u, p.v, size, size, seed + 211);
      sample(p);

      albedo[offset] = p.red;
      albedo[offset + 1] = p.green;
      albedo[offset + 2] = p.blue;
      albedo[offset + 3] = 255;
      // Three r170 reads bump height from R, roughness from G, and metalness from B.
      relief[offset] = p.height * 255;
      relief[offset + 1] = p.roughness * 255;
      relief[offset + 2] = p.metalness * 255;
      relief[offset + 3] = 255;
    }
  }

  function makeTexture(pixels: Uint8ClampedArray<ArrayBuffer>, colorSpace: string, label: string): THREE.DataTexture {
    const texture = new THREE.DataTexture(new Uint8Array(pixels.buffer), size, size);
    texture.name = `${key}_${label}`;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...surface.repeat);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = anisotropy;
    texture.colorSpace = colorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  const map = makeTexture(albedo, THREE.SRGBColorSpace, 'albedo');
  const surfaceMap = makeTexture(relief, THREE.NoColorSpace, 'height_roughness_metalness');
  const material = new THREE.MeshStandardMaterial({
    map,
    bumpMap: surfaceMap,
    bumpScale: surface.bumpScale,
    roughness: 1,
    roughnessMap: surfaceMap,
    metalness: surface.metallic ? 1 : 0,
    metalnessMap: surface.metallic ? surfaceMap : null
  });
  material.name = key;
  return { material, textures: [map, surfaceMap] };
}
