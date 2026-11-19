/*
 * app.js — page bootstrap: creates the game, builds the explainer and
 * switches between the two tabs (also via the URL hash: #play / #how).
 */
(function (root) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const game = root.Pong.createGame($('court'), {
    mode: $('ctl-mode'),
    difficulty: $('ctl-difficulty'),
    debug: $('ctl-debug'),
    sound: $('ctl-sound'),
    restart: $('ctl-restart'),
  });
  root.Pong.explainer.init($('doc-body'), game);

  const tabs = document.querySelectorAll('[role="tab"]');
  function show(name) {
    tabs.forEach((t) => {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on));
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    game.setActive(name === 'play'); // pause the game while reading the docs
    if (name === 'play') $('court').focus({ preventScroll: true });
    try {
      if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
    } catch (_) { /* some browsers forbid this on file:// URLs — the tab still switches */ }
  }
  tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.tab)));
  // Section links in the table of contents keep the docs tab open.
  document.querySelectorAll('.toc a').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelector(a.getAttribute('href')).scrollIntoView({ behavior: 'smooth' });
  }));
  show(location.hash === '#how' ? 'how' : 'play');
})(window);
