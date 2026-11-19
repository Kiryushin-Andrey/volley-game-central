/*
 * input.js — turns keyboard / mouse / touch into intents (-1..1).
 *
 * It only *records* what the player wants. Nothing moves here; main.js asks
 * for the intents once per physics tick and hands them to physics.step().
 */
(function (root) {
  'use strict';

  const KEYS = {
    leftUp: ['KeyW'],
    leftDown: ['KeyS'],
    rightUp: ['ArrowUp'],
    rightDown: ['ArrowDown'],
    start: ['Space', 'Enter'],
    pause: ['KeyP', 'Escape'],
  };

  function createInput(canvas, courtWidth, courtHeight) {
    const down = new Set();
    const pointers = new Map(); // pointerId -> court y, for mouse & multi-touch
    const listeners = { start: [], pause: [] };
    let enabled = true;

    const has = (names) => names.some((k) => down.has(k));
    const emit = (name) => listeners[name].forEach((fn) => fn());

    function toCourt(ev) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / rect.width) * courtWidth,
        y: ((ev.clientY - rect.top) / rect.height) * courtHeight,
      };
    }

    window.addEventListener('keydown', (ev) => {
      if (!enabled) return;
      const all = Object.values(KEYS).flat();
      if (all.includes(ev.code)) ev.preventDefault(); // stop arrows/space scrolling the page
      if (ev.repeat) return;
      down.add(ev.code);
      if (KEYS.start.includes(ev.code)) emit('start');
      if (KEYS.pause.includes(ev.code)) emit('pause');
    });
    window.addEventListener('keyup', (ev) => down.delete(ev.code));
    window.addEventListener('blur', () => down.clear());

    const track = (ev) => {
      if (!enabled) return;
      if (ev.pointerType === 'mouse' || ev.buttons || ev.type === 'pointerdown') pointers.set(ev.pointerId, toCourt(ev));
    };
    canvas.addEventListener('pointerdown', (ev) => {
      track(ev);
      emit('start');
    });
    canvas.addEventListener('pointermove', track);
    const release = (ev) => { if (ev.pointerType !== 'mouse') pointers.delete(ev.pointerId); };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', (ev) => pointers.delete(ev.pointerId));

    /** Convert a desired y into an intent, the same way for every pointer. */
    function towards(targetY, paddle, cfg) {
      const delta = targetY - (paddle.y + cfg.paddleHeight / 2);
      return Math.abs(delta) < 3 ? 0 : Math.max(-1, Math.min(1, delta / 30));
    }

    function keyAxis(up, down_) {
      return (has(down_) ? 1 : 0) - (has(up) ? 1 : 0);
    }

    /**
     * mode: '1p' -> the human is the left paddle and may use any keys/pointer.
     *       '2p' -> W/S + left half of the screen vs arrows + right half.
     */
    function intents(state, mode) {
      const { cfg } = state;
      let left = 0;
      let right = 0;
      if (mode === '1p') {
        left = keyAxis([...KEYS.leftUp, ...KEYS.rightUp], [...KEYS.leftDown, ...KEYS.rightDown]);
        for (const p of pointers.values()) if (left === 0) left = towards(p.y, state.left, cfg);
      } else {
        left = keyAxis(KEYS.leftUp, KEYS.leftDown);
        right = keyAxis(KEYS.rightUp, KEYS.rightDown);
        for (const p of pointers.values()) {
          if (p.x < cfg.width / 2 && left === 0) left = towards(p.y, state.left, cfg);
          if (p.x >= cfg.width / 2 && right === 0) right = towards(p.y, state.right, cfg);
        }
      }
      return { left, right };
    }

    return {
      intents,
      on: (name, fn) => listeners[name].push(fn),
      setEnabled(v) {
        enabled = v;
        if (!v) { down.clear(); pointers.clear(); }
      },
    };
  }

  (root.Pong = root.Pong || {}).input = { KEYS, createInput };
})(window);
