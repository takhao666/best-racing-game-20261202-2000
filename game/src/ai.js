// The AI drivers: follow the racing line, brake for corners, and rubber-band gently
// so the field stays close for a whole race. Each driver has a lateral offset (their
// own line through a corner) and a skill factor; the same function also drives the
// player's car for the screenshots and the self-test.
import { CAR } from './config.js';
import { curvatureAhead, pointAt, wrapS } from './track.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(target, current) {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Drive `car` toward `targetSpeed` (world units per second) along the track.
 * `cars` is the whole field, for a little traffic awareness; `playerProgress` is the
 * player's race progress, for rubber-banding (null disables it).
 */
export function driveAI(car, track, cars, playerProgress, dt) {
  const speed = Math.abs(car.speed);
  // Look further ahead the faster the car goes.
  const lookahead = 55 + speed * 0.42;
  const aim = pointAt(track, car.s + lookahead);
  // Each driver's own line: a fixed offset, flipped through the S-curves.
  const offset = car.aiOffset + Math.sin((car.s + car.aiPhase) * 0.004) * 14;
  const nx = -Math.sin(aim.angle);
  const ny = Math.cos(aim.angle);
  const tx = aim.x + nx * offset;
  const ty = aim.y + ny * offset;

  // Don't run into the car ahead: aim a touch to the side and lift off.
  let lift = 0;
  for (let i = 0; i < cars.length; i += 1) {
    const other = cars[i];
    if (other === car || other.finished) continue;
    const gap = other.progress - car.progress;
    if (gap > 0 && gap < 70) {
      const side = other.lateral >= car.lateral ? -1 : 1;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 64) {
        // Steer around them.
        const ox = -Math.sin(car.angle) * side * 26;
        const oy = Math.cos(car.angle) * side * 26;
        // Re-aim the target point around the car ahead.
        // (tx/ty are consts above in spirit; recompute locally.)
        return driveToward(car, track, tx + ox, ty + oy, speed, lift + 0.35, playerProgress);
      }
    }
  }
  return driveToward(car, track, tx, ty, speed, lift, playerProgress);
}

function driveToward(car, track, tx, ty, speed, lift, playerProgress) {
  // Corner speed: how sharp is the road ahead, and how fast can it be taken?
  const bend = Math.abs(curvatureAhead(track, car.s, 150));
  let cornerSpeed = CAR.maxSpeed;
  if (bend > 0.55) cornerSpeed = 175;
  else if (bend > 0.3) cornerSpeed = 235;
  else if (bend > 0.14) cornerSpeed = 310;
  else if (bend > 0.06) cornerSpeed = 375;

  // Rubber-banding: a car far behind the player runs a little quicker, a car far
  // ahead a little slower, so the race never spreads out into a procession.
  let target = cornerSpeed * car.driver.skill;
  if (playerProgress !== null && playerProgress !== undefined) {
    const gap = playerProgress - car.progress;
    const band = clamp(gap / 900, -0.09, 0.13);
    target *= 1 + band;
  }
  target = Math.min(target, CAR.maxSpeed);

  const desired = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDiff(desired, car.angle) * 2.4, -1, 1);
  const throttle = speed < target * (1 - lift) ? 1 : 0;
  const brake = speed > target + 25 ? 1 : 0;
  return { throttle, brake, steer };
}

/** Give a car its per-driver AI state at the start of a race. */
export function initAI(car, index, random) {
  car.aiOffset = (index % 2 === 0 ? -1 : 1) * (14 + index * 5);
  car.aiPhase = random() * Math.PI * 2;
}
