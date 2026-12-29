// The mod menu in Global, for the owner and the admin names. This file only shows the buttons: the server checks who is
// asking and does the work (see "The mod menu" in server.js).
(() => {
  const $ = id => document.getElementById(id), net = OB.net, U = OB.ui, { socket, nameTag } = U;
  if (!socket) return;
  let allowed = false, V = null, picked = null, timer = 0, sure = 0, swapped = 0, drawn = {}; // V: the last answer, picked: id of the chosen player (null = you), sure: until when a second click on Ban counts, swapped: when an orb was last given or taken
  const open = () => !$('mods').hidden, make = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); return e; };
  const button = (text, act, o = {}) => make('button', { onclick: e => { e.currentTarget.blur(); act(); }, ...o }, text); // blur: so Space jumps instead of clicking again
  const ask = d => socket.emit('mod', d, r => { V = r; net.hidden = r.me.hidden; if (r.note) $('modNote').textContent = r.note; if (open()) paint(); });
  const refresh = () => { if (open()) ask({ do: 'list' }); };
  const toggle = on => {
    $('mods').hidden = !on; clearInterval(timer); drawn = {}; sure = 0; $('modNote').textContent = ''; if (!on) return;
    refresh(); timer = setInterval(refresh, 1500);
  };
  const who = () => V.people.find(p => p.id === (picked ?? V.me.id)) || V.people.find(p => p.id === V.me.id);
  const part = (id, key, build) => { key = JSON.stringify(key); if (drawn[id] === key) return; drawn[id] = key; $(id).replaceChildren(...build()); }; // only when something changed, so a click never lands on a button that was just replaced
  const row = (title, ...kids) => make('div', { className: 'modRow' }, make('h4', { textContent: title }), make('div', {}, ...kids));
  const paint = () => {
    const t = who(); if (!t) return; const mine = t.id === V.me.id, id = t.id;
    const order = p => p.id === V.me.id ? 0 : p.bot ? 3 : p.here ? 1 : 2, list = [...V.people].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
    part('modList', list.map(p => [p.id, p.name, p.role, p.at, p.id === id]), () => list.map(p => {
      const b = button('', () => { picked = p.id; sure = 0; paint(); }); b.setAttribute('aria-pressed', p.id === id);
      b.append(nameTag(p.name, p.role), make('small', { textContent: p.id === V.me.id ? 'You' : p.at })); return make('li', {}, b);
    }));
    const sizes = row('Size', ...[.5, 1, 1.5, 2, 3].map(size => button(size === 1 ? 'Normal' : `${size}x`, () => ask({ do: 'size', id, size }), { className: t.size === size ? 'on' : '' })));
    // the orbs they have can be taken, the others given. The next orb slides under the pointer, so a double click counts once
    const orbs = (title, what, has) => {
      const list = OB.SKINS.filter(s => s.need && t.orbs.includes(s.id) === has); if (!list.length) return [];
      return [row(title, ...list.map(s => {
        const b = button('', () => { if (Date.now() - swapped < 500) return; swapped = Date.now(); ask({ do: what, id, orb: s.id }); }, { className: 'modOrb', title: `${has ? 'Take' : 'Give'} ${s.name}` }); b.setAttribute('aria-label', b.title);
        b.append(U.pic(s.frames ? s.icon : s.img, '', '')); return b;
      }))];
    };
    const flip = (name, on, what) => button(`${name}: ${on ? 'on' : 'off'}`, () => ask({ do: what, on: !on }), { className: on ? 'on' : '' });
    const really = Date.now() < sure;
    part('modDo', [t, V.me, V.round, really], () => mine ? [
      row('Powers', flip('Invisible', V.me.hidden, 'hide'), flip('Always IT', V.me.always, 'always'), ...(t.tag && !t.it ? [button('Make me IT', () => ask({ do: 'it', id }))] : [])),
      sizes
    ] : [
      row(t.name, button('Teleport to them', () => ask({ do: 'tp', id }), { disabled: !t.here, title: t.here ? '' : 'They are not in Global' }), button(t.it ? "They're IT" : 'Make them IT', () => ask({ do: 'it', id }), { disabled: !t.tag || t.it, title: t.tag ? '' : 'They are not in a round of tag' }),
        ...(t.safe ? [] : [button(really ? 'Click again to ban' : 'Ban', () => { if (Date.now() < sure) { sure = 0; picked = null; ask({ do: 'ban', id }); } else { sure = Date.now() + 4000; paint(); setTimeout(() => { if (open()) paint(); }, 4050); } }, { className: 'danger' })])),
      sizes, ...(t.bot || t.role ? [] : [...orbs('Give an orb', 'orb', false), ...orbs('Take away an orb', 'take', true)]) // mods always have every orb
    ]);
    part('modBans', V.banned, () => V.banned.length ? [row('Banned', ...V.banned.map(b => button(`Unban ${b.name}`, () => ask({ do: 'unban', name: b.name }), { title: `Banned by ${b.by}` })))] : []);
  };
  $('modBtn').onclick = e => { e.currentTarget.blur(); toggle(!open()); };
  $('modClose').onclick = () => toggle(false);
  addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !$('modBtn').hidden && $('menu').hidden && e.target.tagName !== 'INPUT' && !Object.values(OB.keys).includes('KeyM')) toggle(!open()); });
  net.mod = { show() { const on = allowed && net.mode === 'global'; $('modBtn').hidden = !on; if (!on && open()) toggle(false); } };
  socket.on('you', me => { allowed = !!me.mod; net.mod.show(); if (!allowed) net.hidden = false; });
  socket.on('disconnect', () => { net.hidden = allowed = false; picked = null; net.mod.show(); }); // the server forgets these when you leave
})();
