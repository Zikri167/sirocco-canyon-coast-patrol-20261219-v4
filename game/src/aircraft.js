// The patrol plane: a red-and-white high-wing prop aircraft built from
// shaped primitives. Local axes: +x right wing, +y up, nose toward -z.
// Span 37 units, length 31 — big in the chase frame, honest on the runway.
import { Builder } from './gl.js';

const RED = [0.82, 0.13, 0.10];
const RED_D = [0.62, 0.09, 0.08];
const WHITE = [0.97, 0.96, 0.94];
const CREAM = [0.94, 0.90, 0.82];
const DARK = [0.16, 0.17, 0.20];
const GLASS = [0.20, 0.48, 0.62];
const METAL = [0.55, 0.58, 0.62];

// Box rotated by pitch/roll/yaw about its own centre.
function boxR(b, x, y, z, sx, sy, sz, color, pitch = 0, roll = 0, yaw = 0, glow = 0) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const cy = Math.cos(yaw), syw = Math.sin(yaw);
  const pt = (dx, dy, dz) => {
    let a = dx, c = dy * cp - dz * sp, d = dy * sp + dz * cp;       // pitch about x
    let e = a * cr - c * sr, f = a * sr + c * cr;                    // roll about z
    return [x + e * cy + d * syw, y + f, z - e * syw + d * cy];      // yaw about y
  };
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const p = [
    pt(-hx, -hy, -hz), pt(hx, -hy, -hz), pt(hx, hy, -hz), pt(-hx, hy, -hz),
    pt(-hx, -hy, hz), pt(hx, -hy, hz), pt(hx, hy, hz), pt(-hx, hy, hz),
  ];
  const faces = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
  const shade = [0.85, 0.92, 0.95, 1.0, 1.07, 0.6];
  faces.forEach((f, i) => {
    const cc = color.map((v) => Math.min(1, v * shade[i]));
    b.quad(p[f[0]], p[f[1]], p[f[2]], p[f[3]], cc, glow);
  });
}

// Tapered wing panel from root to tip with dihedral.
function wingPanel(b, side, rootX, tipX, rootY, tipY, zLead, rootChord, tipChord, thick, color) {
  const r = (x, y, z) => [side * x, y, z];
  const rl = r(rootX, rootY, zLead), rt = r(rootX, rootY, zLead + rootChord);
  const tl = r(tipX, tipY, zLead + (rootChord - tipChord) * 0.35);
  const tt = r(tipX, tipY, zLead + (rootChord - tipChord) * 0.35 + tipChord);
  const up = (p) => [p[0], p[1] + thick / 2, p[2]];
  const dn = (p) => [p[0], p[1] - thick / 2, p[2]];
  if (side > 0) {
    b.quad(up(rl), up(rt), up(tt), up(tl), color.map((v) => Math.min(1, v * 1.05)));
    b.quad(dn(rt), dn(rl), dn(tl), dn(tt), color.map((v) => v * 0.72));
    b.quad(dn(rl), dn(tl), up(tl), up(rl), color);              // leading edge
    b.quad(dn(tt), dn(rt), up(rt), up(tt), color.map((v) => v * 0.9));
    b.quad(dn(tl), dn(tt), up(tt), up(tl), color.map((v) => v * 0.95)); // tip
  } else {
    b.quad(up(rt), up(rl), up(tl), up(tt), color.map((v) => Math.min(1, v * 1.05)));
    b.quad(dn(rl), dn(rt), dn(tt), dn(tl), color.map((v) => v * 0.72));
    b.quad(dn(tl), dn(rl), up(rl), up(tl), color);
    b.quad(dn(rt), dn(tt), up(tt), up(rt), color.map((v) => v * 0.9));
    b.quad(dn(tt), dn(tl), up(tl), up(tt), color.map((v) => v * 0.95));
  }
}

// Ellipsoid for canopy and spinner.
function ellipsoid(b, x, y, z, rx, ry, rz, color, glow = 0) {
  const lat = 8, lon = 12;
  const pt = (i, j) => {
    const th = (i / lat) * Math.PI, ph = (j / lon) * Math.PI * 2;
    return [x + rx * Math.sin(th) * Math.cos(ph), y + ry * Math.cos(th), z + rz * Math.sin(th) * Math.sin(ph)];
  };
  for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++)
    b.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), color, glow);
}

// Fuselage as a lathe of elliptical rings from spinner to tail cone.
function fuselage(b) {
  const rings = [
    // z, radiusX, radiusY, centreY, colour
    [-14.6, 0.4, 0.4, 0.2, RED],
    [-13.8, 2.5, 2.6, 0.2, RED],
    [-11.5, 3.1, 3.2, 0.25, RED],
    [-8.5, 3.3, 3.5, 0.4, WHITE],
    [-4.0, 3.4, 3.8, 0.7, WHITE],
    [0.5, 3.3, 3.7, 0.8, WHITE],
    [5.0, 2.9, 3.2, 0.9, WHITE],
    [9.5, 2.2, 2.5, 1.1, CREAM],
    [13.0, 1.4, 1.7, 1.5, RED],
    [15.6, 0.55, 0.8, 1.9, RED_D],
  ];
  const seg = 14;
  const pt = (ring, j) => {
    const [z, rx, ry, cy] = ring;
    const a = (j / seg) * Math.PI * 2;
    return [Math.cos(a) * rx, cy + Math.sin(a) * ry, z];
  };
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const col = rings[i][4];
      const a = (j / seg) * Math.PI * 2;
      const belly = Math.sin(a) < -0.55;
      const c = belly && col === WHITE ? RED : col;
      b.quad(pt(rings[i], j), pt(rings[i + 1], j), pt(rings[i + 1], j + 1), pt(rings[i], j + 1), c);
    }
  }
}

export function buildAircraft() {
  const b = new Builder();
  fuselage(b);
  // Engine cowling intakes and exhaust stubs.
  boxR(b, -1.7, -0.7, -13.4, 1.7, 1.5, 1.2, DARK);
  boxR(b, 1.7, -0.7, -13.4, 1.7, 1.5, 1.2, DARK);
  boxR(b, -2.9, -2.0, -9.5, 0.7, 0.7, 3.4, METAL, 0.12);
  boxR(b, 2.9, -2.0, -9.5, 0.7, 0.7, 3.4, METAL, 0.12);
  // Glass canopy with frame pillars and a lit instrument coaming inside.
  ellipsoid(b, 0, 3.1, -3.4, 2.75, 2.5, 5.6, GLASS, 0.22);
  ellipsoid(b, 0, 2.5, -3.2, 2.45, 2.0, 5.0, [0.13, 0.16, 0.20]);
  boxR(b, 0, 5.15, -3.4, 0.5, 0.45, 9.6, RED);
  for (const s of [-1, 1]) {
    boxR(b, s * 2.55, 3.6, -7.6, 0.42, 3.4, 0.42, RED, -0.5);
    boxR(b, s * 2.62, 3.7, 0.6, 0.42, 3.6, 0.42, RED, 0.35);
    // Cabin side windows behind the canopy.
    for (let i = 0; i < 3; i++)
      boxR(b, s * 3.28, 2.3, 2.6 + i * 2.7, 0.18, 1.7, 1.9, GLASS, 0, 0, 0, 0.25);
    // Cheatline stripe sweeping along the flank.
    boxR(b, s * 3.36, 0.35, -2.0, 0.16, 1.05, 13.5, RED);
    boxR(b, s * 3.05, 0.75, 7.6, 0.16, 0.95, 6.5, RED, -0.10);
    // Registration-style tail flash.
    boxR(b, s * 1.95, 1.8, 11.4, 0.16, 1.5, 3.6, WHITE);
  }
  // Main wing: white panels, red tips and stripes, ailerons, flaps, struts.
  for (const s of [-1, 1]) {
    wingPanel(b, s, 1.2, 13.5, 4.35, 5.15, -6.4, 7.6, 6.2, 0.85, WHITE);
    wingPanel(b, s, 13.5, 18.6, 5.15, 5.65, -6.05, 6.2, 4.6, 0.7, RED);
    boxR(b, s * 8.6, 4.95, -3.1, 5.6, 0.22, 1.5, RED, 0, s * 0.055);
    boxR(b, s * 11.8, 4.62, 0.75, 6.4, 0.5, 1.7, CREAM, 0, s * 0.055);   // aileron
    boxR(b, s * 5.2, 4.35, 0.85, 6.2, 0.55, 1.8, CREAM);                 // flap
    boxR(b, s * 6.4, 1.4, -3.4, 0.42, 6.4, 0.42, RED_D, 0.1, s * 0.72);  // lift strut
    // Navigation lights: red left, green right.
    b.sphere(s * 18.6, 5.65, -3.6, 0.55, s < 0 ? [1, 0.12, 0.1] : [0.15, 1, 0.35], 1.2);
    // Fuel cap and tie-down detail on the wing top.
    b.cylinder(s * 7.5, 5.05, -4.4, 0.55, 0.18, METAL, 8);
  }
  boxR(b, 0, 4.6, -2.6, 4.6, 1.1, 8.2, RED); // wing centre section
  // Tail: fin with rudder, stabiliser with red tips, white tail light.
  wingPanel(b, 1, 0.4, 7.6, 2.5, 2.9, 11.2, 4.6, 3.2, 0.55, WHITE);
  wingPanel(b, -1, 0.4, 7.6, 2.5, 2.9, 11.2, 4.6, 3.2, 0.55, WHITE);
  boxR(b, 6.9, 2.85, 13.2, 1.8, 0.62, 3.4, RED);
  boxR(b, -6.9, 2.85, 13.2, 1.8, 0.62, 3.4, RED);
  // Vertical fin as an extruded profile.
  const fin = [[9.8, 2.2], [11.6, 7.4], [13.6, 8.0], [15.4, 3.2], [15.8, 2.0]];
  for (const s of [-1, 1]) {
    for (let i = 1; i < fin.length - 1; i++) {
      const tri = [fin[0], fin[i], fin[i + 1]].map(([z, y]) => [s * 0.34, y, z]);
      if (s > 0) b.tri(tri[0], tri[1], tri[2], RED);
      else b.tri(tri[0], tri[2], tri[1], RED);
    }
  }
  boxR(b, 0, 5.6, 14.3, 0.8, 5.4, 1.9, RED_D, 0.16);       // rudder
  boxR(b, 0, 7.7, 12.4, 0.85, 1.0, 3.4, WHITE, 0.1);       // fin cap flash
  b.sphere(0, 2.4, 15.9, 0.45, [1, 1, 1], 1.2);
  b.sphere(0, 8.3, 12.6, 0.5, [1, 0.15, 0.12], 1.2);       // beacon
  // Antenna mast, wire aerial, pitot tube, steps and handles.
  boxR(b, 0, 6.0, 1.8, 0.22, 2.4, 0.5, DARK, 0.25);
  boxR(b, 0, 7.6, 7.2, 0.07, 0.07, 10.6, DARK, -0.32);
  boxR(b, -9.5, 4.1, -6.9, 0.18, 0.18, 2.6, METAL);
  boxR(b, -3.5, -2.6, -0.5, 1.4, 0.3, 2.2, METAL);
  boxR(b, 3.5, -2.6, -0.5, 1.4, 0.3, 2.2, METAL);
  return b;
}

// Landing gear as its own mesh so it can retract: tricycle, faired legs,
// spatted wheels with hub caps.
export function buildGear() {
  const b = new Builder();
  const wheel = (x, y, z, r) => {
    const seg = 12;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a, dx) => [x + dx, y + Math.cos(a) * r, z + Math.sin(a) * r];
      b.quad(p(a0, -0.55), p(a1, -0.55), p(a1, 0.55), p(a0, 0.55), [0.10, 0.10, 0.11]);
      b.tri([x + 0.58, y, z], p(a0, 0.58), p(a1, 0.58), METAL);
      b.tri([x - 0.58, y, z], p(a1, -0.58), p(a0, -0.58), METAL);
    }
  };
  for (const s of [-1, 1]) {
    boxR(b, s * 3.4, -3.6, -1.2, 0.75, 4.6, 1.5, RED, 0, s * 0.30);
    boxR(b, s * 4.55, -5.5, -1.2, 1.5, 2.5, 4.6, WHITE);   // wheel spat
    boxR(b, s * 4.55, -4.6, -1.2, 1.56, 0.8, 4.66, RED);
    wheel(s * 4.55, -6.3, -1.2, 1.65);
  }
  boxR(b, 0, -3.9, -10.6, 0.6, 3.6, 0.9, METAL, 0.15);
  boxR(b, 0, -5.4, -11.1, 1.25, 2.1, 3.7, WHITE);
  wheel(0, -6.15, -11.1, 1.35);
  return b;
}

// Propeller: three blades plus a translucent blur disc drawn separately.
export function buildProp() {
  const b = new Builder();
  ellipsoid(b, 0, 0, -0.9, 1.05, 1.05, 2.1, RED);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    boxR(b, dx * 3.6, dy * 3.6, 0, 1.15, 6.4, 0.28, DARK, 0, a + Math.PI / 2, 0.35);
    boxR(b, dx * 6.55, dy * 6.55, 0, 1.2, 1.15, 0.3, [0.98, 0.78, 0.20], 0, a + Math.PI / 2, 0.35);
  }
  return b;
}
export function buildPropDisc() {
  const b = new Builder();
  const seg = 28, R = 7.1;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    b.tri([0, 0, 0], [Math.cos(a0) * R, Math.sin(a0) * R, 0],
      [Math.cos(a1) * R, Math.sin(a1) * R, 0], [0.75, 0.78, 0.82], 0.1);
  }
  return b;
}

// Supply crate under a round parachute, for the drop mission.
export function buildCrate() {
  const b = new Builder();
  b.box(0, 0, 0, 5.5, 4.5, 5.5, [0.62, 0.46, 0.28]);
  b.box(0, 0, 0, 5.8, 1.1, 5.8, [0.85, 0.22, 0.14]);
  b.box(0, 2.6, 0, 4.2, 0.8, 4.2, [0.95, 0.94, 0.92]);
  const seg = 14;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const rim = (a) => [Math.cos(a) * 10.5, 13.5, Math.sin(a) * 10.5];
    b.tri([0, 17.5, 0], rim(a1), rim(a0), i % 2 ? [0.96, 0.94, 0.90] : [0.85, 0.22, 0.14]);
    if (i % 2 === 0) {
      const r0 = rim(a0);
      b.quad([r0[0], r0[1], r0[2]], [r0[0] + 0.25, r0[1], r0[2]],
        [0.25, 2.4, 0], [0, 2.4, 0], [0.25, 0.24, 0.24]);
    }
  }
  return b;
}

// Golden target ring with a brighter inner lip and four marker lights.
export function buildRing() {
  const b = new Builder();
  b.torus(46, 2.6, [1.0, 0.66, 0.14], 0.85, 40, 10);
  b.torus(42.5, 1.1, [1.0, 0.88, 0.40], 1.15, 40, 8);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.sphere(Math.cos(a) * 46, Math.sin(a) * 46, 0, 3.4, [1.0, 0.95, 0.75], 1.3);
  }
  return b;
}
export function buildRingDim() {
  const b = new Builder();
  b.torus(46, 2.0, [0.45, 0.72, 0.78], 0.30, 36, 8);
  return b;
}
