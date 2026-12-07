import { HOMIDO_GRAB_OPTICS_TOKENS } from "./constants";
import type { HomidoOpticalViewport } from "./homido-grab-optics";

const EVEN_DIVISOR = 2;
const DEFAULT_DPR = 1;
const FULLSCREEN_PLANE_SIZE = 2;
const ORTHO_NEAR = 0;
const ORTHO_FAR = 1;

export const HOMIDO_DISTORTION_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const HOMIDO_DISTORTION_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTexture;
uniform float uK1;
uniform float uK2;
uniform float uInnerEdge;
uniform float uOuterEdge;

void main() {
  float isRightEye = step(0.5, vUv.x);
  float eyeLocalU = (vUv.x - isRightEye * 0.5) * 2.0;
  vec2 p = vec2(eyeLocalU * 2.0 - 1.0, vUv.y * 2.0 - 1.0);
  float r2 = dot(p, p);
  float factor = 1.0 + uK1 * r2 + uK2 * r2 * r2;
  vec2 srcP = p * factor;
  float maxCoord = max(abs(srcP.x), abs(srcP.y));

  if (maxCoord >= uOuterEdge) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float edgeMask = 1.0 - smoothstep(uInnerEdge, uOuterEdge, maxCoord);
  vec2 eyeUv = srcP * 0.5 + 0.5;
  vec2 sampleUv = vec2(eyeUv.x * 0.5 + isRightEye * 0.5, eyeUv.y);
  vec4 texel = texture2D(uTexture, sampleUv);
  gl_FragColor = vec4(texel.rgb * edgeMask, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface CardboardViewportRectLike {
  x: number;
  y: number;
  z: number;
  w: number;
  set(x: number, y: number, z: number, w: number): void;
}

export interface CardboardRenderTargetLike {
  width: number;
  height: number;
  scissorTest: boolean;
  readonly viewport: CardboardViewportRectLike;
  readonly scissor: CardboardViewportRectLike;
  readonly texture: unknown;
  setSize(width: number, height: number): void;
  dispose(): void;
}

export interface CardboardDistortionMaterialConfig {
  readonly vertexShader: string;
  readonly fragmentShader: string;
  readonly k1: number;
  readonly k2: number;
  readonly innerEdge: number;
  readonly outerEdge: number;
}

export interface CardboardPostQuadLike {
  readonly scene: unknown;
  readonly camera: unknown;
  setTexture(texture: unknown): void;
  dispose(): void;
}

export interface CardboardDistortionRendererLike {
  getPixelRatio?: () => number;
  setRenderTarget?: (target: unknown | null) => void;
  setScissorTest?: (enable: boolean) => void;
  setViewport?: (x: number, y: number, width: number, height: number) => void;
  clear?: () => void;
}

export interface CardboardDistortionPipelineOptions {
  readonly createRenderTarget: (
    width: number,
    height: number,
  ) => CardboardRenderTargetLike;
  readonly createPostQuad: (
    config: CardboardDistortionMaterialConfig,
  ) => CardboardPostQuadLike;
  readonly maxRenderTargetDpr?: number;
}

export interface CardboardDistortionPipelinePort {
  renderStereoViewsToTarget(
    renderer: CardboardDistortionRendererLike,
    worldScene: unknown,
    eyes: { readonly cameraL: unknown; readonly cameraR: unknown },
    viewport: HomidoOpticalViewport,
    renderPass: (scene: unknown, camera: unknown) => void,
  ): void;
  renderDistortedToScreen(
    renderer: CardboardDistortionRendererLike,
    viewport: HomidoOpticalViewport,
    screenWidth: number,
    screenHeight: number,
    renderPass: (scene: unknown, camera: unknown) => void,
  ): void;
  dispose(): void;
}

/**
 * Composable single-RenderTarget Brown-Conrady barrel distortion pipeline
 * calibrated to the Homido Grab viewer (k1 = 0.34, k2 = 0.10, max DPR = 1.5).
 */
export class CardboardDistortionPipeline
  implements CardboardDistortionPipelinePort
{
  private readonly createRenderTarget: (
    width: number,
    height: number,
  ) => CardboardRenderTargetLike;
  private readonly maxDpr: number;
  private readonly postQuad: CardboardPostQuadLike;
  private renderTarget: CardboardRenderTargetLike | null = null;

  constructor(options: CardboardDistortionPipelineOptions) {
    this.createRenderTarget = options.createRenderTarget;
    this.maxDpr =
      options.maxRenderTargetDpr ??
      HOMIDO_GRAB_OPTICS_TOKENS.MAX_RENDER_TARGET_DPR;
    this.postQuad = options.createPostQuad({
      vertexShader: HOMIDO_DISTORTION_VERTEX_SHADER,
      fragmentShader: HOMIDO_DISTORTION_FRAGMENT_SHADER,
      k1: HOMIDO_GRAB_OPTICS_TOKENS.DISTORTION_K1,
      k2: HOMIDO_GRAB_OPTICS_TOKENS.DISTORTION_K2,
      innerEdge: HOMIDO_GRAB_OPTICS_TOKENS.LENS_EDGE_SMOOTH_INNER,
      outerEdge: HOMIDO_GRAB_OPTICS_TOKENS.LENS_EDGE_SMOOTH_OUTER,
    });
  }

  private ensureRenderTarget(
    renderer: CardboardDistortionRendererLike,
    viewport: HomidoOpticalViewport,
  ): CardboardRenderTargetLike {
    const rawDpr =
      typeof renderer.getPixelRatio === "function"
        ? renderer.getPixelRatio()
        : DEFAULT_DPR;
    const effectiveDpr = Math.min(Math.max(DEFAULT_DPR, rawDpr), this.maxDpr);
    const targetWidth = Math.max(
      EVEN_DIVISOR,
      Math.floor((viewport.activeWidth * effectiveDpr) / EVEN_DIVISOR) *
        EVEN_DIVISOR,
    );
    const targetHeight = Math.max(
      1,
      Math.round(viewport.activeHeight * effectiveDpr),
    );

    if (!this.renderTarget) {
      this.renderTarget = this.createRenderTarget(targetWidth, targetHeight);
      this.postQuad.setTexture(this.renderTarget.texture);
    } else if (
      this.renderTarget.width !== targetWidth ||
      this.renderTarget.height !== targetHeight
    ) {
      this.renderTarget.setSize(targetWidth, targetHeight);
      this.postQuad.setTexture(this.renderTarget.texture);
    }
    return this.renderTarget;
  }

  public renderStereoViewsToTarget(
    renderer: CardboardDistortionRendererLike,
    worldScene: unknown,
    eyes: { readonly cameraL: unknown; readonly cameraR: unknown },
    viewport: HomidoOpticalViewport,
    renderPass: (scene: unknown, camera: unknown) => void,
  ): void {
    const target = this.ensureRenderTarget(renderer, viewport);
    const targetWidth = target.width;
    const targetHeight = target.height;
    const halfWidth = targetWidth / EVEN_DIVISOR;

    // Clear full render target in texel space
    target.scissorTest = false;
    target.viewport.set(0, 0, targetWidth, targetHeight);
    target.scissor.set(0, 0, targetWidth, targetHeight);
    renderer.setRenderTarget?.(target);
    renderer.clear?.();

    // Left eye -> [0, halfWidth)
    target.scissorTest = true;
    target.viewport.set(0, 0, halfWidth, targetHeight);
    target.scissor.set(0, 0, halfWidth, targetHeight);
    renderer.setRenderTarget?.(target);
    renderPass(worldScene, eyes.cameraL);

    // Right eye -> [halfWidth, targetWidth)
    target.viewport.set(halfWidth, 0, halfWidth, targetHeight);
    target.scissor.set(halfWidth, 0, halfWidth, targetHeight);
    renderer.setRenderTarget?.(target);
    renderPass(worldScene, eyes.cameraR);

    target.scissorTest = false;
    target.viewport.set(0, 0, targetWidth, targetHeight);
  }

  public renderDistortedToScreen(
    renderer: CardboardDistortionRendererLike,
    viewport: HomidoOpticalViewport,
    screenWidth: number,
    screenHeight: number,
    renderPass: (scene: unknown, camera: unknown) => void,
  ): void {
    renderer.setRenderTarget?.(null);
    renderer.setScissorTest?.(false);
    renderer.setViewport?.(0, 0, screenWidth, screenHeight);
    renderer.clear?.();

    renderer.setViewport?.(
      viewport.offsetX,
      0,
      viewport.activeWidth,
      viewport.activeHeight,
    );
    renderPass(this.postQuad.scene, this.postQuad.camera);
    renderer.setViewport?.(0, 0, screenWidth, screenHeight);
  }

  public dispose(): void {
    if (this.renderTarget) {
      this.renderTarget.dispose();
      this.renderTarget = null;
    }
    this.postQuad.dispose();
  }
}

interface ThreeGlobalConstructors {
  readonly WebGLRenderTarget?: new (
    width: number,
    height: number,
    options?: Record<string, unknown>,
  ) => CardboardRenderTargetLike;
  readonly LinearFilter?: unknown;
  readonly HalfFloatType?: unknown;
  readonly Scene?: new () => { add(obj: unknown): void };
  readonly OrthographicCamera?: new (
    left: number,
    right: number,
    top: number,
    bottom: number,
    near: number,
    far: number,
  ) => unknown;
  readonly PlaneGeometry?: new (
    width: number,
    height: number,
  ) => { dispose(): void };
  readonly ShaderMaterial?: new (params: Record<string, unknown>) => {
    uniforms: Record<string, { value: unknown }>;
    dispose(): void;
  };
  readonly Mesh?: new (
    geometry: unknown,
    material: unknown,
  ) => { frustumCulled?: boolean };
}

function resolveThreeNamespace(): ThreeGlobalConstructors | null {
  const g = globalThis as unknown as {
    AFRAME?: { THREE?: ThreeGlobalConstructors };
    THREE?: ThreeGlobalConstructors;
  };
  return g.AFRAME?.THREE ?? g.THREE ?? null;
}

/**
 * Default runtime factory constructing a CardboardDistortionPipeline from bundled AFRAME.THREE.
 * Returns null safely in headless environments without Three.js WebGL constructors.
 */
export function createDefaultCardboardDistortionPipeline(): CardboardDistortionPipelinePort | null {
  const three = resolveThreeNamespace();
  if (
    !three ||
    !three.WebGLRenderTarget ||
    !three.Scene ||
    !three.OrthographicCamera ||
    !three.PlaneGeometry ||
    !three.ShaderMaterial ||
    !three.Mesh
  ) {
    return null;
  }

  const WebGLRenderTargetCtor = three.WebGLRenderTarget;
  const SceneCtor = three.Scene;
  const OrthoCameraCtor = three.OrthographicCamera;
  const PlaneGeometryCtor = three.PlaneGeometry;
  const ShaderMaterialCtor = three.ShaderMaterial;
  const MeshCtor = three.Mesh;

  return new CardboardDistortionPipeline({
    createRenderTarget: (width, height) =>
      new WebGLRenderTargetCtor(width, height, {
        depthBuffer: true,
        stencilBuffer: false,
        ...(three.LinearFilter !== undefined
          ? { minFilter: three.LinearFilter, magFilter: three.LinearFilter }
          : {}),
        ...(three.HalfFloatType !== undefined
          ? { type: three.HalfFloatType }
          : {}),
      }),
    createPostQuad: (config) => {
      const geometry = new PlaneGeometryCtor(
        FULLSCREEN_PLANE_SIZE,
        FULLSCREEN_PLANE_SIZE,
      );
      const material = new ShaderMaterialCtor({
        vertexShader: config.vertexShader,
        fragmentShader: config.fragmentShader,
        depthTest: false,
        depthWrite: false,
        toneMapped: true,
        uniforms: {
          uTexture: { value: null },
          uK1: { value: config.k1 },
          uK2: { value: config.k2 },
          uInnerEdge: { value: config.innerEdge },
          uOuterEdge: { value: config.outerEdge },
        },
      });
      const mesh = new MeshCtor(geometry, material);
      mesh.frustumCulled = false;
      const scene = new SceneCtor();
      scene.add(mesh);
      const camera = new OrthoCameraCtor(-1, 1, 1, -1, ORTHO_NEAR, ORTHO_FAR);

      return {
        scene,
        camera,
        setTexture(texture: unknown) {
          if (material.uniforms.uTexture) {
            material.uniforms.uTexture.value = texture;
          }
        },
        dispose() {
          geometry.dispose();
          material.dispose();
        },
      };
    },
  });
}
