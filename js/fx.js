// Visual effects and synthesized audio. Purely cosmetic except hit-stop.
OB.FX = class {
  constructor(scene) {
    this.scene = scene; this.g = scene.add.graphics().setDepth(5).setBlendMode('ADD');
    this.top = scene.add.graphics().setDepth(7.5).setBlendMode('ADD'); // in front of the balls
    this.parts = []; this.rings = []; this.trail = []; this.stars = []; this.gates = [];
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
  boost(p, x, y, other) {
    if ((other ? OB.skinOf(other.skin) : OB.net.skin || OB.skin).special) { // through a portal
      this.gates.push({ x: p.x, y: p.y, a: Math.atan2(y, x), life: 1 }); for (const c of [CYAN, VIOLET, PINK]) this.burst(p.x, p.y, 5, c, 5, -x * 1.5, -y * 1.5);
      for (let i = 0; i < 16; i++) this.star(p.x, p.y, 4, -x * 2, -y * 2); if (!other) this.sound(1250, .4, 'triangle', .05);
    } else this.burst(p.x, p.y, 24, 0xffb36b, 4, -x * 1.5, -y * 1.5);
    if (other) return; this.punch = .5; this.sound(420, .25, 'sawtooth');
  }
  trailFor(trail, p, sp, color, glow, special) {
    const g = this.g;
    const from = trail.at(-1); trail.push({ x: p.x, y: p.y, s: from ? (from.s || 0) + Math.hypot(p.x - from.x, p.y - from.y) : 0 }); if (trail.length > (special ? 34 : 22)) trail.shift(); // s: how far the ball has come
    if (special) this.comets(p, sp);
    if (glow) return this.glowTrail(trail, p, sp, color, glow, special);
    trail.forEach((q, i) => {
      const o = trail[i - 1];
      if (!o || sp <= 4 || Math.hypot(q.x - o.x, q.y - o.y) >= 90) return;
      const c = color === 'rainbow' ? Phaser.Display.Color.HSVToRGB(this.scene.time.now / 2400 % 1, .9, 1).color : sp > 16 ? 0xffb36b : color;
      g.lineStyle(i * .9, c, i / 60).lineBetween(o.x, o.y, q.x, q.y);
    });
  }
  // A glowing trail: one smooth ribbon as wide as the ball, bright in the middle and fading out to the sides and the tail.
  // It ends on the ball's round outline, so it joins the back of the ball without covering it (some balls are see-through)
  glowTrail(trail, p, sp, color, glow, special) {
    const g = this.g, N = 4, last = trail.length - 1, bright = Math.min(1, (sp - 4) / 4) * (.4 + .25 * glow + (special ? .25 : 0)), long = OB.stretch(sp), wide = OB.R * .95 / long; if (last < 1 || bright <= 0) return;
    let nx = 0, ny = 0;
    const pts = trail.map((q, i) => { // nx, ny: which way is sideways at this point
      const a = trail[Math.max(0, i - 1)], b = trail[Math.min(last, i + 1)], x = a.y - b.y, y = b.x - a.x, l = Math.hypot(x, y);
      if (l > .01) { const flip = x * nx + y * ny < 0 ? -1 : 1; nx = x / l * flip; ny = y / l * flip; } // never swap sides, or the ribbon twists
      return { x: q.x, y: q.y, nx, ny, w: i / last, s: q.s || 0, far: Math.hypot(q.x - p.x, q.y - p.y) };
    });
    const mix = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, nx: a.nx + (b.nx - a.nx) * f, ny: a.ny + (b.ny - a.ny) * f, w: a.w + (b.w - a.w) * f, s: a.s + (b.s - a.s) * f });
    const tint = (t, w) => special ? blend(blend(DEEP, VIOLET, w), CYAN, Math.min(1, t * t * 1.7)) : color; // violet in the middle, cyan at the sides, deep blue at the tail
    // lines along the ribbon, from one side (-1) to the other (1); the ribbon is filled between neighbors
    const lines = Array.from({ length: N * 2 + 1 }, (_, n) => {
      const t = n / N - 1, end = OB.R * .97 * long * Math.sqrt(1 - (t * wide * long / OB.R) ** 2), light = bright * (1 - t * t) ** 2; let stop = null;
      const spot = m => ({ x: m.x + m.nx * wide * t * m.w, y: m.y + m.ny * wide * t * m.w, a: light * m.w, c: tint(t, m.w) });
      return pts.slice(1).map((b, i) => {
        const a = pts[i]; if (Math.hypot(a.x - b.x, a.y - b.y) >= 90) return stop = null; // a jump to another place
        if (a.far <= end && b.far <= end) return stop && [stop, stop];
        const edge = a.far <= end || b.far <= end ? spot(mix(a, b, (a.far - end) / (a.far - b.far))) : null;
        if (b.far <= end) return [spot(a), stop = edge]; return [edge || spot(a), spot(b)];
      });
    });
    const fill = (a, b, c) => g.fillGradientStyle(a.c, b.c, c.c, c.c, a.a, b.a, c.a, c.a).fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    for (let n = 1; n < lines.length; n++) for (let i = 0; i < last; i++) {
      const s = lines[n - 1][i], q = lines[n][i]; if (!s || !q) continue;
      if (s[0] !== s[1]) fill(s[0], s[1], q[0]); if (q[0] !== q[1]) fill(s[1], q[1], q[0]);
    }
    if (special) this.twist(pts, mix, bright);
  }
  // ---- the Dimensional orb. Two lines winding around each other inside its trail; how far along they are comes from the
  // distance the ball has rolled, so they stay in place behind it instead of sliding along
  twist(pts, mix, bright) {
    const g = this.g, CUTS = 3;
    for (const half of [0, Math.PI]) {
      let was = null;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i]; if (Math.hypot(a.x - b.x, a.y - b.y) >= 90) { was = null; continue; }
        for (let j = 1; j <= CUTS; j++) {
          const m = mix(a, b, j / CUTS), turn = m.s / 34 + half, out = Math.sin(turn) * OB.R * (.35 + .45 * m.w), now = { x: m.x + m.nx * out, y: m.y + m.ny * out }, near = .5 + .5 * Math.cos(turn), light = bright * m.w; // near: this part is on our side
          if (was) g.lineStyle(6, half ? CYAN : PINK, .16 * light).lineBetween(was.x, was.y, now.x, now.y).lineStyle(1 + 1.4 * near, half ? 0xc9f3ff : 0xffd3ff, (.25 + .75 * near) * light).lineBetween(was.x, was.y, now.x, now.y);
          was = now;
        }
      }
    }
  }
  // two comets circling the ball, passing in front of it and behind it, and stars it leaves in the air
  comets(p, sp) {
    const t = this.scene.time.now, N = 26;
    for (const way of [1, -1]) {
      const lean = way * (t / 2300 + .7), c = Math.cos(lean), s = Math.sin(lean), head = way * t / 330 + (way > 0 ? 0 : 2.2), color = way > 0 ? CYAN : PINK;
      const at = i => { const a = head - way * i / N * 4.4, x = Math.cos(a) * OB.R * 1.6, y = Math.sin(a) * OB.R * .5; return { x: p.x + x * c - y * s, y: p.y + x * s + y * c, on: Math.sin(a) > 0 ? this.top : this.g }; };
      for (let i = 0, a = at(0); i < N; i++) { const b = at(i + 1), k = (1 - i / N) ** 1.6; a.on.lineStyle(5 * k, color, .16 * k).lineBetween(a.x, a.y, b.x, b.y).lineStyle(.5 + 1.6 * k, color, .9 * k).lineBetween(a.x, a.y, b.x, b.y); a = b; }
      const h = at(0); for (let r = 9; r > 2; r--) h.on.fillStyle(color, .055).fillCircle(h.x, h.y, r); h.on.fillStyle(0xffffff, .95).fillCircle(h.x, h.y, 1.8); // many faint circles, so the light has no edge
    }
    if (!OB.net.still && Math.random() < (sp > 5 ? .75 : .07) * (this.k || 1)) this.star(p.x, p.y, .5);
  }
  star(x, y, speed, vx = 0, vy = 0) {
    const a = Math.random() * 6.283, r = Math.random() * OB.R * .9, s = speed * Math.random(); if (this.stars.length > 240) this.stars.shift();
    this.stars.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: Math.cos(a) * s + vx * Math.random(), vy: Math.sin(a) * s + vy * Math.random(), life: 1, size: 2.5 + Math.random() * 5, beat: Math.random() * 6, color: [CYAN, PINK, VIOLET, 0xffffff][Math.random() * 4 | 0] });
  }
  drawSpecial(k) {
    const g = this.g;
    this.stars = this.stars.filter(q => (q.life -= .016 * k) > 0);
    for (const q of this.stars) { // four-pointed and twinkling
      q.x += q.vx * k; q.y += q.vy * k; q.vx *= .97; q.vy *= .97;
      const r = q.size * Math.min(1, q.life * 1.6) * (.65 + .35 * Math.sin(q.beat + q.life * 22)), a = Math.min(1, q.life * 1.4);
      g.lineStyle(1.3, q.color, a).lineBetween(q.x - r, q.y, q.x + r, q.y).lineBetween(q.x, q.y - r, q.x, q.y + r).fillStyle(0xffffff, a).fillCircle(q.x, q.y, r * .24);
    }
    this.gates = this.gates.filter(q => (q.life -= .035 * k) > 0);
    for (const q of this.gates) { // a portal opening where they boosted, facing the way they went
      const c = Math.cos(q.a), s = Math.sin(q.a);
      [[CYAN, 1, 0], [VIOLET, .8, 9], [PINK, .6, 18]].forEach(([color, size, back]) => {
        const r = (OB.R * .8 + (1 - q.life ** 3) * 48) * size, pts = Array.from({ length: 33 }, (_, i) => { const a = i / 16 * Math.PI, u = Math.cos(a) * r * .34 - back * (1 - q.life), v = Math.sin(a) * r; return { x: q.x + u * c - v * s, y: q.y + u * s + v * c }; });
        g.lineStyle(8 * q.life, color, .2 * q.life).strokePoints(pts).lineStyle(.6 + 2.4 * q.life, color, q.life).strokePoints(pts);
      });
    }
  }
  draw(orb, dt) {
    this.top.clear(); const g = this.g.clear(), p = orb.view || orb.body.position, v = orb.body.velocity, sp = Math.hypot(v.x, v.y), k = dt / 16.7;
    this.k = k; const skin = OB.net.skin || OB.skin; this.trailFor(this.trail, p, sp, skin.color, skin.glow, skin.special); this.drawSpecial(OB.net.still ? 0 : k);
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
// colors of the Dimensional orb, and mixing two colors
const CYAN = 0x5fd4ff, VIOLET = 0xa04dff, PINK = 0xff7df2, DEEP = 0x3b2bff;
const blend = (a, b, f) => [16, 8, 0].reduce((c, n) => c | Math.round((a >> n & 255) + ((b >> n & 255) - (a >> n & 255)) * f) << n, 0);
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
  const beat = Math.sin(now / 420), big = OB.R * 2 * FAR * (s.special ? 1.45 + .1 * beat : 1); // the special one breathes, and drifts between two colors
  face.glow?.setVisible(!!s.glow).setAlpha(s.glow || 0).setTint(s.special ? blend(VIOLET, 0x6470ff, .5 + .5 * Math.sin(now / 900)) : s.color).setDisplaySize(big, big);
};
