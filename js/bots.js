// Bots for Global: the owner types /bots in the chat (see "Bots" in server.js). Only the server loads this file.
// A bot is a normal orb whose controls are pressed by OB.Brain instead of by a person, so it can do nothing a player can't.
OB.BOT_NAMES = ['zaydenn', 'Kobe2k', 'mochi_', 'Lxnar', 'TTV Drippy', 'noahh07', 'Sukuna', 'pixelpanda', 'Ryzen', 'its Maya', 'Vexed', 'cloudyy', 'JaydenPlays', 'Orbital', 'sleepykai', 'Nixxy', 'bananaman', 'Zephyr', 'lilacc', 'Koda',
  'GhostlyTim', 'waffles', 'Riven', 'ItzLeo', 'tofu', 'Kairo', 'aceee', 'Milo', 'dripgoat', 'Juniper'];
// A light copy of the world for bots. Players each get a full physics engine, but 20 of those is too much for a small server.
// The walls are shared by all bots, and `step` only does what a ball needs: fall, move, and be pushed out of walls.
OB.liteSolids = level => level.solids.map(([x, y, w, h, deg = 0, slick]) => ({ slick, body: Phaser.Physics.Matter.Matter.Bodies.rectangle(x, y, w, h, { isStatic: true, angle: deg * Math.PI / 180, friction: 0 }) }));
OB.liteOrb = (level, solids) => {
  const M = Phaser.Physics.Matter.Matter; let orb;
  const step = () => {
    const b = orb.body; let vx = b.velocity.x, vy = b.velocity.y + OB.G, { x, y } = b.position;
    const n = Math.max(1, Math.ceil(Math.hypot(vx, vy) / (orb.r * .6))); // small steps, so it can't end up inside a wall
    for (let i = 0; i < n; i++) {
      x += vx / n; y += vy / n; M.Body.setPosition(b, { x, y });
      for (const c of orb.contacts()) {
        if (c.d >= orb.r) continue;
        x += c.nx * (orb.r - c.d); y += c.ny * (orb.r - c.d); const into = vx * c.nx + vy * c.ny;
        if (into < 0) { vx -= into * c.nx; vy -= into * c.ny; }
      }
    }
    M.Body.setPosition(b, { x, y }); M.Body.setVelocity(b, { x: vx, y: vy });
  };
  return orb = new OB.Orb({ matter: { add: { circle: (x, y, r, o) => M.Bodies.circle(x, y, r, o, 8) }, world: { step } } }, solids, level);
};
// Presses the controls. Without a target it wanders: rolls around, rides the wind, swings, does laps, takes breaks.
OB.Brain = class {
  constructor(orb) {
    this.orb = orb; this.held = new Set(); this.n = Math.random() * 1000 | 0; this.stuck = 0; this.jump = 0; this.rest = 0; this.aim = { x: 0, y: 0 }; this.hang = 0; this.glide = false;
    this.nerve = .6 + Math.random() * .8; // how often it jumps, boosts and swings: everyone plays a little differently
    // places to hook onto: undersides of blocks in the air
    this.anchors = orb.level.solids.filter(([, y, w, h, deg = 0, slick, hidden]) => !slick && !hidden && !deg && y > 200 && y < orb.level.h - 200 && w < 700 && h < 100);
    this.pick();
  }
  pick() { // what to do next, and until when
    const L = this.orb.level, p = this.orb.body.position, r = Math.random(), wind = L.zones.filter(z => z[4] === 'wind');
    this.lift = null;
    if (r < .25) { this.goal = { x: p.x + (Math.random() - .5) * 200 }; this.until = this.n + 80 + Math.random() * 300; this.rest = 1; return; }
    this.rest = 0; this.until = this.n + 400 + Math.random() * 500;
    if (r < .34) { const z = wind[Math.random() * 1.4 | 0] || wind[0]; this.lift = z; this.goal = { x: z[0] + (Math.random() - .5) * 60 }; } // up to the decks
    else if (r < .44) this.goal = { x: Math.random() < .5 ? 40 : L.w - 40 }; // as fast as possible into the curve and up the wall
    else if (r < .58) this.goal = { x: 900 + Math.random() * 1900 }; // the swing garden
    else this.goal = { x: L.spawn.x + (Math.random() - .5) * 2600 }; // most of them hang around the plaza
  }
  // one step of controls. to: a place or ball to reach, from: a ball to get away from (both optional)
  think({ to, from, calm } = {}) {
    const o = this.orb, p = o.body.position, v = o.body.velocity, L = o.level, keys = new Set(), luck = c => Math.random() < c * this.nerve; this.n++;
    let goal = to, hurry = !!to && !calm;
    if (from) { // run away; at the end of the map, turn around and jump over them
      const away = p.x >= from.x ? 1 : -1, wall = away > 0 ? L.w - p.x < 750 : p.x < 750, near = Math.hypot(from.x - p.x, from.y - p.y) < 700;
      if (near) { if (this.turn > this.n) goal = { x: p.x + this.way * 900 }; else { this.way = wall ? -away : away; if (wall) this.turn = this.n + 70; goal = { x: p.x + this.way * 900 }; } hurry = true; if (Math.hypot(from.x - p.x, from.y - p.y) < 260 && luck(.05)) this.jump = this.n + 14; }
    }
    if (!goal) { if (this.n > this.until || (!this.lift && !this.rest && Math.abs(this.goal.x - p.x) < 60)) this.pick(); goal = this.goal; }
    const dx = goal.x - p.x, up = goal.y !== undefined && goal.y < p.y - 90, stop = Math.abs(v.x) * 14, close = Math.abs(dx) < (hurry && !calm ? 12 : 45);
    let dir = close ? 0 : Math.sign(dx); if (!hurry && dir && Math.sign(v.x) === dir && Math.abs(dx) < stop) dir = 0; // roll out instead of overshooting
    const lifted = !hurry && this.lift && OB.within(this.lift, p); if (lifted) { dir = Math.abs(dx) < 40 ? 0 : Math.sign(dx); if (p.y < this.lift[1] - this.lift[3] / 2 + 160 || luck(.004)) { this.lift = null; this.goal = { x: p.x + (Math.random() < .5 ? -1 : 1) * (500 + Math.random() * 1400) }; } }
    if (dir) keys.add(dir > 0 ? 'KeyD' : 'KeyA');
    // against a wall or a step: hop, then give up and go somewhere else
    this.stuck = dir && Math.abs(v.x) < .8 && !o.hook && !lifted ? this.stuck + 1 : 0;
    if (this.stuck === 20) this.jump = this.n + 16; if (this.stuck > 70) { this.stuck = 0; if (to || from) { this.way = -dir; this.turn = this.n + 40; this.jump = this.n + 16; } else this.pick(); }
    if (o.ground && !this.rest && luck(hurry ? .012 : .007)) this.jump = this.n + 8 + Math.random() * 10;
    if (o.ground && this.rest && luck(.006)) this.jump = this.n + 12; // little hops while standing around
    if (o.ground && up && Math.abs(dx) < 420 && luck(.06)) this.jump = this.n + 16;
    if (this.n < this.jump) keys.add('Space');
    // boost along the way, or up to someone above
    if (o.energy > (hurry ? 40 : 75) && !o.hook && !this.held.has('ShiftLeft')) {
      if (up && !o.ground && v.y > -4 && Math.abs(dx) < 350 && luck(.12)) { keys.add('KeyW'); keys.add('ShiftLeft'); }
      else if (dir && Math.abs(dx) > (hurry ? 140 : 500) && luck(hurry ? .03 : .008)) keys.add('ShiftLeft');
    }
    // swing: grab a block ahead and above, hang on through the bottom of the swing, let go on the way up
    if (o.hook) {
      const past = (p.x - o.hook.x) * (this.side || 1);
      if (this.held.has('Mouse') && !(past > 60 && v.y < -.5) && this.n < this.hang) { keys.add('Mouse'); if (luck(.15) && o.hook.len > 160) keys.add('KeyW'); }
      keys.delete('Space');
    } else if (!this.held.has('Mouse') && !lifted && dir && this.n % 12 === 0 && (!o.ground || luck(.25)) && (hurry ? luck(.35) : luck(.5))) {
      const a = this.anchors.find(([x, y]) => (x - p.x) * dir > 40 && (x - p.x) * dir < 300 && p.y - y > 110 && Math.hypot(x - p.x, y - p.y) < OB.ROPE - 30);
      if (a) { this.aim = { x: Math.round(a[0]), y: Math.round(a[1]) }; const q = o.cast(this.aim); if (q && q.y < p.y - 80) { keys.add('Mouse'); this.side = dir; this.hang = this.n + 100; } }
    }
    // long falls: some glide down
    if (o.ground || o.hook || v.y < 0) this.glide = Math.random() < .7; else if (v.y > 5 && this.glide && !(hurry && goal.y > p.y + 200)) keys.add('Space');
    const m = { n: this.n, k: [...keys], p: [...keys].filter(k => !this.held.has(k)), r: [...this.held].filter(k => !keys.has(k)), a: [this.aim.x, this.aim.y] };
    this.held = keys; return m;
  }
};
