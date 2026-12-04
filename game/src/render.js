// FARLIGHT SURVEY — the renderer. One canvas, all art drawn in code:
// parallax starfield, nebulae, planets with seeded surface detail, the survey
// ship, scan pulses, particles, the HUD (credits, fuel, hull, clock, log and
// minimap) and the four screens (title, play, paused, over).
import { RANKS, SHIP, WORLD } from './config.js';
import { formatClock, vaultSealRemaining } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const VIEW_W = 1280;
const VIEW_H = 720;

function rankFor(discoveries) {
  let rank = RANKS[0][1];
  for (const [need, name] of RANKS) if (discoveries >= need) rank = name;
  return rank;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(canvas.clientWidth * dpr);
    canvas.height = Math.floor(canvas.clientHeight * dpr);
  }
  resize();
  window.addEventListener('resize', resize);

  // Camera: follows the ship, clamped to the system.
  function camera(state) {
    const w = canvas.width;
    const h = canvas.height;
    const scale = Math.max(w / VIEW_W, h / VIEW_H);
    const vw = w / scale;
    const vh = h / scale;
    let x = state.ship.x - vw / 2;
    let y = state.ship.y - vh / 2;
    x = Math.max(0, Math.min(WORLD.width - vw, x));
    y = Math.max(0, Math.min(WORLD.height - vh, y));
    return { x, y, scale, vw, vh };
  }

  function drawBackground(state, cam) {
    const { scale } = cam;
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, '#05070f');
    grad.addColorStop(0.6, '#0a0f22');
    grad.addColorStop(1, '#0d0a1e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Nebulae, far parallax.
    for (const neb of state.nebulae) {
      const sx = (neb.x - cam.x * 0.6) * scale;
      const sy = (neb.y - cam.y * 0.6) * scale;
      const r = neb.r * scale;
      if (sx < -r || sx > canvas.width + r || sy < -r || sy > canvas.height + r) continue;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      g.addColorStop(0, neb.color + '55');
      g.addColorStop(1, neb.color + '00');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Stars, nearer parallax, gently twinkling.
    for (const star of state.stars) {
      const sx = (star.x - cam.x * star.depth) * scale;
      const sy = (star.y - cam.y * star.depth) * scale;
      if (sx < 0 || sx > canvas.width || sy < 0 || sy > canvas.height) continue;
      const tw = 0.55 + 0.45 * Math.sin(state.missionTime * 1.5 + star.twinkle);
      ctx.globalAlpha = tw;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx, sy, star.r * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function toScreen(cam, x, y) {
    return [(x - cam.x) * cam.scale, (y - cam.y) * cam.scale];
  }

  function drawPlanet(state, cam, body) {
    const [sx, sy] = toScreen(cam, body.x, body.y);
    const r = body.radius * cam.scale;
    if (sx < -r - 80 || sx > canvas.width + r + 80 || sy < -r - 80 || sy > canvas.height + r + 80) return;
    // Glow halo for unscanned mystery, soft halo for scanned worlds.
    const halo = ctx.createRadialGradient(sx, sy, r * 0.6, sx, sy, r * 2.1);
    halo.addColorStop(0, body.scanned ? body.glow + '2e' : '#8a93c955');
    halo.addColorStop(1, body.glow + '00');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 2.1, 0, Math.PI * 2);
    ctx.fill();
    // Body.
    const g = ctx.createRadialGradient(sx - r * 0.35, sy - r * 0.35, r * 0.1, sx, sy, r);
    g.addColorStop(0, body.glow);
    g.addColorStop(0.45, body.color);
    g.addColorStop(1, '#0a0a14');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    // Seeded surface detail: darker patches, fixed per body.
    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    const seed = body.x * 0.37 + body.y * 0.73;
    for (let i = 0; i < 5; i += 1) {
      const a = seed + i * 1.7;
      const px = sx + Math.cos(a) * r * 0.45;
      const py = sy + Math.sin(a * 1.3) * r * 0.45;
      ctx.beginPath();
      ctx.arc(px, py, r * (0.16 + (i % 3) * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }
    if (body.kind === 'gas') {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = Math.max(1, r * 0.08);
      for (const off of [-0.4, 0, 0.4]) {
        ctx.beginPath();
        ctx.ellipse(sx, sy + off * r, r * 1.05, r * 0.16, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
    // Ring for the Vault World: it must read as a destination.
    if (body.id === 'vault') {
      ctx.strokeStyle = '#ffd75e';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(sx, sy, r * 1.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Name + state label.
    ctx.fillStyle = body.scanned ? '#e8ecff' : '#9aa3c7';
    ctx.font = `600 ${Math.max(11, 13 * cam.scale)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(body.scanned ? body.name : '??? Unknown body', sx, sy - r - 10);
    if (body.scanned && !body.surveyed) {
      ctx.fillStyle = '#ffd75e';
      ctx.font = `${Math.max(10, 11 * cam.scale)}px system-ui, sans-serif`;
      if (body.id === 'vault') {
        const left = vaultSealRemaining(state);
        ctx.fillText(left > 0 ? `SEALED — survey ${left} more site${left === 1 ? '' : 's'}` : 'VAULT — survey to finish', sx, sy + r + 18);
      } else {
        ctx.fillText('Hold E to survey', sx, sy + r + 18);
      }
    }
    if (body.surveyed) {
      ctx.fillStyle = '#7be495';
      ctx.font = `${Math.max(10, 11 * cam.scale)}px system-ui, sans-serif`;
      ctx.fillText('✓ Surveyed', sx, sy + r + 18);
    }
    // Survey progress ring.
    if (body.surveyProgress > 0 && !body.surveyed) {
      ctx.strokeStyle = '#7be495';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 8, -Math.PI / 2, -Math.PI / 2 + (body.surveyProgress / 4) * Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawStation(state, cam) {
    const [sx, sy] = toScreen(cam, state.station.x, state.station.y);
    const r = state.station.radius * cam.scale;
    ctx.strokeStyle = '#7fd4ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#cfe9ff';
    ctx.font = `600 ${Math.max(11, 13 * cam.scale)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('FARLIGHT STATION', sx, sy - r - 10);
    ctx.fillStyle = '#7fd4ff';
    ctx.font = `${Math.max(10, 11 * cam.scale)}px system-ui, sans-serif`;
    ctx.fillText('Refuel here', sx, sy + r + 18);
  }

  function drawAsteroid(cam, rock) {
    const [sx, sy] = toScreen(cam, rock.x, rock.y);
    const r = rock.r * cam.scale;
    if (sx < -r || sx > canvas.width + r || sy < -r || sy > canvas.height + r) return;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rock.rot);
    ctx.fillStyle = '#6d6a63';
    ctx.strokeStyle = '#9a948a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const rr = r * (0.75 + ((i * 37) % 10) / 40);
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawShip(state, cam) {
    const ship = state.ship;
    const [sx, sy] = toScreen(cam, ship.x, ship.y);
    const blink = ship.invuln > 0 && Math.floor(state.missionTime * 10) % 2 === 0;
    if (blink) return;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ship.angle);
    // Engine flame when thrusting.
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 30) {
      const flame = 10 + Math.random() * 8 + speed * 0.03;
      const fg = ctx.createLinearGradient(-14, 0, -14 - flame, 0);
      fg.addColorStop(0, '#ffb347');
      fg.addColorStop(1, '#ff6b4a00');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-12, -5);
      ctx.lineTo(-14 - flame, 0);
      ctx.lineTo(-12, 5);
      ctx.closePath();
      ctx.fill();
    }
    // Hull: a dart with gold trim.
    ctx.fillStyle = '#dfe6f2';
    ctx.strokeStyle = '#ffd75e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2b6cb0';
    ctx.beginPath();
    ctx.arc(4, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Low-fuel warning ring.
    if (ship.fuel < 20) {
      ctx.strokeStyle = Math.floor(state.missionTime * 4) % 2 === 0 ? '#ff5b4a' : '#ff5b4a66';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 26, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawPulses(state, cam) {
    for (const pulse of state.pulses) {
      const [sx, sy] = toScreen(cam, pulse.x, pulse.y);
      ctx.strokeStyle = `rgba(127,212,255,${0.7 * (pulse.ttl / pulse.max)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, pulse.r * cam.scale, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawParticles(state, cam) {
    for (const part of state.particles) {
      const [sx, sy] = toScreen(cam, part.x, part.y);
      ctx.globalAlpha = Math.max(0, part.life / part.max);
      ctx.fillStyle = part.color;
      ctx.beginPath();
      ctx.arc(sx, sy, part.r * cam.scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawFloats(state, cam) {
    ctx.textAlign = 'center';
    for (const f of state.floats) {
      const [sx, sy] = toScreen(cam, f.x, f.y);
      ctx.globalAlpha = Math.max(0, f.life / f.max);
      ctx.fillStyle = '#ffd75e';
      ctx.font = `700 ${15 * cam.scale}px system-ui, sans-serif`;
      ctx.fillText(f.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }

  function bar(x, y, w, h, frac, color, bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  }

  function drawHud(state, screen) {
    const w = canvas.width;
    const h = canvas.height;
    const s = Math.min(w / VIEW_W, h / VIEW_H);
    const pad = 16 * s;
    ctx.textBaseline = 'alphabetic';
    // Top-left: hull pips + fuel.
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8ecff';
    ctx.font = `700 ${15 * s}px system-ui, sans-serif`;
    ctx.fillText('HULL', pad, pad + 14 * s);
    for (let i = 0; i < SHIP.hullMax; i += 1) {
      ctx.fillStyle = i < state.ship.hull ? '#ff6b6b' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(pad + 58 * s + i * 24 * s, pad + 4 * s);
      ctx.lineTo(pad + 66 * s + i * 24 * s, pad + 16 * s);
      ctx.lineTo(pad + 50 * s + i * 24 * s, pad + 16 * s);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#e8ecff';
    ctx.fillText('FUEL', pad, pad + 44 * s);
    bar(pad + 58 * s, pad + 32 * s, 140 * s, 12 * s,
      state.ship.fuel / SHIP.fuelMax,
      state.ship.fuel < 20 ? '#ff5b4a' : '#ffb347', 'rgba(255,255,255,0.12)');
    ctx.fillStyle = '#ffd9a0';
    ctx.font = `${13 * s}px system-ui, sans-serif`;
    ctx.fillText(`${Math.ceil(state.ship.fuel)}%`, pad + 206 * s, pad + 43 * s);
    // Top-centre: credits, big.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd75e';
    ctx.font = `800 ${30 * s}px system-ui, sans-serif`;
    ctx.fillText(`${state.credits.toLocaleString('en-US')} cr`, w / 2, pad + 26 * s);
    ctx.fillStyle = '#c9d2f2';
    ctx.font = `${13 * s}px system-ui, sans-serif`;
    ctx.fillText(
      `ORE ${state.resources.ore} · BIO ${state.resources.bio} · DATA ${state.resources.data} · RELIC ${state.resources.relic}`,
      w / 2, pad + 48 * s,
    );
    // Top-right: clock + discoveries.
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e8ecff';
    ctx.font = `700 ${15 * s}px system-ui, sans-serif`;
    ctx.fillText(`⏱ ${formatClock(state)}`, w - pad, pad + 14 * s);
    ctx.fillStyle = '#7be495';
    ctx.font = `${13 * s}px system-ui, sans-serif`;
    ctx.fillText(`◆ ${state.discoveries} / 12 discovered`, w - pad, pad + 36 * s);
    // Right: expedition log.
    const logW = 300 * s;
    const logX = w - pad - logW;
    const logY = pad + 64 * s;
    ctx.fillStyle = 'rgba(5,8,18,0.72)';
    ctx.fillRect(logX, logY, logW, 190 * s);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.strokeRect(logX + 0.5, logY + 0.5, logW, 190 * s);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd75e';
    ctx.font = `700 ${13 * s}px system-ui, sans-serif`;
    ctx.fillText('EXPEDITION LOG', logX + 10 * s, logY + 20 * s);
    ctx.font = `${12 * s}px system-ui, sans-serif`;
    const entries = state.log.slice(-7);
    entries.forEach((entry, i) => {
      ctx.fillStyle = i === entries.length - 1 ? '#ffffff' : '#aab3d6';
      const line = entry.text.length > 52 ? entry.text.slice(0, 51) + '…' : entry.text;
      ctx.fillText(line, logX + 10 * s, logY + 42 * s + i * 20 * s, logW - 20 * s);
    });
    // Bottom-left: minimap.
    const mapW = 220 * s;
    const mapH = (220 * WORLD.height) / WORLD.width * s;
    const mapX = pad;
    const mapY = h - pad - mapH;
    ctx.fillStyle = 'rgba(5,8,18,0.72)';
    ctx.fillRect(mapX, mapY, mapW, mapH);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.strokeRect(mapX + 0.5, mapY + 0.5, mapW, mapH);
    const mx = (x) => mapX + (x / WORLD.width) * mapW;
    const my = (y) => mapY + (y / WORLD.height) * mapH;
    ctx.fillStyle = '#7fd4ff';
    ctx.beginPath();
    ctx.arc(mx(state.station.x), my(state.station.y), 3, 0, Math.PI * 2);
    ctx.fill();
    for (const body of [...state.planets, ...state.anomalies, state.vault]) {
      ctx.fillStyle = body.surveyed ? '#7be495' : body.scanned ? body.color : '#5a6285';
      ctx.beginPath();
      ctx.arc(mx(body.x), my(body.y), body.id === 'vault' ? 5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mx(state.ship.x), my(state.ship.y), 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(mx(camera(state).x), my(camera(state).y), (camera(state).vw / WORLD.width) * mapW, (camera(state).vh / WORLD.height) * mapH);
    ctx.fillStyle = '#c9d2f2';
    ctx.font = `${11 * s}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('SYSTEM MAP', mapX, mapY - 6 * s);
    // Bottom-centre: contextual hint.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#c9d2f2';
    ctx.font = `${13 * s}px system-ui, sans-serif`;
    let hint = 'WASD fly · Click scan · E survey · Space boost';
    if (state.surveyTarget) hint = 'Hold E — surveying…';
    else if (state.ship.fuel < 20) hint = 'LOW FUEL — return to Farlight Station or a gas giant!';
    ctx.fillText(hint, w / 2, h - pad - 4 * s);
    if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(5,8,18,0.66)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${42 * s}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', w / 2, h / 2 - 8 * s);
      ctx.fillStyle = '#c9d2f2';
      ctx.font = `${16 * s}px system-ui, sans-serif`;
      ctx.fillText('P or Esc to resume', w / 2, h / 2 + 24 * s);
    }
  }

  function drawTitle(state, best) {
    const w = canvas.width;
    const h = canvas.height;
    const s = Math.min(w / VIEW_W, h / VIEW_H);
    ctx.fillStyle = 'rgba(5,8,18,0.55)';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd75e';
    ctx.font = `800 ${64 * s}px system-ui, sans-serif`;
    ctx.fillText('FARLIGHT SURVEY', w / 2, h * 0.30);
    ctx.fillStyle = '#e8ecff';
    ctx.font = `300 ${22 * s}px system-ui, sans-serif`;
    ctx.fillText('Chart the unknown. Bring back what the dark is hiding.', w / 2, h * 0.30 + 38 * s);
    ctx.fillStyle = '#c9d2f2';
    ctx.font = `${16 * s}px system-ui, sans-serif`;
    ctx.fillText('Fly with WASD or arrows · Click to scan · Hold E to survey · Space to boost', w / 2, h * 0.52);
    ctx.fillText('Fuel is life: refuel at Farlight Station or a gas giant. Find the Vault World.', w / 2, h * 0.52 + 26 * s);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${20 * s}px system-ui, sans-serif`;
    ctx.fillText('Press Enter or click to launch', w / 2, h * 0.66);
    if (best > 0) {
      ctx.fillStyle = '#ffd75e';
      ctx.font = `${15 * s}px system-ui, sans-serif`;
      ctx.fillText(`Best expedition: ${best.toLocaleString('en-US')} cr`, w / 2, h * 0.66 + 30 * s);
    }
    ctx.fillStyle = '#8a93b8';
    ctx.font = `${13 * s}px system-ui, sans-serif`;
    ctx.fillText('12 worlds to survey · M mute · P pause', w / 2, h * 0.66 + 58 * s);
  }

  function drawOver(state, best) {
    const w = canvas.width;
    const h = canvas.height;
    const s = Math.min(w / VIEW_W, h / VIEW_H);
    ctx.fillStyle = 'rgba(5,8,18,0.68)';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    const complete = state.phase === 'complete';
    ctx.fillStyle = complete ? '#ffd75e' : '#ff6b6b';
    ctx.font = `800 ${52 * s}px system-ui, sans-serif`;
    ctx.fillText(
      complete ? 'MISSION COMPLETE' : state.phase === 'stranded' ? 'STRANDED' : 'SHIP LOST',
      w / 2, h * 0.32,
    );
    ctx.fillStyle = '#e8ecff';
    ctx.font = `${20 * s}px system-ui, sans-serif`;
    ctx.fillText(
      complete
        ? `Rank: ${rankFor(state.discoveries)} — the Vault World is open.`
        : state.phase === 'stranded'
          ? 'Out of fuel, adrift in the dark.'
          : 'The SS Farlight is gone.',
      w / 2, h * 0.32 + 36 * s,
    );
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${26 * s}px system-ui, sans-serif`;
    ctx.fillText(`Final score: ${state.credits.toLocaleString('en-US')} cr`, w / 2, h * 0.50);
    ctx.fillStyle = '#c9d2f2';
    ctx.font = `${16 * s}px system-ui, sans-serif`;
    ctx.fillText(
      `${state.discoveries} / 12 discovered · ${formatClock(state)} mission time · Best ${Math.max(best, state.credits).toLocaleString('en-US')} cr`,
      w / 2, h * 0.50 + 30 * s,
    );
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${18 * s}px system-ui, sans-serif`;
    ctx.fillText('Press R or Enter to fly again', w / 2, h * 0.66);
  }

  function draw(state, screen, best) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cam = camera(state);
    drawBackground(state, cam);
    ctx.save();
    drawStation(state, cam);
    for (const body of [...state.planets, ...state.anomalies, state.vault]) drawPlanet(state, cam, body);
    for (const rock of state.asteroids) drawAsteroid(cam, rock);
    drawPulses(state, cam);
    drawParticles(state, cam);
    drawShip(state, cam);
    drawFloats(state, cam);
    ctx.restore();
    // Vignette.
    const vg = ctx.createRadialGradient(
      canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) * 0.45,
      canvas.width / 2, canvas.height / 2, Math.max(canvas.width, canvas.height) * 0.75,
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_OVER) drawOver(state, best);
    else drawHud(state, screen);
  }

  return { draw, resize };
}
