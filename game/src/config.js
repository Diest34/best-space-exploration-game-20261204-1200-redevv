// FARLIGHT SURVEY — tuning constants. One place for every number the
// simulation and the renderer agree on, so a balance change is one edit.
export const STEP = 1 / 60;
export const BEST_KEY = 'farlight-survey-best';

// The star system, in world units. The camera shows a 1280x720 window of it.
export const WORLD = { width: 4200, height: 2800 };

// Ship flight.
export const SHIP = {
  radius: 14,
  thrust: 260, // px/s^2 of acceleration while a thrust key is held
  boostThrust: 520,
  maxSpeed: 320,
  boostMaxSpeed: 520,
  drag: 0.55, // velocity kept per second while coasting (exponential)
  turnRate: 0, // the ship always points along its velocity / toward the mouse
  fuelDrainThrust: 0.55, // fuel per second of thrust
  fuelDrainBoost: 2.2, // extra fuel per second while boosting
  fuelMax: 100,
  hullMax: 3,
  invulnerableSeconds: 2,
};

// Scanning: a pulse from the ship that reveals bodies in range.
export const SCAN = {
  range: 520,
  cooldown: 1.2, // seconds between pulses
  revealSeconds: 9999, // once scanned, a body stays revealed
};

// Surveying: hold still-ish near a body to collect it.
export const SURVEY = {
  range: 150, // centre-to-centre distance that counts as "at" a body
  seconds: 4, // hold time to finish a survey
  driftTolerance: 26, // px/s of ship speed allowed while surveying
};

// Asteroids.
export const ASTEROIDS = {
  count: 42,
  minRadius: 9,
  maxRadius: 26,
  minSpeed: 12,
  maxSpeed: 46,
};

// Credits and discovery bonuses.
export const SCORE = {
  surveyBase: 100,
  perUnit: 1, // credits per unit of Ore / Biomass / Data surveyed
  relicBonus: 150, // credits per Relic surveyed
  anomalyBonus: 200,
  vaultBonus: 500,
};

// Ranks shown on the mission-complete screen, by discoveries made.
export const RANKS = [
  [0, 'Cadet'],
  [3, 'Surveyor'],
  [6, 'Pathfinder'],
  [9, 'Starfarer'],
  [12, 'Master of the Farlight'],
];
