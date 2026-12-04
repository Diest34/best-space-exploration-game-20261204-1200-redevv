// FARLIGHT SURVEY — the simulation. Pure logic, no browser calls, so the
// headless self-check and the screenshot autopilot drive the same world the
// player flies in. One fixed step (1/60 s) advances thrust physics, scanning,
// surveying, fuel, hull, asteroids and the mission clock, and returns an
// event bitmask the sound module and the screens read.
import { ASTEROIDS, SCAN, SCORE, SHIP, STEP, SURVEY, WORLD } from './config.js';
import { createRandom, pick, randInt, shuffle } from './random.js';

export const EVENT_HIT = 1;
export const EVENT_OVER = 2;
export const EVENT_SCAN = 4;
export const EVENT_SURVEY = 8;
export const EVENT_DISCOVERY = 16;
export const EVENT_REFUEL = 32;

// Planet kinds: colour, what a scan reports, and what a survey brings home.
export const PLANET_KINDS = {
  terran: { color: '#5da85f', glow: '#9be15d', hint: 'life signs, mild climate', resources: { bio: 40, data: 10 } },
  desert: { color: '#d9a05b', glow: '#f2c14e', hint: 'dune seas, metal-rich sands', resources: { ore: 50 } },
  ice: { color: '#a8d8e8', glow: '#d8f4ff', hint: 'frozen oceans, deep cores', resources: { ore: 20, data: 20 } },
  ocean: { color: '#3f7fd9', glow: '#6fb7ff', hint: 'open water, plankton blooms', resources: { bio: 50 } },
  volcanic: { color: '#d94f2b', glow: '#ff8c42', hint: 'lava flows, heavy metals', resources: { ore: 60 } },
  gas: { color: '#c98fd0', glow: '#e6b3ff', hint: 'scoopable hydrogen, storm bands', resources: { data: 15 }, refuel: true },
  barren: { color: '#8a8f98', glow: '#b9bec7', hint: 'bare rock, thin pickings', resources: { ore: 30 } },
  ruined: { color: '#7fb069', glow: '#c1e899', hint: 'dead cities, old signals', resources: { relic: 1, data: 30 } },
  crystal: { color: '#5fd4c4', glow: '#a5fff0', hint: 'singing crystal fields', resources: { relic: 1, ore: 20 } },
};

const PLANET_NAMES = [
  'Thessa', 'Varn', 'Ilya', 'Sova', 'Keth', 'Mirell',
  'Ostara', 'Pyrrhos', 'Caldara', 'Vey', 'Halcyon', 'Nerys',
];

// Surveyable sites that are not planets: a wreck and a beacon.
const ANOMALIES = [
  { kind: 'derelict', name: 'Derelict Hauler', hint: 'a cold wreck, cargo intact', resources: { relic: 1, data: 40 }, radius: 22 },
  { kind: 'signal', name: 'Signal Beacon', hint: 'a repeating prime-number pulse', resources: { data: 50 }, radius: 18 },
];

/** A fresh, unstarted world for `seed`. Call startGame to fly it. */
export function createWorld(seed) {
  const rand = createRandom(seed);
  const stars = [];
  for (let i = 0; i < 240; i += 1) {
    stars.push({
      x: rand() * WORLD.width,
      y: rand() * WORLD.height,
      r: 0.6 + rand() * 1.6,
      depth: 0.25 + rand() * 0.55,
      twinkle: rand() * Math.PI * 2,
    });
  }
  const nebulae = [];
  for (let i = 0; i < 9; i += 1) {
    nebulae.push({
      x: rand() * WORLD.width,
      y: rand() * WORLD.height,
      r: 320 + rand() * 420,
      color: pick(rand, ['#243a6b', '#4a2b5e', '#1d4a44', '#5e2b3a']),
    });
  }

  // Planets: nine kinds placed by rejection sampling, never too close to the
  // station, to each other, or to the Vault World at the far edge.
  const station = { x: 260, y: WORLD.height / 2, radius: 46 };
  const vault = {
    id: 'vault', name: 'Vault World', kind: 'vault', x: WORLD.width - 320,
    y: 320 + rand() * (WORLD.height - 640), radius: 58,
    color: '#ffd75e', glow: '#fff3b0', hint: 'sealed doors, a hum below hearing',
    resources: { relic: 2, data: 40 }, scanned: false, surveyed: false,
    surveyProgress: 0, anomaly: true,
  };
  const kinds = shuffle(rand, Object.keys(PLANET_KINDS));
  const planets = [];
  const names = shuffle(rand, PLANET_NAMES);
  for (let i = 0; i < kinds.length; i += 1) {
    const kind = kinds[i];
    const def = PLANET_KINDS[kind];
    let x = 0;
    let y = 0;
    let ok = false;
    for (let tries = 0; tries < 200 && !ok; tries += 1) {
      x = 520 + rand() * (WORLD.width - 1200);
      y = 260 + rand() * (WORLD.height - 520);
      ok = Math.hypot(x - station.x, y - station.y) > 420
        && Math.hypot(x - vault.x, y - vault.y) > 560
        && planets.every((p) => Math.hypot(x - p.x, y - p.y) > 430);
    }
    planets.push({
      id: `planet-${i}`, name: `${names[i]} ${kind === 'gas' ? 'Major' : 'Prime'}`,
      kind, x, y, radius: kind === 'gas' ? 62 : 34 + rand() * 22,
      color: def.color, glow: def.glow, hint: def.hint,
      resources: { ...def.resources }, refuel: !!def.refuel,
      scanned: false, surveyed: false, surveyProgress: 0, anomaly: false,
    });
  }

  // Anomalies: placed like planets, clear of the station and the vault.
  const anomalies = [];
  for (const def of ANOMALIES) {
    let x = 0;
    let y = 0;
    let ok = false;
    for (let tries = 0; tries < 200 && !ok; tries += 1) {
      x = 700 + rand() * (WORLD.width - 1500);
      y = 260 + rand() * (WORLD.height - 520);
      ok = Math.hypot(x - station.x, y - station.y) > 420
        && Math.hypot(x - vault.x, y - vault.y) > 500
        && planets.every((p) => Math.hypot(x - p.x, y - p.y) > 380)
        && anomalies.every((a) => Math.hypot(x - a.x, y - a.y) > 380);
    }
    anomalies.push({
      id: `anomaly-${def.kind}`, name: def.name, kind: def.kind, x, y,
      radius: def.radius, color: '#e8e8f0', glow: '#ffffff', hint: def.hint,
      resources: { ...def.resources }, refuel: false,
      scanned: false, surveyed: false, surveyProgress: 0, anomaly: true,
    });
  }

  // The asteroid belt: a band between the inner and outer planets.
  const asteroids = [];
  for (let i = 0; i < ASTEROIDS.count; i += 1) {
    const angle = rand() * Math.PI * 2;
    const speed = ASTEROIDS.minSpeed + rand() * (ASTEROIDS.maxSpeed - ASTEROIDS.minSpeed);
    asteroids.push({
      x: 1500 + rand() * 1300,
      y: 120 + rand() * (WORLD.height - 240),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: ASTEROIDS.minRadius + rand() * (ASTEROIDS.maxRadius - ASTEROIDS.minRadius),
      rot: rand() * Math.PI * 2,
      spin: (rand() - 0.5) * 1.2,
    });
  }

  return {
    seed,
    phase: 'playing',
    missionTime: 0,
    ship: {
      x: station.x + 120, y: station.y, vx: 0, vy: 0, angle: 0,
      fuel: SHIP.fuelMax, hull: SHIP.hullMax, invuln: 0,
    },
    station,
    planets,
    vault,
    anomalies,
    asteroids,
    stars,
    nebulae,
    resources: { ore: 0, bio: 0, relic: 0, data: 0 },
    credits: 0,
    discoveries: 0,
    scanCooldown: 0,
    surveyTarget: null,
    lastRefuelLog: -999,
    log: [],
    pulses: [],
    particles: [],
    floats: [],
  };
}

/** Reset a world to the start of a run (same system, fresh ship). */
export function startGame(world) {
  const fresh = createWorld(world.seed);
  for (const key of Object.keys(fresh)) world[key] = fresh[key];
  world.phase = 'playing';
  addLog(world, 'Departed Farlight Station. Survey the system, find the Vault World.');
}

function addLog(world, text) {
  world.log.push({ t: world.missionTime, text });
  if (world.log.length > 40) world.log.shift();
}

function fmtTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatClock(world) {
  return fmtTime(world.missionTime);
}

/** All surveyable bodies: planets, anomalies and the Vault World. */
export function allBodies(world) {
  return [...world.planets, ...world.anomalies, world.vault];
}

/**
 * The Vault World stays sealed until every other site is surveyed: it is the
 * finale, not a shortcut. Returns how many sites are still un-surveyed.
 */
export function vaultSealRemaining(world) {
  return allBodies(world).filter((b) => b.id !== 'vault' && !b.surveyed).length;
}

function describeResources(resources) {
  const parts = [];
  if (resources.ore) parts.push(`${resources.ore} Ore`);
  if (resources.bio) parts.push(`${resources.bio} Biomass`);
  if (resources.data) parts.push(`${resources.data} Data`);
  if (resources.relic) parts.push(`${resources.relic} Relic${resources.relic > 1 ? 's' : ''}`);
  return parts.join(', ') || 'nothing of value';
}

function burst(world, x, y, color, count, speed) {
  for (let i = 0; i < count; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.7);
    world.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.5 + Math.random() * 0.5, max: 1, color, r: 1.5 + Math.random() * 2.5,
    });
  }
}

function surveyBody(world, body) {
  body.surveyed = true;
  body.surveyProgress = 0;
  world.discoveries += 1;
  let gain = SCORE.surveyBase;
  for (const [key, amount] of Object.entries(body.resources)) {
    world.resources[key] = (world.resources[key] || 0) + amount;
    gain += amount * (key === 'relic' ? SCORE.relicBonus : SCORE.perUnit);
  }
  if (body.anomaly) gain += SCORE.anomalyBonus;
  if (body.id === 'vault') gain += SCORE.vaultBonus;
  world.credits += gain;
  addLog(world, `Surveyed ${body.name} — ${describeResources(body.resources)} (+${gain} cr).`);
  burst(world, body.x, body.y, body.glow, 26, 120);
  world.floats.push({ x: body.x, y: body.y - body.radius - 10, text: `+${gain} cr`, life: 1.6, max: 1.6 });
  let events = EVENT_SURVEY;
  if (body.anomaly) events |= EVENT_DISCOVERY;
  if (body.id === 'vault') {
    world.phase = 'complete';
    addLog(world, 'Vault World opened. Mission complete — the Farlight sails home.');
    events |= EVENT_OVER;
  }
  return events;
}

/**
 * Advance the world one fixed step. `input` is the plain shape from
 * input.js (or a scripted one). Returns an event bitmask.
 */
export function stepWorld(world, input, dt = STEP) {
  if (world.phase !== 'playing') return 0;
  let events = 0;
  const ship = world.ship;
  world.missionTime += dt;

  // --- Flight: thrust, drag, speed cap, world bounds. ---
  const boosting = input.boost && ship.fuel > 0;
  const accel = boosting ? SHIP.boostThrust : SHIP.thrust;
  let thrusting = false;
  if (ship.fuel > 0) {
    let ax = 0;
    let ay = 0;
    if (input.up) ay -= 1;
    if (input.down) ay += 1;
    if (input.left) ax -= 1;
    if (input.right) ax += 1;
    if (ax !== 0 || ay !== 0) {
      const len = Math.hypot(ax, ay);
      ship.vx += (ax / len) * accel * dt;
      ship.vy += (ay / len) * accel * dt;
      thrusting = true;
      ship.fuel = Math.max(0, ship.fuel - (SHIP.fuelDrainThrust + (boosting ? SHIP.fuelDrainBoost : 0)) * dt);
      if (Math.random() < 0.6) {
        const back = Math.atan2(ship.vy, ship.vx) + Math.PI;
        world.particles.push({
          x: ship.x + Math.cos(back) * 14, y: ship.y + Math.sin(back) * 14,
          vx: Math.cos(back) * 60 + (Math.random() - 0.5) * 30,
          vy: Math.sin(back) * 60 + (Math.random() - 0.5) * 30,
          life: 0.35, max: 0.35, color: boosting ? '#ffb347' : '#7fd4ff', r: 2,
        });
      }
    }
  }
  const drag = Math.exp(-SHIP.drag * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  const maxSpeed = boosting ? SHIP.boostMaxSpeed : SHIP.maxSpeed;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > maxSpeed) {
    ship.vx = (ship.vx / speed) * maxSpeed;
    ship.vy = (ship.vy / speed) * maxSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.x = Math.max(SHIP.radius, Math.min(WORLD.width - SHIP.radius, ship.x));
  ship.y = Math.max(SHIP.radius, Math.min(WORLD.height - SHIP.radius, ship.y));
  if (speed > 12) ship.angle = Math.atan2(ship.vy, ship.vx);
  if (ship.invuln > 0) ship.invuln -= dt;

  // --- Refuel at the station or a gas giant. ---
  const nearStation = Math.hypot(ship.x - world.station.x, ship.y - world.station.y) < 150;
  const nearGas = world.planets.some((p) => p.refuel && Math.hypot(ship.x - p.x, ship.y - p.y) < p.radius + 90);
  if ((nearStation || nearGas) && ship.fuel < SHIP.fuelMax) {
    const before = ship.fuel;
    ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + 45 * dt);
    if (before < SHIP.fuelMax && ship.fuel >= SHIP.fuelMax
      && world.missionTime - world.lastRefuelLog > 30) {
      world.lastRefuelLog = world.missionTime;
      addLog(world, nearGas ? 'Hydrogen scooped — tanks full.' : 'Docked at Farlight Station — tanks full.');
      events |= EVENT_REFUEL;
    }
  }

  // --- Stranded: out of fuel and barely moving, far from a refill. ---
  if (ship.fuel <= 0 && speed < 8 && !nearStation && !nearGas) {
    world.phase = 'stranded';
    addLog(world, 'Fuel exhausted, adrift in the dark. Mission stranded.');
    return events | EVENT_OVER;
  }

  // --- Scan pulse. ---
  if (world.scanCooldown > 0) world.scanCooldown -= dt;
  if (input.scan && world.scanCooldown <= 0) {
    world.scanCooldown = SCAN.cooldown;
    world.pulses.push({ x: ship.x, y: ship.y, r: 10, maxR: SCAN.range, ttl: 0.9, max: 0.9 });
    let found = 0;
    for (const body of allBodies(world)) {
      if (!body.scanned && Math.hypot(body.x - ship.x, body.y - ship.y) < SCAN.range + body.radius) {
        body.scanned = true;
        found += 1;
        if (body.id === 'vault') {
          const left = vaultSealRemaining(world);
          addLog(world, left > 0
            ? `Scanned the Vault World — sealed, survey ${left} more site${left === 1 ? '' : 's'} to open it.`
            : 'Scanned the Vault World — the seal is broken, survey it to finish.');
        } else {
          addLog(world, `Scanned ${body.name} — ${body.kind === 'vault' ? 'Vault World' : PLANET_KINDS[body.kind]?.hint ?? body.hint}.`);
        }
      }
    }
    if (found > 0) events |= EVENT_SCAN;
  }

  // --- Survey: hold E, slow, close to a scanned body. The sealed Vault
  // World cannot be surveyed until every other site is done. ---
  const speedNow = Math.hypot(ship.vx, ship.vy);
  let target = null;
  for (const body of allBodies(world)) {
    if (body.id === 'vault' && vaultSealRemaining(world) > 0) continue;
    if (body.scanned && !body.surveyed && Math.hypot(body.x - ship.x, body.y - ship.y) < body.radius + SURVEY.range) {
      target = body;
      break;
    }
  }
  world.surveyTarget = target;
  if (target && input.survey && speedNow <= SURVEY.driftTolerance) {
    target.surveyProgress += dt;
    if (target.surveyProgress >= SURVEY.seconds) events |= surveyBody(world, target);
  } else if (target) {
    target.surveyProgress = Math.max(0, target.surveyProgress - dt * 2);
  }
  if (world.phase !== 'playing') return events;

  // --- Asteroids drift; a hit costs a hull plate. ---
  for (const rock of world.asteroids) {
    rock.x += rock.vx * dt;
    rock.y += rock.vy * dt;
    rock.rot += rock.spin * dt;
    if (rock.x < 0) rock.x += WORLD.width;
    if (rock.x > WORLD.width) rock.x -= WORLD.width;
    if (rock.y < 0) rock.y += WORLD.height;
    if (rock.y > WORLD.height) rock.y -= WORLD.height;
    const d = Math.hypot(rock.x - ship.x, rock.y - ship.y);
    if (d < rock.r + SHIP.radius && ship.invuln <= 0) {
      ship.hull -= 1;
      ship.invuln = SHIP.invulnerableSeconds;
      const push = Math.atan2(ship.y - rock.y, ship.x - rock.x);
      ship.vx += Math.cos(push) * 220;
      ship.vy += Math.sin(push) * 220;
      burst(world, ship.x, ship.y, '#ff6b4a', 22, 160);
      addLog(world, ship.hull > 0 ? `Asteroid strike — hull ${ship.hull}/${SHIP.hullMax}.` : 'Asteroid strike — hull gone.');
      events |= EVENT_HIT;
      if (ship.hull <= 0) {
        world.phase = 'wrecked';
        burst(world, ship.x, ship.y, '#ffb347', 60, 260);
        addLog(world, 'SS Farlight destroyed. The survey ends here.');
        return events | EVENT_OVER;
      }
    }
  }

  // --- Decay pulses, particles and floating text. ---
  for (const pulse of world.pulses) {
    pulse.r += (pulse.maxR - pulse.r) * dt * 3;
    pulse.ttl -= dt;
  }
  world.pulses = world.pulses.filter((p) => p.ttl > 0);
  for (const part of world.particles) {
    part.x += part.vx * dt;
    part.y += part.vy * dt;
    part.life -= dt;
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  for (const f of world.floats) {
    f.y -= 24 * dt;
    f.life -= dt;
  }
  world.floats = world.floats.filter((f) => f.life > 0);
  return events;
}
