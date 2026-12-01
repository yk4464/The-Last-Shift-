import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { createFacilityEnvironment, FacilityAtmosphere } from './FacilityAtmosphere';
import { GRAPHICS_PRESETS } from './GameConfig';
import { Logger } from '../utils/Logger';

const CinematicHorrorShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0.0 },
    uGrainIntensity: { value: 0.0018 },
    uVignetteDarkness: { value: 0.26 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrainIntensity;
    uniform float uVignetteDarkness;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3  = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float inShadow = 1.0 - smoothstep(0.0, 0.18, luma);
      col *= mix(vec3(1.0), vec3(0.88, 1.045, 1.07), inShadow);

      vec2 frame = (vUv - 0.5) * vec2(1.0, 0.88);
      col *= 1.0 - smoothstep(0.08, 0.44, dot(frame, frame)) * uVignetteDarkness;

      float noise = hash12(gl_FragCoord.xy + mod(uTime, 256.0) * 3.17) - 0.5;
      col = max(col + vec3(noise * uGrainIntensity * smoothstep(0.0, 0.08, luma)), 0.0);

      gl_FragColor = vec4(col, texel.a);
    }
  `
};

class FacilityOcclusion extends GTAOPass {
  constructor(scene: THREE.Scene, camera: THREE.Camera, private readonly resolutionScale: number) {
    super(scene, camera);
    this.blendIntensity = 0.72;
    this.updateGtaoMaterial({ radius: 0.46, thickness: 0.34, distanceFallOff: 0.85, samples: 24 });
    this.updatePdMaterial({ radius: 5, samples: 16 });
  }

  override setSize(width: number, height: number): void {
    super.setSize(
      Math.max(1, Math.round(width * this.resolutionScale)),
      Math.max(1, Math.round(height * this.resolutionScale))
    );
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    deltaTime: number,
    maskActive: boolean
  ): void {
    const autoUpdate = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    try {
      super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    } finally {
      renderer.shadowMap.autoUpdate = autoUpdate;
    }
  }

  override overrideVisibility(): void {
    super.overrideVisibility();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        if (materials.every((material) => material.transparent || !material.depthWrite)) object.visible = false;
      }
    });
  }

  override dispose(): void {
    super.dispose();
    this.gtaoMaterial.dispose();
    this.blendMaterial.dispose();
  }
}

export class SceneManager {
  public readonly scene: THREE.Scene;
  private renderer: THREE.WebGLRenderer | null = null;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private gradePass: ShaderPass | null = null;
  private occlusionPass: FacilityOcclusion | null = null;
  private atmospherePass: FacilityAtmosphere | null = null;
  private environment: THREE.WebGLRenderTarget | null = null;
  private softwareRenderer = false;
  private supportedSamples: readonly number[] = [];
  private container: HTMLElement | null = null;
  private currentQuality: 'low' | 'medium' | 'high' = 'high';
  private effectivePixelRatio = 1.0;
  private resizeHandler: (() => void) | null = null;
  private elapsed = 0;
  private shadowFrame = 0;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1214);
    this.scene.fog = new THREE.FogExp2(0x0b1214, GRAPHICS_PRESETS.high.fogDensity);
  }

  initialize(container: HTMLElement, quality: 'low' | 'medium' | 'high' = 'high'): boolean {
    this.container = container;
    this.currentQuality = quality;
    const preset = GRAPHICS_PRESETS[quality];

    const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
    if (isJsdom) {
      const fallbackCanvas = document.createElement('canvas');
      fallbackCanvas.id = 'game-canvas';
      fallbackCanvas.width = 1280;
      fallbackCanvas.height = 720;
      container.innerHTML = '';
      container.appendChild(fallbackCanvas);
      return true;
    }

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        stencil: false,
        depth: true
      });

      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.AgXToneMapping;
      this.renderer.toneMappingExposure = 1.2;
      this.renderer.shadowMap.enabled = preset.shadowsEnabled;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;

      const width = Math.max(1, container.clientWidth || window.innerWidth || 1280);
      const height = Math.max(1, container.clientHeight || window.innerHeight || 720);

      const gl = this.renderer.getContext();
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererName = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : '';
      this.softwareRenderer = /swiftshader|llvmpipe|software|basic render/i.test(rendererName);
      const halfFloat = this.renderer.capabilities.isWebGL2 && gl.getExtension('EXT_color_buffer_float');
      const gl2 = gl as WebGL2RenderingContext;
      const sampleCounts = halfFloat ? gl2.getInternalformatParameter(gl2.RENDERBUFFER, gl2.RGBA16F, gl2.SAMPLES) : [];
      this.supportedSamples = this.softwareRenderer ? [] : Array.from(sampleCounts as Int32Array | number[]);
      this.effectivePixelRatio = this.getPixelRatio(quality);
      this.renderer.setPixelRatio(this.effectivePixelRatio);
      this.renderer.setSize(width, height, true);

      container.innerHTML = '';
      this.renderer.domElement.id = 'game-canvas';
      container.appendChild(this.renderer.domElement);

      if (halfFloat) {
        this.environment = createFacilityEnvironment(this.renderer);
        this.scene.environment = this.environment.texture;
        this.scene.environmentIntensity = 0.58;
        this.setupPostProcessing(width, height, preset.msaaSamples);
      } else {
        Logger.warn('SceneManager', 'GPU does not support HDR render targets. Using direct rendering.');
      }
      this.applyQualityPreset(quality);

      this.resizeHandler = () => this.onWindowResize();
      window.addEventListener('resize', this.resizeHandler);
      return true;
    } catch (err) {
      Logger.warn('SceneManager', `WebGLRenderer fallback activated: ${(err as Error).message}`);
      this.dispose();
      const fallbackCanvas = document.createElement('canvas');
      fallbackCanvas.id = 'game-canvas';
      fallbackCanvas.width = container.clientWidth || 1280;
      fallbackCanvas.height = container.clientHeight || 720;
      container.innerHTML = '';
      container.appendChild(fallbackCanvas);
      return true;
    }
  }

  private setupPostProcessing(width: number, height: number, samples: number): void {
    if (!this.renderer) return;
    try {
      const renderTarget = new THREE.WebGLRenderTarget(
        width,
        height,
        {
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
          samples: this.selectSampleCount(samples)
        }
      );

      this.composer = new EffectComposer(this.renderer, renderTarget);
      this.composer.setPixelRatio(this.effectivePixelRatio);
      this.composer.setSize(width, height);

      this.atmospherePass = new FacilityAtmosphere();
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.23,
        0.44,
        1.05
      );

      this.fxaaPass = new ShaderPass(FXAAShader);
      this.updateFxaaUniforms(width, height);

      this.gradePass = new ShaderPass(CinematicHorrorShader);
      const outputPass = new OutputPass();

      this.composer.addPass(this.atmospherePass);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.gradePass);
      this.composer.addPass(this.fxaaPass);
      this.composer.addPass(outputPass);
    } catch (err) {
      Logger.warn('SceneManager', `Post-processing fallback to direct rendering: ${(err as Error).message}`);
      this.disposePostProcessing();
    }
  }

  private getPixelRatio(quality: 'low' | 'medium' | 'high'): number {
    const preset = GRAPHICS_PRESETS[quality];
    if (this.softwareRenderer) return Math.min(1, preset.renderScale);
    return Math.min(window.devicePixelRatio || 1, preset.pixelRatioMax) * preset.renderScale;
  }

  private selectSampleCount(requested: number): number {
    return Math.max(0, ...this.supportedSamples.filter((count) => count <= requested));
  }

  private updateFxaaUniforms(width: number, height: number): void {
    if (!this.fxaaPass) return;
    const pixelWidth = Math.max(1, width * this.effectivePixelRatio);
    const pixelHeight = Math.max(1, height * this.effectivePixelRatio);
    if (this.fxaaPass.material.uniforms['resolution']) {
      this.fxaaPass.material.uniforms['resolution'].value.set(1 / pixelWidth, 1 / pixelHeight);
    }
  }

  applyQualityPreset(quality: 'low' | 'medium' | 'high'): void {
    this.currentQuality = quality;
    const preset = GRAPHICS_PRESETS[quality];
    this.scene.fog = new THREE.FogExp2(0x0b1214, preset.fogDensity);

    if (this.renderer && this.container) {
      const width = Math.max(1, this.container.clientWidth || window.innerWidth || 1280);
      const height = Math.max(1, this.container.clientHeight || window.innerHeight || 720);

      this.effectivePixelRatio = this.getPixelRatio(quality);

      this.renderer.setPixelRatio(this.effectivePixelRatio);
      this.renderer.setSize(width, height, true);
      this.renderer.shadowMap.enabled = preset.shadowsEnabled;

      if (this.composer) {
        const samples = this.selectSampleCount(preset.msaaSamples);
        for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
          if (target.samples !== samples) {
            target.samples = samples;
            target.dispose();
          }
        }
        this.composer.setPixelRatio(this.effectivePixelRatio);
        this.composer.setSize(width, height);
      }
      if (this.occlusionPass) {
        this.occlusionPass.enabled = quality === 'high';
        this.occlusionPass.blendIntensity = quality === 'high' ? 0.72 : 0;
      }
      if (this.atmospherePass) this.atmospherePass.enabled = quality !== 'low';
      if (this.bloomPass) {
        this.bloomPass.enabled = preset.bloomEnabled;
      }
      if (this.fxaaPass) {
        this.fxaaPass.enabled = preset.fxaaEnabled;
        this.updateFxaaUniforms(width, height);
      }
    }
  }

  onWindowResize(): void {
    if (!this.container || !this.renderer) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth || 1280);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight || 720);
    this.effectivePixelRatio = this.getPixelRatio(this.currentQuality);
    this.renderer.setPixelRatio(this.effectivePixelRatio);
    this.renderer.setSize(width, height, true);
    if (this.composer) {
      this.composer.setPixelRatio(this.effectivePixelRatio);
      this.composer.setSize(width, height);
    }
    this.updateFxaaUniforms(width, height);
  }

  render(camera: THREE.PerspectiveCamera, dt = 0.016, flashlight?: THREE.SpotLight): void {
    if (!this.renderer) return;
    this.elapsed += dt;
    if (this.renderer.shadowMap.enabled && ++this.shadowFrame % 4 === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    if (this.container) {
      const width = Math.max(1, this.container.clientWidth || window.innerWidth || 1280);
      const height = Math.max(1, this.container.clientHeight || window.innerHeight || 720);
      const aspect = width / height;
      if (Math.abs(camera.aspect - aspect) > 0.005) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
    }

    if (this.composer) {
      if (!this.renderPass) {
        this.renderPass = new RenderPass(this.scene, camera);
        this.composer.insertPass(this.renderPass, 0);
        this.occlusionPass = new FacilityOcclusion(this.scene, camera, 0.5);
        this.occlusionPass.enabled = this.currentQuality === 'high';
        this.occlusionPass.blendIntensity = this.currentQuality === 'high' ? 0.72 : 0;
        this.composer.insertPass(this.occlusionPass, 1);
        this.atmospherePass?.setDepthTexture(this.occlusionPass.depthTexture);
      } else {
        this.renderPass.camera = camera;
        if (this.occlusionPass) this.occlusionPass.camera = camera;
      }

      if (this.gradePass?.uniforms?.['uTime']) {
        this.gradePass.uniforms['uTime'].value = Math.floor(this.elapsed * 24);
      }

      if (this.atmospherePass?.enabled) this.atmospherePass.update(camera, flashlight);
      this.composer.render(dt);
    } else {
      this.renderer.render(this.scene, camera);
    }
  }

  getMaxAnisotropy(): number {
    if (!this.renderer) return 4;
    const preset = GRAPHICS_PRESETS[this.currentQuality];
    return Math.min(this.renderer.capabilities.getMaxAnisotropy() || 4, preset.anisotropy);
  }

  getShadowResolution(): number {
    const requested = GRAPHICS_PRESETS[this.currentQuality].shadowMapSize;
    return Math.min(requested, this.renderer?.capabilities.maxTextureSize ?? requested);
  }

  getQuality(): 'low' | 'medium' | 'high' {
    return this.currentQuality;
  }

  getEffectivePixelRatio(): number {
    return this.effectivePixelRatio;
  }

  isBloomEnabled(): boolean {
    return Boolean(this.bloomPass?.enabled);
  }

  isFxaaEnabled(): boolean {
    return Boolean(this.fxaaPass?.enabled);
  }

  getOutputColorSpace(): string {
    return this.renderer?.outputColorSpace ?? THREE.SRGBColorSpace;
  }

  getDomElement(): HTMLCanvasElement | null {
    if (this.renderer) return this.renderer.domElement;
    return this.container?.querySelector('canvas') ?? null;
  }

  dispose(): void {
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
      this.resizeHandler = null;
    }
    this.disposePostProcessing();
    this.scene.environment = null;
    this.environment?.dispose();
    this.environment = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }

  private disposePostProcessing(): void {
    if (!this.composer) return;
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.composer = null;
    this.renderPass = null;
    this.occlusionPass = null;
    this.atmospherePass = null;
    this.gradePass = null;
    this.bloomPass = null;
    this.fxaaPass = null;
  }
}
