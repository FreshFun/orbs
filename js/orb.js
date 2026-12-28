// Orb movement: rolling, jumping, rope constraint, boost, drift, contacts.
OB.Orb = class {
  constructor(scene, solids, level = OB.level) {
    const M = Phaser.Physics.Matter.Matter;
    // Phaser's copy of Matter uses other values than the server's, which made the two disagree on bounces
    M.Resolver._restingThresh = 2; M.Resolver._restingThreshTangent = Math.sqrt(6);
    this.level = level; this.M = M; this.solids = solids; this.scene = scene;
    this.body = scene.matter.add.circle(0, 0, OB.R, { friction: 0, frictionStatic: 0, frictionAir: 0, restitution: 0, inertia: Infinity });
    this.fast = false; // whoever is IT in tag is a bit faster
    this.size = 1; // the mod menu can change it, in Global
    this.reset();
  }
  get r() { return OB.R * this.size; }
  resize(k) {
    if (k === this.size) return;
    const was = this.r, by = k / this.size, B = this.M.Body, { x, y } = this.body.position; this.size = k;
    B.scale(this.body, by, by); B.setInertia(this.body, Infinity); // still never turned by the physics engine
    if (this.r > was && !this.seat) B.setPosition(this.body, { x, y: y - (this.r - was) }); // grow upward, not into the floor
  }
  reset(at = this.level.spawn) {
    this.M.Body.setPosition(this.body, at); this.M.Body.setVelocity(this.body, { x: 0, y: 0 });
    Object.assign(this, { energy: 100, drift: 0, coyote: 0, buffer: 0, hook: null, ground: null, touching: new Set(), angle: 0, spin: 0, face: 1, drifting: false, seat: null });
  }
  // at the chess table: stay put, whatever the controls say, until seat is null again
  sit(at) { this.reset(at); this.seat = { x: at.x, y: at.y }; }
  // everything step() depends on, as plain data, so the server can send it and the client can rewind to it
  save() {
    const { position: p, velocity: v } = this.body, at = s => this.solids.indexOf(s), g = this.ground;
    return {
      x: p.x, y: p.y, vx: v.x, vy: v.y, energy: this.energy, drift: this.drift, coyote: this.coyote, buffer: this.buffer,
      face: this.face, angle: this.angle, spin: this.spin, drifting: this.drifting, fast: this.fast, size: this.size, seat: this.seat && { ...this.seat }, hook: this.hook && { ...this.hook },
      ground: g && { s: at(g.s), nx: g.nx, ny: g.ny }, touching: [...this.touching].map(at)
    };
  }
  load({ x, y, vx, vy, ground, touching, hook, size = 1, ...rest }) {
    this.resize(size);
    this.M.Body.setPosition(this.body, { x, y }); this.M.Body.setVelocity(this.body, { x: vx, y: vy });
    Object.assign(this, rest, { hook: hook && { ...hook }, ground: ground && { ...ground, s: this.solids[ground.s] }, touching: new Set(touching.map(i => this.solids[i])) });
  }
  // closest surface point on every solid near the orb; d: how far away it is
  contacts() {
    const p = this.body.position, out = [];
    for (const s of this.solids) {
      const b = s.body.bounds, m = this.r + 3;
      if (p.x < b.min.x - m || p.x > b.max.x + m || p.y < b.min.y - m || p.y > b.max.y + m) continue;
      let best = 1e9, nx = 0, ny = 0;
      const v = s.body.vertices;
      v.forEach((a, i) => {
        const c = v[(i + 1) % v.length], ex = c.x - a.x, ey = c.y - a.y;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey)));
        const dx = p.x - a.x - ex * t, dy = p.y - a.y - ey * t, d = Math.hypot(dx, dy);
        if (d < best) { best = d; nx = dx / d; ny = dy / d; }
      });
      if (best < m) out.push({ s, nx, ny, d: best });
    }
    return out;
  }
  // first grappleable point along the aim line; slick surfaces block it
  cast(aim) {
    const p = this.body.position, a = Math.atan2(aim.y - p.y, aim.x - p.x);
    for (let d = this.r + 4; d < OB.ROPE; d += 5) {
      const q = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
      const hit = this.solids.find(s => this.M.Vertices.contains(s.body.vertices, q));
      if (hit) return hit.slick ? null : q;
    }
    return null;
  }
  step(input, fx) {
    this.jumped = false; // true only on a tick that jumps, so the server can count them
    if (this.seat) { this.M.Body.setPosition(this.body, this.seat); this.M.Body.setVelocity(this.body, { x: 0, y: 0 }); return; }
    if (input.hit('KeyR')) this.reset();
    const C = OB, b = this.body, p = b.position, RUN = C.RUN * (this.fast ? 1.15 : 1);
    let vx = b.velocity.x, vy = b.velocity.y;
    const dir = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
    if (dir) this.face = dir;
    const g = this.ground;
    this.coyote = g ? C.COYOTE : this.coyote - 1;
    this.buffer = input.hit('Space') ? C.BUFFER : this.buffer - 1;
    this.drifting = !!g && !this.hook && input.down('KeyS');

    if (input.hit('KeyE') || input.hit('Mouse')) {
      const q = this.cast(input.aim);
      if (q) { this.hook = { ...q, len: Math.hypot(q.x - p.x, q.y - p.y), t: 0 }; fx.sound(520, .08, 'triangle'); }
    }
    if (this.hook && !input.down('KeyE') && !input.down('Mouse')) this.hook = null;

    if (g && !this.hook) {
      const tx = -g.ny, ty = g.nx;
      let vt = vx * tx + vy * ty;
      if (this.level.drag && Math.abs(vt) > RUN) { const cut = (Math.abs(vt) - RUN) * this.level.drag * Math.sign(vt); vt -= cut; vx -= cut * tx; vy -= cut * ty; }
      if (this.drifting) {
        vt *= .998;
        this.drift = Math.min(100, this.drift + Math.abs(vt) * .14);
        vx = tx * vt - g.nx * .7; vy = ty * vt - g.ny * .7; // stick to curves, keep speed
        if (Math.random() < .5) fx.burst(p.x - g.nx * this.r, p.y - g.ny * this.r, 1, 0xffb36b, 3);
      } else if (dir) {
        const along = vt * dir; // input never removes speed above the run cap
        if (along < RUN) { const add = Math.min(RUN - along, C.ACCEL * (along < 0 ? C.TURN : 1)) * dir; vx += add * tx; vy += add * ty; }
      } else { const cut = vt * (1 - C.ROLL); vx -= cut * tx; vy -= cut * ty; }
    } else if (dir) {
      if (this.hook) vx += C.SWING * dir; else if (vx * dir < RUN) vx += C.AIR * dir;
    }
    if (!this.drifting && this.drift > 0) { // release kick
      if (this.drift > 30) { const k = 1 + this.drift / 350, s = Math.hypot(vx, vy); if (s > 2) { vx *= k; vy *= k; fx.boost(p, vx / s, vy / s); } }
      this.drift = 0;
    }

    if (this.buffer > 0 && this.coyote > 0 && !this.hook) {
      const n = g || { nx: 0, ny: -1 }, into = vx * n.nx + vy * n.ny;
      if (into < 0) { vx -= into * n.nx; vy -= into * n.ny; }
      vx += n.nx * C.JUMP * .5; vy = Math.min(vy, 0) * .5 + Math.min(n.ny, -.5) * C.JUMP;
      this.buffer = this.coyote = 0; this.ground = null; this.jumped = true; fx.sound(260, .1, 'sine');
    }
    if (input.released('Space') && vy < 0 && !this.hook) vy *= C.JUMP_CUT;

    if ((input.hit('ShiftLeft') || input.hit('ShiftRight')) && this.energy >= C.BOOST_COST) {
      let x = dir, y = (input.down('KeyS') ? 1 : 0) - (input.down('KeyW') ? 1 : 0);
      if (!x && !y) x = this.face;
      const l = Math.hypot(x, y); x /= l; y /= l;
      const along = vx * x + vy * y, add = Math.max(along + C.BOOST_ADD, C.BOOST_MIN) - along;
      vx += x * add; vy += y * add; this.energy -= C.BOOST_COST; fx.boost(p, x, y);
    }
    this.energy = Math.min(100, this.energy + (g ? .55 : .2));

    if (this.hook) { // inextensible rope: pendulum, not a winch
      const h = this.hook; h.t++;
      const old = h.len;
      if (input.down('KeyW')) h.len = Math.max(50, h.len - C.REEL);
      if (input.down('KeyS')) h.len = Math.min(C.ROPE, h.len + C.REEL);
      let nx = p.x + vx - h.x, ny = p.y + vy + C.G - h.y;
      const d = Math.hypot(nx, ny);
      if (d > h.len) {
        nx *= h.len / d; ny *= h.len / d;
        vx = h.x + nx - p.x; vy = h.y + ny - p.y - C.G;
        if (h.len < old) { const k = 1 + (old - h.len) / old * .6; vx *= k; vy *= k; } // pumping
      }
    }
    if (this.level.glide && !g && !this.hook && input.down('Space') && vy > 2.5) { // glide: fall slowly, and a dive turns into forward speed
      const cut = (vy - 2.5) * .18;
      if (vy > 5) vx += cut * .7 * (Math.abs(vx) > 1 ? Math.sign(vx) : this.face);
      vy -= cut;
      if (dir && vx * dir < 18) vx += .15 * dir;
    }
    for (const z of this.level.zones || []) if (OB.within(z, p)) {
      if (z[4] === 'wind') { if (vy > -z[5]) vy = Math.max(-z[5], vy - 1); }
      else { const s = Math.hypot(vx, vy); if (s > 2) { vx *= 1 + 1.2 / s; vy *= 1 + 1.2 / s; } }
    }
    const sp = Math.hypot(vx, vy), max = Math.min((this.level.max || C.MAX) * (this.fast ? 1.1 : 1), this.size < 1 ? 22 + this.r : 99); // tiny balls would pop through walls any faster
    if (sp > max) { vx *= max / sp; vy *= max / sp; }
    this.M.Body.setVelocity(b, { x: vx, y: vy });

    const before = { x: vx, y: vy + C.G };
    this.scene.matter.world.step(1000 / 60);
    this.resolve(before, input, fx);
    if (p.y > this.level.h + 100) { // fell in a pit: back to solid ground before it
      const pit = this.level.pits?.filter(q => q[0] < p.x).pop();
      this.reset(pit && { x: pit[2], y: 1170 });
    }
  }
  resolve(v, input, fx) {
    const list = this.contacts(), seen = new Set(), p = this.body.position;
    let ground = null, hardest = null;
    for (const c of list) {
      seen.add(c.s);
      const speed = -(v.x * c.nx + v.y * c.ny);
      if (!this.touching.has(c.s) && speed > 3 && (!hardest || speed > hardest.speed)) hardest = { ...c, speed };
      if (c.ny < -.5 || (input.down('KeyS') && this.drifting)) if (!ground || c.ny < ground.ny) ground = c;
    }
    this.touching = seen; this.ground = ground;
    if (hardest) {
      const { speed, nx, ny } = hardest, x = p.x - nx * this.r, y = p.y - ny * this.r;
      fx.impact(x, y, nx, ny, speed);
      // hard hits bounce; holding S absorbs them
      if (speed > OB.IMPACT + 3 && !input.down('KeyS')) {
        const out = speed * (1 + OB.REBOUND); // from the pre-hit velocity, so the solver can't eat the bounce
        this.M.Body.setVelocity(this.body, { x: v.x + nx * out, y: v.y + ny * out });
        this.ground = null;
      }
    }
    const bv = this.body.velocity;
    this.spin = this.ground ? (bv.x * -this.ground.ny + bv.y * this.ground.nx) / this.r : this.spin * .99;
    this.angle += this.spin;
  }
};
// one tick of controls as sent over the network, in the form step() reads
OB.toInput = m => ({ down: c => m.k.includes(c), hit: c => m.p.includes(c), released: c => m.r.includes(c), aim: { x: +m.a[0] || 0, y: +m.a[1] || 0 } });
