// FARLIGHT SURVEY — boot and the one loop: input is read every frame, the
// world advances in fixed 1/60 s steps (several in a slow frame, none in a
// fast one), and the renderer paints what is there. The game moves between
// four screens: title, play, paused and over.
//
// ?seed=N fixes the star system. ?shot=start|scan|discovery|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createWorld, EVENT_DISCOVERY, EVENT_HIT, EVENT_OVER, EVENT_REFUEL, EVENT_SCAN, EVENT_SURVEY, startGame, stepWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createBrowserInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSound } from './sound.js';
import { createShotWorld, stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = shot ? createShotWorld(seed) : createWorld(seed);
const renderer = createRenderer(canvas);
const sound = createSound();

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
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const { input, takeActions } = createBrowserInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function launch() {
    sound.unlock();
    startGame(world);
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Survey the system and find the Vault World.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    sound.over(world.phase === 'complete');
    if (world.credits > best) {
      best = world.credits;
      saveBest(best);
    }
    announce(world.phase === 'complete'
      ? `Mission complete. ${world.credits} credits. Best ${best}.`
      : `Mission ended. ${world.credits} credits. Best ${best}.`);
  }

  function handleActions() {
    const actions = takeActions();
    if (actions & ACTION_MUTE) {
      const muted = sound.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) launch();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      sound.stopThrust();
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // The title screen is alive (twinkling stars) but the ship does not fly.
      world.missionTime += STEP;
      return;
    }
    const thrusting = input.up || input.down || input.left || input.right;
    if (thrusting) sound.startThrust();
    else sound.stopThrust();
    const events = stepWorld(world, input, STEP);
    if (events & EVENT_SCAN) sound.scan();
    if (events & EVENT_SURVEY) sound.survey();
    if (events & EVENT_DISCOVERY) sound.discovery();
    if (events & EVENT_HIT) {
      sound.hit();
      announce(world.ship.hull === 1 ? 'Hit. 1 hull plate left.' : `Hit. ${world.ship.hull} hull plates left.`);
    }
    if (events & EVENT_REFUEL) sound.refuel();
    if (events & EVENT_OVER) endGame();
    // A click on the title screen also launches (handled by ACTION_CONFIRM),
    // but a click mid-flight is a scan pulse: input.scan is set by mousedown.
    input.scan = false;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting fuel burn unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      sound.stopThrust();
      announce('Paused.');
    }
  });

  announce('Farlight Survey. Press Enter or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
