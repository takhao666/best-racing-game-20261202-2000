// One car, one job: turn a driver's throttle/brake/steer into motion. The model is
// arcade, not simulation: a velocity vector that the nose drags around, so hard
// steering at speed makes the tail step out (drift), and grip bleeds the slide off.
// The same step drives the player and every AI car.
import { CAR, TRACK_HALF } from './config.js';
import { locate } from './track.js';

export function createCar(driver, x, y, angle) {
  return {
    driver,
    x, y, angle,
    vx: 0, vy: 0,
    /** Speed along the nose, signed. */
    speed: 0,
    /** Sideways speed; big values mean the car is drifting. */
    slip: 0,
    /** Track sample index, kept as a hint for the next locate(). */
    hint: 0,
    s: 0,
    lap: 1,
    lateral: 0,
    offroad: false,
    drifting: false,
    /** Progress used for positions: (lap - 1) * length + s. */
    progress: 0,
    finished: false,
    finishTime: 0,
    /** Last wall hit, for the spark cooldown. */
    wallCooldown: 0,
    /** Lap times in seconds, one per completed lap. */
    lapTimes: [],
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Advance one car one fixed step.
 * `drive` is { throttle: 0..1, brake: 0..1, steer: -1..1 }.
 * Returns events: { wall: impact speed, drift: boolean }.
 */
export function stepCar(car, drive, dt, track) {
  const events = { wall: 0, drift: false };
  const loc = locate(track, car.x, car.y, car.hint);
  car.hint = loc.index;
  car.s = loc.s;
  car.lateral = loc.lateral;
  car.offroad = Math.abs(loc.lateral) > TRACK_HALF - 8;

  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  // Split the velocity into along-the-nose and sideways parts.
  let along = car.vx * fx + car.vy * fy;
  let sideX = car.vx - fx * along;
  let sideY = car.vy - fy * along;

  // Engine and brakes work along the nose.
  const accel = car.offroad ? CAR.offroadAccel : CAR.accel;
  const top = car.offroad ? CAR.offroadMax : CAR.maxSpeed;
  if (drive.throttle > 0) {
    along += accel * drive.throttle * dt;
    if (along > top) along = top;
  }
  if (drive.brake > 0) {
    if (along > 5) along -= CAR.brake * drive.brake * dt;
    else along -= CAR.reverseAccel * drive.brake * dt; // reversing
    if (along < -CAR.maxReverse) along = -CAR.maxReverse;
  }
  // Drag and rolling resistance.
  along -= along * 0.22 * dt;
  if (drive.throttle <= 0 && drive.brake <= 0) along -= along * 0.55 * dt;
  if (Math.abs(along) < 2 && drive.throttle <= 0 && drive.brake <= 0) along = 0;

  // Steering: the nose turns faster the more speed it has, up to full lock. Even
  // at parking speed the wheel still bites, so a car pinned to the wall can steer off it.
  const speedFactor = clamp(Math.abs(along) / 160, 0.3, 1);
  const steerAuthority = 0.35 + 0.65 * (1 - clamp(Math.abs(along) / CAR.maxSpeed, 0, 1) * 0.55);
  car.angle += drive.steer * CAR.turnRate * steerAuthority * speedFactor * dt * (along >= 0 ? 1 : -1);

  // Grip pulls the velocity back behind the nose; a hard steer at speed leaves a
  // slide behind, which is the drift. Off the road there is less grip everywhere.
  const hardSteer = Math.abs(drive.steer) > 0.75 && Math.abs(along) > 220;
  const grip = car.offroad ? CAR.gripOffroad : hardSteer ? CAR.gripDrift : CAR.gripRoad;
  const decay = Math.exp(-grip * dt);
  sideX *= decay;
  sideY *= decay;

  // Rebuild the velocity from the new nose direction.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  car.vx = nfx * along + sideX;
  car.vy = nfy * along + sideY;
  car.speed = along;
  car.slip = Math.hypot(sideX, sideY);
  car.drifting = car.slip > CAR.driftSlip && Math.abs(along) > 120;
  if (car.drifting) events.drift = true;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // The wall: the track's edge plus a car's half-width of grace. Hit it, lose speed,
  // slide back onto the asphalt and throw sparks.
  const loc2 = locate(track, car.x, car.y, car.hint);
  car.hint = loc2.index;
  const wallAt = TRACK_HALF + 12;
  if (Math.abs(loc2.lateral) > wallAt) {
    const p = loc2.point;
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const over = Math.abs(loc2.lateral) - wallAt;
    const sign = loc2.lateral > 0 ? 1 : -1;
    car.x -= nx * sign * over;
    car.y -= ny * sign * over;
    // Kill the outward part of the velocity and scrub speed.
    const outward = car.vx * nx * sign + car.vy * ny * sign;
    if (outward > 0) {
      car.vx -= nx * sign * outward * 1.4;
      car.vy -= ny * sign * outward * 1.4;
    }
    const impact = Math.abs(along);
    // Scraping the wall scrubs speed gently; the big loss is the impact itself.
    // (A hard per-step cut would grind a pinned car to a standstill it cannot steer out of.)
    car.vx *= 0.97;
    car.vy *= 0.97;
    if (car.wallCooldown <= 0 && impact > 60) {
      events.wall = impact;
      car.wallCooldown = 0.35;
    }
  }
  if (car.wallCooldown > 0) car.wallCooldown -= dt;
  return events;
}

/** Progress along the race, for positions: completed laps plus distance this lap. */
export function progressOf(car, track) {
  return (car.lap - 1) * track.length + car.s;
}
