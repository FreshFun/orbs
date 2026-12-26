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

  const paintClocks = () => {
    const me = seat(); if (me < 0) return;
    for (const [id, i] of [['chessThem', 1 - me], ['chessMe', me]]) {
      const [name, clock] = $(id).children, p = S.seats[i], g = S.game;
      name.textContent = p ? p.name + (i === me ? ' (you)' : '') : 'Empty seat'; name.className = p?.owner ? 'boss' : '';
      clock.textContent = g ? time(left(i)) : ''; $(id).className = 'seat' + (g && !g.over && turnOf(g) === i ? ' turn' : '') + (g && !g.over && left(i) < 30000 ? ' low' : '');
    }
  };
  const paint = () => {
    const me = seat(), g = S?.game; $('chess').hidden = me < 0; if (me < 0) return;
    const can = myTurn() && picked >= 0 ? C.moves(pos, picked).map(m => m[1]) : [], king = g && !(g.over && g.over.why !== 'checkmate') && C.inCheck(pos) ? pos.b.indexOf(pos.turn === 'w' ? 'K' : 'k') : -1;
    squares.forEach((el, n) => {
      const i = at(n), p = pos.b[i], own = !!p && !!g && myTurn() && C.isWhite(p) === (pos.turn === 'w');
      el.className = [flat(i % 8, i >> 3), g?.last?.includes(i) && 'last', i === picked && 'picked', i === king && 'check', can.includes(i) && 'can', can.includes(i) && p && 'take', own && 'mine'].filter(Boolean).join(' ');
      el.setAttribute('aria-label', C.name(i) + (p ? `, ${C.isWhite(p) ? 'white' : 'black'} ${NAMES[p.toLowerCase()]}` : ''));
      const img = el.firstChild; if (!p) img?.remove(); else if (img?.dataset.p !== p) { const now = pic(art[p], '', ''); now.dataset.p = p; now.draggable = false; el.replaceChildren(now); }
    });
    const other = S.seats[1 - me], again = g?.over && other;
    $('chessNote').textContent = !g ? 'Waiting for someone to sit down…' : g.over ? result(g.over, me) + (again && g.again[me] ? ' Waiting for them…' : again && g.again[1 - me] ? ' They want to play again!' : '')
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
  const drop = () => { if (drag) { drag.img.style.transform = ''; drag.img.classList.remove('up'); } const d = drag; drag = null; return d; };
  addEventListener('pointermove', e => {
    if (e.pointerId !== drag?.id) return; const x = e.clientX - drag.x, y = e.clientY - drag.y;
    if (drag.moved ||= Math.hypot(x, y) > 6) { drag.img.classList.add('up'); drag.img.style.transform = `translate(${x}px,${y}px) scale(1.15)`; }
  });
  addEventListener('pointerup', e => {
    if (e.pointerId !== drag?.id) return; const d = drop(), i = under(e);
    if (i === d.i) { if (!d.moved && d.was === i) { picked = -1; paint(); } } else if (i >= 0) go(i); // clicking the picked piece again lets go of it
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
    const orb = window.__orb; if (net.mode !== 'global' || !S || !orb || orb.seat || seat() >= 0 || !$('menu').hidden) return -1;
    const p = orb.body.position, v = orb.body.velocity; if (Math.hypot(v.x, v.y) > SLOW || orb.hook) return -1;
    const list = spot.seats.map((q, i) => [S.seats[i] ? Infinity : Math.hypot(p.x - q.x, p.y - q.y), i]).sort((a, b) => a[0] - b[0])[0]; return list[0] < NEAR ? list[1] : -1;
  };

  // the table, and the small board above it that everyone can watch
  const TILE = 24, SMALL = TILE * 8, TOP = spot.y - 370, dark = 0x4b6aa3, light = 0xa9bddf;
  let stage = null, drawn = '';
  const build = scene => {
    const g = scene.add.graphics(), x = spot.x, y = spot.y, b = scene.add.graphics();
    g.fillStyle(0x6fe7ff, .06).fillEllipse(x, y - 4, 330, 26);
    const block = (cx, top, w, h, r = 4) => g.fillStyle(0x24305c).fillRoundedRect(cx - w / 2, top, w, h, r).lineStyle(1.5, 0x8fb6ff, .8).strokeRoundedRect(cx - w / 2, top, w, h, r);
    for (const s of spot.seats) { block(s.x, y - 32, 8, 28, 1); block(s.x, y - 7, 34, 7, 2); block(s.x, s.y + OB.R, 46, 9); }
    block(x, y - 58, 12, 52, 1); block(x, y - 8, 56, 8, 2); block(x, y - 66, 118, 11);
    for (let i = 0; i < 8; i++) g.fillStyle(i % 2 ? dark : light).fillRect(x - 40 + i * 10, y - 70, 10, 4);
    b.fillStyle(0x0b1630, .95).fillRoundedRect(x - SMALL / 2 - 8, TOP - 8, SMALL + 16, SMALL + 16, 8).lineStyle(1.5, 0x7cc8ff, .8).strokeRoundedRect(x - SMALL / 2 - 8, TOP - 8, SMALL + 16, SMALL + 16, 8);
    for (let i = 0; i < 64; i++) b.fillStyle(flat(i % 8, i >> 3) ? dark : light).fillRect(x - SMALL / 2 + i % 8 * TILE, TOP + (i >> 3) * TILE, TILE, TILE);
    const style = { fontFamily: 'Sora, sans-serif', fontStyle: '600', fontSize: '15px', color: '#ffffff', stroke: '#0c1020', strokeThickness: 4, align: 'center' };
    const props = scene.add.container(0, 0, [g, scene.add.text(x, y - 108, 'CHESS', { fontFamily: 'Orbitron, sans-serif', fontSize: '24px', color: '#6fb4ff' }).setOrigin(.5).setAlpha(.7)]).setDepth(1);
    const mark = scene.add.graphics(), men = Array.from({ length: 64 }, (_, i) => scene.add.image(x - SMALL / 2 + (i % 8 + .5) * TILE, TOP + ((i >> 3) + .5) * TILE, texture('p')).setDisplaySize(TILE, TILE).setVisible(false)), note = scene.add.text(x, TOP - 14, '', style).setResolution(2).setOrigin(.5, 1);
    return { scene, props, mark, men, note, sign: props.list[1], board: scene.add.container(0, 0, [b, mark, ...men, note]).setDepth(1.5) };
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
      const here = scene.track === OB.level; if (!stage || stage.scene !== scene) { stage = build(scene); drawn = ''; }
      const busy = here && !!S && S.seats.some(Boolean); stage.props.setVisible(here); stage.board.setVisible(busy); stage.sign.setVisible(!busy);
      if (net.mode !== 'global') near = -1;
      const touch = document.body.classList.contains('touch'), ask = near >= 0 && $('menu').hidden; $('sit').hidden = !ask;
      if (ask) { $('sitText').textContent = touch ? 'Sit down to play chess' : `Hold ${OB.keyName(OB.keys.KeyE)} to sit and play chess`; $('sit').className = since ? 'holding' : ''; }
      if (!busy) return;
      if (!$('chess').hidden) paintClocks();
      const g = S.game, who = S.seats.map(p => p?.name || '…'), text = !g ? `${S.seats.find(Boolean).name} wants to play chess!` : g.over ? result(g.over, -1) : `${who[g.white]} vs ${who[1 - g.white]}`, key = [C.write(pos), g?.last, text].join('|');
      if (key === drawn) return; drawn = key; stage.note.setText(text); stage.mark.clear();
      for (const i of g?.last || []) stage.mark.fillStyle(0xffcd50, .55).fillRect(spot.x - SMALL / 2 + i % 8 * TILE, TOP + (i >> 3) * TILE, TILE, TILE);
      stage.men.forEach((m, i) => { const p = pos.b[i]; m.setVisible(!!p); if (p) m.setTexture(texture(p)).setDisplaySize(TILE, TILE); });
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
