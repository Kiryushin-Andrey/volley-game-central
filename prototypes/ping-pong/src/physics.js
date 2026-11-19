/*
 * physics.js — the pure game rules.
 *
 * No DOM, no canvas, no timers: everything here is "given the old state,
 * the players' intents and dt seconds, produce the new state". That makes it
 * unit-testable in Node (see tests/physics.test.js) and reusable by the
 * explainer tab, which calls these same functions for its interactive demos.
 */
(function (root) {
  'use strict';

  const CONFIG = Object.freeze({
    width: 800,
    height: 500,
    paddleWidth: 12,
    paddleHeight: 90,
    paddleMargin: 24, // distance from the wall to the paddle's outer edge
    paddleSpeed: 460, // px per second at full intent (|intent| = 1)
    ballRadius: 8,
    serveSpeed: 380, // px per second
    speedUpFactor: 1.06, // multiplier applied on every paddle hit
    maxBallSpeed: 950,
    maxBounceAngle: (60 * Math.PI) / 180, // hitting the very edge of a paddle
    serveDelay: 1.0, // seconds of countdown before the ball moves
    winScore: 7,
  });

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** Build a fresh game. `rng` is injectable so tests are deterministic. */
  function createState(options = {}) {
    const cfg = Object.assign({}, CONFIG, options.config);
    const midY = cfg.height / 2 - cfg.paddleHeight / 2;
    const state = {
      cfg,
      rng: options.rng || Math.random,
      phase: 'menu', // menu -> serve -> play -> (serve | over); play <-> paused
      left: { x: cfg.paddleMargin, y: midY, score: 0 },
      right: { x: cfg.width - cfg.paddleMargin - cfg.paddleWidth, y: midY, score: 0 },
      ball: { x: cfg.width / 2, y: cfg.height / 2, vx: 0, vy: 0 },
      serveTimer: 0,
      serveTo: options.rng && options.rng() < 0.5 ? 'left' : 'right',
      rally: 0, // paddle hits in the current point
      winner: null,
      time: 0,
    };
    return state;
  }

  /** menu/over -> serve. Resets the scores. */
  function startMatch(state) {
    state.left.score = 0;
    state.right.score = 0;
    state.winner = null;
    beginServe(state, state.rng() < 0.5 ? 'left' : 'right');
  }

  /** Put the ball in the middle and start the countdown towards `toward`. */
  function beginServe(state, toward) {
    const { cfg, ball } = state;
    state.phase = 'serve';
    state.serveTimer = cfg.serveDelay;
    state.serveTo = toward;
    state.rally = 0;
    ball.x = cfg.width / 2;
    ball.y = cfg.height / 2;
    ball.vx = 0;
    ball.vy = 0;
  }

  /** Launch the ball at a random, fairly flat angle towards `serveTo`. */
  function launchBall(state) {
    const { cfg, ball } = state;
    const angle = (state.rng() * 2 - 1) * (Math.PI / 6); // within ±30°
    const dir = state.serveTo === 'left' ? -1 : 1;
    ball.vx = dir * cfg.serveSpeed * Math.cos(angle);
    ball.vy = cfg.serveSpeed * Math.sin(angle);
    state.phase = 'play';
  }

  function togglePause(state) {
    if (state.phase === 'play') state.phase = 'paused';
    else if (state.phase === 'paused') state.phase = 'play';
  }

  /**
   * The heart of "how does the ball bounce off a paddle".
   * offset: where the ball hit, -1 = top edge, 0 = centre, +1 = bottom edge.
   * Returns the new velocity: the further from the centre, the steeper.
   */
  function bounceVelocity(offset, speed, dir, maxAngle = CONFIG.maxBounceAngle) {
    const angle = clamp(offset, -1, 1) * maxAngle;
    return { vx: dir * speed * Math.cos(angle), vy: speed * Math.sin(angle) };
  }

  function movePaddle(state, paddle, intent, dt) {
    const { cfg } = state;
    paddle.y = clamp(
      paddle.y + clamp(intent || 0, -1, 1) * cfg.paddleSpeed * dt,
      0,
      cfg.height - cfg.paddleHeight,
    );
  }

  /** Circle-vs-rectangle overlap test (ball against a paddle). */
  function hitsPaddle(state, paddle) {
    const { cfg, ball } = state;
    const nx = clamp(ball.x, paddle.x, paddle.x + cfg.paddleWidth);
    const ny = clamp(ball.y, paddle.y, paddle.y + cfg.paddleHeight);
    const dx = ball.x - nx;
    const dy = ball.y - ny;
    return dx * dx + dy * dy <= cfg.ballRadius * cfg.ballRadius;
  }

  /**
   * Move the ball a small distance and resolve collisions.
   * Called several times per frame (sub-steps) so a fast ball can never
   * jump over a paddle between two frames ("tunnelling").
   */
  function moveBall(state, dt, events) {
    const { cfg, ball } = state;
    const r = cfg.ballRadius;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    // 1. Top / bottom walls: mirror the vertical speed.
    if (ball.y - r < 0) {
      ball.y = r;
      ball.vy = Math.abs(ball.vy);
      events.push({ type: 'wall' });
    } else if (ball.y + r > cfg.height) {
      ball.y = cfg.height - r;
      ball.vy = -Math.abs(ball.vy);
      events.push({ type: 'wall' });
    }

    // 2. Paddles: only the paddle the ball is travelling towards can be hit,
    //    so the ball cannot get "stuck" inside a paddle bouncing back and forth.
    const side = ball.vx < 0 ? 'left' : 'right';
    const paddle = state[side];
    if (hitsPaddle(state, paddle)) {
      const centre = paddle.y + cfg.paddleHeight / 2;
      const offset = (ball.y - centre) / (cfg.paddleHeight / 2);
      const speed = Math.min(Math.hypot(ball.vx, ball.vy) * cfg.speedUpFactor, cfg.maxBallSpeed);
      const dir = side === 'left' ? 1 : -1;
      Object.assign(ball, bounceVelocity(offset, speed, dir, cfg.maxBounceAngle));
      // Push the ball out of the paddle so it starts the next sub-step clear.
      ball.x = side === 'left' ? paddle.x + cfg.paddleWidth + r : paddle.x - r;
      state.rally += 1;
      events.push({ type: 'paddle', side, offset });
    }

    // 3. Goals: the ball fully left the court.
    if (ball.x + r < 0) return 'right';
    if (ball.x - r > cfg.width) return 'left';
    return null;
  }

  function scorePoint(state, scorer, events) {
    state[scorer].score += 1;
    events.push({ type: 'score', side: scorer });
    if (state[scorer].score >= state.cfg.winScore) {
      state.phase = 'over';
      state.winner = scorer;
      events.push({ type: 'gameover', side: scorer });
    } else {
      // Serve towards the player who just conceded.
      beginServe(state, scorer === 'left' ? 'right' : 'left');
    }
  }

  /**
   * Advance the world by `dt` seconds.
   * intents: { left: -1..1, right: -1..1 }  (-1 = up, +1 = down)
   * Returns a list of events (wall / paddle / score / gameover) that the
   * renderer and sound effects react to. Physics never plays sounds itself.
   */
  function step(state, intents, dt) {
    const events = [];
    if (state.phase === 'menu' || state.phase === 'paused' || state.phase === 'over') return events;

    state.time += dt;
    movePaddle(state, state.left, intents.left, dt);
    movePaddle(state, state.right, intents.right, dt);

    if (state.phase === 'serve') {
      state.serveTimer -= dt;
      if (state.serveTimer <= 0) {
        launchBall(state);
        events.push({ type: 'serve' });
      }
      return events;
    }

    // phase === 'play'
    const speed = Math.hypot(state.ball.vx, state.ball.vy);
    const maxStep = state.cfg.ballRadius / 2; // never move more than half a radius at once
    const subSteps = Math.max(1, Math.ceil((speed * dt) / maxStep));
    for (let i = 0; i < subSteps; i++) {
      const scorer = moveBall(state, dt / subSteps, events);
      if (scorer) {
        scorePoint(state, scorer, events);
        break;
      }
    }
    return events;
  }

  const api = {
    CONFIG,
    clamp,
    createState,
    startMatch,
    beginServe,
    launchBall,
    togglePause,
    bounceVelocity,
    movePaddle,
    hitsPaddle,
    moveBall,
    scorePoint,
    step,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.Pong = root.Pong || {}).physics = api;
})(typeof window !== 'undefined' ? window : globalThis);
