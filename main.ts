// FARLIGHT SURVEY — the entrypoint (Node 22, standard library only).
// The game is this directory's game/ folder, plain static files a desktop
// browser loads offline (game/index.html and its ES modules, no library and
// no network request), and this program hands it in: it copies game/ and
// screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored
// make.fun library. It also runs a headless self-check of the simulation
// (world.js + the screenshot autopilot) before writing anything, so a broken
// game never ships.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import { createWorld, startGame, stepWorld, EVENT_OVER } from './game/src/world.js';
import { createInput } from './game/src/input.js';
import { stageShot } from './game/src/shots.js';
import { STEP } from './game/src/config.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---- Headless self-check: play the simulation without a browser. ----
// A fresh run must scan a body, survey one, and complete the mission by
// surveying the Vault World; a world that cannot do that is not handed in.
// Out of fuel adrift ends stranded; a ram at 1 hull ends wrecked; the same
// seed always builds the same system. Every failure names itself and exits 1.
function selfCheck() {
  const failures = [];
  const world = createWorld(7);
  startGame(world);
  // Scan: park the ship beside the nearest body and pulse.
  const first = world.planets[0];
  world.ship.x = first.x - first.radius - 100;
  world.ship.y = first.y;
  world.ship.vx = 0;
  world.ship.vy = 0;
  const scanInput = createInput();
  scanInput.scan = true;
  stepWorld(world, scanInput, STEP);
  if (!first.scanned) failures.push('self-check: scan pulse did not reveal a body in range');
  // Survey: hold E beside it until the survey lands.
  const surveyInput = createInput();
  surveyInput.survey = true;
  let surveyed = false;
  for (let i = 0; i < 8 * 60; i += 1) {
    stepWorld(world, surveyInput, STEP);
    if (first.surveyed) { surveyed = true; break; }
  }
  if (!surveyed) failures.push('self-check: holding E beside a scanned body never surveyed it');
  if (world.credits <= 0) failures.push('self-check: a survey paid no credits');
  if (world.log.length < 2) failures.push('self-check: the log did not record the scan and survey');
  // Mission: the autopilot must be able to finish the whole system.
  const end = createWorld(7);
  startGame(end);
  const scene = stageShot('end', end);
  if (end.phase !== 'complete') failures.push(`self-check: autopilot did not complete the mission (phase ${end.phase}, ${end.discoveries}/12 surveyed, ${Math.round(end.missionTime)}s)`);
  if (scene.screen !== 'over') failures.push('self-check: end scene did not stage the over screen');
  // Stranded: no fuel, stopped, far from any refill.
  const stranded = createWorld(11);
  startGame(stranded);
  stranded.ship.fuel = 0;
  stranded.ship.vx = 0;
  stranded.ship.vy = 0;
  stranded.ship.x = 2000;
  stranded.ship.y = 1400;
  stepWorld(stranded, createInput(), STEP);
  if (stranded.phase !== 'stranded') failures.push(`self-check: out of fuel adrift did not strand (phase ${stranded.phase})`);
  // Wrecked: one hull plate left, an asteroid on top of the ship.
  const doomed = createWorld(13);
  startGame(doomed);
  doomed.ship.hull = 1;
  doomed.ship.invuln = 0;
  const rock = doomed.asteroids[0];
  rock.x = doomed.ship.x + 2;
  rock.y = doomed.ship.y;
  rock.vx = 0;
  rock.vy = 0;
  stepWorld(doomed, createInput(), STEP);
  if (doomed.phase !== 'wrecked') failures.push(`self-check: a ram at 1 hull did not wreck the ship (phase ${doomed.phase})`);
  // Determinism: the same seed builds the same system twice.
  const a = createWorld(42);
  const b = createWorld(42);
  const same = a.planets.every((p, i) => p.x === b.planets[i].x && p.y === b.planets[i].y && p.kind === b.planets[i].kind);
  if (!same) failures.push('self-check: same seed built different systems');
  if (failures.length > 0) {
    for (const f of failures) console.error(f);
    process.exit(1);
  }
  console.log(`self-check ok: scan + survey + mission complete (${end.discoveries}/12, ${end.credits} cr), stranded + wrecked verified, seed deterministic`);
}

selfCheck();

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps: only text_max_bytes shapes the bytes; the others
// refuse an entry the scorer would refuse (more than 4 screenshots or one
// over 256 KiB; more than 993 files in game/ or 48 MiB of game files, in all,
// or a path under game/ over 1000 bytes).
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function isPngOrJpeg(path) {
  const head = readFileSync(path).subarray(0, 8);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return head.equals(png) || (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff);
}

/** Every refusal the entry would meet, in plain words, before buildDossier. */
function localRefusals() {
  const found = [];
  const gameDir = join(out, 'game');
  if (!existsSync(gameDir)) found.push('dossier: game/ is missing');
  else {
    const index = join(gameDir, 'index.html');
    if (!existsSync(index)) found.push('dossier: game/index.html is missing');
    else if (statSync(index).size > 1024 * 1024) found.push('dossier cap: game/index.html is over 1 MiB');
    let entries = 0;
    let bytes = 0;
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        const st = statSync(p);
        entries += 1;
        if (st.isDirectory()) walk(p);
        else bytes += st.size;
      }
    };
    walk(gameDir);
    if (entries > caps.game_max_files) found.push(`dossier cap: game/ has ${entries} entries (max ${caps.game_max_files})`);
    if (bytes > caps.game_max_bytes) found.push(`dossier cap: game/ is ${bytes} bytes (max ${caps.game_max_bytes})`);
  }
  const shotsDir = join(out, 'screenshots');
  if (!existsSync(shotsDir)) found.push('dossier: screenshots/ is missing');
  else {
    const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image');
    if (shots.length > caps.screenshots.max) found.push(`dossier cap: screenshots/ has ${shots.length} files (max ${caps.screenshots.max})`);
    for (const name of shots) {
      const p = join(shotsDir, name);
      if (statSync(p).size > caps.screenshots.max_bytes) found.push(`dossier cap: screenshots/${name} is over 256 KiB`);
      if (!isPngOrJpeg(p)) found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
  return found;
}

const refused = localRefusals();
if (refused.length > 0) {
  for (const line of refused) console.error(line);
  process.exit(1);
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`dossier written: ${out}/dossier.json`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
