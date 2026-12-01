import * as THREE from 'three';
import { EventBus } from '../utils/EventBus';
import { CollisionWorld } from '../world/CollisionWorld';
import { NavigationGraph } from '../world/NavigationGraph';
import { MonsterAI, type MonsterState } from './MonsterAI';
import { MonsterNavigation } from './MonsterNavigation';
import { MonsterPerception, PlayerPerceptionState } from './MonsterPerception';

type Point = [x: number, y: number, z: number];
type Section = [height: number, x: number, z: number, width: number, depth: number];
type Leg = { thigh: THREE.Group; shin: THREE.Group; foot: THREE.Group };

const THIGH_LENGTH = 0.43;
const SHIN_LENGTH = 0.46;
const ANKLE_HEIGHT = 0.105;
const HIP_HEIGHT = 0.89;

function addMesh(
  parent: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  castShadow = false
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function loft(sections: Section[], sides = 24, irregularity = 0.12): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rows = (sections.length - 1) * 2 + 1;
  const curves = Array.from({ length: sides }, (_, side) => {
    const angle = side / sides * Math.PI * 2;
    return new THREE.CatmullRomCurve3(sections.map(([height, x, z, width, depth]) => {
      const folds = Math.cos(angle * 3 + height * 7) * 0.6 + Math.sin(angle * 7 - height * 15) * 0.4;
      const radius = 1 + folds * irregularity;
      return new THREE.Vector3(x + Math.cos(angle) * width * radius, height, z + Math.sin(angle) * depth * radius);
    }));
  });
  const point = new THREE.Vector3();
  for (let row = 0; row < rows; row++) {
    for (let side = 0; side <= sides; side++) {
      const angle = (side % sides) / sides * Math.PI * 2;
      curves[side % sides].getPoint(row / (rows - 1), point);
      const height = point.y;
      const folds = Math.cos(angle * 3 + height * 7) * 0.6 + Math.sin(angle * 7 - height * 15) * 0.4;
      const tone = 0.76 + folds * 0.25 + Math.sin(height * 39 + angle * 5) * 0.06;
      positions.push(point.x, height, point.z);
      colors.push(tone * 1.05, tone, tone * 0.96);
      uvs.push(side / sides, height * 1.45);
    }
  }

  for (let row = 0; row < rows - 1; row++) {
    for (let side = 0; side < sides; side++) {
      const a = row * (sides + 1) + side;
      const b = a + sides + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // UV 接缝两侧共用法线，避免手电扫过时出现一条亮线。
  const normals = geometry.getAttribute('normal');
  const normal = new THREE.Vector3();
  for (let row = 0; row < rows; row++) {
    const first = row * (sides + 1);
    const last = first + sides;
    normal.set(
      normals.getX(first) + normals.getX(last),
      normals.getY(first) + normals.getY(last),
      normals.getZ(first) + normals.getZ(last)
    ).normalize();
    normals.setXYZ(first, normal.x, normal.y, normal.z);
    normals.setXYZ(last, normal.x, normal.y, normal.z);
  }
  return geometry;
}

function strand(points: Point[], radius: number): THREE.TubeGeometry {
  const path = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const segments = points.length * 4;
  const geometry = new THREE.TubeGeometry(path, segments, radius, 6, false);
  const positions = geometry.getAttribute('position');
  const center = new THREE.Vector3();
  const point = new THREE.Vector3();
  for (let segment = 0; segment <= segments; segment++) {
    const t = segment / segments;
    const taper = 0.12 + 0.88 * Math.sin(t * Math.PI) ** 0.55;
    path.getPointAt(t, center);
    for (let side = 0; side <= 6; side++) {
      const index = segment * 7 + side;
      point.fromBufferAttribute(positions, index).lerp(center, 1 - taper);
      positions.setXYZ(index, point.x, point.y, point.z);
    }
  }
  const colors = new Float32Array(positions.count * 3);
  colors.fill(0.8);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function tissueTextures(): { map: THREE.DataTexture; bumpMap: THREE.DataTexture } {
  const size = 128;
  const bump = new Uint8Array(new ArrayBuffer(size * size * 4));
  const color = new Uint8Array(new ArrayBuffer(bump.length));
  let seed = 9;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const u = x / size * Math.PI * 2;
      const v = y / size * Math.PI * 2;
      const ridges = Math.sin(u * 15 + Math.sin(v * 3) * 1.8 + Math.sin(u * 4 + v) * 0.65);
      const pores = Math.sin(u * 37 - v * 23) * Math.sin(v * 41 + u * 7);
      const blotch = Math.sin(u * 7 + Math.sin(v * 5 - u) * 1.7) * Math.cos(v * 4 + u * 3);
      const value = 128 + ridges * 44 + pores * 28 + ((seed >>> 24) - 128) * 0.19;
      const tone = 206 + blotch * 35 + ridges * 12 + pores * 10;
      const index = (y * size + x) * 4;
      bump.set([value, value, value, 255], index);
      color.set([Math.min(255, tone + 10), tone, tone - 3, 255], index);
    }
  }
  const makeTexture = (data: Uint8Array<ArrayBuffer>, colorSpace: string) => {
    const texture = new THREE.DataTexture(data, size, size);
    texture.colorSpace = colorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
  };
  return { map: makeTexture(color, THREE.SRGBColorSpace), bumpMap: makeTexture(bump, THREE.NoColorSpace) };
}

export class Monster {
  public readonly group = new THREE.Group();
  public readonly ai: MonsterAI;

  private readonly pelvis = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly arms = [-1, 1].map(side => ({
    side,
    shoulder: new THREE.Group(),
    elbow: new THREE.Group()
  }));
  private readonly legs: Leg[] = [-1, 1].map(() => ({
    thigh: new THREE.Group(),
    shin: new THREE.Group(),
    foot: new THREE.Group()
  }));
  private readonly pinnae = [-1, 1].map(side => ({ side, group: new THREE.Group() }));
  private readonly eyeLight = new THREE.PointLight(0xff3927, 1.1, 6.5, 1.8);
  private readonly core = new THREE.MeshStandardMaterial({
    color: 0xe9674b, emissive: 0xff351d, emissiveIntensity: 1.65, roughness: 0.34
  });
  private readonly skin = new THREE.MeshStandardMaterial({
    ...tissueTextures(), color: 0x665158, roughness: 0.51, vertexColors: true, bumpScale: 0.054
  });
  private readonly shell = new THREE.MeshStandardMaterial({
    color: 0x9b8676, roughness: 0.64, vertexColors: true,
    map: this.skin.map, bumpMap: this.skin.bumpMap, bumpScale: 0.035
  });
  private readonly tendon = new THREE.MeshStandardMaterial({
    color: 0x603338, roughness: 0.44
  });

  private time = 0;
  private stateTime = 0;
  private lastState: MonsterState = 'IDLE';
  private stridePhase = 0;
  private effort = 0;
  private run = 0;

  constructor(navGraph: NavigationGraph, collisionWorld: CollisionWorld, events: EventBus) {
    const perception = new MonsterPerception(collisionWorld);
    const navigation = new MonsterNavigation(navGraph, collisionWorld);
    this.ai = new MonsterAI(perception, navigation, navGraph, events);

    this.buildCreatureModel();
    this.animate(0, 'IDLE', 0);
    this.group.visible = false;
  }

  private buildCreatureModel(): void {
    this.group.add(this.pelvis);
    this.torso.position.set(0, 0.16, 0);
    this.pelvis.add(this.torso);
    addMesh(this.pelvis, loft([
      [-0.13, 0, -0.03, 0.002, 0.002], [-0.10, 0, -0.035, 0.13, 0.11],
      [-0.025, 0, -0.04, 0.226, 0.144], [0.075, 0, -0.047, 0.214, 0.149],
      [0.17, 0, -0.045, 0.13, 0.112], [0.22, 0, -0.04, 0.002, 0.002]
    ]), this.skin, true);
    addMesh(this.torso, loft([
      [-0.10, 0, -0.042, 0.002, 0.002], [-0.04, 0, -0.05, 0.13, 0.105],
      [0.08, 0, -0.07, 0.139, 0.111], [0.22, -0.02, -0.064, 0.22, 0.167],
      [0.39, -0.02, -0.027, 0.264, 0.199], [0.54, 0.02, 0.033, 0.313, 0.200],
      [0.66, 0.013, 0.072, 0.277, 0.171], [0.75, -0.02, 0.09, 0.16, 0.119],
      [0.83, 0, 0.148, 0.068, 0.065], [0.89, 0, 0.172, 0.002, 0.002]
    ]), this.skin, true);

    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const y = 0.16 + i * 0.11 + side * 0.012;
        const width = 0.199 + i * 0.031;
        addMesh(this.torso, strand([
          [side * 0.075, y + 0.12, -0.196],
          [side * width * 0.81, y + 0.078, -0.157],
          [side * width, y + 0.018, -0.002],
          [side * width * 0.71, y - 0.016, 0.105 + i * 0.021],
          [side * 0.068, y - 0.073, 0.086 + i * 0.031]
        ], 0.016 + i * 0.003), this.shell);
      }
      addMesh(this.torso, strand([
        [side * 0.087, 0.33, 0.107], [side * 0.137, 0.51, 0.195],
        [side * 0.122, 0.69, 0.212], [side * 0.061, 0.82, 0.204]
      ], 0.028), this.tendon);
    }

    for (let i = 0; i < 5; i++) {
      const y = 0.14 + i * 0.139;
      const height = 0.107 + i * 0.023;
      const ridge = loft([
        [-0.016, 0, -0.125, 0.007, 0.006], [0, 0, -0.192, 0.065, 0.052],
        [height * 0.46, -0.012, -0.239, 0.059, 0.068],
        [height * 0.79, -0.025, -0.273, 0.034, 0.043],
        [height, -0.044, -0.298, 0.001, 0.001]
      ], 14);
      addMesh(this.torso, ridge, this.shell, true).position.set(i % 2 === 0 ? 0.016 : -0.026, y, i * 0.022);
    }

    this.buildHead();
    this.buildLimbs();
  }

  private buildHead(): void {
    this.head.position.set(0, 0.77, 0.22);
    this.torso.add(this.head);
    addMesh(this.head, loft([
      [-0.16, 0, 0.049, 0.002, 0.002], [-0.11, -0.01, 0.019, 0.093, 0.084],
      [-0.035, 0, -0.021, 0.144, 0.13], [0.06, 0.016, -0.045, 0.17, 0.153],
      [0.145, 0.022, -0.072, 0.124, 0.119], [0.21, 0.033, -0.105, 0.002, 0.002]
    ]), this.shell, true);

    const dish = new THREE.Group();
    dish.position.set(0.012, 0.046, 0.153);
    dish.rotation.set(Math.PI / 2 - 0.12, 0.08, -0.14);
    this.head.add(dish);
    const socket = new THREE.MeshStandardMaterial({
      color: 0x3c2625, roughness: 0.62, vertexColors: true, bumpMap: this.skin.bumpMap, bumpScale: 0.019
    });
    const membrane = new THREE.MeshStandardMaterial({
      color: 0x783c36, emissive: 0x3f0702, emissiveIntensity: 0.25,
      roughness: 0.40, vertexColors: true, map: this.skin.map, bumpMap: this.skin.bumpMap, bumpScale: 0.04
    });
    addMesh(dish, loft([
      [-0.1, 0, 0, 0.072, 0.085], [-0.035, 0, 0, 0.136, 0.115],
      [0.045, 0, 0, 0.174, 0.151], [0.078, 0, 0, 0.174, 0.15],
      [0.087, 0, 0, 0.151, 0.132]
    ], 40, 0.1), this.shell, true);
    addMesh(dish, loft([
      [0.087, 0, 0, 0.151, 0.132], [0.065, 0, 0, 0.144, 0.123],
      [0.021, 0, 0, 0.116, 0.101], [-0.021, 0, 0, 0.069, 0.059],
      [-0.042, 0, 0, 0.001, 0.001]
    ], 40, 0.1), socket);
    addMesh(dish, loft([
      [0.064, 0, 0, 0.135, 0.115], [0.024, 0, 0, 0.114, 0.098],
      [-0.007, 0, 0, 0.082, 0.069], [-0.025, 0, 0, 0.043, 0.038],
      [-0.02, 0, 0, 0.016, 0.016], [-0.01, 0, 0, 0.001, 0.001]
    ], 40, 0.07), membrane);

    for (let ray = 0; ray < 7; ray++) {
      const angle = ray / 7 * Math.PI * 2;
      const x = Math.cos(angle);
      const z = Math.sin(angle) * 0.85;
      addMesh(dish, strand([
        [x * 0.026, -0.017, z * 0.026], [x * 0.056, -0.01, z * 0.055],
        [x * 0.092, 0.012, z * 0.094], [x * 0.122, 0.048, z * 0.126]
      ], ray % 3 === 0 ? 0.004 : 0.0028), ray % 3 === 0 ? this.core : this.tendon);
    }

    addMesh(dish, loft([
      [-0.023, 0, 0, 0.015, 0.023], [-0.007, 0, 0, 0.013, 0.036],
      [0.005, 0, 0, 0.007, 0.029], [0.008, 0, 0, 0.001, 0.001]
    ], 16, 0.04), this.core);

    for (const { side, group } of this.pinnae) {
      const height = side < 0 ? 0.35 : 0.245;
      group.position.set(side * 0.123, side < 0 ? 0.056 : -0.015, side < 0 ? 0.003 : -0.048);
      this.head.add(group);
      addMesh(group, loft([
        [-0.03, 0, -0.018, 0.003, 0.003], [0.015, side * 0.009, -0.025, 0.063, 0.052],
        [height * 0.42, side * 0.032, -0.015, 0.081, 0.048],
        [height * 0.70, side * 0.051, 0.033, 0.068, 0.024],
        [height * 0.91, side * 0.069, 0.064, 0.027, 0.013],
        [height, side * 0.087, 0.081, 0.001, 0.001]
      ], 20), this.shell, true);
      addMesh(group, strand([
        [0, 0.04, 0.026], [side * 0.018, height * 0.42, 0.038],
        [side * 0.038, height * 0.66, 0.058], [side * 0.066, height * 0.88, 0.076]
      ], 0.014), this.tendon);
      addMesh(group, strand([
        [side * 0.014, height * 0.28, 0.039], [side * 0.021, height * 0.48, 0.046],
        [side * 0.043, height * 0.71, 0.069]
      ], 0.004), this.core);
    }

    this.eyeLight.position.set(0, 0.073, 0.385);
    this.head.add(this.eyeLight);
  }

  private buildLimbs(): void {
    for (const { side, shoulder, elbow } of this.arms) {
      const lower = side < 0 ? 0.53 : 0.49;
      shoulder.position.set(side * 0.284, 0.57 + side * 0.018, 0.024);
      elbow.position.set(0, -0.424, 0);
      this.torso.add(shoulder);
      shoulder.add(elbow);
      addMesh(shoulder, loft([
        [-0.468, 0, 0, 0.002, 0.002], [-0.426, 0, 0.001, 0.057, 0.06],
        [-0.32, side * 0.025, -0.027, 0.061, 0.055], [-0.21, side * 0.028, -0.02, 0.084, 0.071],
        [-0.07, side * 0.008, -0.012, 0.122, 0.101], [0.024, -side * 0.023, -0.018, 0.112, 0.091],
        [0.09, -side * 0.042, -0.028, 0.008, 0.009]
      ]), this.skin, true);
      addMesh(elbow, loft([
        [-lower - 0.076, 0, 0.03, 0.002, 0.002],
        [-lower - 0.021, side * 0.006, 0.026, 0.061, 0.039], [-lower + 0.047, 0, 0.02, 0.037, 0.032],
        [-0.29, side * 0.023, -0.006, 0.048, 0.044], [-0.18, side * 0.028, -0.032, 0.066, 0.052],
        [-0.045, side * 0.008, -0.012, 0.079, 0.062], [0.046, 0, 0.008, 0.002, 0.002]
      ]), this.skin, true);
      addMesh(elbow, loft([
        [-0.45, side * 0.019, -0.016, 0.002, 0.002], [-0.32, side * 0.044, -0.033, 0.029, 0.026],
        [-0.15, side * 0.057, -0.063, 0.039, 0.035], [-0.049, side * 0.039, -0.07, 0.047, 0.037],
        [0.014, side * 0.023, -0.075, 0.017, 0.02], [0.052, side * 0.019, -0.113, 0.001, 0.001]
      ], 16), this.shell, true);

      for (let finger = 0; finger < 3; finger++) {
        const spread = (finger - 1) * 0.038;
        const reach = lower + (finger === 1 ? 0.28 : 0.22);
        addMesh(elbow, loft([
          [-reach, spread * 1.28, 0.157, 0.001, 0.001],
          [-reach + 0.047, spread * 1.49, 0.117, 0.01, 0.012],
          [-lower - 0.112, spread * 1.65, 0.056, 0.014, 0.019],
          [-lower - 0.029, spread, 0.034, 0.02, 0.021]
        ], 12), this.shell);
      }
    }

    for (const [index, { thigh, shin, foot }] of this.legs.entries()) {
      const side = index === 0 ? -1 : 1;
      this.pelvis.add(thigh);
      thigh.position.x = side * 0.152;
      thigh.add(shin);
      shin.position.y = -THIGH_LENGTH;
      shin.add(foot);
      foot.position.y = -SHIN_LENGTH;
      addMesh(thigh, loft([
        [-0.49, 0, 0, 0.002, 0.002], [-0.433, 0, 0.014, 0.067, 0.082],
        [-0.326, side * 0.015, 0.016, 0.075, 0.093], [-0.169, side * 0.023, -0.015, 0.108, 0.119],
        [-0.039, side * 0.012, -0.015, 0.112, 0.102], [0.07, -side * 0.012, 0, 0.002, 0.002]
      ]), this.skin, true);
      addMesh(shin, loft([
        [-0.49, 0, 0, 0.002, 0.002], [-0.445, 0, -0.016, 0.035, 0.041],
        [-0.315, 0, -0.052, 0.043, 0.058], [-0.20, side * 0.01, -0.06, 0.054, 0.088],
        [-0.068, side * 0.01, -0.022, 0.074, 0.075], [0.018, 0, 0.021, 0.059, 0.062],
        [0.066, 0, 0.032, 0.002, 0.002]
      ]), this.skin, true);
      addMesh(shin, strand([
        [0, -0.424, -0.044], [side * 0.022, -0.31, -0.109],
        [side * 0.029, -0.18, -0.128], [side * 0.041, -0.027, -0.057]
      ], 0.018), this.tendon);
      addMesh(foot, loft([
        [-ANKLE_HEIGHT, 0, 0.039, 0.033, 0.087], [-0.085, 0, 0.042, 0.074, 0.116],
        [-0.051, 0, 0.042, 0.072, 0.113], [-0.01, 0, -0.011, 0.044, 0.064],
        [0.034, 0, -0.017, 0.034, 0.042], [0.067, 0, -0.014, 0.002, 0.002]
      ]), this.skin, true);
      for (const x of [-0.046, 0.036]) {
        addMesh(foot, strand([
          [x, -0.063, 0.102], [x, -0.071, 0.154],
          [x * 1.2, -0.087, 0.197 - x * 0.25]
        ], 0.016), this.shell);
      }
    }
  }

  activate(spawnPos: THREE.Vector3): void {
    this.ai.setActive(true, spawnPos);
    this.group.position.copy(spawnPos);
    this.group.visible = true;
  }

  deactivate(): void {
    this.ai.setActive(false);
    this.group.visible = false;
  }

  update(dt: number, player: PlayerPerceptionState): void {
    if (!this.ai.isActive()) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const { x, z } = this.ai.position;
    this.ai.update(dt, player);

    this.group.position.copy(this.ai.position);
    this.group.rotation.y = this.ai.getHeadingYaw();

    const distance = Math.hypot(this.ai.position.x - x, this.ai.position.z - z);
    this.animate(dt, this.ai.getState(), distance);
  }

  private animate(dt: number, state: MonsterState, distance: number): void {
    if (this.lastState !== state) {
      this.stateTime = 0;
      this.lastState = state;
    } else {
      this.stateTime += dt;
    }
    this.time += dt;

    const chasing = state === 'CHASE';
    const listening = state === 'SEARCH' || state === 'INVESTIGATE' || state === 'IDLE';
    const attack = state === 'ATTACK' ? Math.sin(Math.PI * Math.min(this.stateTime / 0.48, 1)) : 0;
    // 导航的传送式脱困不会推进步态。堵住时也会自然收脚。
    const travel = distance <= dt * 5.5 + 0.001 ? distance : 0;
    const speed = dt > 0 ? travel / dt : 0;
    this.effort = THREE.MathUtils.damp(this.effort, Math.min(speed / 2.3, 1), 11, dt);
    this.run = THREE.MathUtils.damp(this.run, chasing ? 1 : 0, 7, dt);
    const stride = THREE.MathUtils.lerp(1.17, 1.66, this.run);
    this.stridePhase = (this.stridePhase + travel / stride) % 1;
    const gait = this.stridePhase * Math.PI * 2;
    const breath = Math.sin(this.time * (2.1 + this.run * 2));
    const impact = Math.pow(Math.max(0, Math.cos(gait * 2)), 3) * this.effort;
    const roll = Math.sin(gait - 0.35) * this.effort;

    this.pelvis.position.y = HIP_HEIGHT - this.run * 0.083 - impact * 0.045 + (1 - this.effort) * breath * 0.008;
    this.torso.rotation.set(0.15 + 0.32 * this.run + 0.35 * attack + impact * 0.047,
      -roll * 0.12, roll * (0.057 - this.run * 0.025));
    this.torso.scale.y = 1 + breath * (0.013 - this.run * 0.007);

    const scan = this.time * 2.2 + 0.65 * Math.sin(this.time * 1.31);
    const headTurn = Math.tanh(Math.sin(scan) * 3.3) * (listening ? 0.32 : 0.11);
    this.head.rotation.set(-0.12 - this.run * 0.23 - attack * 0.23 - impact * 0.065,
      headTurn - this.torso.rotation.y * 0.8, -0.09 + Math.sin(scan * 0.7) * (listening ? 0.16 : 0.045));

    for (const { side, group } of this.pinnae) {
      const flick = Math.pow(Math.max(0, Math.sin(scan * 1.84 + side * 1.2)), 14) * 0.16;
      group.rotation.z = -side * (0.24 + (side > 0 ? 0.52 : 0) + (listening ? 0.25 : 0.07) - this.run * 0.25 + flick);
      group.rotation.x = -0.16 - this.run * 0.32 + impact * 0.11;
      group.rotation.y = -side * (0.22 + headTurn * 0.41);
    }

    for (const { side, shoulder, elbow } of this.arms) {
      const swing = Math.sin(gait - 0.55) * side * this.effort;
      shoulder.rotation.set(
        -0.23 + swing * (0.34 + this.run * 0.23) - attack * 0.96 - this.run * 0.16,
        side * (0.07 + this.run * 0.12),
        side * (0.135 + this.run * 0.13 + attack * 0.20) + roll * 0.043
      );
      elbow.rotation.x = -0.23 - 0.39 * this.run - swing * 0.13 - attack * 0.46;
    }

    this.legs.forEach((leg, index) => {
      this.poseLeg(leg, (this.stridePhase + index * 0.5) % 1, stride);
    });
    this.core.emissiveIntensity = (chasing ? 2.55 : 1.55) + breath * 0.17 + attack * 0.75;
    this.eyeLight.intensity = (chasing ? 2.4 : 1.1) + breath * 0.12;
  }

  private poseLeg(leg: Leg, phase: number, stride: number): void {
    const stance = THREE.MathUtils.lerp(0.62, 0.49, this.run);
    const swing = THREE.MathUtils.clamp((phase - stance) / (1 - stance), 0, 1);
    const swingArc = Math.sin(swing * Math.PI);
    const travel = phase < stance
      ? stance / 2 - phase
      : (THREE.MathUtils.smoothstep(swing, 0, 1) - 0.5) * stance;
    const forward = travel * stride * this.effort + 0.039;
    const lift = swingArc ** 1.35 * (0.17 + 0.14 * this.run) * this.effort;
    const drop = this.pelvis.position.y - ANKLE_HEIGHT - lift;
    const reach = Math.min(Math.hypot(forward, drop), THIGH_LENGTH + SHIN_LENGTH - 0.001);
    const hipAngle = Math.acos(
      (THIGH_LENGTH ** 2 + reach ** 2 - SHIN_LENGTH ** 2) / (2 * THIGH_LENGTH * reach)
    );
    const kneeAngle = Math.acos(
      (reach ** 2 - THIGH_LENGTH ** 2 - SHIN_LENGTH ** 2) / (2 * THIGH_LENGTH * SHIN_LENGTH)
    );
    leg.thigh.rotation.x = Math.atan2(-forward, drop) - hipAngle;
    leg.shin.rotation.x = kneeAngle;
    leg.foot.rotation.x = -leg.thigh.rotation.x - kneeAngle
      + swingArc * Math.cos(swing * Math.PI) * this.effort * 0.32;
  }
}
