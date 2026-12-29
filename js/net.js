// Menu actions, client prediction and correction, other players, chat, race UI.
(() => {
  const $ = id => document.getElementById(id);
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  let skin = OB.SKINS.find(s => s.id === get('skin')) || OB.SKINS[0], seq = 0, others = [], layer, stage, searching = false;
  let owner = false, me = null, pinged = 0; // me: this player's saved progress, sent by the server
  const pic = (src, className, alt) => Object.assign(new Image(), { src, className, alt });
  document.documentElement.style.setProperty('--boss', OB.nameColor(true));
  document.documentElement.style.setProperty('--co', OB.nameColor('co'));
  // boss: true for the owner, 'co' for the co-owner (see OB.nameColor)
  const nameTag = (name, boss) => Object.assign(document.createElement('b'), { textContent: name, className: `person ${OB.roleClass(boss)}`.trim() }); // white, or the owner's blue, or the co-owner's red
  const gem = boss => boss === 'co' ? pic('img/gun.png', 'gem', 'Co-owner') : pic('img/diamond.png', 'gem', 'Owner');
  let sent; // the controls sent for the current tick
  const silent = { sound() {}, burst() {}, impact() {}, boost() {} };
  const hist = new Map(), seen = new Map(), talks = new Map(), socket = window.io ? io() : null;
  const token = get('token') || crypto.getRandomValues(new Uint32Array(4)).join('-');
  put('token', token); $('name').value = get('name') || '';
  const wear = () => {
    OB.skin = skin;
    $('orbList').replaceChildren(...OB.SKINS.filter(s => !s.only || OB.unlocked(s, me)).map(s => {
      const b = document.createElement('button'), img = new Image(), label = document.createElement('small'), open = OB.unlocked(s, me), lost = !open && !!me?.lost?.includes(s.id); // lost: a mod took it away
      const link = !open && !lost && s.need?.link; // unlocked by opening a link, so it stays clickable
      b.className = (open ? 'orb' : 'orb locked') + (s.special ? ' special' : '') + (s.special === 'royal' ? ' royal' : ''); b.setAttribute('aria-pressed', s === skin); b.disabled = !open && !link;
      img.src = s.icon || s.img; img.alt = ''; if (s.glow) { img.className = 'glow'; img.style.setProperty('--glow', '#' + s.color.toString(16).padStart(6, '0') + Math.round(s.glow * 255).toString(16).padStart(2, '0')); } label.textContent = s === skin ? 'Equipped' : open ? 'Equip' : s.admin ? 'Admin Only' : lost ? 'An admin took this away' : s.need.text;
      let face = img; if (s.top) { img.src = s.img; face = document.createElement('span'); face.className = 'duo'; face.append(img, pic(s.top, '', '')); } // the back turns, the front stays upright
      b.append(face, s.name, label);
      if (!open && !lost && s.need?.n > 1) { // how far along they are
        const { stat, n, from = 0, per = 1, unit } = s.need, v = Math.max(from, me?.[stat] || 0), bar = document.createElement('div'), fill = document.createElement('i'), count = document.createElement('small');
        bar.className = 'bar'; fill.style.width = (v - from) / (n - from) * 100 + '%'; bar.append(fill);
        count.className = 'count'; count.textContent = `${Math.floor(v / per)} / ${n / per}${unit}`; b.append(bar, count);
      }
      b.onclick = () => { if (link) { window.open(link, '_blank', 'noopener'); return void socket?.emit(s.need.stat, token); } skin = s; put('skin', s.id); wear(); hello(); };
      return b;
    }));
  };
  wear();
  // rank badges: a shield whose emblem gets fancier with each rank
  const RANK_ART = [
    ['#f2b27c', '#8a4a1c', '<path d="M20 34l12-9 12 9"/>'],
    ['#f6f9ff', '#77849c', '<path d="M20 30l12-9 12 9M20 40l12-9 12 9"/>'],
    ['#ffeaa3', '#b9790a', '<path d="M20 26l12-9 12 9M20 35l12-9 12 9M20 44l12-9 12 9"/>'],
    ['#d8fff4', '#2f8a8c', '<path d="M32 15l11 16-11 17-11-17z"/><path d="M21 31h22M32 15v33"/>'],
    ['#dcf3ff', '#2374dd', '<path d="M22 19h20l7 9-17 20-17-20z"/><path d="M15 28h34M22 19l5 9 5 20 5-20 5-9M27 28l5-9 5 9"/>'],
    ['#ffd0ee', '#7d6bff', '<ellipse cx="32" cy="31" rx="12" ry="15" fill="url(#o)"/><path d="M25 24q4-6 9-5"/>'],
    ['#ff8d9b', '#8f0e2e', '<path d="M17 23l8 7 7-13 7 13 8-7-4 19H21z" fill="#ffd45e" stroke="#fff0b8"/><path d="M21 46h22" stroke="#ffd45e"/>']
  ];
  const badges = RANK_ART.map(([hi, lo, art]) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${hi}"/><stop offset="1" stop-color="${lo}"/></linearGradient><linearGradient id="o" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ff9fd8"/><stop offset=".35" stop-color="#ffe9a8"/><stop offset=".6" stop-color="#8ff5d2"/><stop offset="1" stop-color="#8aa2ff"/></linearGradient></defs><path d="M32 2l25 9v21c0 15-11 24-25 30C18 56 7 47 7 32V11z" fill="url(#g)"/><path d="M32 8l19 7v17c0 11-8 18-19 23-11-5-19-12-19-23V15z" fill="#0b1630" fill-opacity=".78"/><g fill="none" stroke="${hi}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${art}</g></svg>`));
  const showRanks = () => $('tiers').replaceChildren(...OB.RANKS.map((k, i) => {
    const li = document.createElement('li'), name = document.createElement('b'), need = document.createElement('small'), mine = !!me && OB.rankOf(me.r) === i;
    name.textContent = k.name; need.textContent = mine ? `You: ${me.r}` : i ? `${k.from} rating` : 'Start here';
    if (mine) li.className = 'mine';
    li.append(pic(badges[i], '', ''), name, need); return li;
  }));
  showRanks();
  let nameError = '';
  // the server checks the username first; `then` only runs if it's free
  const hello = (then, fail) => {
    put('name', $('name').value);
    socket?.emit('hello', { name: $('name').value, token, skin: skin.id, tz: new Date().getTimezoneOffset(), pass: $('pass').value }, res => {
      $('pass').hidden = !res.locked; if (!res.locked) $('pass').value = '';
      if (res.error) { $('status').textContent = nameError = res.error; return void fail?.(res.error); }
      $('name').value = res.name; put('name', res.name);
      if ($('status').textContent === nameError) $('status').textContent = '';
      then?.();
    });
  };
  const msg = (t, ms) => { $('msg').textContent = t; if (ms) setTimeout(() => { if ($('msg').textContent === t) $('msg').textContent = ''; }, ms); };
  // slot-machine roll through the maps, stopping on the one the server picked
  let timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const stopRoll = () => { timers.forEach(clearTimeout); timers = []; $('roll').hidden = $('cd').hidden = true; };
  const card = t => {
    const d = document.createElement('div'), c = document.createElement('canvas'), name = document.createElement('b');
    d.className = 'map'; c.width = 320; c.height = 140; name.textContent = t.name;
    const g = c.getContext('2d'), sx = c.width / t.w, sy = c.height / t.h, color = '#' + t.color.toString(16).padStart(6, '0');
    for (const [x, y, w, h, , slick] of t.solids.slice(3)) { g.fillStyle = slick ? '#ff6b8a' : color; g.fillRect((x - w / 2) * sx, (y - h / 2) * sy, Math.max(3, w * sx), Math.max(3, h * sy)); }
    d.append(c, name); return d;
  };
  const roll = chosen => {
    const n = OB.tracks.length, stop = 24, strip = $('strip'), at = i => `translateX(${-(i * 192 + 90)}px)`;
    strip.replaceChildren(...Array.from({ length: stop + 8 }, (_, i) => card(OB.tracks[((chosen - stop + i) % n + n) % n])));
    $('roll').hidden = false; $('rollTitle').textContent = 'Choosing map';
    strip.style.transition = 'none'; strip.style.transform = at(3);
    strip.offsetWidth; // apply the start position before animating
    strip.style.transition = `transform ${OB.MAP_ROLL - 900}ms cubic-bezier(.1,.7,.15,1)`; strip.style.transform = at(stop);
    later(() => { strip.children[stop].classList.add('won'); $('rollTitle').textContent = OB.tracks[chosen].name; }, OB.MAP_ROLL - 900);
    later(() => { $('roll').hidden = true; }, OB.MAP_ROLL);
  };
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches, snd = (...a) => window.__orb?.scene.fx.sound(...a);
  const badge = i => pic(badges[i], '', ''), tierOf = name => Math.max(0, OB.RANKS.findIndex(k => k.name === name));
  // Race countdown: every number slams in with a shock ring, a boom, and a kick of the camera, harder each time
  const BEATS = { 3: ['#6fe7ff', 1], 2: ['#ffc84a', 1.6], 1: ['#ff4d5e', 2.4], 'GO!': ['#7dffa0', 3] };
  const beat = (text, note) => {
    const [color, force] = BEATS[text], go = text === 'GO!', b = document.createElement('b'), flash = document.createElement('span'), rings = [1, 2, 3].slice(0, Math.ceil(force)).map(() => document.createElement('i')), fx = window.__orb?.scene.fx;
    b.textContent = text; $('beat').replaceChildren(flash, ...rings, b); // new elements, so the animations start again
    if (note) { const s = document.createElement('small'); s.textContent = note; $('beat').append(s); }
    $('beat').className = go ? 'go' : ''; $('beat').style.setProperty('--c', color); $('beat').style.setProperty('--f', force); $('cd').hidden = false;
    snd(90 + force * 25, .5, 'sine', .3); snd(go ? 1050 : 330 + force * 110, go ? .6 : .22, 'square', .05); if (go) snd(1400, .7, 'sawtooth', .05);
    if (fx && !calm()) { fx.punch = force * .7; if (fx.shakeOn) fx.scene.cameras.main.shake(140 + force * 50, .002 * force); }
  };
  const versus = d => {
    const side = (name, i, cls, boss) => { const e = document.createElement('div'), n = nameTag(name, boss), k = document.createElement('small'); e.className = cls; k.textContent = OB.RANKS[i].name; e.append(badge(i), n, k); return e; }, x = document.createElement('i');
    x.textContent = 'VS'; $('versus').replaceChildren(side($('name').value || 'You', OB.rankOf(me?.r ?? 1000), 'left', owner), x, side(d.vs, tierOf(d.rank), 'right', d.owner));
  };
  // After a race: the rating counts up or down, the bar fills or drains, and the badge changes with the rank
  let showing = 0, openAt = 0; // showing: goes up whenever the screen opens or closes, which stops an older animation
  const closeAfter = () => { showing++; $('after').hidden = true; };
  const after = d => {
    const run = ++showing, to = d.r, from = to - d.delta, still = calm() || !d.delta, WAIT = 900, TIME = 1700, $n = $('afterNum');
    let tier = OB.rankOf(from), last = from; openAt = Date.now() + 900;
    const paint = v => {
      const i = OB.rankOf(v), a = OB.RANKS[i].from, next = OB.RANKS[i + 1], part = next ? Math.max(0, Math.min(1, (v - a) / (next.from - a))) * 100 : 100;
      $n.firstElementChild.textContent = Math.round(v); $('afterBar').lastElementChild.style.width = part + '%';
      $('afterNext').textContent = next ? `${next.from - Math.round(v)} to ${next.name}` : 'Top rank';
      return part;
    };
    const wear = (i, how) => {
      const old = $('afterBadge').querySelector('img:not(.gone)'), now = badge(i);
      if (old && how) { old.className = 'gone ' + how; setTimeout(() => old.remove(), 900); } else old?.remove();
      now.className = how ? 'new ' + how : ''; $('afterBadge').append(now); $('afterRank').textContent = OB.RANKS[i].name; $('after').style.setProperty('--rank', RANK_ART[i][0]);
    };
    const change = i => {
      const up = i > tier; tier = i; wear(i, up ? 'up' : 'down'); $('afterNote').textContent = up ? `Rank up! You reached ${OB.RANKS[i].name}` : `You dropped to ${OB.RANKS[i].name}`;
      $('afterBar').firstElementChild.style.width = up ? 0 : '100%';
      if (up) [523, 659, 784, 1047].forEach((f, k) => setTimeout(() => snd(f * 1.5, .3, 'triangle', .09), k * 80)); else { snd(150, .7, 'sawtooth', .12); snd(70, .8, 'sine', .3); }
    };
    $('after').className = d.won ? 'won' : 'lost'; $('afterTitle').textContent = d.won ? 'Victory' : 'Defeat'; $('afterNote').textContent = '';
    $('afterInfo').replaceChildren('vs ', nameTag(net.vs, net.vsOwner), d.forfeit ? ' by forfeit' : ` in ${d.time}s`);
    $n.lastElementChild.textContent = (d.delta > 0 ? '+' : d.delta < 0 ? '−' : '±') + Math.abs(d.delta);
    $('afterBadge').replaceChildren(); wear(tier); $('afterBar').firstElementChild.style.width = d.won ? 0 : paint(from) + '%'; paint(from);
    $('after').hidden = false; $('after').focus({ preventScroll: true });
    (d.won ? [392, 523, 659] : [330, 262, 196]).forEach((f, k) => later(() => snd(f, .4, 'triangle', .1), k * 150));
    const t0 = performance.now(), step = now => {
      if (run !== showing) return;
      const t = still ? 1 : Math.max(0, Math.min(1, (now - t0 - WAIT) / TIME)), v = t === 1 ? to : from + (to - from) * (1 - (1 - t) ** 2), i = OB.rankOf(v);
      if (i !== tier) change(i);
      paint(v); $('after').classList.toggle('moving', t > 0 && t < 1);
      if (Math.round(v) !== last) { last = Math.round(v); snd(d.won ? 500 + t * 500 : 420 - t * 220, .06, 'square', .025); }
      if (t < 1) requestAnimationFrame(step); else $('after').classList.add('done');
    };
    step(t0);
  };
  $('afterMenu').onclick = closeAfter;
  $('again').onclick = () => { closeAfter(); $('spark').click(); };
  addEventListener('keydown', e => { if (e.code === 'Escape' && !$('after').hidden && Date.now() > openAt) closeAfter(); });

  const setMode = m => { stopRoll(); net.mode = m; net.trial?.show(m === 'trial'); net.watch?.show(m === 'watch'); net.tutorial?.show(m === 'tutorial'); net.table?.show(); net.tag?.show(); net.help?.show(); msg(''); net.frozen = false; others = []; hist.clear(); for (const t of talks.values()) t.box.remove(); talks.clear(); $('chat').hidden = m !== 'global'; wake(); net.mod?.show(); window.__orb.resize(1); OB.setTrack(m === 'spark' || m === 'trial' || m === 'watch' ? net.map : m === 'tutorial' ? 'lesson' : null); window.__orb.reset(); OB.music.sync(); };

  // The other players' positions arrive a little late. In tag that would show people behind where they really are, so draw
  // them where they are heading by now, stopping at walls and floors
  const ahead = (orb, x, y, vx, vy) => {
    const n = Math.min(12, hist.size + 2) / 8, inside = p => orb.solids.some(s => { const b = s.body.bounds; return p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && orb.M.Vertices.contains(s.body.vertices, p); });
    for (let i = 0; i < 8; i++) { const q = { x: x + vx * n, y: y + vy * n }, e = (OB.R - 5) / (Math.hypot(vx, vy) || 1); if (inside({ x: q.x + vx * e, y: q.y + vy * e })) break; ({ x, y } = q); }
    return [x, y];
  };
  const online = () => !['practice', 'tutorial', 'watch'].includes(net.mode); // the server is running this too
  const net = OB.net = {
    mode: 'practice', frozen: false, off: { x: 0, y: 0 },
    skin: null, still: false, low: 0, // while watching a run: the orb they wear, whether it is paused, and how much of the screen's bottom the controls cover
    tick(input) {
      if (this.mode === 'trial' && !this.trial.tick(input)) return false;
      if (this.frozen || this.mode === 'watch') return false; // while watching, the recording moves the ball
      this.table?.tick(input); if (this.mode === 'global') this.tag?.tick(input);
      if (online()) socket.emit('in', sent = { n: ++seq, k: [...input.keys].filter(k => k !== input.skip), p: [...input.pressed].filter(k => k !== input.skip), r: [...input.up], a: [input.aim.x, input.aim.y] });
      return true;
    },
    after(orb) { if (this.mode === 'tutorial') this.tutorial.after(orb); this.help?.after(orb); if (online()) hist.set(seq, { input: sent, orb: orb.save() }); if (this.mode === 'trial') this.trial.after(orb); },
    draw(scene) {
      if (socket && stage !== scene) { stage = scene; scene.game.events.on('postrender', place); }
      layer ||= scene.add.graphics().setDepth(6); layer.clear();
      this.tutorial?.draw(); this.trial?.draw(scene); this.table?.draw(scene);
      if (scene.track.finish) layer.lineStyle(4, 0xffb36b, .8).lineBetween(scene.track.finish, 30, scene.track.finish, 1200);
      const live = new Set();
      for (let [id, x, y, s, name, hx, hy, vx, vy, angle, boss, size = 1] of others) {
        if (this.tag?.playing && this.tag.has(id)) [x, y] = ahead(scene.orb, x, y, vx, vy);
        live.add(id);
        let o = seen.get(id);
        if (!o) {
          const face = scene.add.image(0, 0, s);
          seen.set(id, o = { x, y, face, ball: scene.add.container(x, y, [face]).setDepth(6.5), squash: { a: 0, n: 0 }, trail: [], size, label: scene.add.text(x, y, name, { fontFamily: 'Sora, sans-serif', fontStyle: '600', fontSize: '14px', color: '#ffffff', stroke: '#0c1020', strokeThickness: 4 }).setResolution(2).setOrigin(.5).setDepth(8) });
        }
        o.x += (x - o.x) * .35; o.y += (y - o.y) * .35; // interpolate between snapshots
        o.size += (size - o.size) * .2; const top = o.y - 14 - OB.R * o.size;
        o.label.setPosition(o.x, top);
        if (o.label.text !== name) o.label.setText(name);
        if (boss) { // diamond OWNER or gun CO-OWNER badge, then the name, centred together above the ball
          const wide = boss === 'co' ? 141 : 80, w = wide + 4 + o.label.width;
          (o.badge ||= scene.add.image(0, 0, 'ownerTag').setDepth(8)).setTexture(boss === 'co' ? 'coTag' : 'ownerTag').setDisplaySize(wide, 20).setPosition(o.x - w / 2 + wide / 2, top); o.label.x = o.x + w / 2 - o.label.width / 2;
        }
        o.badge?.setVisible(!!boss);
        if (o.boss !== boss) o.label.setColor(OB.nameColor(o.boss = boss));
        OB.dress(o.face, s, scene.time.now);
        o.roll = (o.roll ?? angle) + (angle - (o.roll ?? angle)) * .35;
        OB.deform(o.ball, o.face, o.x, o.y, vx, vy, o.squash, o.roll, o.size);
        scene.fx.trailFor(o.trail, o, Math.hypot(vx, vy), OB.skinOf(s).color, OB.skinOf(s).glow, OB.skinOf(s).special, o.size); o.skin = s;
        o.squash.n *= Math.pow(.82, scene.fx.k);
        if (scene.fx.beam(o, o, hx ? { x: hx, y: hy } : null, OB.skinOf(s), o.size)) {} else if (hx) layer.lineStyle(1.5, 0xffffff, .6).lineBetween(o.x, o.y, hx, hy);
      }
      for (const [id, o] of seen) if (!live.has(id)) { o.label.destroy(); o.ball.destroy(); o.badge?.destroy(); seen.delete(id); }
      this.tag?.draw(scene); this.help?.draw(scene);
    },
    spot: id => id === socket?.id ? window.__orb?.view : seen.get(id) // where a player's ball is on screen
  };

  const view = v => { for (const id of ['home', 'orbs', 'board', 'trials']) $(id).hidden = id !== v; };
  $('orbsTab').onclick = () => { socket?.emit('who', token); view('orbs'); };
  $('back').onclick = $('boardBack').onclick = () => view('home');
  OB.ui = { socket, hello, closeAfter, setMode, view, stopRoll, later, beat, snd, pic, gem, nameTag, badge, mapCard: card, msg, line: (...a) => line(...a), forget: () => hist.clear() }; // for the other files
  if (!socket) { $('global').onclick = $('spark').onclick = $('ranks').onclick = () => { $('status').textContent = 'Online play needs the game server. Run it from the source zip (see README).'; }; return; }

  // the Online Race button doubles as "Cancel" while matchmaking
  const search = v => { searching = v; $('spark').querySelector('span').textContent = v ? 'Cancel' : 'Online Race'; $('status').textContent = v ? 'Searching for an opponent…' : ''; };
  OB.ui.search = search;
  $('name').onchange = () => { $('pass').value = ''; hello(); };
  $('pass').onchange = () => { if ($('pass').value) hello(() => { $('status').textContent = `Welcome, ${$('name').value}!`; }, () => { $('pass').value = ''; $('pass').focus(); }); };
  socket.on('named', n => { $('name').value = n; put('name', n); });
  $('global').onclick = () => { if (!window.__orb) return; hello(() => { search(false); socket.emit('global'); setMode('global'); OB.resume(); }); };
  $('spark').onclick = () => {
    if (!window.__orb) return;
    if (searching) { socket.emit('leave'); return search(false); }
    hello(() => { setMode('practice'); search(true); socket.emit('queue'); });
  };
  const fill = (id, rows) => $(id).replaceChildren(...(rows.length ? rows : [['Nobody yet', '']]).map(([name, value, boss, tier]) => {
    const li = document.createElement('li'), v = document.createElement('span');
    v.textContent = value; if (boss) li.append(gem(boss));
    if (tier >= 0 && tier !== false) v.prepend(pic(badges[tier], 'gem', ''));
    li.append(nameTag(name, boss), v); return li;
  }));
  $('ranks').onclick = () => { hello(); view('board'); $('mine').textContent = 'Loading…'; socket.emit('board'); };
  socket.on('board', d => { fill('topRank', d.ranked); fill('topTime', d.time); $('mine').textContent = d.mine; });
  socket.on('count', n => $('count').textContent = 'Players online: ' + n);
  socket.on('race', d => {
    closeAfter(); search(false); net.map = d.map; net.vs = d.vs; net.vsOwner = d.owner; setMode('spark'); net.frozen = true; msg(''); OB.resume(); roll(d.map); versus(d);
    ['3', '2', '1'].forEach((text, i) => later(() => beat(text), OB.MAP_ROLL + i * 1000));
  });
  socket.on('go', () => { net.frozen = false; stopRoll(); beat('GO!', 'Race to the orange line'); later(() => { $('cd').hidden = true; }, 1300); });
  socket.on('end', d => {
    const text = `${d.won ? 'You won' : 'You lost'} ${d.forfeit ? 'by forfeit' : 'in ' + d.time + 's'}. ${d.rank} ${d.r} (${d.delta > 0 ? '+' : ''}${d.delta}). Press Online Race to race again.`;
    if (net.mode !== 'spark') { if (net.mode === 'global') line(text); return; } // already left the race for something else
    setMode('practice'); msg(''); OB.pause(); $('status').textContent = text; after(d);
  });
  // the tutorial works without a server, so losing it doesn't end that
  socket.on('disconnect', () => { closeAfter(); if (window.__orb && net.mode !== 'tutorial') { setMode('practice'); OB.pause(); } search(false); $('count').textContent = 'Players online: –'; view('home'); $('status').textContent = 'Lost the server connection.'; });
  socket.on('fx', (id, events) => {
    const o = seen.get(id);
    if (!o || document.hidden || net.mode === 'practice') return;
    for (const [kind, ...a] of events) {
      if (kind === 'impact') stage.fx.impact(...a, o);
      else if (kind === 'boost') stage.fx.boost({ x: a[0], y: a[1] }, a[2], a[3], o);
      else stage.fx.burst(...a);
    }
  });
  socket.on('snap', ({ me, others: list }) => {
    if (!online()) return;
    others = list;
    const h = hist.get(me.n)?.orb, s = me.orb, orb = window.__orb;
    if (!h) return;
    for (const n of hist.keys()) if (n <= me.n) hist.delete(n);
    if (Math.hypot(s.x - h.x, s.y - h.y) < .5 && Math.hypot(s.vx - h.vx, s.vy - h.vy) < .5 && !s.hook === !h.hook && !s.seat === !h.seat && !s.fast === !h.fast && s.size === h.size) return;
    // Wrong guess: go back to the server's state and replay the controls it hasn't seen yet. (Adding the old
    // error to the current speed instead is what used to fling the orb around.)
    const { x, y } = orb.body.position;
    orb.load(s);
    for (const q of hist.values()) { orb.step(OB.toInput(q.input), silent); q.orb = orb.save(); }
    const cx = orb.body.position.x - x, cy = orb.body.position.y - y;
    if (orb.prev) { orb.prev.x += cx; orb.prev.y += cy; }
    if (Math.hypot(cx, cy) < 80) { net.off.x -= cx; net.off.y -= cy; } // ease small corrections in on screen
  });
  // Chat bubbles stack above the head of whoever is talking: the newest is at the bottom and pushes the others up.
  const KEEP = 3, STAY = 15000; // most bubbles per player, and ms each one stays
  const talk = id => {
    let t = talks.get(id);
    if (!t) { const box = document.createElement('div'); box.className = 'talk'; box.append(document.createElement('div')); $('bubbles').append(box); talks.set(id, t = { box, stack: box.firstChild, list: [], dots: null, until: 0 }); }
    return t;
  };
  const push = (t, el) => { // the older bubbles slide up to make room
    const was = [...t.stack.children]; t.stack.append(el); if (stage) place(); // in the right spot from the first moment
    const by = el.offsetHeight + 5;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) for (const b of was) b.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
  };
  const bubble = (id, text) => {
    dots(id, false);
    const t = talk(id), el = document.createElement('div'); el.className = 'say'; el.textContent = text;
    push(t, el); t.list.push({ el, until: Date.now() + STAY });
    if (t.list.length > KEEP) t.list.shift().el.remove();
  };
  // three bouncing dots while someone is typing
  const dots = (id, on) => {
    if (!on) { const t = talks.get(id); if (t) { t.dots?.remove(); t.dots = null; } return; }
    const t = talk(id); t.until = Date.now() + 3000;
    if (!t.dots) { t.dots = document.createElement('div'); t.dots.className = 'say dots'; t.dots.append(...[1, 2, 3].map(() => document.createElement('i'))); push(t, t.dots); }
  };
  // after each frame, put the bubbles where their players are on screen
  const place = () => {
    const now = Date.now(), cam = stage.cameras.main;
    for (const [id, t] of talks) {
      if (t.dots && now > t.until) dots(id, false);
      while (t.list[0]?.until < now) { const { el } = t.list.shift(); el.classList.add('bye'); setTimeout(() => el.remove(), 300); }
      if (!t.stack.children.length) { t.box.remove(); talks.delete(id); continue; }
      const mine = id === socket.id, o = mine ? stage.orb.view || stage.orb.body.position : seen.get(id);
      t.box.hidden = !o; if (!o) continue;
      const up = (mine ? 12 : 34) + OB.R * (mine ? stage.orb.size : o.size) + (net.tag?.isIt(id) ? 26 : 0); // above the ball, or above the name: you don't see your own
      t.box.style.transform = `translate(${((o.x - cam.worldView.x) * cam.zoom).toFixed(1)}px,${((o.y - up - cam.worldView.y) * cam.zoom).toFixed(1)}px)`;
    }
  };

  let fade = [];
  const wake = () => { fade.forEach(clearTimeout); $('chat').classList.remove('quiet', 'gone'); fade = [setTimeout(() => $('chat').classList.add('quiet'), 8000), setTimeout(() => { $('chat').classList.add('gone'); newest(); }, 40000)]; };
  const newest = () => { $('log').scrollTop = $('log').scrollHeight; };
  // The mouse wheel over the chat scrolls back to older messages. The chat lets clicks through to the game, so the wheel is
  // caught here instead (while typing, and on phones, the browser scrolls it by itself)
  addEventListener('wheel', e => {
    if (net.mode !== 'global' || !$('menu').hidden || e.ctrlKey) return;
    const box = $('chat').getBoundingClientRect(), log = $('log');
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) return;
    wake(); if (!log.contains(e.target)) log.scrollTop += e.deltaY * (e.deltaMode ? 24 : 1);
  }, { passive: true });
  $('log').addEventListener('touchmove', () => wake(), { passive: true });
  const line = (text, name, boss) => {
    const d = document.createElement('div'), log = $('log'), low = log.scrollHeight - log.scrollTop - log.clientHeight < 30; d.className = name ? 'pop' : 'pop note';
    if (boss) d.append(boss === 'co' ? pic('img/coowner.png', 'owner', 'Co-owner') : pic('img/owner.png', 'owner', 'Owner'));
    if (name) d.append(nameTag(name + ': ', boss));
    d.append(text); log.append(d); while (log.children.length > 200) { const h = log.scrollHeight; log.firstChild.remove(); if (!low) log.scrollTop -= h - log.scrollHeight; } // what they are reading stays in place
    if (low) log.scrollTop = log.scrollHeight; // don't jump down while someone is reading older messages
    wake();
  };
  socket.on('connect', () => socket.emit('who', token)); // coming back: fetch saved progress
  socket.on('you', v => {
    me = v; owner = v.owner; $('name').className = OB.roleClass(owner);
    if (!OB.unlocked(skin, me)) skin = OB.SKINS[0];
    wear(); showRanks();
  });
  let toastEnd;
  const toast = (list, text) => {
    $('toast').replaceChildren(...list.map(s => pic(s.icon || s.img, '', '')), text);
    $('toast').hidden = false; clearTimeout(toastEnd); toastEnd = setTimeout(() => { $('toast').hidden = true; }, 6000);
  };
  socket.on('unlock', ids => { const got = OB.SKINS.filter(s => ids.includes(s.id)); toast(got, `${got.map(s => s.name).join(' and ')} unlocked! Open Orbs to equip.`); });
  socket.on('took', id => { const s = OB.SKINS.find(s => s.id === id); if (s) toast([s], `An admin has taken away your ${s.name} orb.`); });
  socket.on('notice', t => line(t));
  socket.on('banned', t => { closeAfter(); search(false); if (window.__orb) { setMode('practice'); OB.pause(); } view('home'); $('status').textContent = t; });
  socket.on('typing', ({ id, on }) => { if (net.mode === 'global') dots(id, on); });
  socket.on('chat', ({ id, name, text, owner: boss }) => {
    if (net.mode !== 'global') return;
    bubble(id, text); line(text, name, boss); if (id === socket.id) newest();
  });
  const typing = on => {
    if (net.mode !== 'global') return;
    dots(socket.id, on);
    if (!on) { pinged = 0; socket.emit('typing', false); }
    else if (Date.now() - pinged > 1000) { pinged = Date.now(); socket.emit('typing', true); }
  };
  $('say').oninput = e => typing(!!e.target.value && !e.target.value.startsWith('/'));
  $('say').onblur = () => typing(false);
  let next = 0; // the server ignores messages sent within 0.6 s of each other, so quick ones wait their turn
  $('say').onkeydown = e => {
    if (e.key === 'Escape') return e.target.blur();
    if (e.key !== 'Enter' || e.isComposing) return;
    const text = e.target.value.trim(), now = Date.now();
    if (text) { if (next - now > 2000) return; next = Math.max(next, now); setTimeout(() => socket.emit('chat', text), next - now); next += 700; }
    e.target.value = ''; e.target.blur();
  };
  $('say').onfocus = wake; document.fonts?.load('600 14px Sora'); // names above heads are drawn on the canvas, so have the font ready
  addEventListener('keydown', e => { if (e.code === OB.keys.Enter && net.mode === 'global' && $('menu').hidden && e.target.tagName !== 'INPUT') { e.preventDefault(); OB.input.keys.clear(); $('say').focus(); } });
})();
