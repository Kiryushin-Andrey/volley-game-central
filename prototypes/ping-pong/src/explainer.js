/*
 * explainer.js — the "How it works" tab.
 *
 * Every demo on this tab calls the *real* game functions (physics.bounceVelocity,
 * physics.hitsPaddle, ai.predictY, ...) and every code snippet is pulled from
 * the live functions via Function.prototype.toString(). So the explanation
 * cannot drift away from the code under review.
 */
(function (root) {
  'use strict';

  const P = root.Pong;
  const SVGNS = 'http://www.w3.org/2000/svg';

  // ------------------------------------------------------------------ helpers
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const KEYWORDS = new Set('const let var function return if else for while of in new typeof break continue true false null undefined this switch case default'.split(' '));
  function highlight(code) {
    const re = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|('(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*")|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)\b/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(code))) {
      out += esc(code.slice(last, m.index));
      if (m[1]) out += `<span class="c">${esc(m[1])}</span>`;
      else if (m[2]) out += `<span class="s">${esc(m[2])}</span>`;
      else if (m[3]) out += `<span class="n">${m[3]}</span>`;
      else out += KEYWORDS.has(m[4]) ? `<span class="k">${m[4]}</span>` : esc(m[4]);
      last = re.lastIndex;
    }
    return out + esc(code.slice(last));
  }

  function dedent(src) {
    const lines = src.replace(/\t/g, '  ').split('\n');
    const indents = lines.slice(1).filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length);
    const min = indents.length ? Math.min(...indents) : 0;
    return [lines[0], ...lines.slice(1).map((l) => l.slice(Math.min(min, l.match(/^ */)[0].length)))].join('\n');
  }

  /** Pull `function name(...) { ... }` out of a bigger function's source. */
  function extractFunction(outerFn, name) {
    const src = outerFn.toString();
    const start = src.indexOf(`function ${name}(`);
    if (start < 0) return `// ${name} not found`;
    // include the comment block directly above, if any
    let from = start;
    const before = src.slice(0, start);
    const cm = before.match(/(\n[ \t]*(\/\*\*[\s\S]*?\*\/|(\/\/[^\n]*\n[ \t]*)+)[ \t]*)$/);
    if (cm) from = start - cm[1].length + 1;
    let depth = 0;
    for (let i = src.indexOf('{', start); i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) return dedent(src.slice(from, i + 1).replace(/^\s*\n/, '').replace(/^[ \t]+/, ''));
    }
    return src.slice(from);
  }

  const codeBlock = (src) => `<pre class="code">${highlight(src)}</pre>`;
  const fileTag = (f) => `<span class="file">${esc(f)}</span>`;

  function svgEl(tag, attrs = {}, parent) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (parent) parent.appendChild(el);
    return el;
  }
  function arrowDefs(svg) {
    const defs = svgEl('defs', {}, svg);
    for (const [id, color] of [['arrow', '#4a5f86'], ['arrow-hot', '#4fd1c5'], ['arrow-red', '#f56565']]) {
      const m = svgEl('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
      svgEl('path', { d: 'M0,0 L10,5 L0,10 z', fill: color }, m);
    }
  }
  function boxNode(svg, n) {
    const g = svgEl('g', { class: 'node', 'data-id': n.id, tabindex: 0, role: 'button' }, svg);
    svgEl('rect', { x: n.x, y: n.y, width: n.w || 170, height: n.h || 60, rx: 10 }, g);
    const t = svgEl('text', { x: n.x + (n.w || 170) / 2, y: n.y + (n.h || 60) / 2 - (n.sub ? 4 : -5) }, g);
    t.textContent = n.label;
    if (n.sub) {
      const s = svgEl('text', { x: n.x + (n.w || 170) / 2, y: n.y + (n.h || 60) / 2 + 15, class: 'sub' }, g);
      s.textContent = n.sub;
    }
    return g;
  }
  function edge(svg, d, label, lx, ly, cls = '') {
    const p = svgEl('path', { d, class: `edge ${cls}` }, svg);
    let t = null;
    if (label) {
      t = svgEl('text', { x: lx, y: ly, class: 'elabel' }, svg);
      t.textContent = label;
    }
    return { p, t };
  }
  const onActivate = (el, fn) => {
    el.addEventListener('click', fn);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
  };

  // ------------------------------------------------------------------ content
  const MODULES = {
    input: {
      title: 'Input — "what do the players want?"', file: 'src/input.js',
      what: 'Listens to the keyboard, mouse and touch screen and remembers which keys are held and where fingers are. When asked, it turns that into an <b>intent</b> per paddle: a number from -1 (full speed up) to +1 (full speed down).',
      doesnt: 'It never moves anything. It only answers "what does the player want right now?".',
      review: ['Arrow keys / Space call <code>preventDefault()</code> so the page doesn\'t scroll while playing.', 'Keys are cleared on window blur, so a paddle never keeps moving after you Alt-Tab.', 'In 2-player mode each half of the screen controls its own paddle (multi-touch).'],
      src: () => extractFunction(P.input.createInput, 'intents'),
    },
    ai: {
      title: 'Computer player — a fake human', file: 'src/ai.js',
      what: 'Looks at the ball, predicts where it will reach the right paddle (including wall bounces), adds a small deliberate error and returns an intent — the <b>same kind of number</b> a human produces.',
      doesnt: 'It can\'t teleport the paddle or move faster than the speed limit, because it goes through the exact same physics as a human.',
      review: ['Difficulty only tunes 3 numbers (reaction, error, speed) — see section 7.', 'The aim error is re-rolled once per paddle hit, not every frame, so the paddle doesn\'t jitter.'],
      src: () => P.ai.decide.toString(),
    },
    main: {
      title: 'Game loop — the clock', file: 'src/main.js',
      what: 'Wires all modules together. Each screen refresh it measures how much real time passed and runs as many fixed <b>1/120 s</b> physics ticks as fit. Then it asks the renderer to draw once.',
      doesnt: 'Contains no game rules. If you\'re looking for "how does X behave", it\'s in physics.js.',
      review: ['Fixed tick ⇒ same game speed on 60 Hz and 144 Hz screens.', 'Gaps longer than 0.25 s (tab in background) are capped so the ball doesn\'t teleport.', 'Switching to this tab pauses the game (<code>setActive(false)</code>).'],
      src: () => extractFunction(P.createGame, 'frame'),
    },
    physics: {
      title: 'Rules & physics — the referee', file: 'src/physics.js',
      what: 'The only place that changes the game state. <code>step(state, intents, dt)</code> moves the paddles, moves the ball, bounces it off walls and paddles, counts points and decides when the match is over. It returns a list of <b>events</b> ("wall", "paddle", "score", …) describing what happened.',
      doesnt: 'No DOM, no canvas, no sound, no timers — that\'s why it runs under Node in the unit tests.',
      review: ['Start here: it\'s the core of the PR (~200 lines).', 'Tunable numbers are all in the frozen <code>CONFIG</code> object at the top.', 'Randomness comes from an injectable <code>rng</code> so tests are deterministic.'],
      src: () => P.physics.step.toString(),
    },
    render: {
      title: 'Drawing — the camera', file: 'src/render.js',
      what: 'Takes a "photo" of the state and paints it on the &lt;canvas&gt;: court, scores, paddles, ball, a fading trail, overlay messages and the optional debug overlay.',
      doesnt: 'Never changes the game state. Purely visual extras (trail, glow, screen-shake) live in its own little <code>fx</code> object.',
      review: ['Canvas is sized by devicePixelRatio for crisp lines; drawing is still in court units 800×500.', 'Debug overlay (toggle on Play tab) shows velocity, hit-boxes and AI target.'],
      src: () => extractFunction(P.render.createRenderer, 'onEvents'),
    },
    sound: {
      title: 'Sound — beeps', file: 'src/sound.js',
      what: 'Plays a short synthesized beep for each event (wall, paddle, score, game over) using the Web Audio API. No audio files.',
      doesnt: 'Physics doesn\'t know sound exists; it just reports events.',
      review: ['AudioContext is created lazily on the first sound because browsers block audio before a user gesture.'],
      src: () => P.sound.createSound.toString(),
    },
  };

  const FRAME_STEPS = [
    { node: 0, title: 'The browser says "time to draw"', text: 'About 60 times per second (or 120/144 on fast screens) the browser calls our <code>frame()</code> function via <code>requestAnimationFrame</code>. We measure how much real time passed since last time.', src: () => extractFunction(P.createGame, 'frame') },
    { node: 0, title: 'Turn real time into fixed "ticks"', text: 'Real time is added to an <b>accumulator</b>. While it holds at least 1/120 s, we run one physics tick and subtract 1/120 s. On a 60 Hz screen that\'s ~2 ticks per frame; on a 144 Hz screen sometimes 0, sometimes 1. Result: the ball moves at the same speed on every device.', src: () => extractFunction(P.createGame, 'frame') },
    { node: 1, title: 'Ask the players what they want', text: 'Each tick starts by asking Input for the intents: e.g. <code>{ left: -1, right: 0 }</code> = "left player holds W (up), right player does nothing".', src: () => extractFunction(P.input.createInput, 'intents') },
    { node: 2, title: 'In 1-player mode, the computer decides', text: 'The AI overwrites <code>intents.right</code> with its own decision. Same number range as a human, so physics treats it identically.', src: () => extractFunction(P.createGame, 'tick') },
    { node: 3, title: 'Physics: move the paddles', text: '<code>step()</code> moves each paddle by <code>intent × paddleSpeed × dt</code> and clamps it inside the court. During the serve countdown that\'s all that happens, and the countdown ticks down.', src: () => P.physics.step.toString() },
    { node: 3, title: 'Physics: move the ball in small sub-steps', text: 'The ball\'s movement for this tick is split into pieces no longer than half its radius, so it can\'t skip through a paddle (see section 6). Each piece is handled by <code>moveBall()</code>.', src: () => P.physics.step.toString() },
    { node: 3, title: 'Physics: bounce off walls and paddles', text: 'Top/bottom wall ⇒ flip vertical speed. Paddle ⇒ new direction depends on <b>where</b> on the paddle it hit (section 5), and the ball gets 6% faster. Each bounce pushes an event like <code>{ type: \'paddle\', side: \'left\' }</code>.', src: () => P.physics.moveBall.toString() },
    { node: 3, title: 'Physics: goal? Update the score', text: 'If the ball fully left the court, the other player scores. At 7 points the phase becomes <code>over</code>; otherwise a new serve starts towards the player who conceded.', src: () => P.physics.scorePoint.toString() },
    { node: 4, title: 'React to events: sound and effects', text: 'The list of events from <code>step()</code> is handed to the renderer (glow on the hit paddle, screen shake on a goal) and to the sound module (beeps). This is the only way information flows "out" of physics.', src: () => extractFunction(P.render.createRenderer, 'onEvents') },
    { node: 5, title: 'Draw the picture', text: 'After all ticks are done, the renderer paints the current state once. Then we wait for the next frame and it all starts again.', src: () => extractFunction(P.render.createRenderer, 'draw') },
  ];

  const STATES = {
    menu: { x: 95, y: 150, title: 'menu', text: 'Start screen. Nothing moves; <code>step()</code> returns immediately.', out: ['Space / tap → <b>serve</b> (<code>startMatch</code> resets scores)'] },
    serve: { x: 300, y: 70, title: 'serve', text: 'Ball sits in the centre for 1 s with a countdown. Paddles can already move, so you can get into position.', out: ['Countdown reaches 0 → <b>play</b> (<code>launchBall</code> picks a random angle within ±30°)'] },
    play: { x: 530, y: 70, title: 'play', text: 'The ball is live: walls, paddles and goals are checked every sub-step.', out: ['Goal, nobody at 7 yet → <b>serve</b> (towards the player who conceded)', 'Goal and someone reached 7 → <b>over</b>', 'P / Esc, or switching to this tab → <b>paused</b>'] },
    paused: { x: 530, y: 235, title: 'paused', text: 'Frozen. <code>step()</code> returns immediately; drawing continues so the "Paused" overlay shows.', out: ['P / Esc / Space / tap → <b>play</b>'] },
    over: { x: 300, y: 235, title: 'over', text: 'Somebody won. Shows the winner.', out: ['Space / tap → <b>serve</b> (new match, scores reset)'] },
  };

  // ------------------------------------------------------------------ page
  function html() {
    const C = P.physics.CONFIG;
    return `
<section id="sec-tldr">
  <h2>1. The whole thing in one minute</h2>
  <p class="lead">A tiny, dependency-free browser game: one HTML page, one CSS file and eight small JavaScript files. No build step — open <code>index.html</code> and it runs.</p>
  <div class="analogy">Think of it as a table-tennis match with a <b>referee</b>, a <b>camera</b> and a <b>clock</b>:
    the players shout what they want (<i>input</i>), the referee applies the rules and announces what happened (<i>physics</i> → events),
    the camera takes a photo of the table (<i>render</i>), and the clock decides when all of that happens (<i>game loop</i>).</div>
  <h3>The three rules that keep the code simple</h3>
  <ol>
    <li><b>Only physics.js changes the game state.</b> Everyone else reads it or sends it intents.</li>
    <li><b>Players (human or computer) only send intents</b> — numbers from -1 to +1. No one sets a paddle's position directly.</li>
    <li><b>Physics reports what happened as events</b> (<code>wall</code>, <code>paddle</code>, <code>score</code>, …). Sound and visual effects listen to those, so physics doesn't know they exist.</li>
  </ol>
  <p class="muted">Tip: turn on <b>Debug overlay</b> on the Play tab to see velocity, hit-boxes and where the computer is aiming while you read this.</p>
</section>

<section id="sec-arch">
  <h2>2. The building blocks</h2>
  <p class="lead">Click a box to see what it does, what it deliberately <i>doesn't</i> do, and what to look at when reviewing it.</p>
  <div class="two">
    <svg class="diagram" id="arch-svg" viewBox="0 0 720 360"></svg>
    <div class="card" id="arch-card"></div>
  </div>
</section>

<section id="sec-frame">
  <h2>3. One frame, step by step</h2>
  <p class="lead">What happens between two pictures on screen. Use <b>Next</b> or click the numbers; the code shown is the real code from the PR.</p>
  <svg class="diagram" id="frame-svg" viewBox="0 0 900 110"></svg>
  <div class="stepper">
    <button class="btn" id="frame-prev">◀ Prev</button>
    <button class="btn primary" id="frame-next">Next ▶</button>
    <button class="btn" id="frame-play">▶ Auto-play</button>
    <div class="steps" id="frame-steps"></div>
  </div>
  <div class="card" id="frame-card"></div>
</section>

<section id="sec-states">
  <h2>4. Game states (the "phase")</h2>
  <p class="lead">The game is always in exactly one of five phases, stored in <code>state.phase</code>. Click a state to see what happens in it and how it's left.
  The orange outline shows the phase the game on the Play tab is in <b>right now</b>: <span class="pill" id="live-phase">menu</span></p>
  <div class="two">
    <svg class="diagram" id="state-svg" viewBox="0 0 680 310"></svg>
    <div class="card" id="state-card"></div>
  </div>
  <p class="muted">Also: <b>Restart</b> or changing the mode resets everything back to <b>menu</b>.</p>
</section>

<section id="sec-bounce">
  <h2>5. How the ball bounces off a paddle</h2>
  <p class="lead">Hit the ball with the middle of the paddle and it goes straight back. Hit it near an edge and it leaves at a steep angle (up to ${Math.round((C.maxBounceAngle * 180) / Math.PI)}°). This is what lets players aim. <b>Drag the ball along the paddle</b> or use the slider.</p>
  <div class="two">
    <svg class="diagram" id="bounce-svg" viewBox="0 0 560 300"></svg>
    <div>
      <label class="muted">Where the ball hits the paddle</label>
      <input type="range" id="bounce-offset" min="-1" max="1" step="0.01" value="0.5" />
      <div class="card readout" id="bounce-readout"></div>
      <p class="muted">Each hit also makes the ball ${Math.round((C.speedUpFactor - 1) * 100)}% faster, up to ${C.maxBallSpeed} px/s, so rallies get harder.</p>
      <details class="src"><summary>Show the code</summary>${codeBlock(P.physics.bounceVelocity.toString())}</details>
    </div>
  </div>
</section>

<section id="sec-tunnel">
  <h2>6. Why the ball moves in sub-steps</h2>
  <p class="lead">A computer doesn't move the ball smoothly — it <i>teleports</i> it a little each tick. If the ball is fast enough, one jump can carry it right over the paddle, so a collision check never sees them overlap ("tunnelling").
    The fix: split each tick's movement into small sub-steps (at most half the ball's radius each) and check after every one.</p>
  <svg class="diagram" id="tunnel-svg" viewBox="0 0 800 170"></svg>
  <div class="two">
    <div>
      <label class="muted">Ball speed: <b id="tunnel-speed-label"></b> px/s <span class="muted">(the game's maximum is ${C.maxBallSpeed})</span></label>
      <input type="range" id="tunnel-speed" min="200" max="6000" step="50" value="4800" />
      <label class="check"><input type="checkbox" id="tunnel-sub" checked /> use sub-steps (as in the PR)</label>
    </div>
    <div class="card" id="tunnel-result"></div>
  </div>
</section>

<section id="sec-ai">
  <h2>7. The computer player</h2>
  <p class="lead">To know where to go, the AI must predict where the ball will be when it reaches the right paddle — even after bouncing off walls.
    The trick: pretend the court is <b>mirrored</b> above and below. In the mirrored world the ball flies in a straight line (dashed), and "folding" that line back into the real court gives the real path (solid). The two always end in the same spot.</p>
  <div class="two">
    <svg class="diagram" id="ai-svg" viewBox="0 -260 800 1020"></svg>
    <div>
      <label class="muted">Ball direction: <b id="ai-angle-label"></b></label>
      <input type="range" id="ai-angle" min="-75" max="75" step="1" value="52" />
      <label class="muted">Ball starting height</label>
      <input type="range" id="ai-y" min="20" max="480" step="1" value="160" />
      <div class="card readout" id="ai-readout"></div>
      <h3>Difficulty = three numbers</h3>
      <table class="grid" id="ai-table"></table>
      <details class="src"><summary>Show the prediction code</summary>${codeBlock(P.ai.predictY.toString())}</details>
    </div>
  </div>
</section>

<section id="sec-review">
  <h2>8. Reviewing the PR</h2>
  <p class="lead">Suggested reading order — from the core rules outwards. All files live in <code>prototypes/ping-pong/</code>.</p>
  <table class="grid">
    <tr><th>#</th><th>File</th><th>What it is</th><th>Look for</th></tr>
    <tr><td>1</td><td>${fileTag('src/physics.js')}</td><td>All rules. Pure functions, no DOM.</td><td>Collision maths, scoring, phase changes, CONFIG values</td></tr>
    <tr><td>2</td><td>${fileTag('tests/physics.test.js')}</td><td>Node unit tests for physics + AI</td><td>Do the cases match the rules you just read?</td></tr>
    <tr><td>3</td><td>${fileTag('src/ai.js')}</td><td>Computer opponent</td><td>Only outputs an intent; prediction maths</td></tr>
    <tr><td>4</td><td>${fileTag('src/main.js')}</td><td>Wiring + fixed-timestep loop</td><td>Accumulator, pause on tab switch</td></tr>
    <tr><td>5</td><td>${fileTag('src/input.js')}</td><td>Keyboard / mouse / touch → intents</td><td>Listeners, 1P vs 2P mapping</td></tr>
    <tr><td>6</td><td>${fileTag('src/render.js')} ${fileTag('src/sound.js')}</td><td>Canvas drawing, beeps</td><td>Read-only use of state</td></tr>
    <tr><td>7</td><td>${fileTag('index.html')} ${fileTag('styles.css')} ${fileTag('src/app.js')}</td><td>Page shell + tabs</td><td>Script order, accessibility of tabs</td></tr>
    <tr><td>8</td><td>${fileTag('src/explainer.js')}</td><td>This tab</td><td>Docs only — doesn't affect the game</td></tr>
  </table>
  <h3>How to run</h3>
  <p>Play: open <code>prototypes/ping-pong/index.html</code> in a browser (or <code>npx serve prototypes/ping-pong</code>).<br/>
  Tests: <code>node --test prototypes/ping-pong/tests/</code> (Node 18+, no dependencies).</p>
  <h3>Review checklist <span class="muted">(ticks are saved in this browser)</span></h3>
  <div class="checklist" id="checklist"></div>
  <h3>Deliberately out of scope</h3>
  <p class="muted">Online multiplayer, persistence/high scores, integration with the volleyball app (backend / tg-mini-app are untouched), and a framework/build pipeline.</p>
</section>`;
  }

  // ------------------------------------------------------------------ section 2
  function initArch() {
    const svg = document.getElementById('arch-svg');
    arrowDefs(svg);
    const nodes = [
      { id: 'input', label: 'Input', sub: 'input.js', x: 20, y: 30 },
      { id: 'ai', label: 'Computer player', sub: 'ai.js', x: 20, y: 270 },
      { id: 'main', label: 'Game loop', sub: 'main.js', x: 275, y: 150 },
      { id: 'physics', label: 'Rules & physics', sub: 'physics.js', x: 530, y: 30 },
      { id: 'render', label: 'Drawing', sub: 'render.js', x: 530, y: 170 },
      { id: 'sound', label: 'Sound', sub: 'sound.js', x: 530, y: 280 },
    ];
    const edges = [
      { from: 'input', to: 'main', ...edge(svg, 'M190,70 C240,80 260,130 300,150', 'intents', 268, 104) },
      { from: 'ai', to: 'main', ...edge(svg, 'M190,295 C240,290 260,240 300,210', 'intent', 262, 266) },
      { from: 'main', to: 'physics', ...edge(svg, 'M420,150 C450,100 480,70 530,62', 'state + intents + dt', 430, 88) },
      { from: 'physics', to: 'main', ...edge(svg, 'M545,90 C520,140 470,155 445,165', 'events', 520, 140) },
      { from: 'main', to: 'render', ...edge(svg, 'M445,190 L530,198', 'state + events', 488, 186) },
      { from: 'main', to: 'sound', ...edge(svg, 'M420,210 C460,270 490,300 530,305', 'events', 470, 290) },
      { from: 'physics', to: 'ai', ...edge(svg, 'M560,90 C470,250 300,290 190,300', 'reads state', 400, 262, 'dashed') },
    ];
    edges[edges.length - 1].p.setAttribute('stroke-dasharray', '5 5');
    const els = nodes.map((n) => boxNode(svg, n));
    const card = document.getElementById('arch-card');

    function select(id) {
      els.forEach((g) => g.classList.toggle('active', g.dataset.id === id));
      edges.forEach((e) => {
        const hot = e.from === id || e.to === id;
        e.p.classList.toggle('hot', hot);
        e.t && e.t.classList.toggle('hot', hot);
      });
      const m = MODULES[id];
      card.innerHTML = `<h4>${m.title}</h4>${fileTag(m.file)}
        <p>${m.what}</p><p class="muted"><b>Does not:</b> ${m.doesnt}</p>
        <b>When reviewing</b><ul>${m.review.map((r) => `<li>${r}</li>`).join('')}</ul>
        <details class="src"><summary>Show key code</summary>${codeBlock(m.src())}</details>`;
    }
    els.forEach((g) => onActivate(g, () => select(g.dataset.id)));
    select('physics');
  }

  // ------------------------------------------------------------------ section 3
  function initFrame() {
    const svg = document.getElementById('frame-svg');
    arrowDefs(svg);
    const labels = [['Clock', 'main.js'], ['Input', 'input.js'], ['AI', 'ai.js'], ['Physics', 'physics.js'], ['Sound & fx', 'events'], ['Draw', 'render.js']];
    const w = 120;
    const gap = 36;
    const els = labels.map(([label, sub], i) => {
      const g = boxNode(svg, { id: i, label, sub, x: 10 + i * (w + gap), y: 22, w, h: 60 });
      if (i < labels.length - 1) {
        const x = 10 + i * (w + gap) + w;
        edge(svg, `M${x + 2},52 L${x + gap - 4},52`);
      }
      return g;
    });
    // "repeat every tick" loop-back arrow from Physics back to Input
    edge(svg, `M${10 + 3 * (w + gap) + w / 2},22 C${10 + 3 * (w + gap) + w / 2},-2 ${10 + (w + gap) + w / 2},-2 ${10 + (w + gap) + w / 2},20`);
    const loopTxt = svgEl('text', { x: 10 + 2 * (w + gap) + w / 2, y: 104, class: 'elabel' }, svg);
    loopTxt.textContent = 'Input → AI → Physics repeats once per 1/120 s tick; Draw runs once per screen refresh';
    svg.setAttribute('viewBox', '0 -10 900 122');

    const stepsBox = document.getElementById('frame-steps');
    const card = document.getElementById('frame-card');
    let cur = 0;
    let timer = null;
    FRAME_STEPS.forEach((_, i) => {
      const b = document.createElement('button');
      b.textContent = i + 1;
      b.title = FRAME_STEPS[i].title;
      b.onclick = () => { stop(); show(i); };
      stepsBox.appendChild(b);
    });
    function show(i) {
      cur = (i + FRAME_STEPS.length) % FRAME_STEPS.length;
      const s = FRAME_STEPS[cur];
      els.forEach((g, k) => g.classList.toggle('active', k === s.node));
      [...stepsBox.children].forEach((b, k) => { b.className = k === cur ? 'on' : k < cur ? 'done' : ''; });
      card.innerHTML = `<h4>Step ${cur + 1} of ${FRAME_STEPS.length}: ${s.title}</h4><p>${s.text}</p>${codeBlock(s.src())}`;
      document.getElementById('frame-prev').disabled = cur === 0;
    }
    function stop() {
      clearInterval(timer);
      timer = null;
      document.getElementById('frame-play').textContent = '▶ Auto-play';
    }
    document.getElementById('frame-prev').onclick = () => { stop(); show(cur - 1); };
    document.getElementById('frame-next').onclick = () => { stop(); show(cur + 1); };
    document.getElementById('frame-play').onclick = (e) => {
      if (timer) return stop();
      e.target.textContent = '⏸ Stop';
      timer = setInterval(() => show(cur + 1), 3500);
    };
    els.forEach((g, k) => onActivate(g, () => { stop(); show(FRAME_STEPS.findIndex((s) => s.node === k)); }));
    show(0);
  }

  // ------------------------------------------------------------------ section 4
  function initStates(game) {
    const svg = document.getElementById('state-svg');
    arrowDefs(svg);
    const S = STATES;
    const rx = 62;
    const ry = 28;
    const E = [
      ['M157,140 C200,110 220,85 238,78', 'Space / tap', 175, 100],
      ['M362,70 L468,70', 'countdown = 0', 415, 60],
      ['M490,46 C450,0 350,0 316,43', 'goal (< 7)', 415, 16],
      ['M520,98 L520,207', 'P / Esc', 490, 160],
      ['M540,207 L540,98', 'resume', 576, 160],
      ['M478,92 C430,140 380,180 340,210', 'goal (= 7)', 448, 162],
      ['M300,207 L300,99', 'Space / tap', 260, 160],
    ];
    E.forEach(([d, l, x, y]) => edge(svg, d, l, x, y));
    const els = {};
    for (const [id, s] of Object.entries(S)) {
      const g = svgEl('g', { class: 'node', 'data-id': id, tabindex: 0, role: 'button' }, svg);
      svgEl('ellipse', { cx: s.x, cy: s.y, rx, ry }, g);
      const t = svgEl('text', { x: s.x, y: s.y + 5 }, g);
      t.textContent = id;
      els[id] = g;
      onActivate(g, () => select(id));
    }
    const card = document.getElementById('state-card');
    function select(id) {
      Object.entries(els).forEach(([k, g]) => g.classList.toggle('active', k === id));
      const s = S[id];
      card.innerHTML = `<h4>phase = '${s.title}'</h4><p>${s.text}</p><b>Ways out</b><ul>${s.out.map((o) => `<li>${o}</li>`).join('')}</ul>`;
    }
    const live = document.getElementById('live-phase');
    function setLive(phase) {
      Object.entries(els).forEach(([k, g]) => g.classList.toggle('live', k === phase));
      live.textContent = phase;
    }
    game.onPhaseChange(setLive);
    setLive(game.state.phase);
    select('play');
  }

  // ------------------------------------------------------------------ section 5
  function initBounce() {
    const svg = document.getElementById('bounce-svg');
    arrowDefs(svg);
    const C = P.physics.CONFIG;
    const top = 50;
    const h = 200;
    const px = 70;
    svgEl('rect', { x: 0, y: 0, width: 560, height: 300, fill: '#0f1a2b', rx: 8 }, svg);
    svgEl('rect', { x: px - 14, y: top, width: 14, height: h, fill: '#4fd1c5', rx: 3 }, svg);
    svgEl('line', { x1: px, y1: top + h / 2, x2: 540, y2: top + h / 2, stroke: 'rgba(255,255,255,.15)', 'stroke-dasharray': '6 6' }, svg);
    for (const [y, l] of [[top, 'top edge (-1)'], [top + h / 2, 'centre (0)'], [top + h, 'bottom edge (+1)']]) {
      const t = svgEl('text', { x: px - 20, y: y + 4, class: 'elabel', 'text-anchor': 'end' }, svg);
      t.setAttribute('style', 'text-anchor:end');
      t.textContent = l.split(' (')[1].replace(')', '');
    }
    const incoming = svgEl('path', { class: 'edge', 'stroke-dasharray': '4 4' }, svg);
    const out = svgEl('path', { class: 'edge hot' }, svg);
    const arc = svgEl('path', { fill: 'none', stroke: '#f6ad55', 'stroke-width': 2 }, svg);
    const angleTxt = svgEl('text', { fill: '#f6ad55', 'font-size': 14, 'font-weight': 600 }, svg);
    const ball = svgEl('circle', { r: 9, fill: '#fff', style: 'cursor:grab' }, svg);
    const slider = document.getElementById('bounce-offset');
    const readout = document.getElementById('bounce-readout');

    function draw() {
      const offset = Number(slider.value);
      const v = P.physics.bounceVelocity(offset, 1, 1, C.maxBounceAngle);
      const by = top + h / 2 + (offset * h) / 2;
      const bx = px + 9;
      ball.setAttribute('cx', bx);
      ball.setAttribute('cy', by);
      incoming.setAttribute('d', `M470,${by + 40} L${bx + 14},${by + 2}`);
      const L = 260;
      out.setAttribute('d', `M${bx},${by} L${bx + v.vx * L},${by + v.vy * L}`);
      const a = Math.atan2(v.vy, v.vx);
      const R = 60;
      arc.setAttribute('d', `M${bx + R},${by} A${R},${R} 0 0 ${a > 0 ? 1 : 0} ${bx + R * Math.cos(a)},${by + R * Math.sin(a)}`);
      angleTxt.setAttribute('x', bx + R + 8);
      angleTxt.setAttribute('y', by + (a > 0 ? 18 : -8) + Math.sin(a / 2) * 30);
      const deg = Math.round((a * 180) / Math.PI);
      angleTxt.textContent = `${Math.abs(deg)}°`;
      const speed = 500;
      const vv = P.physics.bounceVelocity(offset, speed, 1, C.maxBounceAngle);
      readout.innerHTML = `offset = ${offset.toFixed(2)}   (ball.y − paddle centre) ÷ half paddle height<br/>
        angle  = offset × ${Math.round((C.maxBounceAngle * 180) / Math.PI)}° = ${deg}° ${deg < 0 ? '(upwards)' : deg > 0 ? '(downwards)' : '(straight)'}<br/>
        at ${speed} px/s → vx = ${vv.vx.toFixed(0)}, vy = ${vv.vy.toFixed(0)}`;
    }
    slider.oninput = draw;
    let dragging = false;
    const toOffset = (ev) => {
      const pt = svg.createSVGPoint();
      pt.x = ev.clientX; pt.y = ev.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      slider.value = P.physics.clamp((p.y - top - h / 2) / (h / 2), -1, 1);
      draw();
    };
    svg.addEventListener('pointerdown', (e) => { dragging = true; svg.setPointerCapture(e.pointerId); toOffset(e); });
    svg.addEventListener('pointermove', (e) => dragging && toOffset(e));
    svg.addEventListener('pointerup', () => { dragging = false; });
    svg.style.touchAction = 'none';
    draw();
  }

  // ------------------------------------------------------------------ section 6
  function initTunnel(game) {
    const svg = document.getElementById('tunnel-svg');
    const speedEl = document.getElementById('tunnel-speed');
    const subEl = document.getElementById('tunnel-sub');
    const result = document.getElementById('tunnel-result');
    const label = document.getElementById('tunnel-speed-label');
    const TICK = game.TICK;

    function draw() {
      const speed = Number(speedEl.value);
      label.textContent = speed;
      const useSub = subEl.checked;
      // Build a throw-away state and reuse the real collision test.
      const s = P.physics.createState({ rng: () => 0.5 });
      const C = s.cfg;
      s.right.x = 400; s.right.y = 40;
      s.ball.y = 85;
      const perTick = speed * TICK;
      const subSteps = useSub ? Math.max(1, Math.ceil(perTick / (C.ballRadius / 2))) : 1;
      const tickPos = [];
      const subPos = [];
      let hitAt = null;
      for (let x = 30; x < 780 && hitAt === null; x += perTick) {
        tickPos.push(x);
        for (let k = 1; k <= subSteps; k++) {
          const sx = x + (perTick * k) / subSteps;
          if (k < subSteps) subPos.push(sx);
          s.ball.x = sx;
          if (P.physics.hitsPaddle(s, s.right)) { hitAt = sx; break; }
        }
      }
      svg.innerHTML = '';
      svgEl('rect', { x: 0, y: 0, width: 800, height: 170, fill: '#0f1a2b', rx: 8 }, svg);
      svgEl('rect', { x: 400, y: 40, width: C.paddleWidth, height: C.paddleHeight, fill: '#f6ad55', rx: 2 }, svg);
      subPos.forEach((x) => svgEl('circle', { cx: x, cy: 85, r: 2, fill: '#63b3ed' }, svg));
      tickPos.forEach((x, i) => svgEl('circle', { cx: x, cy: 85, r: C.ballRadius, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.25 + (0.75 * i) / tickPos.length }, svg));
      if (hitAt !== null) svgEl('circle', { cx: hitAt, cy: 85, r: C.ballRadius, fill: '#68d391' }, svg);
      const t = svgEl('text', { x: 12, y: 160, class: 'elabel', style: 'text-anchor:start' }, svg);
      t.textContent = `○ ball position at each ${(TICK * 1000).toFixed(1)} ms tick (${perTick.toFixed(1)} px apart)${useSub ? `   • sub-steps: ${subSteps} per tick` : ''}`;
      const window_ = C.paddleWidth + 2 * C.ballRadius;
      result.innerHTML = hitAt !== null
        ? `<b class="ok-badge">✓ Collision detected</b> — the ball bounces.`
        : `<b class="bad-badge">✗ Ball passed straight through the paddle!</b>`;
      result.innerHTML += `<p class="muted">The ball "touches" the paddle only within a ${window_} px wide zone (paddle ${C.paddleWidth} px + ball diameter ${2 * C.ballRadius} px).
        Jumps bigger than that <i>may</i> skip it — whether they do is pure luck of where the ticks land (try a few speeds with sub-steps off). With sub-steps each jump is ≤ ${C.ballRadius / 2} px, so this can never happen, no matter how fast the ball or how slow the device.</p>`;
    }
    speedEl.oninput = draw;
    subEl.onchange = draw;
    draw();
  }

  // ------------------------------------------------------------------ section 7
  function initAI() {
    const svg = document.getElementById('ai-svg');
    arrowDefs(svg);
    const angleEl = document.getElementById('ai-angle');
    const yEl = document.getElementById('ai-y');
    const readout = document.getElementById('ai-readout');
    const C = P.physics.CONFIG;
    const H = C.height;
    const r = C.ballRadius;
    const faceX = C.width - C.paddleMargin - C.paddleWidth - r;

    // Difficulty table straight from ai.DIFFICULTY
    const rows = Object.entries(P.ai.DIFFICULTY).map(([k, d]) =>
      `<tr><td><b>${k}</b></td><td>${Math.round(d.reaction * 100)}%</td><td>±${d.error}px</td><td>${Math.round(d.speed * 100)}%</td></tr>`);
    document.getElementById('ai-table').innerHTML =
      `<tr><th></th><th title="How far the ball must travel towards the AI before it reacts">reacts after</th><th title="Random aim error, re-rolled each hit">aim error</th><th title="Share of max paddle speed">top speed</th></tr>${rows.join('')}`;

    function draw() {
      const deg = Number(angleEl.value);
      document.getElementById('ai-angle-label').textContent = `${deg}° ${deg < 0 ? 'up' : deg > 0 ? 'down' : ''}`;
      const a = (deg * Math.PI) / 180;
      const ball = { x: 120, y: Number(yEl.value), vx: Math.cos(a) * 500, vy: Math.sin(a) * 500 };
      ball.y = P.physics.clamp(ball.y, r, H - r);
      const predicted = P.ai.predictY(ball, faceX, H, r);
      const rawY = ball.y + (ball.vy * (faceX - ball.x)) / ball.vx;

      // Simulate the real zig-zag path with wall reflections.
      const pts = [[ball.x, ball.y]];
      let { x, y, vx, vy } = ball;
      let bounces = 0;
      while (x < faceX && bounces < 40) {
        const tWall = vy > 0 ? (H - r - y) / vy : vy < 0 ? (r - y) / vy : Infinity;
        const tFace = (faceX - x) / vx;
        if (tFace <= tWall) { x = faceX; y += vy * tFace; pts.push([x, y]); break; }
        x += vx * tWall; y += vy * tWall; vy = -vy; bounces++;
        pts.push([x, y]);
      }

      svg.innerHTML = '';
      arrowDefs(svg);
      for (const [oy, op] of [[-H, 0.35], [0, 1], [H, 0.35]]) {
        svgEl('rect', { x: 0, y: oy, width: C.width, height: H, fill: '#0f1a2b', stroke: '#263552', 'stroke-width': 3, opacity: op }, svg);
        if (oy !== 0) {
          const t = svgEl('text', { x: 400, y: oy + (oy < 0 ? 40 : H - 20), class: 'elabel', 'font-size': 26 }, svg);
          t.textContent = 'mirrored court';
        }
      }
      svgEl('line', { x1: 400, y1: 0, x2: 400, y2: H, stroke: 'rgba(255,255,255,.15)', 'stroke-width': 3, 'stroke-dasharray': '12 14' }, svg);
      svgEl('rect', { x: C.width - C.paddleMargin - C.paddleWidth, y: (predicted ?? H / 2) - C.paddleHeight / 2, width: C.paddleWidth, height: C.paddleHeight, fill: '#f6ad55', opacity: 0.85 }, svg);
      svgEl('line', { x1: ball.x, y1: ball.y, x2: faceX, y2: rawY, stroke: '#b794f4', 'stroke-width': 4, 'stroke-dasharray': '14 10' }, svg);
      svgEl('circle', { cx: faceX, cy: rawY, r: 12, fill: 'none', stroke: '#b794f4', 'stroke-width': 4 }, svg);
      svgEl('polyline', { points: pts.map((p) => p.join(',')).join(' '), fill: 'none', stroke: '#4fd1c5', 'stroke-width': 5 }, svg);
      svgEl('circle', { cx: ball.x, cy: ball.y, r: 14, fill: '#fff' }, svg);
      if (predicted !== null) svgEl('circle', { cx: faceX, cy: predicted, r: 16, fill: '#f56565' }, svg);
      const end = pts[pts.length - 1];
      readout.innerHTML = `straight-line y at paddle = ${rawY.toFixed(0)}  <span class="muted">(outside court if &lt;0 or &gt;${H})</span><br/>
        folded back ⇒ predictY() = <b>${predicted.toFixed(1)}</b><br/>
        step-by-step simulation  = ${end[1].toFixed(1)} after ${bounces} wall bounce${bounces === 1 ? '' : 's'} ${Math.abs(end[1] - predicted) < 0.5 ? '<span class="ok-badge">✓ match</span>' : '<span class="bad-badge">✗ mismatch</span>'}`;
    }
    angleEl.oninput = draw;
    yEl.oninput = draw;
    draw();
  }

  // ------------------------------------------------------------------ section 8
  function initChecklist() {
    const items = [
      'physics.js has no DOM / window access (it runs in Node tests)',
      'Only physics.js mutates the game state; render.js / sound.js only read it',
      'AI returns an intent in -1..1 and goes through the same paddle speed limit',
      'Paddle hit only checks the paddle the ball is moving towards (no double-bounce sticking)',
      'Ball is pushed outside the paddle after a hit',
      'Sub-steps keep each ball move ≤ half the radius',
      'Fixed 1/120 s tick with a 0.25 s frame cap',
      'Game pauses when switching to the "How it works" tab',
      'Unit tests pass: node --test prototypes/ping-pong/tests/',
      'Nothing outside prototypes/ping-pong/ was changed',
    ];
    const box = document.getElementById('checklist');
    const KEY = 'pingpong-review-checklist';
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { /* ignore */ }
    items.forEach((text, i) => {
      const l = document.createElement('label');
      l.innerHTML = `<input type="checkbox" ${saved[i] ? 'checked' : ''}/> <span>${esc(text)}</span>`;
      l.classList.toggle('ok', !!saved[i]);
      l.querySelector('input').onchange = (e) => {
        saved[i] = e.target.checked;
        l.classList.toggle('ok', e.target.checked);
        try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (_) { /* ignore */ }
      };
      box.appendChild(l);
    });
  }

  function init(container, game) {
    container.innerHTML = html();
    initArch();
    initFrame();
    initStates(game);
    initBounce();
    initTunnel(game);
    initAI();
    initChecklist();
  }

  root.Pong.explainer = { init, extractFunction, highlight };
})(window);
