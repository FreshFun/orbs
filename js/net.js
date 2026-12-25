// Menu actions, client prediction and correction, other players, chat, race UI.
(() => {
  const $ = id => document.getElementById(id);
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  let skin = OB.SKINS.find(s => s.id === get('skin')) || OB.SKINS[0], seq = 0, others = [], layer, stage, searching = false;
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
  const hello = () => { put('name', $('name').value); socket?.emit('hello', { name: $('name').value, token, skin: skin.id }); };
  const msg = (t, ms) => { $('msg').textContent = t; if (ms) setTimeout(() => { if ($('msg').textContent === t) $('msg').textContent = ''; }, ms); };
  const setMode = m => { net.mode = m; net.frozen = false; others = []; hist.clear(); for (const b of bubbles.values()) b.text.destroy(); bubbles.clear(); $('chat').hidden = m !== 'global'; OB.setTrack(m === 'spark'); window.__orb.reset(); };

  const net = OB.net = {
    mode: 'practice', frozen: false,
    tick(input) {
      if (this.frozen) return false;
      if (this.mode !== 'practice') socket.emit('in', { n: ++seq, k: [...input.keys], p: [...input.pressed], r: [...input.up], a: [input.aim.x, input.aim.y] });
      return true;
    },
    after(orb) { if (this.mode !== 'practice') { const p = orb.body.position; hist.set(seq, { x: p.x, y: p.y }); } },
    draw(scene) {
      stage = scene;
      layer ||= scene.add.graphics().setDepth(6); layer.clear();
      if (this.mode === 'spark') layer.lineStyle(4, 0xffb36b, .8).lineBetween(OB.race.finish, 30, OB.race.finish, 1200);
      const live = new Set();
      for (const [id, x, y, s, name, hx, hy, vx, vy, angle] of others) {
        live.add(id);
        let o = seen.get(id);
        if (!o) {
          const face = scene.add.image(0, 0, s);
          seen.set(id, o = { x, y, face, ball: scene.add.container(x, y, [face]).setDepth(6.5), squash: { a: 0, n: 0 }, trail: [], label: scene.add.text(x, y, name, { fontSize: '12px', color: '#e8edff' }).setOrigin(.5).setDepth(8) });
        }
        o.x += (x - o.x) * .35; o.y += (y - o.y) * .35; // interpolate between snapshots
        o.label.setPosition(o.x, o.y - 36);
        OB.dress(o.face, s, scene.time.now);
        o.roll = (o.roll ?? angle) + (angle - (o.roll ?? angle)) * .35;
        OB.deform(o.ball, o.face, o.x, o.y, vx, vy, o.squash, o.roll);
        scene.fx.trailFor(o.trail, o, Math.hypot(vx, vy), OB.skinOf(s).color);
        o.squash.n *= Math.pow(.82, scene.fx.k);
        if (hx) layer.lineStyle(1.5, 0xffffff, .6).lineBetween(o.x, o.y, hx, hy);
      }
      for (const [id, o] of seen) if (!live.has(id)) { o.label.destroy(); o.ball.destroy(); seen.delete(id); }
      // speech bubbles follow whoever said them
      for (const [id, b] of bubbles) {
        if (Date.now() > b.until) { b.text?.destroy(); bubbles.delete(id); continue; }
        b.text ||= scene.add.text(0, 0, b.said, { fontSize: '14px', color: '#e8f3ff', backgroundColor: '#0b2a54', align: 'center', padding: { x: 8, y: 5 }, wordWrap: { width: 200, useAdvancedWrap: true } }).setOrigin(.5, 1).setDepth(9).setResolution(2);
        const mine = id === socket.id, o = mine ? scene.orb.body.position : seen.get(id);
        b.text.setVisible(!!o);
        if (o) b.text.setPosition(o.x, o.y - (mine ? 32 : 48));
      }
    }
  };

  const view = v => { for (const id of ['home', 'orbs', 'board']) $(id).hidden = id !== v; };
  $('orbsTab').onclick = () => view('orbs');
  $('back').onclick = $('boardBack').onclick = () => view('home');
  if (!socket) { $('global').onclick = $('spark').onclick = $('ranks').onclick = () => { $('status').textContent = 'Online play needs the game server. Run it from the source zip (see README).'; }; return; }

  // the Race button doubles as "Cancel" while matchmaking
  const search = v => { searching = v; $('spark').querySelector('span').textContent = v ? 'Cancel' : 'Race'; $('status').textContent = v ? 'Searching for an opponent…' : ''; };
  $('global').onclick = () => { if (!window.__orb) return; search(false); hello(); socket.emit('global'); setMode('global'); OB.resume(); };
  $('spark').onclick = () => {
    if (!window.__orb) return;
    if (searching) { socket.emit('leave'); return search(false); }
    hello(); setMode('practice'); search(true); socket.emit('queue');
  };
  const fill = (id, rows) => $(id).replaceChildren(...(rows.length ? rows : [['Nobody yet', '']]).map(([name, value]) => {
    const li = document.createElement('li'), v = document.createElement('span');
    v.textContent = value; li.append(name, v); return li;
  }));
  $('ranks').onclick = () => { hello(); view('board'); $('mine').textContent = 'Loading…'; socket.emit('board'); };
  socket.on('board', d => { fill('topRank', d.ranked); fill('topTime', d.time); $('mine').textContent = d.mine; });
  socket.on('count', n => $('count').textContent = 'Players online: ' + n);
  socket.on('race', d => {
    search(false); setMode('spark'); net.frozen = true; OB.resume();
    msg(`vs ${d.vs} (${d.rank}). 3`); setTimeout(() => msg('2'), 1000); setTimeout(() => msg('1'), 2000);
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
    const h = hist.get(me.n), orb = window.__orb, M = orb.M;
    if (!h) return;
    const ex = me.x - h.x, ey = me.y - h.y, err = Math.hypot(ex, ey);
    for (const n of hist.keys()) if (n <= me.n) hist.delete(n);
    if (err < 2) return;
    const k = err > 80 ? 1 : .2, p = orb.body.position;
    M.Body.setPosition(orb.body, { x: p.x + ex * k, y: p.y + ey * k });
    if (k === 1) M.Body.setVelocity(orb.body, { x: me.vx, y: me.vy });
    for (const q of hist.values()) { q.x += ex * k; q.y += ey * k; }
  });
  socket.on('chat', ({ id, name, text }) => {
    if (net.mode !== 'global') return;
    bubbles.get(id)?.text?.destroy();
    bubbles.set(id, { said: text, until: Date.now() + 4000 + text.length * 40 });
    const d = document.createElement('div'); d.textContent = `${name}: ${text}`; $('log').append(d); while ($('log').children.length > 8) $('log').firstChild.remove(); });
  $('say').onkeydown = e => { if (e.key === 'Enter') { socket.emit('chat', e.target.value); e.target.value = ''; e.target.blur(); } };
  addEventListener('keydown', e => { if (e.code === 'Enter' && net.mode === 'global' && e.target.tagName !== 'INPUT') { e.preventDefault(); OB.input.keys.clear(); $('say').focus(); } });
})();
