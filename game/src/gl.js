// Hand-written WebGL1 renderer: one shader, vertex colours, sun shading,
// distance fog and an emissive channel for lamps, rings and lit windows.
// Geometry is built with the Builder into merged buffers, so the whole
// static world draws in a handful of calls.

const VERT = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute vec3 aCol;
attribute float aGlow;
uniform mat4 uMVP;
uniform mat4 uModel;
varying vec3 vCol;
varying vec3 vNorm;
varying float vGlow;
varying float vDist;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  gl_Position = uMVP * vec4(aPos, 1.0);
  vCol = aCol;
  vNorm = mat3(uModel) * aNorm;
  vGlow = aGlow;
  vDist = length(world.xyz - uCamPos);
}`;
const VERT_HEAD = 'uniform vec3 uCamPos;\n';
const FRAG = `
precision mediump float;
varying vec3 vCol;
varying vec3 vNorm;
varying float vGlow;
varying float vDist;
uniform vec3 uSunDir;
uniform vec3 uFogCol;
uniform float uFogNear;
uniform float uFogFar;
uniform float uAlpha;
void main() {
  vec3 n = normalize(vNorm);
  float diff = max(dot(n, uSunDir), 0.0);
  vec3 lit = vCol * (0.42 + 0.78 * diff);
  lit += vec3(1.0, 0.62, 0.34) * pow(diff, 6.0) * 0.16;
  lit += vCol * vGlow * 1.7;
  float fog = smoothstep(uFogNear, uFogFar, vDist);
  vec3 col = mix(lit, uFogCol, fog * (1.0 - min(vGlow, 1.0) * 0.55));
  gl_FragColor = vec4(col, uAlpha);
}`;

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL is not available in this browser');
    this.gl = gl;
    this.canvas = canvas;
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT_HEAD + VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    this.prog = prog;
    this.loc = {};
    for (const name of ['aPos', 'aNorm', 'aCol', 'aGlow'])
      this.loc[name] = gl.getAttribLocation(prog, name);
    for (const name of ['uMVP', 'uModel', 'uCamPos', 'uSunDir', 'uFogCol', 'uFogNear', 'uFogFar', 'uAlpha'])
      this.loc[name] = gl.getUniformLocation(prog, name);
    // Golden-hour sun low in the west, warm haze on the horizon.
    gl.uniform3f(this.loc.uSunDir, -0.72, 0.42, -0.34);
    gl.uniform3f(this.loc.uFogCol, 0.96, 0.72, 0.52);
    gl.uniform1f(this.loc.uFogNear, 900);
    gl.uniform1f(this.loc.uFogFar, 5600);
    gl.uniform1f(this.loc.uAlpha, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    const w = Math.round(this.canvas.clientWidth * dpr);
    const h = Math.round(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    return w / h;
  }

  begin(camPos, skyTop) {
    const gl = this.gl;
    gl.clearColor(skyTop[0], skyTop[1], skyTop[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(this.loc.uCamPos, camPos[0], camPos[1], camPos[2]);
    this.viewProj = null;
  }

  setViewProj(vp) { this.viewProj = vp; }

  // Upload a Builder's arrays once; returns a drawable mesh handle.
  upload(builder) {
    const gl = this.gl;
    const make = (data, itemSize) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      return { buf, itemSize };
    };
    return {
      pos: make(builder.pos, 3),
      norm: make(builder.norm, 3),
      col: make(builder.col, 3),
      glow: make(builder.glow, 1),
      count: builder.pos.length / 3,
    };
  }

  draw(mesh, model, alpha = 1) {
    const gl = this.gl;
    const mvp = multiplyMat(this.viewProj, model);
    gl.uniformMatrix4fv(this.loc.uMVP, false, mvp);
    gl.uniformMatrix4fv(this.loc.uModel, false, model);
    gl.uniform1f(this.loc.uAlpha, alpha);
    const bind = (attr, part) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, part.buf);
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr, part.itemSize, gl.FLOAT, false, 0, 0);
    };
    bind(this.loc.aPos, mesh.pos);
    bind(this.loc.aNorm, mesh.norm);
    bind(this.loc.aCol, mesh.col);
    bind(this.loc.aGlow, mesh.glow);
    if (alpha < 1) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    }
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    if (alpha < 1) {
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  }
}

function multiplyMat(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

// Accumulates coloured triangles with normals. Colours are [r,g,b] 0..1;
// glow 0..1 pushes a surface toward emissive (lamps, rings, windows).
export class Builder {
  constructor() {
    this.pos = []; this.norm = []; this.col = []; this.glow = [];
  }
  tri(a, b, c, color, glow = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.norm.push(nx, ny, nz);
      this.col.push(color[0], color[1], color[2]);
      this.glow.push(glow);
    }
  }
  quad(a, b, c, d, color, glow = 0) {
    this.tri(a, b, c, color, glow);
    this.tri(a, c, d, color, glow);
  }
  // Axis-aligned or yaw-rotated box centred at (x,y,z).
  box(x, y, z, sx, sy, sz, color, yaw = 0, glow = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const corner = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const p = [
      corner(-hx, -hy, -hz), corner(hx, -hy, -hz), corner(hx, hy, -hz), corner(-hx, hy, -hz),
      corner(-hx, -hy, hz), corner(hx, -hy, hz), corner(hx, hy, hz), corner(-hx, hy, hz),
    ];
    const faces = [
      [0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7],
      [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0],
    ];
    const shade = [0.82, 0.9, 0.94, 1.0, 1.06, 0.55];
    faces.forEach((f, i) => {
      const cc = color.map((v) => Math.min(1, v * shade[i]));
      this.quad(p[f[0]], p[f[1]], p[f[2]], p[f[3]], cc, glow);
    });
  }
  // Flat quad on the ground plane (runway paint, roads, shadows).
  flat(x, y, z, sx, sz, color, yaw = 0, glow = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const pt = (dx, dz) => [x + dx * c + dz * s, y, z - dx * s + dz * c];
    this.quad(pt(-sx / 2, -sz / 2), pt(-sx / 2, sz / 2), pt(sx / 2, sz / 2), pt(sx / 2, -sz / 2), color, glow);
  }
  // Vertical cylinder (towers, fuselage sections rotated by caller via pts).
  cylinder(x, y, z, r, h, color, seg = 10, glow = 0, rTop = null) {
    const rt = rTop === null ? r : rTop;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const b0 = [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r];
      const b1 = [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r];
      const t0 = [x + Math.cos(a0) * rt, y + h, z + Math.sin(a0) * rt];
      const t1 = [x + Math.cos(a1) * rt, y + h, z + Math.sin(a1) * rt];
      this.quad(b0, b1, t1, t0, color, glow);
      this.tri([x, y + h, z], t0, t1, color, glow);
    }
  }
  cone(x, y, z, r, h, color, seg = 9, glow = 0) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      this.tri(
        [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r],
        [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r],
        [x, y + h, z], color, glow);
    }
  }
  sphere(x, y, z, r, color, glow = 0, squashY = 1) {
    const lat = 7, lon = 10;
    const pt = (i, j) => {
      const th = (i / lat) * Math.PI, ph = (j / lon) * Math.PI * 2;
      return [x + r * Math.sin(th) * Math.cos(ph), y + r * Math.cos(th) * squashY, z + r * Math.sin(th) * Math.sin(ph)];
    };
    for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++)
      this.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), color, glow);
  }
  // Torus in the XY plane facing +z; rotate with the model matrix to aim it.
  torus(R, r, color, glow = 0, seg = 36, tube = 10) {
    const pt = (i, j) => {
      const a = (i / seg) * Math.PI * 2, b = (j / tube) * Math.PI * 2;
      const ring = R + r * Math.cos(b);
      return [ring * Math.cos(a), ring * Math.sin(a), r * Math.sin(b)];
    };
    for (let i = 0; i < seg; i++) for (let j = 0; j < tube; j++)
      this.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), color, glow);
  }
}
