// Shared maths, seeded randomness and the shape of the SIROCCO world.
// World axes: +x east, +y up, +z south. Heading 0 flies north (-z),
// heading grows clockwise seen from above, like a compass.

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
};

// Deterministic RNG so every patrol sees the same coast, city and canyon.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Cheap layered value noise for dunes and mesa tops.
function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
function noise2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(
    lerp(hash2(xi, zi), hash2(xi + 1, zi), u),
    lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), v);
}
export const fbm = (x, z) =>
  noise2(x, z) * 0.55 + noise2(x * 2.1 + 7, z * 2.1 + 3) * 0.3 + noise2(x * 4.3 + 13, z * 4.3 + 9) * 0.15;

// The river snakes down the canyon from the north-west to the sea in the east.
// riverCenterX(z) is its centre line; the canyon walls rise either side.
export function riverCenterX(z) {
  return -900 + Math.sin(z * 0.00085) * 520 + Math.sin(z * 0.0021 + 1.7) * 190;
}

// Coastline: sea fills the east. Land height fades under the water past it.
export function coastX(z) {
  return 1150 + Math.sin(z * 0.0006 + 0.8) * 260;
}

// Runway 09/27 on the coastal flat, heading east. Centre and half extents.
export const RUNWAY = { x: 620, z: 1450, halfLen: 430, halfWid: 26, y: 14 };
// White coastal town between the canyon mouth and the beach.
export const TOWN = { x: 760, z: 260, r: 620 };
// Wind farm on the southern mesa.
export const WINDFARM = { x: -250, z: 2050 };
// Bridge crosses the river here.
export const BRIDGE = { z: -350 };

export function terrainHeight(x, z) {
  // Base desert plain rolling gently.
  let h = 26 + fbm(x * 0.0009, z * 0.0009) * 46;
  // Canyon: carve a deep gorge around the river, walls climbing to mesas.
  const dRiver = Math.abs(x - riverCenterX(z));
  const canyonMask = smooth(1500, 500, z) * 0.35 + 0.65; // gorge runs the whole map
  const wall = smooth(120, 620, dRiver);
  const mesa = 150 + fbm(x * 0.0016 + 31, z * 0.0016 + 17) * 130;
  h = lerp(2, Math.max(h, mesa * canyonMask + 40), wall);
  // Terraced strata feel: quantise a slice of the wall height.
  if (wall > 0.05 && wall < 0.95) {
    const step = 26;
    h = lerp(h, Math.round(h / step) * step, 0.45);
  }
  // Southern mesa shelf for the wind farm.
  const dFarm = Math.hypot(x - WINDFARM.x, z - WINDFARM.z);
  h = lerp(215, h, smooth(320, 900, dFarm));
  // Coastal flat: town and runway sit on a low bench above the beach.
  const dTown = Math.hypot(x - TOWN.x, z - TOWN.z);
  h = lerp(16, h, smooth(430, 980, dTown));
  const dRun = Math.max(Math.abs(x - RUNWAY.x) - RUNWAY.halfLen - 90, Math.abs(z - RUNWAY.z) - 150);
  h = lerp(RUNWAY.y, h, smooth(-40, 260, dRun));
  // Approach corridor west of runway 09 stays low and clear.
  const dApproach = Math.max(Math.abs(z - RUNWAY.z) - 650, x - (RUNWAY.x - RUNWAY.halfLen));
  if (x < RUNWAY.x) h = lerp(18, h, smooth(-60, 850, dApproach));
  // Beach falling into the sea.
  const shore = x - coastX(z);
  h = lerp(h, -26, smooth(-160, 520, shore));
  return h;
}

// Colour of the ground at a point, as [r,g,b] 0..1. Strata bands on the
// canyon walls, sand on the flat, pale beach, scrub near the river.
export function terrainColor(x, z, h, slope) {
  const dRiver = Math.abs(x - riverCenterX(z));
  const shore = x - coastX(z);
  let c;
  if (h < 2.5) c = [0.86, 0.74, 0.52];                       // wet sand
  else if (shore > -230 && h < 22) c = [0.93, 0.82, 0.58];  // dry beach
  else if (dRiver < 150 && h < 40) c = [0.36, 0.52, 0.30];  // river scrub
  else {
    // Red-rock strata: band by height, deep rust to pale cream.
    const band = Math.floor((h + fbm(x * 0.01, z * 0.01) * 14) / 30) % 4;
    const strata = [
      [0.62, 0.30, 0.18], [0.78, 0.42, 0.24],
      [0.88, 0.58, 0.34], [0.80, 0.50, 0.30],
    ][band];
    const sand = [0.90, 0.70, 0.44];
    const rocky = smooth(0.25, 0.75, slope);
    c = [lerp(sand[0], strata[0], rocky), lerp(sand[1], strata[1], rocky), lerp(sand[2], strata[2], rocky)];
    if (h > 235) c = [0.84, 0.60, 0.38]; // sun-bleached mesa tops
  }
  const jitter = 0.94 + hash2(Math.round(x / 18), Math.round(z / 18)) * 0.12;
  return [c[0] * jitter, c[1] * jitter, c[2] * jitter];
}

// --- 4x4 matrices, column-major like WebGL expects ---
export function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
export function lookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return [
    xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1,
  ];
}
export function multiply(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
// Model matrix from basis vectors (right, up, back) and a position.
export function basisMatrix(r, u, b, p) {
  return [r[0], r[1], r[2], 0, u[0], u[1], u[2], 0, b[0], b[1], b[2], 0, p[0], p[1], p[2], 1];
}
export function translateScale(x, y, z, s = 1, sy = null) {
  return [s, 0, 0, 0, 0, sy === null ? s : sy, 0, 0, 0, 0, s, 0, x, y, z, 1];
}
export function rotY(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}
export function rotZ(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
export function rotX(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}
export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
