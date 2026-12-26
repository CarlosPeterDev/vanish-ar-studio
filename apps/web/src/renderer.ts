import type { Frame } from '@vanishar/vfx-core';
import fullscreenVert from '@vanishar/vfx-core/shaders/fullscreen.vert?raw';
import dilateFrag from '@vanishar/vfx-core/shaders/dilate.frag?raw';
import sceneFrag from '@vanishar/vfx-core/shaders/scene.frag?raw';
import coverFrag from '@vanishar/vfx-core/shaders/bats-cover.frag?raw';
import batsVert from '@vanishar/vfx-core/shaders/bats.vert?raw';
import batsFrag from '@vanishar/vfx-core/shaders/bats.frag?raw';
import { batMesh } from './batMesh';

export interface Mask { data: Uint8Array; width: number; height: number }
export interface DrawInput {
  frame: Frame;
  effect: string;
  time: number;
  video: TexImageSource;
  mask: Mask | null;
  gain: [number, number, number];
  /** Subject centre and half size in image uv. */
  box: [number, number, number, number];
}

const RW = 160, RH = 90;

export class Renderer {
  private gl: WebGL2RenderingContext;
  private programs: Record<'dilate' | 'scene' | 'cover' | 'bats', WebGLProgram>;
  private video: WebGLTexture;
  private plate: WebGLTexture;
  private mask: WebGLTexture;
  private targets: { tex: WebGLTexture; fbo: WebGLFramebuffer }[];
  private batVao: WebGLVertexArrayObject;
  private emptyVao: WebGLVertexArrayObject;
  private batVertices: number;
  batCount = 220;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.programs = {
      dilate: this.link(fullscreenVert, dilateFrag),
      scene: this.link(fullscreenVert, sceneFrag),
      cover: this.link(fullscreenVert, coverFrag),
      bats: this.link(batsVert, batsFrag),
    };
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
    this.batVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.batVao);
    const mesh = batMesh();
    this.batVertices = mesh.length / 3;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  }

  setPlate(src: TexImageSource) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.plate);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }

  draw(i: DrawInput) {
    const gl = this.gl, { frame } = i;
    const W = this.canvas.width, H = this.canvas.height;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.video);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, i.video);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    this.use('scene', { uVideo: 0, uPlate: 1, uUsePlate: frame.plate ? 1 : 0, uGain: i.gain });
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.plate);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (frame.coverage <= 0 || i.effect !== 'bats') return;

    // Grow the mask. With no usable mask (tracking lost) the cover takes the whole frame.
    const full = i.mask ? 0 : 1;
    gl.activeTexture(gl.TEXTURE0);
    if (i.mask) {
      gl.bindTexture(gl.TEXTURE_2D, this.mask);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, i.mask.width, i.mask.height, 0, gl.RED, gl.UNSIGNED_BYTE, i.mask.data);
      gl.viewport(0, 0, RW, RH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[0].fbo);
      this.use('dilate', { uMask: 0, uStep: [1.6 / RW, 0], uSrcFlip: 0 });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[1].fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.targets[0].tex);
      this.use('dilate', { uMask: 0, uStep: [0, 1.6 / RH], uSrcFlip: 1 });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindTexture(gl.TEXTURE_2D, this.targets[1].tex);
    this.use('cover', { uRegion: 0, uCoverage: frame.coverage, uTime: i.time, uFull: full });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const dispersing = frame.coverage < 1 && frame.plate === (frame.state !== 'RESTORING') ? 1 : 0;
    gl.bindVertexArray(this.batVao);
    this.use('bats', {
      uTime: i.time, uCoverage: frame.coverage, uDispersing: dispersing,
      uAspect: W / H, uCount: this.batCount, uBox: i.box,
    });
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.batVertices, this.batCount);
  }

  private use(name: keyof Renderer['programs'], uniforms: Record<string, number | number[]>) {
    const gl = this.gl, p = this.programs[name];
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

  private link(vs: string, fs: string): WebGLProgram {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, `#version 300 es\n${src}`);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Shader compile failed: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Shader link failed: ${gl.getProgramInfoLog(p)}`);
    return p;
  }
}
