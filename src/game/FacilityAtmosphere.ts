import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export class FacilityAtmosphere extends ShaderPass {
  private lamp?: THREE.SpotLight;

  constructor() {
    super({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        viewProjectionInverse: { value: new THREE.Matrix4() },
        eye: { value: new THREE.Vector3() },
        lampPosition: { value: new THREE.Vector3() },
        lampDirection: { value: new THREE.Vector3() },
        lampIntensity: { value: 0 },
        lampShadowMatrix: { value: new THREE.Matrix4() },
        tLampShadow: { value: null },
        useLampShadow: { value: false }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <packing>
        uniform sampler2D tDiffuse, tDepth, tLampShadow;
        uniform mat4 viewProjectionInverse, lampShadowMatrix;
        uniform vec3 eye, lampPosition, lampDirection;
        uniform float lampIntensity;
        uniform bool useLampShadow;
        varying vec2 vUv;

        float beamVisibility(vec3 p) {
          if (!useLampShadow) return 1.0;
          vec4 projected = lampShadowMatrix * vec4(p, 1.0);
          vec3 uvw = projected.xyz / projected.w;
          if (uvw.z < 0.0 || uvw.z > 1.0 || any(lessThan(uvw.xy, vec2(0))) ||
              any(greaterThan(uvw.xy, vec2(1)))) return 0.0;
          float depth = unpackRGBAToDepth(texture2D(tLampShadow, uvw.xy));
          return 1.0 - smoothstep(depth + 0.0003, depth + 0.002, uvw.z);
        }

        void main() {
          vec4 surface = texture2D(tDiffuse, vUv);
          float depth = texture2D(tDepth, vUv).x;
          vec4 hit = viewProjectionInverse * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
          vec3 ray = hit.xyz / hit.w - eye;
          float rayLength = length(ray);
          vec3 direction = ray / max(rayLength, 0.001);
          float travel = min(rayLength, 24.0);
          float stepLength = travel / 16.0;
          float opticalDepth = 0.0;
          float scatter = 0.0;

          for (int i = 0; i < 16; i++) {
            float t = (float(i) + 0.5) * stepLength;
            vec3 p = eye + direction * t;
            float floorMist = exp(-max(p.y, 0.0) * 2.6);
            float striation = 0.72 + 0.28 * sin(p.x * 1.5 + sin(p.z * 0.7) * 1.8);
            float density = (0.005 + 0.019 * floorMist * striation) * stepLength;
            opticalDepth += density;

            if (lampIntensity > 0.001 && t > 0.32) {
              vec3 offset = p - lampPosition;
              float d = length(offset);
              float beam = smoothstep(0.86, 0.985, dot(offset / max(d, 0.001), lampDirection));
              if (beam > 0.001 && d < 24.0) {
                scatter += density * beam * beamVisibility(p) *
                  smoothstep(0.32, 1.2, d) / (1.1 + d * d * 0.19);
              }
            }
          }

          float transmission = exp(-opticalDepth);
          vec3 mist = vec3(0.026, 0.039, 0.044) * (1.0 - transmission);
          vec3 beam = vec3(1.0, 0.91, 0.73) * scatter * lampIntensity;
          gl_FragColor = vec4(surface.rgb * transmission + mist + beam, surface.a);
        }
      `
    });
  }

  setDepthTexture(depthTexture: THREE.DepthTexture): void {
    this.uniforms.tDepth.value = depthTexture;
  }

  update(camera: THREE.PerspectiveCamera, lamp?: THREE.SpotLight): void {
    this.lamp = lamp;
    camera.updateWorldMatrix(true, false);
    this.uniforms.viewProjectionInverse.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld);
    this.uniforms.lampIntensity.value = 0;
    if (!lamp || lamp.intensity === 0) return;

    lamp.getWorldPosition(this.uniforms.lampPosition.value);
    lamp.target.getWorldPosition(this.uniforms.lampDirection.value)
      .sub(this.uniforms.lampPosition.value).normalize();
    this.uniforms.lampIntensity.value = lamp.intensity * 0.085;
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    deltaTime: number,
    maskActive: boolean
  ): void {
    const shadowTexture = renderer.shadowMap.enabled ? this.lamp?.shadow.map?.texture : null;
    this.uniforms.tLampShadow.value = shadowTexture ?? null;
    this.uniforms.useLampShadow.value = Boolean(shadowTexture && this.lamp?.castShadow);
    if (this.lamp) this.uniforms.lampShadowMatrix.value.copy(this.lamp.shadow.matrix);
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

export function createFacilityEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x4d5d5d).multiplyScalar(0.45);
  const geometry = new THREE.PlaneGeometry(1, 1);
  const materials: THREE.MeshBasicMaterial[] = [];

  // 模拟顶灯和室内反光板在金属、釉面上的冷暖反射。
  for (const [x, y, z, width, height, color, intensity] of [
    [-2, 3, -2, 5.8, 0.42, 0xd4e9e0, 1.9],
    [2, 3, 1.5, 4.4, 0.25, 0xb0cad2, 1.35],
    [-4, 0.7, 1, 1.5, 2.1, 0x657d77, 0.5],
    [3, 1.2, -3, 1.4, 0.5, 0xc18a5d, 0.4]
  ]) {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      toneMapped: false
    });
    materials.push(material);
    const panel = new THREE.Mesh(geometry, material);
    panel.position.set(x, y, z);
    panel.scale.set(width, height, 1);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  }

  const generator = new THREE.PMREMGenerator(renderer);
  try {
    return generator.fromScene(studio, 0.036, 0.1, 30);
  } finally {
    generator.dispose();
    geometry.dispose();
    for (const material of materials) material.dispose();
  }
}
