/*
 * render.js — draws the current state onto a <canvas>.
 *
 * Read-only with respect to the game: it never changes `state`. Anything
 * purely visual (ball trail, hit flash) lives in the small `fx` object here.
 */
(function (root) {
  'use strict';

  const COLORS = {
    bg: '#0f1a2b',
    line: 'rgba(255,255,255,0.18)',
    left: '#4fd1c5',
    right: '#f6ad55',
    ball: '#ffffff',
    text: '#e2e8f0',
    debug: '#f56565',
  };

  function createRenderer(canvas, cfg) {
    const ctx = canvas.getContext('2d');
    const fx = { trail: [], flash: { left: 0, right: 0 }, shake: 0 };

    // Render at device resolution so lines stay crisp on retina screens,
    // but keep drawing in court units (800 x 500).
    function resize() {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = cfg.width * dpr;
      canvas.height = cfg.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    /** React to physics events with purely cosmetic effects. */
    function onEvents(events) {
      for (const e of events) {
        if (e.type === 'paddle') fx.flash[e.side] = 1;
        if (e.type === 'score') { fx.shake = 1; fx.trail.length = 0; }
        if (e.type === 'serve') fx.trail.length = 0;
      }
    }

    function text(str, x, y, size, color = COLORS.text, align = 'center') {
      ctx.fillStyle = color;
      ctx.font = `600 ${size}px system-ui, -apple-system, Segoe UI, sans-serif`;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillText(str, x, y);
    }

    function drawPaddle(p, color, flash) {
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8 + flash * 24;
      ctx.fillRect(p.x, p.y, cfg.paddleWidth, cfg.paddleHeight);
      ctx.shadowBlur = 0;
    }

    function overlay(state, view) {
      const names = view.mode === '1p' ? { left: 'You', right: 'Computer' } : { left: 'Left player', right: 'Right player' };
      const msg = {
        menu: ['PING-PONG', 'Press Space or tap to start'],
        paused: ['Paused', 'Press P / Esc to resume'],
        over: [`${names[state.winner] || ''} win${view.mode === '1p' && state.winner === 'left' ? '' : 's'}!`, 'Press Space or tap to play again'],
      }[state.phase];
      if (state.phase === 'serve') {
        text(String(Math.ceil(state.serveTimer)), cfg.width / 2, cfg.height / 2 - 50, 40, 'rgba(255,255,255,0.6)');
      }
      if (!msg) return;
      ctx.fillStyle = 'rgba(8,12,22,0.72)';
      ctx.fillRect(0, 0, cfg.width, cfg.height);
      text(msg[0], cfg.width / 2, cfg.height / 2 - 24, 46);
      text(msg[1], cfg.width / 2, cfg.height / 2 + 28, 18, 'rgba(226,232,240,0.75)');
      if (state.phase === 'menu') {
        const controls = view.mode === '1p'
          ? 'W/S, ↑/↓, mouse or touch move your (left) paddle'
          : 'Left: W/S · Right: ↑/↓ · or touch your half';
        text(controls, cfg.width / 2, cfg.height / 2 + 64, 14, 'rgba(226,232,240,0.55)');
      }
    }

    function drawDebug(state, view) {
      const { ball } = state;
      ctx.strokeStyle = COLORS.debug;
      ctx.fillStyle = COLORS.debug;
      ctx.lineWidth = 2;
      // Velocity vector (scaled: 0.15 s of travel)
      ctx.beginPath();
      ctx.moveTo(ball.x, ball.y);
      ctx.lineTo(ball.x + ball.vx * 0.15, ball.y + ball.vy * 0.15);
      ctx.stroke();
      // Paddle hit-boxes, with the centre line used to compute the bounce angle.
      for (const side of ['left', 'right']) {
        const p = state[side];
        ctx.strokeRect(p.x, p.y, cfg.paddleWidth, cfg.paddleHeight);
        ctx.beginPath();
        ctx.moveTo(p.x - 6, p.y + cfg.paddleHeight / 2);
        ctx.lineTo(p.x + cfg.paddleWidth + 6, p.y + cfg.paddleHeight / 2);
        ctx.stroke();
      }
      // Where the AI is trying to go
      if (view.mode === '1p' && view.aiTarget != null) {
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(state.right.x - 40, view.aiTarget);
        ctx.lineTo(cfg.width, view.aiTarget);
        ctx.stroke();
        ctx.setLineDash([]);
        text('AI target', state.right.x - 44, view.aiTarget - 10, 11, COLORS.debug, 'right');
      }
      const speed = Math.round(Math.hypot(ball.vx, ball.vy));
      text(`phase=${state.phase}  speed=${speed}px/s  rally=${state.rally}  fps=${view.fps | 0}`, 10, cfg.height - 12, 12, COLORS.debug, 'left');
    }

    function draw(state, view, frameDt) {
      const { ball } = state;
      ctx.save();
      if (fx.shake > 0) {
        const s = fx.shake * 6;
        ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
        fx.shake = Math.max(0, fx.shake - frameDt * 4);
      }

      ctx.fillStyle = COLORS.bg;
      ctx.fillRect(-10, -10, cfg.width + 20, cfg.height + 20);

      // Centre net
      ctx.strokeStyle = COLORS.line;
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 14]);
      ctx.beginPath();
      ctx.moveTo(cfg.width / 2, 0);
      ctx.lineTo(cfg.width / 2, cfg.height);
      ctx.stroke();
      ctx.setLineDash([]);

      text(String(state.left.score), cfg.width / 2 - 70, 50, 48, COLORS.left);
      text(String(state.right.score), cfg.width / 2 + 70, 50, 48, COLORS.right);

      for (const side of ['left', 'right']) fx.flash[side] = Math.max(0, fx.flash[side] - frameDt * 4);
      drawPaddle(state.left, COLORS.left, fx.flash.left);
      drawPaddle(state.right, COLORS.right, fx.flash.right);

      if (state.phase === 'play') {
        fx.trail.push({ x: ball.x, y: ball.y });
        if (fx.trail.length > 14) fx.trail.shift();
      }
      fx.trail.forEach((t, i) => {
        ctx.fillStyle = `rgba(255,255,255,${(i / fx.trail.length) * 0.25})`;
        ctx.beginPath();
        ctx.arc(t.x, t.y, cfg.ballRadius * (i / fx.trail.length), 0, Math.PI * 2);
        ctx.fill();
      });

      if (state.phase !== 'menu') {
        ctx.fillStyle = COLORS.ball;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, cfg.ballRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (view.debug) drawDebug(state, view);
      overlay(state, view);
      ctx.restore();
    }

    return { draw, onEvents };
  }

  (root.Pong = root.Pong || {}).render = { COLORS, createRenderer };
})(window);
