// Tag in Global: joining at the pad, the glow around whoever is IT, the arrows, and the panel with the time and the list.
// The server runs the game and decides who got tagged (see "Tag in Global" in server.js); this file only shows it.
(() => {
  const $ = id => document.getElementById(id), net = OB.net, U = OB.ui, { socket, snd, nameTag } = U, pad = OB.level.tag;
  const HOLD = 500, NEAR = 80, SLOW = 7; // ms to hold the key; how close and slow you must be, so swinging or rolling past with the hook still works
  const RED = 0xff3b4e, YELLOW = 0xffd23f, BLUE = 0x6fe7ff;
  let V = null, got = 0, near = -1, since = 0, safe = null, safeTo = 0, beaten = 0; // V: the game as the server last sent it, got: when it arrived
  let result = null, resultEnd = 0, stage = null, drawn = ''; // result: how the last round went, shown until resultEnd
  const mine = () => socket?.id, passed = () => performance.now() - got;
  const row = id => V?.game?.list.find(r => r[0] === id), playing = () => !!row(mine()), inLine = () => !!V?.line.some(r => r[0] === mine());
  const isIt = id => !!V?.game && V.game.it === id;
  const spent = r => r[3] + (isIt(r[0]) ? Math.max(0, Math.min(passed(), V.game.left)) : 0); // ms as IT
  const clock = ms => { const s = Math.ceil(Math.max(0, ms) / 1000); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
  const people = n => n === 1 ? '1 player' : `${n} players`;
  const names = list => list.length > 4 ? `${list.slice(0, 3).join(', ')} and ${list.length - 3} others` : list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;

  // the panel: the time, one line of text, and everyone in the round with the least time as IT first
  const fill = (rows, best) => {
    const top = [...rows].sort((a, b) => a[3] - b[3]), shown = top.slice(0, 6), me = top.find(r => r[0] === mine()); if (me && !shown.includes(me)) shown[5] = me;
    $('tagList').replaceChildren(...shown.map(r => {
      const li = document.createElement('li'), t = document.createElement('span'); t.textContent = `${Math.floor(r[3] / 1000)}s`;
      li.className = [r[0] === mine() && 'me', !best && isIt(r[0]) && 'it', best?.includes(r[0]) && 'best'].filter(Boolean).join(' '); li.append(nameTag(r[1], r[2]), t); return li;
    }));
  };
  const paint = () => {
    if (result && performance.now() > resultEnd) result = null;
    const g = playing() && V.game, line = inLine(), left = V?.start == null ? null : V.start - passed(), show = !!(g || line || result);
    let time = '', text = '', rows = [];
    if (g) { time = clock(g.left - passed()); text = isIt(mine()) ? "You're IT! Tag someone" : `${row(g.it)[1]} is IT. Run!`; rows = g.list.map(r => [r[0], r[1], r[2], spent(r)]); }
    else if (line) { time = left === null ? 'Tag' : clock(left); text = V.game ? "You're in the next round" : left === null ? 'Waiting for one more player' : `${people(V.line.length)}. Get ready!`; }
    else if (result) {
      const win = result.win, others = result.list.filter(r => win.includes(r[0]) && r[0] !== mine()).sort((a, b) => a[0].startsWith('bot') - b[0].startsWith('bot')).map(r => r[1]), me = win.includes(mine());
      time = !result.full ? 'Round over' : me && !others.length ? 'You win!' : `${names([...(me ? ['You'] : []), ...others])} win${me || others.length > 1 ? '' : 's'}!`; text = result.full ? 'Least time as IT wins' : 'Everyone else left'; rows = result.full ? result.list : [];
    }
    const key = [show, time, text, isIt(mine()), !!result, line, rows.map(r => [r[0], r[1], isIt(r[0]), Math.floor(r[3] / 1000)])].join('|'); if (key === drawn) return; drawn = key;
    $('tagBox').hidden = !show; $('tagBox').className = g ? isIt(mine()) ? 'it' : 'run' : result && !line ? 'over' : '';
    $('tagTime').textContent = time; if ($('tagLine').textContent !== text) $('tagLine').textContent = text; fill(rows, !g && !line ? result?.win : null);
    $('tagAgain').hidden = !!(g || line || !result); $('tagLeave').textContent = g || line ? 'Leave tag' : 'Close';
  };
  $('tagAgain').onclick = () => { result = null; socket.emit('tagjoin', true); };
  $('tagLeave').onclick = () => { if (playing() || inLine()) socket.emit('tagleave'); result = null; paint(); };

  // joining: hold the hook key on the pad
  const join = () => { if (near >= 0) socket.emit('tagjoin'); since = 0; };
  $('tagJoin').onclick = join;
  const look = () => {
    const orb = window.__orb; if (net.mode !== 'global' || !V || !orb || orb.seat || orb.hook || !$('menu').hidden || playing() || inLine()) return -1;
    const p = orb.body.position, v = orb.body.velocity; return Math.hypot(v.x, v.y) < SLOW && Math.hypot(p.x - pad.x, p.y - (pad.y - OB.R)) < NEAR ? 0 : -1;
  };

  const build = scene => {
    const g = scene.add.graphics().setDepth(1).setName('tag'), x = pad.x, y = pad.y, style = { fontFamily: 'Sora, sans-serif', fontStyle: '600', fontSize: '15px', color: '#ffffff', stroke: '#0c1020', strokeThickness: 4 };
    g.fillStyle(YELLOW, .07).fillEllipse(x, y - 4, 220, 34).fillStyle(0x3a3216).fillRoundedRect(x - 72, y - 7, 144, 7, 3).lineStyle(1.5, YELLOW, .9).strokeRoundedRect(x - 72, y - 7, 144, 7, 3);
    const beam = scene.add.graphics().setDepth(1).setBlendMode('ADD').setName('tag'); // light rising from the pad
    beam.fillGradientStyle(YELLOW, YELLOW, YELLOW, YELLOW, 0, 0, .22, .22).fillRect(x - 66, y - 87, 132, 80);
    const sign = scene.add.text(x, y - 112, 'TAG', { fontFamily: 'Orbitron, sans-serif', fontSize: '24px', color: '#ffd23f' }).setOrigin(.5).setAlpha(.8).setDepth(1).setName('tag');
    const note = scene.add.text(x, y - 136, '', style).setResolution(2).setOrigin(.5, 1).setDepth(1.5).setName('tag');
    const halo = scene.add.image(0, 0, OB.light(scene)).setDisplaySize(OB.R * 7, OB.R * 7).setTint(RED).setBlendMode('ADD').setDepth(5.8).setVisible(false);
    const label = scene.add.text(0, 0, 'IT', { fontFamily: 'Orbitron, sans-serif', fontSize: '20px', color: '#ffffff', stroke: '#e0142c', strokeThickness: 6 }).setResolution(2).setOrigin(.5).setDepth(8.5).setVisible(false);
    return { scene, props: [g, beam, sign, note], beam, note, halo, label, over: scene.add.graphics().setDepth(8) };
  };
  // an arrow at the edge of the screen, pointing at someone who is out of view
  const arrow = (g, cam, to, color) => {
    const w = cam.worldView, z = 1 / cam.zoom, x = w.centerX, y = w.centerY, dx = to.x - x, dy = to.y - y, k = Math.min((w.width / 2 - 34 * z) / Math.abs(dx || 1), (w.height / 2 - 34 * z) / Math.abs(dy || 1)); if (k >= 1) return;
    const a = Math.atan2(dy, dx), px = x + dx * k, py = y + dy * k, at = (r, t) => [px + Math.cos(a + t) * r * z, py + Math.sin(a + t) * r * z];
    g.fillStyle(0x0c1020, .7).fillTriangle(...at(23, 0), ...at(21, 2.4), ...at(21, -2.4)).fillStyle(color, .95).fillTriangle(...at(17, 0), ...at(15, 2.4), ...at(15, -2.4));
  };
  const say = (text, cls) => { U.msg(text, 2000); $('msg').className = cls; };

  net.tag = {
    get playing() { return playing(); }, isIt, has: id => !!row(id),
    show() { V = result = safe = null; near = -1; since = beaten = 0; $('tagJoin').hidden = true; $('msg').className = ''; if (window.__orb) __orb.fast = false; paint(); },
    quit() { if (playing() || inLine()) { socket.emit('tagleave'); U.line('You left tag. Join again at the Tag pad.'); } result = null; }, // opening the menu
    // before each step in Global: is the hook key being used to join?
    tick(input) {
      near = look(); if (playing()) input.pressed.delete('KeyR'); // the server doesn't allow it in a round either
      if (input.skip && !input.keys.has(input.skip)) input.skip = null;
      if (near >= 0 && !input.skip && input.pressed.has('KeyE')) { input.skip = 'KeyE'; since = performance.now(); }
      if (near < 0 || !input.skip) since = 0; else if (since && performance.now() - since >= HOLD) join();
    },
    draw(scene) {
      if (!stage || stage.scene !== scene) stage = build(scene);
      const S = stage, cam = scene.cameras.main, see = cam.worldView, on = net.mode === 'global', here = scene.track === OB.level && see.x < pad.x + 200 && see.right > pad.x - 200 && see.bottom > pad.y - 180, g = on && V?.game, now = scene.time.now, over = S.over.clear();
      for (const o of S.props) o.setVisible(here); S.beam.setAlpha(.75 + .25 * Math.sin(now / 400));
      if (!on) near = -1; const ask = near >= 0 && $('menu').hidden; $('tagJoin').hidden = !ask;
      if (ask) { const what = V.game ? 'join the next round of tag' : 'play tag'; $('tagText').textContent = document.body.classList.contains('touch') ? what[0].toUpperCase() + what.slice(1) : `Hold ${OB.keyName(OB.keys.KeyE)} to ${what}`; $('tagJoin').className = since ? 'holding' : ''; }
      if (here) { const text = !on || !V ? '' : V.game ? `${people(V.game.list.length)}, ${clock(V.game.left - passed())} left` : V.start !== null ? `${people(V.line.length)}, starts in ${Math.ceil(Math.max(0, V.start - passed()) / 1000)}` : V.line.length ? `${V.line[0][1]} wants to play!` : ''; if (S.note.text !== text) S.note.setText(text); }
      if (on) paint();
      // 3, 2, 1 for the people in line
      const left = on && V && V.start !== null && inLine() ? Math.ceil((V.start - passed()) / 1000) : 0;
      if (left > 0 && left <= 3 && left !== beaten && $('menu').hidden) { beaten = left; $('versus').replaceChildren(); U.beat(String(left)); } else if (left > 3) beaten = 0;
      // the people in the round: a ring around each ball, and a red glow around IT
      const it = g && net.spot(g.it); S.halo.setVisible(!!it); S.label.setVisible(!!it); if (!g) return;
      const me = mine(), chased = playing() && isIt(me), big = (id, at) => OB.R * ((id === me ? window.__orb.size : at.size) || 1), mid = see.centerX;
      const close = new Set(chased ? g.list.map(([id]) => [id, net.spot(id)]).filter(([, q]) => q).sort(([, a], [, b]) => Math.hypot(a.x - mid, a.y - see.centerY) - Math.hypot(b.x - mid, b.y - see.centerY)).slice(0, 7).map(([id]) => id) : []); // with a crowd, arrows only to the nearest ones
      for (const [id] of g.list) {
        const at = net.spot(id); if (!at) continue;
        const red = isIt(id), free = id === safe && performance.now() < safeTo; // free: just tagged someone, so can't be tagged back yet
        over.lineStyle(red ? 3 : 2, red ? RED : free ? BLUE : YELLOW, red ? .95 : free ? .4 + .5 * Math.sin(now / 60) ** 2 : .75).strokeCircle(at.x, at.y, big(id, at) + (red ? 6 : 5));
        if (id !== me && (close.has(id) || (red && playing()))) arrow(over, cam, at, red ? RED : YELLOW);
      }
      if (it) { S.halo.setPosition(it.x, it.y).setDisplaySize(big(g.it, it) * 7, big(g.it, it) * 7).setAlpha(.8 + .2 * Math.sin(now / 130)); S.label.setPosition(it.x, it.y - (g.it === me ? 22 : 40) - big(g.it, it)); }
    }
  };

  const tune = (list, type = 'triangle', vol = .1) => list.forEach((f, i) => setTimeout(() => snd(f, .2, type, vol), i * 90));
  socket?.on('tag', v => {
    if (net.mode !== 'global') return;
    const old = V, was = old?.game, me = mine(), before = playing(), counting = old && old.start !== null && inLine(); V = v; got = performance.now();
    if (!v.game) safe = null;
    if (counting && v.start === null && !v.game) $('cd').hidden = true; // someone left during the countdown
    if (v.line.some(r => r[0] === me)) result = null;
    if (v.game && old) {
      const it = v.game.it, at = net.spot(it), fx = window.__orb?.scene.fx, name = row(it)?.[1];
      if (!was && playing()) { result = null; $('versus').replaceChildren(); U.beat('GO!', it === me ? "You're IT! Catch someone" : `${name} is IT. Run!`); U.later(() => { $('cd').hidden = true; }, 1600); }
      else if (was && was.it !== it) {
        const still = row(was.it); safe = still ? was.it : null; safeTo = performance.now() + 2000;
        if (still && at && fx) { fx.burst(at.x, at.y, 34, RED, 5); fx.rings.push({ x: at.x, y: at.y, k: .5, life: 1 }); }
        if (it === me) { say("You're IT!", 'it'); tune([330, 220, 165], 'square', .06); if (fx?.shakeOn) fx.scene.cameras.main.shake(160, .004); }
        else if (was.it === me) { say(`You tagged ${name}!`, 'good'); tune([523, 784]); }
        else if (playing()) snd(300, .15, 'triangle', .08);
      }
    }
    if (before && !playing()) { $('msg').textContent = ''; $('cd').hidden = true; }
    paint();
  });
  // a mod who is always IT got someone: they stay IT
  socket?.on('tagged', (by, id) => {
    if (net.mode !== 'global' || !row(id)) return; const at = net.spot(id), fx = window.__orb?.scene.fx, me = mine(); if (at && fx) { fx.burst(at.x, at.y, 34, RED, 5); fx.rings.push({ x: at.x, y: at.y, k: .5, life: 1 }); }
    if (by === me) { say(`You tagged ${row(id)[1]}!`, 'good'); tune([523, 784]); } else if (id === me) { say(`${row(by)?.[1]} tagged you!`, 'it'); tune([330, 220, 165], 'square', .06); }
  });
  socket?.on('tagover', r => {
    if (net.mode !== 'global') return;
    result = r; resultEnd = performance.now() + 20000; if (r.full) tune(r.win.includes(mine()) ? [523, 659, 784, 1047] : [392, 330]); // the panel follows with the next 'tag'
  });
})();
