// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, the player's car driven by
// the same AI as the rivals, so the frame is what a real race looks like and the
// same seed always gives the same frame.
import { GAME, STEP } from './config.js';
import { RACE_COUNTDOWN, RACE_FINISHED, RACE_RACING } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** How far the play scene races before the photo is taken. */
const PLAY_SECONDS = 17;
/** The end scene races until the flag, or this long, whichever comes first. */
const END_LIMIT_SECONDS = 240;

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and
 * return the screen to draw over it and the countdown number to show.
 */
export function stageShot(name, world) {
  world.reset(1);
  if (name !== 'play' && name !== 'end') {
    // Starting grid, lights about to go: hold the countdown on 3.
    world.startCountdown();
    world.state.countdown = 3.4;
    world.state.countdownBeep = 3;
    return { screen: SCREEN_PLAY, countdown: 3, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  world.startCountdown();
  let finished = false;
  for (let index = 0; index < limit / STEP; index += 1) {
    const events = world.step(STEP, { throttle: 0, brake: 0, steer: 0 }, true);
    if (world.state.race === RACE_FINISHED) {
      finished = true;
      break;
    }
  }
  if (name === 'end' && !finished) {
    // The autopilot did not reach the flag in time: force the flag so the scene is
    // still a results screen, with the field as it stands.
    world.state.race = RACE_FINISHED;
    world.state.resultsList = world.results();
    return { screen: SCREEN_OVER, countdown: -1, best: world.bestLapMs() };
  }
  if (name === 'end') {
    world.state.resultsList = world.results();
    return { screen: SCREEN_OVER, countdown: -1, best: world.bestLapMs() };
  }
  return { screen: SCREEN_PLAY, countdown: -1, best: world.bestLapMs() };
}
