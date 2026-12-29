import { DEFAULT_LOOK, wrapCover, wrapParticles, wrapSprite, type EffectManifest, type Frame, type Look } from '@vanishar/vfx-core';
import batMesh from '../../../packages/vfx-core/meshes/bat.json';
import { shader } from './effects';

export interface Mask { data: Uint8Array; width: number; height: number }
export interface DrawInput {
  frame: Frame;
  effect: EffectManifest;
  time: number;
  video: TexImageSource;
  mask: Mask | null;
  gain: [number, number, number];
  /** Subject centre and half size in image uv. */
  box: [number, number, number, number];
  hands?: [number, number, number, number];
  window?: [number, number, number, number] | null;
  /** 0..1 share of particles to draw (quality tier). */
  quality?: number;
  /** Hand Magic: both hands' landmarks and palms (x, y, length, openness), and how far it has faded in. */
  magic?: { landmarks: Float32Array; palms: Float32Array; count: number; level: number } | null;
  look?: Look;
  /** Canvas size for this frame. Resized here so the picture is never left cleared. */
  size?: [number, number];
}

export type TransitionStyle = 'fade' | 'dissolve' | 'particles' | 'holographic';
const STYLES: TransitionStyle[] = ['fade', 'dissolve', 'particles', 'holographic'];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// Person mask at the analysis size; the margin added around it is a share of the picture height, on any shape of picture.
const RW = 192, RH = 192, GROW = 0.028;
const NONE = [-1, -1, -1, -1];

export class Renderer {
  private gl: WebGL2RenderingContext;
  private programs = new Map<string, WebGLProgram>();
  private video: WebGLTexture;
  private plate: WebGLTexture;
  private mask: WebGLTexture;
  private targets: { tex: WebGLTexture; fbo: WebGLFramebuffer }[];
  private meshes: Record<'bat' | 'quad', { vao: WebGLVertexArrayObject; count: number }>;
  private emptyVao: WebGLVertexArrayObject;
  private locations = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private previous: WebGLTexture;
  private videoSize = '';
  private hasPrevious = false;
  /** For the diagnostics panel. */
  readonly info: string;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.video = this.texture();
    this.plate = this.texture();
    this.mask = this.texture();
    this.previous = this.texture();
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    this.info = String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.targets = [0, 1].map(() => {
      const tex = this.texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, RW, RH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fbo };
    });
    this.emptyVao = gl.createVertexArray()!;
    this.meshes = {
      bat: this.mesh(new Float32Array(batMesh)),
      quad: this.mesh(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0])),
    };
  }

  setPlate(src: TexImageSource) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.plate);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }

  /** Compiles everything an effect needs, so the first frame of a transition does not stall. */
  prepare(e: EffectManifest) {
    for (const make of this.programsFor(e)) make();
  }

  /** One program per step, for warming up while the app is idle. */
  programsFor(e: EffectManifest): (() => WebGLProgram)[] {
    const out = [() => this.program('fullscreen.vert', 'scene.frag'), () => this.program('fullscreen.vert', 'dilate.frag'),
      () => this.program('fullscreen.vert', 'transition.frag')];
    if (e.cover) out.push(() => this.cover(e));
    if (e.particles) out.push(() => this.particles(e));
    return out;
  }

  /** Keeps the picture on screen now, to blend away from after a switch. */
  snapshot() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.previous);
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, this.canvas.width, this.canvas.height, 0);
    this.hasPrevious = true;
  }

  /** Draws what is left of the snapshot over the new picture; amount runs 0 -> 1. */
  blend(style: TransitionStyle, amount: number, time: number) {
    const gl = this.gl;
    if (!this.hasPrevious || amount >= 1) return;
    gl.bindVertexArray(this.emptyVao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.previous);
    this.use(this.program('fullscreen.vert', 'transition.frag'), {
      uPrev: 3, uT: amount, uStyle: STYLES.indexOf(style), uTime: time, uAspect: this.canvas.width / this.canvas.height,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  draw(i: DrawInput) {
    const gl = this.gl, { frame, effect } = i;
    if (i.size && (this.canvas.width !== i.size[0] || this.canvas.height !== i.size[1])) [this.canvas.width, this.canvas.height] = i.size;
    const W = this.canvas.width, H = this.canvas.height;
    const look = i.look ?? DEFAULT_LOOK;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.video);
    // Re-use the texture storage while the camera keeps its size: allocating every frame is slow on some drivers.
    const source = i.video as { videoWidth?: number; videoHeight?: number; width?: number; height?: number };
    const size = `${source.videoWidth || source.width}x${source.videoHeight || source.height}`;
    if (size === this.videoSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, i.video);
    else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, i.video); this.videoSize = size; }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.plate);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    this.use(this.program('fullscreen.vert', 'scene.frag'), {
      uVideo: 0, uPlate: 1, uUsePlate: frame.plate ? 1 : 0, uAspect: W / H, uGain: i.gain, uWindow: i.window ?? NONE,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (effect.coverage === 'hands') { this.drawMagic(i, W / H, look); return; }
    const aura = effect.coverage === 'aura';
    if (frame.coverage <= 0 || (effect.coverage !== 'full' && !aura) || (aura && !i.mask)) return;

    // Grow the mask. With no usable mask (tracking lost) the cover takes the whole frame.
    gl.activeTexture(gl.TEXTURE0);
    if (i.mask) {
      const dilate = this.program('fullscreen.vert', 'dilate.frag');
      gl.bindTexture(gl.TEXTURE_2D, this.mask);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, i.mask.width, i.mask.height, 0, gl.RED, gl.UNSIGNED_BYTE, i.mask.data);
      gl.viewport(0, 0, RW, RH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[0].fbo);
      this.use(dilate, { uMask: 0, uStep: [GROW / 6 / (W / H), 0], uSrcFlip: 0 });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[1].fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.targets[0].tex);
      this.use(dilate, { uMask: 0, uStep: [0, GROW / 6], uSrcFlip: 1 });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.video);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.targets[1].tex);
    // Particles that are themselves the cover must not be thinned, faded or blown off the body.
    const covering = effect.coverage === 'full' && !effect.cover;
    const uniforms = {
      uRegion: 0, uVideo: 2, uPlate: 1, uGain: i.gain, uReturning: frame.state === 'RESTORING' ? 1 : 0, uCoverage: frame.coverage, uTime: i.time, uFull: i.mask ? 0 : 1, uAspect: W / H, uBox: i.box,
      uHands: i.hands ?? NONE,
      uDispersing: frame.coverage < 1 && frame.plate === (frame.state !== 'RESTORING') ? 1 : 0,
      ...this.lookUniforms(look, covering),
    };
    if (effect.cover) {
      this.use(this.cover(effect), uniforms);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const p = effect.particles;
    if (p) {
      const count = this.count(effect, look, i.quality ?? 1);
      const mesh = this.meshes[p.mesh];
      if (p.blend === 'add') gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(mesh.vao);
      this.use(this.particles(effect), { ...uniforms, uCount: count });
      gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.count, count);
    }
  }

  private count(e: EffectManifest, look: Look, quality: number) {
    const p = e.particles!;
    const floor = p.minCount ?? 1;
    const covering = e.coverage === 'full' && !e.cover;
    return Math.min(20000, Math.max(covering ? Math.max(floor, p.count) : floor, Math.round(p.count * quality * look.particleDensity)));
  }

  private lookUniforms(look: Look, covering: boolean): Record<string, number | number[]> {
    return {
      uPrimary: rgb(look.primary), uSecondary: rgb(look.secondary), uAccent: rgb(look.accent), uTint: look.tint, uBright: look.brightness, uGlow: look.glow,
      uOpacity: covering ? 1 : look.opacity, uEdge: look.edge, uDistort: look.distortion, uIntensity: look.intensity, uPace: look.particleSpeed,
      uSize: covering ? Math.max(1, look.particleSize) : look.particleSize, uSpread: covering ? 1 : look.spread, uWind: covering ? [0, 0] : [look.windX, look.windY],
    };
  }

  /** Overlays that follow the hands, drawn over the live picture. */
  private drawMagic(i: DrawInput, aspect: number, look: Look) {
    const gl = this.gl, m = i.magic, e = i.effect;
    if (!m || !m.count) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const set = (p: WebGLProgram, count: number) => {
      this.use(p, { uCoverage: m.level, uTime: i.time, uAspect: aspect, uCount: count, uHandCount: m.count, uPalm0: Array.from(m.palms.subarray(0, 4)), uPalm1: Array.from(m.palms.subarray(4, 8)), uBox: i.box, ...this.lookUniforms(look, false) });
      gl.uniform2fv(this.location(p, 'uLm[0]'), m.landmarks);
    };
    set(this.cover(e), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const p = e.particles;
    if (!p) return;
    const count = this.count(e, look, i.quality ?? 1);
    gl.bindVertexArray(this.meshes[p.mesh].vao);
    set(this.particles(e), count);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.meshes[p.mesh].count, count);
  }

  private mesh(data: Float32Array) {
    const gl = this.gl, vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    return { vao, count: data.length / 3 };
  }

  private location(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    let map = this.locations.get(p);
    if (!map) this.locations.set(p, (map = new Map()));
    let loc = map.get(name);
    if (loc === undefined) map.set(name, (loc = this.gl.getUniformLocation(p, name)));
    return loc;
  }

  private use(p: WebGLProgram, uniforms: Record<string, number | number[]>) {
    const gl = this.gl;
    gl.useProgram(p);
    for (const [k, v] of Object.entries(uniforms)) {
      const loc = this.location(p, k);
      if (!loc) continue;
      if (typeof v === 'number') {
        if (k === 'uVideo' || k === 'uPlate' || k === 'uMask' || k === 'uRegion' || k === 'uPrev' || k === 'uStyle') gl.uniform1i(loc, v);
        else gl.uniform1f(loc, v);
      } else if (v.length === 2) gl.uniform2fv(loc, v);
      else if (v.length === 3) gl.uniform3fv(loc, v);
      else gl.uniform4fv(loc, v);
    }
  }

  private texture(): WebGLTexture {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  /** The effect's full-screen shader, with the person's colours applied to it. */
  private cover(e: EffectManifest): WebGLProgram {
    const overlay = e.coverage !== 'full';
    return this.link(`${e.cover}|${overlay}`, shader('fullscreen.vert'), () => wrapCover(shader('common.glsl'), shader('grade.glsl'), shader(e.cover!), overlay), e.cover!);
  }

  private particles(e: EffectManifest): WebGLProgram {
    const p = e.particles!;
    return this.link(`${p.vert}|${p.frag}`, () => wrapParticles(shader('common.glsl'), shader(p.vert)), () => wrapSprite(shader('grade.glsl'), shader(p.frag)), p.vert);
  }

  /** Scene, dilate and transition shaders stand alone. */
  private program(vert: string, frag: string): WebGLProgram {
    return this.link(`${vert}|${frag}`, shader(vert), () => `#version 300 es\n${shader(frag)}`, frag);
  }

  private link(key: string, vert: string | (() => string), frag: () => string, name: string): WebGLProgram {
    const cached = this.programs.get(key);
    if (cached) return cached;
    const gl = this.gl, p = gl.createProgram()!;
    const vertex = typeof vert === 'function' ? vert() : `#version 300 es\n${vert}`;
    for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, frag()]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${key}: ${gl.getProgramInfoLog(p)}`);
    this.programs.set(key, p);
    return p;
  }
}
