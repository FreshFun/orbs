(() => {
  const $ = id => document.getElementById(id);
  const input = {
    keys: new Set(), pressed: new Set(), up: new Set(), mouse: { x: 0, y: 0 }, aim: { x: 0, y: 0 },
    skip: null, // a held key the game itself should not see, because it is being used to sit down
    down(k) { return k !== this.skip && this.keys.has(k); }, hit(k) { return k !== this.skip && this.pressed.has(k); }, released(k) { return this.up.has(k); },
    press(k) { if (!this.keys.has(k)) this.pressed.add(k); this.keys.add(k); },
    release(k) { if (this.keys.delete(k)) this.up.add(k); }
  };
  let paused = true, orb, fx;
  // Keybinds. The game and the server only know the normal keys (the first item of each row), so a changed key is
  // turned into the normal one right here, and nothing else has to know about it.
  const KEYS = [['KeyA', 'Roll left'], ['KeyD', 'Roll right'], ['Space', 'Jump', 'Hold while falling: glide in Global'], ['ShiftLeft', 'Boost'], ['KeyE', 'Grapple', 'Hold at the chess table or Tag pad: join in'],
    ['KeyW', 'Reel in', 'Also aims a boost up'], ['KeyS', 'Reel out', 'Hold on the ground: drift. Also aims a boost down'], ['KeyR', 'Reset'], ['Enter', 'Chat in Global']];
  const BANNED = /^(Escape|Control|Alt|Meta|OS|F\d|CapsLock|NumLock|ScrollLock|ContextMenu|PrintScreen|Pause|$)/; // the browser or Windows uses these
  const keys = OB.keys = Object.fromEntries(KEYS.map(([k]) => [k, k])); // normal key -> the key the player chose
  try {
    const old = { ...keys, ...JSON.parse(localStorage.getItem('keys')) }, codes = KEYS.map(([k]) => old[k]);
    if (new Set(codes).size === KEYS.length && codes.every(c => typeof c === 'string' && !BANNED.test(c))) for (const [k] of KEYS) keys[k] = old[k];
  } catch {}
  const normal = code => KEYS.find(([k]) => keys[k] === code)?.[0] || (code === 'ShiftRight' && keys.ShiftLeft === 'ShiftLeft' ? code : undefined); // either Shift boosts
  let layout; // what is printed on this keyboard, if the browser can tell
  const SIGNS = { ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`' };
  const keyName = c => c === 'ShiftLeft' && keys.ShiftLeft === c ? 'Shift' : layout?.get(c)?.toUpperCase() || SIGNS[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/([a-z])([A-Z])/g, '$1 $2');
  OB.keyName = keyName;
  let waiting = null; // the normal key whose new key we are waiting for
  const rows = new Map(KEYS.map(([k, label, hint]) => {
    const row = document.createElement('div'), text = document.createElement('span'), b = document.createElement('button');
    text.append(label); if (hint) { const s = document.createElement('small'); s.textContent = hint; text.append(s); }
    b.onclick = () => { waiting = k; showKeys('Press the new key. Esc cancels.'); };
    row.append(text, b); $('keys').append(row); return [k, { b, label }];
  }));
  const showKeys = (note = 'Click a key to change it.') => {
    for (const [k, { b, label }] of rows) { b.textContent = k === waiting ? 'Press a key…' : keyName(keys[k]); b.className = k === waiting ? 'wait' : ''; b.setAttribute('aria-label', `${label}: ${b.textContent}`); }
    $('keyNote').textContent = note;
    if (!document.body.classList.contains('touch')) $('say').placeholder = `Press ${keyName(keys.Enter)} to chat`;
  };
  const cancelKey = () => { if (waiting) { waiting = null; showKeys(); } };
  const saveKeys = () => { try { localStorage.setItem('keys', JSON.stringify(keys)); } catch {} };
  addEventListener('keydown', e => {
    if (!waiting) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
    if (e.code === 'Escape') return cancelKey();
    if (BANNED.test(e.code)) return showKeys(`${e.key || 'That key'} can't be used. Press another key, or Esc to cancel.`);
    const k = waiting, other = KEYS.find(([o]) => o !== k && keys[o] === e.code)?.[0], was = keys[k]; waiting = null;
    if (other) keys[other] = was; // taken: the two swap, so nothing is left without a key
    keys[k] = e.code; saveKeys();
    showKeys(other ? `Saved. ${rows.get(other).label} is now ${keyName(was)}.` : 'Saved.');
    addEventListener('keyup', u => u.preventDefault(), { once: true, capture: true }); // letting go of Space must not click the button again
  }, true);
  addEventListener('pointerdown', cancelKey, true);
  $('keysReset').onclick = () => { for (const [k] of KEYS) keys[k] = k; saveKeys(); showKeys('Keys are back to normal.'); };
  showKeys();
  navigator.keyboard?.getLayoutMap?.().then(m => { layout = m; if (!waiting) showKeys(); }).catch(() => {});
  const setPaused = v => {
    cancelKey(); if (v && OB.net.mode === 'trial') OB.net.trial.quit(); if (v && OB.net.mode === 'watch') OB.net.watch.quit(); if (v && OB.net.mode === 'tutorial') OB.net.tutorial.quit(); if (v && OB.net.mode === 'global') OB.net.tag.quit();
    paused = v; $('menu').hidden = !v; if (!v) { $('orbs').hidden = $('board').hidden = $('trials').hidden = true; $('home').hidden = false; } input.keys.clear(); held.clear(); $('close').hidden = !v || OB.net.mode === 'practice';
    if (!v) { document.activeElement.blur(); window.focus(); fx.audio ||= new (window.AudioContext || window.webkitAudioContext)(); fx.audio.resume(); OB.music.sync(); }
  };
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return; // typing (the music slider isn't)
    // Esc opens the menu, and only closes it again during a Global or Race session
    if (e.code === 'Escape') { if (!paused || OB.net.mode !== 'practice') setPaused(!paused); return; }
    if (paused || OB.net.mode === 'watch') return; // watching has its own keys, in js/watch.js
    const k = normal(e.code); if (!k) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault(); // so Tab, arrows and so on only play the game
    input.press(k);
  });
  addEventListener('keyup', e => input.release(normal(e.code)));
  addEventListener('blur', () => input.keys.clear());
  // one finger aims and grapples while others hold buttons, so each pointer is tracked by id
  let aimId;
  const point = e => Object.assign(input.mouse, { x: e.clientX, y: e.clientY });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.pointerId === aimId) point(e); });
  addEventListener('pointerdown', e => { if (!paused && e.target.tagName === 'CANVAS') { aimId = e.pointerId; point(e); input.press('Mouse'); } });
  const held = new Map(); // pointer id -> key held by a touch button
  const hold = (id, k) => {
    const old = held.get(id); if (old === k) return;
    held.delete(id);
    if (old && ![...held.values()].includes(old)) input.release(old);
    if (k) { held.set(id, k); input.press(k); }
  };
  $('pad').addEventListener('pointerdown', e => { const k = e.target.dataset.k; if (k && !paused) { e.preventDefault(); hold(e.pointerId, k); } });
  // sliding a thumb from one button to another switches keys
  addEventListener('pointermove', e => { if (held.has(e.pointerId)) hold(e.pointerId, document.elementFromPoint(e.clientX, e.clientY)?.dataset?.k || held.get(e.pointerId)); });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => {
    hold(e.pointerId, null);
    if (e.pointerId === aimId) { aimId = undefined; input.release('Mouse'); }
  });
  $('tMenu').onclick = $('menuBtn').onclick = () => setPaused(true);
  $('close').onclick = () => setPaused(false);
  addEventListener('contextmenu', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
  const touch = () => { document.body.classList.add('touch'); $('say').placeholder = 'Tap to chat'; };
  if (matchMedia('(pointer: coarse)').matches) touch();
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') touch(); });

  class Lab extends Phaser.Scene {
    create() {
      this.bg = this.add.graphics(); this.air = this.add.graphics().setDepth(2); this.solids = [];
      fx = this.fx = new OB.FX(this);
      this.setTrack(OB.level);
      OB.setTrack = i => this.setTrack(i == null ? OB.level : i === 'lesson' ? OB.lesson : OB.tracks[i]);
      this.rope = this.add.graphics().setDepth(6); for (const [id, img] of art) {
        const s = OB.skinOf(id);
        if (s.frames) this.textures.addSpriteSheet(id, img, { frameWidth: 128, frameHeight: 128, endFrame: s.frames - 1 });
        else this.textures.addImage(id, img);
      }
      this.face = this.add.image(0, 0, OB.skin.id).setDisplaySize(OB.R * 2, OB.R * 2);
      this.ball = this.add.container(0, 0, [this.face]).setDepth(7); this.acc = 0; this.big = 1; // big: the size it is drawn at, which follows orb.size smoothly
    }
    // swap the map: Global uses the hub, Race uses the long track
    setTrack(L) {
      if (L === this.track) return;
      this.track = L;
      const M = Phaser.Physics.Matter.Matter, bg = this.bg.clear();
      if (orb) for (const b of [orb.body, ...this.solids.map(s => s.body)]) M.Composite.remove(this.matter.world.localWorld, b);
      bg.lineStyle(1, 0x6f7fd0, .08);
      for (let x = 0; x <= L.w; x += 100) bg.lineBetween(x, 0, x, L.h);
      for (let y = 0; y <= L.h; y += 100) bg.lineBetween(0, y, L.w, y);
      for (let i = 0; i < L.w / 14; i++) { const r = Math.random() * 3; bg.fillStyle(0x9fb4ff, Math.random() * .35).fillRect(Math.random() * L.w, Math.random() * L.h, r, r); }
      const paint = (pts, c) => bg.fillStyle(0x1b2342).fillPoints(pts, true).lineStyle(7, c, .08).strokePoints(pts, true).lineStyle(1.5, c, .7).strokePoints(pts, true);
      this.solids = L.solids.map(([x, y, w, h, deg = 0, slick, hidden]) => {
        const body = this.matter.add.rectangle(x, y, w, h, { isStatic: true, angle: deg * Math.PI / 180, friction: 0 });
        if (!hidden) paint(body.vertices.map(v => ({ x: v.x, y: v.y })), slick ? 0xff6b8a : L.tint?.(x) || L.color || 0x6fe7ff);
        return { body, slick };
      });
      for (const [x, y, w, h] of L.fakes || []) paint([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({ x: x + i * w / 2, y: y + j * h / 2 })), L.tint(x));
      this.signs?.forEach(t => t.destroy());
      this.signs = (L.signs || []).map(([x, y, text]) => this.add.text(x, y, text, { fontFamily: 'Orbitron, sans-serif', fontSize: '34px', color: '#6fb4ff' }).setOrigin(.5).setAlpha(.45).setDepth(1));
      orb = this.orb = new OB.Orb(this, this.solids, L); window.__orb = orb;
      fx.trail.length = 0;
      this.cameras.main.setBounds(0, 0, L.w, L.h).centerOn(L.spawn.x, L.spawn.y);
      this.focus = { ...L.spawn };
    }
    update(_, delta) {
      const cam = this.cameras.main, p = orb.body.position, v = orb.body.velocity, dt = Math.min(delta, 50);
      const w = cam.getWorldPoint(input.mouse.x, input.mouse.y); input.aim.x = Math.round(w.x); input.aim.y = Math.round(w.y);
      if (!paused || OB.net.mode !== 'practice') {
        const STEP = 1000 / 60;
        for (this.acc += dt; this.acc >= STEP; this.acc -= STEP) {
          orb.prev = { x: orb.body.position.x, y: orb.body.position.y };
          if (OB.net.tick(input)) { orb.step(input, fx); OB.net.after(orb); }
          input.pressed.clear(); input.up.clear();
        }
      }
      OB.net.watch?.pose(this, dt); // watching a run: the ball goes where the recording says
      // draw between the last two physics steps, so the orb moves evenly at any screen refresh rate
      const now = orb.body.position, was = orb.prev, a = Math.min(1, this.acc / (1000 / 60)), off = OB.net.off;
      const smooth = was && Math.hypot(now.x - was.x, now.y - was.y) < 60; // don't glide across a reset
      off.x *= Math.pow(.85, dt / 16.7); off.y *= Math.pow(.85, dt / 16.7);
      const view = orb.view = { x: (smooth ? was.x + (now.x - was.x) * a : now.x) + off.x, y: (smooth ? was.y + (now.y - was.y) * a : now.y) + off.y };
      const sp = Math.hypot(v.x, v.y), ease = 1 - Math.pow(.87, dt / 16.7);
      this.focus.x += (view.x + v.x * 9 - this.focus.x) * ease; this.focus.y += (view.y + v.y * 6 - this.focus.y) * ease;
      const base = Math.max(.55, Math.min(1.15, this.scale.height / 800, this.scale.width / 700));
      cam.zoom += (base * (1 - Math.min(sp, 25) * .009 + fx.punch * .07) - cam.zoom) * .08;
      cam.centerOn(this.focus.x, this.focus.y + OB.net.low / 2 / cam.zoom);
      fx.draw(orb, dt); OB.net.draw(this);

      // moving streaks in the updrafts, arrows on the speed pads
      const air = this.air.clear(), now2 = this.time.now;
      for (const [x, y, w, h, kind] of this.track.zones || []) {
        if (kind === 'wind') {
          air.fillStyle(0x7fd8ff, .05).fillRect(x - w / 2, y - h / 2, w, h).lineStyle(3, 0x9fe4ff, .35);
          for (let i = 0; i < h / 90; i++) { const lx = x - w / 2 + 14 + i * 67 % (w - 28), ly = y + h / 2 - (i * 90 + now2 * .5) % (h - 60); air.lineBetween(lx, ly, lx, ly - 46); }
        } else {
          air.fillStyle(0xffb36b, .1).fillRect(x - w / 2, y - h / 2, w, h).lineStyle(4, 0xffb36b, .35 + .3 * Math.sin(now2 / 160));
          for (const i of [-1, 1]) for (const d of [18, 42]) air.lineBetween(x + i * d, y - 18, x + i * (d + 18), y).lineBetween(x + i * (d + 18), y, x + i * d, y + 18);
        }
      }

      const r = this.rope.clear(), h = orb.hook, worn = OB.net.skin || OB.skin;
      if (fx.beam(fx.mine ||= {}, view, h, worn)) {} // the co-owner's own hook
      else if (h) { const t = Math.min(1, h.t / 5); r.lineStyle(5, 0x6fe7ff, .2).lineBetween(view.x, view.y, view.x + (h.x - view.x) * t, view.y + (h.y - view.y) * t).lineStyle(1.5, 0xffffff, .9).lineBetween(view.x, view.y, view.x + (h.x - view.x) * t, view.y + (h.y - view.y) * t).fillStyle(0xffffff).fillCircle(h.x, h.y, 4); }
      else { const q = !orb.seat && OB.net.mode !== 'watch' && orb.cast(input.aim); if (q && worn.special === 'royal') fx.target(r, q); else if (q) r.lineStyle(1.5, 0x6fe7ff, .8).strokeCircle(q.x, q.y, 7); }

      OB.dress(this.face, (OB.net.skin || OB.skin).id, this.time.now);
      OB.deform(this.ball, this.face, view.x, view.y, v.x, v.y, fx.squash, orb.angle, this.big += (orb.size - this.big) * .2);
      this.ball.setAlpha(OB.net.hidden && OB.net.mode === 'global' ? .35 : 1); // invisible to everyone else
      $('spd').textContent = Math.round(sp * 6); $('en').style.width = orb.energy + '%'; $('dr').style.width = orb.drift + '%';
    }
  }
  let art = [];
  const load = s => new Promise(done => { const i = new Image(); i.onload = () => done([s.id, i]); i.onerror = () => done(null); i.src = s.img; });
  Promise.all([...OB.SKINS, ...OB.SKINS.filter(s => s.top).map(s => ({ id: s.id + '-top', img: s.top })), { id: 'ownerTag', img: 'img/owner.png' }, { id: 'coTag', img: 'img/coowner.png' }, ...OB.pieceArt].map(load)).then(list => {
    art = list.filter(Boolean);
    new Phaser.Game({ type: Phaser.AUTO, parent: 'game', backgroundColor: '#0c1020', scene: Lab, render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      physics: { default: 'matter', matter: { gravity: { y: 1 }, autoUpdate: false } } });
  });

  OB.resume = () => setPaused(false); OB.pause = () => setPaused(true); OB.input = input;
  $('settings').onclick = () => { $('opts').hidden = !$('opts').hidden; };
  $('shake').onclick = e => { fx.shakeOn = !fx.shakeOn; e.target.textContent = 'Screen shake: ' + (fx.shakeOn ? 'on' : 'off'); };
  $('mute').onclick = e => { fx.muted = !fx.muted; e.target.textContent = 'Sound: ' + (fx.muted ? 'off' : 'on'); OB.music.sync(); };
  const showVolume = () => { $('song').value = OB.music.volume; $('songNow').textContent = OB.music.volume || 'off'; };
  $('song').oninput = e => { OB.music.setVolume(+e.target.value); showVolume(); };
  showVolume();
})();
