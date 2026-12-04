// FARLIGHT SURVEY — the screenshot scenes behind ?shot=start|scan|discovery|
// end. Each one plays the real rules forward from a fresh world for a fixed
// number of steps, steered by a simple autopilot (thrust toward the nearest
// unscanned body, scan in range, hold still and survey), so the frame is what
// a short game really looks like and the same seed always gives the same
// frame. The end scene's pilot refuels when low and works through the bodies
// in order until the Vault World is surveyed.
import { STEP } from './config.js';
import { createInput } from './input.js';
import { allBodies, createWorld, EVENT_OVER, stepWorld, vaultSealRemaining } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const SCAN_SECONDS = 60;
const DISCOVERY_SECONDS = 150;
const END_LIMIT_SECONDS = 1500;

function autopilot(world, input, goal) {
  const ship = world.ship;
  const speed = Math.hypot(ship.vx, ship.vy);
  // Dodge first — but only a rock that is actually going to hit the ship
  // (closest approach inside 1.5 s), and never when fuel is critical: a
  // stranded pilot is as dead as a rammed one, and the refill comes first.
  let threat = null;
  let threatD = Infinity;
  for (const rock of world.asteroids) {
    const px = rock.x - ship.x;
    const py = rock.y - ship.y;
    const rvx = rock.vx - ship.vx;
    const rvy = rock.vy - ship.vy;
    const v2 = rvx * rvx + rvy * rvy;
    const t = v2 > 1 ? Math.max(0, Math.min(1.5, -(px * rvx + py * rvy) / v2)) : 0;
    const cx = px + rvx * t;
    const cy = py + rvy * t;
    const d = Math.hypot(cx, cy) - rock.r;
    if (d < threatD) { threatD = d; threat = { x: rock.x + rock.vx * t, y: rock.y + rock.vy * t }; }
  }
  if (threat && threatD < 30 && ship.fuel > 12) {
    const dx = ship.x - threat.x;
    const dy = ship.y - threat.y;
    const d = Math.hypot(dx, dy) || 1;
    input.up = dy < -20;
    input.down = dy > 20;
    input.left = dx < -20;
    input.right = dx > 20;
    input.boost = false;
    input.scan = false;
    input.survey = false;
    return;
  }
  // Low fuel: head for the nearest refill and stop asking for anything else.
  if (ship.fuel < 45) {
    const refills = [
      { x: world.station.x, y: world.station.y, r: 140 },
      ...world.planets.filter((p) => p.refuel).map((p) => ({ x: p.x, y: p.y, r: p.radius + 80 })),
    ];
    let best = null;
    let bestD = Infinity;
    for (const r of refills) {
      const d = Math.hypot(r.x - ship.x, r.y - ship.y);
      if (d < bestD) { bestD = d; best = r; }
    }
    steer(world, input, best.x, best.y, best.r);
    input.scan = false;
    input.survey = false;
    return;
  }
  // Goal body: the one this scene is about, else the nearest unscanned one.
  // The sealed Vault World is never a goal until the seal is broken.
  let target = goal;
  if (target && target.id === 'vault' && vaultSealRemaining(world) > 0) target = null;
  if (!target || target.surveyed) {
    target = null;
    let bestD = Infinity;
    for (const body of allBodies(world)) {
      if (body.surveyed) continue;
      if (body.id === 'vault' && vaultSealRemaining(world) > 0) continue;
      const d = Math.hypot(body.x - ship.x, body.y - ship.y);
      if (d < bestD) { bestD = d; target = body; }
    }
  }
  if (!target) return;
  const d = Math.hypot(target.x - ship.x, target.y - ship.y);
  if (!target.scanned && d < 480) input.scan = true;
  else input.scan = false;
  if (target.scanned && d < target.radius + 120) {
    // Close in, brake, hold E.
    if (speed > 22) {
      input.up = ship.vy > 18;
      input.down = ship.vy < -18;
      input.left = ship.vx > 18;
      input.right = ship.vx < -18;
    } else {
      input.up = input.down = input.left = input.right = false;
    }
    input.survey = true;
  } else {
    steer(world, input, target.x, target.y, target.radius + 90);
    input.survey = false;
  }
}

/** Thrust toward (x, y), braking inside `arrive` px so the ship settles. */
function steer(world, input, x, y, arrive) {
  const ship = world.ship;
  const dx = x - ship.x;
  const dy = y - ship.y;
  const d = Math.hypot(dx, dy);
  const speed = Math.hypot(ship.vx, ship.vy);
  // Desired velocity: toward the target, capped, shrinking near arrival.
  const want = Math.min(240, Math.max(40, d * 0.9));
  const wx = d > 1 ? (dx / d) * want : 0;
  const wy = d > 1 ? (dy / d) * want : 0;
  const dvx = wx - ship.vx;
  const dvy = wy - ship.vy;
  const dead = 14;
  input.up = dvy < -dead;
  input.down = dvy > dead;
  input.left = dvx < -dead;
  input.right = dvx > dead;
  input.boost = d > 1200 && ship.fuel > 60;
  if (d < arrive && speed < 30) {
    input.up = input.down = input.left = input.right = false;
    input.boost = false;
  }
}

function nearestUnsurveyed(world) {
  let target = null;
  let bestD = Infinity;
  for (const body of allBodies(world)) {
    if (body.surveyed) continue;
    if (body.id === 'vault' && vaultSealRemaining(world) > 0) continue;
    const d = Math.hypot(body.x - world.ship.x, body.y - world.ship.y);
    if (d < bestD) { bestD = d; target = body; }
  }
  return target;
}

/**
 * Set `world` to the named scene (start, scan, discovery or end; any other
 * name is start) and return the screen to draw over it and the best score to
 * show.
 */
export function stageShot(name, world) {
  world.reset?.();
  const input = createInput();
  if (name !== 'scan' && name !== 'discovery' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) stepWorld(world, input, STEP);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'scan') {
    const target = nearestUnsurveyed(world);
    let scanned = false;
    for (let i = 0; i < SCAN_SECONDS / STEP; i += 1) {
      autopilot(world, input, target);
      stepWorld(world, input, STEP);
      if (target.scanned) { scanned = true; break; }
    }
    if (scanned) {
      // Close in on the revealed body for a few seconds so it fills the
      // frame instead of sitting at the edge of the scan ring.
      for (let i = 0; i < 3 / STEP; i += 1) {
        autopilot(world, input, target);
        stepWorld(world, input, STEP);
      }
    }
    // One more pulse so the ring is visible in the frame.
    world.pulses.push({ x: world.ship.x, y: world.ship.y, r: 120, maxR: 520, ttl: 0.9, max: 0.9 });
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'discovery') {
    // Fly to a relic world and survey it: the frame shows the survey ring,
    // the log entry and the resource figure changing.
    const relic = allBodies(world).find((b) => (b.resources.relic || 0) > 0 && !b.surveyed);
    for (let i = 0; i < DISCOVERY_SECONDS / STEP; i += 1) {
      autopilot(world, input, relic);
      stepWorld(world, input, STEP);
      if (relic.surveyed) break;
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // End: work through the system until the Vault World is surveyed.
  for (let i = 0; i < END_LIMIT_SECONDS / STEP; i += 1) {
    autopilot(world, input, null);
    const events = stepWorld(world, input, STEP);
    if (events & EVENT_OVER) break;
  }
  const terminal = world.phase === 'complete' || world.phase === 'stranded' || world.phase === 'wrecked';
  return { screen: terminal ? SCREEN_OVER : SCREEN_PLAY, best: world.credits };
}

// Re-exported for main.js: a world with a reset that keeps its seed.
export function createShotWorld(seed) {
  const world = createWorld(seed);
  world.reset = () => {
    const fresh = createWorld(seed);
    for (const key of Object.keys(fresh)) {
      if (key !== 'reset') world[key] = fresh[key];
    }
  };
  return world;
}
