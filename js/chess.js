// The rules of chess, shared by the server (which decides) and the browser (which shows where a piece can go).
// A position is { b: 64 squares from a8 to h1, turn, castle, ep, half }. White pieces are capitals: P N B R Q K.
OB.chess = (() => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0';
  const LINE = [[1, 0], [-1, 0], [0, 1], [0, -1]], DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ALL = [...LINE, ...DIAG], HOPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const isWhite = p => p === p.toUpperCase(), name = i => 'abcdefgh'[i % 8] + (8 - (i >> 3)), index = s => 'abcdefgh'.indexOf(s[0]) + (8 - s[1]) * 8;
  const on = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8;
  // to and from FEN, the usual way to write a position as text
  const parse = text => {
    const [rows, turn, castle, ep, half] = text.split(' ');
    return { b: [...rows.replace(/\//g, '').replace(/\d/g, n => '.'.repeat(n))].map(c => c === '.' ? null : c), turn, castle: castle === '-' ? '' : castle, ep: ep === '-' ? -1 : index(ep), half: +half || 0 };
  };
  const write = s => `${Array.from({ length: 8 }, (_, y) => s.b.slice(y * 8, y * 8 + 8).map(c => c || '.').join('').replace(/\.+/g, d => d.length)).join('/')} ${s.turn} ${s.castle || '-'} ${s.ep < 0 ? '-' : name(s.ep)} ${s.half}`;

  // is square `at` attacked by white (or black)?
  const attacked = (b, at, white) => {
    const x = at % 8, y = at >> 3, is = (dx, dy, kinds) => { if (!on(x + dx, y + dy)) return false; const p = b[at + dx + dy * 8]; return !!p && isWhite(p) === white && kinds.includes(p.toLowerCase()); };
    const back = white ? 1 : -1; // white pawns hit upwards, so look below for them
    if (is(1, back, 'p') || is(-1, back, 'p') || HOPS.some(([dx, dy]) => is(dx, dy, 'n')) || ALL.some(([dx, dy]) => is(dx, dy, 'k'))) return true;
    return ALL.some(([dx, dy], i) => { for (let n = 1; on(x + dx * n, y + dy * n); n++) if (b[at + (dx + dy * 8) * n]) return is(dx * n, dy * n, i < 4 ? 'rq' : 'bq'); return false; });
  };
  const inCheck = (s, white = s.turn === 'w') => attacked(s.b, s.b.indexOf(white ? 'K' : 'k'), !white);

  // play a move [from, to, promotion] and return the new position
  const play = (s, [from, to, promo]) => {
    const b = [...s.b], p = b[from], white = isWhite(p), kind = p.toLowerCase(), took = b[to]; let ep = -1;
    b[to] = promo ? white ? promo.toUpperCase() : promo : p; b[from] = null;
    if (kind === 'p') {
      if (to === s.ep) b[to + (white ? 8 : -8)] = null; // en passant takes the pawn beside it
      if (Math.abs(to - from) === 16 && [-1, 1].some(d => (to % 8) + d >= 0 && (to % 8) + d < 8 && b[to + d] === (white ? 'p' : 'P'))) ep = (from + to) / 2;
    }
    if (kind === 'k' && Math.abs(to - from) === 2) { const right = to > from; b[to + (right ? -1 : 1)] = b[to + (right ? 1 : -2)]; b[to + (right ? 1 : -2)] = null; } // castling moves the rook too
    const gone = { 0: 'q', 4: 'kq', 7: 'k', 56: 'Q', 60: 'KQ', 63: 'K' }; let castle = s.castle;
    for (const i of [from, to]) for (const c of gone[i] || '') castle = castle.replace(c, '');
    return { b, turn: white ? 'b' : 'w', castle, ep, half: kind === 'p' || took ? 0 : s.half + 1 };
  };

  // every legal move, or only those from one square
  const moves = (s, only = -1) => {
    const out = [], { b } = s, white = s.turn === 'w';
    for (let from = 0; from < 64; from++) {
      const p = b[from]; if (!p || isWhite(p) !== white || (only >= 0 && only !== from)) continue;
      const x = from % 8, y = from >> 3, kind = p.toLowerCase(), add = to => out.push([from, to]);
      if (kind === 'p') {
        const d = white ? -1 : 1, push = to => { if (to < 8 || to > 55) for (const k of 'qrbn') out.push([from, to, k]); else add(to); };
        if (!b[from + d * 8]) { push(from + d * 8); if (y === (white ? 6 : 1) && !b[from + d * 16]) add(from + d * 16); }
        for (const dx of [-1, 1]) if (on(x + dx, y + d)) { const to = from + dx + d * 8; if (b[to] ? isWhite(b[to]) !== white : to === s.ep) push(to); }
        continue;
      }
      const steps = kind === 'n' ? HOPS : kind === 'r' ? LINE : kind === 'b' ? DIAG : ALL, far = 'brq'.includes(kind) ? 8 : 2;
      for (const [dx, dy] of steps) for (let n = 1; n < far && on(x + dx * n, y + dy * n); n++) { const to = from + (dx + dy * 8) * n; if (b[to] && isWhite(b[to]) === white) break; add(to); if (b[to]) break; }
      if (kind === 'k' && !attacked(b, from, !white)) { // castling: nothing in between, and the king never passes an attacked square
        const free = (...list) => list.every(i => !b[i]);
        if (s.castle.includes(white ? 'K' : 'k') && free(from + 1, from + 2) && !attacked(b, from + 1, !white)) add(from + 2);
        if (s.castle.includes(white ? 'Q' : 'q') && free(from - 1, from - 2, from - 3) && !attacked(b, from - 1, !white)) add(from - 2);
      }
    }
    return out.filter(m => !inCheck(play(s, m), white));
  };

  // how a position ends, or null. seen: how often this position has come up
  const ending = (s, seen = 1) => {
    if (!moves(s).length) return inCheck(s) ? 'checkmate' : 'stalemate';
    const left = s.b.filter(p => p && !'Kk'.includes(p));
    if (!left.length || (left.length === 1 && 'NBnb'.includes(left[0]))) return 'pieces'; // nobody can win with this
    return s.half >= 100 ? 'fifty' : seen >= 3 ? 'repeat' : null;
  };
  return { START, parse, write, play, moves, inCheck, ending, isWhite, name, index };
})();
