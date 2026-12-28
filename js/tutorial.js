// The tutorial: a short map of its own (OB.lesson) that teaches rolling, jumping, boosting and the hook, then says what
// each game mode is. It starts by itself for new players only, and anyone can play it again from Settings.
// It runs only in this browser, so nothing done here counts for orbs, times or ranks.
(() => {
  const $ = id => document.getElementById(id), U = OB.ui, net = OB.net, socket = U.socket, HOLD = 1000; // ms to hold O to skip
  const key = k => OB.keyName(OB.keys[k]), touch = () => document.body.classList.contains('touch');
  // one tip for each part of the map; OB.lesson.steps says where each part ends
  const TIPS = [
    () => touch() ? 'Hold ▶ to roll right' : `Hold ${key('KeyD')} to roll right. ${key('KeyA')} rolls left.`,
    () => touch() ? 'Tap Jump to get over the wall' : `Press ${key('Space')} to jump over the wall`,
    () => touch() ? 'Big gap! Jump, then tap Boost to dash across.' : `Big gap! Jump, then press ${key('ShiftLeft')} to dash across.`,
    () => touch() ? 'Too high to jump! Hold ▲ and tap Boost to go up. Holding ▼ boosts you down.' : `Too high to jump! Hold ${key('KeyW')} and press ${key('ShiftLeft')} to boost up. Holding ${key('KeyS')} boosts you down.`,
    () => touch() ? 'Now the hook! Jump, then touch the bar above you and hold to swing. Let go to fly.' : 'Now the hook! Jump, then aim at the bar above you and hold click to swing. Let go to fly.',
    () => 'Nice! Roll to the orange line.'
  ];
  let at = 0, praise = 0, finished = false; // which tip, until when the "Nice!" shows, and if they reached the end

  let known = false, heard = !socket; // known: not a new player. heard: the server has told us what they did before
  try { known = localStorage.getItem('tutorial') === 'done'; } catch {}
  const done = () => { known = true; try { localStorage.setItem('tutorial', 'done'); } catch {} };
  const start = () => {
    if (!window.__orb) return;
    if (net.mode === 'spark') return void ($('status').textContent = 'Finish your race first.');
    socket?.emit('leave'); U.search?.(false); U.closeAfter(); $('status').textContent = '';
    U.setMode('tutorial'); OB.resume();
  };

  net.tutorial = {
    show(on) {
      at = 0; praise = 0; finished = false; $('tour').hidden = true; $('hint').hidden = $('skipTut').hidden = !on; letGo();
      if (on) $('skipText').textContent = touch() ? 'Skip tutorial' : oFree() ? `Hold ${OB.keyName('KeyO')} to skip` : 'Click here to skip';
    },
    // each step of the game
    after(orb) {
      const x = orb.body.position.x;
      if (x > OB.lesson.steps[at] && orb.body.position.y < 1200) { at++; praise = Date.now() + 700; U.snd(700, .18, 'triangle', .1); U.later(() => U.snd(1050, .25, 'triangle', .1), 90); }
      if (x > OB.lesson.finish) { // the end: what is there to play
        finished = true; net.frozen = true; done(); letGo(); $('hint').hidden = $('skipTut').hidden = true; $('tour').hidden = false;
        $('tourMore').textContent = touch() ? 'More moves: on the hook, ▲ and ▼ pull you up and down. Hold ▼ on the ground to drift. In Global, hold Jump while falling to glide.'
          : `More moves: on the hook, ${key('KeyW')} and ${key('KeyS')} pull you up and down. Hold ${key('KeyS')} on the ground to drift. In Global, hold ${key('Space')} while falling to glide. You can change the keys in Settings.`;
        [523, 659, 784, 1047].forEach((f, i) => U.later(() => U.snd(f, .35, 'triangle', .1), i * 110));
      }
    },
    // each frame
    draw() {
      if (net.mode !== 'tutorial' || finished) return;
      const nice = Date.now() < praise, text = nice ? '✓ Nice!' : TIPS[at]();
      if ($('hint').textContent !== text) { $('hint').textContent = text; $('hint').className = nice ? 'ok' : ''; }
    },
    // the menu was opened, by skipping, by finishing, or with Esc
    quit() {
      const text = finished ? 'Pick a username, then choose what to play!' : 'You can play the tutorial any time from Settings.';
      done(); U.setMode('practice'); U.view('home'); $('status').textContent = text;
    }
  };

  // skipping: hold O on a keyboard, or press the button
  let timer = 0;
  const oFree = () => !Object.values(OB.keys).includes('KeyO'); // someone may have picked O as a game key
  const letGo = () => { clearTimeout(timer); timer = 0; $('skipTut').className = ''; };
  addEventListener('keydown', e => {
    if (e.code !== 'KeyO' || e.repeat || timer || net.mode !== 'tutorial' || finished || !oFree()) return;
    $('skipTut').className = 'holding'; timer = setTimeout(() => OB.pause(), HOLD);
  });
  addEventListener('keyup', e => { if (e.code === 'KeyO') letGo(); });
  addEventListener('blur', letGo);
  $('skipTut').onclick = $('tourGo').onclick = () => OB.pause();
  $('tutorialBtn').onclick = start;

  // new players: start as soon as everything has loaded, unless they are typing a username
  socket?.on('you', v => { heard = true; if (v.t || v.w || v.hooks || v.jumps || v.owner) done(); });
  const waiting = setInterval(() => {
    if (known) return clearInterval(waiting);
    if (heard && window.__orb && net.mode === 'practice' && !$('home').hidden && document.activeElement?.tagName !== 'INPUT') { clearInterval(waiting); start(); }
  }, 300);
  // and if they go straight for a game mode, the tutorial comes first
  addEventListener('click', e => { if (!known && heard && window.__orb && net.mode === 'practice' && e.target.closest?.('#online')) { e.stopImmediatePropagation(); clearInterval(waiting); start(); } }, true);
})();
