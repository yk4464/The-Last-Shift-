import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AssetManager, MaterialKey } from '../game/AssetManager';
import type { DoorOpening, RoomSpec } from './Room';

type WallName = 'north' | 'south' | 'west' | 'east';
type Size = [number, number, number];

export function buildRoomDetails(
  spec: RoomSpec,
  assets: AssetManager,
  height: number,
  wallInset: number
): THREE.Group {
  const group = new THREE.Group();
  group.name = `${spec.id}_architecture`;
  group.position.set(spec.centerX, 0, spec.centerZ);
  const halfWidth = spec.width / 2;
  const halfDepth = spec.depth / 2;
  const dark = 'metal_dark';
  const steel = 'metal_brushed';
  const rust = 'metal_dark';
  const painted = 'ceiling_panel';
  const pieces = new Map<MaterialKey, THREE.BufferGeometry[]>();

  const box = (key: MaterialKey, size: Size, x: number, y: number, z: number, tilt = 0) => {
    const geometry = new THREE.BoxGeometry(...size);
    if (tilt !== 0) geometry.rotateX(tilt);
    geometry.translate(x, y, z);
    const batch = pieces.get(key);
    if (batch) batch.push(geometry);
    else pieces.set(key, [geometry]);
  };

  const walls: Record<WallName, {
    x: number;
    z: number;
    length: number;
    inward: number;
    openings: DoorOpening[];
  }> = {
    north: { x: 0, z: -halfDepth, length: spec.width, inward: 1, openings: spec.northOpenings ?? [] },
    south: { x: 0, z: halfDepth, length: spec.width, inward: -1, openings: spec.southOpenings ?? [] },
    west: { x: -halfWidth, z: 0, length: spec.depth, inward: 1, openings: spec.westOpenings ?? [] },
    east: { x: halfWidth, z: 0, length: spec.depth, inward: -1, openings: spec.eastOpenings ?? [] }
  };

  const wallBox = (side: WallName, key: MaterialKey, size: Size, u: number, y: number, inset: number) => {
    const wall = walls[side];
    const alignedWithX = side === 'north' || side === 'south';
    const projection = wallInset + inset;
    const x = wall.x + (alignedWithX ? u : wall.inward * projection);
    const z = wall.z + (alignedWithX ? wall.inward * projection : u);
    const dimensions: Size = alignedWithX ? size : [size[2], size[1], size[0]];
    box(key, dimensions, x, y, z);
  };

  for (const side of ['north', 'south', 'west', 'east'] as const) {
    const wall = walls[side];
    const end = wall.length / 2;
    const openings = wall.openings
      .map(({ offset, width }) => [offset - width / 2, offset + width / 2])
      .sort(([a], [b]) => a - b);
    let start = -end;
    for (const [stop, next] of [...openings, [end, end]]) {
      const length = stop - start;
      if (length >= 0.6) {
        // 转角护板贴着原有墙裙，并避开门框和风管。
        const guardPositions = [];
        if (start === -end) guardPositions.push(start + 0.22);
        if (stop === end) guardPositions.push(stop - 0.22);
        for (const u of guardPositions) {
          wallBox(side, dark, [0.16, 1.42, 0.05], u, 0.84, 0.024);
          wallBox(side, steel, [0.08, 1.34, 0.025], u, 0.84, 0.056);
        }
      }
      if (length > 2.8 && (spec.id === 'main_corridor' || spec.id === 'exam_room')) {
        const center = (start + stop) / 2;
        wallBox(side, dark, [length - 0.76, 0.13, 0.055], center, 0.96, 0.035);
        wallBox(side, painted, [length - 0.84, 0.07, 0.022], center, 0.97, 0.065);
      }
      start = Math.max(start, next);
    }
  }

  const grille = (x: number, z: number, width: number, depth: number, bentSlat = -1) => {
    box(dark, [width, 0.035, depth], x, height - 0.018, z);
    for (const sign of [-1, 1]) {
      box(steel, [0.045, 0.075, depth], x + sign * (width - 0.045) / 2, height - 0.037, z);
      box(steel, [width - 0.09, 0.075, 0.045], x, height - 0.037, z + sign * (depth - 0.045) / 2);
    }
    const gap = (depth - 0.09) / 7;
    for (let i = 0; i < 7; i++) {
      const bent = i === bentSlat;
      box(bent ? rust : painted, [width - 0.11, 0.017, gap * 0.74], x,
        height - (bent ? 0.086 : 0.059), z - depth / 2 + 0.045 + (i + 0.5) * gap,
        bent ? -0.56 : 0.27);
    }
  };

  const duct = (x: number, z: number, width: number, depth: number, axis: 'x' | 'z') => {
    box(painted, [width, 0.19, depth], x, height - 0.1, z);
    const length = axis === 'x' ? width : depth;
    const collars = Math.max(1, Math.floor(length / 2));
    for (let i = 0; i < collars; i++) {
      const shift = length * ((i + 0.5) / collars - 0.5);
      const size: Size = axis === 'x' ? [0.055, 0.22, depth + 0.036] : [width + 0.036, 0.22, 0.055];
      box(rust, size, axis === 'x' ? x + shift : x, height - 0.109, axis === 'z' ? z + shift : z);
    }
  };

  const servicePanel = (side: WallName, u: number, y: number, width: number, slots: number) => {
    wallBox(side, dark, [width, 0.48, 0.1], u, y, 0.05);
    wallBox(side, steel, [width - 0.06, 0.4, 0.025], u, y, 0.11);
    for (let i = 0; i < slots; i++) {
      const shift = (i + 0.5) * (width - 0.08) / slots - (width - 0.08) / 2;
      wallBox(side, dark, [0.07, 0.17, 0.027], u + shift, y, 0.128);
      wallBox(side, painted, [0.044, 0.045, 0.032], u + shift, y + 0.019, 0.146);
    }
  };

  switch (spec.id) {
    case 'main_corridor':
      for (const z of [-spec.depth * 0.32, 0.8, spec.depth * 0.34]) {
        grille(-0.95, z, 0.76, 1.06, z === 0.8 ? 4 : -1);
      }
      duct(1.05, 0, 0.43, spec.depth - 1.4, 'z');
      break;
    case 'basement_corridor':
      duct(0, -halfDepth + 0.64, spec.width - 0.6, 0.54, 'x');
      servicePanel('north', -1.6, 2.27, 0.94, 3);
      box(dark, [1.38, 0.014, 0.27], -1.15, 0.006, 1.7);
      for (let i = 0; i < 10; i++) {
        box(steel, [0.046, 0.009, 0.21], -1.735 + i * 0.13, 0.015, 1.7);
      }
      break;
    case 'exam_room':
      grille(-halfWidth * 0.45, 1.25, 1.28, 0.74);
      servicePanel('west', -1.82, 1.76, 1.52, 3);
      wallBox('west', steel, [1.66, 0.042, 0.032], -1.82, 1.44, 0.053);
      break;
    case 'research_lab':
      duct(-halfWidth + 1.06, 0, 0.61, spec.depth - 0.76, 'z');
      for (const u of [-2.5, 2.2]) {
        servicePanel('west', u, 2.24, 1.13, 4);
        wallBox('west', rust, [0.09, 0.86, 0.06], u - 0.35, 2.91, 0.055);
      }
      grille(1.65, 2.15, 1.04, 1.02, 1);
      break;
    case 'electrical_room':
      duct(0, -halfDepth + 0.66, spec.width - 0.55, 0.6, 'x');
      for (const u of [-2.65, -1.35, -0.05]) {
        servicePanel('north', u, 2.11, 0.92, 4);
        wallBox('north', rust, [0.13, 0.9, 0.1], u, 2.8, 0.07);
      }
      break;
    case 'storage_room':
      grille(-1.4, 1.35, 0.94, 0.81, 5);
      wallBox('south', rust, [4.1, 0.17, 0.062], 0.4, 2.22, 0.045);
      for (const u of [-1.48, -0.21, 1.06, 2.28]) {
        wallBox('south', steel, [0.075, 0.43, 0.055], u, 2.22, 0.072);
      }
      break;
    case 'security_office':
      grille(-1.65, 1.35, 0.83, 0.78);
      wallBox('west', dark, [2.08, 1.09, 0.094], 0.62, 1.85, 0.048);
      for (let i = 0; i < 9; i++) {
        wallBox('west', steel, [1.95, 0.073, 0.045], 0.62, 1.448 + i * 0.1, 0.097);
      }
      wallBox('west', rust, [2.13, 0.19, 0.135], 0.62, 2.44, 0.074);
      break;
    case 'exit_area':
      grille(0, -1.1, 1.35, 0.86);
      for (const u of [-halfWidth + 0.88, halfWidth - 0.88]) {
        wallBox('north', dark, [0.29, 2.49, 0.095], u, 1.46, 0.05);
        wallBox('north', 'hazard_stripe', [0.21, 0.61, 0.025], u, 0.72, 0.106);
        servicePanel('north', u, 2.35, 0.48, 2);
      }
      break;
    default:
      grille(halfWidth * 0.35, halfDepth * 0.2, 1.03, 0.82);
      break;
  }

  for (const [key, geometries] of pieces) {
    const geometry = mergeGeometries(geometries);
    geometries.forEach((part) => part.dispose());
    if (!geometry) throw new Error(`Cannot merge ${spec.id} architecture geometry (${key})`);
    const mesh = new THREE.Mesh(geometry, assets.getMaterial(key));
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
