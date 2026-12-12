// Emberlight Maze — WebAudio bleeps generated in code. No audio files.
// The context is created only after a user gesture (browser autoplay rule).
(function (root) {
  'use strict';
  var ctx = null;
  var muted = false;

  function ensure() {
    if (!ctx) {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (muted || !ctx) return;
    var t0 = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol || 0.08, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  var sounds = {
    step: function () { tone(180 + Math.random() * 40, 0.05, 'triangle', 0.015); },
    ember: function () { tone(880, 0.12, 'sine', 0.06, 1320); },
    oil: function () { tone(320, 0.18, 'sine', 0.07, 520); tone(640, 0.14, 'sine', 0.05, 760, 0.08); },
    key: function () { tone(1175, 0.1, 'square', 0.03); tone(1568, 0.16, 'square', 0.03, null, 0.09); },
    door: function () { tone(140, 0.35, 'sawtooth', 0.05, 70); tone(523, 0.2, 'triangle', 0.06, null, 0.12); },
    locked: function () { tone(110, 0.12, 'square', 0.05); tone(98, 0.14, 'square', 0.05, null, 0.1); },
    pulse: function () { tone(240, 0.5, 'sine', 0.09, 980); },
    hurt: function () { tone(420, 0.3, 'sawtooth', 0.09, 90); },
    shadeNear: function () { tone(90, 0.4, 'sine', 0.05, 65); },
    clear: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.22, 'triangle', 0.08, null, i * 0.11); }); },
    over: function () { [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0.3, 'triangle', 0.08, null, i * 0.16); }); },
    click: function () { tone(660, 0.06, 'triangle', 0.04); }
  };

  root.EMAudio = {
    unlock: function () { ensure(); },
    play: function (name) { if (sounds[name]) sounds[name](); },
    toggleMute: function () { muted = !muted; return muted; },
    isMuted: function () { return muted; }
  };
})(window);
