/*
 * sound.js — tiny beeps generated with the Web Audio API (no audio files).
 * Driven purely by the events physics.step() returns.
 */
(function (root) {
  'use strict';

  function createSound() {
    let ctx = null;
    let enabled = true;

    function beep(freq, duration = 0.06, type = 'square', volume = 0.06) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!enabled || !AC) return; // no Web Audio support: stay silent, never break the game
      // Browsers only allow audio after a user gesture, so create lazily.
      ctx = ctx || new AC();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    }

    const SOUNDS = {
      wall: () => beep(300),
      paddle: () => beep(520),
      serve: () => beep(700, 0.04, 'sine'),
      score: () => beep(180, 0.25, 'sawtooth'),
      gameover: () => { beep(440, 0.15, 'triangle'); setTimeout(() => beep(660, 0.3, 'triangle'), 160); },
    };

    return {
      onEvents(events) {
        for (const e of events) if (SOUNDS[e.type]) SOUNDS[e.type]();
      },
      setEnabled(v) { enabled = v; },
    };
  }

  (root.Pong = root.Pong || {}).sound = { createSound };
})(window);
