import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { AssetManager, MaterialKey } from '../game/AssetManager';
import { CollisionWorld } from './CollisionWorld';

type Coordinates = [number, number, number];

export class EnvironmentBuilder {
  private readonly bevels = new Map<string, THREE.BufferGeometry>();

  constructor(
    private readonly assets: AssetManager,
    private readonly collisionWorld: CollisionWorld
  ) {}

  private box(
    group: THREE.Group,
    key: MaterialKey,
    size: Coordinates,
    position: Coordinates,
    radius = 0
  ): THREE.Mesh {
    let geometry: THREE.BufferGeometry;
    if (radius === 0) {
      geometry = this.assets.getBoxGeometry(...size);
    } else {
      const cacheKey = `${size.join(',')}:${radius}`;
      geometry = this.bevels.get(cacheKey) ?? new RoundedBoxGeometry(...size, 1, radius);
      this.bevels.set(cacheKey, geometry);
    }
    const mesh = new THREE.Mesh(geometry, this.assets.getMaterial(key));
    mesh.position.set(...position);
    group.add(mesh);
    return mesh;
  }

  private shaft(
    group: THREE.Group,
    key: MaterialKey,
    radius: number,
    from: Coordinates,
    to: Coordinates
  ): void {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const direction = end.clone().sub(start);
    const mesh = new THREE.Mesh(
      this.assets.getCylinderGeometry(radius, radius, 1, 10),
      this.assets.getMaterial(key)
    );
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.scale.y = direction.length();
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    group.add(mesh);
  }

  private repeatedBoxes(
    group: THREE.Group,
    key: MaterialKey,
    size: Coordinates,
    positions: Coordinates[]
  ): void {
    const mesh = new THREE.InstancedMesh(
      this.assets.getBoxGeometry(...size),
      this.assets.getMaterial(key),
      positions.length
    );
    const matrix = new THREE.Matrix4();
    for (const [index, position] of positions.entries()) {
      mesh.setMatrixAt(index, matrix.makeTranslation(...position));
    }
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
  }

  createDesk(
    id: string,
    x: number,
    z: number,
    width = 2.0,
    depth = 0.9,
    rotY = 0
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = id;
    group.position.set(x, 0, z);
    group.rotation.y = rotY;

    const frameMat = this.assets.getMaterial('metal_dark');
    const brushMat = this.assets.getMaterial('metal_brushed');

    const isWorkshop = id === 'prop_storage_bench' || id === 'prop_electrical_bench'
      || id === 'prop_basement_crate';
    const top = this.box(group, isWorkshop ? 'metal_rusted' : 'wood_desk',
      [width, 0.065, depth], [0, 0.778, 0], 0.021);
    top.castShadow = true;
    top.receiveShadow = true;

    const edgeTrim = this.box(group, 'metal_brushed',
      [width - 0.018, 0.031, depth - 0.018], [0, 0.743, 0], 0.013);

    const modesty = new THREE.Mesh(
      this.assets.getBoxGeometry(width - 0.16, 0.64, 0.05),
      frameMat
    );
    modesty.position.set(0, 0.42, -depth / 2 + 0.08);

    const legX = -width / 2 + 0.08;
    this.repeatedBoxes(group, 'metal_dark', [0.07, 0.71, 0.07],
      [[legX, 0.385, depth / 2 - 0.085], [legX, 0.385, -depth / 2 + 0.085]]);
    this.box(group, 'metal_brushed', [0.071, 0.045, depth - 0.15], [legX, 0.18, 0]);
    this.repeatedBoxes(group, 'metal_rusted', [0.097, 0.025, 0.1],
      [[legX, 0.018, depth / 2 - 0.085], [legX, 0.018, -depth / 2 + 0.085]]);

    const pedestal = new THREE.Mesh(
      this.assets.getBoxGeometry(0.46, 0.72, depth - 0.14),
      frameMat
    );
    pedestal.position.set(width / 2 - 0.27, 0.36, 0);

    for (let d = 0; d < 3; d++) {
      const dy = 0.18 + d * 0.22;
      const dx = width / 2 - 0.27;
      const loose = isWorkshop && d === 1 ? 0.022 : 0;
      const front = depth / 2 - 0.055 + loose;
      this.box(group, 'metal_brushed', [0.4, 0.183, 0.03], [dx, dy, front], 0.01);
      this.box(group, 'metal_dark', [0.154, 0.047, 0.014], [dx, dy + 0.03, front + 0.02]);
      this.box(group, 'metal_brushed', [0.109, 0.016, 0.022], [dx, dy + 0.04, front + 0.022]);
    }

    const lampBase = new THREE.Mesh(this.assets.getCylinderGeometry(0.09, 0.11, 0.04, 12), frameMat);
    lampBase.position.set(-width / 2 + 0.28, 0.83, -depth / 2 + 0.22);
    const lampStem = new THREE.Mesh(this.assets.getCylinderGeometry(0.015, 0.015, 0.34, 8), brushMat);
    lampStem.position.set(-width / 2 + 0.28, 1.0, -depth / 2 + 0.22);
    const lampShade = new THREE.Mesh(this.assets.getCylinderGeometry(0.06, 0.12, 0.1, 12), frameMat);
    lampShade.position.set(-width / 2 + 0.32, 1.16, -depth / 2 + 0.26);
    const lampBulb = new THREE.Mesh(
      this.assets.getCylinderGeometry(0.045, 0.075, 0.03, 10),
      this.assets.getMaterial('emissive_amber')
    );
    lampBulb.position.set(-width / 2 + 0.32, 1.11, -depth / 2 + 0.26);

    edgeTrim.receiveShadow = true;
    group.add(modesty, pedestal, lampBase, lampStem, lampShade, lampBulb);

    const sizeX = Math.abs(Math.cos(rotY)) > 0.5 ? width : depth;
    const sizeZ = Math.abs(Math.cos(rotY)) > 0.5 ? depth : width;
    this.collisionWorld.addBox(id, x, 0.42, z, sizeX, 0.84, sizeZ, {
      enabled: true,
      blocksSight: false,
      tag: 'prop'
    });
    return group;
  }

  createHospitalBed(id: string, x: number, z: number, rotY = 0): THREE.Group {
    const group = new THREE.Group();
    group.name = id;
    group.position.set(x, 0, z);
    group.rotation.y = rotY;

    const steel = 'metal_brushed';
    const dark = 'metal_dark';
    this.box(group, dark, [1.08, 0.095, 2.09], [0, 0.52, 0], 0.028);
    this.box(group, steel, [1.1, 0.04, 2.12], [0, 0.553, 0], 0.016);
    const mattress = this.box(group, 'medical_fabric', [1.025, 0.18, 1.98], [0, 0.66, 0], 0.057);
    mattress.castShadow = true;
    mattress.receiveShadow = true;

    const disturbed = id === 'prop_exam_bed_2';
    const sheet = this.box(group, 'ceiling_panel', [0.94, 0.036, disturbed ? 0.73 : 1.24],
      [disturbed ? -0.025 : 0, 0.755, disturbed ? 0.5 : 0.31], 0.015);
    sheet.rotation.y = disturbed ? -0.11 : 0;
    this.box(group, 'medical_fabric', [0.89, 0.035, 0.124],
      [0, 0.778, disturbed ? 0.2 : -0.245], 0.013).rotation.y = disturbed ? -0.11 : 0;
    this.box(group, 'ceiling_panel', [0.71, 0.112, 0.36], [0.025, 0.795, -0.72], 0.052)
      .rotation.y = disturbed ? 0.16 : -0.06;

    for (const [end, y, boardHeight] of [[-1, 0.8, 0.39], [1, 0.72, 0.26]]) {
      const zEnd = end * 1.035;
      this.box(group, steel, [1.07, boardHeight, 0.077], [0, y, zEnd], 0.033);
      this.box(group, 'medical_fabric', [0.83, boardHeight * 0.68, 0.025],
        [0, y, zEnd + end * 0.021], 0.012);
      if (end === 1) {
        this.box(group, 'paper_note', [0.17, 0.094, 0.013], [0.24, y, 1.068], 0.003);
      }
      for (const lx of [-0.47, 0.47]) {
        const wheelZ = end * 0.94;
        this.shaft(group, steel, 0.031, [lx, 0.14, wheelZ], [lx, y - 0.1, zEnd]);
        this.shaft(group, dark, 0.068, [lx - 0.033, 0.069, wheelZ], [lx + 0.033, 0.069, wheelZ]);
        this.shaft(group, steel, 0.028, [lx - 0.036, 0.069, wheelZ], [lx + 0.036, 0.069, wheelZ]);
      }
    }

    for (const side of [-1, 1]) {
      const sx = side * 0.55;
      const railY = disturbed && side === 1 ? 0.63 : 0.88;
      this.shaft(group, steel, 0.022, [sx, railY, -0.72], [sx, railY, 0.45]);
      for (const rz of [-0.64, -0.16, 0.36]) {
        this.shaft(group, steel, 0.017, [sx, 0.548, rz], [sx, railY, rz - 0.065]);
      }
      this.shaft(group, dark, 0.029, [sx * 0.78, 0.21, -0.89], [sx * 0.78, 0.21, 0.89]);
    }
    this.shaft(group, steel, 0.033, [-0.36, 0.22, -0.6], [0.36, 0.49, 0.6]);
    this.shaft(group, steel, 0.033, [0.36, 0.22, 0.6], [-0.36, 0.49, -0.6]);

    if (!disturbed) {
      this.shaft(group, steel, 0.019, [0.49, 0.54, -0.84], [0.49, 1.79, -0.84]);
      this.shaft(group, steel, 0.012, [0.29, 1.79, -0.84], [0.5, 1.79, -0.84]);
      this.shaft(group, dark, 0.028, [0.49, 1.21, -0.84], [0.49, 1.32, -0.84]);
      this.box(group, 'glass_tinted', [0.11, 0.19, 0.045], [0.31, 1.66, -0.84], 0.019);
      this.box(group, 'paper_note', [0.082, 0.067, 0.004], [0.31, 1.66, -0.815]);
      const tube = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.31, 1.57, -0.84),
        new THREE.Vector3(0.34, 1.39, -0.81),
        new THREE.Vector3(0.33, 0.9, -0.75),
        new THREE.Vector3(0.46, 0.79, -0.48)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(tube, 12, 0.006, 5),
        this.assets.getMaterial(dark)));
    }

    const sizeX = Math.abs(Math.cos(rotY)) > 0.5 ? 1.15 : 2.15;
    const sizeZ = Math.abs(Math.cos(rotY)) > 0.5 ? 2.15 : 1.15;
    this.collisionWorld.addBox(id, x, 0.5, z, sizeX, 1.0, sizeZ, {
      enabled: true,
      blocksSight: false,
      tag: 'prop'
    });
    return group;
  }

  createHidingLockerMesh(x: number, z: number, rotY = 0): THREE.Group {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotY;

    const dark = 'metal_dark';
    const steel = 'metal_brushed';
    const body = this.box(group, dark, [0.98, 2.18, 0.86], [0, 1.09, 0], 0.031);
    body.castShadow = true;
    body.receiveShadow = true;

    const slats: Coordinates[] = [];
    for (const side of [-1, 1]) {
      const dx = side * 0.224;
      this.box(group, steel, [0.421, 1.96, 0.054], [dx, 1.09, 0.415], 0.019);
      this.box(group, dark, [0.29, 0.19, 0.021], [dx, 1.66, 0.446], 0.008);
      this.box(group, 'emissive_cyan', [0.255, 0.024, 0.012], [dx, 1.66, 0.458]);
      this.box(group, 'metal_rusted', [0.11, 0.061, 0.017], [dx, 1.87, 0.45]);
      this.box(group, dark, [0.255, 0.1, 0.01], [dx, 0.22, 0.445]);
      for (let i = 0; i < 4; i++) {
        slats.push([dx, 1.598 + i * 0.043, 0.464]);
      }
      for (const hy of [0.41, 1.83]) {
        this.shaft(group, 'metal_rusted', 0.018, [dx + side * 0.2, hy - 0.04, 0.45],
          [dx + side * 0.2, hy + 0.04, 0.45]);
      }
    }
    this.repeatedBoxes(group, steel, [0.268, 0.018, 0.017], slats);
    this.box(group, dark, [0.055, 0.23, 0.049], [-0.059, 1.12, 0.461], 0.012);
    this.box(group, steel, [0.027, 0.118, 0.019], [-0.059, 1.12, 0.485], 0.007);
    return group;
  }

  createStorageShelf(id: string, x: number, z: number, width = 2.2, depth = 0.7, rotY = 0): THREE.Group {
    const group = new THREE.Group();
    group.name = id;
    group.position.set(x, 0, z);
    group.rotation.y = rotY;

    const metalMat = this.assets.getMaterial('metal_rusted');
    const brushMat = this.assets.getMaterial('metal_brushed');
    const dark = 'metal_dark';
    const rust = 'metal_rusted';
    const rims: Coordinates[] = [];

    for (let h = 0.25; h <= 1.85; h += 0.52) {
      const plank = new THREE.Mesh(this.assets.getBoxGeometry(width, 0.05, depth), metalMat);
      plank.position.set(0, h, 0);
      plank.castShadow = true;
      plank.receiveShadow = true;
      group.add(plank);
      rims.push([0, h - 0.041, depth / 2 - 0.03],
        [0, h - 0.041, -depth / 2 + 0.03]);
    }
    this.repeatedBoxes(group, dark, [width - 0.1, 0.056, 0.035], rims);

    const postOffsets = [
      [-width / 2 + 0.05, -depth / 2 + 0.05],
      [width / 2 - 0.05, -depth / 2 + 0.05],
      [-width / 2 + 0.05, depth / 2 - 0.05],
      [width / 2 - 0.05, depth / 2 - 0.05]
    ];

    const plates: Coordinates[] = [];
    const holes: Coordinates[] = [];
    for (const [px, pz] of postOffsets) {
      const post = new THREE.Mesh(this.assets.getBoxGeometry(0.07, 2.05, 0.07), metalMat);
      post.position.set(px, 1.025, pz);
      group.add(post);
      plates.push([px, 0.024, pz]);
      if (pz > 0) {
        for (const py of [0.39, 0.51, 0.92, 1.04, 1.44, 1.56, 1.95]) {
          holes.push([px, py, pz + 0.035]);
        }
      }
    }
    this.repeatedBoxes(group, dark, [0.098, 0.042, 0.098], plates);
    this.repeatedBoxes(group, dark, [0.022, 0.042, 0.008], holes);
    const braceZ = -depth / 2 + 0.063;
    for (const sign of [-1, 1]) {
      const nearEdge = sign * (width / 2 - 0.085);
      const farEdge = -nearEdge;
      const diagonal = new THREE.Vector2(farEdge - nearEdge, 1.42);
      const brace = this.box(group, rust, [diagonal.length(), 0.042, 0.02],
        [0, 1.01, braceZ - sign * 0.011]);
      brace.rotation.z = Math.atan2(diagonal.y, diagonal.x);
    }

    const loaded = id !== 'prop_storage_shelf_2';
    const crateX = loaded ? -0.48 : 0.51;
    const crateY = loaded ? 0.953 : 1.454;
    this.box(group, 'wood_desk', [0.49, 0.323, 0.42], [crateX, crateY, -0.03], 0.015);
    this.box(group, 'wood_desk', [0.511, 0.041, 0.438], [crateX, crateY + 0.162, -0.03], 0.01);
    this.repeatedBoxes(group, rust, [0.045, 0.326, 0.021],
      [[crateX - 0.17, crateY, 0.184], [crateX + 0.17, crateY, 0.184]]);
    this.box(group, 'paper_note', [0.124, 0.059, 0.01], [crateX, crateY + 0.06, 0.185]);

    const canX = loaded ? 0.32 : 0.73;
    const drum = new THREE.Mesh(this.assets.getCylinderGeometry(0.157, 0.157, 0.38, 14), brushMat);
    drum.position.set(canX, 0.465, 0);
    group.add(drum);
    for (const cy of [0.287, 0.435, 0.625]) {
      this.shaft(group, rust, 0.164, [canX, cy - 0.013, 0], [canX, cy + 0.013, 0]);
    }
    this.shaft(group, dark, 0.048, [canX - 0.048, 0.645, 0], [canX - 0.048, 0.665, 0]);
    if (!loaded) {
      this.box(group, dark, [0.39, 0.04, 0.33], [-0.64, 1.345, -0.065], 0.015);
      this.box(group, rust, [0.36, 0.04, 0.024], [-0.64, 1.37, 0.09]);
    }

    const sizeX = Math.abs(Math.cos(rotY)) > 0.5 ? width : depth;
    const sizeZ = Math.abs(Math.cos(rotY)) > 0.5 ? depth : width;
    this.collisionWorld.addBox(id, x, 1.0, z, sizeX, 2.0, sizeZ, {
      enabled: true,
      blocksSight: false,
      tag: 'prop'
    });
    return group;
  }

  createContainmentPod(
    id: string,
    x: number,
    z: number,
    shattered = false
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = id;
    group.position.set(x, 0, z);

    const dark = 'metal_dark';
    const steel = 'metal_brushed';
    const glassMat = this.assets.getMaterial('glass_tinted');
    const glow = shattered ? 'emissive_red' : 'emissive_cyan';
    const collar = (key: MaterialKey, top: number, bottom: number, sizeY: number, y: number) => {
      const mesh = new THREE.Mesh(this.assets.getCylinderGeometry(top, bottom, sizeY, 24),
        this.assets.getMaterial(key));
      mesh.position.y = y;
      group.add(mesh);
    };
    collar(dark, 0.86, 0.96, 0.12, 0.06);
    collar(steel, 0.85, 0.86, 0.05, 0.141);
    collar(dark, 0.8, 0.85, 0.26, 0.295);
    collar(glow, 0.79, 0.79, 0.032, 0.439);
    collar(steel, 0.808, 0.808, 0.052, 0.48);
    collar(steel, 0.82, 0.82, 0.09, 2.33);
    collar(dark, 0.89, 0.82, 0.23, 2.49);
    collar(steel, 0.86, 0.91, 0.1, 2.651);

    for (const angle of [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4]) {
      const px = Math.cos(angle) * 0.79;
      const pz = Math.sin(angle) * 0.79;
      const rib = new THREE.Group();
      rib.position.set(px, 0, pz);
      rib.rotation.y = Math.PI / 2 - angle;
      group.add(rib);
      this.box(rib, dark, [0.105, 2.04, 0.078], [0, 1.426, 0], 0.019);
      this.box(rib, steel, [0.052, 1.76, 0.033], [0, 1.426, 0.043], 0.014);
      this.repeatedBoxes(rib, steel, [0.15, 0.105, 0.078],
        [[0, 0.52, 0.008], [0, 2.29, 0.008]]);
    }
    this.box(group, dark, [0.31, 0.15, 0.085], [0, 0.32, 0.807], 0.018);
    this.box(group, 'hazard_stripe', [0.211, 0.049, 0.011], [0, 0.32, 0.854]);

    if (!shattered) {
      const cylinder = new THREE.Mesh(
        this.assets.getCylinderGeometry(0.774, 0.774, 1.84, 24),
        glassMat
      );
      cylinder.position.set(0, 1.42, 0);
      group.add(cylinder);
    } else {
      const stainShape = new THREE.Shape();
      stainShape.moveTo(-0.72, 0.25);
      stainShape.bezierCurveTo(-1.3, -0.02, -0.81, -0.95, -0.43, -1.02);
      stainShape.bezierCurveTo(-0.19, -1.08, 0.14, -1.42, 0.55, -1.16);
      stainShape.bezierCurveTo(0.9, -0.94, 0.33, -0.77, 0.72, -0.63);
      stainShape.bezierCurveTo(1.05, -0.48, 0.92, 0.1, 0.54, 0.26);
      stainShape.closePath();
      const stain = new THREE.Mesh(new THREE.ShapeGeometry(stainShape),
        this.assets.getMaterial('blood_grime'));
      stain.rotation.x = -Math.PI / 2;
      stain.position.y = 0.008;
      group.add(stain);

      // 玻璃残片靠近底座，地板上的痕迹不会形成障碍。
      for (const [shardX, shardZ, shardY, width, yaw] of [
        [-0.6, 0.46, 0.27, 0.34, 0.88],
        [0.08, 0.743, 0.16, 0.24, -0.16],
        [0.7, 0.31, 0.37, 0.21, 1.16],
        [0.47, -0.59, 0.26, 0.18, 2.65]
      ]) {
        const shape = new THREE.Shape();
        shape.moveTo(-width / 2, 0);
        shape.lineTo(width / 2, 0);
        shape.lineTo(width * 0.34, shardY * 0.54);
        shape.lineTo(-width * 0.12, shardY);
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false });
        const shard = new THREE.Mesh(geo, glassMat);
        shard.rotation.x = -Math.PI / 2;
        const shardPlacement = new THREE.Group();
        shardPlacement.position.set(shardX, 0.012, shardZ);
        shardPlacement.rotation.y = yaw;
        shardPlacement.add(shard);
        group.add(shardPlacement);
      }
    }

    this.collisionWorld.addBox(id, x, 1.3, z, 1.65, 2.6, 1.65, {
      enabled: true,
      blocksSight: !shattered,
      tag: 'prop'
    });
    return group;
  }

  createTerminalMesh(x: number, y: number, z: number, rotY = 0): THREE.Group {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotY;

    const dark = 'metal_dark';
    const steel = 'metal_brushed';
    this.box(group, dark, [0.46, 0.048, 0.29], [0, 0, -0.008], 0.018);
    this.box(group, steel, [0.119, 0.105, 0.09], [0, 0.062, -0.076], 0.02);
    this.box(group, dark, [0.6, 0.42, 0.1], [0, 0.28, -0.046], 0.038);
    this.box(group, steel, [0.555, 0.358, 0.034], [0, 0.289, 0.006], 0.016);
    this.box(group, 'emissive_cyan', [0.505, 0.293, 0.013], [0, 0.298, 0.024], 0.006);
    this.box(group, dark, [0.44, 0.031, 0.01], [0, 0.184, 0.034]);
    this.box(group, 'emissive_cyan', [0.038, 0.015, 0.011], [0.21, 0.12, 0.011]);
    this.box(group, steel, [0.42, 0.024, 0.16], [0, 0.032, 0.156], 0.008);
    const keys: Coordinates[] = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 11; col++) keys.push([-0.177 + col * 0.034, 0.05, 0.107 + row * 0.027]);
    }
    this.repeatedBoxes(group, dark, [0.025, 0.012, 0.019], keys);
    this.box(group, dark, [0.185, 0.012, 0.019], [0, 0.05, 0.189]);
    return group;
  }

  createWallPanelMesh(
    x: number,
    y: number,
    z: number,
    rotY = 0,
    accentKey: 'emissive_amber' | 'emissive_red' | 'emissive_green' | 'emissive_cyan' = 'emissive_amber'
  ): THREE.Group {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotY;

    const dark = 'metal_dark';
    const steel = 'metal_brushed';
    this.box(group, dark, [0.76, 0.96, 0.18], [0, 0, 0], 0.036);
    this.box(group, steel, [0.665, 0.847, 0.045], [0, 0, 0.079], 0.018);
    this.box(group, dark, [0.517, 0.167, 0.025], [0, 0.226, 0.109], 0.009);
    this.box(group, accentKey, [0.397, 0.087, 0.019], [-0.015, 0.225, 0.126], 0.007);
    this.box(group, 'hazard_stripe', [0.61, 0.07, 0.016], [0, -0.327, 0.107]);

    if (accentKey === 'emissive_green') {
      this.box(group, dark, [0.55, 0.298, 0.036], [0, -0.029, 0.106], 0.015);
      this.box(group, 'metal_rusted', [0.48, 0.063, 0.026], [0, -0.045, 0.131], 0.01);
      this.box(group, steel, [0.13, 0.12, 0.029], [0, -0.045, 0.146], 0.009);
      return group;
    }

    if (accentKey === 'emissive_red') {
      const buttons: Coordinates[] = [];
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3; col++) buttons.push([-0.11 + 0.11 * col, 0.086 - row * 0.087, 0.127]);
      }
      this.box(group, dark, [0.385, 0.347, 0.025], [0, -0.048, 0.109], 0.008);
      this.repeatedBoxes(group, steel, [0.077, 0.055, 0.029], buttons);
    } else {
      for (const bx of [-0.17, 0, 0.17]) {
        this.box(group, dark, [0.108, 0.196, 0.029], [bx, -0.07, 0.102], 0.01);
        this.box(group, steel, [0.065, 0.052, 0.037], [bx, -0.044, 0.127], 0.008);
      }
    }
    for (const cx of [-0.22, 0.22]) {
      this.shaft(group, steel, 0.028, [cx, 0.45, -0.02], [cx, 1.9, -0.02]);
      this.shaft(group, 'metal_rusted', 0.041, [cx, 0.488, -0.02], [cx, 0.584, -0.02]);
      this.shaft(group, dark, 0.036, [cx, 1.15, -0.02], [cx, 1.203, -0.02]);
    }
    return group;
  }

  createNoteMesh(x: number, y: number, z: number): THREE.Group {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const folder = new THREE.Mesh(
      this.assets.getBoxGeometry(0.34, 0.025, 0.44),
      this.assets.getMaterial('paper_note')
    );
    const marker = new THREE.Mesh(
      this.assets.getBoxGeometry(0.1, 0.035, 0.1),
      this.assets.getMaterial('emissive_amber')
    );
    marker.position.set(0.09, 0.018, -0.12);
    group.add(folder, marker);
    return group;
  }

  createKeyItemMesh(
    x: number,
    y: number,
    z: number,
    colorKey: 'emissive_amber' | 'emissive_cyan' | 'emissive_green' | 'emissive_red'
  ): THREE.Group {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const body = new THREE.Mesh(
      this.assets.getBoxGeometry(0.28, 0.07, 0.2),
      this.assets.getMaterial('metal_brushed')
    );
    const beacon = new THREE.Mesh(
      this.assets.getBoxGeometry(0.16, 0.09, 0.12),
      this.assets.getMaterial(colorKey)
    );
    beacon.position.set(0, 0.035, 0);
    group.add(body, beacon);
    return group;
  }

  createRoomSign(text: string, x: number, y: number, z: number, rotY = 0): THREE.Mesh {
    let signTex: THREE.CanvasTexture | null = null;
    const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
    if (typeof document !== 'undefined' && !isJsdom) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      let ctx: CanvasRenderingContext2D | null = null;
      try {
        ctx = canvas.getContext('2d');
      } catch {
        ctx = null;
      }
      if (ctx) {
        ctx.fillStyle = '#0c141c';
        ctx.fillRect(0, 0, 512, 128);
        ctx.strokeStyle = '#4fd1c5';
        ctx.lineWidth = 6;
        ctx.strokeRect(6, 6, 500, 116);
        ctx.fillStyle = '#4fd1c5';
        ctx.font = 'bold 16px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('AETHER-9 SECTOR B-09', 256, 34);
        ctx.fillStyle = '#f0f8ff';
        ctx.font = 'bold 34px monospace';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 256, 78);
        signTex = new THREE.CanvasTexture(canvas);
        signTex.colorSpace = THREE.SRGBColorSpace;
        signTex.anisotropy = 8;
      }
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: 0x1e4452,
      emissiveMap: signTex,
      emissiveIntensity: 0.95,
      roughness: 0.3
    });

    const mesh = new THREE.Mesh(this.assets.getBoxGeometry(1.42, 0.36, 0.06), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    return mesh;
  }

  createOverheadPipe(x: number, y: number, z: number, length: number, axis: 'x' | 'z'): THREE.Group {
    const group = new THREE.Group();
    group.name = 'overhead_service_pipe';
    group.position.set(x, y, z);
    if (axis === 'x') group.rotation.y = Math.PI / 2;

    const geo = this.assets.getCylinderGeometry(0.09, 0.09, length, 12);
    const mesh = new THREE.Mesh(geo, this.assets.getMaterial('metal_rusted'));
    mesh.rotation.x = Math.PI / 2;
    group.add(mesh);

    const hangers = Math.max(1, Math.floor(length / 4.2));
    const plates: Coordinates[] = [];
    const hangerTop = Math.max(0.15, 3.4 - y);
    for (let i = 0; i < hangers; i++) {
      const along = length * ((i + 0.55) / hangers - 0.5);
      this.shaft(group, 'metal_brushed', 0.111, [0, 0, along - 0.039], [0, 0, along + 0.039]);
      this.shaft(group, 'metal_dark', 0.019, [0, 0.091, along], [0, hangerTop, along]);
      plates.push([0, hangerTop - 0.014, along]);
    }
    this.repeatedBoxes(group, 'metal_dark', [0.162, 0.03, 0.106], plates);
    for (const end of [-1, 1]) {
      const along = end * (length / 2 - 0.09);
      this.shaft(group, 'metal_brushed', 0.132, [0, 0, along - 0.03], [0, 0, along + 0.03]);
    }
    return group;
  }
}
