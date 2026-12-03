// Every sound is synthesised with WebAudio — no audio files, no network. Engine
// hum follows speed, tyres hiss on a drift, and the countdown, lap and finish
// chimes are short oscillator phrases. Everything is guarded: if the browser has
// no audio, the game plays silent.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let skidSource = null;
  let skidGain = null;
  let skidFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return ctx !== null;
    started = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      // Engine: two detuned saws through a low-pass, quiet.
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
      const len = ctx.sampleRate * 1;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      skidSource = ctx.createBufferSource();
      skidSource.buffer = buffer;
      skidSource.loop = true;
      skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidFilter.Q.value = 1.2;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSource.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function resume() {
    if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(freq, when, dur, type, vol) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, ctx.currentTime + when);
    gain.gain.linearRampToValueAtTime(vol || 0.12, ctx.currentTime + when + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + dur + 0.05);
  }

  return {
    /** Call from any user gesture; browsers need one before sound may play. */
    unlock() {
      resume();
    },
    /** Engine hum and skid, called every frame: ratio 0..1 is speed, drift is boolean. */
    drive(ratio, drifting, racing) {
      if (!ctx || muted) return;
      const target = racing ? 0.045 + ratio * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      const freq = 55 + ratio * 165;
      engineOsc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.06);
      engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, ctx.currentTime, 0.06);
      engineFilter.frequency.setTargetAtTime(500 + ratio * 1400, ctx.currentTime, 0.1);
      skidGain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, ctx.currentTime, 0.05);
    },
    /** Countdown beep: 3/2/1 low, 0 (GO) high. */
    beep(n) {
      if (!ctx || muted) return;
      tone(n === 0 ? 1320 : 880, 0, n === 0 ? 0.35 : 0.14, 'square', 0.14);
    },
    /** A lap completed: two-note chime. */
    lap() {
      tone(1046, 0, 0.12, 'sine', 0.14);
      tone(1318, 0.1, 0.2, 'sine', 0.14);
    },
    /** Race finished: a little rising arpeggio. */
    fanfare() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.28, 'triangle', 0.16));
    },
    /** Wall scrape: a short noise thud. */
    thud() {
      if (!ctx || muted) return;
      tone(90, 0, 0.18, 'sawtooth', 0.2);
    },
    toggleMute() {
      muted = !muted;
      if (ctx) {
        engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
        skidGain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      }
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
