(() => {
  const $ = id => document.getElementById(id);
  const input = {
    keys: new Set(), pressed: new Set(), up: new Set(), mouse: { x: 0, y: 0 }, aim: { x: 0, y: 0 },
    down(k) { return this.keys.has(k); }, hit(k) { return this.pressed.has(k); }, released(k) { return this.up.has(k); },
    press(k) { if (!this.keys.has(k)) this.pressed.add(k); this.keys.add(k); },
    release(k) { if (this.keys.delete(k)) this.up.add(k); }
  };
  let paused = true, orb, fx;
  const setPaused = v => {
    paused = v; $('menu').hidden = !v; if (!v) { $('orbs').hidden = $('board').hidden = true; $('home').hidden = false; } input.keys.clear(); held.clear(); $('close').hidden = !v || OB.net.mode === 'practice';
    if (!v) { document.activeElement.blur(); window.focus(); fx.audio ||= new (window.AudioContext || window.webkitAudioContext)(); fx.audio.resume(); }
  };
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    // Esc opens the menu, and only closes it again during a Global or Race session
    if (e.code === 'Escape') { if (!paused || OB.net.mode !== 'practice') setPaused(!paused); return; }
    if (paused) return;
    if (e.code === 'Space' || e.code.startsWith('Shift')) e.preventDefault();
    input.press(e.code);
  });
  addEventListener('keyup', e => input.release(e.code));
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
  $('tMenu').onclick = () => setPaused(true);
  $('close').onclick = () => setPaused(false);
  addEventListener('contextmenu', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
  const touch = () => { document.body.classList.add('touch'); $('say').placeholder = 'Tap to chat'; };
  if (matchMedia('(pointer: coarse)').matches) touch();
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') touch(); });

  class Lab extends Phaser.Scene {
    create() {
      this.bg = this.add.graphics(); this.solids = [];
      fx = this.fx = new OB.FX(this);
      this.setTrack(OB.level);
      OB.setTrack = i => this.setTrack(i == null ? OB.level : OB.tracks[i]);
      this.rope = this.add.graphics().setDepth(6); for (const [id, img] of art) {
        const s = OB.skinOf(id);
        if (s.frames) this.textures.addSpriteSheet(id, img, { frameWidth: 128, frameHeight: 128, endFrame: s.frames - 1 });
        else this.textures.addImage(id, img);
      }
      this.face = this.add.image(0, 0, OB.skin.id).setDisplaySize(OB.R * 2, OB.R * 2);
      this.ball = this.add.container(0, 0, [this.face]).setDepth(7); this.acc = 0;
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
      this.solids = L.solids.map(([x, y, w, h, deg = 0, slick]) => {
        const body = this.matter.add.rectangle(x, y, w, h, { isStatic: true, angle: deg * Math.PI / 180, friction: 0 });
        const pts = body.vertices.map(v => ({ x: v.x, y: v.y })), c = slick ? 0xff6b8a : L.color || 0x6fe7ff;
        bg.fillStyle(0x1b2342).fillPoints(pts, true).lineStyle(7, c, .08).strokePoints(pts, true).lineStyle(1.5, c, .7).strokePoints(pts, true);
        return { body, slick };
      });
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
      // draw between the last two physics steps, so the orb moves evenly at any screen refresh rate
      const now = orb.body.position, was = orb.prev, a = Math.min(1, this.acc / (1000 / 60)), off = OB.net.off;
      const smooth = was && Math.hypot(now.x - was.x, now.y - was.y) < 60; // don't glide across a reset
      off.x *= Math.pow(.85, dt / 16.7); off.y *= Math.pow(.85, dt / 16.7);
      const view = orb.view = { x: (smooth ? was.x + (now.x - was.x) * a : now.x) + off.x, y: (smooth ? was.y + (now.y - was.y) * a : now.y) + off.y };
      const sp = Math.hypot(v.x, v.y), ease = 1 - Math.pow(.87, dt / 16.7);
      this.focus.x += (view.x + v.x * 9 - this.focus.x) * ease; this.focus.y += (view.y + v.y * 6 - this.focus.y) * ease;
      const base = Math.max(.55, Math.min(1.15, this.scale.height / 800, this.scale.width / 700));
      cam.zoom += (base * (1 - Math.min(sp, 25) * .009 + fx.punch * .07) - cam.zoom) * .08;
      cam.centerOn(this.focus.x, this.focus.y);
      fx.draw(orb, dt); OB.net.draw(this);

      const r = this.rope.clear(), h = orb.hook;
      if (h) { const t = Math.min(1, h.t / 5); r.lineStyle(5, 0x6fe7ff, .2).lineBetween(view.x, view.y, view.x + (h.x - view.x) * t, view.y + (h.y - view.y) * t).lineStyle(1.5, 0xffffff, .9).lineBetween(view.x, view.y, view.x + (h.x - view.x) * t, view.y + (h.y - view.y) * t).fillStyle(0xffffff).fillCircle(h.x, h.y, 4); }
      else { const q = orb.cast(input.aim); if (q) r.lineStyle(1.5, 0x6fe7ff, .8).strokeCircle(q.x, q.y, 7); }

      OB.dress(this.face, OB.skin.id, this.time.now);
      OB.deform(this.ball, this.face, view.x, view.y, v.x, v.y, fx.squash, orb.angle);
      $('spd').textContent = Math.round(sp * 6); $('en').style.width = orb.energy + '%'; $('dr').style.width = orb.drift + '%';
    }
  }
  let art = [];
  const load = s => new Promise(done => { const i = new Image(); i.onload = () => done([s.id, i]); i.onerror = () => done(null); i.src = s.img; });
  Promise.all([...OB.SKINS, { id: 'ownerTag', img: 'img/owner.png' }].map(load)).then(list => {
    art = list.filter(Boolean);
    new Phaser.Game({ type: Phaser.AUTO, parent: 'game', backgroundColor: '#0c1020', scene: Lab, render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      physics: { default: 'matter', matter: { gravity: { y: 1 }, autoUpdate: false } } });
  });

  OB.resume = () => setPaused(false); OB.pause = () => setPaused(true); OB.input = input;
  $('settings').onclick = () => { $('opts').hidden = !$('opts').hidden; };
  $('shake').onclick = e => { fx.shakeOn = !fx.shakeOn; e.target.textContent = 'Screen shake: ' + (fx.shakeOn ? 'on' : 'off'); };
  $('mute').onclick = e => { fx.muted = !fx.muted; e.target.textContent = 'Sound: ' + (fx.muted ? 'off' : 'on'); };
})();
