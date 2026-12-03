// The race itself: the six cars, the countdown, the laps, the positions, the
// timer, and everything the cars leave behind (skid marks, sparks, dust). No DOM
// here — the renderer reads this state and paints it.
import { CAR, DRIVERS, GAME, STEP } from './config.js';
import { buildTrack, pointAt } from './track.js';
import { createCar, progressOf, stepCar } from './physics.js';
import { driveAI, initAI } from './ai.js';

export const RACE_TITLE = 'title';
export const RACE_COUNTDOWN = 'countdown';
export const RACE_RACING = 'racing';
export const RACE_FINISHED = 'finished';

const COUNTDOWN_TOTAL = 3.6; // 3, 2, 1, then GO
const MAX_SKIDS = 700;
const MAX_SPARKS = 120;
const MAX_DUST = 90;

/** Grid slots: two columns, staggered, just past the start line. */
function gridSpot(track, index) {
  const row = Math.floor(index / 2);
  const col = index % 2;
  const s = 26 + row * 58;
  const p = pointAt(track, s);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  const side = col === 0 ? -26 : 26;
  return { x: p.x + nx * side, y: p.y + ny * side, angle: p.angle, s };
}

export function createWorld(random) {
  const track = buildTrack();
  const state = {
    track,
    cars: [],
    race: RACE_TITLE,
    countdown: 0,
    countdownBeep: 4,
    time: 0,
    /** Player lap times, seconds. */
    lapTimes: [],
    lapStart: 0,
    positions: [0, 1, 2, 3, 4, 5],
    skids: [],
    sparks: [],
    dust: [],
    /** Seconds since the player last crossed the line, for the lap flash. */
    lapFlash: 0,
    /** True while the player is drifting, for the skid sound. */
    playerDrifting: false,
    playerOffroad: false,
    playerSpeed: 0,
    seed: 0,
  };

  function reset(seed) {
    state.seed = seed;
    const rng = random;
    state.cars = DRIVERS.map((driver, index) => {
      const spot = gridSpot(track, index);
      const car = createCar(driver, spot.x, spot.y, spot.angle);
      car.s = spot.s;
      car.progress = progressOf(car, track);
      initAI(car, index, rng);
      return car;
    });
    state.race = RACE_TITLE;
    state.countdown = 0;
    state.countdownBeep = 4;
    state.time = 0;
    state.lapTimes = [];
    state.lapStart = 0;
    state.positions = [0, 1, 2, 3, 4, 5];
    state.skids = [];
    state.sparks = [];
    state.dust = [];
    state.lapFlash = 0;
    state.playerDrifting = false;
    state.playerOffroad = false;
    state.playerSpeed = 0;
  }

  function startCountdown() {
    state.race = RACE_COUNTDOWN;
    state.countdown = COUNTDOWN_TOTAL;
    state.countdownBeep = 4;
    state.time = 0;
    state.lapTimes = [];
    state.lapStart = 0;
  }

  /** The countdown number on screen: 3, 2, 1, 0 means GO. */
  function countdownNumber() {
    if (state.race !== RACE_COUNTDOWN) return -1;
    const left = state.countdown;
    if (left > 2.6) return 3;
    if (left > 1.6) return 2;
    if (left > 0.6) return 1;
    return 0;
  }

  function playerCar() {
    return state.cars[0];
  }

  function updatePositions() {
    const order = state.cars.map((car, i) => i);
    order.sort((a, b) => {
      const ca = state.cars[a];
      const cb = state.cars[b];
      // Finished cars rank by their finish time; the rest by race progress.
      if (ca.finished && cb.finished) return ca.finishTime - cb.finishTime;
      if (ca.finished) return -1;
      if (cb.finished) return 1;
      return cb.progress - ca.progress;
    });
    state.positions = order;
  }

  function playerPosition() {
    return state.positions.indexOf(0) + 1;
  }

  /** Distance from the player to the car directly ahead, in track units. */
  function gapAhead() {
    const pos = playerPosition();
    if (pos <= 1) return 0;
    const ahead = state.cars[state.positions[pos - 2]];
    return ahead.progress - playerCar().progress;
  }

  function addSkid(car) {
    const bx = Math.cos(car.angle);
    const by = Math.sin(car.angle);
    const nx = -by;
    const ny = bx;
    for (const side of [-1, 1]) {
      state.skids.push({
        x: car.x - bx * 12 + nx * side * 8,
        y: car.y - by * 12 + ny * side * 8,
        angle: car.angle,
        life: 5,
      });
    }
    if (state.skids.length > MAX_SKIDS) state.skids.splice(0, state.skids.length - MAX_SKIDS);
  }

  function addSparks(car, strength) {
    for (let i = 0; i < 10; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = 60 + Math.random() * 180;
      state.sparks.push({ x: car.x, y: car.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.4 });
    }
    if (state.sparks.length > MAX_SPARKS) state.sparks.splice(0, state.sparks.length - MAX_SPARKS);
  }

  function addDust(car) {
    state.dust.push({ x: car.x, y: car.y, life: 0.7, size: 6 + Math.random() * 8 });
    if (state.dust.length > MAX_DUST) state.dust.splice(0, state.dust.length - MAX_DUST);
  }

  function crossLine(car, raceTime) {
    car.lap += 1;
    if (car === playerCar()) {
      state.lapTimes.push(raceTime - state.lapStart);
      state.lapStart = raceTime;
      state.lapFlash = 1.6;
      if (car.lap > GAME.laps) {
        car.finished = true;
        car.finishTime = raceTime;
        finishRace();
      }
    } else if (car.lap > GAME.laps && !car.finished) {
      car.finished = true;
      // The AI crossed after the player: estimate from the gap at the flag.
      car.finishTime = raceTime + Math.max(0, (playerCar().progress - car.progress) / 240);
    }
  }

  function finishRace() {
    state.race = RACE_FINISHED;
    updatePositions();
    // Any AI still racing gets an estimated finish time from its gap.
    for (const car of state.cars) {
      if (car === playerCar() || car.finished) continue;
      car.finished = true;
      car.finishTime = state.time + Math.max(0, (playerCar().progress - car.progress) / 240);
    }
  }

  /**
   * One fixed step. `input` is { throttle, brake, steer } for the player (ignored
   * while the AI drives the player, e.g. screenshots). `autoPlayer` drives the
   * player with the AI instead of the input. Returns events for sound:
   * { beep: 0..3 | -1, go: bool, wall: bool, finish: bool }.
   */
  function step(dt, input, autoPlayer) {
    const events = { beep: -1, go: false, wall: false, finish: false };
    if (state.race === RACE_COUNTDOWN) {
      state.countdown -= dt;
      const n = countdownNumber();
      if (n < state.countdownBeep) {
        state.countdownBeep = n;
        events.beep = n;
      }
      if (state.countdown <= 0) {
        state.race = RACE_RACING;
        state.time = 0;
        state.lapStart = 0;
        events.go = true;
      }
      return events;
    }
    if (state.race !== RACE_RACING) return events;

    state.time += dt;
    if (state.lapFlash > 0) state.lapFlash -= dt;
    const player = playerCar();
    const playerProgress = player.progress;

    for (let i = 0; i < state.cars.length; i += 1) {
      const car = state.cars[i];
      if (car.finished) continue;
      const prevS = car.s;
      const prevProgress = car.progress;
      let drive;
      if (i === 0 && !autoPlayer) drive = input;
      else drive = driveAI(car, track, state.cars, i === 0 ? null : playerProgress, dt);
      const ev = stepCar(car, drive, dt, track);
      // Lap counting: the track distance wrapped past the start line.
      const ds = car.s - prevS;
      if (ds < -track.length / 2) crossLine(car, state.time);
      else if (ds > track.length / 2) {
        car.lap = Math.max(1, car.lap - 1); // crossed backwards
        if (car === player) {
          state.lapTimes.pop();
          state.lapStart = state.time;
        }
      }
      car.progress = progressOf(car, track);
      if (car.progress < prevProgress - track.length / 2) car.progress = prevProgress; // safety
      if (ev.wall > 0) {
        addSparks(car, ev.wall);
        if (car === player) events.wall = true;
      }
      if (ev.drift) addSkid(car);
      if (car.offroad && Math.abs(car.speed) > 60 && Math.random() < 0.35) addDust(car);
    }

    state.playerDrifting = player.drifting;
    state.playerOffroad = player.offroad;
    state.playerSpeed = Math.abs(player.speed);
    updatePositions();

    // A finished player ends the race at the flag; the rest keep their gaps.
    if (state.race === RACE_FINISHED) events.finish = true;
    return events;
  }

  /** Fade the skid marks, sparks and dust. Called every rendered frame. */
  function decayEffects(dt) {
    for (const s of state.skids) s.life -= dt * 0.12;
    for (const s of state.sparks) {
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 1 - 3 * dt;
      s.vy *= 1 - 3 * dt;
    }
    for (const d of state.dust) {
      d.life -= dt;
      d.size += 14 * dt;
    }
    state.skids = state.skids.filter((s) => s.life > 0);
    state.sparks = state.sparks.filter((s) => s.life > 0);
    state.dust = state.dust.filter((d) => d.life > 0);
  }

  /** Final classification: [{ driver, time, gap }] in finishing order. */
  function results() {
    const order = [...state.positions];
    const leader = state.cars[order[0]];
    return order.map((index) => {
      const car = state.cars[index];
      return {
        driver: car.driver,
        time: car.finishTime,
        gap: car.finishTime - leader.finishTime,
        laps: car.lapTimes.length,
        lapTimes: car.lapTimes,
      };
    });
  }

  function bestLapMs() {
    if (state.lapTimes.length === 0) return 0;
    return Math.min(...state.lapTimes) * 1000;
  }

  reset(1);
  return {
    state, reset, startCountdown, countdownNumber, step, decayEffects,
    playerCar, playerPosition, gapAhead, results, bestLapMs, updatePositions,
  };
}
