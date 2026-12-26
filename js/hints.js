// Tips for new players, one at a time. Each goes away once they do it, and never comes back.
(() => {
  const $ = id => document.getElementById(id), key = k => OB.keyName(OB.keys[k]), touch = () => document.body.classList.contains('touch');
  const TIPS = [
    ['roll', i => i.down('KeyA') || i.down('KeyD'), () => touch() ? 'Use ◀ and ▶ to roll' : `Press ${key('KeyA')} and ${key('KeyD')} to roll`],
    ['jump', i => i.hit('Space'), () => touch() ? 'Tap Jump to jump' : `Press ${key('Space')} to jump`],
    ['boost', i => i.hit('ShiftLeft') || i.hit('ShiftRight'), () => touch() ? 'Tap Boost for a burst of speed' : `Press ${key('ShiftLeft')} for a burst of speed`],
    ['hook', () => !!window.__orb.hook, () => touch() ? 'Touch a wall above you and hold to swing' : 'Aim at a wall above you and hold click to swing']
  ];
  let done; try { done = new Set((localStorage.getItem('tips') || '').split(',')); } catch { done = new Set(); }
  const save = () => { try { localStorage.setItem('tips', [...done].filter(Boolean).join()); } catch {} };
  let now = null, until = 0; // the tip on screen, and until when it shows as done
  OB.hints = {
    // people who already know the game don't need them
    skip() { for (const [id] of TIPS) done.add(id); save(); },
    tick(input) { for (const [id, did] of TIPS) if (!done.has(id) && did(input)) { done.add(id); save(); if (now === id) { until = Date.now() + 900; $('hint').classList.add('ok'); $('hint').textContent = '✓ ' + $('hint').textContent; } } },
    draw(on) {
      if (Date.now() < until && on) return;
      const tip = on && TIPS.find(([id]) => !done.has(id)), text = tip ? tip[2]() : '';
      now = tip ? tip[0] : null; until = 0;
      if ($('hint').textContent !== text) { $('hint').textContent = text; $('hint').hidden = !tip; $('hint').className = ''; }
    }
  };
})();
