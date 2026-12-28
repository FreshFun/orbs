// The chess table in Global: sitting down, the big board for the two players, and the small board everyone sees above it.
// The server owns the game (see "The chess table" in server.js); this file only shows it and sends moves.
(() => {
  const $ = id => document.getElementById(id), C = OB.chess, net = OB.net, { socket, snd, pic } = OB.ui;
  const HOLD = 500, NEAR = 85, SLOW = 13; // ms to hold the key; how close and slow you must be, so swinging past with the hook still works
  const spot = OB.level.chess;
  // the pieces, drawn as shapes so they look the same on every device
  const BASE = '<path d="M9 35.500h22v-3q0-2-2.500-2h-17q-2.500 0-2.500 2z"/>';
  const SHAPES = {
    p: '<path d="M20 17c-4 0-5.500 2-3.500 4 .5 3-2 6-5 9.500h17c-3-3.500-5.500-6.500-5-9.500 2-2 .5-4-3.500-4z"/><circle cx="20" cy="12.500" r="5.500"/>',
    r: '<path d="M10.500 7.500h4.700v3.200h2.900V7.500h3.800v3.200h2.900V7.500h4.700v7.300l-3.300 2.700v8.500l3 4.500H10.800l3-4.500v-8.500l-3.300-2.700z"/><path d="M13.800 17.500h12.400"/>',
    n: '<path d="M12.500 30.500c0-6.500 6-8.500 5.500-13-2 .5-3 2-5 3.200-2 1.300-4.300.3-4-2 1.200-2.700 2.700-4.500 3.700-7.200L12 6l4.500 2.700C24.500 7.500 30 14 29.500 30.500z"/><circle cx="17" cy="13" r="1" class="ink"/>',
    b: '<circle cx="20" cy="6" r="2.300"/><path d="M20 8.500c5.200 4 8 8.500 8 12.700 0 3-1.700 4.800-4 5.500l2.500 3.800h-13L16 26.700c-2.300-.7-4-2.500-4-5.500 0-4.200 2.800-8.700 8-12.700z"/><path d="M22.500 13.500l-3.500 6"/>',
    q: '<path d="M8.500 12.500l5 7.500L16 9.500l4 9.500 4-9.500L26.500 20l5-7.500-3 13.500 1.500 4.500H10l1.500-4.500z"/><circle cx="8.300" cy="11" r="2"/><circle cx="15.900" cy="7.800" r="2"/><circle cx="24.100" cy="7.800" r="2"/><circle cx="31.700" cy="11" r="2"/>',
    k: '<path d="M20 3v9M16.200 6.500h7.600"/><path d="M20 14c3-4 10-3.200 11 1.700.8 4-2.500 6.800-3.500 10.800l1.500 4H11l1.500-4c-1-4-4.300-6.800-3.500-10.800C10 10.800 17 10 20 14z"/><path d="M20 14v11"/>'
  };
  const art = {};
  for (const k in SHAPES) for (const white of [true, false]) {
    const [fill, ink] = white ? ['#fbfdff', '#17223f'] : ['#1a2440', '#dbe7ff'];
    art[white ? k.toUpperCase() : k] = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 40 40"><style>.ink{fill:${ink}}</style><g fill="${fill}" stroke="${ink}" stroke-width="1.500" stroke-linejoin="round" stroke-linecap="round">${BASE}${SHAPES[k]}</g></svg>`);
  }
  const texture = p => 'chess-' + (C.isWhite(p) ? 'w' : 'b') + p.toLowerCase();
  OB.pieceArt = Object.keys(art).map(p => ({ id: texture(p), img: art[p] })); // loaded with the orbs in js/main.js
  const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

  let S = null, pos = null, got = 0; // S: the table as the server last sent it, pos: the position on the board, got: when it arrived
  let picked = -1, drag = null, waiting = null, sure = 0; // waiting: a pawn move that still needs a piece picked
  const seat = () => S ? S.seats.findIndex(p => p?.id === socket?.id) : -1;
  const color = i => i === S.game.white ? 'w' : 'b';
  const turnOf = g => pos.turn === 'w' ? g.white : 1 - g.white;
  const flat = (x, y) => (x + y) % 2 ? 'dark' : '';

  const squares = Array.from({ length: 64 }, () => { const b = document.createElement('button'); b.tabIndex = -1; $('chessBoard').append(b); return b; });
  const marks = Array.from({ length: 16 }, (_, i) => { // the numbers down the left side, then the letters along the bottom
    const m = document.createElement('span'), n = i % 8; m.className = (i < 8 ? 'rank' : 'file') + ((i < 8 ? n % 2 : (n + 7) % 2) ? ' dark' : ''); m.style[i < 8 ? 'top' : 'left'] = n * 12.5 + '%'; $('chessMarks').append(m); return m;
  });
  const at = n => seat() >= 0 && S.game && color(seat()) === 'b' ? 63 - n : n; // black sees the board from the other side
  const myTurn = () => { const i = seat(); return i >= 0 && !!S.game && !S.game.over && turnOf(S.game) === i; };
  const WHY = { stalemate: 'Draw: no moves left', pieces: 'Draw: not enough pieces to win', fifty: 'Draw: 50 moves without a capture', repeat: 'Draw: same position 3 times' };
  const result = (o, mine) => {
    if (o.winner === null) return WHY[o.why];
    const how = { checkmate: 'Checkmate! ', time: 'Out of time. ', left: mine === o.winner ? 'They stood up. ' : '', away: 'They took too long. ' }[o.why];
    return how + (mine < 0 ? `${o.name} wins` : mine === o.winner ? 'You win!' : `${o.name} wins`);
  };
  const time = ms => { const s = Math.ceil(Math.max(0, ms) / 1000); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
  const left = i => { const g = S.game; return g.clock[i] - (!g.over && turnOf(g) === i ? performance.now() - got : 0); };

  // Which pieces slide, as [from, to], going from one board to the next. Only for a single move; anything else (a new game) just appears
  const SLIDE = 220, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const slides = (old, now, last) => {
    if (!old || !last || calm() || !old[last[0]] || now[last[0]] || now.filter((p, i) => p !== old[i]).length > 4) return [];
    const [from, to] = last; if (old[from].toLowerCase() !== 'k' || Math.abs(to - from) !== 2) return [last];
    return [last, to > from ? [to + 1, to - 1] : [to - 2, to + 1]]; // castling: the rook too
  };
  let shown = null, placed = false; // the pieces now on the big board; placed: dropped there by hand, so no slide
  const animate = () => {
    const old = shown, list = slides(old, pos.b, S.game?.last); shown = pos.b; if (!list.length) return;
    const x = n => at(n) % 8, y = n => at(n) >> 3, ease = { duration: SLIDE, easing: 'cubic-bezier(.3,.1,.25,1)' };
    if (!placed) for (const [f, t] of list) squares[at(t)].firstChild?.animate([{ zIndex: 4, transform: `translate(${(x(f) - x(t)) * 100}%,${(y(f) - y(t)) * 100}%)` }, { zIndex: 4, transform: 'none' }], ease);
    old.forEach((p, i) => { // a taken piece fades out under the one that takes it
      if (!p || pos.b[i] === p || list.some(([f]) => f === i)) return;
      const gone = pic(art[p], 'gone', ''); squares[at(i)].append(gone); gone.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.6)' }], ease).onfinish = () => gone.remove();
    });
  };

  const paintClocks = () => {
    const me = seat(); if (me < 0) return;
    for (const [id, i] of [['chessThem', 1 - me], ['chessMe', me]]) {
      const [name, clock] = $(id).children, p = S.seats[i], g = S.game;
      name.textContent = p ? p.name + (i === me ? ' (you)' : '') : 'Empty seat'; name.className = OB.roleClass(p?.owner);
      clock.textContent = g ? time(left(i)) : ''; $(id).className = 'seat' + (g && !g.over && turnOf(g) === i ? ' turn' : '') + (g && !g.over && left(i) < 30000 ? ' low' : '');
    }
  };
  const paint = () => {
    const me = seat(), g = S?.game; $('chess').hidden = me < 0; if (me < 0) { shown = null; return; }
    const can = myTurn() && picked >= 0 ? C.moves(pos, picked).map(m => m[1]) : [], king = g && !(g.over && g.over.why !== 'checkmate') && C.inCheck(pos) ? pos.b.indexOf(pos.turn === 'w' ? 'K' : 'k') : -1;
    squares.forEach((el, n) => {
      const i = at(n), p = pos.b[i], own = !!p && !!g && myTurn() && C.isWhite(p) === (pos.turn === 'w');
      el.className = [flat(i % 8, i >> 3), g?.last?.includes(i) && 'last', i === picked && 'picked', i === king && 'check', can.includes(i) && 'can', can.includes(i) && p && 'take', own && 'mine'].filter(Boolean).join(' ');
      el.setAttribute('aria-label', C.name(i) + (p ? `, ${C.isWhite(p) ? 'white' : 'black'} ${NAMES[p.toLowerCase()]}` : ''));
      const img = el.querySelector('img:not(.gone)'); if (!p) img?.remove(); else if (img?.dataset.p !== p) { const now = pic(art[p], '', ''); now.dataset.p = p; now.draggable = false; el.replaceChildren(now); }
    });
    marks.forEach((m, i) => { m.textContent = i < 8 ? C.name(at(i * 8))[1] : C.name(at(48 + i))[0]; }); // black's side counts the other way
    animate(); placed = false;
    const other = S.seats[1 - me], again = g?.over && other;
    $('chessNote').textContent = !g ? 'Waiting for someone to sit down…' : g.over ? result(g.over, me) + (again && g.again[me] ? ' (waiting for them)' : again && g.again[1 - me] ? ' (they want to play again)' : '')
      : (myTurn() ? 'Your turn' : `${other?.name}'s turn`) + (king >= 0 ? '. Check!' : '') + (g.last ? '' : `. You are ${color(me) === 'w' ? 'white' : 'black'}`);
    $('chessAgain').hidden = !again || g.again[me]; $('promo').hidden = !waiting;
    const playing = g && !g.over; if (!playing) sure = 0; $('chessStand').textContent = !playing ? 'Stand up' : sure ? 'Sure? You will lose' : 'Give up'; paintClocks();
  };

  const send = m => {
    const took = pos.b[m[1]]; pos = C.play(pos, m); S.game.last = m.slice(0, 2); picked = -1; waiting = null; // show it right away; the server's answer follows
    knock(took); socket.emit('move', m); paint();
  };
  const knock = took => { snd(took ? 210 : 320, .07, 'triangle', .16); snd(took ? 120 : 170, .09, 'sine', .2); };
  const go = to => { // is this square a legal move for the picked piece?
    const m = picked >= 0 && myTurn() && C.moves(pos, picked).find(q => q[1] === to); if (!m) return false;
    if (!m[2]) { send(m); return true; }
    waiting = m; $('promo').replaceChildren(...['q', 'r', 'b', 'n'].map(k => { const b = document.createElement('button'), p = pos.turn === 'w' ? k.toUpperCase() : k; b.append(pic(art[p], '', NAMES[k])); b.onclick = () => send([m[0], m[1], k]); return b; }));
    paint(); return true;
  };
  // click a piece and then a square, or drag it there
  const under = e => { const n = squares.indexOf(document.elementFromPoint(e.clientX, e.clientY)?.closest?.('button')); return n < 0 ? -1 : at(n); };
  $('chessBoard').addEventListener('pointerdown', e => {
    if (e.button || waiting) return; e.preventDefault();
    const i = under(e); if (i < 0 || go(i)) return;
    const p = pos.b[i], own = p && myTurn() && C.isWhite(p) === (pos.turn === 'w'), was = picked; picked = own ? i : -1; paint();
    if (own) drag = { id: e.pointerId, i, was, x: e.clientX, y: e.clientY, img: squares[at(i)].firstChild, moved: false };
  });
  const drop = () => { if (drag) { drag.held = drag.img.style.transform; drag.img.style.transform = ''; drag.img.classList.remove('up'); } const d = drag; drag = null; return d; };
  addEventListener('pointermove', e => {
    if (e.pointerId !== drag?.id) return; const x = e.clientX - drag.x, y = e.clientY - drag.y;
    if (drag.moved ||= Math.hypot(x, y) > 6) { drag.img.classList.add('up'); drag.img.style.transform = `translate(${x}px,${y}px) scale(1.15)`; }
  });
  addEventListener('pointerup', e => {
    if (e.pointerId !== drag?.id) return; const d = drop(), i = under(e);
    if (i === d.i && !d.moved) { if (d.was === i) { picked = -1; paint(); } return; } // clicking the picked piece again lets go of it
    placed = d.moved; const ok = i >= 0 && go(i); placed = false;
    if (!ok && d.moved && !calm()) d.img.animate([{ zIndex: 5, transform: d.held }, { zIndex: 5, transform: 'none' }], { duration: 180, easing: 'ease-out' }); // not a legal square: glide back
  });
  addEventListener('pointercancel', e => { if (e.pointerId === drag?.id) drop(); });
  $('chessAgain').onclick = () => socket.emit('rematch');
  $('chessStand').onclick = () => {
    if (S?.game && !S.game.over && !sure) { sure = setTimeout(() => { sure = 0; paint(); }, 3000); return paint(); } // standing up loses the game, so ask once
    clearTimeout(sure); sure = 0; socket.emit('stand');
  };

  // sitting down: hold the hook key next to a free seat
  let near = -1, since = 0;
  const sit = () => { if (near >= 0) socket.emit('sit', near); since = 0; };
  $('sit').onclick = sit;
  const look = () => { // the free seat next to you, or -1
    const orb = window.__orb; if (net.mode !== 'global' || !S || !orb || orb.seat || seat() >= 0 || net.tag?.playing || !$('menu').hidden) return -1;
    const p = orb.body.position, v = orb.body.velocity; if (Math.hypot(v.x, v.y) > SLOW || orb.hook) return -1;
    const list = spot.seats.map((q, i) => [S.seats[i] ? Infinity : Math.hypot(p.x - q.x, p.y - q.y), i]).sort((a, b) => a[0] - b[0])[0]; return list[0] < NEAR ? list[1] : -1;
  };

  // the table, and the small board above it that everyone can watch
  const TILE = 24, SMALL = TILE * 8, EDGE = 18, TOP = spot.y - 370, dark = 0x4b6aa3, light = 0xa9bddf;
  let stage = null, drawn = '', seen = null; // seen: the pieces now on the small board
  const spotOf = i => ({ x: spot.x - SMALL / 2 + (i % 8 + .5) * TILE, y: TOP + ((i >> 3) + .5) * TILE });
  const build = scene => {
    const g = scene.add.graphics(), x = spot.x, y = spot.y, b = scene.add.graphics();
    // both are drawn once into a picture, at twice the size so they stay sharp: much cheaper than drawing the shapes every frame
    const boxes = [[g, 'chess-table', x - 170, y - 80, 340, 100], [b, 'chess-wood', x - SMALL / 2 - EDGE - 2, TOP - EDGE - 2, SMALL + EDGE * 2 + 4, SMALL + EDGE * 2 + 4]];
    for (const [shape, , left, top] of boxes) shape.scaleCanvas(2, 2).translateCanvas(-left, -top);
    g.fillStyle(0x6fe7ff, .06).fillEllipse(x, y - 4, 330, 26);
    const block = (cx, top, w, h, r = 4) => g.fillStyle(0x24305c).fillRoundedRect(cx - w / 2, top, w, h, r).lineStyle(1.5, 0x8fb6ff, .8).strokeRoundedRect(cx - w / 2, top, w, h, r);
    for (const s of spot.seats) { block(s.x, y - 32, 8, 28, 1); block(s.x, y - 7, 34, 7, 2); block(s.x, s.y + OB.R, 46, 9); }
    block(x, y - 58, 12, 52, 1); block(x, y - 8, 56, 8, 2); block(x, y - 66, 118, 11);
    for (let i = 0; i < 8; i++) g.fillStyle(i % 2 ? dark : light).fillRect(x - 40 + i * 10, y - 70, 10, 4);
    b.fillStyle(0x0b1630, .95).fillRoundedRect(x - SMALL / 2 - EDGE, TOP - EDGE, SMALL + EDGE * 2, SMALL + EDGE * 2, 8).lineStyle(1.5, 0x7cc8ff, .8).strokeRoundedRect(x - SMALL / 2 - EDGE, TOP - EDGE, SMALL + EDGE * 2, SMALL + EDGE * 2, 8);
    for (let i = 0; i < 64; i++) b.fillStyle(flat(i % 8, i >> 3) ? dark : light).fillRect(x - SMALL / 2 + i % 8 * TILE, TOP + (i >> 3) * TILE, TILE, TILE);
    const [table, wood] = boxes.map(([shape, key, left, top, w, h]) => { shape.generateTexture(key, w * 2, h * 2).destroy(); return scene.add.image(left + w / 2, top + h / 2, key).setDisplaySize(w, h); });
    const style = { fontFamily: 'Sora, sans-serif', fontStyle: '600', fontSize: '15px', color: '#ffffff', stroke: '#0c1020', strokeThickness: 4, align: 'center' };
    const props = scene.add.container(0, 0, [table, scene.add.text(x, y - 108, 'CHESS', { fontFamily: 'Orbitron, sans-serif', fontSize: '24px', color: '#6fb4ff' }).setOrigin(.5).setAlpha(.7)]).setDepth(1).setName('chess');
    const mark = scene.add.graphics(), men = Array.from({ length: 64 }, (_, i) => scene.add.image(spotOf(i).x, spotOf(i).y, texture('p')).setDisplaySize(TILE, TILE).setVisible(false)), note = scene.add.text(x, TOP - EDGE - 6, '', style).setResolution(2).setOrigin(.5, 1);
    const names = Array.from({ length: 16 }, (_, i) => { const n = i % 8, p = i < 8 ? { x: x - SMALL / 2 - EDGE / 2, y: spotOf(n * 8).y } : { x: spotOf(n).x, y: TOP + SMALL + EDGE / 2 }; return scene.add.text(p.x, p.y, i < 8 ? 8 - n : 'abcdefgh'[n], { fontFamily: 'Sora, sans-serif', fontStyle: '600', fontSize: '12px', color: '#cfe0ff' }).setResolution(2).setOrigin(.5); });
    return { scene, props, mark, men, note, sign: props.list[1], board: scene.add.container(0, 0, [wood, ...names, mark, ...men, note]).setDepth(1.5).setName('chess') };
  };

  net.table = {
    show() { S = pos = null; picked = -1; waiting = null; sure = 0; since = 0; near = -1; drop(); OB.input && (OB.input.skip = null); $('chess').hidden = $('sit').hidden = true; },
    // before each step in Global: is the hook key being used to sit down?
    tick(input) {
      near = look();
      if (input.skip && !input.keys.has(input.skip)) input.skip = null;
      if (near >= 0 && !input.skip && input.pressed.has('KeyE')) { input.skip = 'KeyE'; since = performance.now(); }
      if (near < 0 || !input.skip) since = 0;
      else if (since && performance.now() - since >= HOLD) sit();
    },
    draw(scene) {
      const see = scene.cameras.main.worldView, here = scene.track === OB.level && see.x < spot.x + 260 && see.right > spot.x - 260 && see.bottom > TOP - 60 && see.y < spot.y; if (!stage || stage.scene !== scene) { stage = build(scene); drawn = ''; }
      const busy = here && !!S && S.seats.some(Boolean); stage.props.setVisible(here); stage.board.setVisible(busy && $('chess').hidden); stage.sign.setVisible(!busy); // the two players have the big board instead
      if (net.mode !== 'global') near = -1;
      const touch = document.body.classList.contains('touch'), ask = near >= 0 && $('menu').hidden; $('sit').hidden = !ask;
      if (ask) { $('sitText').textContent = touch ? 'Sit down to play chess' : `Hold ${OB.keyName(OB.keys.KeyE)} to sit and play chess`; $('sit').className = since ? 'holding' : ''; }
      if (!busy) return;
      if (!$('chess').hidden) paintClocks();
      const g = S.game, who = S.seats.map(p => p?.name || '…'), text = !g ? `${S.seats.find(Boolean).name} wants to play chess!` : g.over ? result(g.over, -1) : `${who[g.white]} vs ${who[1 - g.white]}`, key = [C.write(pos), g?.last, text].join('|');
      if (key === drawn) return; drawn = key; stage.note.setText(text); stage.mark.clear();
      for (const i of g?.last || []) stage.mark.fillStyle(0xffcd50, .55).fillRect(spot.x - SMALL / 2 + i % 8 * TILE, TOP + (i >> 3) * TILE, TILE, TILE);
      const list = slides(seen, pos.b, g?.last); if (seen?.join() === pos.b.join()) return; seen = pos.b;
      stage.men.forEach((m, i) => { const p = pos.b[i], { x, y } = spotOf(i); scene.tweens.killTweensOf(m); m.setVisible(!!p).setPosition(x, y); if (p) m.setTexture(texture(p)).setDisplaySize(TILE, TILE); });
      for (const [f, t] of list) { const m = stage.men[t]; stage.board.bringToTop(m); m.setPosition(spotOf(f).x, spotOf(f).y); scene.tweens.add({ targets: m, ...spotOf(t), duration: SLIDE, ease: 'Sine.easeOut' }); }
    }
  };

  socket?.on('chess', v => {
    if (net.mode !== 'global') return;
    const old = S, was = pos && C.write(pos), mine = seat(); S = v; got = performance.now(); pos = C.parse(v.game?.at || C.START);
    const g = v.game, me = seat(), now = C.write(pos), fresh = g && !g.last && (!old?.game || old.game.last || old.game.over);
    if (now !== was || g?.over || me !== mine || !g) { picked = -1; waiting = null; drop(); } // a chat or name change must not drop the piece you hold
    if (me >= 0) {
      if (mine < 0) { OB.input.keys.clear(); snd(440, .1, 'triangle'); }
      if (fresh) [392, 523, 659].forEach((f, i) => setTimeout(() => snd(f, .2, 'triangle', .1), i * 90));
      else if (g?.last && old?.game && now !== was) knock((was.match(/[a-z]/gi) || []).length !== (now.match(/[a-z]/gi) || []).length);
      if (g?.over && old?.game && !old.game.over) (g.over.winner === me ? [523, 659, 784] : g.over.winner === null ? [440, 440] : [330, 262, 196]).forEach((f, i) => setTimeout(() => snd(f, .3, 'triangle', .1), 200 + i * 140));
    }
    paint();
  });
})();
