// SIROCCO — Canyon & Coast Patrol. Game loop, flight model, cameras,
// missions and input. Rendering lives in gl.js/world.js/aircraft.js,
// the instrument overlay in hud.js.
import { Renderer, Builder } from './gl.js';
import {
  clamp, lerp, wrapAngle, terrainHeight, riverCenterX,
  perspective, lookAt, multiply, basisMatrix, translateScale,
  rotY, rotZ, rotX, IDENTITY, RUNWAY, TOWN,
} from './math.js';
import {
  buildSky, buildTerrain, buildWater, buildTown, buildRunway,
  buildBridge, buildWindfarm, buildRotor, buildNature, buildClouds,
  TURBINES, SHIP,
} from './world.js';
import {
  buildAircraft, buildGear, buildProp, buildPropDisc, buildCrate,
  buildRing, buildRingDim,
} from './aircraft.js';
import { MISSIONS, START } from './missions.js';
import { drawHud, drawTitle, drawOverlay } from './hud.js';
import { AudioEngine } from './audio.js';

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const statusEl = document.getElementById('status');
let renderer;
try {
  renderer = new Renderer(glCanvas);
} catch (err) {
  document.getElementById('fallback').style.display = 'grid';
  throw err;
}
const hud = hudCanvas.getContext('2d');
const audio = new AudioEngine();

const meshes = {
  sky: renderer.upload(buildSky()),
  terrain: renderer.upload(buildTerrain()),
  water: renderer.upload(buildWater()),
  town: renderer.upload(buildTown()),
  runway: renderer.upload(buildRunway()),
  bridge: renderer.upload(buildBridge()),
  windfarm: renderer.upload(buildWindfarm()),
  rotor: renderer.upload(buildRotor()),
  nature: renderer.upload(buildNature()),
  clouds: renderer.upload(buildClouds()),
  plane: renderer.upload(buildAircraft()),
  gear: renderer.upload(buildGear()),
  prop: renderer.upload(buildProp()),
  propDisc: renderer.upload(buildPropDisc()),
  crate: renderer.upload(buildCrate()),
  ring: renderer.upload(buildRing()),
  ringDim: renderer.upload(buildRingDim()),
};

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

const S = {
  mode: 'title', // title | flying | paused | help | done | crashed
  time: 0, elapsed: 0,
  pos: [...START.pos], yaw: START.yaw, pitch: 0, roll: 0,
  speed: START.speed, throttle: 0.72, vspeed: 0,
  camera: 'chase', gearDown: false, flaps: 0, stall: false,
  fuel: 1, hull: 1, score: 0, combo: 1, comboT: 0,
  mission: 0, objective: 0, dropReady: false,
  toast: '', toastT: 0, grounded: false, propAngle: 0,
  crate: null, particles: [], shake: 0, orbitA: 0,
  keys: {}, drag: null, titleAngle: 0,
};

function toast(msg, secs = 3.2) {
  S.toast = msg;
  S.toastT = secs;
  statusEl.textContent = msg;
}

function resetFlight() {
  S.pos = [...START.pos];
  S.yaw = START.yaw; S.pitch = 0; S.roll = 0;
  S.speed = START.speed; S.throttle = 0.72;
  S.gearDown = false; S.flaps = 0; S.grounded = false;
  S.fuel = 1; S.hull = 1; S.score = 0; S.combo = 1; S.comboT = 0;
  S.mission = 0; S.objective = 0; S.elapsed = 0;
  S.crate = null; S.particles = []; S.dropReady = false;
}

function startPatrol() {
  resetFlight();
  S.mode = 'flying';
  audio.ensure();
  audio.click();
  toast('MISSION 1 · Thread the golden rings over the town', 4);
}

// Forward / right / up basis from yaw, pitch, roll.
function basis() {
  const cy = Math.cos(S.yaw), sy = Math.sin(S.yaw);
  const cp = Math.cos(S.pitch), sp = Math.sin(S.pitch);
  const fwd = [sy * cp, sp, -cy * cp];
  let right = [cy, 0, sy];
  let up = [-sy * sp, cp, cy * sp];
  const cr = Math.cos(S.roll), sr = Math.sin(S.roll);
  const r2 = right.map((v, i) => v * cr + up[i] * sr);
  const u2 = up.map((v, i) => v * cr - right[i] * sr);
  right = r2; up = u2;
  return { fwd, right, up, back: fwd.map((v) => -v) };
}

function currentObjective() {
  const m = MISSIONS[S.mission];
  if (!m) return null;
  if (m.kind === 'drop' && S.objective >= m.rings.length)
    return { x: m.target.x, y: m.target.y + 60, z: m.target.z, drop: true };
  if (m.kind === 'land' && S.objective >= m.rings.length)
    return { x: RUNWAY.x - 200, y: RUNWAY.y + 30, z: RUNWAY.z, land: true };
  return m.rings[S.objective] || null;
}

function addScore(base, label) {
  const gained = base * S.combo;
  S.score += gained;
  toast(`${label}  +${gained}${S.combo > 1 ? `  (combo ×${S.combo})` : ''}`);
  return gained;
}

function completeMission() {
  const m = MISSIONS[S.mission];
  S.score += 500;
  audio.missionDone();
  S.mission++;
  S.objective = 0;
  S.combo = 1;
  if (S.mission >= MISSIONS.length) {
    S.mode = 'done';
    toast('PATROL COMPLETE', 6);
  } else {
    const next = MISSIONS[S.mission];
    S.dropReady = next.kind === 'drop';
    toast(`${m.name.split('·')[1].trim()} COMPLETE +500 — ${next.name}`, 4.5);
  }
}

function dropCrate() {
  if (S.mode !== 'flying' || !S.dropReady || S.crate) return;
  const { fwd } = basis();
  S.crate = {
    pos: [S.pos[0], S.pos[1] - 9, S.pos[2]],
    vel: [fwd[0] * S.speed * 0.85, -4, fwd[2] * S.speed * 0.85],
    landed: false, settleT: 0,
  };
  S.dropReady = false;
  audio.dropWhistle();
  toast('SUPPLIES AWAY — watch the parachute');
}

function updateCrate(dt) {
  const c = S.crate;
  if (!c || c.landed) return;
  c.vel[1] -= 55 * dt;
  const drag = Math.exp(-dt * 1.15); // parachute drag
  c.vel[0] *= drag; c.vel[2] *= drag;
  c.vel[1] = Math.max(c.vel[1], -17);
  c.pos[0] += c.vel[0] * dt;
  c.pos[1] += c.vel[1] * dt;
  c.pos[2] += c.vel[2] * dt;
  const ground = Math.max(terrainHeight(c.pos[0], c.pos[2]), 4) + 3;
  if (c.pos[1] <= ground) {
    c.pos[1] = ground;
    c.landed = true;
    const m = MISSIONS[S.mission];
    const d = Math.hypot(c.pos[0] - SHIP.x, c.pos[2] - SHIP.z);
    if (m && m.kind === 'drop' && d < m.target.r) {
      const bonus = Math.round(600 * (1 - d / m.target.r)) + 300;
      S.score += bonus;
      audio.splash(true);
      toast(`SUPPLIES ON TARGET +${bonus}`);
      S.crate = null;
      completeMission();
    } else {
      audio.splash(false);
      toast(`Drop missed the ship by ${Math.round(d)} m — cargo reloaded`, 4);
      S.dropReady = true;
      setTimeout(() => { if (S.crate === c) S.crate = null; }, 3500);
    }
  }
}

function checkObjectives() {
  const m = MISSIONS[S.mission];
  if (!m) return;
  const ring = m.rings[S.objective];
  if (ring) {
    const d = Math.hypot(S.pos[0] - ring.x, S.pos[1] - ring.y, S.pos[2] - ring.z);
    if (d < 47) {
      S.combo = Math.min(8, S.combo + (S.comboT > 0 ? 1 : 0));
      S.comboT = 14;
      addScore(200, m.kind === 'rings' && S.mission === 3 ? 'PHOTO GATE' : 'RING THREADED');
      audio.ring(S.combo);
      burst(ring.x, ring.y, ring.z, [1.0, 0.78, 0.25]);
      S.objective++;
      if (S.objective >= m.rings.length && m.kind === 'rings') completeMission();
      else if (m.kind === 'drop') toast('Now line up on the ship and press SPACE to drop', 4);
      else if (m.kind === 'land') toast('Final approach — gear down (G), flaps (F), land on 09', 4.5);
    }
  }
}

function burst(x, y, z, color) {
  for (let i = 0; i < 42; i++) {
    const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.5) * 2;
    const sp = 26 + Math.random() * 55;
    S.particles.push({
      pos: [x, y, z],
      vel: [Math.cos(a) * sp, e * sp * 0.7, Math.sin(a) * sp],
      life: 1.1 + Math.random() * 0.5, color, size: 1.6 + Math.random() * 1.8,
    });
  }
}

function stepFlight(dt) {
  const k = S.keys;
  const pitchIn = ((k.KeyW || k.ArrowUp) ? 1 : 0) - ((k.KeyS || k.ArrowDown) ? 1 : 0)
    + (S.drag ? -S.drag.dy * 0.004 : 0);
  const rollIn = ((k.KeyD || k.ArrowRight) ? 1 : 0) - ((k.KeyA || k.ArrowLeft) ? 1 : 0)
    + (S.drag ? S.drag.dx * 0.0035 : 0);
  if (k.ShiftLeft || k.ShiftRight) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
  if (k.ControlLeft || k.ControlRight) S.throttle = clamp(S.throttle - dt * 0.55, 0, 1);

  if (S.grounded) {
    // Rolling on the runway: steer gently, brake with S, lift off with speed.
    S.yaw += rollIn * dt * clamp(S.speed / 60, 0, 1) * 0.5;
    S.roll = lerp(S.roll, rollIn * 0.08, dt * 5);
    S.pitch = lerp(S.pitch, pitchIn > 0 && S.speed > 74 ? 0.22 : 0.015, dt * 3);
    S.speed += (S.throttle * 46 - S.speed * 0.16 - (pitchIn < 0 ? 26 : 0)) * dt;
    S.speed = Math.max(0, S.speed);
    const { fwd } = basis();
    S.pos[0] += fwd[0] * S.speed * dt;
    S.pos[2] += fwd[2] * S.speed * dt;
    S.pos[1] = RUNWAY.y + 8.2;
    S.vspeed = 0;
    if (S.speed > 82 && pitchIn > 0) {
      S.grounded = false;
      toast('AIRBORNE');
    }
    const m = MISSIONS[S.mission];
    if (m && m.kind === 'land' && S.objective >= m.rings.length
      && Math.abs(S.pos[0] - RUNWAY.x) < RUNWAY.halfLen
      && Math.abs(S.pos[2] - RUNWAY.z) < RUNWAY.halfWid + 16
      && S.speed < 9) {
      S.score += 800;
      toast('TOUCHDOWN — PATROL COMPLETE +800', 5);
      completeMission();
    }
    return;
  }

  // Airborne flight model: bank turns, pitch trades speed for height,
  // throttle and drag settle the speed, flaps add lift and drag.
  const targetRoll = clamp(rollIn, -1, 1) * 1.05;
  S.roll = lerp(S.roll, targetRoll, 1 - Math.exp(-dt * 3.4));
  const authority = clamp(S.speed / 95, 0.35, 1.15);
  S.pitch = clamp(S.pitch + clamp(pitchIn, -1, 1) * dt * 0.85 * authority, -0.72, 0.72);
  if (!pitchIn) S.pitch = lerp(S.pitch, 0, dt * 0.35);
  S.yaw = wrapAngle(S.yaw + Math.sin(S.roll) * dt * 0.62 * authority);

  const stallSpeed = 64 - S.flaps * 9;
  S.stall = S.speed < stallSpeed;
  const thrust = S.throttle * 58;
  const drag = 0.0021 * S.speed * S.speed + S.flaps * 7 + Math.abs(S.roll) * 3;
  S.speed += (thrust - drag - Math.sin(S.pitch) * 44) * dt;
  S.speed = clamp(S.speed, 18, 215);

  const { fwd } = basis();
  const sink = S.stall ? (stallSpeed - S.speed) * 0.55 : 0;
  const liftSink = Math.max(0, 58 - S.speed) * 0.12 - S.flaps * 1.6;
  const vy = fwd[1] * S.speed - sink - liftSink;
  S.vspeed = lerp(S.vspeed, vy * 196.85, dt * 4); // ft/min
  S.pos[0] += fwd[0] * S.speed * dt;
  S.pos[1] += vy * dt;
  S.pos[2] += fwd[2] * S.speed * dt;
  // Soft world bounds: nudge the patrol back toward the coast.
  const bound = 2950;
  if (Math.abs(S.pos[0]) > bound || Math.abs(S.pos[2]) > bound) {
    S.pos[0] = clamp(S.pos[0], -bound, bound);
    S.pos[2] = clamp(S.pos[2], -bound, bound);
    toast('Edge of the patrol area — turning back', 2.4);
  }
  S.pos[1] = Math.min(S.pos[1], 1450);

  // Fuel burn and combo decay.
  S.fuel = Math.max(0, S.fuel - dt * (0.0016 + S.throttle * 0.0028));
  if (S.fuel <= 0) S.throttle = Math.max(0, S.throttle - dt * 0.2);
  if (S.comboT > 0) {
    S.comboT -= dt;
    if (S.comboT <= 0) S.combo = 1;
  }
  if (S.stall && Math.floor(S.time * 2.4) !== Math.floor((S.time - dt) * 2.4)) audio.stall();

  // Ground contact.
  const groundY = terrainHeight(S.pos[0], S.pos[2]);
  const onRunway = Math.abs(S.pos[0] - RUNWAY.x) < RUNWAY.halfLen + 30
    && Math.abs(S.pos[2] - RUNWAY.z) < RUNWAY.halfWid + 10;
  const floorY = (onRunway ? RUNWAY.y : Math.max(groundY, 2)) + (S.gearDown ? 8.2 : 5.2);
  if (S.pos[1] <= floorY) {
    const sinkRate = -vy;
    const gentle = sinkRate < 13 && Math.abs(S.roll) < 0.42 && S.speed < 150;
    if (onRunway && S.gearDown && gentle) {
      S.pos[1] = RUNWAY.y + 8.2;
      S.grounded = true;
      S.pitch = 0.015; S.roll = 0;
      audio.thud(false);
      burst(S.pos[0], S.pos[1] - 6, S.pos[2], [0.92, 0.88, 0.80]);
      toast('TOUCHDOWN — brake with S and roll to a stop', 4);
    } else if (gentle && S.gearDown && groundY > 4) {
      // Rough-field landing: survivable, costs hull, can take off again.
      S.pos[1] = floorY;
      S.hull = Math.max(0.05, S.hull - 0.18);
      S.speed *= 0.55;
      S.pitch = Math.max(S.pitch, 0.05);
      audio.thud(true);
      S.shake = 0.7;
      toast('ROUGH LANDING — hull damaged, throttle up to climb away', 4);
    } else {
      S.hull = 0;
      S.mode = 'crashed';
      audio.thud(true);
      S.shake = 1.4;
      burst(S.pos[0], S.pos[1], S.pos[2], [1.0, 0.45, 0.2]);
      toast('CRASHED — press R to restart the patrol', 6);
    }
  }
  checkObjectives();
  updateCrate(dt);
}

// Exhaust puffs and wingtip vapour at high bank.
function emitTrail(dt) {
  if (S.mode !== 'flying' || S.grounded) return;
  const { right, up } = basis();
  if (Math.random() < dt * 26) {
    S.particles.push({
      pos: [S.pos[0] - right[0] * 2.8, S.pos[1] - 2.2, S.pos[2] - right[2] * 2.8],
      vel: [(Math.random() - 0.5) * 4, 2.5, (Math.random() - 0.5) * 4],
      life: 0.9, color: [0.92, 0.88, 0.84], size: 1.5,
    });
  }
  if (Math.abs(S.roll) > 0.62 && Math.random() < dt * 40) {
    for (const s of [-1, 1]) {
      S.particles.push({
        pos: [
          S.pos[0] + right[0] * 18.4 * s + up[0] * 5.6,
          S.pos[1] + right[1] * 18.4 * s + up[1] * 5.6,
          S.pos[2] + right[2] * 18.4 * s + up[2] * 5.6,
        ],
        vel: [0, -1.5, 0], life: 0.75, color: [1, 1, 1], size: 1.7,
      });
    }
  }
}

function drawDynamic(builder, model, alpha = 1) {
  const mesh = renderer.upload(builder);
  renderer.draw(mesh, model, alpha);
  const gl = renderer.gl;
  for (const part of [mesh.pos, mesh.norm, mesh.col, mesh.glow]) gl.deleteBuffer(part.buf);
}

function cameraPose() {
  const { fwd, right, up } = basis();
  if (S.mode === 'title') {
    const a = S.titleAngle;
    const centre = [TOWN.x - 150, 300, TOWN.z + 150];
    const eye = [centre[0] + Math.cos(a) * 980, 430 + Math.sin(a * 0.7) * 90, centre[2] + Math.sin(a) * 980];
    return { eye, target: [S.pos[0], S.pos[1], S.pos[2]], up: [0, 1, 0] };
  }
  if (S.camera === 'cockpit') {
    const eye = [
      S.pos[0] + up[0] * 4.6 - fwd[0] * 2.5,
      S.pos[1] + up[1] * 4.6 - fwd[1] * 2.5,
      S.pos[2] + up[2] * 4.6 - fwd[2] * 2.5,
    ];
    const target = eye.map((v, i) => v + fwd[i] * 300 - up[i] * 14);
    return { eye, target, up };
  }
  if (S.camera === 'orbit') {
    const a = S.orbitA;
    const eye = [S.pos[0] + Math.cos(a) * 96, S.pos[1] + 30, S.pos[2] + Math.sin(a) * 96];
    return { eye, target: [...S.pos], up: [0, 1, 0] };
  }
  // Chase: close and slightly to the side so the aircraft fills the frame
  // with the objective and terrain beyond it.
  const back = 47;
  const side = 15;
  const eye = [
    S.pos[0] - fwd[0] * back + right[0] * side + up[0] * 11,
    S.pos[1] - fwd[1] * back + right[1] * side + up[1] * 11,
    S.pos[2] - fwd[2] * back + right[2] * side + up[2] * 11,
  ];
  const groundClear = terrainHeight(eye[0], eye[2]) + 9;
  if (eye[1] < groundClear) eye[1] = groundClear;
  const target = [
    S.pos[0] + fwd[0] * 105 - right[0] * 7,
    S.pos[1] + fwd[1] * 105 - 5,
    S.pos[2] + fwd[2] * 105 - right[2] * 7,
  ];
  return { eye, target, up: [up[0] * 0.55, 0.45 + up[1] * 0.55, up[2] * 0.55] };
}

function render() {
  const w = window.innerWidth, h = window.innerHeight;
  glCanvas.style.width = `${w}px`; glCanvas.style.height = `${h}px`;
  hudCanvas.style.width = `${w}px`; hudCanvas.style.height = `${h}px`;
  const aspect = renderer.resize();
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  if (hudCanvas.width !== Math.round(w * dpr)) {
    hudCanvas.width = Math.round(w * dpr);
    hudCanvas.height = Math.round(h * dpr);
  }
  hud.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { eye, target, up } = cameraPose();
  const shakeAmp = S.shake * 2.2;
  const eyeS = eye.map((v) => v + (Math.random() - 0.5) * shakeAmp);
  renderer.begin(eyeS, [0.42, 0.58, 0.82]);
  const vp = multiply(perspective(1.08, aspect, 0.6, 16000), lookAt(eyeS, target, up));
  renderer.setViewProj(vp);

  renderer.draw(meshes.sky, translateScale(eyeS[0], 0, eyeS[2]));
  renderer.draw(meshes.terrain, IDENTITY);
  renderer.draw(meshes.water, IDENTITY);
  renderer.draw(meshes.town, IDENTITY);
  renderer.draw(meshes.runway, IDENTITY);
  renderer.draw(meshes.bridge, IDENTITY);
  renderer.draw(meshes.windfarm, IDENTITY);
  renderer.draw(meshes.nature, IDENTITY);
  renderer.draw(meshes.clouds, translateScale(Math.sin(S.time * 0.008) * 260, 0, S.time * 1.6 % 400), 0.62);

  // Spinning turbine rotors facing the western breeze.
  for (const t of TURBINES) {
    const model = multiply(
      translateScale(t.x, t.y, t.z - 15),
      multiply(rotY(Math.PI), rotZ(S.time * 1.5 + t.phase)));
    renderer.draw(meshes.rotor, model);
  }

  // Objective rings: active gold and pulsing, the next one teal.
  const m = MISSIONS[S.mission];
  if (m && S.mode !== 'title') {
    m.rings.forEach((ring, i) => {
      if (i < S.objective) return;
      const active = i === S.objective;
      const scale = active ? 1 + Math.sin(S.time * 4) * 0.045 : 0.92;
      const model = multiply(
        translateScale(ring.x, ring.y, ring.z, scale),
        rotY(Math.PI - ring.yaw));
      renderer.draw(active ? meshes.ring : meshes.ringDim, model, active ? 1 : 0.75);
    });
    if (m.kind === 'drop' && S.objective >= m.rings.length) {
      const b = new Builder();
      b.torus(m.target.r * 0.55, 3, [1.0, 0.66, 0.14], 0.9, 44, 8);
      drawDynamic(b, multiply(
        translateScale(m.target.x, m.target.y + 16 + Math.sin(S.time * 2.4) * 5, m.target.z),
        rotX(Math.PI / 2)), 0.9);
    }
  }

  // Aircraft shadow on the ground below.
  const groundY = Math.max(terrainHeight(S.pos[0], S.pos[2]), 2.5);
  const altAbove = S.pos[1] - groundY;
  if (altAbove < 620 && S.camera !== 'cockpit') {
    const b = new Builder();
    const fade = clamp(1 - altAbove / 620, 0.12, 0.5);
    b.flat(0, 0, 0, 40, 34, [0.08, 0.06, 0.05]);
    drawDynamic(b, multiply(
      translateScale(S.pos[0] + altAbove * 0.35, groundY + 1.6, S.pos[2] + altAbove * 0.16),
      rotY(-S.yaw)), fade);
  }

  // The aircraft itself (hidden in cockpit view, where the panel is home).
  const { right, up: planeUp, back } = basis();
  const planeModel = basisMatrix(right, planeUp, back, S.pos);
  if (S.camera !== 'cockpit' || S.mode === 'title') {
    renderer.draw(meshes.plane, planeModel);
    if (S.gearDown) renderer.draw(meshes.gear, planeModel);
    const propModel = multiply(planeModel,
      multiply(translateScale(0, 0.2, -15.1), rotZ(S.propAngle)));
    renderer.draw(meshes.prop, propModel);
    const discModel = multiply(planeModel, translateScale(0, 0.2, -14.9));
    renderer.draw(meshes.propDisc, discModel, 0.16 + S.throttle * 0.13);
  }
  // In cockpit view the drawn panel is the aircraft; nothing blocks the runway.

  if (S.crate) {
    const sway = Math.sin(S.time * 1.7) * 0.08;
    renderer.draw(meshes.crate, multiply(
      translateScale(S.crate.pos[0], S.crate.pos[1], S.crate.pos[2]),
      rotZ(sway)));
  }

  // Particles as small glowing boxes.
  if (S.particles.length) {
    const b = new Builder();
    for (const p of S.particles)
      b.box(p.pos[0], p.pos[1], p.pos[2], p.size, p.size, p.size, p.color, S.time * 2, 0.35);
    drawDynamic(b, IDENTITY, 0.85);
  }

  drawOverlayHud(w, h);
}

function hudState() {
  const m = MISSIONS[Math.min(S.mission, MISSIONS.length - 1)];
  const obj = currentObjective();
  let bearing = 0, dist = 0;
  if (obj) {
    const dx = obj.x - S.pos[0], dz = obj.z - S.pos[2];
    dist = Math.hypot(dx, obj.y - S.pos[1], dz);
    bearing = wrapAngle(Math.atan2(dx, -dz) - S.yaw);
  }
  const total = m.kind === 'rings' ? m.rings.length
    : m.kind === 'drop' ? m.rings.length + 1 : m.rings.length + 1;
  const done = S.objective + (m.kind !== 'rings' && S.objective >= m.rings.length ? 0 : 0);
  return {
    mode: S.mode, camera: S.camera, time: S.time, elapsed: S.elapsed,
    pos: S.pos, yaw: S.yaw, pitch: S.pitch, roll: S.roll,
    headingDeg: ((S.yaw * 180 / Math.PI) % 360 + 360) % 360,
    speedKt: S.speed * 1.08,
    altFt: Math.max(0, S.pos[1] * 3.281),
    vspeed: S.vspeed, throttle: S.throttle,
    fuel: S.fuel, hull: S.hull, score: S.score, combo: S.combo,
    gearDown: S.gearDown, flaps: S.flaps, stall: S.stall,
    dropReady: S.dropReady,
    missionName: m.name, missionBrief: m.brief,
    objectiveDone: Math.min(done, total), objectiveTotal: total,
    objectiveLabel: obj
      ? (obj.drop ? 'drop over the ship' : obj.land ? 'land on runway 09' : `gate ${S.objective + 1} of ${m.rings.length}`)
      : 'complete',
    objective: obj, objectiveBearing: bearing, objectiveDist: dist,
    toast: S.toast, toastT: S.toastT,
  };
}

function drawOverlayHud(w, h) {
  const s = hudState();
  if (S.mode === 'title') {
    hud.clearRect(0, 0, w, h);
    drawTitle(hud, w, h, s);
    return;
  }
  drawHud(hud, w, h, s);
  if (S.mode === 'paused') {
    drawOverlay(hud, w, h, 'PAUSED', [
      `Score ${S.score} · ${MISSIONS[S.mission].name}`,
      'The patrol holds its breath over the coast.',
    ], 'P or Esc to resume · R to restart');
  } else if (S.mode === 'help') {
    drawOverlay(hud, w, h, 'HOW TO FLY', [
      'W/S or ↑/↓ — pitch        A/D or ←/→ — bank and turn',
      'Shift / Ctrl or mouse wheel — throttle',
      'Drag the mouse to steer · C — chase / cockpit / orbit camera',
      'G — landing gear · F — flaps · Space — drop supplies',
      'Thread gold rings in order; the arrow and minimap point the way.',
      'Watch the stall: below about 70 kt the nose drops — add power.',
      'Land on runway 09 heading east, gear down, gentle sink.',
    ], 'H or Esc to return · M mute · R restart');
  } else if (S.mode === 'done') {
    const mm = String(Math.floor(S.elapsed / 60)).padStart(2, '0');
    const ss = String(Math.floor(S.elapsed % 60)).padStart(2, '0');
    drawOverlay(hud, w, h, 'PATROL COMPLETE', [
      `Final score ${S.score} in ${mm}:${ss}`,
      `Hull ${Math.round(S.hull * 100)}% · Fuel remaining ${Math.round(S.fuel * 100)}%`,
      'The canyon, coast and runway are safe for another evening.',
    ], 'Press R or Enter to fly the patrol again');
  } else if (S.mode === 'crashed') {
    drawOverlay(hud, w, h, 'CRASHED', [
      `Score ${S.score} · reached ${MISSIONS[S.mission].name}`,
      'The sirocco claims another careless patrol.',
    ], 'Press R or Enter to restart');
  }
}

// --- Screenshot poses: real world states, framed for the dossier. ---
function setupShot(n) {
  resetFlight();
  S.mode = 'flying';
  S.time = 42;
  if (n === '1') {
    // Hero: banking over the white town toward the harbour ring.
    S.mission = 0; S.objective = 1; S.score = 1250; S.combo = 3; S.elapsed = 96;
    S.pos = [405, 336, 588]; S.yaw = Math.PI * 0.30; S.pitch = 0.02; S.roll = -0.50;
    S.speed = 132; S.throttle = 0.8; S.camera = 'chase';
    toast('RING THREADED +600  (combo ×3)', 9);
  } else if (n === '2') {
    // Cockpit final approach to runway 09 at golden hour.
    S.mission = 4; S.objective = 2; S.score = 4850; S.combo = 2; S.elapsed = 612;
    S.pos = [RUNWAY.x - 305, 60, RUNWAY.z]; S.yaw = Math.PI / 2; S.pitch = -0.12; S.roll = 0.02;
    S.speed = 84; S.throttle = 0.42; S.camera = 'cockpit';
    S.gearDown = true; S.flaps = 2; S.vspeed = -520;
    toast('FINAL APPROACH — gear down, flaps full', 9);
  } else if (n === '3') {
    // Low slalom inside the red canyon, river below, ring ahead.
    S.mission = 1; S.objective = 2; S.score = 2100; S.combo = 4; S.elapsed = 238;
    const z = -470;
    S.pos = [riverCenterX(z) + 26, 198, z];
    S.yaw = Math.atan2(riverCenterX(z - 320) - riverCenterX(z), 320) + 0.06;
    S.pitch = -0.02; S.roll = 0.46;
    S.speed = 138; S.throttle = 0.86; S.camera = 'chase';
    toast('CANYON SLALOM — stay with the river', 9);
  } else if (n === '4') {
    // Photo pass: banking toward the suspension bridge over the gorge,
    // supply crate falling toward the river village below.
    S.mission = 3; S.objective = 0; S.score = 3400; S.combo = 2; S.elapsed = 404;
    const bridgeX = riverCenterX(-350);
    S.pos = [bridgeX - 385, 318, -185]; S.yaw = Math.PI * 0.45; S.pitch = 0.01; S.roll = -0.40;
    S.speed = 118; S.throttle = 0.70; S.camera = 'chase';
    S.dropReady = false;
    S.crate = { pos: [bridgeX - 235, 222, -245], vel: [0, -16, 0], landed: false };
    toast('PHOTO PASS — bridge gate ahead', 9);
  } else if (n === '5') {
    // Playtest pose (not a dossier shot): lined up on the ship, cargo ready.
    S.mission = 2; S.objective = 1; S.score = 2600; S.elapsed = 360;
    S.pos = [SHIP.x - 520, 330, SHIP.z - 260]; S.yaw = Math.PI * 0.36;
    S.speed = 112; S.throttle = 0.66; S.camera = 'chase';
    S.dropReady = true;
    toast('DROP READY — press SPACE over the ship', 9);
  }
  S.propAngle = 0.7;
}

// --- Input ---
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code))
    e.preventDefault();
  if (e.repeat) { S.keys[e.code] = true; return; }
  S.keys[e.code] = true;
  audio.ensure();
  if (S.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) { startPatrol(); return; }
  if ((S.mode === 'done' || S.mode === 'crashed') && (e.code === 'Enter' || e.code === 'KeyR')) { startPatrol(); return; }
  switch (e.code) {
    case 'KeyP':
    case 'Escape':
      if (S.mode === 'flying') S.mode = 'paused';
      else if (S.mode === 'paused' || S.mode === 'help') S.mode = 'flying';
      break;
    case 'KeyH':
      if (S.mode === 'flying') S.mode = 'help';
      else if (S.mode === 'help') S.mode = 'flying';
      break;
    case 'KeyR':
      if (S.mode !== 'title') startPatrol();
      break;
    case 'KeyC': {
      const order = ['chase', 'cockpit', 'orbit'];
      S.camera = order[(order.indexOf(S.camera) + 1) % order.length];
      toast(`CAMERA · ${S.camera.toUpperCase()}`, 1.6);
      audio.click();
      break;
    }
    case 'KeyG':
      if (S.mode === 'flying' && !S.grounded) {
        S.gearDown = !S.gearDown;
        toast(S.gearDown ? 'GEAR DOWN' : 'GEAR UP', 1.8);
        audio.click();
      }
      break;
    case 'KeyF':
      if (S.mode === 'flying') {
        S.flaps = (S.flaps + 1) % 3;
        toast(`FLAPS ${S.flaps === 0 ? 'UP' : S.flaps === 1 ? '1' : 'FULL'}`, 1.8);
        audio.click();
      }
      break;
    case 'Space':
      dropCrate();
      break;
    case 'KeyM': {
      const muted = audio.toggleMute();
      toast(muted ? 'SOUND OFF' : 'SOUND ON', 1.6);
      break;
    }
  }
});
window.addEventListener('keyup', (e) => { S.keys[e.code] = false; });

glCanvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  if (S.mode === 'title') {
    const r = glCanvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (Math.abs(x - r.width / 2) < 230 && y > r.height * 0.68 && y < r.height * 0.68 + 90) {
      startPatrol();
      return;
    }
  }
  S.drag = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
  glCanvas.setPointerCapture(e.pointerId);
});
glCanvas.addEventListener('pointermove', (e) => {
  if (!S.drag) return;
  S.drag.dx = clamp((e.clientX - S.drag.x) / 90, -1.4, 1.4);
  S.drag.dy = clamp((e.clientY - S.drag.y) / 90, -1.4, 1.4);
  if (S.camera === 'orbit') S.orbitA -= (e.movementX || 0) * 0.008;
});
const endDrag = () => { S.drag = null; };
glCanvas.addEventListener('pointerup', endDrag);
glCanvas.addEventListener('pointercancel', endDrag);
glCanvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  audio.ensure();
  S.throttle = clamp(S.throttle - Math.sign(e.deltaY) * 0.07, 0, 1);
}, { passive: false });

// --- Main loop ---
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (shotMode) dt = 0; // frozen pose for dossier screenshots
  S.time += dt;
  S.shake = Math.max(0, S.shake - dt * 1.6);
  if (S.toastT > 0 && !shotMode) S.toastT -= dt;
  S.propAngle += dt * (6 + S.throttle * 46);
  S.orbitA += dt * 0.25;

  if (S.mode === 'title') {
    S.titleAngle += dt * 0.055;
    // The patrol plane circles the town behind the title.
    const a = S.time * 0.11;
    S.pos = [TOWN.x - 150 + Math.cos(a) * 620, 360 + Math.sin(S.time * 0.4) * 26, TOWN.z + 150 + Math.sin(a) * 620];
    S.yaw = wrapAngle(-a + Math.PI);
    S.roll = -0.42;
    S.pitch = 0.02;
    S.speed = 124;
  } else if (S.mode === 'flying') {
    S.elapsed += dt;
    stepFlight(dt);
    emitTrail(dt);
  }
  // Particles always settle.
  for (const p of S.particles) {
    p.life -= dt;
    p.pos[0] += p.vel[0] * dt;
    p.pos[1] += p.vel[1] * dt;
    p.pos[2] += p.vel[2] * dt;
    p.vel[1] -= 9 * dt;
  }
  S.particles = S.particles.filter((p) => p.life > 0);
  audio.update(S.throttle, S.speed, S.mode === 'flying');
  render();
}

if (shotMode) setupShot(shotMode);
requestAnimationFrame(frame);

// Small handle for automated playtests; not used by the game itself.
window.__sirocco = {
  state: () => ({
    mode: S.mode, camera: S.camera, mission: S.mission, objective: S.objective,
    score: S.score, speed: S.speed, throttle: S.throttle, yaw: S.yaw,
    pos: [...S.pos], gearDown: S.gearDown, flaps: S.flaps,
    dropReady: S.dropReady, crate: !!S.crate, grounded: S.grounded,
    hull: S.hull, elapsed: S.elapsed,
  }),
  start: startPatrol,
  drop: dropCrate,
};
