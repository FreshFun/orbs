// The ! blocks in Global: bump one and a box shows how a move works, with a small moving picture. Also the few tips new players get.
// It all runs in this browser only: the blocks aren't solid, so the server doesn't need to know about them.
// Where they are: OB.level.help in js/level.js. What they say: MOVES below.
(() => {
  const $ = id => document.getElementById(id), net = OB.net, U = OB.ui, { socket, snd } = U;
  const HALF = 27, FAR = 230, STAY = 4000; // half a block; how far you roll before the box closes, and the least ms it stays
  const GOLD = 0xffc53d, BLUE = 0x5b8dea; // new blocks, and ones you have already read
  const touch = () => document.body.classList.contains('touch'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const BUTTONS = { ShiftLeft: 'Boost', Space: 'Jump', KeyW: '▲', KeyS: '▼', Mouse: 'Touch and hold' };
  const key = k => touch() ? BUTTONS[k] : k === 'Mouse' ? 'Hold click' : OB.keyName(OB.keys[k]);

  // The picture is 240 x 120 with the floor at y = 104. at: where the ball is after t seconds, lit: which keys are down,
  // more: anything else to draw, long: seconds until it starts over, still: the moment shown to people who asked for less motion
  const FLOOR = 94, part = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a))), out = t => 1 - (1 - t) ** 3;
  const ring = (c, x, y, t) => { if (t <= 0 || t >= 1) return; c.strokeStyle = `rgba(111,231,255,${1 - t})`; c.lineWidth = 3 * (1 - t) + .5; c.beginPath(); c.arc(x, y, 10 + 26 * t, 0, 7); c.stroke(); };
  const bar = (c, x, y, w, h = 10) => { c.fillStyle = '#1b2342'; c.strokeStyle = '#6fe7ff'; c.lineWidth = 1.5; c.beginPath(); c.rect(x, y, w, h); c.fill(); c.stroke(); };
  const MOVES = {
    boost: {
      title: 'Boost', keys: ['ShiftLeft'], long: 2.4, still: 1.25,
      text: () => `${touch() ? 'Tap' : 'Press'} ${key('ShiftLeft')} to dash the way you're going. It uses up your Boost bar, which fills back up fastest on the ground.`,
      at: t => [t < 1 ? 20 + 50 * t : 70 + 150 * out(part(t, 1, 1.5)) + 90 * part(t, 1.5, 2.4), FLOOR], lit: t => t > .95 && t < 1.3 ? ['ShiftLeft'] : [], more: (c, t) => ring(c, 70, FLOOR, part(t, 1, 1.5))
    },
    up: {
      title: 'Boost up', keys: ['KeyW', 'ShiftLeft'], long: 2.7, still: 1,
      text: () => `Too high to jump? Hold ${key('KeyW')} and ${touch() ? 'tap' : 'press'} ${key('ShiftLeft')} to shoot up. Hold ${key('KeyS')} instead to shoot down.`,
      at: t => t < 1.2 ? [95 + 25 * part(t, .7, 1.2), FLOOR - 72 * out(part(t, .7, 1.2))] : [120 + 60 * part(t, 1.2, 1.7), 22 + 18 * part(t, 1.2, 1.7) ** 2], lit: t => [...(t > .35 && t < 1.2 ? ['KeyW'] : []), ...(t > .65 && t < 1 ? ['ShiftLeft'] : [])],
      more: (c, t) => { bar(c, 145, 50, 80, 53); ring(c, 95, FLOOR, part(t, .7, 1.2)); }
    },
    hook: {
      title: 'Hook', keys: ['Mouse'], long: 2.6, still: 1,
      text: () => touch() ? 'Touch and hold a wall or bar above you to swing from it. Let go to fly. ▲ and ▼ pull you up and down the rope.' : `Aim at a wall or bar and hold click to swing from it. Let go to fly. ${key('KeyW')} and ${key('KeyS')} pull you up and down the rope.`,
      at: t => { const q = a => [110 + 62 * Math.sin(a), 24 + 62 * Math.cos(a)], s = q(-1); if (t < .5) { const k = part(t, 0, .5); return [15 + (s[0] - 15) * k, FLOOR + (s[1] - FLOOR) * out(k)]; } if (t < 1.6) return q(-Math.cos(part(t, .5, 1.6) * Math.PI)); const k = (t - 1.6) / .7, e = q(1); return [e[0] + 75 * k, Math.min(FLOOR, e[1] - 45 * k + 90 * k * k)]; },
      lit: t => t > .5 && t < 1.6 ? ['Mouse'] : [], more: (c, t, [x, y]) => { bar(c, 80, 14, 60); if (t > .5 && t < 1.6) { c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(110, 24); c.stroke(); } }
    },
    drift: {
      title: 'Drift', keys: ['KeyS'], long: 2.5, still: 1.3,
      text: () => `Hold ${key('KeyS')} while you roll fast to fill your Drift bar. Let go for a burst of speed.`,
      at: t => [t < 1.6 ? 15 + 58 * t : 108 + 170 * part(t, 1.6, 2.3), FLOOR], lit: t => t > .2 && t < 1.6 ? ['KeyS'] : [],
      more: (c, t, [x]) => {
        ring(c, 108, FLOOR, part(t, 1.6, 2.1)); const full = t < 1.6 ? part(t, .2, 1.6) : 0; c.fillStyle = '#26304f'; c.fillRect(70, 26, 100, 7); c.fillStyle = '#ffb36b'; c.fillRect(70, 26, 100 * full, 7);
        if (full) for (let i = 0; i < 6; i++) { const k = (t * 3 + i / 6) % 1; c.globalAlpha = 1 - k; c.fillRect(x - 6 - 26 * k, 102 - (i * 37 % 17) * k, 3, 3); } c.globalAlpha = 1;
      }
    },
    glide: {
      title: 'Glide', keys: ['Space'], long: 3.2, still: 1.6,
      text: () => `Hold ${key('Space')} while you're falling to glide. Fall fast first and it turns into forward speed. This only works in Global.`,
      at: t => t < .6 ? [20 + 20 * t, 10 + 100 * t * t] : [32 + 82 * (t - .6), 46 + 17 * (t - .6)], lit: t => t > .6 ? ['Space'] : [],
      more: (c, t, [x, y]) => { if (t < .6) return; c.strokeStyle = 'rgba(159,228,255,.7)'; c.lineWidth = 1.5; for (const i of [0, 1, 2]) { const a = (t * 2 + i / 3) % 1; c.beginPath(); c.moveTo(x - 14 - 30 * a, y - 11 + i * 11); c.lineTo(x - 28 - 30 * a, y - 11 + i * 11); c.stroke(); } }
    }
  };

  let read = new Set(); try { read = new Set(JSON.parse(localStorage.getItem('helped')) || []); } catch {}
  const learned = id => { if (read.has(id)) return; read.add(id); try { localStorage.setItem('helped', JSON.stringify([...read])); } catch {} };
  const blocks = OB.level.help.map(([x, y, id], i) => ({ x, y, id, i, near: false, bump: 0 }));

  // the box
  let open = null, since = 0, face = null, wearing = ''; // open: the block it belongs to
  const close = () => { open = null; $('help').hidden = true; };
  const show = b => {
    const m = MOVES[b.id]; since = performance.now(); if (open === b) return; open = b;
    $('helpTitle').textContent = m.title; $('helpText').textContent = m.text();
    $('helpKeys').replaceChildren(...m.keys.flatMap((k, i) => { const e = document.createElement('kbd'); e.textContent = key(k); e.dataset.k = k; return i ? [' + ', e] : [e]; }));
    $('help').hidden = true; $('help').offsetWidth; $('help').hidden = false; // so it pops in again
  };
  const picture = () => {
    const m = MOVES[open.id], el = $('helpShow'), c = el.getContext('2d'), t = calm.matches ? m.still : (performance.now() - open.from) / 1000 % m.long, at = m.at(t), lit = m.lit(t);
    const skin = net.skin || OB.skin; if (wearing !== skin.id) { wearing = skin.id; face = Object.assign(new Image(), { src: skin.icon || skin.img }); } // your own orb shows the move
    c.setTransform(el.width / 240, 0, 0, el.height / 120, 0, 0); c.clearRect(0, 0, 240, 120);
    c.fillStyle = '#1b2342'; c.fillRect(0, 104, 240, 16); c.fillStyle = '#6fe7ff'; c.fillRect(0, 103.5, 240, 1.5);
    m.more(c, t, at);
    for (let i = 14; i > 0; i--) { if (t - i * .025 < 0) continue; const [x, y] = m.at(t - i * .025); c.fillStyle = `rgba(95,212,255,${.26 * (1 - i / 15)})`; c.beginPath(); c.arc(x, y, 9 * (1 - i / 20), 0, 7); c.fill(); }
    c.save(); c.translate(...at); c.rotate(at[0] / 12); if (face.complete && face.naturalWidth) c.drawImage(face, -10, -10, 20, 20); else { c.fillStyle = '#bfe9ff'; c.beginPath(); c.arc(0, 0, 10, 0, 7); c.fill(); } c.restore();
    for (const e of $('helpKeys').querySelectorAll('kbd')) e.classList.toggle('on', lit.includes(e.dataset.k));
  };

  // a see-through cube that turns, with a ! on each side: the far sides show faintly through the near ones
  const BAR = [[-.24, -.74], [.24, -.74], [.14, .22], [-.14, .22]], DOT = [[-.17, .4], [.17, .4], [.17, .74], [-.17, .74]], RIM = [[-.86, -.86], [.86, -.86], [.86, .86], [-.86, .86]];
  const cube = (g, x, y, h, turn, color) => {
    const at = (k, up) => { const a = turn + k * Math.PI / 2, r = h * Math.SQRT2; return { x: x + Math.cos(a) * r, y: y + up * h + Math.sin(a) * r * .26 }; }, mix = (to, k) => { const c = Phaser.Display.Color.IntegerToColor(color), m = v => v + (to - v) * k; return Phaser.Display.Color.GetColor(m(c.red), m(c.green), m(c.blue)); };
    const level = up => [0, 1, 2, 3].map(k => at(k, up)), sides = [0, 1, 2, 3].map(k => [k, Math.sin(turn + (k + .5) * Math.PI / 2)]).sort((p, q) => p[1] - q[1]); // the far ones first
    g.fillStyle(mix(0, .55), .4).fillPoints(level(1), true);
    for (const [k, front] of sides) {
      const [a, b, d] = [at(k + 1, -1), at(k, -1), at(k + 1, 1)], face = pts => pts.map(([u, v]) => { const p = (u + 1) / 2, q = (v + 1) / 2; return { x: a.x + (b.x - a.x) * p + (d.x - a.x) * q, y: a.y + (b.y - a.y) * p + (d.y - a.y) * q }; }), all = face([[-1, -1], [1, -1], [1, 1], [-1, 1]]), near = front > 0;
      g.fillStyle(mix(0, near ? .42 - .3 * front : .5), near ? .5 : .28).fillPoints(all, true).lineStyle(near ? 2 : 1, mix(255, .25), near ? .95 : .4).strokePoints(all, true);
      if (near) g.lineStyle(1.2, mix(255, .5), .4 * front).strokePoints(face(RIM), true);
      if (Math.abs(front) > .12) for (const part of [BAR, DOT]) { if (near) g.lineStyle(3, mix(0, .65), .7).strokePoints(face(part), true); g.fillStyle(0xffffff, near ? 1 : .22).fillPoints(face(part), true); }
    }
    g.fillStyle(mix(255, .3), .45).fillPoints(level(-1), true).lineStyle(2, mix(255, .6), .9).strokePoints(level(-1), true);
  };
  let stage = null;
  const paint = scene => {
    if (stage?.scene !== scene) stage = { scene, g: scene.add.graphics().setDepth(1.6), glow: blocks.map(b => scene.add.image(b.x, b.y, OB.light(scene)).setDisplaySize(190, 190).setBlendMode('ADD').setDepth(1.5)) };
    const g = stage.g.clear(), see = scene.cameras.main.worldView, now = scene.time.now, k = scene.fx.k || 1;
    for (const b of blocks) {
      const on = scene.track === OB.level && b.x > see.x - 120 && b.x < see.right + 120 && b.y > see.y - 120 && b.y < see.bottom + 120, glow = stage.glow[b.i].setVisible(on);
      b.bump = Math.max(0, b.bump - .035 * k); b.turn = (b.turn ?? b.i) + (calm.matches ? 0 : (.016 + .2 * b.bump ** 2) * k); if (!on) continue;
      const color = read.has(b.id) ? BLUE : GOLD, y = b.y + (calm.matches ? 0 : Math.sin(now / 520 + b.i) * 4) - Math.sin(b.bump * Math.PI) * 20;
      glow.setPosition(b.x, y).setTint(color).setAlpha(.34 + .1 * Math.sin(now / 420 + b.i) + .5 * b.bump); cube(g, b.x, y, HALF * (.8 + .16 * Math.sin(b.bump * Math.PI)), b.turn, color);
    }
  };

  // tips for new players: how to move when they first get to Global, and the hook in their first race. Each comes once
  let v = null, tip = null, until = 0, shown = '';
  socket?.on('you', d => { v = d; });
  const taught = () => { try { return localStorage.getItem('tutorial') === 'done'; } catch { return false; } };
  const hint = text => { if (text === shown) return; shown = text; $('hint').hidden = !text; $('hint').className = ''; $('hint').textContent = text; };
  const tips = orb => {
    const now = performance.now(), p = orb.body.position, at = OB.level.spawn;
    if (tip === 'move' && Math.hypot(p.x - at.x, p.y - at.y) > 190) { tip = 'bump'; until = now + 15000; learned('move'); }
    if (tip === 'bump' && (open || now > until)) tip = null;
    if (tip === 'race' && !net.frozen && $('cd').hidden) { until ||= now + 9000; if (orb.hook || now > until) { tip = null; learned('race'); } }
    hint(tip === 'move' ? touch() ? 'Hold ◀ or ▶ to roll. Tap Jump to jump.' : `${key('KeyA')} and ${key('KeyD')} to roll, ${key('Space')} to jump`
      : tip === 'bump' ? 'Jump into a ! block to learn a move'
        : tip === 'race' && until ? touch() ? 'Touch and hold the bars above you to swing. Let go to fly!' : 'Aim at the bars above you and hold click to swing. Let go to fly!' : '');
  };

  net.help = {
    // the mode changed
    show() {
      close(); for (const b of blocks) b.near = false; shown = ''; until = 0; const m = net.mode;
      tip = !v || taught() ? null : m === 'global' && !read.has('move') && !(v.t || v.w || v.hooks || v.jumps || v.owner) ? 'move' : m === 'spark' && !read.has('race') && !(v.hooks >= 5) ? 'race' : null;
    },
    // after each step in Global: did they bump into one?
    after(orb) {
      if (net.mode !== 'global') return;
      const p = orb.body.position, s = orb.body.velocity, r = orb.r, busy = orb.seat || net.tag?.playing; if (busy && open) close();
      for (const b of blocks) {
        const dx = Math.abs(p.x - b.x), dy = Math.abs(p.y - b.y), hit = dx < HALF + r && dy < HALF + r;
        if (!hit) { if (dx > HALF + r + 12 || dy > HALF + r + 12) b.near = false; continue; }
        if (b.near || busy) continue; b.near = true; if (Math.hypot(s.x, s.y) > 20) continue; // someone flying past isn't asking
        b.bump = 1; if (open !== b) b.from = performance.now(); show(b); learned(b.id); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, c = Math.cos(a), d = Math.sin(a); orb.scene.fx.stars.push({ x: b.x + c * 48, y: b.y - 6 + d * 48, vx: c * 2.6, vy: d * 2.6, life: .8, size: i % 2 ? 4 : 7, beat: i, color: i % 2 ? 0xffffff : 0xffe08a }); } // stars fly outward from around it, never across the !
        [392, 587, 880].forEach((f, i) => setTimeout(() => snd(f, .16, 'triangle', .1), i * 65));
      }
      if (open && Math.hypot(p.x - open.x, p.y - open.y) > FAR && performance.now() - since > STAY) close();
    },
    draw(scene) { paint(scene); if (net.mode === 'global' || net.mode === 'spark') tips(scene.orb); if (open) picture(); }
  };
})();
