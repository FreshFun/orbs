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
    paused = v; $('menu').hidden = !v; if (!v) { $('orbs').hidden = true; $('home').hidden = false; } input.keys.clear();
    if (!v) { document.activeElement.blur(); window.focus(); fx.audio ||= new (window.AudioContext || window.webkitAudioContext)(); fx.audio.resume(); }
  };
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    // Esc opens the menu, and only closes it again during a Global or Spark session
    if (e.code === 'Escape') { if (!paused || OB.net.mode !== 'practice') setPaused(!paused); return; }
    if (paused) return;
    if (e.code === 'Space' || e.code.startsWith('Shift')) e.preventDefault();
    input.press(e.code);
  });
  addEventListener('keyup', e => input.release(e.code));
  addEventListener('blur', () => input.keys.clear());
  addEventListener('pointermove', e => Object.assign(input.mouse, { x: e.clientX, y: e.clientY }));
  addEventListener('pointerdown', e => { if (!paused && e.target.tagName === 'CANVAS') { Object.assign(input.mouse, { x: e.clientX, y: e.clientY }); input.press('Mouse'); } });
  addEventListener('pointerup', () => input.release('Mouse'));

  class Lab extends Phaser.Scene {
    create() {
      const L = OB.level, bg = this.add.graphics();
      bg.lineStyle(1, 0x6f7fd0, .08);
      for (let x = 0; x <= L.w; x += 100) bg.lineBetween(x, 0, x, L.h);
      for (let y = 0; y <= L.h; y += 100) bg.lineBetween(0, y, L.w, y);
      for (let i = 0; i < 260; i++) bg.fillStyle(0x9fb4ff, Math.random() * .35).fillCircle(Math.random() * L.w, Math.random() * L.h, Math.random() * 2);
      const solids = L.solids.map(([x, y, w, h, deg = 0, slick]) => {
        const body = this.matter.add.rectangle(x, y, w, h, { isStatic: true, angle: deg * Math.PI / 180, friction: 0 });
        const pts = body.vertices.map(v => ({ x: v.x, y: v.y })), c = slick ? 0xff6b8a : 0x6fe7ff;
        bg.fillStyle(0x1b2342).fillPoints(pts, true).lineStyle(7, c, .08).strokePoints(pts, true).lineStyle(1.5, c, .7).strokePoints(pts, true);
        return { body, slick };
      });
      fx = this.fx = new OB.FX(this); orb = this.orb = new OB.Orb(this, solids); window.__orb = orb;
      this.rope = this.add.graphics().setDepth(6); for (const [id, img] of art) this.textures.addImage(id, img);
      this.face = this.add.image(0, 0, OB.skin.id).setDisplaySize(OB.R * 2, OB.R * 2);
      this.ball = this.add.container(0, 0, [this.face]).setDepth(7); this.acc = 0;
      this.cameras.main.setBounds(0, 0, L.w, L.h).centerOn(L.spawn.x, L.spawn.y);
      this.focus = { ...L.spawn };
    }
    update(_, delta) {
      const cam = this.cameras.main, p = orb.body.position, v = orb.body.velocity, dt = Math.min(delta, 50);
      const w = cam.getWorldPoint(input.mouse.x, input.mouse.y); input.aim.x = Math.round(w.x); input.aim.y = Math.round(w.y);
      if (!paused || OB.net.mode !== 'practice') {
        for (this.acc += dt; this.acc >= 16.66; this.acc -= 16.66) {
          if (OB.net.tick(input)) { orb.step(input, fx); OB.net.after(orb); }
          input.pressed.clear(); input.up.clear();
        }
      }
      const sp = Math.hypot(v.x, v.y), ease = 1 - Math.pow(.87, dt / 16.7);
      this.focus.x += (p.x + v.x * 9 - this.focus.x) * ease; this.focus.y += (p.y + v.y * 6 - this.focus.y) * ease;
      const base = Math.max(.6, Math.min(1.15, this.scale.height / 800));
      cam.zoom += (base * (1 - Math.min(sp, 25) * .009 + fx.punch * .07) - cam.zoom) * .08;
      cam.centerOn(this.focus.x, this.focus.y);
      fx.draw(orb, dt); OB.net.draw(this);

      const r = this.rope.clear(), h = orb.hook;
      if (h) { const t = Math.min(1, h.t / 5); r.lineStyle(5, 0x6fe7ff, .2).lineBetween(p.x, p.y, p.x + (h.x - p.x) * t, p.y + (h.y - p.y) * t).lineStyle(1.5, 0xffffff, .9).lineBetween(p.x, p.y, p.x + (h.x - p.x) * t, p.y + (h.y - p.y) * t).fillStyle(0xffffff).fillCircle(h.x, h.y, 4); }
      else { const q = orb.cast(input.aim); if (q) r.lineStyle(1.5, 0x6fe7ff, .8).strokeCircle(q.x, q.y, 7); }

      // squash along the impact normal, stretch along velocity
      const sq = fx.squash.n, st = Math.max(0, sp - 9) * .012, a = sq > .04 ? fx.squash.a : Math.atan2(v.y, v.x);
      const sx = sq > .04 ? 1 - sq : 1 + st;
      this.face.setTexture(OB.skin.id).setDisplaySize(OB.R * 2, OB.R * 2).setRotation(-a); // the reflection stays upright
      this.ball.setPosition(p.x, p.y).setRotation(a).setScale(sx, 1 / sx);
      $('spd').textContent = Math.round(sp * 6); $('en').style.width = orb.energy + '%'; $('dr').style.width = orb.drift + '%';
    }
  }
  let art = [];
  const load = s => new Promise(done => { const i = new Image(); i.onload = () => done([s.id, i]); i.onerror = () => done(null); i.src = s.img; });
  Promise.all(OB.SKINS.map(load)).then(list => {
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
