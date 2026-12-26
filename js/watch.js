// Watching someone's time trial run: the ball follows the recording, and the screen shows which keys they held.
// The server records both (see `record`, `extras` and `keep` in server.js). Nothing here is sent to anyone.
(() => {
  const $ = id => document.getElementById(id), U = OB.ui, net = OB.net, { fmt, nth, during } = net.trial;
  const REC = 4, SPAN = 150, RATES = [[.25, '¼×'], [.5, '½×'], [1, '1×'], [2, '2×']]; // positions are saved every 4 steps; SPAN: steps shown on each side of now
  // what each row and key on screen shows: the saved keys behind it, its place in the little keyboard, and its color
  const SHOWN = [
    { codes: ['KeyA'], name: 'Left', at: '2/1', color: '#6fe7ff' }, { codes: ['KeyD'], name: 'Right', at: '2/3', color: '#6fe7ff' },
    { codes: ['KeyW'], name: 'Up', at: '1/2', color: '#a9b8ff' }, { codes: ['KeyS'], name: 'Down', at: '2/2', color: '#a9b8ff' },
    { codes: ['Space'], name: 'Jump', at: '3/1/4/4', color: '#7dffa0' }, { codes: ['ShiftLeft'], name: 'Boost', at: '1/5', color: '#ffb36b' }, { codes: ['KeyE', 'Mouse'], name: 'Hook', at: '2/5', color: '#ff8ad1' }
  ];
  for (const s of SHOWN) {
    s.box = document.createElement('div'); s.key = document.createElement('span'); s.note = document.createElement('small');
    s.box.style.gridArea = s.at; s.box.style.setProperty('--k', s.color); s.box.append(s.key, s.note); $('watchKeys').append(s.box);
  }
  let run = null, now = 0, playing = false, rate = 1, pen, last; // now: steps since the start of the run; last: what was drawn, so a still picture isn't drawn again

  // when each saved key was down, as [from, to] steps
  const spansOf = (r, end) => {
    const spans = Object.fromEntries(OB.WATCHED.map(k => [k, []]));
    if (r.k) {
      for (let i = 0, step = 0, was = 0; i < r.k.length; i += 2) {
        const keys = r.k[i + 1]; step += r.k[i];
        OB.WATCHED.forEach((k, b) => { const on = keys >> b & 1; if (on === (was >> b & 1)) return; if (on) spans[k].push([step, end + 1]); else spans[k].at(-1)[1] = step; });
        was = keys;
      }
      return spans;
    }
    // An older recording has no keys, but some follow from what happened. A drift gives a kick when it ends, which is saved as
    // a boost too; only real boosts go exactly along the eight directions
    for (let i = 0; i < (r.h || []).length; i += 4) spans.Mouse.push([r.h[i], r.h[i + 3]]);
    for (let i = 0; i < (r.d || []).length; i += 2) spans.KeyS.push([r.d[i], r.d[i + 1]]);
    const straight = v => [0, .71, 1].includes(Math.abs(v));
    for (const [step, boost, , , x, y] of r.e || []) if (boost && straight(x) && straight(y)) spans.ShiftLeft.push([step, step + 8]);
    return spans;
  };
  const held = (k, step) => run.spans[k].some(([a, b]) => step >= a && step < b);
  const prepare = d => {
    const r = JSON.parse(d.path), c = r.p || r, path = []; let x = 0, y = 0;
    for (let i = 0; i < c.length; i += 2) path.push([x += c[i], y += c[i + 1]]);
    // the last position is where they crossed the line, up to 4 steps after the one before it
    const from = REC * (path.length - 2) + 1, end = Math.max(1, from, Math.min(from + REC, Math.ceil(d.time * 60)));
    return { ...d, path, end, old: !r.k, spans: spansOf(r, end), hooks: r.h || [], drifts: r.d || [], events: r.e || [] };
  };
  // where the ball is at a moment, and how fast it goes
  const where = t => {
    const P = run.path, n = P.length - 1, i = Math.max(0, Math.min(n - 1, Math.floor((t - 1) / REC))), a = P[i], b = P[i + 1] || a, from = REC * i + 1;
    const long = Math.max(1, i === n - 1 ? run.end - from : REC), k = Math.max(0, Math.min(1, (t - from) / long));
    const pit = Math.hypot(b[0] - a[0], b[1] - a[1]) > 160; // fell in a pit and came back: don't slide across
    const speed = (p, q, l) => !p || !q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 160 ? [0, 0] : [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    const here = speed(a, b, long), before = i ? speed(P[i - 1], a, REC) : here, next = i < n - 1 ? speed(b, P[i + 2], i === n - 2 ? Math.max(1, run.end - from - REC) : REC) : here;
    const mix = j => k < .5 ? before[j] + (here[j] - before[j]) * (k + .5) : here[j] + (next[j] - here[j]) * (k - .5);
    return { x: a[0] + (b[0] - a[0]) * (pit ? 0 : k), y: a[1] + (b[1] - a[1]) * (pit ? 0 : k), vx: pit ? 0 : mix(0), vy: pit ? 0 : mix(1) };
  };

  const showPlay = () => { $('watchPlay').textContent = playing ? 'Pause' : run && now >= run.end ? 'Again' : 'Play'; };
  const go = t => { now = Math.max(0, Math.min(run.end, t)); showPlay(); };
  const play = on => { if (on && now >= run.end) now = 0; playing = on; showPlay(); };
  const pace = r => { rate = r; [...$('watchRates').children].forEach((b, i) => b.setAttribute('aria-pressed', RATES[i][0] === r)); };
  for (const [r, text] of RATES) { const b = document.createElement('button'); b.textContent = text; b.onclick = () => pace(r); $('watchRates').append(b); }

  // the strip with everything they pressed: now is in the middle, what comes next is on the right
  const roll = () => {
    const c = $('watchRoll'), w = c.clientWidth, h = c.clientHeight, dpr = Math.min(3, devicePixelRatio || 1); if (!w) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    pen ||= c.getContext('2d'); pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.clearRect(0, 0, w, h);
    const left = 50, mid = left + (w - left) / 2, per = (w - left) / 2 / SPAN, high = (h - 16) / SHOWN.length, at = step => mid + (step - now) * per;
    pen.font = '11px Sora, sans-serif'; pen.textBaseline = 'middle';
    for (let s = Math.max(0, Math.ceil((now - SPAN) / 60)); s * 60 <= Math.min(run.end, now + SPAN); s++) {
      const x = at(s * 60); pen.fillStyle = 'rgba(180,200,255,.18)'; pen.fillRect(x, 0, 1, h - 16); pen.fillStyle = '#8fa3c6'; pen.textAlign = 'center'; pen.fillText(s + 's', x, h - 7);
    }
    for (const step of [0, run.end]) { const x = at(step); if (x > left && x < w) { pen.fillStyle = step ? '#ffb36b' : '#8fa3c6'; pen.fillRect(x - 1, 0, 2, h - 16); } }
    SHOWN.forEach((s, i) => {
      const y = i * high; pen.fillStyle = s.color;
      for (const k of s.codes) for (const [a, b] of run.spans[k]) { const x = at(a - 1), long = Math.max(3, (b - a) * per); if (x < w && x + long > left) { pen.globalAlpha = now > a - 1 && now <= b - 1 ? 1 : .65; pen.fillRect(x, y + 2, long, high - 4); } }
      pen.globalAlpha = 1;
    });
    pen.fillStyle = '#0a1226'; pen.fillRect(0, 0, left, h); // the names stay in front of keys that scroll away
    pen.textAlign = 'left'; SHOWN.forEach((s, i) => { pen.fillStyle = s.color; pen.fillText(s.name, 8, i * high + high / 2 + 1); });
    pen.fillStyle = '#fff'; pen.fillRect(mid - 1, 0, 2, h - 16);
  };
  const labels = () => {
    const touch = document.body.classList.contains('touch');
    for (const s of SHOWN) { s.key.textContent = touch ? s.name : s.name === 'Hook' ? 'Click' : OB.keyName(OB.keys[s.codes[0]]); s.note.textContent = touch ? '' : s.name; }
  };
  const paint = speed => {
    const w = $('watchRoll').clientWidth, key = [now, playing, w, $('watchRoll').clientHeight].join(); if (key === last) return; last = key;
    const step = Math.ceil(now); // the keys that made the ball do what it is doing right now
    for (const s of SHOWN) {
      const down = s.codes.filter(k => held(k, step)); s.box.classList.toggle('on', !!down.length);
      if (s.name === 'Hook' && !run.old && down.length && !document.body.classList.contains('touch')) s.key.textContent = down.includes('Mouse') ? 'Click' : OB.keyName(OB.keys.KeyE);
    }
    $('watchTime').textContent = fmt(now >= run.end ? run.time : now / 60, now >= run.end ? 3 : 2); $('watchSpeed').textContent = `Speed ${Math.round(speed * 6)}`;
    $('watchAt').value = Math.round(now); roll();
  };

  net.watch = {
    open(map, name, fail) {
      U.socket.emit('watch', { map, name }, d => {
        if ($('trials').hidden || $('menu').hidden) return; // went somewhere else in the meantime
        if (d.error) return fail(d.error);
        run = prepare(d); now = 0; last = null; labels(); pace(1); play(true);
        U.closeAfter(); U.search(false); U.socket.emit('leave'); net.map = d.map; U.setMode('watch'); OB.resume();
      });
    },
    show(on) {
      $('watch').hidden = $('watchTop').hidden = !on; net.skin = on ? OB.skinOf(run.skin) : null; net.still = false; net.low = 0;
      if (!on) { run = null; playing = false; return; }
      $('watchWho').textContent = `${run.me ? 'Your run' : run.name}  •  ${nth(run.place)} of ${run.total} on ${OB.tracks[run.map].name}`; $('watchWho').className = run.owner ? 'boss' : '';
      $('watchAt').max = run.end; $('watchNote').hidden = !run.old;
      $('watchNote').textContent = 'This run is from before the game saved keys, so only hooks, boosts and drifts are shown. The next best time by this player will show every key.';
      for (const s of SHOWN) s.box.classList.toggle('lost', run.old && !['Down', 'Boost', 'Hook'].includes(s.name)); // not known
    },
    // each frame: put the ball where the recording says. Everything else (camera, trail, rope) follows the ball as always
    pose(scene, dt) {
      if (!run || net.mode !== 'watch') return;
      const { orb, fx } = scene, was = now;
      if (playing) { now = Math.min(run.end, now + dt * .06 * rate); if (now >= run.end) play(false); }
      const p = where(now), M = orb.M.Body, h = during(run.hooks, 4, now);
      net.still = !playing; net.low = innerHeight - $('watch').offsetTop; scene.cameras.main.setBounds(0, 0, scene.track.w, scene.track.h + net.low / scene.cameras.main.zoom);
      M.setPosition(orb.body, p); M.setVelocity(orb.body, { x: p.vx, y: p.vy }); orb.prev = null; orb.angle = p.x / OB.R;
      if (Math.hypot(p.x - scene.focus.x, p.y - scene.focus.y) > 900) scene.focus = { x: p.x, y: p.y }; // skipped ahead: go there at once
      if (h >= 0 && !orb.hook && playing) fx.sound(520, .08, 'triangle');
      orb.hook = h < 0 ? null : { x: run.hooks[h + 1], y: run.hooks[h + 2], t: now - run.hooks[h] + 1 };
      if (playing || now > was) for (const [step, boost, x, y, a, b, speed] of run.events) if (step > was && step <= now) boost ? fx.boost({ x, y }, a, b) : fx.impact(x, y, a, b, speed);
      if (playing && during(run.drifts, 2, now) >= 0 && Math.random() < .5 * dt / 16.7) fx.burst(p.x, p.y + OB.R, 1, 0xffb36b, 3);
      paint(Math.hypot(p.vx, p.vy));
    },
    quit() { U.setMode('practice'); net.trial.back(); }
  };

  $('watchPlay').onclick = () => play(!playing); $('watchLess').onclick = () => go(now - 60); $('watchMore').onclick = () => go(now + 60);
  $('watchAt').oninput = e => go(+e.target.value); $('watchBack').onclick = () => OB.pause();
  addEventListener('keydown', e => {
    if (net.mode !== 'watch' || !run || e.ctrlKey || e.metaKey || e.altKey) return;
    const does = { Space: () => { if (!e.repeat) play(!playing); }, ArrowLeft: () => go(now - 60), ArrowRight: () => go(now + 60), Comma: () => { play(false); go(Math.ceil(now) - 1); }, Period: () => { play(false); go(Math.floor(now) + 1); } }[e.code];
    if (does) { e.preventDefault(); does(); }
  });
})();
