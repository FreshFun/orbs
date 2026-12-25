// Menu actions, client prediction and correction, other players, chat, race UI.
(() => {
  const $ = id => document.getElementById(id);
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  let skin = OB.SKINS.find(s => s.id === get('skin')) || OB.SKINS[0], seq = 0, others = [], layer, stage, searching = false;
  let owner = false, selfTag, pinged = 0;
  const pic = (src, className, alt) => Object.assign(new Image(), { src, className, alt });
  let sent; // the controls sent for the current tick
  const silent = { sound() {}, burst() {}, impact() {}, boost() {} };
  const hist = new Map(), seen = new Map(), bubbles = new Map(), socket = window.io ? io() : null;
  const token = get('token') || crypto.getRandomValues(new Uint32Array(4)).join('-');
  put('token', token); $('name').value = get('name') || '';
  const wear = () => {
    OB.skin = skin;
    $('orbList').replaceChildren(...OB.SKINS.map(s => {
      const b = document.createElement('button'), img = new Image(), label = document.createElement('small');
      b.className = 'orb'; b.setAttribute('aria-pressed', s === skin);
      img.src = s.icon || s.img; img.alt = ''; label.textContent = s === skin ? 'Equipped' : 'Equip';
      b.append(img, s.name, label);
      b.onclick = () => { skin = s; put('skin', s.id); wear(); hello(); };
      return b;
    }));
  };
  wear();
  let nameError = '';
  // the server checks the username first; `then` only runs if it's free
  const hello = then => {
    put('name', $('name').value);
    socket?.emit('hello', { name: $('name').value, token, skin: skin.id }, res => {
      if (res.error) return void ($('status').textContent = nameError = res.error);
      $('name').value = res.name; put('name', res.name);
      if ($('status').textContent === nameError) $('status').textContent = '';
      then?.();
    });
  };
  const msg = (t, ms) => { $('msg').textContent = t; if (ms) setTimeout(() => { if ($('msg').textContent === t) $('msg').textContent = ''; }, ms); };
  // slot-machine roll through the maps, stopping on the one the server picked
  let timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const stopRoll = () => { timers.forEach(clearTimeout); timers = []; $('roll').hidden = true; };
  const card = t => {
    const d = document.createElement('div'), c = document.createElement('canvas'), name = document.createElement('b');
    d.className = 'map'; c.width = 320; c.height = 140; name.textContent = t.name;
    const g = c.getContext('2d'), sx = c.width / t.w, sy = c.height / t.h, color = '#' + t.color.toString(16).padStart(6, '0');
    for (const [x, y, w, h, , slick] of t.solids.slice(4)) { g.fillStyle = slick ? '#ff6b8a' : color; g.fillRect((x - w / 2) * sx, (y - h / 2) * sy, Math.max(3, w * sx), Math.max(3, h * sy)); }
    g.fillStyle = color; g.fillRect(0, 1200 * sy, c.width, 3);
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
  const setMode = m => { stopRoll(); net.mode = m; net.frozen = false; others = []; hist.clear(); for (const b of bubbles.values()) b.text.destroy(); bubbles.clear(); selfTag?.destroy(); selfTag = null; $('chat').hidden = m !== 'global'; OB.setTrack(m === 'spark' ? net.map : null); window.__orb.reset(); };

  const net = OB.net = {
    mode: 'practice', frozen: false, off: { x: 0, y: 0 },
    tick(input) {
      if (this.frozen) return false;
      if (this.mode !== 'practice') socket.emit('in', sent = { n: ++seq, k: [...input.keys], p: [...input.pressed], r: [...input.up], a: [input.aim.x, input.aim.y] });
      return true;
    },
    after(orb) { if (this.mode !== 'practice') hist.set(seq, { input: sent, orb: orb.save() }); },
    draw(scene) {
      stage = scene;
      layer ||= scene.add.graphics().setDepth(6); layer.clear();
      if (this.mode === 'spark') layer.lineStyle(4, 0xffb36b, .8).lineBetween(OB.tracks[this.map].finish, 30, OB.tracks[this.map].finish, 1200);
      const live = new Set();
      for (const [id, x, y, s, name, hx, hy, vx, vy, angle, boss] of others) {
        
        live.add(id);
        let o = seen.get(id);
        if (!o) {
          const face = scene.add.image(0, 0, s);
          seen.set(id, o = { x, y, face, ball: scene.add.container(x, y, [face]).setDepth(6.5), squash: { a: 0, n: 0 }, trail: [], label: scene.add.text(x, y, name, { fontSize: '12px', color: '#e8edff' }).setOrigin(.5).setDepth(8) });
        }
        o.x += (x - o.x) * .35; o.y += (y - o.y) * .35; // interpolate between snapshots
        o.label.setPosition(o.x, o.y - 36);
        if (o.label.text !== name) o.label.setText(name);
        if (boss) { // diamond OWNER badge, then the name, centred together above the ball
          o.badge ||= scene.add.image(0, 0, 'ownerTag').setDisplaySize(80, 20).setDepth(8);
          const w = 84 + o.label.width;
          o.badge.setPosition(o.x - w / 2 + 40, o.y - 36); o.label.x = o.x + w / 2 - o.label.width / 2;
        }
        o.badge?.setVisible(!!boss);
        OB.dress(o.face, s, scene.time.now);
        o.roll = (o.roll ?? angle) + (angle - (o.roll ?? angle)) * .35;
        OB.deform(o.ball, o.face, o.x, o.y, vx, vy, o.squash, o.roll);
        scene.fx.trailFor(o.trail, o, Math.hypot(vx, vy), OB.skinOf(s).color);
        o.squash.n *= Math.pow(.82, scene.fx.k);
        if (hx) layer.lineStyle(1.5, 0xffffff, .6).lineBetween(o.x, o.y, hx, hy);
      }
      for (const [id, o] of seen) if (!live.has(id)) { o.label.destroy(); o.ball.destroy(); o.badge?.destroy(); seen.delete(id); }
      if (owner && net.mode !== 'practice') {
        const q = scene.orb.view || scene.orb.body.position;
        selfTag ||= scene.add.image(0, 0, 'ownerTag').setDisplaySize(80, 20).setDepth(8);
        selfTag.setPosition(q.x, q.y - 38);
      }
      // speech bubbles follow whoever said them
      for (const [id, b] of bubbles) {
        if (Date.now() > b.until) { b.text?.destroy(); bubbles.delete(id); continue; }
        b.text ||= scene.add.text(0, 0, b.said, { fontSize: '14px', color: '#e8f3ff', backgroundColor: '#0b2a54', align: 'center', padding: { x: 8, y: 5 }, wordWrap: { width: 200, useAdvancedWrap: true } }).setOrigin(.5, 1).setDepth(9).setResolution(2);
        const mine = id === socket.id, o = mine ? scene.orb.view || scene.orb.body.position : seen.get(id);
        b.text.setVisible(!!o);
        if (b.typing) b.text.setText('• • •'.slice(0, 1 + 2 * (Math.floor(Date.now() / 300) % 3)).padEnd(5));
        const t = Math.min(1, (Date.now() - b.born) / 220) - 1; // pop in with a little overshoot
        b.text.setScale(1 + 2.7 * t * t * t + 1.7 * t * t);
        if (o) b.text.setPosition(o.x, o.y - (mine && !owner ? 32 : 50));
      }
    }
  };

  const view = v => { for (const id of ['home', 'orbs', 'board']) $(id).hidden = id !== v; };
  $('orbsTab').onclick = () => view('orbs');
  $('back').onclick = $('boardBack').onclick = () => view('home');
  if (!socket) { $('global').onclick = $('spark').onclick = $('ranks').onclick = () => { $('status').textContent = 'Online play needs the game server. Run it from the source zip (see README).'; }; return; }

  // the Race button doubles as "Cancel" while matchmaking
  const search = v => { searching = v; $('spark').querySelector('span').textContent = v ? 'Cancel' : 'Race'; $('status').textContent = v ? 'Searching for an opponent…' : ''; };
  $('name').onchange = () => hello();
  socket.on('named', n => { $('name').value = n; put('name', n); });
  $('global').onclick = () => { if (!window.__orb) return; hello(() => { search(false); socket.emit('global'); setMode('global'); OB.resume(); }); };
  $('spark').onclick = () => {
    if (!window.__orb) return;
    if (searching) { socket.emit('leave'); return search(false); }
    hello(() => { setMode('practice'); search(true); socket.emit('queue'); });
  };
  const fill = (id, rows) => $(id).replaceChildren(...(rows.length ? rows : [['Nobody yet', '']]).map(([name, value, boss]) => {
    const li = document.createElement('li'), v = document.createElement('span');
    v.textContent = value; if (boss) li.append(pic('img/diamond.png', 'gem', 'Owner'));
    li.append(name, v); return li;
  }));
  $('ranks').onclick = () => { hello(); view('board'); $('mine').textContent = 'Loading…'; socket.emit('board'); };
  socket.on('board', d => { fill('topRank', d.ranked); fill('topTime', d.time); $('mine').textContent = d.mine; });
  socket.on('count', n => $('count').textContent = 'Players online: ' + n);
  socket.on('race', d => {
    search(false); net.map = d.map; setMode('spark'); net.frozen = true; msg(''); OB.resume(); roll(d.map);
    [`vs ${d.vs} (${d.rank}). 3`, '2', '1'].forEach((text, i) => later(() => msg(text), OB.MAP_ROLL + i * 1000));
  });
  socket.on('go', () => { net.frozen = false; msg('Go! Race to the orange line', 1500); });
  socket.on('end', d => {
    setMode('practice'); msg(''); OB.pause();
    $('status').textContent = `${d.won ? 'You won' : 'You lost'} ${d.forfeit ? 'by forfeit' : 'in ' + d.time + 's'}. ${d.rank} ${d.r} (${d.delta > 0 ? '+' : ''}${d.delta}). Press Race to race again.`;
  });
  socket.on('disconnect', () => { if (window.__orb) { setMode('practice'); OB.pause(); } search(false); $('count').textContent = 'Players online: –'; view('home'); $('status').textContent = 'Lost the server connection.'; });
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
    if (net.mode === 'practice') return;
    others = list;
    const h = hist.get(me.n)?.orb, s = me.orb, orb = window.__orb;
    if (!h) return;
    for (const n of hist.keys()) if (n <= me.n) hist.delete(n);
    if (Math.hypot(s.x - h.x, s.y - h.y) < .5 && Math.hypot(s.vx - h.vx, s.vy - h.vy) < .5 && !s.hook === !h.hook) return;
    // Wrong guess: go back to the server's state and replay the controls it hasn't seen yet. (Adding the old
    // error to the current speed instead is what used to fling the orb around.)
    const { x, y } = orb.body.position;
    orb.load(s);
    for (const q of hist.values()) { orb.step(OB.toInput(q.input), silent); q.orb = orb.save(); }
    const cx = orb.body.position.x - x, cy = orb.body.position.y - y;
    if (orb.prev) { orb.prev.x += cx; orb.prev.y += cy; }
    if (Math.hypot(cx, cy) < 80) { net.off.x -= cx; net.off.y -= cy; } // ease small corrections in on screen
  });
  const drop = id => { bubbles.get(id)?.text?.destroy(); bubbles.delete(id); };
  const bubble = (id, data) => { drop(id); bubbles.set(id, { born: Date.now(), ...data }); };
  // "• • •" while someone is typing
  const dots = (id, on) => {
    if (!on) { if (bubbles.get(id)?.typing) drop(id); return; }
    if (!bubbles.get(id)?.typing) bubble(id, { typing: true, said: '•' });
    bubbles.get(id).until = Date.now() + 3000;
  };
  const line = (text, boss) => {
    const d = document.createElement('div'); d.className = 'pop';
    if (boss) { d.append(pic('img/owner.png', 'owner', 'Owner')); }
    d.append(text); $('log').append(d); while ($('log').children.length > 8) $('log').firstChild.remove();
  };
  socket.on('you', v => { owner = v; });
  socket.on('notice', line);
  socket.on('typing', ({ id, on }) => { if (net.mode === 'global') dots(id, on); });
  socket.on('chat', ({ id, name, text, owner: boss }) => {
    if (net.mode !== 'global') return;
    bubble(id, { said: text, until: Date.now() + 4000 + text.length * 40 });
    line(`${name}: ${text}`, boss);
  });
  const typing = on => {
    if (net.mode !== 'global') return;
    dots(socket.id, on);
    if (!on) { pinged = 0; socket.emit('typing', false); }
    else if (Date.now() - pinged > 1000) { pinged = Date.now(); socket.emit('typing', true); }
  };
  $('say').oninput = e => typing(!!e.target.value && !e.target.value.startsWith('/'));
  $('say').onblur = () => typing(false);
  $('say').onkeydown = e => { if (e.key === 'Enter') { socket.emit('chat', e.target.value); e.target.value = ''; e.target.blur(); } };
  addEventListener('keydown', e => { if (e.code === 'Enter' && net.mode === 'global' && e.target.tagName !== 'INPUT') { e.preventDefault(); OB.input.keys.clear(); $('say').focus(); } });
})();
