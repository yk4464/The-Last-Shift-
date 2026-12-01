import * as THREE from 'three';
import { GameConfig } from '../game/GameConfig';
import { EventBus } from '../utils/EventBus';
import { MathUtils } from '../utils/MathUtils';

export class Flashlight {
  public readonly spotLight: THREE.SpotLight;
  public readonly fillLight: THREE.PointLight;
  public readonly target: THREE.Object3D;
  public readonly handheldMesh: THREE.Group;

  private enabled = true;
  private battery: number = GameConfig.FLASHLIGHT.MAX_BATTERY;
  private malfunctionTimer = 0;
  private flickerPhase = 0;
  private reducedFlashing = false;
  private lensMat: THREE.MeshStandardMaterial;

  constructor(private readonly events: EventBus) {
    this.spotLight = new THREE.SpotLight(
      0xffecd6,
      GameConfig.FLASHLIGHT.FULL_INTENSITY,
      GameConfig.FLASHLIGHT.DISTANCE,
      GameConfig.FLASHLIGHT.ANGLE,
      GameConfig.FLASHLIGHT.PENUMBRA,
      1.7
    );
    this.spotLight.castShadow = true;
    this.spotLight.shadow.mapSize.width = 1024;
    this.spotLight.shadow.mapSize.height = 1024;
    this.spotLight.shadow.camera.near = 0.16;
    this.spotLight.shadow.camera.far = GameConfig.FLASHLIGHT.DISTANCE;
    this.spotLight.shadow.bias = -0.00018;
    this.spotLight.shadow.normalBias = 0.012;
    this.spotLight.shadow.radius = 2.6;

    // Close bounce fill light
    this.fillLight = new THREE.PointLight(0xdceeff, 0.5, 6, 1.6);
    this.target = new THREE.Object3D();
    this.spotLight.target = this.target;

    this.handheldMesh = new THREE.Group();
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0x343735,
      roughness: 0.34,
      metalness: 0.72
    });
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x858372,
      roughness: 0.29,
      metalness: 0.82
    });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x202622, roughness: 0.82 });
    this.lensMat = new THREE.MeshPhysicalMaterial({
      color: 0x73766e,
      emissive: 0xe8d4a5,
      emissiveIntensity: 0.63,
      roughness: 0.16,
      clearcoat: 1
    });

    const profile = [
      [0, -0.109], [0.022, -0.109], [0.026, -0.103], [0.027, -0.078],
      [0.025, -0.073], [0.025, 0.053], [0.031, 0.063], [0.034, 0.089],
      [0.045, 0.113], [0.045, 0.145], [0.043, 0.151], [0.036, 0.151], [0.034, 0.135]
    ].map(([r, z]) => new THREE.Vector2(r, z));
    const barrel = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), barrelMat);
    barrel.rotation.x = Math.PI / 2;
    this.handheldMesh.add(barrel);

    const ring = (radius: number, thickness: number, z: number, material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, thickness, 12, 48), material);
      mesh.position.z = z;
      this.handheldMesh.add(mesh);
    };
    ring(0.04, 0.003, -0.145, bezelMat);
    ring(0.032, 0.002, -0.083, bezelMat);
    ring(0.025, 0.0018, 0.083, bezelMat);
    for (let i = 0; i < 11; i++) ring(0.025, 0.0024, 0.062 - i * 0.01, gripMat);

    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.034, 40, 20), this.lensMat);
    lens.scale.z = 0.16;
    lens.position.z = -0.135;
    const switchCap = new THREE.Mesh(new THREE.SphereGeometry(0.012, 24, 12), gripMat);
    switchCap.scale.set(0.74, 0.38, 1.2);
    switchCap.position.set(0, 0.031, -0.075);
    const indicator = new THREE.Mesh(
      new THREE.SphereGeometry(0.0025, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x95b39b })
    );
    indicator.position.set(0, 0.035, -0.095);
    this.handheldMesh.add(lens, switchCap, indicator);
  }

  attachToCamera(camera: THREE.Camera, scene: THREE.Scene): void {
    this.spotLight.position.set(0.21, -0.16, -0.56);
    this.fillLight.position.set(0.08, -0.04, -0.68);
    this.target.position.set(0, -0.05, -8);
    this.handheldMesh.position.set(0.255, -0.228, -0.37);
    this.handheldMesh.rotation.set(-0.09, 0.14, -0.13);

    camera.add(this.spotLight);
    camera.add(this.fillLight);
    camera.add(this.target);
    camera.add(this.handheldMesh);
    if (!camera.parent) {
      scene.add(camera);
    }
  }

  setReducedFlashing(reduced: boolean): void {
    this.reducedFlashing = reduced;
  }

  setShadowResolution(size: number): void {
    const shadow = this.spotLight.shadow;
    if (shadow.mapSize.x === size) return;
    shadow.map?.dispose();
    shadow.map = null;
    shadow.mapSize.set(size, size);
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    this.syncLightIntensity();
    this.emitState();
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.syncLightIntensity();
    this.emitState();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isEffectivelyLit(): boolean {
    return this.enabled && this.battery > 0 && this.malfunctionTimer <= 0;
  }

  getBattery(): number {
    return this.battery;
  }

  setBattery(value: number): void {
    this.battery = MathUtils.clamp(value, 0, GameConfig.FLASHLIGHT.MAX_BATTERY);
    this.syncLightIntensity();
    this.emitState();
  }

  recharge(amount = GameConfig.FLASHLIGHT.BATTERY_PICKUP_AMOUNT): number {
    this.battery = MathUtils.clamp(
      this.battery + amount,
      0,
      GameConfig.FLASHLIGHT.MAX_BATTERY
    );
    this.syncLightIntensity();
    this.emitState();
    return this.battery;
  }

  triggerMalfunction(durationSeconds = 2.0): void {
    this.malfunctionTimer = Math.max(this.malfunctionTimer, durationSeconds);
    this.emitState();
  }

  update(dt: number): void {
    this.flickerPhase += dt * 14;

    if (this.malfunctionTimer > 0) {
      this.malfunctionTimer = Math.max(0, this.malfunctionTimer - dt);
    }

    if (this.enabled && this.battery > 0) {
      this.battery = MathUtils.clamp(
        this.battery - GameConfig.FLASHLIGHT.DRAIN_PER_SECOND * dt,
        0,
        GameConfig.FLASHLIGHT.MAX_BATTERY
      );
    }

    this.syncLightIntensity();
    this.emitState();
  }

  private syncLightIntensity(): void {
    if (!this.enabled) {
      this.spotLight.intensity = 0;
      this.fillLight.intensity = 0.28; // dark-adaptation visibility
      this.lensMat.emissiveIntensity = 0.05;
      return;
    }

    if (this.battery <= 0.01) {
      // Reserve dynamo glow: player can still navigate even if battery hits 0%
      this.spotLight.intensity = GameConfig.FLASHLIGHT.EMERGENCY_RESERVE_INTENSITY;
      this.fillLight.intensity = 0.3;
      this.lensMat.emissiveIntensity = 0.24;
      return;
    }

    let factor = 1.0;

    if (this.battery < GameConfig.FLASHLIGHT.LOW_BATTERY_THRESHOLD) {
      const ratio = this.battery / GameConfig.FLASHLIGHT.LOW_BATTERY_THRESHOLD;
      const pulse = this.reducedFlashing ? 0.85 : 0.72 + 0.28 * Math.sin(this.flickerPhase * 1.7);
      factor *= MathUtils.clamp(ratio * pulse, 0.32, 1.0);
    }

    if (this.malfunctionTimer > 0) {
      if (this.reducedFlashing) {
        factor *= 0.35;
      } else {
        const wave = Math.sin(this.flickerPhase * 3.8) + Math.cos(this.flickerPhase * 2.1);
        factor *= wave > 0.2 ? 0.2 : 0.82;
      }
    }

    this.spotLight.intensity = GameConfig.FLASHLIGHT.FULL_INTENSITY * factor;
    this.fillLight.intensity = 0.5 * factor;
    this.lensMat.emissiveIntensity = 0.63 * factor;
  }

  private emitState(): void {
    this.events.emit('player:flashlight', {
      enabled: this.enabled,
      battery: this.battery,
      malfunctioning: this.malfunctionTimer > 0
    });
  }
}
