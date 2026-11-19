# Ping-Pong prototype

A small, dependency-free browser ping-pong game with a built-in **"How it works"** tab
that explains the implementation with clickable diagrams and live demos.

- **Play:** open `index.html` in a browser (works from `file://`, or `npx serve prototypes/ping-pong`).
- **Test:** `node --test prototypes/ping-pong/tests/` (Node 18+, no install needed).

| File | Responsibility |
|------|----------------|
| `src/physics.js` | All game rules: pure `step(state, intents, dt)` → events. No DOM. |
| `src/ai.js` | Computer opponent: predicts the ball, outputs an intent like a human would. |
| `src/input.js` | Keyboard / mouse / touch → intents (-1..1). |
| `src/main.js` | Wiring + fixed-timestep (1/120 s) game loop. |
| `src/render.js` | Canvas drawing (read-only on state) + cosmetic effects + debug overlay. |
| `src/sound.js` | Web Audio beeps driven by physics events. |
| `src/app.js` | Page bootstrap and tab switching. |
| `src/explainer.js` | The "How it works" tab; demos call the real game functions. |
| `tests/physics.test.js` | Node unit tests for physics and AI. |

It is self-contained and does not touch `backend/` or `tg-mini-app/`.
