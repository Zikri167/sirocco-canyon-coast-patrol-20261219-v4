// Five linked patrol missions over the canyon, coast and runway.
// Ring positions are world coordinates; yaw is the heading that threads them.
import { riverCenterX, RUNWAY } from './math.js';
import { SHIP } from './world.js';

const canyonRing = (z, y) => ({
  x: riverCenterX(z), y, z,
  yaw: Math.atan2(riverCenterX(z + 160) - riverCenterX(z - 160), -320) + Math.PI,
});

export const MISSIONS = [
  {
    id: 'rings', name: 'MISSION 1 · COASTAL RING RUN',
    brief: 'Thread the golden rings over town and harbour.',
    kind: 'rings',
    rings: [
      { x: 250, y: 330, z: 760, yaw: Math.PI * 0.30 },
      { x: 620, y: 300, z: 430, yaw: Math.PI * 0.30 },
      { x: 900, y: 270, z: 90, yaw: Math.PI * 0.24 },
      { x: 1010, y: 250, z: -330, yaw: Math.PI * 0.05 },
      { x: 760, y: 290, z: -700, yaw: -Math.PI * 0.22 },
    ],
  },
  {
    id: 'canyon', name: 'MISSION 2 · CANYON SLALOM',
    brief: 'Follow the turquoise river through the gorge.',
    kind: 'rings',
    rings: [
      canyonRing(-1750, 210), canyonRing(-1250, 185), canyonRing(-780, 170),
      canyonRing(-350, 205), canyonRing(120, 175), canyonRing(620, 190),
    ],
  },
  {
    id: 'drop', name: 'MISSION 3 · SUPPLY DROP',
    brief: 'Press SPACE over the ship to drop supplies.',
    kind: 'drop',
    target: { x: SHIP.x, y: SHIP.y, z: SHIP.z, r: 210 },
    rings: [{ x: 1180, y: 330, z: 980, yaw: Math.PI * 0.62 }],
  },
  {
    id: 'photo', name: 'MISSION 4 · PHOTO PASS',
    brief: 'Photo gates: bridge, then the wind farm.',
    kind: 'rings',
    rings: [
      { x: riverCenterX(-350), y: 300, z: -350, yaw: Math.PI / 2 },
      { x: -650, y: 430, z: 700, yaw: Math.PI * 0.85 },
      { x: -250, y: 470, z: 2050, yaw: Math.PI },
      { x: 250, y: 430, z: 2350, yaw: Math.PI * 0.72 },
    ],
  },
  {
    id: 'land', name: 'MISSION 5 · PRECISION LANDING',
    brief: 'Gear down, flaps set: land on runway 09.',
    kind: 'land',
    rings: [
      { x: RUNWAY.x - 1500, y: 300, z: RUNWAY.z, yaw: Math.PI / 2 },
      { x: RUNWAY.x - 820, y: 170, z: RUNWAY.z, yaw: Math.PI / 2 },
    ],
  },
];

export const START = {
  // Airborne south-west of town, heading north-east toward the first ring.
  pos: [-420, 430, 1250], yaw: Math.PI * 0.72, pitch: 0, roll: 0, speed: 118,
};
