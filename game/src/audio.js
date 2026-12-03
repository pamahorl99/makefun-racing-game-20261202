// Synthesised sound for Ember Coast Grand Prix: no audio files, everything is
// built with the Web Audio API — an engine hum that follows speed, tyre skid
// noise, countdown beeps and a lap chime. Silent until the player interacts
// (browsers require a gesture), and fully guarded so headless runs never crash.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let skidGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
    } catch {
      return false;
    }
    // Engine: two detuned saws through a low-pass filter.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 700;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    // Skid: looped white noise through a band-pass.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.8;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(band);
    band.connect(skidGain);
    skidGain.connect(ctx.destination);
    noise.start();
    started = true;
    return true;
  }

  /** Call from any user gesture (key, click) to unlock audio. */
  function unlock() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') void ctx.resume();
  }

  function beep(freq, duration, when = 0, volume = 0.18, type = 'sine') {
    if (!ctx || muted) return;
    try {
      const t = ctx.currentTime + when;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + duration + 0.05);
    } catch {
      // Audio is decoration; never break the game.
    }
  }

  return {
    unlock,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
      return muted;
    },
    /** Engine + skid follow the player's car every frame. */
    update(speedNorm, drifting, racing) {
      if (!ctx || muted || !started) return;
      try {
        const rpm = 55 + speedNorm * 165;
        engineOsc.frequency.value = rpm;
        engineOsc2.frequency.value = rpm * 1.5 + 3;
        engineFilter.frequency.value = 500 + speedNorm * 1600;
        engineGain.gain.setTargetAtTime(racing ? 0.045 + speedNorm * 0.05 : 0.015, ctx.currentTime, 0.08);
        skidGain.gain.setTargetAtTime(drifting && racing ? 0.06 : 0, ctx.currentTime, 0.05);
      } catch {
        // Ignore audio errors mid-race.
      }
    },
    countBeep(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.16, 0, final ? 0.22 : 0.16, 'square');
    },
    lapChime() {
      beep(660, 0.12, 0, 0.16);
      beep(880, 0.12, 0.1, 0.16);
      beep(1320, 0.22, 0.2, 0.16);
    },
    finishFanfare() {
      [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.25, i * 0.13, 0.18, 'triangle'));
    },
    scrape() {
      beep(180, 0.08, 0, 0.1, 'sawtooth');
    },
  };
}
