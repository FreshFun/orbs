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
    if (glow) return this.glowTrail(trail, p, sp, color, glow);
    trail.forEach((q, i) => {
      const o = trail[i - 1];
      if (!o || sp <= 4 || Math.hypot(q.x - o.x, q.y - o.y) >= 90) return;
      const c = color === 'rainbow' ? Phaser.Display.Color.HSVToRGB(this.scene.time.now / 2400 % 1, .9, 1).color : sp > 16 ? 0xffb36b : color;
      g.lineStyle(i * .9, c, i / 60).lineBetween(o.x, o.y, q.x, q.y);
    });
  }
  // A glowing trail: one smooth ribbon as wide as the ball, bright in the middle and fading out to the sides and the tail.
  // It ends on the ball's round outline, so it joins the back of the ball without covering it (some balls are see-through)
  glowTrail(trail, p, sp, color, glow) {
    const g = this.g, N = 4, last = trail.length - 1, bright = Math.min(1, (sp - 4) / 4) * (.4 + .25 * glow), long = OB.stretch(sp), wide = OB.R * .95 / long; if (last < 1 || bright <= 0) return;
    let nx = 0, ny = 0;
    const pts = trail.map((q, i) => { // nx, ny: which way is sideways at this point
      const a = trail[Math.max(0, i - 1)], b = trail[Math.min(last, i + 1)], x = a.y - b.y, y = b.x - a.x, l = Math.hypot(x, y);
      if (l > .01) { const flip = x * nx + y * ny < 0 ? -1 : 1; nx = x / l * flip; ny = y / l * flip; } // never swap sides, or the ribbon twists
      return { x: q.x, y: q.y, nx, ny, w: i / last, far: Math.hypot(q.x - p.x, q.y - p.y) };
    });
    const mix = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, nx: a.nx + (b.nx - a.nx) * f, ny: a.ny + (b.ny - a.ny) * f, w: a.w + (b.w - a.w) * f });
    // lines along the ribbon, from one side (-1) to the other (1); the ribbon is filled between neighbors
    const lines = Array.from({ length: N * 2 + 1 }, (_, n) => {
      const t = n / N - 1, end = OB.R * .97 * long * Math.sqrt(1 - (t * wide * long / OB.R) ** 2), light = bright * (1 - t * t) ** 2; let stop = null;
      const spot = m => ({ x: m.x + m.nx * wide * t * m.w, y: m.y + m.ny * wide * t * m.w, a: light * m.w });
      return pts.slice(1).map((b, i) => {
        const a = pts[i]; if (Math.hypot(a.x - b.x, a.y - b.y) >= 90) return stop = null; // a jump to another place
        if (a.far <= end && b.far <= end) return stop && [stop, stop];
        const edge = a.far <= end || b.far <= end ? spot(mix(a, b, (a.far - end) / (a.far - b.far))) : null;
        if (b.far <= end) return [spot(a), stop = edge]; return [edge || spot(a), spot(b)];
      });
    });
    const fill = (a, b, c) => g.fillGradientStyle(color, color, color, color, a.a, b.a, c.a, c.a).fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    for (let n = 1; n < lines.length; n++) for (let i = 0; i < last; i++) {
      const s = lines[n - 1][i], q = lines[n][i]; if (!s || !q) continue;
      if (s[0] !== s[1]) fill(s[0], s[1], q[0]); if (q[0] !== q[1]) fill(s[1], q[1], q[0]);
    }
  }
  draw(orb, dt) {
    const g = this.g.clear(), p = orb.view || orb.body.position, v = orb.body.velocity, sp = Math.hypot(v.x, v.y), k = dt / 16.7;
    this.k = k; const skin = OB.net.skin || OB.skin; this.trailFor(this.trail, p, sp, skin.color, skin.glow);
    this.parts = this.parts.filter(q => (q.life -= .03 * k) > 0);
    for (const q of this.parts) { q.x += q.vx * k; q.y += q.vy * k; q.vy += .12 * k; g.fillStyle(q.color, q.life).fillCircle(q.x, q.y, 1 + q.life * 2); }
    this.rings = this.rings.filter(r => (r.life -= .055 * k) > 0);
    for (const r of this.rings) {
      const out = (1 - r.life) * (60 + r.k * 180);
      g.lineStyle(1 + r.k * 4 * r.life, 0xffffff, r.life).strokeCircle(r.x, r.y, out * .6); // shock distortion ring
      for (let i = 0; i < 8 + r.k * 12; i++) { const a = i * 2.4; g.lineStyle(2, 0xbfe9ff, r.life).lineBetween(r.x + Math.cos(a) * out, r.y + Math.sin(a) * out, r.x + Math.cos(a) * (out + 50 * r.k * r.life + 8), r.y + Math.sin(a) * (out + 50 * r.k * r.life + 8)); }
    }
    if (sp > 13 && !OB.net.still) { // speed lines around the screen edge
      const w = this.scene.cameras.main.worldView, ux = v.x / sp, uy = v.y / sp;
      for (let i = 0; i < 18; i++) {
        const x = w.x + Math.random() * w.width, y = w.y + Math.random() * w.height;
        if (Math.hypot(x - p.x, y - p.y) > 220) g.lineStyle(1, 0xbfd4ff, (sp - 13) / 30).lineBetween(x, y, x - ux * sp * 6, y - uy * sp * 6);
      }
    }
    this.squash.n *= Math.pow(.82, k); this.punch *= Math.pow(.9, k);
  }
};
OB.stretch = sp => 1 + Math.max(0, sp - 9) * .012; // how much longer the ball gets at speed
// squash along the impact normal, stretch along velocity; `roll` is how far the ball has turned
OB.deform = (ball, face, x, y, vx, vy, squash, roll) => {
  const hit = squash.n > .04, a = hit ? squash.a : Math.atan2(vy, vx), sx = hit ? 1 - squash.n : OB.stretch(Math.hypot(vx, vy));
  face.setRotation(roll - a); ball.setPosition(x, y).setRotation(a).setScale(sx, 1 / sx);
};
OB.skinOf = id => OB.SKINS.find(s => s.id === id) || OB.SKINS[0];
// a picture of soft round light: even inside the ball, then fading slower and slower outside it, so you can't see where it ends
const FAR = 2.8; // how far it reaches, in ball sizes
OB.light = scene => {
  const T = scene.textures; if (T.exists('glow')) return 'glow';
  const c = T.createCanvas('glow', 256, 256), g = c.context, r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,255,255,.34)');
  for (let i = 0; i <= 32; i++) r.addColorStop((1 + (FAR - 1) * i / 32) / FAR, `rgba(255,255,255,${(.3 * (1 - i / 32) ** 2.6).toFixed(4)})`);
  g.fillStyle = r; g.fillRect(0, 0, 256, 256); c.refresh(); return 'glow';
};
// put a skin on a ball image, showing the right frame if it is animated
OB.dress = (face, id, now) => {
  const s = OB.skinOf(id);
  face.setTexture(s.id, s.frames ? Math.floor(now / s.ms) % s.frames : undefined).setDisplaySize(OB.R * 2, OB.R * 2);
  if (s.glow && !face.glow) { // a soft round light behind the ball
    face.glow = face.scene.add.image(0, 0, OB.light(face.scene)).setDisplaySize(OB.R * 2 * FAR, OB.R * 2 * FAR).setBlendMode('ADD'); face.parentContainer.addAt(face.glow, 0);
  }
  face.glow?.setVisible(!!s.glow).setAlpha(s.glow || 0).setTint(s.color);
};
