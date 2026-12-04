// FARLIGHT SURVEY — keyboard and mouse input. The world reads a plain
// object each step ({up, down, left, right, boost, scan, survey, ...}) so the
// headless self-check and the screenshot autopilot can drive the same world
// without a browser. In the browser, createInput wires the real devices to
// that same shape, and takeActions drains one-shot actions (confirm, pause,
// mute) so a held key fires once per press.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

/** The neutral input state: no keys, no buttons, aim at the ship. */
export function createInput() {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    scan: false,
    survey: false,
    mouseX: 0,
    mouseY: 0,
    mouseDown: false,
    actions: 0,
  };
}

/**
 * Wire keyboard + mouse on `canvas` into a fresh input state. `onResize` is
 * called with the canvas's CSS size whenever the window changes, so mouse
 * coordinates stay in canvas pixels. Returns { input, takeActions }.
 */
export function createBrowserInput(canvas) {
  const input = createInput();
  let actions = 0;
  let cssWidth = 1;
  let cssHeight = 1;

  function trackSize() {
    const rect = canvas.getBoundingClientRect();
    cssWidth = Math.max(1, rect.width);
    cssHeight = Math.max(1, rect.height);
  }
  trackSize();
  window.addEventListener('resize', trackSize);

  const keys = new Set();
  function syncKeys() {
    input.up = keys.has('ArrowUp') || keys.has('KeyW');
    input.down = keys.has('ArrowDown') || keys.has('KeyS');
    input.left = keys.has('ArrowLeft') || keys.has('KeyA');
    input.right = keys.has('ArrowRight') || keys.has('KeyD');
    input.boost = keys.has('Space');
    input.survey = keys.has('KeyE');
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Enter' || event.code === 'KeyR') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    if (event.code === 'KeyM') actions |= ACTION_MUTE;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    syncKeys();
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
    syncKeys();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    syncKeys();
    input.mouseDown = false;
  });

  function trackMouse(event) {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = ((event.clientX - rect.left) / rect.width) * canvas.width;
    input.mouseY = ((event.clientY - rect.top) / rect.height) * canvas.height;
  }
  canvas.addEventListener('mousemove', trackMouse);
  canvas.addEventListener('mousedown', (event) => {
    trackMouse(event);
    input.mouseDown = true;
    input.scan = true;
    if (event.button === 0) actions |= ACTION_CONFIRM;
  });
  canvas.addEventListener('mouseup', () => {
    input.mouseDown = false;
    input.scan = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    input,
    takeActions() {
      const out = actions;
      actions = 0;
      return out;
    },
  };
}
