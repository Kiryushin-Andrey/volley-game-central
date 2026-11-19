/*
 * ai.js — the computer opponent.
 *
 * The AI produces exactly the same kind of "intent" (-1..1) as a human
 * pressing keys, so physics.js cannot tell the difference. It never moves
 * the paddle directly and cannot cheat past the paddle speed limit.
 */
(function (root) {
  'use strict';

  const DIFFICULTY = Object.freeze({
    // reaction: how far (0..1 of the court width) the ball must travel
    //           towards the AI before it starts predicting.
    // error:    max random aim error in px, re-rolled on every paddle hit.
    // speed:    fraction of the paddle's top speed the AI is allowed to use.
    easy: { reaction: 0.55, error: 70, speed: 0.55 },
    normal: { reaction: 0.35, error: 35, speed: 0.8 },
    hard: { reaction: 0.0, error: 8, speed: 1.0 },
  });

  /**
   * Where will the ball's centre be (y) when it reaches x = targetX?
   * Bounces off the top/bottom walls are "unfolded": the ball travels in a
   * straight line through mirrored copies of the court, and we fold the
   * result back into the real court. Returns null if moving away.
   */
  function predictY(ball, targetX, height, radius) {
    if (ball.vx === 0 || Math.sign(targetX - ball.x) !== Math.sign(ball.vx)) return null;
    const t = (targetX - ball.x) / ball.vx;
    const rawY = ball.y + ball.vy * t;
    const span = height - 2 * radius; // the range the ball centre can occupy
    const period = 2 * span;
    let m = (rawY - radius) % period;
    if (m < 0) m += period;
    return radius + (m <= span ? m : period - m);
  }

  /** Fresh per-AI memory (aim error). Kept outside the physics state. */
  function createBrain(level = 'normal') {
    return { level, aimError: 0, lastRally: -1 };
  }

  /**
   * Decide the AI paddle's intent for this frame.
   * Returns { intent, targetY } — targetY is exposed for the debug overlay.
   */
  function decide(state, side, brain) {
    const { cfg, ball } = state;
    const d = DIFFICULTY[brain.level] || DIFFICULTY.normal;
    const paddle = state[side];
    const centre = paddle.y + cfg.paddleHeight / 2;

    // New rally hit -> pick a new imperfection so the AI is beatable.
    if (state.rally !== brain.lastRally) {
      brain.lastRally = state.rally;
      brain.aimError = (state.rng() * 2 - 1) * d.error;
    }

    let targetY = cfg.height / 2; // default: drift back to the middle
    const towardsMe = side === 'right' ? ball.vx > 0 : ball.vx < 0;
    if (state.phase === 'play' && towardsMe) {
      const travelled = side === 'right' ? ball.x / cfg.width : 1 - ball.x / cfg.width;
      if (travelled >= d.reaction) {
        const faceX = side === 'right' ? paddle.x - cfg.ballRadius : paddle.x + cfg.paddleWidth + cfg.ballRadius;
        const predicted = predictY(ball, faceX, cfg.height, cfg.ballRadius);
        if (predicted !== null) targetY = predicted + brain.aimError;
      }
    }

    // Proportional controller with a small dead-zone to avoid jitter.
    const delta = targetY - centre;
    const deadZone = 6;
    const intent = Math.abs(delta) < deadZone ? 0 : Math.max(-1, Math.min(1, delta / 40)) * d.speed;
    return { intent, targetY };
  }

  const api = { DIFFICULTY, predictY, createBrain, decide };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.Pong = root.Pong || {}).ai = api;
})(typeof window !== 'undefined' ? window : globalThis);
