// The SIROCCO world built once into merged meshes: strata canyon, turquoise
// river, white coastal town, beach runway, wind farm, bridge and sea.
import { Builder } from './gl.js';
import {
  rng, terrainHeight, terrainColor, riverCenterX, coastX,
  RUNWAY, TOWN, WINDFARM, BRIDGE, clamp, lerp,
} from './math.js';

export const WORLD_HALF = 3100;

function gradientTri(b, a, c, d, ca, cc, cd) {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
  const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  const pts = [[a, ca], [c, cc], [d, cd]];
  for (const [p, col] of pts) {
    b.pos.push(p[0], p[1], p[2]);
    b.norm.push(nx / l, ny / l, nz / l);
    b.col.push(col[0], col[1], col[2]);
    b.glow.push(0.85); // sky ignores most fog and shading falloff
  }
}

// Gradient sky dome with a low western sun disc and warm horizon band.
export function buildSky() {
  const b = new Builder();
  const R = 9000, lat = 12, lon = 24;
  const horizon = [1.0, 0.58, 0.32], mid = [0.97, 0.70, 0.48], zenith = [0.34, 0.50, 0.80];
  const colAt = (y) => {
    const t = clamp(y, 0, 1);
    if (t < 0.36) return horizon.map((v, i) => lerp(v, mid[i], t / 0.36));
    return mid.map((v, i) => lerp(v, zenith[i], (t - 0.36) / 0.64));
  };
  const pt = (i, j) => {
    const th = (i / lat) * Math.PI * 0.56; // a little below horizon
    const ph = (j / lon) * Math.PI * 2;
    return [R * Math.sin(th) * Math.cos(ph), R * Math.cos(th) - 300, R * Math.sin(th) * Math.sin(ph)];
  };
  for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
    const a = pt(i, j), c = pt(i + 1, j), d = pt(i + 1, j + 1), e = pt(i, j + 1);
    const ca = colAt(a[1] / R + 0.05), cc = colAt(c[1] / R + 0.05);
    const cd = colAt(d[1] / R + 0.05), ce = colAt(e[1] / R + 0.05);
    gradientTri(b, a, d, c, ca, cd, cc); // reversed: seen from inside
    gradientTri(b, a, e, d, ca, ce, cd);
  }
  // Sun disc + halo toward the west-northwest, matching the shader light.
  const sunDir = [-0.72, 0.30, -0.34];
  const sl = Math.hypot(...sunDir);
  const sc = sunDir.map((v) => (v / sl) * (R - 400));
  const right = [0.34, 0, -0.72], rl = Math.hypot(...right);
  const r = right.map((v) => v / rl), up = [0.25, 0.94, 0.12];
  const disc = (rad, col) => {
    const seg = 20;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p0 = sc.map((v, k) => v + (r[k] * Math.cos(a0) + up[k] * Math.sin(a0)) * rad);
      const p1 = sc.map((v, k) => v + (r[k] * Math.cos(a1) + up[k] * Math.sin(a1)) * rad);
      gradientTri(b, sc, p0, p1, col, col, col);
    }
  };
  disc(540, [0.99, 0.60, 0.32]);
  disc(340, [1.0, 0.74, 0.40]);
  disc(195, [1.0, 0.92, 0.72]);
  return b;
}

export function buildTerrain() {
  const b = new Builder();
  const N = 138, step = (WORLD_HALF * 2) / N;
  const heights = [];
  for (let j = 0; j <= N; j++) {
    heights.push([]);
    for (let i = 0; i <= N; i++)
      heights[j].push(terrainHeight(-WORLD_HALF + i * step, -WORLD_HALF + j * step));
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x0 = -WORLD_HALF + i * step, z0 = -WORLD_HALF + j * step;
    const x1 = x0 + step, z1 = z0 + step;
    const h00 = heights[j][i], h10 = heights[j][i + 1], h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
    const slope = clamp(Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step, 0, 1.4);
    const c = terrainColor(x0 + step / 2, z0 + step / 2, (h00 + h11) / 2, slope);
    // Alternate diagonal so facets catch the low sun unevenly.
    if ((i + j) % 2 === 0) {
      b.tri([x0, h00, z0], [x0, h01, z1], [x1, h11, z1], c);
      b.tri([x0, h00, z0], [x1, h11, z1], [x1, h10, z0], c.map((v) => v * 0.96));
    } else {
      b.tri([x0, h00, z0], [x0, h01, z1], [x1, h10, z0], c);
      b.tri([x1, h10, z0], [x0, h01, z1], [x1, h11, z1], c.map((v) => v * 0.96));
    }
  }
  return b;
}

// Sea east of the coast plus the river ribbon down the canyon, both with
// sun-glitter facets baked as alternating turquoise tones.
export function buildWater() {
  const b = new Builder();
  const rand = rng(4242);
  const seaA = [0.06, 0.44, 0.56], seaB = [0.08, 0.50, 0.60], glitter = [0.96, 0.70, 0.42];
  const step = 104;
  for (let z = -WORLD_HALF; z < WORLD_HALF; z += step) {
    for (let x = 500; x < WORLD_HALF; x += step) {
      if (x + step < coastX(z) - 60) continue;
      const tone = rand();
      const c = tone > 0.965 ? glitter : (tone > 0.5 ? seaA : seaB);
      b.flat(x + step / 2, 1.2, z + step / 2, step + 2, step + 2, c, 0, tone > 0.965 ? 0.4 : 0.05);
    }
  }
  const rivA = [0.08, 0.62, 0.62], rivB = [0.16, 0.76, 0.70];
  for (let z = -WORLD_HALF; z < 2400; z += 90) {
    const cx = riverCenterX(z), nx = riverCenterX(z + 90);
    const yaw = Math.atan2(nx - cx, 90);
    const w = 128 + Math.sin(z * 0.004) * 24;
    b.flat((cx + nx) / 2, 7.5, z + 45, w, 96, rand() > 0.5 ? rivA : rivB, -yaw, 0.10);
  }
  // River mouth lagoon where the gorge meets the sea.
  b.flat(1050, 2.4, 2350, 700, 420, rivB, 0.4, 0.08);
  return b;
}

const WALLS = [
  [0.96, 0.93, 0.86], [0.94, 0.88, 0.78], [0.90, 0.82, 0.70],
  [0.96, 0.90, 0.80], [0.88, 0.78, 0.66], [0.93, 0.85, 0.72],
];
const ROOFS = [[0.72, 0.34, 0.20], [0.66, 0.30, 0.18], [0.78, 0.42, 0.24], [0.55, 0.42, 0.34]];

// White coastal town: street grid, lit windows, terracotta roofs, a church
// tower, harbour mole and moored boats.
export function buildTown() {
  const b = new Builder();
  const rand = rng(90210);
  const winCol = [1.0, 0.78, 0.42];
  for (let gx = -7; gx <= 7; gx++) for (let gz = -7; gz <= 7; gz++) {
    const x = TOWN.x + gx * 78 + (rand() - 0.5) * 18;
    const z = TOWN.z + gz * 78 + (rand() - 0.5) * 18;
    if (Math.hypot(x - TOWN.x, z - TOWN.z) > 560) continue;
    if (x > coastX(z) - 90) continue;
    const y = terrainHeight(x, z);
    if (y < 8) continue;
    const centre = 1 - Math.hypot(x - TOWN.x, z - TOWN.z) / 620;
    const h = 20 + rand() * 34 + centre * centre * 135;
    const w = 30 + rand() * 26, d = 30 + rand() * 26;
    const wall = WALLS[Math.floor(rand() * WALLS.length)];
    b.box(x, y + h / 2 - 2, z, w, h, d, wall, 0);
    b.box(x, y + h + 1.5, z, w + 3, 4, d + 3, ROOFS[Math.floor(rand() * ROOFS.length)], 0);
    // Lit windows on the west and south faces, the sides patrols see.
    const floors = Math.max(1, Math.floor(h / 13));
    const cols = Math.max(2, Math.floor(w / 11));
    for (let f = 0; f < floors; f++) for (let cix = 0; cix < cols; cix++) {
      if (rand() > 0.62) continue;
      const wy = y + 7 + f * 13;
      const wx = x - w / 2 + 6 + cix * 11;
      b.quad([wx - 2.2, wy - 3, z + d / 2 + 0.3], [wx + 2.2, wy - 3, z + d / 2 + 0.3],
        [wx + 2.2, wy + 3, z + d / 2 + 0.3], [wx - 2.2, wy + 3, z + d / 2 + 0.3], winCol, 0.9);
      if (rand() > 0.5) {
        const wz = z - d / 2 + 6 + cix * 11;
        b.quad([x - w / 2 - 0.3, wy - 3, wz + 2.2], [x - w / 2 - 0.3, wy - 3, wz - 2.2],
          [x - w / 2 - 0.3, wy + 3, wz - 2.2], [x - w / 2 - 0.3, wy + 3, wz + 2.2], winCol, 0.9);
      }
    }
  }
  // Streets: dark ribbons through the grid.
  for (let g = -7; g <= 7; g++) {
    b.flat(TOWN.x + g * 78 + 39, 17.6, TOWN.z, 13, 1080, [0.30, 0.28, 0.28]);
    b.flat(TOWN.x, 17.7, TOWN.z + g * 78 + 39, 1080, 13, [0.32, 0.30, 0.30]);
  }
  // Church with a tall bell tower at the town heart.
  const cx = TOWN.x - 40, cz = TOWN.z + 30, cy = terrainHeight(cx, cz);
  b.box(cx, cy + 20, cz, 46, 42, 84, [0.97, 0.94, 0.88]);
  b.cone(cx, cy + 41, cz, 40, 26, ROOFS[0], 4);
  b.box(cx + 34, cy + 52, cz - 30, 18, 106, 18, [0.96, 0.92, 0.84]);
  b.cone(cx + 34, cy + 105, cz - 30, 15, 34, [0.30, 0.44, 0.52], 4);
  b.box(cx + 34, cy + 88, cz - 30, 19, 12, 19, winCol, 0, 0.8);
  // Harbour mole curving into the sea, boats with white hulls and masts.
  for (let i = 0; i < 9; i++) {
    const x = 1180 + i * 62, z = 560 + Math.sin(i * 0.7) * 40;
    b.box(x, 5, z, 66, 10, 20, [0.55, 0.50, 0.46], -0.18 * i * 0.1);
  }
  for (let i = 0; i < 14; i++) {
    const x = 1250 + rand() * 420, z = 380 + rand() * 420;
    b.box(x, 4, z, 26, 6, 8, [0.95, 0.94, 0.92], rand() * 3);
    b.cylinder(x, 6, z, 0.8, 30, [0.4, 0.32, 0.24], 5);
    b.tri([x, 35, z], [x, 8, z], [x + 13, 9, z], [0.98, 0.96, 0.90]);
  }
  // Supply ship anchored off the beach: the drop target.
  const sx = 1650, sz = 1250;
  b.box(sx, 10, sz, 190, 22, 42, [0.62, 0.20, 0.14], 0.5);
  b.box(sx - 55, 30, sz + 26, 44, 26, 36, [0.95, 0.94, 0.92], 0.5);
  b.box(sx + 30, 26, sz - 14, 70, 12, 34, [0.16, 0.42, 0.52], 0.5);
  b.cylinder(sx - 80, 22, sz + 38, 4, 42, [0.3, 0.3, 0.32], 7);
  return b;
}

export const SHIP = { x: 1650, z: 1250, y: 24 };

// Beach runway 09: asphalt, paint, numbers, edge + approach lights, PAPI,
// hangars, tower and a windsock.
export function buildRunway() {
  const b = new Builder();
  const { x, z, halfLen, halfWid, y } = RUNWAY;
  const paint = [0.96, 0.95, 0.92];
  b.flat(x, y + 0.4, z, halfLen * 2 + 60, halfWid * 2 + 14, [0.23, 0.23, 0.25]);
  b.flat(x - halfLen - 70, y + 0.35, z, 90, halfWid * 2, [0.30, 0.29, 0.30]); // blast pad
  // Centreline dashes and edge lines.
  for (let dx = -halfLen + 40; dx < halfLen - 30; dx += 62)
    b.flat(x + dx, y + 0.65, z, 34, 2.4, paint, 0, 0.12);
  b.flat(x, y + 0.6, z - halfWid + 2, halfLen * 2, 1.8, paint);
  b.flat(x, y + 0.6, z + halfWid - 2, halfLen * 2, 1.8, paint);
  // Threshold piano keys at the 09 end (west), touchdown zone marks.
  for (let i = -3; i <= 3; i++)
    b.flat(x - halfLen + 26, y + 0.65, z + i * 7.4, 44, 3.4, paint, 0, 0.15);
  for (const dx of [-halfLen + 150, -halfLen + 215, -halfLen + 280])
    for (const s of [-1, 1]) b.flat(x + dx, y + 0.65, z + s * 11, 30, 4.5, paint);
  // Runway number 09 built from seven-segment style bars.
  const seg = (cx, cz, horiz) =>
    b.flat(cx, y + 0.7, cz, horiz ? 17 : 3.6, horiz ? 3.6 : 15, paint, 0, 0.18);
  const digit = (cx, cz, on) => {
    // segments: top, upper-left, upper-right, mid, lower-left, lower-right, bottom
    if (on[0]) seg(cx, cz - 17, true);
    if (on[1]) seg(cx - 8, cz - 8.5, false);
    if (on[2]) seg(cx + 8, cz - 8.5, false);
    if (on[3]) seg(cx, cz, true);
    if (on[4]) seg(cx - 8, cz + 8.5, false);
    if (on[5]) seg(cx + 8, cz + 8.5, false);
    if (on[6]) seg(cx, cz + 17, true);
  };
  digit(x - halfLen + 105, z - 15, [1, 1, 1, 0, 1, 1, 1]); // 0
  digit(x - halfLen + 105, z + 15, [1, 1, 1, 1, 0, 1, 1]); // 9
  // Edge lights, approach light row west of the threshold, PAPI pair.
  const lamp = [1.0, 0.86, 0.55];
  for (let dx = -halfLen; dx <= halfLen; dx += 72)
    for (const s of [-1, 1]) b.sphere(x + dx, y + 2.2, z + s * (halfWid + 5), 1.7, lamp, 1.0, 0.8);
  for (let i = 1; i <= 7; i++) {
    b.sphere(x - halfLen - i * 58, y + 2.6, z, 2.0, [0.95, 0.97, 1.0], 1.0, 0.8);
    if (i === 4) for (const s of [-1, 1])
      b.sphere(x - halfLen - i * 58, y + 2.6, z + s * 16, 1.8, [0.95, 0.97, 1.0], 1.0, 0.8);
  }
  const papiCols = [[1, 1, 1], [1, 1, 1], [1, 0.15, 0.1], [1, 0.15, 0.1]];
  papiCols.forEach((c, i) => b.box(x - halfLen + 190, y + 2.4, z - halfWid - 16 - i * 7, 4.4, 3.2, 4.4, c, 0, 1.0));
  // Apron, hangars, tower, windsock, parked patrol planes.
  b.flat(x + 120, y + 0.3, z + 150, 560, 150, [0.42, 0.41, 0.40]);
  for (let i = 0; i < 3; i++) {
    const hx = x - 60 + i * 165, hz = z + 205;
    b.box(hx, y + 17, hz, 120, 34, 70, [0.78, 0.74, 0.68]);
    b.box(hx, y + 37, hz, 126, 7, 76, [0.62, 0.30, 0.20]);
    b.box(hx, y + 13, hz - 36, 92, 26, 2, [0.25, 0.32, 0.38]);
  }
  const tx = x + 330, tz = z + 190;
  b.cylinder(tx, y, tz, 11, 74, [0.94, 0.90, 0.82], 10);
  b.cylinder(tx, y + 74, tz, 17, 15, [0.16, 0.34, 0.44], 10, 0.35);
  b.cone(tx, y + 89, tz, 19, 10, [0.62, 0.30, 0.20], 10);
  b.cylinder(x - halfLen + 60, y, z + halfWid + 42, 0.8, 26, [0.9, 0.9, 0.9], 5);
  b.cone(x - halfLen + 74, y + 21, z + halfWid + 42, 3.4, 4, [0.98, 0.45, 0.12], 7);
  return b;
}

// Suspension bridge across the canyon river.
export function buildBridge() {
  const b = new Builder();
  const z = BRIDGE.z, cx = riverCenterX(z);
  const deckY = 128, span = 560;
  b.box(cx, deckY, z, span, 7, 26, [0.36, 0.38, 0.42]);
  b.flat(cx, deckY + 3.8, z, span, 20, [0.24, 0.24, 0.26]);
  for (let dx = -span / 2 + 20; dx < span / 2; dx += 46)
    b.flat(cx + dx, deckY + 4.0, z, 20, 1.8, [0.95, 0.90, 0.70]);
  for (const s of [-1, 1]) {
    const tx = cx + s * 185;
    for (const dz of [-13, 13]) b.box(tx, deckY + 42, z + dz, 9, 150, 9, [0.78, 0.30, 0.20]);
    b.box(tx, deckY + 96, z, 10, 8, 34, [0.78, 0.30, 0.20]);
    b.box(tx, deckY + 40, z, 10, 8, 34, [0.78, 0.30, 0.20]);
    // Main cables sagging from tower tops to the deck ends.
    for (const dz of [-13, 13]) {
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps, t1 = (i + 1) / steps;
        const px = (t) => tx + s * t * (span / 2 - 185);
        const py = (t) => deckY + 118 - Math.sin(t * Math.PI * 0.5) * 112;
        b.quad([px(t0), py(t0), z + dz], [px(t1), py(t1), z + dz],
          [px(t1), py(t1) - 2.4, z + dz], [px(t0), py(t0) - 2.4, z + dz], [0.85, 0.82, 0.78]);
      }
      // Hangers.
      for (let i = 1; i < 7; i++) {
        const t = i / 7;
        const hx = tx + s * t * (span / 2 - 185);
        const top = deckY + 118 - Math.sin(t * Math.PI * 0.5) * 112;
        b.box(hx, (top + deckY) / 2, z + dz, 1.2, top - deckY, 1.2, [0.8, 0.78, 0.74]);
      }
    }
  }
  // Centre span cables between towers.
  for (const dz of [-13, 13]) {
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const px = (t) => cx - 185 + t * 370;
      const py = (t) => deckY + 34 + Math.pow(Math.abs(t - 0.5) * 2, 2) * 84;
      b.quad([px(t0), py(t0), z + dz], [px(t1), py(t1), z + dz],
        [px(t1), py(t1) - 2.4, z + dz], [px(t0), py(t0) - 2.4, z + dz], [0.85, 0.82, 0.78]);
    }
  }
  return b;
}

// Wind farm: tower positions exported so main can spin the blades.
export const TURBINES = [];
export function buildWindfarm() {
  const b = new Builder();
  const rand = rng(777);
  for (let i = 0; i < 9; i++) {
    const x = WINDFARM.x + (i % 3) * 300 - 300 + (rand() - 0.5) * 70;
    const z = WINDFARM.z + Math.floor(i / 3) * 320 - 320 + (rand() - 0.5) * 70;
    const y = terrainHeight(x, z);
    TURBINES.push({ x, y: y + 118, z, phase: rand() * 6.28 });
    b.cylinder(x, y - 4, z, 7, 122, [0.94, 0.94, 0.93], 9, 0, 3.4);
    b.box(x, y + 118, z, 10, 9, 26, [0.92, 0.92, 0.90]);
    b.sphere(x, y + 124, z, 2.2, [1, 0.2, 0.15], 0.9);
  }
  return b;
}

// One turbine rotor: three tapered blades around a hub, facing -z.
export function buildRotor() {
  const b = new Builder();
  b.sphere(0, 0, 0, 5, [0.95, 0.95, 0.94]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    const px = -dy, py = dx;
    const root = [dx * 6, dy * 6, 0], tip = [dx * 58, dy * 58, 2];
    b.quad(
      [root[0] + px * 3.4, root[1] + py * 3.4, 0],
      [root[0] - px * 3.4, root[1] - py * 3.4, 0],
      [tip[0] - px * 0.8, tip[1] - py * 0.8, 2],
      [tip[0] + px * 0.8, tip[1] + py * 0.8, 2],
      [0.96, 0.96, 0.95]);
    b.box(tip[0], tip[1], 2, 5, 5, 2, [0.85, 0.25, 0.16]);
  }
  return b;
}

// Vegetation and rock dressing: palms by the beach, pines on the mesa,
// cacti and boulders in the canyon, scrub along the river.
export function buildNature() {
  const b = new Builder();
  const rand = rng(31337);
  const palm = (x, z) => {
    const y = terrainHeight(x, z);
    if (y < 3) return;
    b.cylinder(x, y, z, 1.1, 17, [0.45, 0.34, 0.22], 6, 0, 0.7);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rand();
      b.tri([x, y + 18, z],
        [x + Math.cos(a) * 11, y + 13.5, z + Math.sin(a) * 11],
        [x + Math.cos(a + 0.5) * 6, y + 15, z + Math.sin(a + 0.5) * 6],
        [0.20, 0.52, 0.26]);
    }
  };
  for (let i = 0; i < 260; i++) {
    const z = -2400 + rand() * 4800;
    palm(coastX(z) - 60 - rand() * 260, z);
  }
  for (let i = 0; i < 90; i++) palm(TOWN.x + (rand() - 0.5) * 1000, TOWN.z + (rand() - 0.5) * 1000);
  const pine = (x, z) => {
    const y = terrainHeight(x, z);
    if (y < 120) return;
    b.cylinder(x, y, z, 1.2, 8, [0.40, 0.28, 0.18], 5);
    b.cone(x, y + 6, z, 8.5, 20, [0.16, 0.38, 0.22], 8);
    b.cone(x, y + 17, z, 6, 15, [0.20, 0.44, 0.25], 8);
  };
  for (let i = 0; i < 700; i++) {
    const x = -2800 + rand() * 3800, z = -2800 + rand() * 5600;
    if (Math.abs(x - riverCenterX(z)) < 260) continue;
    pine(x, z);
  }
  const cactus = (x, z) => {
    const y = terrainHeight(x, z);
    if (y < 20 || y > 210) return;
    const g = [0.24, 0.52, 0.32];
    b.cylinder(x, y, z, 2.0, 15, g, 7);
    b.cylinder(x + 4.4, y + 6, z, 1.3, 8, g, 6);
    b.box(x + 2.4, y + 6.5, z, 4.6, 2.4, 2.4, g);
    b.cylinder(x - 4.2, y + 9, z, 1.2, 6.5, g, 6);
    b.box(x - 2.3, y + 9.4, z, 4.2, 2.2, 2.2, g);
  };
  for (let i = 0; i < 420; i++) {
    const z = -2800 + rand() * 5600;
    const side = rand() > 0.5 ? 1 : -1;
    cactus(riverCenterX(z) + side * (180 + rand() * 700), z);
  }
  for (let i = 0; i < 520; i++) {
    const z = -2800 + rand() * 5600;
    const x = riverCenterX(z) + (rand() - 0.5) * 260;
    const y = terrainHeight(x, z);
    if (y > 60) continue;
    b.sphere(x, y + 4, z, 5 + rand() * 5, [0.24, 0.48, 0.24], 0, 0.75);
  }
  for (let i = 0; i < 380; i++) {
    const x = -2900 + rand() * 4800, z = -2900 + rand() * 5800;
    const y = terrainHeight(x, z);
    if (y < 4) continue;
    const r = 3 + rand() * 9;
    b.sphere(x, y + r * 0.3, z, r, [0.66, 0.42, 0.30], 0, 0.7);
  }
  // Lighthouse on the point south of town.
  const lx = coastX(1050) - 40, lz = 1050, ly = terrainHeight(lx, lz);
  for (let i = 0; i < 5; i++)
    b.cylinder(lx, ly + i * 17, lz, 10 - i * 0.8, 17, i % 2 ? [0.92, 0.90, 0.86] : [0.80, 0.22, 0.16], 12);
  b.cylinder(lx, ly + 85, lz, 7, 11, [1.0, 0.85, 0.45], 10, 1.0);
  b.cone(lx, ly + 96, lz, 9, 12, [0.25, 0.28, 0.34], 10);
  return b;
}

// Soft billboard-feel clouds: clustered flattened spheres, pink-lit.
export function buildClouds() {
  const b = new Builder();
  const rand = rng(60606);
  for (let i = 0; i < 46; i++) {
    const x = -3800 + rand() * 7600, z = -3800 + rand() * 7600;
    const y = 1180 + rand() * 560;
    const n = 4 + Math.floor(rand() * 4);
    for (let j = 0; j < n; j++) {
      const r = 62 + rand() * 118;
      const warm = rand() > 0.45;
      b.sphere(x + (rand() - 0.5) * 330, y + (rand() - 0.5) * 46, z + (rand() - 0.5) * 190,
        r, warm ? [1.0, 0.80, 0.68] : [0.97, 0.90, 0.88], 0.30, 0.34);
    }
  }
  return b;
}
