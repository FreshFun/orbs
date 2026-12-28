// Time trials: race the clock alone on a race map, with up to 10 ghosts (other people's best runs, or your own).
// The server times every run and keeps the recordings; this file is the screen, the ghosts, the clock and the results.
(() => {
  const $ = id => document.getElementById(id), U = OB.ui, net = OB.net, socket = U.socket;
  const MOST = 10, REC = 4; // most ghosts at once; a recording holds the position every 4 steps
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const fmt = (t, d = 3) => { const m = Math.floor(t / 60), s = (t - m * 60).toFixed(d); return m ? `${m}:${s.padStart(d + 3, '0')}` : s; };
  const gap = d => (d > 0 ? '+' : d < 0 ? '−' : '±') + fmt(Math.abs(d)), nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const el = (tag, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  let map = Math.min(OB.tracks.length - 1, Math.max(0, Math.floor(+get('trialMap')) || 0)), board = null, picked = new Set(), runNo = 0;
  let ghostly = get('ghosts') !== 'off'; // Ghost orbs: on = see-through, off = the others look real, with trails, effects and hooks
  let run = null; // the trial being played: its ghosts, your best time, whether the start countdown is still going

  // ---- the screen where you pick a map and who to race
  const cards = OB.tracks.map((t, i) => { const b = document.createElement('button'); b.append(U.mapCard(t)); b.onclick = () => { map = i; put('trialMap', i); load(); }; $('maps').append(b); return b; });
  const load = (keep = false) => {
    if (!keep) { picked = new Set(); board = null; }
    draw(); const asked = map;
    socket?.emit('trials', map, d => {
      if (asked !== map) return; // picked another map while this was loading
      const first = !board; board = d;
      if (first && !keep && d.mine) picked.add(d.mine[0]); // your own best run is the usual rival
      draw();
    });
  };
  const toggle = name => { if (!picked.delete(name)) { if (picked.size >= MOST) { $('trialNote').textContent = `You can race up to ${MOST} at once. Take one off first.`; return; } picked.add(name); } draw(); };
  const draw = () => {
    cards.forEach((b, i) => { b.setAttribute('aria-pressed', i === map); b.firstChild.classList.toggle('won', i === map); });
    $('trialNote').textContent = ''; $('timesMap').textContent = OB.tracks[map].name; $('picked').textContent = `Racing ${picked.size} / ${MOST}`;
    $('trialGo').querySelector('span').textContent = picked.size ? `Race ${picked.size}` : 'Go solo';
    const mine = board?.mine, rows = board?.rows || [];
    $('myTime').textContent = !board ? 'Loading…' : mine ? `Your best: ${fmt(mine[1])} (${nth(board.place)} of ${board.total})` : rows.length ? 'You have no time here yet. Pick who to race, or go solo to set one.' : 'Nobody has a time here yet. Be the first!';
    $('quick').hidden = rows.length < 2; $('pickNear').hidden = !mine;
    const list = rows.map((row, i) => [i + 1, row]); if (mine && !rows.some(q => q[4])) list.unshift([board.place, mine]); // too far down for the list
    $('timeList').replaceChildren(...list.map(([place, [name, time, skin, boss, me]]) => {
      const li = document.createElement('li'), b = document.createElement('button'), s = OB.skinOf(skin), who = el('span', '', `who ${OB.roleClass(boss)}`.trim());
      if (boss) who.append(U.gem(boss)); who.append(me ? `${name} (you)` : name);
      b.append(el('i', place), U.pic(s.icon || s.img, 'ball', ''), who, el('small', mine && !me ? gap(time - mine[1]) : '', time < mine?.[1] ? 'ahead' : ''), el('b', fmt(time)));
      b.setAttribute('aria-pressed', picked.has(name)); b.className = me ? 'pick me' : 'pick'; b.onclick = () => toggle(name);
      const see = el('button', '▶\uFE0E', 'see'); see.append(el('span', ' Watch')); see.setAttribute('aria-label', `Watch ${name}'s run`); see.onclick = () => { $('trialNote').textContent = ''; net.watch.open(map, name, error => { $('trialNote').textContent = error; }); };
      li.append(b, see); return li;
    }));
  };
  $('pickTop').onclick = () => { picked = new Set(board.rows.slice(0, MOST).map(q => q[0])); draw(); };
  $('pickNear').onclick = () => { const t = board.mine[1]; picked = new Set([...board.rows].sort((a, b) => Math.abs(a[1] - t) - Math.abs(b[1] - t)).slice(0, MOST).map(q => q[0])); draw(); };
  $('pickNone').onclick = () => { picked.clear(); draw(); };

  const showGhostly = () => { $('ghostMode').textContent = `Ghost orbs: ${ghostly ? 'on' : 'off'}`; $('ghostNote').textContent = ghostly ? 'The others are see-through.' : 'The others look real, with trails, effects and hooks.'; };
  $('ghostMode').onclick = () => { ghostly = !ghostly; put('ghosts', ghostly ? 'on' : 'off'); showGhostly(); };
  showGhostly();

  // ---- a run
  const ask = quick => U.hello(() => socket.emit('trial', { map, names: [...picked], id: ++runNo }, d => {
    if (!run && $('trials').hidden) { if (net.mode === 'practice') socket.emit('leave'); return; } // went somewhere else in the meantime
    // a recording's positions are changes: x, y, then how far x and y moved, and so on. The first recordings had nothing else in them
    const ghosts = d.ghosts.map(g => { let x = 0, y = 0; const r = g.path ? JSON.parse(g.path) : [], c = r.p || r, path = []; for (let i = 0; i < c.length; i += 2) path.push([x += c[i], y += c[i + 1]]); return { ...g, path, hooks: r.h || [], drifts: r.d || [], events: r.e || [], trail: [], next: 0, squash: { a: 0, n: 0 } }; });
    clear(); run = { ghosts, best: d.best, id: runNo };
    U.closeAfter(); U.search(false); net.map = d.map; U.setMode('trial'); OB.resume(); count(quick);
  }), error => { $('trialNote').textContent = error; if (run) run.counting = false; });
  // put the ball back at the start and count down: 3 2 1 the first time, quicker when you try again
  const count = quick => {
    const orb = window.__orb, scene = orb.scene.scene.scene, beats = quick ? ['1'] : ['3', '2', '1'], gapMs = quick ? 650 : 1000;
    U.stopRoll(); U.forget(); $('versus').replaceChildren(); $('done').hidden = true;
    run.ghosts.forEach(g => { g.trail.length = g.next = g.squash.n = 0; });
    net.frozen = true; run.counting = true; run.ticks = 0; run.end = null; orb.reset(); orb.prev = null; scene.fx.trail.length = 0; scene.focus = { ...orb.level.spawn };
    beats.forEach((b, i) => U.later(() => U.beat(b), i * gapMs));
    U.later(() => { net.frozen = false; run.counting = false; U.beat('GO!', quick ? '' : 'Race to the orange line'); U.later(() => { $('cd').hidden = true; }, quick ? 700 : 1300); }, beats.length * gapMs);
  };
  const again = () => {
    if (!run || run.counting || (run.end !== null && !run.over)) return; // crossed the line: wait for the time to come in
    if (run.fresh) { if (picked.size < MOST) picked.add($('name').value); run.counting = true; return ask(true); } // you have a new best run, so fetch it
    run.id = ++runNo; run.over = false; socket.emit('again', run.id); count(true);
  };
  let ropes;
  const clear = () => { ropes?.clear(); run?.ghosts.forEach(g => { g.ball?.destroy(); g.label?.destroy(); }); run = null; };

  // which span of a flat list [from, ..., to, from, ..., to] a step falls in, as the index of its start, or -1
  const during = (list, size, step) => { for (let i = 0; i < list.length; i += size) if (step >= list[i] && step < list[i + size - 1]) return i; return -1; };
  // everything a real player's ball shows: trail, drift sparks, boosts, hard landings and the hook
  const real = (g, scene, x, y, sp, now) => {
    const fx = scene.fx, s = OB.skinOf(g.skin); fx.trailFor(g.trail, { x, y }, sp, s.color, s.glow, s.special); g.squash.n *= Math.pow(.82, fx.k);
    while (g.events[g.next]?.[0] <= now) {
      const [step, boost, ex, ey, a, b, speed] = g.events[g.next++];
      if (now - step < 12) boost ? fx.boost({ x: ex, y: ey }, a, b, g) : fx.impact(ex, ey, a, b, speed, g); // giving it a ball keeps sound and shaking off
    }
    if (sp && during(g.drifts, 2, now) >= 0 && Math.random() < .5 * fx.k) fx.burst(x, y + OB.R, 1, 0xffb36b, 3);
    const h = during(g.hooks, 4, now);
    if (fx.beam(g, { x, y }, h >= 0 ? { x: g.hooks[h + 1], y: g.hooks[h + 2] } : null, s)) {} else if (h >= 0) { const t = Math.min(1, (now - g.hooks[h] + 1) / 5), hx = g.hooks[h + 1], hy = g.hooks[h + 2], tx = x + (hx - x) * t, ty = y + (hy - y) * t; ropes.lineStyle(5, 0x6fe7ff, .2).lineBetween(x, y, tx, ty).lineStyle(1.5, 0xffffff, .9).lineBetween(x, y, tx, ty).fillStyle(0xffffff).fillCircle(hx, hy, 4); }
  };

  net.trial = {
    // each step of the game: false stops the ball
    tick(input) { if (input.hit('KeyR')) { again(); return false; } return true; },
    after(orb) {
      if (!run || net.frozen) return;
      run.ticks++; const x = orb.body.position.x, was = orb.prev?.x ?? x, line = OB.tracks[net.map].finish;
      if (x > line) run.end ??= (run.ticks - 1 + Math.max(0, Math.min(1, (line - was) / (x - was)))) / 60; else run.end = null;
    },
    // each frame: move the ghosts and the clock
    draw(scene) {
      if (!run || net.mode !== 'trial') return;
      const now = run.ticks ? run.ticks - (net.frozen ? 0 : 1 - Math.min(1, scene.acc / (1000 / 60))) : 0, me = scene.orb.body.position.x, names = []; let ahead = 0;
      (ropes ||= scene.add.graphics().setDepth(6)).clear();
      for (const g of run.ghosts) {
        const last = g.path.length - 1, at = Math.max(0, Math.min(last, (now - 1) / REC)), i = Math.floor(at), p = g.path[i], q = g.path[Math.min(last, i + 1)], home = now / 60 >= g.time;
        g.x = home ? 1e9 - g.time : p ? p[0] : 0;
        if (run.end !== null ? g.time < run.end : home || g.x > me) ahead++;
        if (!p) continue; // its recording could not be loaded
        if (!g.ball) {
          g.face = scene.add.image(0, 0, OB.skinOf(g.skin).id); g.ball = scene.add.container(p[0], p[1], [g.face]);
          g.label = scene.add.text(0, 0, g.me ? 'Your best' : g.name, { fontFamily: 'Sora, sans-serif', fontStyle: '600', fontSize: '13px', color: OB.nameColor(g.owner), stroke: '#0c1020', strokeThickness: 4 }).setResolution(2).setOrigin(.5);
        }
        const jump = Math.hypot(q[0] - p[0], q[1] - p[1]) > 160, k = jump ? 0 : at - i, x = p[0] + (q[0] - p[0]) * k, y = p[1] + (q[1] - p[1]) * k; // a jump is a fall in a pit: don't slide back
        if (!ghostly) real(g, scene, x, y, jump || net.frozen || at === last ? 0 : Math.hypot(q[0] - p[0], q[1] - p[1]) / REC, now);
        OB.dress(g.face, g.skin, scene.time.now); OB.deform(g.ball, g.face, x, y, jump ? 0 : (q[0] - p[0]) / REC, jump ? 0 : (q[1] - p[1]) / REC, g.squash, x / OB.R);
        let high = y - 34; while (names.some(n => Math.abs(n[0] - x) < 80 && Math.abs(n[1] - high) < 15)) high -= 16; // bunched up: stack the names
        names.push([x, high]); g.ball.setAlpha(!ghostly ? 1 : home ? .15 : .5).setDepth(ghostly ? 5.5 : 6.5);
        g.label.setDepth(ghostly ? 5.5 : 8).setPosition(x, high).setAlpha(now < 20 ? 0 : !ghostly ? 1 : home ? .2 : .75); // they all start on the same spot, so names wait
      }
      const t = run.end ?? run.ticks / 60, place = `${nth(ahead + 1)} of ${run.ghosts.length + 1}`;
      $('clockTime').textContent = fmt(t, run.end === null ? 2 : 3); $('clockNote').textContent = [run.best && `Best ${fmt(run.best)}`, run.ghosts.length && place].filter(Boolean).join('  •  ') || 'Set your first time';
      run.frames = (run.frames || 0) + 1;
      if (run.ghosts.length && run.frames % 8 === 1) { // who is where, from first to last
        const all = [...run.ghosts, { x: run.end !== null ? 1e9 - run.end : me, you: true }].sort((a, b) => b.x - a.x);
        $('pack').replaceChildren(...all.map(g => el('li', g.you ? 'You' : g.me ? 'Your best' : g.name, g.you ? 'me' : OB.roleClass(g.owner))));
      }
    },
    // any other mode started: put everything away
    show(on) { $('clock').hidden = $('pack').hidden = !on; $('pack').replaceChildren(); $('done').hidden = true; if (!on) clear(); },
    // the menu was opened: a trial has nobody waiting, so it just ends
    quit() { socket.emit('leave'); U.setMode('practice'); this.back(); },
    back() { U.view('trials'); load(true); },
    fmt, nth, during // for watch.js
  };

  socket?.on('trialend', d => {
    if (!run) return;
    if (d.best) { run.best = d.time; run.fresh = true; }
    if (d.id !== run.id) return; // from a run you already restarted
    net.frozen = true; run.end = d.time; run.over = true; U.stopRoll();
    $('doneTitle').textContent = d.best ? d.old === null ? 'First time set!' : 'New best!' : 'Finished'; $('done').className = d.best ? 'best' : '';
    $('doneTime').textContent = fmt(d.time);
    $('doneNote').textContent = [d.old !== null && `${gap(d.time - d.old)} against your best`, d.place && `${d.best ? 'You are' : 'Your best is'} ${nth(d.place)} of ${d.total} on ${OB.tracks[net.map].name}`].filter(Boolean).join('\n');
    const all = [...run.ghosts, { you: true, time: d.time }].sort((a, b) => a.time - b.time || (a.you ? -1 : 1));
    $('doneList').replaceChildren(...(run.ghosts.length ? all : []).map((g, i) => { const li = el('li', '', g.you ? 'me' : ''); li.append(el('i', i + 1), el('span', g.you ? 'You' : g.me ? d.best ? 'Your old best' : 'Your best' : g.name, OB.roleClass(g.owner)), el('small', g.you ? '' : gap(g.time - d.time)), el('b', fmt(g.time))); return li; }));
    $('doneKey').textContent = document.body.classList.contains('touch') ? '' : `Press ${OB.keyName(OB.keys.KeyR)} to try again. It also restarts in the middle of a run.`;
    $('done').hidden = false;
    (d.best ? [523, 659, 784, 1047] : [392, 523]).forEach((f, i) => U.later(() => U.snd(f, .35, 'triangle', .1), i * 110));
  });

  $('trialsTab').onclick = () => { if (!socket) return void ($('status').textContent = 'Online play needs the game server. Run it from the source zip (see README).'); U.hello(); U.view('trials'); load(); };
  $('trialsBack').onclick = () => U.view('home');
  $('trialGo').onclick = () => { if (window.__orb) ask(false); };
  $('doneAgain').onclick = again; $('doneMenu').onclick = () => OB.pause();
})();
