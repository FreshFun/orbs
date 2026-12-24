// Menu actions, client prediction and correction, other players, chat, race UI.
(() => {
  const $ = id => document.getElementById(id);
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const SKINS = [['Chrome', 0x8d99b3, 0xffffff], ['Glass', 0x1c3358, 0xaee4ff], ['Neon', 0x08343a, 0x39ffd0], ['Holographic', 0x3550a8, 0xff9cf0], ['Obsidian', 0x15101c, 0x9a78e0]];
  let skin = +(get('skin') ?? 2) % 5, seq = 0, others = [], layer;
  const hist = new Map(), seen = new Map(), socket = window.io ? io() : null;
  const token = get('token') || crypto.getRandomValues(new Uint32Array(4)).join('-');
  put('token', token); $('name').value = get('name') || '';
  const wear = () => { OB.skin = SKINS[skin]; $('garage').textContent = 'Orb skin: ' + SKINS[skin][0]; };
  wear();
  const hello = () => { put('name', $('name').value); socket?.emit('hello', { name: $('name').value, token, skin }); };
  const msg = (t, ms) => { $('msg').textContent = t; if (ms) setTimeout(() => { if ($('msg').textContent === t) $('msg').textContent = ''; }, ms); };
  const setMode = m => { net.mode = m; net.frozen = false; others = []; hist.clear(); $('chat').hidden = m !== 'global'; window.__orb.reset(); };

  const net = OB.net = {
    mode: 'practice', frozen: false,
    tick(input) {
      if (this.frozen) return false;
      if (this.mode !== 'practice') socket.emit('in', { n: ++seq, k: [...input.keys], p: [...input.pressed], r: [...input.up], a: [input.aim.x, input.aim.y] });
      return true;
    },
    after(orb) { if (this.mode !== 'practice') { const p = orb.body.position; hist.set(seq, { x: p.x, y: p.y }); } },
    draw(scene) {
      layer ||= scene.add.graphics().setDepth(6); layer.clear();
      if (this.mode === 'spark') layer.lineStyle(4, 0xffb36b, .8).lineBetween(3200, 700, 3200, 1200);
      const live = new Set();
      for (const [id, x, y, s, name, hx, hy] of others) {
        live.add(id);
        let o = seen.get(id);
        if (!o) seen.set(id, o = { x, y, label: scene.add.text(x, y, name, { fontSize: '12px', color: '#e8edff' }).setOrigin(.5).setDepth(8) });
        o.x += (x - o.x) * .35; o.y += (y - o.y) * .35; // interpolate between snapshots
        o.label.setPosition(o.x, o.y - 32);
        if (hx) layer.lineStyle(1.5, 0xffffff, .6).lineBetween(o.x, o.y, hx, hy);
        layer.fillStyle(SKINS[s][1]).fillCircle(o.x, o.y, OB.R).lineStyle(2.5, SKINS[s][2]).strokeCircle(o.x, o.y, OB.R);
      }
      for (const [id, o] of seen) if (!live.has(id)) { o.label.destroy(); seen.delete(id); }
    }
  };

  $('garage').onclick = () => { skin = (skin + 1) % 5; put('skin', skin); wear(); hello(); };
  $('reset').onclick = () => { if (!window.__orb) return; socket?.emit('leave'); setMode('practice'); OB.resume(); };
  if (!socket) { $('global').onclick = $('spark').onclick = $('ranks').onclick = () => { $('status').textContent = 'Online play needs the game server. Run it from the source zip (see README).'; }; return; }

  $('global').onclick = () => { if (!window.__orb) return; hello(); socket.emit('global'); setMode('global'); OB.resume(); };
  $('spark').onclick = () => { if (!window.__orb) return; hello(); setMode('practice'); socket.emit('queue'); $('status').textContent = 'Searching for an opponent… Press Solo practice to cancel.'; };
  $('ranks').onclick = () => { hello(); socket.emit('ranks'); };
  socket.on('ranks', t => $('status').textContent = t);
  socket.on('race', d => {
    setMode('spark'); net.frozen = true; $('status').textContent = ''; OB.resume();
    msg(`vs ${d.vs} (${d.rank}). 3`); setTimeout(() => msg('2'), 1000); setTimeout(() => msg('1'), 2000);
  });
  socket.on('go', () => { net.frozen = false; msg('Go! Race to the orange line', 1500); });
  socket.on('end', d => {
    setMode('practice'); msg(''); OB.pause();
    $('status').textContent = `${d.won ? 'You won' : 'You lost'} ${d.forfeit ? 'by forfeit' : 'in ' + d.time + 's'}. ${d.rank} ${d.r} (${d.delta > 0 ? '+' : ''}${d.delta}). Press Spark to race again.`;
  });
  socket.on('disconnect', () => { if (window.__orb) { setMode('practice'); OB.pause(); } $('status').textContent = 'Lost the server connection.'; });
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
  socket.on('chat', t => { const d = document.createElement('div'); d.textContent = t; $('log').append(d); while ($('log').children.length > 8) $('log').firstChild.remove(); });
  $('say').onkeydown = e => { if (e.key === 'Enter') { socket.emit('chat', e.target.value); e.target.value = ''; e.target.blur(); } };
  addEventListener('keydown', e => { if (e.code === 'Enter' && net.mode === 'global' && e.target.tagName !== 'INPUT') { e.preventDefault(); OB.input.keys.clear(); $('say').focus(); } });
})();
