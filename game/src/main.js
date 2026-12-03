// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer paints
// what is there. The game moves between title, countdown, racing, paused and
// finished screens.
//
// ?seed=N fixes the race. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, RACE_COUNTDOWN, RACE_FINISHED, RACE_RACING, RACE_TITLE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, world.state.track);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, { countdown: scene.countdown, snap: true });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastLapCount = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    world.reset(seed);
    lastLapCount = 0;
    accumulator = 0;
    world.startCountdown();
    screen = SCREEN_PLAY;
    announce('Lights out in 3, 2, 1. Go!');
  }

  function finishRace() {
    screen = SCREEN_OVER;
    world.state.resultsList = world.results();
    const bestLap = world.bestLapMs();
    if (bestLap > 0 && (best === 0 || bestLap < best)) {
      best = bestLap;
      saveBest(best);
    }
    audio.fanfare();
    announce(`Race complete. You finished P${world.playerPosition()} of 6.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER)) {
      startRace();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      audio.unlock();
      startRace();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY && world.state.race === RACE_RACING) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function step() {
    const state = world.state;
    if (state.race === RACE_TITLE) return;
    const events = world.step(STEP, input.drive(), false);
    if (events.beep >= 0) audio.beep(events.beep);
    if (events.go) audio.beep(0);
    if (events.wall) audio.thud();
    if (state.lapTimes.length > lastLapCount) {
      lastLapCount = state.lapTimes.length;
      if (state.race === RACE_RACING) audio.lap();
    }
    if (state.race === RACE_FINISHED && screen !== SCREEN_OVER) finishRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    const state = world.state;
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    world.decayEffects(1 / 60);
    const racing = state.race === RACE_RACING;
    audio.drive(
      Math.min(1, Math.abs(state.playerSpeed) / 430),
      state.playerDrifting,
      racing && screen === SCREEN_PLAY,
    );
    const countdown = state.race === RACE_COUNTDOWN
      ? (state.countdown > 2.6 ? 3 : state.countdown > 1.6 ? 2 : state.countdown > 0.6 ? 1 : 0)
      : -1;
    renderer.draw(state, screen, best, { countdown });
  }

  // Leaving the tab pauses a running race rather than letting cars drive unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY && world.state.race === RACE_RACING) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // Debug handle for play-testing: the live world and the current screen.
  window.__game = {
    world,
    get screen() {
      return screen;
    },
    get best() {
      return best;
    },
  };

  announce('Coral Coast GP. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
