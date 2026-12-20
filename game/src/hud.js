// 2D HUD and cockpit drawn over the WebGL view: big speed/altitude tapes,
// compass, mission card, score, systems, minimap, gauges and overlays.
// Everything is sized from the canvas so it stays readable at 1280x720.

const INK = '#f4f8ff';
const DIM = 'rgba(220,235,255,0.78)';
const PANEL = 'rgba(8,18,32,0.62)';
const EDGE = 'rgba(140,210,255,0.55)';
const GOLD = '#ffc53d';
const RED = '#ff5a4e';
const GREEN = '#4ade80';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}
function text(ctx, s, x, y, size, color = INK, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}
function mono(ctx, s, x, y, size, color = INK, align = 'center') {
  ctx.font = `800 ${size}px "Consolas", "DejaVu Sans Mono", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

// Vertical tape (speed left, altitude right) with a big readout box.
function tape(ctx, x, y, w, h, value, step, unit, label, color) {
  panel(ctx, x, y, w, h, 14);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 11); ctx.clip();
  const pxPer = h / (step * 6);
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const yy = y + h / 2 - (v - value) * pxPer;
    if (yy < y + 8 || yy > y + h - 8) continue;
    ctx.strokeStyle = 'rgba(220,235,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + w - 16, yy); ctx.lineTo(x + w - 4, yy); ctx.stroke();
    mono(ctx, String(v), x + w / 2 - 8, yy, 17, DIM);
  }
  ctx.restore();
  // Centre readout.
  ctx.beginPath(); ctx.roundRect(x - 4, y + h / 2 - 27, w + 8, 54, 10);
  ctx.fillStyle = 'rgba(4,12,24,0.92)'; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 2.4; ctx.stroke();
  mono(ctx, String(Math.round(value)), x + w / 2, y + h / 2 - 8, 34, INK);
  text(ctx, unit, x + w / 2, y + h / 2 + 17, 13, color, 'center', 800);
  text(ctx, label, x + w / 2, y - 16, 15, INK, 'center', 800);
}

function compass(ctx, cx, y, headingDeg) {
  const w = 404, h = 52;
  panel(ctx, cx - w / 2, y, w, h, 14);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - w / 2 + 3, y + 3, w - 6, h - 6, 11); ctx.clip();
  const pxPerDeg = w / 110;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -70; d <= 70; d += 5) {
    let hd = Math.round((headingDeg + d) / 5) * 5;
    const off = (hd - headingDeg) * pxPerDeg;
    hd = ((hd % 360) + 360) % 360;
    const x = cx + off;
    ctx.strokeStyle = 'rgba(220,235,255,0.7)';
    ctx.lineWidth = hd % 45 === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y + h - 8);
    ctx.lineTo(x, y + h - (hd % 45 === 0 ? 22 : 15));
    ctx.stroke();
    if (names[hd]) text(ctx, names[hd], x, y + 17, 19, hd === 0 ? GOLD : INK, 'center', 800);
    else if (hd % 30 === 0) mono(ctx, String(hd / 10).padStart(2, '0'), x, y + 17, 15, DIM);
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(cx - 9, y + h + 2); ctx.lineTo(cx + 9, y + h + 2); ctx.lineTo(cx, y + h - 9);
  ctx.closePath(); ctx.fill();
  panel(ctx, cx - 74, y + h + 8, 148, 40, 10);
  mono(ctx, `HDG ${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`, cx, y + h + 28, 24, INK);
}

function bar(ctx, x, y, w, label, frac, color, valueText) {
  text(ctx, label, x, y, 13, DIM, 'left', 800);
  ctx.beginPath(); ctx.roundRect(x + 62, y - 8, w, 16, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 62, y - 8, Math.max(6, w * Math.max(0, Math.min(1, frac))), 16, 8);
  ctx.fillStyle = color; ctx.fill();
  mono(ctx, valueText, x + 70 + w, y, 15, INK, 'left');
}

function minimap(ctx, x, y, size, s) {
  panel(ctx, x, y, size, size, 14);
  const toMap = (wx, wz) => [
    x + ((wx + 3100) / 6200) * size,
    y + ((wz + 3100) / 6200) * size,
  ];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 11); ctx.clip();
  ctx.fillStyle = '#b97a4a'; ctx.fillRect(x, y, size, size);
  // Sea east, river line, town, runway, wind farm.
  ctx.fillStyle = '#1d7f96';
  ctx.beginPath();
  ctx.moveTo(...toMap(1150, -3100));
  for (let z = -3100; z <= 3100; z += 310) ctx.lineTo(...toMap(1150 + Math.sin(z * 0.0006 + 0.8) * 260, z));
  ctx.lineTo(x + size, y + size); ctx.lineTo(x + size, y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2ec4b6'; ctx.lineWidth = 4; ctx.beginPath();
  for (let z = -3100; z <= 2400; z += 160) {
    const rx = -900 + Math.sin(z * 0.00085) * 520 + Math.sin(z * 0.0021 + 1.7) * 190;
    const [mx, my] = toMap(rx, z);
    if (z === -3100) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.stroke();
  ctx.fillStyle = '#f3ead8';
  const [tx, ty] = toMap(760, 260);
  ctx.beginPath(); ctx.arc(tx, ty, size * 0.075, 0, 7); ctx.fill();
  const [rx2, ry2] = toMap(620, 1450);
  ctx.fillStyle = '#22262c'; ctx.fillRect(rx2 - 17, ry2 - 3, 34, 6);
  text(ctx, 'RWY 09', rx2, ry2 + 14, 11, INK, 'center', 800);
  text(ctx, 'TOWN', tx, ty - size * 0.085, 11, INK, 'center', 800);
  const [fx, fy] = toMap(-250, 2050);
  text(ctx, 'WIND FARM', fx, fy + 15, 10, INK, 'center', 800);
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(fx, fy, 4, 0, 7); ctx.fill();
  const [bx, by] = toMap(-900 + Math.sin(-350 * 0.00085) * 520 + Math.sin(-350 * 0.0021 + 1.7) * 190, -350);
  text(ctx, 'BRIDGE', bx, by - 13, 10, INK, 'center', 800);
  // Objective marker pulsing.
  if (s.objective) {
    const [ox, oy] = toMap(s.objective.x, s.objective.z);
    const pulse = 8 + Math.sin(s.time * 5) * 2.5;
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ox, oy, pulse, 0, 7); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(ox, oy, 3.4, 0, 7); ctx.fill();
  }
  // Aircraft arrow.
  const [ax, ay] = toMap(s.pos[0], s.pos[2]);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(s.yaw);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#c2261b'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N ↑', x + size - 24, y + 16, 14, INK, 'center', 800);
}

// One round gauge with a needle, for the cockpit panel.
function gauge(ctx, cx, cy, r, label, frac, valueText, color = GOLD) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7);
  ctx.fillStyle = '#10161f'; ctx.fill();
  ctx.strokeStyle = 'rgba(180,220,255,0.75)'; ctx.lineWidth = 2.4; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i >= 9 ? RED : DIM;
    ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7));
    ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
  ctx.strokeStyle = color; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * 6, cy - Math.sin(a) * 6);
  ctx.lineTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10));
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 4.4, 0, 7);
  ctx.fillStyle = INK; ctx.fill();
  text(ctx, label, cx, cy + r * 0.52, 12, DIM, 'center', 800);
  mono(ctx, valueText, cx, cy - r * 0.48, 15, INK);
}

// Cockpit frame: pillars, glareshield and a lit six-gauge panel.
export function drawCockpit(ctx, w, h, s) {
  const frame = '#1b212b', frameLit = '#2c3542';
  // Side pillars and top beam.
  for (const side of [0, 1]) {
    const x0 = side ? w : 0, dir = side ? -1 : 1;
    ctx.fillStyle = frame;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + dir * w * 0.115, 0);
    ctx.lineTo(x0 + dir * w * 0.045, h * 0.72);
    ctx.lineTo(x0, h * 0.78);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = frameLit; ctx.lineWidth = 3; ctx.stroke();
  }
  ctx.fillStyle = frame;
  ctx.fillRect(0, 0, w, h * 0.045);
  ctx.fillStyle = frameLit;
  ctx.fillRect(0, h * 0.045, w, 3);
  // Centre post.
  ctx.fillStyle = frame;
  ctx.fillRect(w / 2 - 5, 0, 10, h * 0.16);
  // Glareshield + panel.
  const panelY = h * 0.735;
  ctx.fillStyle = '#141a23';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, panelY + 26);
  ctx.quadraticCurveTo(w / 2, panelY - 34, w, panelY + 26);
  ctx.lineTo(w, h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,197,61,0.5)'; ctx.lineWidth = 2.4; ctx.stroke();
  // Warning lamps row.
  const lamps = [
    ['GEAR', s.gearDown ? GREEN : '#3a4554'],
    ['FLAP', s.flaps > 0 ? GOLD : '#3a4554'],
    ['STALL', s.stall ? RED : '#3a4554'],
    ['DROP', s.dropReady ? GREEN : '#3a4554'],
  ];
  lamps.forEach(([label, color], i) => {
    const x = w / 2 - 210 + i * 140;
    ctx.beginPath(); ctx.roundRect(x - 52, panelY + 8, 104, 30, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, label, x, panelY + 23, 16, color === '#3a4554' ? DIM : color, 'center', 800);
  });
  // Six-pack gauges.
  const gy = panelY + 108, r = Math.min(56, h * 0.078);
  const gx = (i) => w / 2 + (i - 2.5) * (r * 2 + 26);
  gauge(ctx, gx(0), gy, r, 'AIRSPEED KT', s.speedKt / 220, String(Math.round(s.speedKt)));
  // Attitude ball.
  ctx.save();
  ctx.beginPath(); ctx.arc(gx(1), gy, r, 0, 7); ctx.clip();
  ctx.translate(gx(1), gy);
  ctx.rotate(-s.roll);
  ctx.translate(0, s.pitch * r * 1.1);
  ctx.fillStyle = '#2f7fc4'; ctx.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5a33'; ctx.fillRect(-r * 1.6, 0, r * 3.2, r * 1.6);
  ctx.fillStyle = INK; ctx.fillRect(-r * 1.6, -1.4, r * 3.2, 2.8);
  ctx.restore();
  ctx.beginPath(); ctx.arc(gx(1), gy, r, 0, 7);
  ctx.strokeStyle = 'rgba(180,220,255,0.75)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(gx(1) - 30, gy); ctx.lineTo(gx(1) - 9, gy);
  ctx.lineTo(gx(1), gy + 7); ctx.lineTo(gx(1) + 9, gy); ctx.lineTo(gx(1) + 30, gy);
  ctx.stroke();
  text(ctx, 'ATTITUDE', gx(1), gy + r * 0.62, 12, DIM, 'center', 800);
  gauge(ctx, gx(2), gy, r, 'ALTITUDE FT', (s.altFt % 1000) / 1000, String(Math.round(s.altFt)));
  gauge(ctx, gx(3), gy, r, 'HEADING', (s.headingDeg % 360) / 360, `${String(Math.round(s.headingDeg) % 360).padStart(3, '0')}°`);
  gauge(ctx, gx(4), gy, r, 'VERT SPEED', 0.5 + s.vspeed / 3000, `${s.vspeed >= 0 ? '+' : ''}${Math.round(s.vspeed)}`);
  gauge(ctx, gx(5), gy, r, 'THROTTLE', s.throttle, `${Math.round(s.throttle * 100)}%`, GREEN);
  // Yoke hint at the bottom centre.
  ctx.strokeStyle = '#39424f'; ctx.lineWidth = 13;
  ctx.beginPath(); ctx.arc(w / 2, h + 38, 92, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
}

export function drawHud(ctx, w, h, s) {
  ctx.clearRect(0, 0, w, h);
  if (s.camera === 'cockpit' && s.mode !== 'title') drawCockpit(ctx, w, h, s);

  // Mission card top-left.
  panel(ctx, 18, 16, 366, 104, 14);
  text(ctx, s.missionName, 36, 42, 19, GOLD, 'left', 800);
  text(ctx, s.missionBrief, 36, 70, 14.5, INK, 'left', 600);
  const dots = s.objectiveTotal > 0
    ? '●'.repeat(Math.min(s.objectiveDone, s.objectiveTotal)) +
      '○'.repeat(Math.max(0, s.objectiveTotal - s.objectiveDone))
    : '';
  text(ctx, `${dots}  ${s.objectiveLabel}`, 36, 97, 16, DIM, 'left', 700);

  // Score card top-right.
  panel(ctx, w - 300, 16, 282, 104, 14);
  text(ctx, 'SCORE', w - 282, 40, 14, DIM, 'left', 800);
  mono(ctx, String(s.score).padStart(6, '0'), w - 36, 44, 34, INK, 'right');
  text(ctx, s.combo > 1 ? `COMBO ×${s.combo}` : 'COMBO ×1', w - 282, 78, 17,
    s.combo > 1 ? GOLD : DIM, 'left', 800);
  const mm = String(Math.floor(s.elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(s.elapsed % 60)).padStart(2, '0');
  mono(ctx, `${mm}:${ss}`, w - 36, 80, 24, INK, 'right');
  text(ctx, 'PATROL TIME', w - 36, 102, 11, DIM, 'right', 700);

  compass(ctx, w / 2, 14, s.headingDeg);

  // Tapes.
  const tapeY = h * 0.30, tapeH = h * 0.42;
  tape(ctx, 22, tapeY, 104, tapeH, s.speedKt, 20, 'KT', 'AIRSPEED', s.stall ? RED : GREEN);
  tape(ctx, w - 126, tapeY, 104, tapeH, s.altFt, 200, 'FT', 'ALTITUDE', '#6ec3ff');
  // Vertical speed readout under the altitude tape.
  panel(ctx, w - 126, tapeY + tapeH + 14, 104, 42, 10);
  mono(ctx, `${s.vspeed >= 0 ? '▲ +' : '▼ '}${Math.round(s.vspeed)}`, w - 74, tapeY + tapeH + 35, 19,
    s.vspeed < -700 ? RED : INK);

  // Systems bottom-left (the cockpit panel carries its own gauges instead).
  if (s.camera !== 'cockpit') {
  const sysY = h - 148;
  panel(ctx, 18, sysY, 330, 130, 14);
  bar(ctx, 36, sysY + 28, 150, 'FUEL', s.fuel, s.fuel < 0.22 ? RED : GOLD, `${Math.round(s.fuel * 100)}%`);
  bar(ctx, 36, sysY + 62, 150, 'HULL', s.hull, s.hull < 0.35 ? RED : GREEN, `${Math.round(s.hull * 100)}%`);
  bar(ctx, 36, sysY + 96, 150, 'THR', s.throttle, '#6ec3ff', `${Math.round(s.throttle * 100)}%`);

  // Minimap bottom-right.
  const mapSize = Math.min(196, h * 0.28);
  minimap(ctx, w - mapSize - 18, h - mapSize - 18, mapSize, s);

  // Gear / flaps / stall annunciators bottom-centre.
  const ann = [
    [`GEAR ${s.gearDown ? 'DOWN' : 'UP'}`, s.gearDown ? GREEN : DIM],
    [`FLAPS ${s.flaps === 0 ? 'UP' : s.flaps === 1 ? '1' : 'FULL'}`, s.flaps > 0 ? GOLD : DIM],
    [s.stall ? '⚠ STALL' : 'STALL OK', s.stall ? RED : DIM],
    [s.dropReady ? 'DROP READY · SPACE' : 'CARGO —', s.dropReady ? GREEN : DIM],
  ];
  const totalW = ann.length * 168;
  ann.forEach(([label, color], i) => {
    const x = w / 2 - totalW / 2 + i * 168;
    panel(ctx, x, h - 62, 158, 44, 10);
    text(ctx, label, x + 79, h - 40, 16, color, 'center', 800);
  });
  }

  // Flight-path marker and objective direction arrow.
  if (s.mode === 'flying' && s.camera !== 'cockpit') {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 17, 0, 7); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w / 2 - 34, h / 2); ctx.lineTo(w / 2 - 20, h / 2);
    ctx.moveTo(w / 2 + 20, h / 2); ctx.lineTo(w / 2 + 34, h / 2);
    ctx.moveTo(w / 2, h / 2 - 30); ctx.lineTo(w / 2, h / 2 - 20);
    ctx.stroke();
  }
  if (s.objective && s.mode === 'flying') {
    const rel = s.objectiveBearing; // radians relative to nose
    const ax = w / 2 + Math.sin(rel) * 150;
    const ay = h * 0.205 - Math.cos(rel) * 6;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(10, 9); ctx.lineTo(0, 3); ctx.lineTo(-10, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    mono(ctx, `${Math.round(s.objectiveDist)} m`, ax, ay + 26, 16, GOLD);
  }

  // Toast message.
  if (s.toast && s.toastT > 0) {
    const alpha = Math.min(1, s.toastT);
    ctx.globalAlpha = alpha;
    const toastY = s.camera === 'cockpit' ? h * 0.60 : h - 142;
    panel(ctx, w / 2 - 262, toastY, 604, 54, 14);
    text(ctx, s.toast, w / 2 + 40, toastY + 27, 23, GOLD, 'center', 800);
    ctx.globalAlpha = 1;
  }
  // Controls hint, small, above the annunciators.
  if (s.mode === 'flying' && s.elapsed < 26) {
    text(ctx, 'W/S pitch · A/D bank · Shift/Ctrl throttle · C camera · G gear · F flaps · Space drop · P pause · H help',
      w / 2, h - 84, 15, 'rgba(240,248,255,0.85)', 'center', 600);
  }
}

export function drawTitle(ctx, w, h, s) {
  // Translucent veil so the live 3D coast stays the hero behind the title.
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(10,16,34,0.42)');
  grad.addColorStop(0.55, 'rgba(10,16,34,0.05)');
  grad.addColorStop(1, 'rgba(10,16,34,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 18;
  ctx.font = '900 104px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('SIROCCO', w / 2, h * 0.205);
  ctx.font = '800 31px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = GOLD;
  ctx.fillText('C A N Y O N   &   C O A S T   P A T R O L', w / 2, h * 0.205 + 62);
  ctx.shadowBlur = 0;
  text(ctx, 'Five golden-hour missions: coastal rings · canyon slalom · supply drop · photo pass · precision landing',
    w / 2, h * 0.205 + 104, 19, INK, 'center', 600);
  // Start button.
  const bw = 430, bh = 72, bx = w / 2 - bw / 2, by = h * 0.70;
  const pulse = 0.5 + Math.sin(s.time * 3.2) * 0.5;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 18);
  ctx.fillStyle = `rgba(194,38,27,${0.88 + pulse * 0.12})`;
  ctx.fill();
  ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 2.6; ctx.stroke();
  text(ctx, '▶  START PATROL', w / 2, by + bh / 2 - 8, 30, '#ffffff', 'center', 900);
  text(ctx, 'or press Enter', w / 2, by + bh / 2 + 20, 15, 'rgba(255,255,255,0.85)', 'center', 600);
  panel(ctx, w / 2 - 470, h * 0.70 + 96, 940, 58, 14);
  text(ctx, 'W/S or ↑/↓ pitch · A/D or ←/→ bank · Shift/Ctrl or mouse wheel throttle · drag mouse to steer',
    w / 2, h * 0.70 + 116, 17, INK, 'center', 700);
  text(ctx, 'C camera (chase / cockpit / orbit) · G gear · F flaps · Space drop · P pause · H help · M mute · R restart',
    w / 2, h * 0.70 + 140, 17, DIM, 'center', 600);
}

export function drawOverlay(ctx, w, h, title, lines, footer) {
  ctx.fillStyle = 'rgba(6,12,24,0.66)';
  ctx.fillRect(0, 0, w, h);
  const bw = Math.min(820, w * 0.86), bh = 150 + lines.length * 36;
  const bx = w / 2 - bw / 2, by = h / 2 - bh / 2;
  panel(ctx, bx, by, bw, bh, 20);
  text(ctx, title, w / 2, by + 52, 40, GOLD, 'center', 900);
  lines.forEach((line, i) => text(ctx, line, w / 2, by + 108 + i * 36, 20, INK, 'center', 600));
  if (footer) text(ctx, footer, w / 2, by + bh - 34, 17, DIM, 'center', 700);
}
