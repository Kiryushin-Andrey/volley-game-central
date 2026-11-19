/*
 * main.js — wires everything together and runs the game loop.
 *
 *   requestAnimationFrame ──► accumulate real time
 *        while accumulator >= TICK:            (fixed 1/120 s physics ticks)
 *            intents = input (+ AI for the right paddle in 1-player mode)
 *            events  = physics.step(state, intents, TICK)
 *            render/sound react to events
 *        render.draw(state)                     (once per screen refresh)
 *
 * A fixed tick means the game plays identically on 60 Hz and 144 Hz screens.
 */
(function (root) {
  'use strict';

  const { physics, ai, input: inputMod, render: renderMod, sound: soundMod } = root.Pong;

  const TICK = 1 / 120; // seconds of game time per physics step
  const MAX_FRAME = 0.25; // ignore huge gaps (e.g. tab was in background)

  function createGame(canvas, controls) {
    const state = physics.createState();
    const cfg = state.cfg;
    const input = inputMod.createInput(canvas, cfg.width, cfg.height);
    const renderer = renderMod.createRenderer(canvas, cfg);
    const sound = soundMod.createSound();
    const view = { mode: '1p', debug: false, aiTarget: null, fps: 60 };
    let brain = ai.createBrain('normal');
    let active = true; // false while the "How it works" tab is open
    let last = performance.now();
    let acc = 0;
    const phaseListeners = [];
    let lastPhase = state.phase;

    // ---- discrete actions (not per-tick) ----
    input.on('start', () => {
      if (state.phase === 'menu' || state.phase === 'over') physics.startMatch(state);
      else if (state.phase === 'paused') physics.togglePause(state);
    });
    input.on('pause', () => physics.togglePause(state));

    // ---- one fixed-size physics tick ----
    function tick() {
      const intents = input.intents(state, view.mode);
      if (view.mode === '1p') {
        const decision = ai.decide(state, 'right', brain);
        intents.right = decision.intent;
        view.aiTarget = decision.targetY;
      } else {
        view.aiTarget = null;
      }
      const events = physics.step(state, intents, TICK);
      if (events.length) {
        renderer.onEvents(events);
        sound.onEvents(events);
      }
    }

    // ---- one screen refresh ----
    function frame(now) {
      const frameDt = Math.min((now - last) / 1000, MAX_FRAME);
      last = now;
      view.fps = view.fps * 0.95 + (frameDt > 0 ? 1 / frameDt : 60) * 0.05;
      if (active) {
        acc += frameDt;
        while (acc >= TICK) {
          tick();
          acc -= TICK;
        }
        renderer.draw(state, view, frameDt);
      }
      if (state.phase !== lastPhase) {
        lastPhase = state.phase;
        phaseListeners.forEach((fn) => fn(state.phase));
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    // ---- toolbar controls ----
    function resetToMenu() {
      const fresh = physics.createState();
      Object.assign(state, fresh, { cfg }); // keep the same object so references stay valid
      brain = ai.createBrain(controls.difficulty.value);
    }
    controls.mode.addEventListener('change', () => {
      view.mode = controls.mode.value;
      controls.difficulty.disabled = view.mode !== '1p';
      resetToMenu();
    });
    controls.difficulty.addEventListener('change', () => { brain.level = controls.difficulty.value; });
    controls.debug.addEventListener('change', () => { view.debug = controls.debug.checked; });
    controls.sound.addEventListener('change', () => sound.setEnabled(controls.sound.checked));
    controls.restart.addEventListener('click', () => { resetToMenu(); canvas.focus(); });

    return {
      state,
      view,
      /** Called by the tab switcher: pause the world while the user reads docs. */
      setActive(v) {
        active = v;
        input.setEnabled(v);
        if (!v && state.phase === 'play') physics.togglePause(state);
        last = performance.now();
        acc = 0;
      },
      onPhaseChange: (fn) => phaseListeners.push(fn),
      TICK,
    };
  }

  (root.Pong = root.Pong || {}).createGame = createGame;
})(window);
