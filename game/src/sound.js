// FARLIGHT SURVEY — synthesised sound, WebAudio only, no audio files.
// Every effect is a few oscillators or a noise burst through a gain envelope.
// Mute toggles everything; the audio context starts on the first user gesture.
export function createSound() {
  let ctx = null;
  let muted = false;
  let thrustNodes = null;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    osc.connect(g).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur + 0.02);
  }

  function noise(dur, gain, filterFreq) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const g = ac.createGain();
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    src.connect(filter).connect(g).connect(ac.destination);
    src.start();
  }

  return {
    unlock() { ensure(); },
    toggleMute() {
      muted = !muted;
      if (muted) this.stopThrust();
      return muted;
    },
    get muted() { return muted; },
    scan() { tone(880, 0.35, 'sine', 0.12, 1760); tone(1320, 0.2, 'sine', 0.06, 1980); },
    survey() {
      tone(523, 0.16, 'triangle', 0.14);
      setTimeout(() => tone(659, 0.16, 'triangle', 0.14), 110);
      setTimeout(() => tone(784, 0.3, 'triangle', 0.16), 220);
    },
    discovery() {
      tone(392, 0.2, 'triangle', 0.16);
      setTimeout(() => tone(523, 0.2, 'triangle', 0.16), 130);
      setTimeout(() => tone(659, 0.2, 'triangle', 0.16), 260);
      setTimeout(() => tone(1046, 0.45, 'triangle', 0.18), 390);
    },
    hit() { noise(0.3, 0.25, 900); tone(120, 0.25, 'sawtooth', 0.14, 60); },
    refuel() { tone(440, 0.25, 'sine', 0.1, 660); },
    over(win) {
      if (win) {
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.5, 'triangle', 0.16), i * 160));
      } else {
        tone(220, 0.8, 'sawtooth', 0.12, 55);
      }
    },
    startThrust() {
      if (muted || thrustNodes) return;
      const ac = ensure();
      if (!ac) return;
      const osc = ac.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 52;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 220;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.05, ac.currentTime + 0.15);
      osc.connect(filter).connect(g).connect(ac.destination);
      osc.start();
      thrustNodes = { osc, g };
    },
    stopThrust() {
      if (!thrustNodes || !ctx) return;
      const { osc, g } = thrustNodes;
      thrustNodes = null;
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.1);
      osc.stop(ctx.currentTime + 0.15);
    },
  };
}
