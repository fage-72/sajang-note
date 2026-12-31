/* FlyCut 플라이컷 — WebGL2 2.5D depth-parallax renderer
   One full-screen pass per layer. Depth is a 0..1 "nearness" map (1 = closest).
   Sampling:  uv = cam + R(-roll) * (screen - centre) / (D * zoom) * (1 - k * depth)
   Near pixels are magnified and travel faster than far ones (dolly parallax),
   and the factor is <= 1, so parallax can never pull samples outside the photo.
   Camera position / roll / zoom are clamped by the caller (safe zoom) so no
   black edge can ever appear. */

const VS = `#version 300 es
in vec2 aPos;
out vec2 vPos;
void main(){ vPos = aPos; gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FS = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
uniform sampler2D uImg;
uniform sampler2D uDepth;
uniform float uAspect;   // canvas W/H
uniform float uD;        // photo cover width in screen units (= max(canvasAspect, photoAspect))
uniform vec2  uCam;      // photo UV shown at the screen centre
uniform float uZoom;
uniform float uRoll;     // radians
uniform float uPar;      // parallax k (0..0.45)
uniform float uAlpha;
uniform float uVig;      // 0..1 cinematic tone / vignette
uniform float uMode;     // 0 colour, 1 depth-map view
uniform float uHasDepth;

void main(){
  vec2 s = vec2(vPos.x * uAspect * 0.5, -vPos.y * 0.5);
  float cr = cos(-uRoll), sr = sin(-uRoll);
  vec2 r = vec2(cr * s.x - sr * s.y, sr * s.x + cr * s.y);
  vec2 base = r / (uD * uZoom);
  vec2 uv0 = uCam + base;
  float d = uHasDepth > 0.5 ? texture(uDepth, clamp(uv0, 0.0, 1.0)).r : 0.5;
  float k = uPar * uHasDepth;
  vec2 uv = clamp(uCam + base * (1.0 - k * d), 0.0, 1.0);

  if (uMode > 0.5) {
    float g = pow(clamp(d, 0.0, 1.0), 0.88);
    vec3 c = vec3(g);
    // subtle warm tint on near areas so depth reads as "close = warm"
    c = mix(c, vec3(g * 1.0, g * 0.82, g * 0.62), 0.13 * g);
    outColor = vec4(c, 1.0);
    return;
  }

  vec3 col = texture(uImg, uv).rgb;
  if (uVig > 0.001) {
    vec2 q = vPos * vec2(0.80, 0.92);
    float v = 1.0 - uVig * 0.40 * pow(dot(q, q), 0.9);
    col *= clamp(v, 0.48, 1.0);
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, 1.0 + 0.10 * uVig);
    col = (col - 0.5) * (1.0 + 0.05 * uVig) + 0.5;
  }
  outColor = vec4(clamp(col, 0.0, 1.0), uAlpha);
}
`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('shader compile failed: ' + log);
  }
  return sh;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;

    const vs = compile(gl, gl.VERTEX_SHADER, VS);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FS);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('program link failed: ' + gl.getProgramInfoLog(prog));
    this.prog = prog;

    // full-screen triangle
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.vao = vao;

    const U = (n) => gl.getUniformLocation(prog, n);
    this.u = {
      uImg: U('uImg'), uDepth: U('uDepth'), uAspect: U('uAspect'), uD: U('uD'),
      uCam: U('uCam'), uZoom: U('uZoom'), uRoll: U('uRoll'), uPar: U('uPar'),
      uAlpha: U('uAlpha'), uVig: U('uVig'), uMode: U('uMode'), uHasDepth: U('uHasDepth'),
    };

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    this.textures = new Map(); // photoId -> { img, imgRev, depth, depthRev, dw, dh }
    this.size = [canvas.width || 1, canvas.height || 1];
  }

  resize(w, h) {
    const c = this.canvas;
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    this.size = [w, h];
    this.gl.viewport(0, 0, w, h);
  }

  _entry(photoId) {
    let e = this.textures.get(photoId);
    if (!e) { e = { img: null, imgRev: -1, depth: null, depthRev: -1, dw: 1, dh: 1 }; this.textures.set(photoId, e); }
    return e;
  }

  drop(photoId) {
    const e = this.textures.get(photoId);
    if (!e) return;
    const gl = this.gl;
    if (e.img) gl.deleteTexture(e.img);
    if (e.depth) gl.deleteTexture(e.depth);
    this.textures.delete(photoId);
  }

  uploadImage(photoId, bitmap, rev) {
    const gl = this.gl;
    const e = this._entry(photoId);
    if (!e.img) {
      e.img = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, e.img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    gl.bindTexture(gl.TEXTURE_2D, e.img);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
    e.imgRev = rev;
  }

  uploadDepth(photoId, map) {
    const gl = this.gl;
    const e = this._entry(photoId);
    if (!e.depth) {
      e.depth = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, e.depth);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.bindTexture(gl.TEXTURE_2D, e.depth);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, map.w, map.h, 0, gl.RED, gl.UNSIGNED_BYTE, map.data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    e.depthRev = map.rev;
    e.dw = map.w; e.dh = map.h;
  }

  begin() {
    const gl = this.gl;
    const [w, h] = this.size;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /* p: { photoId, camX, camY, zoom, roll, par, alpha, mode, vig, aspect, D, hasDepth } */
  drawLayer(p) {
    const gl = this.gl;
    const e = this.textures.get(p.photoId);
    if (!e || !e.img) return;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, e.img);
    gl.uniform1i(this.u.uImg, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, e.depth || e.img);
    gl.uniform1i(this.u.uDepth, 1);
    gl.uniform1f(this.u.uAspect, p.aspect);
    gl.uniform1f(this.u.uD, p.D);
    gl.uniform2f(this.u.uCam, p.camX, p.camY);
    gl.uniform1f(this.u.uZoom, p.zoom);
    gl.uniform1f(this.u.uRoll, p.roll || 0);
    gl.uniform1f(this.u.uPar, p.par || 0);
    gl.uniform1f(this.u.uAlpha, p.alpha == null ? 1 : p.alpha);
    gl.uniform1f(this.u.uVig, p.vig || 0);
    gl.uniform1f(this.u.uMode, p.mode ? 1 : 0);
    gl.uniform1f(this.u.uHasDepth, (p.hasDepth && e.depth) ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
