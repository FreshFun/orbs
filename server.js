// Authoritative server: runs the same orb physics as the client from client inputs.
const http = require('http'), fs = require('fs'), crypto = require('crypto');
const { Server } = require('socket.io'), Matter = require('matter-js');
const { RegExpMatcher, TextCensor, englishDataset, englishRecommendedTransformers, asteriskCensorStrategy } = require('obscenity');
const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });
const censor = new TextCensor().setStrategy(asteriskCensorStrategy());
// bad words become ****, including ones spelled out l i k e this
const clean = t => {
  const joined = t.replace(/\b\w(?:[ ._-]+\w\b){2,}/g, m => matcher.hasMatch(m.replace(/[ ._-]+/g, '')) ? '****' : m);
  return censor.applyTo(joined, matcher.getAllMatches(joined));
};
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
// the owner password lives only in the server's environment, never in the code
const OWNER = process.env.OWNER_KEY ? sha(process.env.OWNER_KEY.trim()) : null;
// the owner badge belongs to whoever holds this name
const OWNER_NAME = 'FreshFun';
const isOwner = prof => !!prof?.holder && prof.name === OWNER_NAME;
// usernames are unique: capitals, spaces, dashes and look-alike digits don't make a new name
const fold = n => String(n || '').toLowerCase().replace(/[013457]/g, d => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' })[d]).replace(/[^a-z0-9]/g, '');
const spare = () => `Orb${crypto.randomInt(10000, 100000)}`;
global.window = global; global.Phaser = { Physics: { Matter: { Matter } } };
['config', 'level', 'orb'].forEach(f => require(`./js/${f}.js`));

const PORT = process.env.PORT || 3000, FINISH = +process.env.FINISH || 0; // FINISH overrides every map, for testing
const PUBLIC = ['index.html', 'style.css', 'js/config.js', 'js/level.js', 'js/orb.js', 'js/fx.js', 'js/net.js', 'js/main.js', 'js/ui.js', 'img/emblem.webp', 'img/owner.png', 'img/diamond.png', ...OB.SKINS.flatMap(s => [s.img, s.icon].filter(Boolean))];
const server = http.createServer((q, res) => {
  const f = q.url.split('?')[0].slice(1) || 'index.html';
  if (!PUBLIC.includes(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('js') ? 'text/javascript' : f.endsWith('css') ? 'text/css' : f.endsWith('png') ? 'image/png' : f.endsWith('webp') ? 'image/webp' : 'text/html; charset=utf-8' });
  fs.createReadStream(`${__dirname}/${f}`).pipe(res);
});
const io = new Server(server, { maxHttpBufferSize: 4096 });

const DB = `${__dirname}/data.json`;
let db = {}; try { db = JSON.parse(fs.readFileSync(DB)); } catch {}
const save = () => fs.writeFileSync(DB, JSON.stringify(db));
const RANKS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master', 'Grandmaster', 'Apex'];
const rank = r => RANKS[Math.max(0, Math.min(7, Math.floor((r - 1000) / 150)))];

const played = t => t >= 3600 ? `${t / 3600 | 0}h ${t % 3600 / 60 | 0}m` : `${t / 60 | 0}m`;
function claim(id, raw) {
  const prof = db[id] || { r: 1000, w: 0, l: 0 };
  let name = String(raw || '').replace(/[^\w -]/g, '').trim().slice(0, 16);
  if (!fold(name)) name = prof.name || spare();
  if (/owner/i.test(name) || matcher.hasMatch(name)) return { error: 'Pick a different username' };
  const k = fold(name), mine = fold(OWNER_NAME), others = Object.keys(db).filter(o => o !== id).map(o => db[o]);
  const taken = { error: `"${name}" is taken. Pick another username.` };
  if (k.includes(mine) && !prof.holder) {
    // first pick wins; with OWNER_KEY set, only the /owner command can hand it out
    if (k !== mine || OWNER || others.some(x => x.holder)) return taken;
    prof.holder = true;
  } else if (name !== prof.name && others.some(x => fold(x.name) === k)) return taken;
  prof.name = k === mine ? OWNER_NAME : name;
  db[id] = prof; save();
  return { prof };
}
const players = new Set(), queue = new Map(), races = new Map();
// note each orb's visual effects so the other players in the room can replay them
const round = n => Math.round(n * 100) / 100;
const recorder = p => ({
  sound() {},
  burst: (...a) => p.ev.push(['burst', ...a.map(round)]),
  impact: (...a) => p.ev.push(['impact', ...a.map(round)]),
  boost: (at, x, y) => p.ev.push(['boost', ...[at.x, at.y, x, y].map(round)])
});
let raceNo = 0;

function makeSim(level = OB.level) {
  const engine = Matter.Engine.create(), add = b => (Matter.Composite.add(engine.world, b), b);
  const solids = level.solids.map(([x, y, w, h, deg = 0, slick]) => ({ slick, body: add(Matter.Bodies.rectangle(x, y, w, h, { isStatic: true, angle: deg * Math.PI / 180, friction: 0 })) }));
  return new OB.Orb({ matter: { add: { circle: (x, y, r, o) => add(Matter.Bodies.circle(x, y, r, o)) }, world: { step: d => Matter.Engine.update(engine, d) } } }, solids, level);
}
const list = a => Array.isArray(a) && a.length < 12;
const toInput = m => ({ down: c => m.k.includes(c), hit: c => m.p.includes(c), released: c => m.r.includes(c), aim: { x: +m.a[0] || 0, y: +m.a[1] || 0 } });

function enter(p, room) { p.room = room; p.s.join(room); p.orb = makeSim(room === 'global' ? OB.level : OB.tracks[races.get(room).map]); p.q.length = 0; p.ev = []; }
function leave(p) {
  queue.delete(p);
  const race = races.get(p.room);
  if (race) return finish(race, race.players.find(o => o !== p), false);
  if (p.room) p.s.leave(p.room);
  p.room = null;
}
function finish(race, winner, crossed) {
  if (!races.delete(race.id)) return;
  const loser = race.players.find(o => o !== winner), a = winner.prof, b = loser.prof;
  const delta = Math.round(32 * (1 - 1 / (1 + 10 ** ((b.r - a.r) / 400))));
  const time = race.go ? +((Date.now() - race.go) / 1000).toFixed(2) : 0;
  a.r += delta; b.r = Math.max(0, b.r - delta); a.w++; b.l++;
  if (crossed) a.best = Math.min(a.best || Infinity, time);
  for (const p of race.players) {
    const won = p === winner, me = p.prof;
    me.history = [{ vs: (won ? b : a).name, won, time }, ...(me.history || [])].slice(0, 10);
    p.s.emit('end', { won, time, forfeit: !crossed, delta: won ? delta : -delta, r: me.r, rank: rank(me.r) });
    p.s.leave(race.id); p.room = null;
  }
  save();
}
let lastMap = -1;
function start(a, b) {
  let map;
  do map = crypto.randomInt(OB.tracks.length); while (map === lastMap); // never the same map twice running
  lastMap = map;
  const race = { id: `race${++raceNo}`, players: [a, b], go: 0, map };
  races.set(race.id, race);
  for (const p of race.players) {
    queue.delete(p); if (p.room) p.s.leave(p.room);
    enter(p, race.id);
    const o = p === a ? b : a;
    p.s.emit('race', { vs: o.prof.name, rank: rank(o.prof.r), map });
  }
  setTimeout(() => { if (races.has(race.id)) { race.go = Date.now(); io.to(race.id).emit('go'); } }, OB.ROLL + 3000);
}

io.on('connection', s => {
  const p = { s, orb: makeSim(), q: [], credit: 0, room: null, prof: null, skin: OB.SKINS[0].id, n: 0, chat: 0, typed: 0, ev: [] };
  p.fx = recorder(p);
  players.add(p);
  io.emit('count', players.size);
  s.on('hello', (d, reply) => {
    if (typeof d?.token !== 'string' || d.token.length < 16) return;
    const { prof, error } = claim(sha(d.token), d.name);
    if (prof) {
      p.prof = prof;
      p.skin = (OB.SKINS.find(k => k.id === d.skin) || OB.SKINS[0]).id;
      s.emit('you', isOwner(prof));
    }
    if (typeof reply === 'function') reply({ name: prof?.name, error });
  });
  s.on('global', () => { if (p.prof) { leave(p); enter(p, 'global'); } });
  s.on('queue', () => { if (p.prof && !races.has(p.room)) { leave(p); queue.set(p, Date.now()); } });
  s.on('leave', () => leave(p));
  s.on('in', m => { if (p.room && m && list(m.k) && list(m.p) && list(m.r) && list(m.a) && p.q.length < 30) p.q.push(m); });
  s.on('chat', t => {
    if (p.room !== 'global' || typeof t !== 'string' || !t.trim() || Date.now() - p.chat < 600) return;
    p.chat = Date.now();
    const text = t.trim();
    if (text.startsWith('/')) { // commands are never shown to anyone, so a mistyped password doesn't leak
      const key = text.match(/^\/owner\s+(.+)$/i)?.[1];
      if (!key || !OWNER || sha(key) !== OWNER) return s.emit('notice', 'Unknown command or wrong password');
      // takes the name back if someone else got it first, or you switched browsers
      for (const x of Object.values(db)) if (x !== p.prof) { if (fold(x.name).includes(fold(OWNER_NAME))) x.name = spare(); delete x.holder; }
      p.prof.holder = true; p.prof.name = OWNER_NAME; save();
      s.emit('you', true); s.emit('named', OWNER_NAME); return s.emit('notice', `You are ${OWNER_NAME} now`);
    }
    io.to('global').emit('chat', { id: s.id, name: p.prof.name, owner: isOwner(p.prof), text: clean(text.slice(0, 120)) });
  });
  s.on('typing', on => {
    if (p.room !== 'global' || (on && Date.now() - p.typed < 500)) return;
    p.typed = on ? Date.now() : 0; s.to('global').emit('typing', { id: s.id, on: !!on });
  });
  s.on('board', () => {
    const me = p.prof, all = Object.values(db);
    const top = (has, value, show) => all.filter(has).sort((a, b) => value(b) - value(a)).slice(0, 10).map(x => [x.name, show(x), isOwner(x)]);
    s.emit('board', {
      ranked: top(x => x.w + x.l, x => x.r, x => `${rank(x.r)} ${x.r}`),
      time: top(x => x.t, x => x.t, x => played(x.t)),
      mine: me ? [`You: ${rank(me.r)} ${me.r}, ${me.w}W ${me.l}L, best ${me.best ?? '-'}s, played ${played(me.t || 0)}`,
        ...(me.history || []).slice(0, 5).map(h => `${h.won ? 'Won' : 'Lost'} vs ${h.vs} (${h.time}s)`)].join('\n') : ''
    });
  });
  s.on('disconnect', () => { leave(p); players.delete(p); io.emit('count', players.size); });
});

// time played: seconds spent in Global or a race, counted once per profile even with two tabs open
let ticks = 0;
setInterval(() => {
  for (const prof of new Set([...players].filter(p => p.room && p.prof).map(p => p.prof))) prof.t = (prof.t || 0) + 1;
  if (++ticks % 30 === 0) save();
}, 1000);

// matchmaking: closest ratings first; the allowed gap widens the longer you wait
setInterval(() => {
  const w = [...queue.keys()].sort((a, b) => a.prof.r - b.prof.r);
  for (let i = 0; i + 1 < w.length; i++) {
    const a = w[i], b = w[i + 1], waited = Date.now() - Math.min(queue.get(a), queue.get(b));
    if (a.prof !== b.prof && b.prof.r - a.prof.r <= 100 + waited / 20) { start(a, b); i++; }
  }
}, 1000);

let last = Date.now(), acc = 0, tick = 0;
setInterval(() => {
  const now = Date.now(); acc += Math.min(now - last, 200); last = now;
  for (; acc >= 1000 / 60; acc -= 1000 / 60) {
    for (const p of players) {
      p.credit = Math.min(10, p.credit + 1); // one input per tick on average, so no speed hacks
      const race = races.get(p.room);
      if (race && !race.go) { p.q.length = 0; continue; }
      while (p.room && p.credit >= 1 && p.q.length) {
        const m = p.q.shift(); p.credit--; p.n = m.n;
        p.orb.step(toInput(m), p.fx);
        if (race && p.orb.body.position.x > (FINISH || OB.tracks[race.map].finish)) finish(race, p, true);
      }
    }
    if (++tick % 3) continue;
    for (const p of players) {
      if (!p.room) continue;
      if (p.ev.length) { p.s.to(p.room).emit('fx', p.s.id, p.ev); p.ev = []; } // to() skips the sender
      const { position: q, velocity: v } = p.orb.body;
      p.s.volatile.emit('snap', {
        me: { n: p.n, x: q.x, y: q.y, vx: v.x, vy: v.y },
        others: [...players].filter(o => o !== p && o.room === p.room).map(o => [o.s.id, Math.round(o.orb.body.position.x), Math.round(o.orb.body.position.y), o.skin, o.prof.name, o.orb.hook?.x, o.orb.hook?.y, round(o.orb.body.velocity.x), round(o.orb.body.velocity.y), round(o.orb.angle), isOwner(o.prof)])
      });
    }
  }
}, 8);
server.listen(PORT, () => console.log(`ORBBOUND on http://localhost:${PORT}`));
