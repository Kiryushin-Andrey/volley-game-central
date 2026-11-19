// Run with: node --test prototypes/ping-pong/tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const physics = require('../src/physics.js');
const ai = require('../src/ai.js');

const fixedRng = (v = 0.5) => () => v;
const NO_INPUT = { left: 0, right: 0 };

function playingState(ball) {
  const s = physics.createState({ rng: fixedRng() });
  s.phase = 'play';
  Object.assign(s.ball, ball);
  return s;
}

test('menu, paused and over phases do not advance the world', () => {
  for (const phase of ['menu', 'paused', 'over']) {
    const s = playingState({ x: 400, y: 250, vx: 300, vy: 0 });
    s.phase = phase;
    const events = physics.step(s, { left: 1, right: 1 }, 0.1);
    assert.deepEqual(events, []);
    assert.equal(s.ball.x, 400);
  }
});

test('startMatch resets scores and starts a serve countdown with a still ball', () => {
  const s = physics.createState({ rng: fixedRng() });
  s.left.score = 5;
  physics.startMatch(s);
  assert.equal(s.phase, 'serve');
  assert.equal(s.left.score, 0);
  assert.equal(s.ball.vx, 0);
  assert.equal(s.serveTimer, s.cfg.serveDelay);
});

test('serve launches the ball after the delay, towards serveTo', () => {
  const s = physics.createState({ rng: fixedRng(0.5) });
  physics.beginServe(s, 'left');
  physics.step(s, NO_INPUT, 0.5);
  assert.equal(s.phase, 'serve');
  const events = physics.step(s, NO_INPUT, 0.6);
  assert.equal(s.phase, 'play');
  assert.ok(s.ball.vx < 0, 'ball travels left');
  assert.deepEqual(events.map((e) => e.type), ['serve']);
});

test('paddles move by intent * speed * dt and stay inside the court', () => {
  const s = playingState({ x: 400, y: 250, vx: 0, vy: 0 });
  const y0 = s.left.y;
  physics.step(s, { left: 1, right: 0 }, 0.1);
  assert.ok(Math.abs(s.left.y - (y0 + s.cfg.paddleSpeed * 0.1)) < 1e-9);
  physics.step(s, { left: -1, right: -1 }, 10);
  assert.equal(s.left.y, 0);
  assert.equal(s.right.y, 0);
  physics.step(s, { left: 5, right: 0 }, 10); // intents are clamped to ±1
  assert.equal(s.left.y, s.cfg.height - s.cfg.paddleHeight);
});

test('ball bounces off the top wall', () => {
  const s = playingState({ x: 400, y: 10, vx: 0, vy: -300 });
  const events = physics.step(s, NO_INPUT, 0.05);
  assert.ok(s.ball.vy > 0);
  assert.ok(s.ball.y >= s.cfg.ballRadius);
  assert.ok(events.some((e) => e.type === 'wall'));
});

test('hitting the paddle centre returns the ball straight and faster', () => {
  const s = playingState({});
  const centreY = s.right.y + s.cfg.paddleHeight / 2;
  Object.assign(s.ball, { x: s.right.x - 20, y: centreY, vx: 400, vy: 0 });
  const events = physics.step(s, NO_INPUT, 0.05);
  assert.ok(events.some((e) => e.type === 'paddle' && e.side === 'right'));
  assert.ok(s.ball.vx < 0, 'reversed');
  assert.ok(Math.abs(s.ball.vy) < 1e-9, 'straight');
  assert.ok(Math.abs(Math.hypot(s.ball.vx, s.ball.vy) - 400 * s.cfg.speedUpFactor) < 1e-6);
  assert.equal(s.rally, 1);
});

test('hitting near the paddle edge gives a steep angle in that direction', () => {
  const s = playingState({});
  Object.assign(s.ball, { x: s.left.x + 40, y: s.left.y + 5, vx: -400, vy: 0 });
  physics.step(s, NO_INPUT, 0.1);
  assert.ok(s.ball.vx > 0);
  assert.ok(s.ball.vy < 0, 'top edge sends the ball upwards');
  const angle = Math.atan2(-s.ball.vy, s.ball.vx);
  assert.ok(angle > (40 * Math.PI) / 180);
});

test('bounceVelocity keeps speed and caps the angle', () => {
  const v = physics.bounceVelocity(5, 100, -1);
  assert.ok(Math.abs(Math.hypot(v.vx, v.vy) - 100) < 1e-9);
  assert.ok(v.vx < 0);
  assert.ok(Math.abs(Math.atan2(v.vy, -v.vx) - physics.CONFIG.maxBounceAngle) < 1e-9);
});

test('ball speed never exceeds maxBallSpeed', () => {
  const s = playingState({});
  const centreY = s.right.y + s.cfg.paddleHeight / 2;
  Object.assign(s.ball, { x: s.right.x - 20, y: centreY, vx: s.cfg.maxBallSpeed, vy: 0 });
  physics.step(s, NO_INPUT, 0.03);
  assert.ok(Math.hypot(s.ball.vx, s.ball.vy) <= s.cfg.maxBallSpeed + 1e-9);
});

test('a very fast ball does not tunnel through a paddle (sub-steps)', () => {
  const s = playingState({});
  const centreY = s.right.y + s.cfg.paddleHeight / 2;
  // 5000 px/s for a 1/30 s frame = 166 px jump, far wider than the paddle
  Object.assign(s.ball, { x: s.right.x - 100, y: centreY, vx: 5000, vy: 0 });
  const events = physics.step(s, NO_INPUT, 1 / 30);
  assert.ok(events.some((e) => e.type === 'paddle'));
  assert.ok(s.ball.vx < 0);
});

test('missing the ball gives the point to the opponent and serves to the loser', () => {
  const s = playingState({ x: 5, y: 20, vx: -600, vy: 0 });
  s.left.y = 400; // paddle out of the way
  const events = physics.step(s, NO_INPUT, 0.1);
  assert.equal(s.right.score, 1);
  assert.equal(s.phase, 'serve');
  assert.equal(s.serveTo, 'left');
  assert.ok(events.some((e) => e.type === 'score' && e.side === 'right'));
});

test('reaching winScore ends the match', () => {
  const s = playingState({ x: physics.CONFIG.width - 5, y: 20, vx: 600, vy: 0 });
  s.right.y = 400;
  s.left.score = s.cfg.winScore - 1;
  const events = physics.step(s, NO_INPUT, 0.1);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'left');
  assert.ok(events.some((e) => e.type === 'gameover'));
});

test('togglePause only switches between play and paused', () => {
  const s = playingState({});
  physics.togglePause(s);
  assert.equal(s.phase, 'paused');
  physics.togglePause(s);
  assert.equal(s.phase, 'play');
  s.phase = 'menu';
  physics.togglePause(s);
  assert.equal(s.phase, 'menu');
});

// ---------------------------------------------------------------- AI

test('predictY matches a step-by-step simulation with wall bounces', () => {
  const H = 500, r = 8;
  for (const [vx, vy, y] of [[300, 0, 250], [300, 400, 100], [200, -900, 400], [500, 1700, 30]]) {
    const ball = { x: 100, y, vx, vy };
    const predicted = ai.predictY(ball, 760, H, r);
    let { x, y: sy, vy: svy } = ball;
    const dt = 1e-4;
    while (x < 760) {
      x += vx * dt; sy += svy * dt;
      if (sy < r) { sy = 2 * r - sy; svy = -svy; }
      if (sy > H - r) { sy = 2 * (H - r) - sy; svy = -svy; }
    }
    assert.ok(Math.abs(predicted - sy) < 1, `vy=${vy}: ${predicted} vs ${sy}`);
  }
});

test('predictY returns null when the ball moves away', () => {
  assert.equal(ai.predictY({ x: 400, y: 250, vx: -300, vy: 0 }, 760, 500, 8), null);
});

test('AI returns a bounded intent and moves towards the ball', () => {
  const s = playingState({ x: 700, y: 50, vx: 400, vy: 0 });
  const brain = ai.createBrain('hard');
  const { intent, targetY } = ai.decide(s, 'right', brain);
  assert.ok(intent < 0 && intent >= -1, 'moves up towards the ball');
  assert.ok(Math.abs(targetY - 50) <= ai.DIFFICULTY.hard.error);
});

test('AI drifts back to the centre when the ball moves away', () => {
  const s = playingState({ x: 400, y: 50, vx: -400, vy: 0 });
  s.right.y = 0;
  const { intent, targetY } = ai.decide(s, 'right', ai.createBrain('normal'));
  assert.equal(targetY, s.cfg.height / 2);
  assert.ok(intent > 0);
});

test('full simulated match between two AIs always terminates with a winner', () => {
  let seed = 42;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const s = physics.createState({ rng });
  physics.startMatch(s);
  const bl = ai.createBrain('easy');
  const br = ai.createBrain('hard');
  let t = 0;
  while (s.phase !== 'over' && t < 60 * 30) {
    const intents = { left: ai.decide(s, 'left', bl).intent, right: ai.decide(s, 'right', br).intent };
    physics.step(s, intents, 1 / 120);
    t += 1 / 120;
  }
  assert.equal(s.phase, 'over');
  assert.ok(s.left.score === s.cfg.winScore || s.right.score === s.cfg.winScore);
});
