// Visual effects and synthesized audio. Purely cosmetic except hit-stop.
OB.FX = class {
  constructor(scene) {
    this.scene = scene; this.g = scene.add.graphics().setDepth(5).setBlendMode('ADD');
    this.parts = []; this.rings = []; this.trail = []; this.stars = []; this.gates = []; this.bolts = []; this.crowns = [];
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
    const royal = this.royal(other); this.burst(x, y, 4 + k * 30 | 0, royal ? ICE : 0xbfe9ff, 1.5 + k * 6, nx, ny);
    if (royal && speed > OB.IMPACT) for (const way of [-1, 1]) for (let i = 0; i < 2; i++) { const far = 50 + k * 170 * (.6 + .4 * Math.random()), up = 6 + i * 26 * k; this.bolt(x, y, x - ny * way * far + nx * up, y + nx * way * far + ny * up, 1.6, .9); } // lightning runs along the ground
    if (!other) this.sound(260 - k * 80, .07 + k * .09, 'sine', .03 + k * .04);
    if (speed < OB.IMPACT) return;
    if (k < .5) return; // no freeze frames; only big hits get a ring and a light shake
    this.rings.push({ x, y, k: k * .6, life: 1 });
    if (this.shakeOn && !other) this.scene.cameras.main.shake(90, .001 + k * .003);
  }
  boost(p, x, y, other) {
    if (this.royal(other)) this.crownBlast(p, x, y, other);
    else if ((other ? OB.skinOf(other.skin) : OB.net.skin || OB.skin).special) { // through a portal
      this.gates.push({ x: p.x, y: p.y, a: Math.atan2(y, x), life: 1 }); for (const c of [CYAN, VIOLET, PINK]) this.burst(p.x, p.y, 5, c, 5, -x * 1.5, -y * 1.5);
      for (let i = 0; i < 16; i++) this.star(p.x, p.y, 4, -x * 2, -y * 2); if (!other) this.sound(1250, .4, 'triangle', .05);
    } else this.burst(p.x, p.y, 24, 0xffb36b, 4, -x * 1.5, -y * 1.5);
    if (other) return; this.punch = .5; this.sound(420, .25, 'sawtooth');
  }
  trailFor(trail, p, sp, color, glow, special, size = 1) {
    const g = this.g;
    const from = trail.at(-1); trail.push({ x: p.x, y: p.y, s: from ? (from.s || 0) + Math.hypot(p.x - from.x, p.y - from.y) : 0 }); if (trail.length > (special === 'royal' ? 40 : special ? 34 : 22)) trail.shift(); // s: how far the ball has come
    if (special === 'royal') this.crackle(trail, p, sp, size); else if (special) this.sparkle(p, sp);
    if (glow) return this.glowTrail(trail, p, sp, color, glow, special, size);
    trail.forEach((q, i) => {
      const o = trail[i - 1];
      if (!o || sp <= 4 || Math.hypot(q.x - o.x, q.y - o.y) >= 90) return;
      const c = color === 'rainbow' ? Phaser.Display.Color.HSVToRGB(this.scene.time.now / 2400 % 1, .9, 1).color : sp > 16 ? 0xffb36b : color;
      g.lineStyle(i * .9 * size, c, i / 60).lineBetween(o.x, o.y, q.x, q.y);
    });
  }
  // A glowing trail: one smooth ribbon as wide as the ball, bright in the middle and fading out to the sides and the tail.
  // It ends on the ball's round outline, so it joins the back of the ball without covering it (some balls are see-through)
  glowTrail(trail, p, sp, color, glow, special, size) {
    const g = this.g, N = 4, last = trail.length - 1, bright = Math.min(1, (sp - 4) / 4) * (.4 + .25 * glow + (special ? .25 : 0)), long = OB.stretch(sp), R = OB.R * size, wide = R * .95 / long; if (last < 1 || bright <= 0) return;
    let nx = 0, ny = 0;
    const pts = trail.map((q, i) => { // nx, ny: which way is sideways at this point
      const a = trail[Math.max(0, i - 1)], b = trail[Math.min(last, i + 1)], x = a.y - b.y, y = b.x - a.x, l = Math.hypot(x, y);
      if (l > .01) { const flip = x * nx + y * ny < 0 ? -1 : 1; nx = x / l * flip; ny = y / l * flip; } // never swap sides, or the ribbon twists
      return { x: q.x, y: q.y, nx, ny, w: i / last, s: q.s || 0, far: Math.hypot(q.x - p.x, q.y - p.y) };
    });
    const mix = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, nx: a.nx + (b.nx - a.nx) * f, ny: a.ny + (b.ny - a.ny) * f, w: a.w + (b.w - a.w) * f, s: a.s + (b.s - a.s) * f });
    const tint = (t, w) => special === 'royal' ? blend(blend(0x0a22ff, 0x1f8dff, w), t * t > .5 ? AQUA : ICE, t * t > .5 ? .7 : (1 - t * t) ** 3 * w) // white-hot in the middle, aqua at the sides
      : special ? blend(blend(DEEP, VIOLET, w), CYAN, Math.min(1, t * t * 1.7)) : color; // violet in the middle, cyan at the sides, deep blue at the tail
    // lines along the ribbon, from one side (-1) to the other (1); the ribbon is filled between neighbors
    const lines = Array.from({ length: N * 2 + 1 }, (_, n) => {
      const t = n / N - 1, end = R * .97 * long * Math.sqrt(1 - (t * wide * long / R) ** 2), light = bright * (1 - t * t) ** 2; let stop = null;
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
    if (special === 'royal') this.strike(pts, mix, bright, R); else if (special) this.twist(pts, mix, bright, R);
  }
  // ---- the Dimensional orb. Two lines winding around each other inside its trail; how far along they are comes from the
  // distance the ball has rolled, so they stay in place behind it instead of sliding along
  twist(pts, mix, bright, R) {
    const g = this.g, CUTS = 3;
    for (const half of [0, Math.PI]) {
      let was = null;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i]; if (Math.hypot(a.x - b.x, a.y - b.y) >= 90) { was = null; continue; }
        for (let j = 1; j <= CUTS; j++) {
          const m = mix(a, b, j / CUTS), turn = m.s / 34 + half, out = Math.sin(turn) * R * (.35 + .45 * m.w), now = { x: m.x + m.nx * out, y: m.y + m.ny * out }, near = .5 + .5 * Math.cos(turn), light = bright * m.w; // near: this part is on our side
          if (was) g.lineStyle(6, half ? CYAN : PINK, .16 * light).lineBetween(was.x, was.y, now.x, now.y).lineStyle(1 + 1.4 * near, half ? 0xc9f3ff : 0xffd3ff, (.25 + .75 * near) * light).lineBetween(was.x, was.y, now.x, now.y);
          was = now;
        }
      }
    }
  }
  // ---- the co-owner's orb: lightning, crowns, and a hook made of light
  royal(other) { return (other ? OB.skinOf(other.skin) : OB.net.skin || OB.skin).special === 'royal'; }
  // a jagged flash from one place to another
  bolt(x, y, x2, y2, w = 1.5, life = 1) {
    if (OB.net.still || calm.matches) return; if (this.bolts.length > 90) this.bolts.shift();
    const n = Math.max(4, Math.hypot(x2 - x, y2 - y) / 9 | 0), l = Math.hypot(x2 - x, y2 - y) || 1, nx = (y - y2) / l, ny = (x2 - x) / l;
    this.bolts.push({ w, life, pts: Array.from({ length: n + 1 }, (_, i) => { const f = i / n, off = i && i < n ? (Math.random() - .5) * 14 : 0; return { x: x + (x2 - x) * f + nx * off, y: y + (y2 - y) * f + ny * off }; }) });
  }
  // while it is around: sparks jump off it, a ring beats outward, and at speed it leaves crowns behind
  crackle(trail, p, sp, size) {
    this.loadShot(); this.aura(trail, p, sp, size); if (OB.net.still) return; const k = this.k || 1, R = OB.R * size;
    if (Math.random() < (sp > 9 ? .4 : .13) * k) { const a = Math.random() * 6.283, r = R + (14 + Math.random() * (sp > 9 ? 40 : 26)) * size, b = a + (Math.random() - .5) * .9; this.bolt(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R, p.x + Math.cos(b) * r, p.y + Math.sin(b) * r, 1.3, .8); }
    if (Math.random() < (sp > 5 ? .8 : .14) * k) this.star(p.x, p.y, .6, 0, sp > 5 ? 0 : -1.2, ROYAL);
    const now = this.scene.time.now; if (sp < 5 && now - (trail.beat || 0) > 1500) { trail.beat = now; this.crowns.push({ x: p.x, y: p.y, r: R, life: 1, ring: true }); }
    const at = trail.at(-1).s; if (sp > 12 && !(at - trail.crown < 85)) { trail.crown = at; this.crowns.push({ x: p.x, y: p.y, r: R * .85, life: 1 }); }
  }
  // blue fire around the ball: tongues that rise while it stands, and stream backwards and grow when it is fast
  aura(trail, p, sp, size) {
    const g = this.g, R = OB.R * size, k = this.k || 1, now = this.scene.time.now * (calm.matches ? .25 : 1), a = trail.at(-2), jump = !a || Math.hypot(p.x - a.x, p.y - a.y) > 90;
    const F = trail.fire ||= { x: 0, y: -1 }, vx = jump ? 0 : (p.x - a.x) / k, vy = jump ? 0 : (p.y - a.y) / k, tx = -vx * .11, ty = -1 - vy * .11, l = Math.hypot(tx, ty) || 1; F.x += (tx / l - F.x) * .16 * k; F.y += (ty / l - F.y) * .16 * k; // F: which way the fire blows, following slowly
    const power = .95 + Math.min(1, sp / 22) * .75, N = 13, main = Math.atan2(F.y, F.x);
    for (const [wide, long, color, alpha] of [[1.18, 1.25, 0x0a35ff, .34], [.95, .95, 0x1f9dff, .4], [.62, .62, ICE, .5]]) for (let i = 0; i < N; i++) {
      const u = i / (N - 1) * 2 - 1, b = main + u * 2.5, nx = Math.cos(b), ny = Math.sin(b), face = Math.cos(u * 2.5); // face: 1 on the side the fire blows to, -.8 on the other
      const flick = .72 + .2 * Math.sin(now / 83 + i * 2.4) + .16 * Math.sin(now / 47 + i * 5.1), len = R * long * flick * power * (.42 + .75 * Math.max(0, face) ** 1.5 + (i % 2 ? .16 : 0)), sway = Math.sin(now / 130 + i * 1.7) * R * .13;
      const s = .27 * wide, at = (c, r) => [p.x + Math.cos(c) * R * r, p.y + Math.sin(c) * R * r], [x1, y1] = at(b - s, .97), [x2, y2] = at(b + s, .97), out = .45 + .3 * Math.max(0, face);
      const x3 = p.x + nx * R + (nx * out + F.x * .85) * len - F.y * sway, y3 = p.y + ny * R + (ny * out + F.y * .85) * len + F.x * sway, bend = (x, y) => [x + (p.x + nx * R * 1.12 - x) * .3 + (nx * .62 + F.x * .22) * len, y + (p.y + ny * R * 1.12 - y) * .3 + (ny * .62 + F.y * .22) * len];
      const [c1, d1] = bend(x1, y1), [c2, d2] = bend(x2, y2), side = (x, y, c, d) => [0, .25, .5, .75].map(t => ({ x: (1 - t) ** 2 * x + 2 * t * (1 - t) * c + t * t * x3, y: (1 - t) ** 2 * y + 2 * t * (1 - t) * d + t * t * y3 }));
      g.fillStyle(color, alpha).fillPoints([...side(x1, y1, c1, d1), { x: x3, y: y3 }, ...side(x2, y2, c2, d2).reverse()], true);
    }
  }
  // two bolts running down the trail, striking somewhere else 20 times a second
  strike(pts, mix, bright, R) {
    const g = this.g, beat = calm.matches ? 0 : this.scene.time.now / 50 | 0;
    for (const n of [1, 2]) {
      let was = null;
      for (let i = 1; i < pts.length; i++) {
        const b = pts[i]; if (Math.hypot(pts[i - 1].x - b.x, pts[i - 1].y - b.y) >= 90) { was = null; continue; }
        const r = Math.sin((i + beat * 7) * 127.1 * n + n * 311.7) * 43758.5, off = ((r - Math.floor(r)) * 2 - 1) * R * .85 * Math.min(1, (pts.length - i) / 4), now = { x: b.x + b.nx * off * (.4 + .6 * b.w), y: b.y + b.ny * off * (.4 + .6 * b.w) }, light = Math.min(1, bright * 1.5) * b.w;
        if (was) g.lineStyle(7, 0x1f7dff, .22 * light).lineBetween(was.x, was.y, now.x, now.y).lineStyle(n === 1 ? 2 : 1.2, n === 1 ? 0xe9fdff : AQUA, light).lineBetween(was.x, was.y, now.x, now.y);
        was = now;
      }
    }
  }
  // boosting: a crown bursts out of it, with lightning thrown backwards
  crownBlast(p, x, y, other) {
    const a = Math.atan2(y, x), R = OB.R * (other?.size || (other ? 1 : window.__orb.size));
    this.crowns.push({ x: p.x, y: p.y, r: R, life: 1, big: true }); this.gates.push({ x: p.x, y: p.y, a, life: 1, royal: true });
    for (let i = 0; i < 9; i++) { const b = a + Math.PI + (Math.random() - .5) * 2.4, l = 70 + Math.random() * 110; this.bolt(p.x, p.y, p.x + Math.cos(b) * l, p.y + Math.sin(b) * l, 2.2, 1); }
    for (let i = 0; i < 26; i++) this.star(p.x, p.y, 6, -x * 3, -y * 3, ROYAL);
    this.burst(p.x, p.y, 18, AQUA, 6, -x * 1.5, -y * 1.5); this.burst(p.x, p.y, 8, 0xffffff, 4, -x * 1.5, -y * 1.5);
    this.shot(p, other); if (other) return; if (this.shakeOn) this.scene.cameras.main.shake(110, .0025);
  }
  // each boost fires a pistol shot. Others hear it too, quieter the farther away they are. Loaded once someone wears the orb
  loadShot() {
    if (this.gun || !this.audio) return; this.gun = {};
    fetch('audio/pistol.mp3').then(r => r.arrayBuffer()).then(d => new Promise((done, fail) => this.audio.decodeAudioData(d, done, fail))).then(b => { this.gun.sound = b; }).catch(() => {});
  }
  shot(p, other) {
    const a = this.audio, b = this.gun?.sound, me = window.__orb.body.position, vol = other ? .2 * Math.max(0, 1 - Math.hypot(p.x - me.x, p.y - me.y) / 1200) : .38; if (this.muted || !a || !b || !vol) return;
    const t = a.currentTime, src = a.createBufferSource(), g = a.createGain(), who = other || this; who.shots?.gain.setTargetAtTime(0, t, .02); // a new shot cuts off the last one, so quick boosts don't pile up
    src.buffer = b; g.gain.setValueAtTime(vol, t); g.gain.setTargetAtTime(0, t + .6, .12); src.connect(g).connect(a.destination); src.start(t, .05, 1); who.shots = g; // the file starts with .05 s of silence
  }
  crown(g, x, y, r) { // its outline, always upright
    const at = CROWN.map(([u, v]) => ({ x: x + u * r, y: y + v * r })); g.strokePoints(at, true);
    if (r < 12) return; g.lineBetween(x - .8 * r, y + .36 * r, x + .8 * r, y + .36 * r); // the band, and a gem on each point
    for (const i of [1, 3, 5, 7, 9]) { const q = at[i], w = r * .09, h = r * (i === 5 ? .2 : .15); g.strokePoints([{ x: q.x, y: q.y - 2 * h }, { x: q.x + w, y: q.y - h }, q, { x: q.x - w, y: q.y - h }], true); }
  }
  // Its hook: a beam of light with two waves winding around it, lightning inside, and gems flowing to the wall, where a crown
  // holds on. Call it every frame, with h = null when there is no hook. `state` belongs to one ball. Answers false if this isn't their hook
  beam(state, p, h, skin) {
    const last = state.beam; if (!h || skin.special !== 'royal') {
      if (last) { state.beam = null; if (skin.special === 'royal') for (let i = 1; i < 16; i++) this.star(last.px + (last.x - last.px) * i / 16, last.py + (last.y - last.py) * i / 16, 1.4, 0, 0, ROYAL); } // let go: it falls apart into stars
      return false;
    }
    const now = this.scene.time.now, B = last && Math.hypot(last.x - h.x, last.y - h.y) < 3 ? last : state.beam = { x: h.x, y: h.y, from: now, hit: false }, g = this.g;
    B.px = p.x; B.py = p.y; const age = (now - B.from) / 16.7, grow = Math.min(1, age / 6), dx = h.x - p.x, dy = h.y - p.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, L = len * grow, fresh = Math.max(0, 1 - age / 24);
    if (grow === 1 && !B.hit) { B.hit = true; for (let i = 0; i < 7; i++) { const a = Math.random() * 6.283, l = 26 + Math.random() * 50; this.bolt(h.x, h.y, h.x + Math.cos(a) * l, h.y + Math.sin(a) * l, 1.8, 1); } for (let i = 0; i < 12; i++) this.star(h.x, h.y, 4, 0, 0, ROYAL); this.crowns.push({ x: h.x, y: h.y, r: 15, life: 1, big: true }); if (state === this.mine) this.sound(1900, .14, 'triangle', .05); }
    const at = (d, off = 0) => ({ x: p.x + ux * d - uy * off, y: p.y + uy * d + ux * off }), end = at(L);
    g.lineStyle(20 + 14 * fresh, 0x0a3cff, .13).lineBetween(p.x, p.y, end.x, end.y).lineStyle(9 + 8 * fresh, 0x1f8dff, .24).lineBetween(p.x, p.y, end.x, end.y);
    const N = Math.max(6, L / 9 | 0), line = (w, c, a, f) => { const pts = []; for (let i = 0; i <= N; i++) pts.push(at(L * i / N, f(i / N, i) * Math.min(1, i / 3, (N - i) / 3))); g.lineStyle(w, c, a).strokePoints(pts); };
    const wave = 7 + 7 * fresh; for (const s of [1, -1]) { const f = u => Math.sin(u * L / 17 - now / 75) * wave * s; line(5, s > 0 ? 0x1f8dff : 0x4a5cff, .25, f); line(1.8, s > 0 ? AQUA : 0x7f9bff, .95, f); }
    const beat = calm.matches ? 0 : now / 45 | 0; line(1.7, 0xffffff, .95, (u, i) => { const r = Math.sin((i + beat * 5) * 78.2) * 43758.5; return ((r - Math.floor(r)) * 2 - 1) * 4.5; });
    const gem = (q, r, a, c, fill = 1) => { const pts = [0, 1, 2, 3].map(i => ({ x: q.x + Math.cos(a + i * Math.PI / 2) * r * (i % 2 ? .62 : 1), y: q.y + Math.sin(a + i * Math.PI / 2) * r * (i % 2 ? .62 : 1) })); fill ? g.fillStyle(c, fill).fillPoints(pts, true) : g.lineStyle(1.8, c, 1).strokePoints(pts, true); };
    const turn = Math.atan2(uy, ux), many = Math.max(2, L / 90 | 0); for (let i = 0; i < many; i++) { const q = at(L * ((now / 700 + i / many) % 1)); gem(q, 9, turn, 0x1f8dff, .5); gem(q, 5.5, turn, 0xffffff); }
    if (grow < 1) return gem(end, 13, turn, 0xffffff), true; // the tip, flying out
    const pulse = (now - B.from) / 650 % 1; g.lineStyle(2.5 * (1 - pulse), AQUA, 1 - pulse).strokeCircle(h.x, h.y, 12 + 26 * pulse).fillStyle(0x1f8dff, .22).fillCircle(h.x, h.y, 21).fillCircle(h.x, h.y, 14);
    for (const [r, s] of [[21, 1], [16, -1]]) gem(h, r, now / 420 * s, s > 0 ? AQUA : 0x7f9bff, 0);
    g.lineStyle(2, 0xffffff, 1); this.crown(g, h.x, h.y + 1, 10); return true;
  }
  target(g, q) { // where the hook would land
    const a = this.scene.time.now / 500, r = 10 + Math.sin(this.scene.time.now / 160) * 1.5, pts = [0, 1, 2, 3].map(i => ({ x: q.x + Math.cos(a + i * Math.PI / 2) * r, y: q.y + Math.sin(a + i * Math.PI / 2) * r })); g.lineStyle(1.8, AQUA, .95).strokePoints(pts, true).fillStyle(0xffffff, 1).fillCircle(q.x, q.y, 2);
    for (const { x, y } of pts) g.lineBetween(x, y, x + (x - q.x) * .5, y + (y - q.y) * .5);
  }
  drawRoyal(k) {
    const g = this.g; this.bolts = this.bolts.filter(b => (b.life -= .1 * k) > 0); this.crowns = this.crowns.filter(c => (c.life -= (c.big ? .032 : .045) * k) > 0);
    for (const b of this.bolts) g.lineStyle(b.w * 5, 0x1f7dff, .25 * b.life).strokePoints(b.pts).lineStyle(b.w, 0xe9fdff, Math.min(1, b.life * 1.6)).strokePoints(b.pts);
    for (const c of this.crowns) {
      const e = 1 - c.life ** 3;
      if (c.ring) g.lineStyle(3 * c.life, AQUA, .55 * c.life).strokeCircle(c.x, c.y, c.r + 34 * e);
      else if (c.big) { const r = c.r * (1 + 3.2 * e); g.lineStyle(12 * c.life, 0x1f7dff, .3 * c.life); this.crown(g, c.x, c.y, r); g.lineStyle(.8 + 3 * c.life, 0xdffbff, c.life); this.crown(g, c.x, c.y, r); g.fillStyle(0x3fb4ff, .16 * c.life ** 2).fillCircle(c.x, c.y, r); }
      else { g.lineStyle(5, 0x1f7dff, .2 * c.life); this.crown(g, c.x, c.y, c.r * (1 + .25 * e)); g.lineStyle(1.6, AQUA, .7 * c.life); this.crown(g, c.x, c.y, c.r * (1 + .25 * e)); }
    }
  }
  // stars it leaves in the air
  sparkle(p, sp) {
    if (!OB.net.still && Math.random() < (sp > 5 ? .75 : .07) * (this.k || 1)) this.star(p.x, p.y, .5);
  }
  star(x, y, speed, vx = 0, vy = 0, colors = COSMIC) {
    const a = Math.random() * 6.283, r = Math.random() * OB.R * .9, s = speed * Math.random(); if (this.stars.length > 240) this.stars.shift();
    this.stars.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: Math.cos(a) * s + vx * Math.random(), vy: Math.sin(a) * s + vy * Math.random(), life: 1, size: 2.5 + Math.random() * 5, beat: Math.random() * 6, color: colors[Math.random() * 4 | 0] });
  }
  drawSpecial(k) {
    const g = this.g; this.drawRoyal(k);
    this.stars = this.stars.filter(q => (q.life -= .016 * k) > 0);
    for (const q of this.stars) { // four-pointed and twinkling
      q.x += q.vx * k; q.y += q.vy * k; q.vx *= .97; q.vy *= .97;
      const r = q.size * Math.min(1, q.life * 1.6) * (.65 + .35 * Math.sin(q.beat + q.life * 22)), a = Math.min(1, q.life * 1.4);
      g.lineStyle(1.3, q.color, a).lineBetween(q.x - r, q.y, q.x + r, q.y).lineBetween(q.x, q.y - r, q.x, q.y + r).fillStyle(0xffffff, a).fillCircle(q.x, q.y, r * .24);
    }
    this.gates = this.gates.filter(q => (q.life -= .035 * k) > 0);
    for (const q of this.gates) { // a portal opening where they boosted, facing the way they went
      const c = Math.cos(q.a), s = Math.sin(q.a);
      (q.royal ? [[0x1f5dff, 1.3, 0], [AQUA, 1, 10], [ICE, .7, 20]] : [[CYAN, 1, 0], [VIOLET, .8, 9], [PINK, .6, 18]]).forEach(([color, size, back]) => {
        const r = (OB.R * .8 + (1 - q.life ** 3) * 48) * size, pts = Array.from({ length: 33 }, (_, i) => { const a = i / 16 * Math.PI, u = Math.cos(a) * r * .34 - back * (1 - q.life), v = Math.sin(a) * r; return { x: q.x + u * c - v * s, y: q.y + u * s + v * c }; });
        g.lineStyle(8 * q.life, color, .2 * q.life).strokePoints(pts).lineStyle(.6 + 2.4 * q.life, color, q.life).strokePoints(pts);
      });
    }
  }
  draw(orb, dt) {
    const g = this.g.clear(), p = orb.view || orb.body.position, v = orb.body.velocity, sp = Math.hypot(v.x, v.y), k = dt / 16.7;
    this.k = k; const skin = OB.net.skin || OB.skin; this.trailFor(this.trail, p, sp, skin.color, skin.glow, skin.special, orb.size); this.drawSpecial(OB.net.still ? 0 : k);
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
const CYAN = 0x5fd4ff, VIOLET = 0xa04dff, PINK = 0xff7df2, DEEP = 0x3b2bff, COSMIC = [CYAN, PINK, VIOLET, 0xffffff];
// and of the co-owner's orb, with the shape of a crown (1 = as wide as the ball)
const AQUA = 0x3fe8ff, ICE = 0xd8fbff, ROYAL = [AQUA, ICE, 0x4a8dff, 0xffffff], CROWN = [[-.74, .6], [-1.05, -.2], [-.72, .1], [-.58, -.52], [-.27, .04], [0, -.85], [.27, .04], [.58, -.52], [.72, .1], [1.05, -.2], [.74, .6]], calm = matchMedia('(prefers-reduced-motion: reduce)'); // calm: no flashing for people who asked for less motion
const blend = (a, b, f) => [16, 8, 0].reduce((c, n) => c | Math.round((a >> n & 255) + ((b >> n & 255) - (a >> n & 255)) * f) << n, 0);
OB.stretch = sp => 1 + Math.max(0, sp - 9) * .012; // how much longer the ball gets at speed
// squash along the impact normal, stretch along velocity; `roll` is how far the ball has turned
OB.deform = (ball, face, x, y, vx, vy, squash, roll, size = 1) => {
  const hit = squash.n > .04, a = hit ? squash.a : Math.atan2(vy, vx), sx = hit ? 1 - squash.n : OB.stretch(Math.hypot(vx, vy));
  face.setRotation(roll - a); face.top?.setRotation(Math.max(-.35, Math.min(.35, vx * .016)) - a); ball.setPosition(x, y).setRotation(a).setScale(sx * size, size / sx);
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
  if (s.top && !face.top) face.parentContainer.add(face.top = face.scene.add.image(0, 0, s.id + '-top')); // the crown, in front of the ball; it leans into the movement but doesn't roll
  face.top?.setVisible(!!s.top).setDisplaySize(OB.R * 2, OB.R * 2);
  const royal = s.special === 'royal', beat = Math.sin(now / (royal ? 300 : 420)), big = OB.R * 2 * FAR * (royal ? 1.75 + .16 * beat : s.special ? 1.45 + .1 * beat : 1); // the special one breathes, and drifts between two colors
  face.glow?.setVisible(!!s.glow).setAlpha(s.glow || 0).setTint(royal ? blend(0x1f5dff, AQUA, .5 + .5 * Math.sin(now / 700)) : s.special ? blend(VIOLET, 0x6470ff, .5 + .5 * Math.sin(now / 900)) : s.color).setDisplaySize(big, big);
};
