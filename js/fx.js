// Visual effects and synthesized audio. Purely cosmetic except hit-stop.
OB.FX = class {
  constructor(scene) {
    this.scene = scene; this.g = scene.add.graphics().setDepth(5).setBlendMode('ADD');
    this.parts = []; this.rings = []; this.trail = [];
    this.punch = 0; this.squash = { a: 0, n: 0 }; this.muted = false; this.shakeOn = true;
  }
  sound(freq, dur, type = 'sine', vol = .08) {
    if (this.muted || !this.audio) return;
    const a = this.audio, o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * .4, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(a.destination); o.start(); o.stop(t + dur);
  }
  burst(x, y, n, color, speed, nx = 0, ny = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = speed * (.3 + Math.random());
      this.parts.push({ x, y, vx: Math.cos(a) * s + nx * s, vy: Math.sin(a) * s + ny * s, life: 1, color });
    }
  }
  // `other` is a remote player's state: their ball squashes, with no sound or screen shake for you
  impact(x, y, nx, ny, speed, other) {
    const k = Math.min(1, (speed - 3) / 19);
    (other || this).squash = { a: Math.atan2(ny, nx), n: .12 + k * .38 };
    this.burst(x, y, 4 + k * 30 | 0, 0xbfe9ff, 1.5 + k * 6, nx, ny);
    if (!other) this.sound(260 - k * 80, .07 + k * .09, 'sine', .03 + k * .04);
    if (speed < OB.IMPACT) return;
    if (k < .5) return; // no freeze frames; only big hits get a ring and a light shake
    this.rings.push({ x, y, k: k * .6, life: 1 });
    if (this.shakeOn && !other) this.scene.cameras.main.shake(90, .001 + k * .003);
  }
  boost(p, x, y, other) { this.burst(p.x, p.y, 24, 0xffb36b, 4, -x * 1.5, -y * 1.5); if (other) return; this.punch = .5; this.sound(420, .25, 'sawtooth'); }
  trailFor(trail, p, sp, color, glow) {
    const g = this.g;
    trail.push({ x: p.x, y: p.y }); if (trail.length > 22) trail.shift();
    trail.forEach((q, i) => {
      const o = trail[i - 1];
      if (!o || sp <= 4 || Math.hypot(q.x - o.x, q.y - o.y) >= 90) return;
      if (glow) { // many faint layers make a soft edge; it stops at the ball, which is see-through
        if (Math.hypot(q.x - p.x, q.y - p.y) > OB.R * .8) for (let w = 3; w > .2; w -= .35) g.lineStyle(i * w, color, i / (w < .6 ? 90 : 520)).lineBetween(o.x, o.y, q.x, q.y);
        return;
      }
      const c = color === 'rainbow' ? Phaser.Display.Color.HSVToRGB(this.scene.time.now / 2400 % 1, .9, 1).color : sp > 16 ? 0xffb36b : color;
      g.lineStyle(i * .9, c, i / 60).lineBetween(o.x, o.y, q.x, q.y);
    });
  }
  draw(orb, dt) {
    const g = this.g.clear(), p = orb.view || orb.body.position, v = orb.body.velocity, sp = Math.hypot(v.x, v.y), k = dt / 16.7;
    this.k = k; this.trailFor(this.trail, p, sp, OB.skin.color, OB.skin.glow);
    this.parts = this.parts.filter(q => (q.life -= .03 * k) > 0);
    for (const q of this.parts) { q.x += q.vx * k; q.y += q.vy * k; q.vy += .12 * k; g.fillStyle(q.color, q.life).fillCircle(q.x, q.y, 1 + q.life * 2); }
    this.rings = this.rings.filter(r => (r.life -= .055 * k) > 0);
    for (const r of this.rings) {
      const out = (1 - r.life) * (60 + r.k * 180);
      g.lineStyle(1 + r.k * 4 * r.life, 0xffffff, r.life).strokeCircle(r.x, r.y, out * .6); // shock distortion ring
      for (let i = 0; i < 8 + r.k * 12; i++) { const a = i * 2.4; g.lineStyle(2, 0xbfe9ff, r.life).lineBetween(r.x + Math.cos(a) * out, r.y + Math.sin(a) * out, r.x + Math.cos(a) * (out + 50 * r.k * r.life + 8), r.y + Math.sin(a) * (out + 50 * r.k * r.life + 8)); }
    }
    if (sp > 13) { // speed lines around the screen edge
      const w = this.scene.cameras.main.worldView, ux = v.x / sp, uy = v.y / sp;
      for (let i = 0; i < 18; i++) {
        const x = w.x + Math.random() * w.width, y = w.y + Math.random() * w.height;
        if (Math.hypot(x - p.x, y - p.y) > 220) g.lineStyle(1, 0xbfd4ff, (sp - 13) / 30).lineBetween(x, y, x - ux * sp * 6, y - uy * sp * 6);
      }
    }
    this.squash.n *= Math.pow(.82, k); this.punch *= Math.pow(.9, k);
  }
};
// squash along the impact normal, stretch along velocity; `roll` is how far the ball has turned
OB.deform = (ball, face, x, y, vx, vy, squash, roll) => {
  const hit = squash.n > .04, a = hit ? squash.a : Math.atan2(vy, vx), sx = hit ? 1 - squash.n : 1 + Math.max(0, Math.hypot(vx, vy) - 9) * .012;
  face.setRotation(roll - a); ball.setPosition(x, y).setRotation(a).setScale(sx, 1 / sx);
};
OB.skinOf = id => OB.SKINS.find(s => s.id === id) || OB.SKINS[0];
// put a skin on a ball image, showing the right frame if it is animated
OB.dress = (face, id, now) => {
  const s = OB.skinOf(id);
  face.setTexture(s.id, s.frames ? Math.floor(now / s.ms) % s.frames : undefined).setDisplaySize(OB.R * 2, OB.R * 2);
  if (s.glow && !face.glow) { // a soft round light behind the ball
    const T = face.scene.textures;
    if (!T.exists('glow')) { const c = T.createCanvas('glow', 128, 128), g = c.context, r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,.36)'); r.addColorStop(.5, 'rgba(255,255,255,.3)'); r.addColorStop(.75, 'rgba(255,255,255,.09)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); c.refresh(); }
    face.glow = face.scene.add.image(0, 0, 'glow').setDisplaySize(OB.R * 3.6, OB.R * 3.6).setBlendMode('ADD'); face.parentContainer.addAt(face.glow, 0);
  }
  face.glow?.setVisible(!!s.glow).setTint(s.color);
};
