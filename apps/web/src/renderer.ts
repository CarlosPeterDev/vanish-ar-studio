import type { EffectManifest, Frame } from '@vanishar/vfx-core';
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
}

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

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.video = this.texture();
    this.plate = this.texture();
    this.mask = this.texture();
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
    this.program('fullscreen.vert', 'scene.frag');
    this.program('fullscreen.vert', 'dilate.frag');
    if (e.cover) this.program('fullscreen.vert', e.cover, false, true);
    if (e.particles) this.program(e.particles.vert, e.particles.frag, true, false);
  }

  draw(i: DrawInput) {
    const gl = this.gl, { frame, effect } = i;
    const W = this.canvas.width, H = this.canvas.height;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.video);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, i.video);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.plate);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    this.use(this.program('fullscreen.vert', 'scene.frag'), {
      uVideo: 0, uPlate: 1, uUsePlate: frame.plate ? 1 : 0, uAspect: W / H, uGain: i.gain, uWindow: i.window ?? NONE,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (effect.coverage === 'hands') { this.drawMagic(i, W / H); return; }
    if (frame.coverage <= 0 || effect.coverage !== 'full') return;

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
    const uniforms = {
      uRegion: 0, uVideo: 2, uPlate: 1, uGain: i.gain, uReturning: frame.state === 'RESTORING' ? 1 : 0, uCoverage: frame.coverage, uTime: i.time, uFull: i.mask ? 0 : 1, uAspect: W / H, uBox: i.box,
      uHands: i.hands ?? NONE,
      uDispersing: frame.coverage < 1 && frame.plate === (frame.state !== 'RESTORING') ? 1 : 0,
    };
    if (effect.cover) {
      this.use(this.program('fullscreen.vert', effect.cover, false, true), uniforms);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const p = effect.particles;
    if (p) {
      const count = Math.max(p.minCount ?? 1, Math.round(p.count * (i.quality ?? 1)));
      const mesh = this.meshes[p.mesh];
      if (p.blend === 'add') gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(mesh.vao);
      this.use(this.program(p.vert, p.frag, true, false), { ...uniforms, uCount: count });
      gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.count, count);
    }
  }

  /** Overlays that follow the hands, drawn over the live picture. */
  private drawMagic(i: DrawInput, aspect: number) {
    const gl = this.gl, m = i.magic, e = i.effect;
    if (!m || !m.count) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const set = (p: WebGLProgram, count: number) => {
      this.use(p, { uCoverage: m.level, uTime: i.time, uAspect: aspect, uCount: count, uHandCount: m.count, uPalm0: Array.from(m.palms.subarray(0, 4)), uPalm1: Array.from(m.palms.subarray(4, 8)) });
      gl.uniform2fv(gl.getUniformLocation(p, 'uLm[0]'), m.landmarks);
    };
    set(this.program('fullscreen.vert', e.cover!, false, true), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const p = e.particles;
    if (!p) return;
    const count = Math.max(p.minCount ?? 1, Math.round(p.count * (i.quality ?? 1)));
    gl.bindVertexArray(this.meshes[p.mesh].vao);
    set(this.program(p.vert, p.frag, true, false), count);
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

  private use(p: WebGLProgram, uniforms: Record<string, number | number[]>) {
    const gl = this.gl;
    gl.useProgram(p);
    for (const [k, v] of Object.entries(uniforms)) {
      const loc = gl.getUniformLocation(p, k);
      if (typeof v === 'number') {
        if (k === 'uVideo' || k === 'uPlate' || k === 'uMask' || k === 'uRegion') gl.uniform1i(loc, v);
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

  /** Effect shaders share common.glsl; scene, dilate and particle fragment shaders stand alone. */
  private program(vert: string, frag: string, commonVert = false, commonFrag = false): WebGLProgram {
    const key = `${vert}|${frag}`;
    const cached = this.programs.get(key);
    if (cached) return cached;
    const gl = this.gl, p = gl.createProgram()!;
    const source = (name: string, common: boolean) => `#version 300 es\n${common ? shader('common.glsl') : ''}${shader(name)}`;
    for (const [type, src, name] of [[gl.VERTEX_SHADER, source(vert, commonVert), vert], [gl.FRAGMENT_SHADER, source(frag, commonFrag), frag]] as const) {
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
