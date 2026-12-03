// Drawing only: the world state and the current screen in, pixels out. The camera
// follows the player across the 2600x1700 world; the HUD is screen space, kept off
// the road. Scenery (grass, bay, palms, stands) is painted once to an offscreen
// canvas at boot, so a frame only draws the track, the cars and the effects.
import { BAY, CAR, DRIVERS, FIELD, FONT, GAME, PALETTE, TRACK_HALF, TRACK_WIDTH, WORLD } from './config.js';
import { pointAt } from './track.js';
import { createRandom } from './random.js';
import { RACE_COUNTDOWN, RACE_FINISHED, RACE_RACING, RACE_TITLE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fmtTime(seconds) {
  if (!seconds || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function fmtGap(seconds) {
  if (seconds <= 0.0005) return '';
  return `+${seconds.toFixed(3)}s`;
}

export function createRenderer(canvas, track) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: 0, y: 0 };
  const rng = createRandom(20261202);

  // ---- static scenery, painted once ---------------------------------------
  const scenery = document.createElement('canvas');
  scenery.width = WORLD.width;
  scenery.height = WORLD.height;
  const sctx = scenery.getContext('2d');

  function paintScenery() {
    // Grass.
    sctx.fillStyle = PALETTE.grass;
    sctx.fillRect(0, 0, WORLD.width, WORLD.height);
    for (let i = 0; i < 420; i += 1) {
      const x = rng() * WORLD.width;
      const y = rng() * WORLD.height;
      const r = 12 + rng() * 42;
      sctx.fillStyle = rng() < 0.5 ? PALETTE.grassDark : '#5cb85e';
      sctx.globalAlpha = 0.16;
      sctx.beginPath();
      sctx.ellipse(x, y, r, r * 0.6, rng() * Math.PI, 0, Math.PI * 2);
      sctx.fill();
    }
    sctx.globalAlpha = 1;
    // Sand rim, then the bay.
    sctx.fillStyle = PALETTE.sand;
    sctx.beginPath();
    sctx.ellipse(BAY.x, BAY.y, BAY.rx + BAY.sand, BAY.ry + BAY.sand, 0, 0, Math.PI * 2);
    sctx.fill();
    sctx.fillStyle = PALETTE.water;
    sctx.beginPath();
    sctx.ellipse(BAY.x, BAY.y, BAY.rx, BAY.ry, 0, 0, Math.PI * 2);
    sctx.fill();
    // Deeper water and wave lines.
    sctx.fillStyle = PALETTE.waterDeep;
    sctx.globalAlpha = 0.5;
    sctx.beginPath();
    sctx.ellipse(BAY.x - 60, BAY.y - 20, BAY.rx * 0.72, BAY.ry * 0.62, 0, 0, Math.PI * 2);
    sctx.fill();
    sctx.globalAlpha = 1;
    sctx.strokeStyle = 'rgba(255,255,255,0.35)';
    sctx.lineWidth = 3;
    for (let i = 0; i < 9; i += 1) {
      const wx = BAY.x - BAY.rx * 0.7 + rng() * BAY.rx * 1.4;
      const wy = BAY.y - BAY.ry * 0.7 + rng() * BAY.ry * 1.4;
      const dx = (wx - BAY.x) / BAY.rx;
      const dy = (wy - BAY.y) / BAY.ry;
      if (dx * dx + dy * dy > 0.8) continue;
      sctx.beginPath();
      sctx.arc(wx, wy, 10 + rng() * 22, rng() * Math.PI, rng() * Math.PI + 1.6);
      sctx.stroke();
    }
    // Palm trees: scattered, never on the track, the sand or the water.
    const palms = [];
    let tries = 0;
    while (palms.length < 46 && tries < 900) {
      tries += 1;
      const x = 60 + rng() * (WORLD.width - 120);
      const y = 60 + rng() * (WORLD.height - 120);
      const dx = (x - BAY.x) / (BAY.rx + 30);
      const dy = (y - BAY.y) / (BAY.ry + 30);
      if (dx * dx + dy * dy < 1) continue;
      let near = false;
      for (let i = 0; i < track.count; i += 6) {
        const p = track.pts[i];
        const ddx = x - p.x;
        const ddy = y - p.y;
        if (ddx * ddx + ddy * ddy < (TRACK_HALF + 46) * (TRACK_HALF + 46)) {
          near = true;
          break;
        }
      }
      if (near) continue;
      palms.push({ x, y, r: 0.8 + rng() * 0.5, lean: rng() * Math.PI * 2 });
    }
    for (const palm of palms) {
      const lx = Math.cos(palm.lean) * 10;
      const ly = Math.sin(palm.lean) * 10;
      sctx.strokeStyle = PALETTE.palmTrunk;
      sctx.lineWidth = 5;
      sctx.beginPath();
      sctx.moveTo(palm.x, palm.y);
      sctx.lineTo(palm.x + lx, palm.y + ly - 14);
      sctx.stroke();
      sctx.fillStyle = PALETTE.palmLeaf;
      for (let f = 0; f < 6; f += 1) {
        const a = (f / 6) * Math.PI * 2 + palm.lean;
        sctx.beginPath();
        sctx.ellipse(palm.x + lx + Math.cos(a) * 13, palm.y + ly - 14 + Math.sin(a) * 9, 15, 5, a, 0, Math.PI * 2);
        sctx.fill();
      }
      sctx.fillStyle = '#6b4a2f';
      sctx.beginPath();
      sctx.arc(palm.x + lx + 4, palm.y + ly - 10, 2.5, 0, Math.PI * 2);
      sctx.arc(palm.x + lx - 3, palm.y + ly - 8, 2.5, 0, Math.PI * 2);
      sctx.fill();
    }
    // Grandstand south of the start straight.
    sctx.fillStyle = PALETTE.stand;
    sctx.fillRect(620, 1568, 480, 66);
    sctx.fillStyle = PALETTE.standRoof;
    sctx.fillRect(600, 1552, 520, 18);
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 26; c += 1) {
        sctx.fillStyle = ['#ffd21f', '#ff5a1f', '#2f7bff', '#f4f6f8', '#22c55e'][(r * 26 + c) % 5];
        sctx.fillRect(634 + c * 18, 1580 + r * 16, 8, 8);
      }
    }
    // Tyre stacks guarding the outside of the sharp corners.
    for (let i = 0; i < track.count; i += 1) {
      const p = track.pts[i];
      if (Math.abs(p.curv) < 0.005 || i % 14 !== 0) continue;
      const side = p.curv > 0 ? -1 : 1; // outside of the corner
      const nx = -Math.sin(p.angle) * side;
      const ny = Math.cos(p.angle) * side;
      const tx = p.x + nx * (TRACK_HALF + 26);
      const ty = p.y + ny * (TRACK_HALF + 26);
      for (let k = 0; k < 3; k += 1) {
        sctx.fillStyle = PALETTE.tyre;
        sctx.beginPath();
        sctx.arc(tx + (k - 1) * 13, ty, 10, 0, Math.PI * 2);
        sctx.fill();
        sctx.strokeStyle = PALETTE.tyreMark;
        sctx.lineWidth = 2;
        sctx.beginPath();
        sctx.arc(tx + (k - 1) * 13, ty, 5, 0, Math.PI * 2);
        sctx.stroke();
      }
    }
  }
  paintScenery();

  // ---- precomputed track paths --------------------------------------------
  const path = new Path2D();
  track.pts.forEach((p, i) => {
    if (i === 0) path.moveTo(p.x, p.y);
    else path.lineTo(p.x, p.y);
  });
  path.closePath();

  // Edge lines: the same centreline pushed out to each side.
  function offsetPath(side) {
    const p2 = new Path2D();
    track.pts.forEach((pt, i) => {
      const nx = -Math.sin(pt.angle) * side;
      const ny = Math.cos(pt.angle) * side;
      const x = pt.x + nx * (TRACK_HALF - 5);
      const y = pt.y + ny * (TRACK_HALF - 5);
      if (i === 0) p2.moveTo(x, y);
      else p2.lineTo(x, y);
    });
    p2.closePath();
    return p2;
  }
  const edgeLeft = offsetPath(-1);
  const edgeRight = offsetPath(1);

  // Bridge rails: gold lines along the track edges, only where the road crosses water.
  function waterRailPath(side) {
    const p2 = new Path2D();
    let pen = false;
    track.pts.forEach((pt) => {
      if (!pt.overWater) {
        pen = false;
        return;
      }
      const nx = -Math.sin(pt.angle) * side;
      const ny = Math.cos(pt.angle) * side;
      const x = pt.x + nx * (TRACK_HALF + 9);
      const y = pt.y + ny * (TRACK_HALF + 9);
      if (!pen) {
        p2.moveTo(x, y);
        pen = true;
      } else p2.lineTo(x, y);
    });
    return p2;
  }
  const railLeft = waterRailPath(-1);
  const railRight = waterRailPath(1);

  // Kerb blocks on the sharp corners, alternating red and white.
  const kerbs = [];
  for (let i = 0; i < track.count; i += 2) {
    const p = track.pts[i];
    if (Math.abs(p.curv) < 0.0038) continue;
    for (const side of [-1, 1]) {
      const nx = -Math.sin(p.angle) * side;
      const ny = Math.cos(p.angle) * side;
      kerbs.push({
        x: p.x + nx * (TRACK_HALF - 3),
        y: p.y + ny * (TRACK_HALF - 3),
        angle: p.angle,
        red: (Math.floor(i / 2) + (side > 0 ? 1 : 0)) % 2 === 0,
      });
    }
  }

  // Minimap geometry.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of track.pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const MAP = { x: FIELD.width - 252, y: 16, w: 236, h: 142 };
  const mapScale = Math.min((MAP.w - 16) / (maxX - minX), (MAP.h - 16) / (maxY - minY));
  const mapOX = MAP.x + 8 + ((MAP.w - 16) - (maxX - minX) * mapScale) / 2;
  const mapOY = MAP.y + 8 + ((MAP.h - 16) - (maxY - minY) * mapScale) / 2;
  const mapPt = (x, y) => [mapOX + (x - minX) * mapScale, mapOY + (y - minY) * mapScale];

  // ---- helpers -------------------------------------------------------------
  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || 400}-${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || 400} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function panel(x, y, w, h) {
    context.fillStyle = PALETTE.panel;
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.beginPath();
    context.roundRect(x, y, w, h, 12);
    context.fill();
    context.stroke();
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view.x = (canvas.width - FIELD.width * view.scale) / 2;
    view.y = (canvas.height - FIELD.height * view.scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  // ---- world ---------------------------------------------------------------
  function drawTrack() {
    // Shoulder, asphalt, inner sheen.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = '#2b2e37';
    context.lineWidth = TRACK_HALF * 2 + 12;
    context.stroke(path);
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK_HALF * 2;
    context.stroke(path);
    context.strokeStyle = PALETTE.asphaltInner;
    context.lineWidth = TRACK_HALF * 2 - 18;
    context.stroke(path);
    // Bridge deck over the bay: a wider boardwalk under the asphalt, with rails.
    context.save();
    context.beginPath();
    for (let i = 0; i < track.count; i += 1) {
      const p = track.pts[i];
      if (!p.overWater) continue;
      // Draw the deck as short strokes along the water run.
      context.strokeStyle = PALETTE.bridgeDeck;
      context.lineWidth = TRACK_HALF * 2 + 18;
      context.beginPath();
      context.moveTo(p.x, p.y);
      const q = track.pts[(i + 1) % track.count];
      context.lineTo(q.x, q.y);
      context.stroke();
    }
    context.restore();
    // Re-lay asphalt over the deck strokes (they are wider than the road).
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK_HALF * 2;
    context.stroke(path);
    context.strokeStyle = PALETTE.asphaltInner;
    context.lineWidth = TRACK_HALF * 2 - 18;
    context.stroke(path);
    // Edge lines and centre dashes.
    context.strokeStyle = PALETTE.edgeLine;
    context.lineWidth = 3;
    context.stroke(edgeLeft);
    context.stroke(edgeRight);
    // Bridge rails over the bay.
    context.strokeStyle = PALETTE.bridgeRail;
    context.lineWidth = 4;
    context.stroke(railLeft);
    context.stroke(railRight);
    context.save();
    context.setLineDash([22, 26]);
    context.strokeStyle = PALETTE.centreLine;
    context.lineWidth = 3;
    context.stroke(path);
    context.restore();
    // Kerbs.
    for (const k of kerbs) {
      context.save();
      context.translate(k.x, k.y);
      context.rotate(k.angle);
      context.fillStyle = k.red ? PALETTE.kerbRed : PALETTE.kerbWhite;
      context.fillRect(-8, -7, 16, 14);
      context.restore();
    }
    // Start/finish chequers.
    const p0 = pointAt(track, 0);
    context.save();
    context.translate(p0.x, p0.y);
    context.rotate(p0.angle);
    const cell = 15;
    for (let r = 0; r < 2; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        context.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f2e8';
        context.fillRect(-cell, -TRACK_HALF + c * (TRACK_WIDTH / 8), cell * 2, TRACK_WIDTH / 8);
      }
    }
    context.restore();
    // Track name painted on the straight after the line, clear of the grid.
    const pName = pointAt(track, 480);
    context.save();
    context.translate(pName.x, pName.y);
    context.rotate(pName.angle);
    context.font = `700 44px ${FONT}`;
    context.fillStyle = 'rgba(255,255,255,0.55)';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('CORAL COAST', 0, 0);
    context.restore();
  }

  function drawSkids(state) {
    context.strokeStyle = 'rgba(20, 20, 24, 0.5)';
    context.lineWidth = 5;
    context.lineCap = 'round';
    for (const s of state.skids) {
      context.globalAlpha = Math.min(0.55, s.life * 0.14);
      context.beginPath();
      context.moveTo(s.x - Math.cos(s.angle) * 8, s.y - Math.sin(s.angle) * 8);
      context.lineTo(s.x + Math.cos(s.angle) * 8, s.y + Math.sin(s.angle) * 8);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  function drawDust(state) {
    for (const d of state.dust) {
      context.globalAlpha = Math.max(0, d.life) * 0.4;
      context.fillStyle = '#d9c9a0';
      context.beginPath();
      context.arc(d.x, d.y, d.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawCar(car, isPlayer) {
    context.save();
    // Soft shadow.
    context.fillStyle = 'rgba(0,0,0,0.30)';
    context.beginPath();
    context.ellipse(car.x + 3, car.y + 5, CAR.length * 0.55, CAR.width * 0.55, car.angle, 0, Math.PI * 2);
    context.fill();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    // Wheels.
    context.fillStyle = '#14161a';
    context.fillRect(8, -12, 9, 5);
    context.fillRect(8, 7, 9, 5);
    context.fillRect(-15, -12, 9, 5);
    context.fillRect(-15, 7, 9, 5);
    // Body: a tapered nose, a spoiler at the back, the driver's number on top.
    context.fillStyle = car.driver.colour;
    context.beginPath();
    context.moveTo(18, -7);
    context.lineTo(10, -10);
    context.lineTo(-14, -10);
    context.lineTo(-18, -7);
    context.lineTo(-18, 7);
    context.lineTo(-14, 10);
    context.lineTo(10, 10);
    context.lineTo(18, 7);
    context.closePath();
    context.fill();
    // Nose stripe and cockpit.
    context.fillStyle = car.driver.accent;
    context.fillRect(10, -3, 7, 6);
    context.fillStyle = '#20242e';
    context.beginPath();
    context.roundRect(-6, -7, 13, 14, 4);
    context.fill();
    context.fillStyle = '#9fd8ff';
    context.beginPath();
    context.roundRect(4, -6, 5, 12, 2);
    context.fill();
    // Spoiler.
    context.fillStyle = car.driver.accent;
    context.fillRect(-19, -12, 4, 24);
    if (isPlayer) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = 2;
      context.beginPath();
      context.roundRect(-21, -13, 42, 26, 8);
      context.stroke();
    }
    context.restore();
    // The driver's number stays upright, so it reads from any direction.
    context.fillStyle = '#ffffff';
    context.font = `700 11px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(car.driver.number), car.x, car.y + 0.5);
    if (isPlayer) {
      // A marker above the player's car, so it is findable at a glance.
      context.save();
      context.translate(car.x, car.y - 30 + Math.sin(performance.now() / 280) * 2);
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.moveTo(0, 8);
      context.lineTo(-7, -4);
      context.lineTo(7, -4);
      context.closePath();
      context.fill();
      context.restore();
    }
  }

  function drawSparks(state) {
    context.save();
    context.globalCompositeOperation = 'lighter';
    for (const s of state.sparks) {
      context.globalAlpha = Math.max(0, s.life) * 2.2;
      context.strokeStyle = '#ffcf3f';
      context.lineWidth = 2.5;
      context.beginPath();
      context.moveTo(s.x, s.y);
      context.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03);
      context.stroke();
    }
    context.restore();
  }

  function drawGantry() {
    const p0 = pointAt(track, 0);
    const nx = -Math.sin(p0.angle);
    const ny = Math.cos(p0.angle);
    context.fillStyle = '#22252c';
    context.fillRect(p0.x + nx * (TRACK_HALF + 8) - 4, p0.y + ny * (TRACK_HALF + 8) - 4, 8, 8);
    context.fillRect(p0.x - nx * (TRACK_HALF + 8) - 4, p0.y - ny * (TRACK_HALF + 8) - 4, 8, 8);
    context.save();
    context.translate(p0.x, p0.y);
    context.rotate(p0.angle);
    context.fillStyle = 'rgba(10, 18, 28, 0.9)';
    context.fillRect(-8, -TRACK_HALF - 6, 16, TRACK_WIDTH + 12);
    context.fillStyle = PALETTE.gold;
    context.font = `700 13px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.save();
    context.rotate(Math.PI / 2);
    context.fillText('CORAL COAST GP', 0, 0);
    context.restore();
    context.restore();
  }

  // ---- HUD ------------------------------------------------------------------
  function drawHud(state, screen, bestLap) {
    const player = state.cars[0];
    const lap = Math.min(player.lap, GAME.laps);
    // Top-left: lap, time, best.
    panel(16, 16, 250, 108);
    text(`LAP ${lap}/${GAME.laps}`, 32, 52, 30, PALETTE.text, 'left', 800);
    text(`TIME  ${fmtTime(state.time)}`, 32, 82, 19, PALETTE.muted, 'left', 600);
    text(`BEST  ${fmtTime(bestLap / 1000)}`, 32, 106, 19, PALETTE.muted, 'left', 600);
    if (state.lapFlash > 0 && screen === SCREEN_PLAY) {
      context.globalAlpha = Math.min(1, state.lapFlash);
      text(player.lap > GAME.laps ? 'FINISH!' : player.lap === GAME.laps ? 'FINAL LAP' : `LAP ${player.lap}`, FIELD.width / 2, 120, 44, PALETTE.gold, 'center', 800);
      context.globalAlpha = 1;
    }
    // Top-right: minimap.
    panel(MAP.x, MAP.y, MAP.w, MAP.h);
    context.strokeStyle = 'rgba(255,255,255,0.75)';
    context.lineWidth = 3;
    context.lineJoin = 'round';
    context.beginPath();
    track.pts.forEach((p, i) => {
      const [mx, my] = mapPt(p.x, p.y);
      if (i === 0) context.moveTo(mx, my);
      else context.lineTo(mx, my);
    });
    context.closePath();
    context.stroke();
    for (let i = 0; i < state.cars.length; i += 1) {
      const car = state.cars[i];
      const [mx, my] = mapPt(car.x, car.y);
      context.fillStyle = car.driver.colour;
      context.beginPath();
      context.arc(mx, my, i === 0 ? 5 : 4, 0, Math.PI * 2);
      context.fill();
      if (i === 0) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(mx, my, 7, 0, Math.PI * 2);
        context.stroke();
      }
    }
    // Bottom-left: speed.
    const kmh = Math.round(Math.abs(player.speed) * GAME.kmhPerUnit);
    text(String(kmh), 24, FIELD.height - 28, 64, PALETTE.text, 'left', 800);
    const speedWidth = context.measureText(String(kmh)).width;
    text('km/h', 24 + speedWidth + 10, FIELD.height - 28, 22, PALETTE.muted, 'left', 600);
    if (state.playerOffroad && state.race === RACE_RACING) {
      text('OFF TRACK', 24, FIELD.height - 92, 22, PALETTE.danger, 'left', 800);
    }
    // Bottom-right: position.
    const pos = state.positions.indexOf(0) + 1;
    text(`P${pos}`, FIELD.width - 24, FIELD.height - 28, 64, pos === 1 ? PALETTE.gold : PALETTE.text, 'right', 800);
    text(`/ ${GAME.cars}`, FIELD.width - 118, FIELD.height - 28, 22, PALETTE.muted, 'right', 600);
    const gap = gapAhead(state);
    if (pos > 1 && gap > 0) text(`GAP ${fmtGap(gap / 260)}`, FIELD.width - 24, FIELD.height - 92, 19, PALETTE.muted, 'right', 600);
    // Speed streaks at the screen edges when flat out.
    if (Math.abs(player.speed) > 330 && state.race === RACE_RACING) {
      context.strokeStyle = 'rgba(255,255,255,0.20)';
      context.lineWidth = 2;
      for (let i = 0; i < 8; i += 1) {
        const side = i % 2 === 0 ? 0 : FIELD.width;
        const y = Math.random() * FIELD.height;
        context.beginPath();
        context.moveTo(side, y);
        context.lineTo(side + (i % 2 === 0 ? 46 : -46), y + 8);
        context.stroke();
      }
    }
  }

  function gapAhead(state) {
    const pos = state.positions.indexOf(0) + 1;
    if (pos <= 1) return 0;
    const ahead = state.cars[state.positions[pos - 2]];
    return ahead.progress - state.cars[0].progress;
  }

  function drawCountdown(state) {
    const n = state.countdownNumber;
    panel(FIELD.width / 2 - 190, 150, 380, 220);
    text(GAME.trackName.toUpperCase(), FIELD.width / 2, 196, 20, PALETTE.muted, 'center', 700);
    // Three lights.
    for (let i = 0; i < 3; i += 1) {
      const lit = n === 0 ? true : n <= 3 - i;
      context.fillStyle = n === 0 ? '#2fbf4a' : lit ? '#ff3b30' : '#3a3f47';
      context.beginPath();
      context.arc(FIELD.width / 2 - 70 + i * 70, 250, 26, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.35)';
      context.lineWidth = 2;
      context.stroke();
    }
    text(n === 0 ? 'GO!' : String(n), FIELD.width / 2, 336, 56, n === 0 ? '#2fbf4a' : PALETTE.text, 'center', 800);
  }

  function drawTitle(state, bestLap) {
    context.fillStyle = 'rgba(6, 12, 20, 0.45)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    panel(FIELD.width / 2 - 330, 92, 660, 480);
    text('CORAL COAST GP', FIELD.width / 2, 178, 62, PALETTE.gold, 'center', 800);
    text('Coral Coast Circuit  ·  3 laps  ·  6 cars', FIELD.width / 2, 216, 22, PALETTE.text, 'center', 600);
    const lines = [
      'A seaside sprint: hairpin, S-curves, and the bridge',
      'over the bay. Beat five rivals to the flag.',
      '',
      '↑ / W  accelerate      ↓ / S  brake & reverse',
      '← → / A D  steer       P  pause      R  restart      M  mute',
      '',
      'Drift the hairpin — skid marks stay on the road.',
      'Off the asphalt you are slow; the wall is slower.',
    ];
    lines.forEach((line, i) => {
      text(line, FIELD.width / 2, 268 + i * 30, 20, line.startsWith('↑') || line.startsWith('←') ? PALETTE.text : PALETTE.muted, 'center', line.startsWith('↑') ? 700 : 500);
    });
    if (bestLap > 0) text(`Best lap  ${fmtTime(bestLap / 1000)}`, FIELD.width / 2, 516, 20, PALETTE.gold, 'center', 700);
    text('Press SPACE or click to start', FIELD.width / 2, 548, 24, PALETTE.gold, 'center', 800);
  }

  function drawPaused() {
    context.fillStyle = 'rgba(6, 12, 20, 0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    panel(FIELD.width / 2 - 240, FIELD.height / 2 - 110, 480, 220);
    text('PAUSED', FIELD.width / 2, FIELD.height / 2 - 22, 52, PALETTE.text, 'center', 800);
    text('Press P to resume · R to restart', FIELD.width / 2, FIELD.height / 2 + 26, 20, PALETTE.muted, 'center', 600);
    text('M mutes the sound', FIELD.width / 2, FIELD.height / 2 + 56, 20, PALETTE.muted, 'center', 600);
  }

  function drawResults(state, bestLap) {
    context.fillStyle = 'rgba(6, 12, 20, 0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const rows = state.resultsList;
    const h = 150 + rows.length * 44 + 96;
    panel(FIELD.width / 2 - 340, (FIELD.height - h) / 2, 680, h);
    const top = (FIELD.height - h) / 2;
    const pos = state.positions.indexOf(0) + 1;
    text(pos === 1 ? 'YOU WIN THE COAST!' : 'RACE COMPLETE', FIELD.width / 2, top + 62, 44, PALETTE.gold, 'center', 800);
    text(`You finished P${pos}  ·  ${fmtTime(state.time)}`, FIELD.width / 2, top + 96, 20, PALETTE.text, 'center', 600);
    const y0 = top + 140;
    rows.forEach((row, i) => {
      const y = y0 + i * 44;
      if (row.driver.name === 'YOU') {
        context.fillStyle = 'rgba(255, 210, 31, 0.16)';
        context.fillRect(FIELD.width / 2 - 300, y - 28, 600, 40);
      }
      context.fillStyle = row.driver.colour;
      context.beginPath();
      context.arc(FIELD.width / 2 - 272, y - 14, 10, 0, Math.PI * 2);
      context.fill();
      text(`${i + 1}`, FIELD.width / 2 - 308, y, 22, PALETTE.text, 'center', 800);
      text(`${row.driver.name}  #${row.driver.number}`, FIELD.width / 2 - 248, y, 22, row.driver.name === 'YOU' ? PALETTE.gold : PALETTE.text, 'left', 700);
      text(fmtTime(row.time), FIELD.width / 2 + 130, y, 22, PALETTE.text, 'right', 600);
      text(fmtGap(row.gap), FIELD.width / 2 + 300, y, 20, PALETTE.muted, 'right', 600);
    });
    if (bestLap > 0) text(`Your best lap  ${fmtTime(bestLap / 1000)}`, FIELD.width / 2, top + h - 58, 20, PALETTE.gold, 'center', 700);
    text('Press R or click to race again', FIELD.width / 2, top + h - 26, 20, PALETTE.text, 'center', 600);
  }

  /** Paint one frame. `screen` is one of SCREEN_*. `extra` carries countdown/results data. */
  function draw(state, screen, bestLap, extra) {
    // Camera: follow the player, eased, clamped to the world. A staged screenshot
    // snaps straight to the player instead of easing in from the corner.
    const player = state.cars[0];
    const tx = clamp(player.x - FIELD.width / 2, 0, WORLD.width - FIELD.width);
    const ty = clamp(player.y - FIELD.height / 2, 0, WORLD.height - FIELD.height);
    if (extra && extra.snap) {
      camera.x = tx;
      camera.y = ty;
    } else {
      camera.x += (tx - camera.x) * 0.14;
      camera.y += (ty - camera.y) * 0.14;
    }

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    // World space.
    context.save();
    context.translate(-camera.x, -camera.y);
    context.drawImage(scenery, 0, 0);
    drawTrack();
    drawSkids(state);
    drawDust(state);
    // Cars furthest back first is unnecessary top-down; player last so it is on top.
    for (let i = state.cars.length - 1; i >= 1; i -= 1) drawCar(state.cars[i], false);
    drawCar(state.cars[0], true);
    drawSparks(state);
    drawGantry();
    context.restore();

    // Screen space: HUD and panels.
    if (screen === SCREEN_TITLE) {
      drawHud(state, screen, bestLap);
      drawTitle(state, bestLap);
      return;
    }
    drawHud(state, screen, bestLap);
    if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawResults(state, bestLap);
    else if (extra && extra.countdown !== undefined && extra.countdown >= 0) drawCountdown({ countdownNumber: extra.countdown });
  }

  return { draw, camera };
}
