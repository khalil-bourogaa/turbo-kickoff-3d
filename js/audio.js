window.TK = window.TK || {};

(function (TK) {
  let ctx = null, master = null;
  let engineOsc1 = null, engineOsc2 = null, engineGain = null;
  let jetGain = null, jetFilter = null;
  let noiseBuf = null;
  let muted = false;

  function makeNoiseBuffer(audioCtx) {
    const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 1.5, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function init() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);
    noiseBuf = makeNoiseBuffer(ctx);

    // Dual-oscillator car engine (warm saw + sub triangle)
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 520;
    engFilter.Q.value = 1.6;

    engineOsc1 = ctx.createOscillator();
    engineOsc1.type = 'sawtooth';
    engineOsc1.frequency.value = 60;

    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'triangle';
    engineOsc2.frequency.value = 30;

    engineOsc1.connect(engFilter);
    engineOsc2.connect(engFilter);
    engFilter.connect(engineGain).connect(master);
    engineOsc1.start();
    engineOsc2.start();

    // Boost jet noise loop
    const jetSrc = ctx.createBufferSource();
    jetSrc.buffer = noiseBuf;
    jetSrc.loop = true;
    jetFilter = ctx.createBiquadFilter();
    jetFilter.type = 'bandpass';
    jetFilter.frequency.value = 900;
    jetFilter.Q.value = 0.85;
    jetGain = ctx.createGain();
    jetGain.gain.value = 0;
    jetSrc.connect(jetFilter).connect(jetGain).connect(master);
    jetSrc.start();
  }

  function tone(freq, dur, type = 'sine', vol = 0.08, endFreq = null) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.01);
  }

  function noiseBurst(dur, freq, q, vol) {
    if (!ctx || muted || !noiseBuf) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(freq, t);
    flt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt).connect(g).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  TK.Audio = {
    init,
    setMuted(m) {
      muted = !!m;
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.03);
    },
    isMuted() { return muted; },

    updateLoop(speed, isBoosting, isSupersonic, quiet) {
      if (!ctx || !master) return;
      const t = ctx.currentTime;
      master.gain.setTargetAtTime(quiet || muted ? 0 : 0.85, t, 0.04);
      if (quiet || muted) return;
      // Simulate 4 gears for sporty engine rev feel
      const gearMod = (speed % 11) * 3.8 + speed * 2.1;
      const baseFreq = 52 + gearMod + (isBoosting ? 24 : 0);
      engineOsc1.frequency.setTargetAtTime(baseFreq, t, 0.04);
      engineOsc2.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.04);
      engineGain.gain.setTargetAtTime(0.032 + Math.min(speed / 60, 0.03), t, 0.05);

      jetGain.gain.setTargetAtTime(isBoosting ? 0.13 : (isSupersonic ? 0.04 : 0), t, 0.04);
      jetFilter.frequency.setTargetAtTime(isSupersonic ? 1550 : 950, t, 0.06);
    },

    hit(vel) {
      const p = TK.clamp(vel / 45, 0.15, 1);
      tone(110 + p * 160, 0.14, 'triangle', 0.06 + p * 0.12, 55);
      noiseBurst(0.09, 600 + p * 800, 1.2, 0.05 + p * 0.09);
    },

    wallThud(vel) {
      const p = TK.clamp(vel / 40, 0.1, 0.7);
      tone(85, 0.09, 'sine', 0.04 * p, 42);
    },

    jump() {
      tone(190, 0.11, 'square', 0.045, 340);
    },

    flip() {
      tone(280, 0.14, 'sawtooth', 0.055, 580);
      noiseBurst(0.14, 1400, 1.5, 0.07);
    },

    supersonicBoom() {
      tone(140, 0.25, 'sine', 0.11, 55);
      noiseBurst(0.24, 1800, 0.7, 0.12);
    },

    pad(big) {
      if (big) {
        tone(523.25, 0.12, 'sine', 0.06, 783.99);
        setTimeout(() => tone(783.99, 0.14, 'triangle', 0.055), 55);
      } else {
        tone(480, 0.07, 'sine', 0.035, 620);
      }
    },

    countdown(go) {
      if (go) {
        tone(783.99, 0.28, 'triangle', 0.09);
        tone(1046.5, 0.32, 'sine', 0.07);
      } else {
        tone(440, 0.14, 'triangle', 0.07);
      }
    },

    medal() {
      tone(659.25, 0.1, 'triangle', 0.05);
      setTimeout(() => tone(880, 0.16, 'triangle', 0.05), 70);
    },

    demo() {
      tone(110, 0.45, 'sawtooth', 0.14, 30);
      noiseBurst(0.45, 380, 0.6, 0.22);
    },

    goalHorn() {
      // Stadium horn brass chord + crowd roar
      [146.83, 220, 293.66, 369.99].forEach(f => tone(f, 1.4, 'sawtooth', 0.052));
      noiseBurst(1.6, 1100, 0.45, 0.14);
    }
  };

  addEventListener('pointerdown', init);
  addEventListener('keydown', init);
})(window.TK);
