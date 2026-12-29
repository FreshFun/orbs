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
// Telling someone to kill themselves is never sent at all, also with spaces, stretched letters or numbers in it. Whole words
// only, so "skyscraper" and "kill us" are fine. Every repeat here ends at a different letter, so long messages stay fast.
const KYS = /(?<![a-z])k+[^a-z]*y+[^a-z]*[s5$]+(?![a-z])/;
const KILL = /(?<![a-z])k+[^a-z]*[il](?:[il]|[^a-z])*(?:y|u+[^a-z]*r)(?:[yourah]|[^a-z])*s+[^a-z]*(?:e+[^a-z]*)?l+[^a-z]*[fv]+(?!ish)/;
const cruel = t => {
  const low = String(t || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(), read = low.replace(/[01!|345$@7]/g, d => ({ 0: 'o', 1: 'i', '!': 'i', '|': 'i', 3: 'e', 4: 'a', 5: 's', $: 's', '@': 'a', 7: 't' })[d]);
  return KYS.test(low) || KILL.test(low) || KILL.test(read);
};
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
// the owner password lives only in the server's environment, never in the code
const OWNER = process.env.OWNER_KEY ? sha(process.env.OWNER_KEY.trim()) : null;
// the owner badge belongs to whoever holds this name
const OWNER_NAME = 'FreshFun';
const isOwner = prof => !!prof?.holder && prof.name === OWNER_NAME;
// Admin names only open with their password, which is set in the server's environment (never in the code). Until it is set,
// nobody can have the name. flag: what marks the player who gave the right password.
const ADMINS = [['Jacob', 'co', process.env.JACOB_KEY]].map(([name, flag, key]) => ({ name, flag, key: key?.trim() ? sha(key.trim()) : null }));
const role = prof => isOwner(prof) || (!!prof?.co && prof.name === 'Jacob' && 'co'); // true = owner, 'co' = co-owner, false = everyone else
const isMod = prof => isOwner(prof) || ADMINS.some(a => prof?.[a.flag] && prof.name === a.name); // who has the mod menu
let tries = []; // when wrong passwords were typed: at most 10 a minute, so nobody can guess their way in
// usernames are unique: capitals, spaces, dashes and look-alike digits don't make a new name
const fold = n => String(n || '').toLowerCase().replace(/[013457]/g, d => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' })[d]).replace(/[^a-z0-9]/g, '');
const spare = () => `Orb${crypto.randomInt(10000, 100000)}`;
global.window = global; global.Phaser = { Physics: { Matter: { Matter } } };
['config', 'level', 'orb', 'chess', 'bots'].forEach(f => require(`./js/${f}.js`));

const PORT = process.env.PORT || 3000, FINISH = +process.env.FINISH || 0; // FINISH overrides every map, for testing
const PUBLIC = ['index.html', 'style.css', 'js/config.js', 'js/level.js', 'js/orb.js', 'js/fx.js', 'js/music.js', 'js/net.js', 'js/trials.js', 'js/watch.js', 'js/tutorial.js', 'js/chess.js', 'js/table.js', 'js/tag.js', 'js/help.js', 'js/mod.js', 'js/main.js', 'js/ui.js', 'img/emblem.webp', 'img/owner.png', 'img/diamond.png', 'img/coowner.png', 'img/gun.png', 'audio/global.mp3', 'audio/pistol.mp3', ...OB.SKINS.flatMap(s => [s.img, s.icon, s.top].filter(Boolean))];
const server = http.createServer((q, res) => {
  const f = q.url.split('?')[0].slice(1) || 'index.html';
  if (!PUBLIC.includes(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('js') ? 'text/javascript' : f.endsWith('css') ? 'text/css' : f.endsWith('png') ? 'image/png' : f.endsWith('webp') ? 'image/webp' : f.endsWith('mp3') ? 'audio/mpeg' : 'text/html; charset=utf-8' });
  fs.createReadStream(`${__dirname}/${f}`).pipe(res);
});
const io = new Server(server, { maxHttpBufferSize: 4096 });

// Everyone's progress lives in `db` while the server runs. It is kept safe in one of two places:
// - an Upstash Redis database, when its two keys are set in the server's environment (needed on hosts that wipe files)
// - otherwise data.json, next to this file
const envKey = n => (process.env[n] || '').trim().replace(/^["']|["']$/g, '');
const DB_URL = envKey('UPSTASH_REDIS_REST_URL'), DB_TOKEN = envKey('UPSTASH_REDIS_REST_TOKEN'), ONLINE = !!(DB_URL || DB_TOKEN);
const DB = `${__dirname}/data.json`, TABLE = 'orbbound:players', born = Date.now();
let db = {}, stopping = false;
// Recorded time trial runs (ghosts), as text. They are big, so they're kept apart from the progress and only fetched
// from the online database when someone wants to race them. Key: map name:player.
const GHOSTS = `${__dirname}/ghosts.json`, GHOST_TABLE = 'orbbound:ghosts', ghosts = new Map(), unsaved = new Set();
const readFile = () => { try { for (const [k, run] of Object.entries(JSON.parse(fs.readFileSync(GHOSTS)))) ghosts.set(k, run); } catch {} try { db = JSON.parse(fs.readFileSync(DB)); } catch (e) { if (e.code !== 'ENOENT') fs.renameSync(DB, `${DB}.damaged`); } }; // keep a damaged file so it can be rescued
// write a copy, then swap it in, so a crash halfway can't wipe everyone's progress
const writeFile = () => {
  fs.writeFileSync(`${DB}.tmp`, JSON.stringify(db)); fs.renameSync(`${DB}.tmp`, DB);
  if (unsaved.size) { fs.writeFileSync(GHOSTS, JSON.stringify(Object.fromEntries(ghosts))); unsaved.clear(); }
};

const redis = async (...command) => {
  const res = await fetch(DB_URL, { method: 'POST', headers: { Authorization: `Bearer ${DB_TOKEN}` }, body: JSON.stringify(command), signal: AbortSignal.timeout(10000) });
  const { result, error } = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (error || !res.ok) throw Object.assign(new Error(error || `HTTP ${res.status}`), { refused: res.status >= 400 && res.status < 500 && res.status !== 429 });
  return result;
};
const stored = new Map(); // what the database holds for each player, so only players who changed are sent
const push = async () => {
  const rows = Object.keys(db).map(id => [id, JSON.stringify(db[id])]).filter(([id, text]) => stored.get(id) !== text);
  for (let i = 0; i < rows.length; i += 100) {
    const part = rows.slice(i, i + 100);
    await redis('HSET', TABLE, ...part.flat());
    for (const [id, text] of part) stored.set(id, text);
  }
  for (const k of [...unsaved]) { const run = ghosts.get(k); await redis('HSET', GHOST_TABLE, k, run); if (ghosts.get(k) === run) unsaved.delete(k); }
};
const findGhosts = async keys => {
  const missing = keys.filter(k => !ghosts.has(k));
  if (ONLINE && missing.length) try {
    for (const k of ghosts.keys()) { if (ghosts.size < 1000) break; if (!unsaved.has(k) && !keys.includes(k)) ghosts.delete(k); } // don't fill up the memory
    const got = await redis('HMGET', GHOST_TABLE, ...missing);
    missing.forEach((k, i) => { if (got?.[i] && !ghosts.has(k)) ghosts.set(k, got[i]); });
  } catch (e) { console.error('Could not fetch ghosts:', e.message); }
  return keys.map(k => ghosts.get(k) || null);
};
// take in players that another copy of the server saved, leaving alone anyone who has unsaved changes here
const pull = async () => {
  const got = await redis('HGETALL', TABLE) || [], rows = Array.isArray(got) ? got.flatMap((id, i) => i % 2 ? [] : [[id, got[i + 1]]]) : Object.entries(got);
  for (const [id, text] of rows) {
    if (stored.get(id) === text || (db[id] && JSON.stringify(db[id]) !== stored.get(id))) continue;
    const prof = db[id] ||= {};
    for (const k of Object.keys(prof)) delete prof[k];
    Object.assign(prof, JSON.parse(text)); stored.set(id, text);
  }
  return rows.length;
};
// one save at a time; if one fails, the next one (30 s later at most) sends the same changes again
let saving = Promise.resolve(true), waiting = false;
const save = () => {
  if (!ONLINE) return writeFile();
  if (!waiting) {
    waiting = true;
    saving = saving.then(() => { waiting = false; return push(); }).then(() => true, e => { console.error('Could not save to the database, will try again:', e.message); return false; });
  }
  return saving;
};
// During an update the old and new server overlap for a minute or two, and the old one saves last.
// So for the first 10 minutes, look for newer progress when someone arrives. null = nothing to wait for.
let pulling = null;
const catchUp = () => !ONLINE || Date.now() - born > 600000 ? null : pulling ||= pull().catch(e => console.error('Could not check the database:', e.message)).finally(() => { pulling = null; });
const pause = ms => new Promise(done => setTimeout(done, ms));
const load = async () => {
  if (!ONLINE) { readFile(); return console.log('Saving progress to data.json'); }
  if (!DB_URL.startsWith('https://') || !DB_TOKEN) { console.error('Set both UPSTASH_REDIS_REST_URL (starts with https://) and UPSTASH_REDIS_REST_TOKEN'); return process.exit(1); }
  // never open the game without the saved progress: names would look free and people would start from zero
  for (;;) try {
    await redis('SET', 'orbbound:started', new Date().toISOString()); // fails here, not mid-game, if the key is read-only
    if (!await pull()) { readFile(); if (!await save()) throw new Error('first save failed'); } // new database: bring data.json along
    return console.log(`Saving progress to the online database (${Object.keys(db).length} players)`);
  } catch (e) {
    console.error('Could not open the database:', e.message);
    if (e.refused) return process.exit(1); // wrong key: waiting won't fix it
    await pause(5000);
  }
};
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => {
  if (stopping) return; stopping = true;
  if (ONLINE) for (let i = 0; i < 5 && !await save(); i++) await pause(2000); else save();
  process.exit();
});
const rank = r => OB.RANKS[OB.rankOf(r)].name;
// what a player has done so far; decides which orbs are unlocked
const dayNow = (tz = 0) => Math.floor((Date.now() - tz * 60000) / 86400000); // tz: minutes behind UTC, so days change at the player's midnight
const stats = prof => {
  const run = map => prof?.tt?.[map]?.[0], me = { owner: role(prof), mod: isMod(prof), t: prof?.t || 0, w: prof?.w || 0, hooks: prof?.hooks || 0, jumps: prof?.jumps || 0, words: prof?.words || 0, discord: prof?.discord || 0, streak: prof?.streak || 0, days: dayNow() - (prof?.day || 0) > 2 ? 0 : prof?.days || 0, secret: prof?.secret || 0, air: prof?.air || 0, sky: run('Skyline') < OB.SKY ? 1 : 0, sky10: run('Skyline') <= OB.SKY_TOP ? 1 : 0, weave: run('The Weave') < OB.WEAVE ? 1 : 0, tower: run('Tower Climb') < OB.TOWER ? 1 : 0, chess: prof?.chess || 0, got: prof?.got || [], lost: prof?.lost || [], r: prof?.r ?? 1000, peak: Math.max(prof?.peak || 0, prof?.r ?? 1000) };
  me.orbs = OB.SKINS.filter(k => k.need && k.need.stat !== 'orbs' && OB.unlocked(k, me)).length; // earned orbs, for the one that needs a collection
  return me;
};
const DEFAULT = OB.SKINS[0].id;
const allowed = (id, me) => { const k = OB.SKINS.find(k => k.id === id); return k && OB.unlocked(k, me) ? k.id : DEFAULT; };
const openSkins = me => OB.SKINS.filter(k => OB.unlocked(k, me)).map(k => k.id);

const played = t => t >= 3600 ? `${t / 3600 | 0}h ${t % 3600 / 60 | 0}m` : `${t / 60 | 0}m`;
const BANNED = 'You are banned from playing online.';
function claim(id, raw, pass) {
  const prof = db[id] || { r: 1000, w: 0, l: 0 };
  if (prof.ban) return { error: BANNED };
  let name = String(raw || '').replace(/[^\w -]/g, '').trim().slice(0, 16);
  if (!fold(name)) name = prof.name || spare();
  if (/owner/i.test(name) || matcher.hasMatch(name) || cruel(name)) return { error: 'Pick a different username' };
  const k = fold(name), mine = fold(OWNER_NAME), others = Object.keys(db).filter(o => o !== id).map(o => db[o]);
  const taken = { error: `"${name}" is taken. Pick another username.` }, admin = ADMINS.find(a => fold(a.name) === k);
  if (k.includes(mine) && !prof.holder) {
    // first pick wins; with OWNER_KEY set, only the /owner command can hand it out
    if (k !== mine || OWNER || others.some(x => x.holder)) return taken;
    prof.holder = true;
  } else if (admin && !prof[admin.flag]) {
    if (!admin.key) return taken;
    const ask = error => ({ error, locked: true });
    if (typeof pass !== 'string' || !pass) return ask(`The name ${admin.name} needs a password.`);
    tries = tries.filter(t => Date.now() - t < 60000); if (tries.length >= 10) return ask('Too many tries. Wait a minute.');
    if (sha(pass.trim()) !== admin.key) { tries.push(Date.now()); return ask('Wrong password.'); }
    for (const x of others) if (x[admin.flag] || fold(x.name) === k) { // someone had it already, or they are on another device now
      delete x[admin.flag]; if (fold(x.name) !== k) continue; x.name = spare();
      for (const o of players) if (o.prof === x) { o.s.emit('you', stats(x)); o.s.emit('named', x.name); }
    }
    prof[admin.flag] = true;
  } else if (name !== prof.name && others.some(x => fold(x.name) === k)) return taken;
  prof.name = k === mine ? OWNER_NAME : admin ? admin.name : name;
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
// /players: everyone online, grouped by what they are doing. The tutorial runs in the player's own browser, so it looks like the menu from here
const doing = p => {
  const race = races.get(p.room);
  return p.seat >= 0 ? 'Global, at the chess table' : tag.game?.list.has(p) ? 'Global, playing tag' : p.room === 'global' ? 'Global' : race ? `Online Race, ${OB.tracks[race.map].name}` : p.trial ? `Time trials, ${OB.tracks[p.trial.map].name}` : queue.has(p) ? 'Looking for a race' : 'Menu or tutorial';
};
const whoIsOn = () => {
  const places = new Map();
  for (const p of players) { const at = doing(p); places.set(at, [...(places.get(at) || []), (p.prof || p.known)?.name || 'new player']); }
  if (bots.size) places.set('Bots in Global', [...bots].map(b => b.prof.name));
  return [`${players.size} online`, ...[...places].sort(([a], [b]) => a.localeCompare(b)).map(([at, names]) => `${at} (${names.length}): ${names.sort((a, b) => a.localeCompare(b)).join(', ')}`)];
};
const list = a => Array.isArray(a) && a.length < 12;

function enter(p, room) { p.room = room; p.s.join(room); p.orb = makeSim(room === 'global' ? OB.level : OB.tracks[(p.trial || races.get(room)).map]); if (room === 'global') p.orb.resize(p.size); p.q.length = 0; p.ev = []; }
function leave(p) {
  p.trial = null; stand(p); quitTag(p);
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
  a.r += delta; b.r = Math.max(0, b.r - delta); a.w++; b.l++; a.streak = (a.streak || 0) + 1; b.streak = 0;
  a.peak = Math.max(a.peak || 0, a.r); // a rank reached once keeps its orb unlocked
  if (crossed) a.best = Math.min(a.best || Infinity, time);
  for (const p of race.players) {
    const won = p === winner, me = p.prof;
    me.history = [{ vs: (won ? b : a).name, won, time }, ...(me.history || [])].slice(0, 10);
    p.s.emit('end', { won, time, forfeit: !crossed, delta: won ? delta : -delta, r: me.r, rank: rank(me.r) });
    p.s.leave(race.id); p.room = null;
  }
  save();
}
// The chess table in Global: two seats, and a game starts when both are taken. The rules are in js/chess.js.
const C = OB.chess, CHESS_TIME = 600000, FIRST = 60000; // 10 minutes each; whoever doesn't make their first move within a minute loses the seat
const table = { seats: [null, null], game: null }; // game: { s: position, white: which seat plays white, clock, at, count, last, seen, over, again }
const mover = g => g.s.turn === 'w' ? g.white : 1 - g.white; // the seat whose turn it is
const spent = g => g.over ? 0 : Date.now() - g.at;
const tableView = () => {
  const g = table.game, clock = g && g.clock.map((ms, i) => Math.max(0, ms - (i === mover(g) ? spent(g) : 0)));
  return { seats: table.seats.map(p => p && { id: p.s.id, name: p.prof.name, owner: role(p.prof) }), game: g && { at: C.write(g.s), white: g.white, clock, last: g.last, over: g.over, again: g.again } };
};
const showTable = () => io.to('global').emit('chess', tableView());
const newGame = white => { table.game = { s: C.parse(C.START), white, clock: [CHESS_TIME, CHESS_TIME], at: Date.now(), count: 0, last: null, seen: {}, over: null, again: [false, false] }; };
// winner: a seat, or null for a draw. A win counts for the Chroma orb by checkmate, or once both have made 5 moves, so nobody can
// collect wins by having a friend sit down and leave
const endGame = (winner, why) => {
  const g = table.game, won = table.seats[winner]?.prof;
  if (won && won !== table.seats[1 - winner].prof && (why === 'checkmate' || g.count >= 10)) won.chess = (won.chess || 0) + 1;
  g.clock[mover(g)] = Math.max(0, g.clock[mover(g)] - spent(g)); g.over = { winner, why, name: winner === null ? null : table.seats[winner].prof.name }; g.at = Date.now();
};
function sit(p, i) {
  const at = OB.level.chess.seats[i], b = p.orb.body.position;
  if (p.room !== 'global' || p.seat >= 0 || table.seats[i] || tag.game?.list.has(p) || Math.hypot(b.x - at.x, b.y - at.y) > 160) return;
  quitTag(p); table.seats[i] = p; p.seat = i; p.orb.sit(at);
  if (table.seats[1 - i]) newGame(0); else table.game = null;
  showTable();
}
function stand(p) {
  if (!(p.seat >= 0)) return;
  const i = p.seat, g = table.game;
  if (g && !g.over) endGame(1 - i, 'left');
  table.seats[i] = null; p.seat = -1; p.orb.seat = null; showTable();
}
function chessMove(p, m) {
  const g = table.game;
  if (!(p.seat >= 0) || !g || g.over || mover(g) !== p.seat || !Array.isArray(m)) return;
  const move = C.moves(g.s, m[0]).find(q => q[0] === m[0] && q[1] === m[1] && q[2] === (m[2] || undefined));
  if (!move || g.clock[p.seat] <= spent(g)) return;
  g.clock[p.seat] -= spent(g); g.at = Date.now(); g.s = C.play(g.s, move); g.last = move.slice(0, 2); g.count++;
  const key = C.write(g.s).split(' ').slice(0, 4).join(' '); g.seen[key] = (g.seen[key] || 0) + 1;
  const why = C.ending(g.s, g.seen[key]); if (why) endGame(why === 'checkmate' ? p.seat : null, why);
}
setInterval(() => {
  const g = table.game; if (!g) return;
  if (!g.over) {
    const i = mover(g);
    if (g.count < 2 && spent(g) > FIRST) { const p = table.seats[i]; endGame(1 - i, 'away'); p.s.emit('notice', 'You left the chess table because you took too long to make your first move.'); stand(p); }
    else if (spent(g) >= g.clock[i]) { endGame(1 - i, 'time'); showTable(); }
  } else if (Date.now() - g.at > FIRST && table.seats[0] && table.seats[1]) for (const p of [...table.seats]) if (!g.again[p.seat]) stand(p); // game over: make room for the next players
}, 500);

// Tag in Global. Only people who joined at the Tag pad play; everyone else just hangs out and can't be tagged.
// Two or more in line start a countdown. Whoever was IT for the least time when the round ends wins.
const TAG = { WAIT: 10000, LENGTH: 120000, HEAD: 3000, SAFE: 2000, READY: 600, TOUCH: 50, AWAY: 12000 }; // ms, and how close (between the middles of the balls) counts as a tag
const tag = { line: [], go: 0, game: null, last: null, called: 0, always: null }; // always: a mod who stays IT whatever happens, line: who plays next, go: when the round starts, game: { list: player -> ms spent as IT, it, since, ready, safe, safeTo, end }
const who = p => [p.s.id, p.prof.name, role(p.prof)];
const itFor = (g, p) => g.list.get(p) + (p === g.it ? Math.max(0, Math.min(Date.now(), g.end) - g.since) : 0);
const tagView = () => {
  const g = tag.game, now = Date.now();
  return { line: tag.line.map(who), start: tag.go ? Math.max(0, tag.go - now) : null, game: g && { list: [...g.list.keys()].map(p => [...who(p), itFor(g, p)]), it: g.it.s.id, left: Math.max(0, g.end - now) } };
};
const showTag = () => io.to('global').emit('tag', tagView());
const lineUp = () => { tag.go = tag.line.length < 2 || tag.game ? 0 : tag.go || Date.now() + TAG.WAIT; };
function makeIt(p, wait, safe) {
  const g = tag.game, now = Date.now();
  if (g.it && g.list.has(g.it)) { g.list.set(g.it, itFor(g, g.it)); g.it.orb.fast = false; }
  Object.assign(g, { it: p, since: now + wait, ready: now + wait, safe, safeTo: now + TAG.SAFE }); p.orb.fast = true; p.active = now;
}
function joinTag(p, again, anywhere) {
  const at = p.orb.body.position, pad = OB.level.tag, all = [...tag.line, ...(tag.game?.list.keys() || [])];
  if (p.room !== 'global' || p.seat >= 0 || all.some(o => o === p || o.prof === p.prof)) return;
  if (!anywhere && !(again && tag.last?.list.has(p) && Date.now() - tag.last.at < 30000) && Math.hypot(at.x - pad.x, at.y - pad.y) > 200) return;
  tag.line.push(p); lineUp(); showTag();
  if (isOwner(p.prof)) for (const b of bots) b.coming = true; // when the owner plays, all the bots come along
  if (tag.line.length === 1 && !tag.game && !p.bot && Date.now() - tag.called > 30000) { tag.called = Date.now(); io.to('global').emit('notice', `${p.prof.name} wants to play tag! Join at the Tag pad in the plaza.`); }
}
function quitTag(p) {
  const g = tag.game, i = tag.line.indexOf(p);
  if (i >= 0) { tag.line.splice(i, 1); lineUp(); }
  else if (g?.list.has(p)) {
    g.list.delete(p); p.orb.fast = false;
    if (g.list.size < 2) return endTag(false);
    if (g.it === p) makeIt([...g.list.keys()][crypto.randomInt(g.list.size)], TAG.HEAD, null);
  } else return;
  showTag();
}
function startTag() {
  tag.game = { list: new Map(tag.line.map(p => [p, 0])), it: null, end: Date.now() + TAG.HEAD + TAG.LENGTH }; tag.line = []; tag.go = 0;
  for (const p of tag.game.list.keys()) p.trail = [];
  makeIt(tag.game.list.has(tag.always) ? tag.always : [...tag.game.list.keys()][crypto.randomInt(tag.game.list.size)], TAG.HEAD, null); showTag();
}
function endTag(full) { // full: false when the others left before the time was up, so nobody wins
  const g = tag.game, list = [...g.list.keys()].map(p => [p, itFor(g, p)]).sort((a, b) => a[1] - b[1]), best = list.filter(([, ms]) => ms === list[0][1]);
  g.it.orb.fast = false; tag.game = null; tag.last = { list: new Set(g.list.keys()), at: Date.now() };
  for (const [p] of list) p.s.emit('tagover', { full, list: list.map(([o, ms]) => [...who(o), ms]), win: full ? best.map(([o]) => o.s.id) : [] });
  const names = best.sort(([a], [b]) => !!a.bot - !!b.bot).map(([o]) => o.prof.name), more = names.length - 3; // people first; with a crowd, not everyone
  if (full) io.to('global').emit('notice', `${more > 0 ? `${names.slice(0, 3).join(', ')} and ${more} other${more > 1 ? 's' : ''}` : names.join(' and ')} won tag!`);
  lineUp(); showTag();
}
// after each step of a player in the round: did IT touch someone? Everyone is also checked where they were a moment ago, because the
// one chasing sees them a little late
function touched(p) {
  const g = tag.game; if (!g?.list.has(p)) return;
  const { x, y } = p.orb.body.position, now = Date.now(); p.trail.push({ x, y }); if (p.trail.length > 4) p.trail.shift();
  if (now < g.ready) return;
  const at = g.it.orb.body.position, hit = o => o !== g.it && !(o === g.safe && now < g.safeTo) && !(now < o.freeTo) && o.trail.some(q => Math.hypot(q.x - at.x, q.y - at.y) < TAG.TOUCH - 2 * OB.R + g.it.orb.r + o.orb.r);
  const got = p === g.it ? [...g.list.keys()].find(hit) : hit(p) && p;
  if (got && g.it === tag.always) { got.freeTo = now + TAG.SAFE; io.to('global').emit('tagged', g.it.s.id, got.s.id); } // they stay IT
  else if (got) { makeIt(got, TAG.READY, g.it); showTag(); }
}
setInterval(() => {
  const g = tag.game, now = Date.now();
  if (tag.go && now >= tag.go) return startTag();
  if (g && now >= g.end) return endTag(true);
  if (g && now - g.it.active > TAG.AWAY) { const p = g.it; quitTag(p); p.s.emit('notice', 'You left tag because you stopped moving while you were IT.'); }
}, 100);

// Bots: the owner types /bots in Global to call 20 of them, and again to send them away. They act by themselves (js/bots.js)
// and look like players to the rest of this file, except that messages to them go nowhere. Nothing about them is saved, and they
// aren't counted as people online.
const bots = new Set(), nobody = { emit() {} };
let walls = null; // the map they all share
function callBots() {
  walls ||= OB.liteSolids(OB.level);
  const used = new Set(Object.values(db).map(x => fold(x.name))), names = OB.BOT_NAMES.filter(n => !used.has(fold(n))).sort(() => Math.random() - .5), looks = OB.SKINS.filter(k => !k.only).map(k => k.id).sort(() => Math.random() - .5);
  for (let i = 0; i < 20; i++) {
    const b = { bot: true, s: { id: `bot${i}`, emit() {}, join() {}, leave() {}, to: () => nobody }, prof: { name: names[i] || spare(), r: 1000 }, skin: looks[i % looks.length], room: 'global', orb: OB.liteOrb(OB.level, walls), seat: -1, size: 1, trail: [], ev: [], active: 0, coming: false };
    b.fx = recorder(b); b.orb.reset({ x: OB.level.spawn.x + (i - 9.5) * 70, y: OB.level.spawn.y - 120 * Math.random() }); b.mind = new OB.Brain(b.orb); bots.add(b);
  }
}
function sendBotsAway() { for (const b of [...bots]) { bots.delete(b); quitTag(b); } }
// where a bot should be heading: the pad, away from IT, or after someone. Looked up a few times a second, so they react like people
function aimBot(b, now) {
  const g = tag.game, at = b.orb.body.position, pad = OB.level.tag, far = o => Math.hypot(o.orb.body.position.x - at.x, o.orb.body.position.y - at.y);
  if (b.coming || tag.line.includes(b)) return { to: { x: pad.x + (b.spot ??= Math.random() * 260 - 130) }, calm: true };
  if (!g?.list.has(b)) return {};
  if (g.it !== b) return { from: g.it.orb.body.position };
  if (now < g.ready) return {};
  const near = [...g.list.keys()].filter(o => o !== b && !(o === g.safe && now < g.safeTo)).sort((x, y) => far(x) - far(y))[0];
  return near ? { to: near.orb.body.position } : {};
}
function moveBots(now) {
  if (![...players].some(p => p.room === 'global')) return; // nobody to see them
  for (const b of bots) {
    if (b.coming) {
      if (tag.line.includes(b) || tag.game?.list.has(b)) b.coming = false;
      else if (Math.hypot(b.orb.body.position.x - OB.level.tag.x, b.orb.body.position.y - OB.level.tag.y) < 190 || (tag.go && tag.go - now < 900)) joinTag(b, false, true); // the last ones make it just in time
    }
    if (b.mind.n % 12 === 0 || !b.aim) b.aim = aimBot(b, now);
    b.active = now; b.orb.step(OB.toInput(b.mind.think(b.aim)), b.fx); touched(b);
    if (b.ev.length && tick % 3 === 0) { io.to('global').emit('fx', b.s.id, b.ev); b.ev = []; }
  }
}
// bots never play tag by themselves: once the last person leaves, so do they
setInterval(() => {
  if (tag.line.length && tag.line.every(p => p.bot)) { tag.line = []; lineUp(); showTag(); }
  if (tag.game && [...tag.game.list.keys()].every(p => p.bot)) endTag(false);
  if (!tag.line.some(p => isOwner(p.prof))) for (const b of bots) b.coming = false;
}, 250);

// The mod menu (js/mod.js) for the owner and the admin names. Each action gets the mod (p) and what they asked for (d), and
// answers with a short note. Every one is checked here, so changing the page can't give anyone these powers.
const everyone = () => [...players, ...bots], nameOf = t => (t.prof || t.known)?.name;
const SIZES = [.5, 1, 1.5, 2, 3];
const find = d => everyone().find(o => o.s.id === d.id && nameOf(o)), GONE = 'They already left.';
const tell = (prof, before) => { // send a player their new progress, with a pop-up for each new orb
  const me = stats(prof), open = openSkins(me), fresh = before ? open.filter(id => !before.includes(id)) : [];
  for (const o of players) if ((o.prof || o.known) === prof) { if (o.prof) o.open = open; o.s.emit('you', me); if (fresh.length) o.s.emit('unlock', fresh); }
};
const MOD = {
  tp(p, d) {
    const t = find(d); if (!t) return GONE;
    if (t === p) return ''; if (p.room !== 'global' || t.room !== 'global') return `${nameOf(t)} is not in Global.`;
    stand(p); const { x, y } = t.orb.body.position; p.orb.reset({ x, y: y - Math.max(0, p.orb.r - t.orb.r) }); p.trail = []; return `You are at ${nameOf(t)}.`;
  },
  hide(p, d) { p.hidden = d.on === true; return p.hidden ? 'Nobody can see your ball now.' : 'Everyone can see you again.'; },
  size(p, d) {
    const t = find(d); if (!t) return GONE; if (!SIZES.includes(d.size)) return '';
    t.size = d.size; if (t.room === 'global') t.orb.resize(d.size); return `${t === p ? 'You are' : `${nameOf(t)} is`} ${d.size === 1 ? 'normal size' : `${d.size}x size`} now.`;
  },
  orb(p, d) {
    const t = find(d), k = OB.SKINS.find(k => k.id === d.orb && !k.admin && !k.only); if (!t) return GONE; if (!k || t.bot) return '';
    const prof = t.prof || t.known, before = openSkins(stats(prof)); if (before.includes(k.id)) return `${prof.name} already has ${k.name}.`;
    if (prof.lost) prof.lost = prof.lost.filter(id => id !== k.id); (prof.got ||= []).push(k.id); save(); tell(prof, before); return `${prof.name} has ${k.name} now.`;
  },
  // take an orb away. It stays locked, even if they earned it, until a mod gives it back. Mods always have every orb
  take(p, d) {
    const t = find(d), k = OB.SKINS.find(k => k.id === d.orb && k.need); if (!t) return GONE; if (!k || t.bot) return '';
    const prof = t.prof || t.known; if (role(prof)) return `${prof.name} always has every orb.`; if (!openSkins(stats(prof)).includes(k.id)) return `${prof.name} doesn't have ${k.name}.`;
    prof.got = (prof.got || []).filter(id => id !== k.id); (prof.lost ||= []).push(k.id); if (prof.skin === k.id) prof.skin = DEFAULT; save(); tell(prof);
    for (const o of players) if ((o.prof || o.known) === prof) { if (o.skin === k.id) o.skin = DEFAULT; o.s.emit('took', k.id); }
    return `You took ${k.name} from ${prof.name}.`;
  },
  // stay IT, in this round of tag and every one after it
  always(p, d) {
    if (d.on !== true) { if (tag.always === p) tag.always = null; return 'You can lose IT again.'; }
    tag.always = p; const g = tag.game; if (g?.list.has(p) && g.it !== p) { makeIt(p, TAG.READY, null); showTag(); }
    return g?.list.has(p) ? 'You are always IT now.' : "You'll be IT in every round of tag you join.";
  },
  it(p, d) {
    const t = find(d), g = tag.game; if (!t) return GONE; if (!g?.list.has(t)) return `${nameOf(t)} is not in a round of tag.`;
    if (tag.always && tag.always !== t) tag.always = null; if (g.it !== t) { makeIt(t, TAG.READY, null); showTag(); } return `${nameOf(t)} is IT.`;
  },
  // A ban belongs to the player's browser. Only the owner can ban other mods, and nobody can ban the owner
  ban(p, d) {
    const t = find(d); if (!t) return GONE; if (t.bot) return '';
    const prof = t.prof || t.known; if (prof === p.prof) return "You can't ban yourself."; if (isOwner(prof) || (isMod(prof) && !isOwner(p.prof))) return `You can't ban ${prof.name}.`;
    prof.ban = { by: p.prof.name, at: Date.now() }; save();
    for (const o of [...players]) if ((o.prof || o.known) === prof) { leave(o); if (tag.always === o) tag.always = null; o.hidden = false; o.known = prof; o.prof = null; o.s.emit('banned', BANNED); }
    return `${prof.name} is banned.`;
  },
  unban(p, d) { const x = Object.values(db).find(x => x.ban && x.name === d.name); if (!x) return ''; delete x.ban; save(); return `${x.name} can play again.`; }
};
const modView = p => ({
  me: { id: p.s.id, hidden: p.hidden, always: tag.always === p }, round: !!tag.game,
  people: everyone().filter(o => nameOf(o)).map(o => { const prof = o.prof || o.known; return { id: o.s.id, name: prof.name, role: role(prof), at: o.bot ? 'Bot' : doing(o), here: o.room === 'global', tag: !!tag.game?.list.has(o), it: tag.game?.it === o, size: o.size, bot: !!o.bot, orbs: o.bot ? [] : openSkins(stats(prof)), safe: !!o.bot || isOwner(prof) || prof === p.prof || (isMod(prof) && !isOwner(p.prof)) }; }),
  banned: Object.values(db).filter(x => x.ban).map(x => ({ name: x.name, by: x.ban.by }))
});

// Time trials: a player alone on a race map. The clock counts the steps of their own controls, starting with the first.
const REC = 4, LONGEST = 18000; // a ghost holds the position every 4 steps; runs over 5 minutes are not kept
const newRun = (map, id) => ({ map, id, n: 0, at: 0, path: [], x: 0, y: 0, hooks: [], hook: null, drifts: [], drift: 0, events: [], keys: [], held: 0, heldAt: 0, done: false });
const worn = (x, key) => x.skin || x.tt[key][1]; // the orb a player has on now, the same on every map (older saves only know the one from the run)
const times = key => Object.entries(db).filter(([, x]) => x.name && !x.ban && x.tt?.[key]).sort(([, a], [, b]) => a.tt[key][0] - b.tt[key][0]);
const record = (T, at) => { const x = Math.round(at.x), y = Math.round(at.y); T.path.push(x - T.x, y - T.y); T.x = x; T.y = y; }; // each entry is the change since the one before
// what else a run shows, each with the step it happened on. hooks: [from, x, y, to, ...], drifts: [from, to, ...],
// events: hard landings [step, 0, x, y, nx, ny, speed] and boosts [step, 1, x, y, dx, dy]
const extras = (T, orb, events, over) => {
  const h = orb.hook;
  if (T.hook && (over || !h || h.t === 1)) { T.hooks.push(...T.hook, T.n); T.hook = null; }
  if (h?.t === 1 && !over) T.hook = [T.n, Math.round(h.x), Math.round(h.y)];
  if (T.drift && (over || !orb.drifting)) { T.drifts.push(T.drift, T.n); T.drift = 0; } else if (orb.drifting && !over) T.drift ||= T.n;
  for (const [kind, x, y, ...rest] of events) if (kind !== 'burst') T.events.push([T.n, kind === 'boost' ? 1 : 0, Math.round(x), Math.round(y), ...rest]);
};
// which keys were down, one bit for each of OB.WATCHED. Saved only when that changes: [steps since the last change, keys, ...]
const keysOf = m => OB.WATCHED.reduce((n, k, i) => m.k.includes(k) || m.p.includes(k) || (k === 'ShiftLeft' && (m.k.includes('ShiftRight') || m.p.includes('ShiftRight'))) ? n | 1 << i : n, 0);
const keep = (T, m) => { const now = keysOf(m); if (now !== T.held) { T.keys.push(T.n - T.heldAt, now); T.held = now; T.heldAt = T.n; } };
function endTrial(p, steps) {
  const T = p.trial, key = OB.tracks[T.map].name, wall = (Date.now() - T.at) / 1000; T.done = true;
  // steps are exact, but someone playing in slow motion gets real time instead
  const time = Math.round((wall > steps / 60 + 1 ? wall : steps / 60) * 1000) / 1000, old = p.prof.tt?.[key]?.[0] ?? null, best = T.n <= LONGEST && (old === null || time < old);
  if (best) {
    record(T, p.orb.body.position); extras(T, p.orb, [], true); (p.prof.tt ||= {})[key] = [time, p.skin];
    const k = `${key}:${p.id}`; ghosts.set(k, JSON.stringify({ p: T.path, h: T.hooks, d: T.drifts, e: T.events, k: T.keys })); unsaved.add(k); save();
  }
  const all = times(key);
  p.s.emit('trialend', { id: T.id, time, old, best, place: all.findIndex(([, x]) => x === p.prof) + 1, total: all.length });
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
    p.s.emit('race', { vs: o.prof.name, owner: role(o.prof), rank: rank(o.prof.r), map });
  }
  setTimeout(() => { if (races.has(race.id)) { race.go = Date.now(); io.to(race.id).emit('go'); } }, OB.MAP_ROLL + 3000);
}

io.on('connection', s => {
  const p = { s, seat: -1, size: 1, hidden: false, active: 0, trail: [], orb: makeSim(), q: [], credit: 0, room: null, prof: null, skin: DEFAULT, open: null, id: null, trial: null, tz: 0, n: 0, chat: 0, typed: 0, ev: [] };
  p.fx = recorder(p);
  players.add(p);
  io.emit('count', players.size);
  s.on('hello', async (d, reply) => {
    if (typeof d?.token !== 'string' || d.token.length < 16) return;
    p.tz = Math.max(-840, Math.min(720, +d.tz || 0));
    const wait = catchUp(); if (wait) await (p.ready = wait);
    if (!players.has(p)) return; // left while we were looking
    const { prof, error, locked } = claim(sha(d.token), d.name, d.pass);
    if (prof) {
      const me = stats(prof);
      if (p.prof !== prof) p.open = openSkins(me);
      p.prof = prof; p.id = sha(d.token); prof.skin = p.skin = allowed(d.skin, me);
      s.emit('you', me);
    }
    if (typeof reply === 'function') reply({ name: prof?.name, error, locked });
  });
  // look up saved progress for the menu, without claiming a name
  s.on('who', async token => { if (typeof token !== 'string') return; const wait = catchUp(); if (wait) await wait; p.known = db[sha(token)]; s.emit('you', stats(p.prof || p.known)); });
  // opened the Discord invite. The game can't see who is really in the server, so opening it is what counts
  s.on('discord', async token => {
    if (typeof token !== 'string' || token.length < 16) return;
    const wait = catchUp(); if (wait) await wait;
    const prof = p.prof || (db[sha(token)] ||= { r: 1000, w: 0, l: 0 });
    if (prof.discord) return;
    const before = openSkins(stats(prof)); prof.discord = 1; save();
    const me = stats(prof), open = openSkins(me), fresh = open.filter(id => !before.includes(id));
    if (p.prof) p.open = open;
    s.emit('you', me); if (fresh.length) s.emit('unlock', fresh);
  });
  s.on('global', () => { if (p.prof) { leave(p); enter(p, 'global'); s.emit('chess', tableView()); s.emit('tag', tagView()); } });
  s.on('tagjoin', again => joinTag(p, again === true));
  s.on('tagleave', () => quitTag(p));
  s.on('sit', i => { if (i === 0 || i === 1) sit(p, i); });
  s.on('stand', () => stand(p));
  s.on('mod', (d, reply) => { if (typeof reply === 'function' && d && isMod(p.prof)) reply({ note: MOD[d.do] && Object.hasOwn(MOD, d.do) ? MOD[d.do](p, d) : '', ...modView(p) }); });
  s.on('move', m => { chessMove(p, m); if (p.seat >= 0) showTable(); }); // also after a refused move, so their board goes back to the real position
  s.on('rematch', () => {
    const g = table.game; if (!(p.seat >= 0) || !g?.over || g.again[p.seat] || !table.seats[1 - p.seat]) return;
    g.again[p.seat] = true; if (g.again[1 - p.seat]) newGame(1 - g.white); // the other one gets white now
    showTable();
  });
  s.on('queue', () => { if (p.prof && !races.has(p.room)) { leave(p); queue.set(p, Date.now()); } });
  s.on('leave', () => leave(p));
  const isMap = m => Number.isInteger(m) && m >= 0 && m < OB.tracks.length;
  // everyone's best times on a map
  s.on('trials', async (map, reply) => {
    if (!isMap(map) || typeof reply !== 'function') return;
    if (p.ready) await p.ready;
    const key = OB.tracks[map].name, all = times(key), place = all.findIndex(([, x]) => x === p.prof) + 1;
    const row = ([, x]) => [x.name, x.tt[key][0], worn(x, key), role(x), x === p.prof];
    reply({ total: all.length, place, mine: place ? row(all[place - 1]) : null, rows: all.slice(0, 50).map(row) });
  });
  // start a time trial against up to 10 recorded runs
  s.on('trial', async (d, reply) => {
    if (!p.prof || !isMap(d?.map) || typeof reply !== 'function') return;
    const key = OB.tracks[d.map].name, names = Array.isArray(d.names) ? d.names.slice(0, 10) : [], pick = times(key).filter(([, x]) => names.includes(x.name)).slice(0, 10);
    const runs = await findGhosts(pick.map(([id]) => `${key}:${id}`));
    if (!players.has(p)) return;
    leave(p); p.trial = newRun(d.map, d.id); enter(p, `trial:${s.id}`);
    reply({ map: d.map, best: p.prof.tt?.[key]?.[0] ?? null, ghosts: pick.map(([, x], i) => ({ name: x.name, time: x.tt[key][0], skin: worn(x, key), me: x === p.prof, owner: role(x), path: runs[i] })) });
  });
  // one player's recorded run, to watch. The game stops whatever it was doing (`leave`) once it has the recording
  s.on('watch', async (d, reply) => {
    if (!isMap(d?.map) || typeof d.name !== 'string' || typeof reply !== 'function') return;
    if (p.ready) await p.ready;
    const key = OB.tracks[d.map].name, all = times(key), i = all.findIndex(([, x]) => x.name === d.name);
    if (i < 0) return reply({ error: 'That time is gone.' });
    const [id, x] = all[i], [path] = await findGhosts([`${key}:${id}`]);
    reply(path ? { map: d.map, name: x.name, time: x.tt[key][0], skin: worn(x, key), me: x === p.prof, owner: role(x), place: i + 1, total: all.length, path } : { error: 'The recording of that run could not be loaded.' });
  });
  s.on('again', id => { if (p.trial) { p.trial = newRun(p.trial.map, id); p.q.length = 0; p.orb.reset(); } });
  s.on('in', m => { if (p.room && m && list(m.k) && list(m.p) && list(m.r) && list(m.a) && p.q.length < 30) p.q.push(m); });
  s.on('chat', t => {
    if (p.room !== 'global' || typeof t !== 'string' || !t.trim() || Date.now() - p.chat < 600) return;
    p.chat = Date.now();
    const text = t.trim();
    if (text.startsWith('/')) { // commands are never shown to anyone, so a mistyped password doesn't leak
      if (/^\/players$/i.test(text) && isOwner(p.prof)) { for (const l of whoIsOn()) s.emit('notice', l); return; }
      if (/^\/bots$/i.test(text) && isOwner(p.prof)) { const on = !bots.size; if (on) callBots(); else sendBotsAway(); return io.to('global').emit('notice', on ? `${bots.size} bots joined Global` : 'The bots left'); }
      const key = text.match(/^\/owner\s+(.+)$/i)?.[1];
      if (!key || !OWNER || sha(key) !== OWNER) return s.emit('notice', 'Unknown command or wrong password');
      // takes the name back if someone else got it first, or you switched browsers
      for (const x of Object.values(db)) if (x !== p.prof) { if (fold(x.name).includes(fold(OWNER_NAME))) x.name = spare(); delete x.holder; }
      p.prof.holder = true; p.prof.name = OWNER_NAME; save();
      s.emit('you', stats(p.prof)); s.emit('named', OWNER_NAME); return s.emit('notice', `You are ${OWNER_NAME} now`);
    }
    if (cruel(text)) return s.emit('notice', "You can't say that here.");
    p.prof.words = (p.prof.words || 0) + (text.slice(0, 120).match(/\S*[\p{L}\p{N}]\S*/gu) || []).length; // every word said counts
    io.to('global').emit('chat', { id: s.id, name: p.prof.name, owner: role(p.prof), text: clean(text.slice(0, 120)) });
  });
  s.on('typing', on => {
    if (p.room !== 'global' || (on && Date.now() - p.typed < 500)) return;
    p.typed = on ? Date.now() : 0; s.to('global').emit('typing', { id: s.id, on: !!on });
  });
  s.on('board', async () => {
    if (p.ready) await p.ready;
    const me = p.prof, all = Object.values(db).filter(x => !x.ban);
    const top = (has, value, show, rankShown) => all.filter(has).sort((a, b) => value(b) - value(a)).slice(0, 10).map(x => [x.name, show(x), role(x), rankShown && OB.rankOf(x.r)]);
    s.emit('board', {
      ranked: top(x => x.w + x.l, x => x.r, x => `${rank(x.r)} ${x.r}`, true),
      time: top(x => x.t, x => x.t, x => played(x.t)),
      mine: me ? [`You: ${rank(me.r)} ${me.r}, ${me.w}W ${me.l}L, best ${me.best ?? '-'}s, played ${played(me.t || 0)}`,
        ...(me.history || []).slice(0, 5).map(h => `${h.won ? 'Won' : 'Lost'} vs ${h.vs} (${h.time}s)`)].join('\n') : ''
    });
  });
  s.on('disconnect', () => { leave(p); players.delete(p); if (tag.always === p) tag.always = null; if (isOwner(p.prof) && ![...players].some(o => o.prof === p.prof)) sendBotsAway(); if (p.prof) save(); io.emit('count', players.size); });
});

// time played: seconds spent in Global or a race, counted once per profile even with two tabs open
let ticks = 0;
setInterval(() => {
  for (const prof of new Set([...players].filter(p => p.room && p.prof).map(p => p.prof))) prof.t = (prof.t || 0) + 1;
  for (const p of players) if (p.room && p.prof) { // days in a row
    const prof = p.prof, today = dayNow(p.tz);
    if (today > (prof.day || 0)) { prof.days = today === prof.day + 1 ? prof.days + 1 : 1; prof.day = today; }
  }
  if (++ticks % 30 === 0) save();
  // tell players about orbs they just unlocked, and take off any they no longer have (the owner name moved)
  for (const p of players) if (p.prof) {
    const me = stats(p.prof), open = openSkins(me), fresh = open.filter(id => !p.open.includes(id));
    const skin = allowed(p.skin, me); if (skin !== p.skin) p.prof.skin = p.skin = skin;
    if (!me.owner) for (const k of OB.SKINS) if (k.need && open.includes(k.id) && !me.got.includes(k.id)) (p.prof.got ||= []).push(k.id);
    if (fresh.length || open.length !== p.open.length) p.s.emit('you', me);
    if (fresh.length && !me.owner) { save(); p.s.emit('unlock', fresh); }
    p.open = open;
  }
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
      if ((race && !race.go) || p.trial?.done) { p.q.length = 0; continue; }
      while (p.room && !p.trial?.done && p.credit >= 1 && p.q.length) {
        const m = p.q.shift(), was = p.orb.body.position.x, before = p.ev.length; p.credit--; p.n = m.n;
        if (m.k.length || m.p.length) p.active = now;
        if (tag.game?.list.has(p)) m.p = m.p.filter(k => k !== 'KeyR'); // no escaping back to the start
        p.orb.step(OB.toInput(m), p.fx);
        if (p.orb.hook?.t === 1) p.prof.hooks = (p.prof.hooks || 0) + 1; // t is 1 only on the tick it grabs a wall
        if (p.orb.jumped) p.prof.jumps = (p.prof.jumps || 0) + 1;
        touched(p);
        const at = p.orb.body.position, v = p.orb.body.velocity;
        if (!p.orb.ground && !p.orb.seat && (!p.orb.hook || Math.hypot(v.x, v.y) > 3)) p.prof.air = (p.prof.air || 0) + 1; // hanging on a rope without swinging doesn't count
        if (p.room === 'global' && !p.prof.secret && OB.within(OB.level.secret, p.orb.body.position)) p.prof.secret = 1;
        const T = p.trial, end = T && (FINISH || OB.tracks[T.map].finish);
        if (T) {
          T.at ||= Date.now(); T.n++;
          if (T.n <= LONGEST) { keep(T, m); if (T.n % REC === 1) record(T, at); extras(T, p.orb, p.ev.slice(before)); }
          if (at.x > end) endTrial(p, T.n - 1 + Math.max(0, Math.min(1, (end - was) / (at.x - was)))); // to the exact moment they crossed the line
        }
        if (race && p.orb.body.position.x > (FINISH || OB.tracks[race.map].finish)) finish(race, p, true);
      }
    }
    if (bots.size) moveBots(now);
    if (++tick % 3) continue;
    const rows = [...players, ...bots].filter(o => o.room && !(o.hidden && o.room === 'global')).map(o => [o, [o.s.id, Math.round(o.orb.body.position.x), Math.round(o.orb.body.position.y), o.skin, o.prof.name, o.orb.hook?.x, o.orb.hook?.y, round(o.orb.body.velocity.x), round(o.orb.body.velocity.y), round(o.orb.angle), role(o.prof), o.orb.size]]);
    for (const p of players) {
      if (!p.room) continue;
      if (p.ev.length) { if (!p.hidden || p.room !== 'global') p.s.to(p.room).emit('fx', p.s.id, p.ev); p.ev = []; } // to() skips the sender
      p.s.volatile.emit('snap', {
        me: { n: p.n, orb: p.orb.save() },
        others: rows.filter(([o]) => o !== p && o.room === p.room).map(([, row]) => row)
      });
    }
  }
}, 8);
load().then(() => server.listen(PORT, () => console.log(`ORBBOUND on http://localhost:${PORT}`)));
