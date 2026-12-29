// Solids: [centerX, centerY, width, height, degrees, slick, hidden]. Slick surfaces reject the hook; hidden ones are not drawn.
// Keep solids at least 50 thick here: at top speed an orb could pop through anything thinner.
// Global: a hangout with one big loop round the outside (floor, wall, ceiling, wall) for building speed.
OB.level = (() => {
  const w = 7600, h = 2600, s = [
    // plaza and sky deck
    [3130, 2230, 280, 50], [3930, 2230, 280, 50], [3130, 1700, 220, 50], [3130, 1180, 220, 50], [3060, 640, 360, 50], [3990, 1211, 420, 70], [3930, 640, 300, 50],
    // the big slide: a straight drop; the curve at the bottom is added below
    [4620, 1660, 1320, 70, 45],
    // playground on the right
    [6300, 1950, 260, 50], [5950, 1500, 200, 50], [6700, 1420, 200, 50], [6350, 900, 260, 50], [5450, 1150, 200, 50], [5300, 620, 260, 50], [5850, 780, 160, 50],
    // the hollow island
    [6350, 300, 520, 60, 0, 0, 1], [6120, 420, 60, 300, 0, 0, 1], [6580, 420, 60, 300, 0, 0, 1], [6190, 540, 200, 60, 0, 0, 1], [6510, 540, 200, 60, 0, 0, 1]
  ];
  // swing garden: things to hook onto, staggered so there is always a next one
  for (let row = 0; row < 4; row++) for (let i = 0; i < 5; i++) s.push([820 + i * 460 + (row % 2) * 230, 1950 - row * 400, 110, 50]);
  // curved track with its riding surface at radius r, from angle a0 to a1 (0 = right, 90 = down)
  const arc = (cx, cy, r, a0, a1, step = 6, thick = 70) => {
    for (let a = a0 + step / 2; a < a1; a += step) {
      const t = a * Math.PI / 180, mid = r + thick / 2;
      s.push([cx + mid * Math.cos(t), cy + mid * Math.sin(t), 2 * (r + thick) * Math.tan(step * Math.PI / 360) + 2, thick, a + 90]);
    }
  };
  arc(w - 640, 1880, 600, 0, 90); arc(640, 1880, 600, 90, 180); arc(w - 540, 530, 500, 270, 360); arc(540, 530, 500, 180, 270);
  arc(5600, 1600, 700, 90, 135, 5);
  // floor, ceiling and side walls (last, so they are drawn over the ends of the curves)
  s.push([w / 2, 2580, w + 400, 200], [w / 2, -70, w + 400, 200], [-60, h / 2, 200, h + 400], [w + 60, h / 2, 200, h + 400]);
  return {
    w, h, spawn: { x: 3700, y: 2400 }, solids: s,
    max: 36, glide: true, // faster than races, and holding jump while falling glides
    // [centerX, centerY, width, height, kind, top]: 'speed' pushes you the way you're already going, 'wind' lifts you, up to speed top
    zones: [
      ...[1000, 1750, 2500, 4700, 5300, 6200, 6750].map(x => [x, 2425, 170, 110, 'speed']), [4800, 1790, 170, 170, 'speed'],
      ...[1100, 2300, 5300, 6500].map(x => [x, 130, 170, 200, 'speed']),
      [3530, 1485, 240, 1690, 'wind', 16], [w - 130, 1360, 180, 1660, 'wind', 32], [130, 1360, 180, 1660, 'wind', 32]
    ],
    signs: [[3530, 2380, 'THE PLAZA'], [1750, 2250, 'SWING GARDEN'], [3530, 560, 'SKY DECK'], [4330, 1080, 'BIG SLIDE'], [6350, 2250, 'SPEEDWAY']],
    chess: { x: 4200, y: 2480, seats: [{ x: 4108, y: 2418 }, { x: 4292, y: 2418 }] }, // the table stands on the floor; seats: where each ball sits
    help: [[3765, 2335, 'boost'], [2900, 2335, 'hook'], [4480, 2335, 'up'], [5950, 2335, 'drift'], [3060, 470, 'glide']], // the ! blocks: [centerX, centerY, move], a jump above the ground (see js/help.js)
    tag: { x: 3240, y: 2480 }, // the Tag pad, on the floor (see js/tag.js)
    tint: x => x < 640 || x > w - 640 ? 0x6fe7ff : x < 2950 ? 0x6dffb0 : x < 4250 ? 0x6fe7ff : x < 5650 ? 0xffd36b : 0xb18cff, // outline color by area
    fakes: [[6350, 420, 520, 300]], // drawn like a solid block, but only the hidden walls above are really there
    secret: [6350, 420, 390, 175]
  };
})();
// The tutorial map: a wall to jump, a gap to boost over, a wall too high to jump, so you boost up, and a gap to swing across. They are low enough for a quick tap of jump. The ledge before each gap stops
// people for a moment, so they can read the tip. steps: where each part ends (see js/tutorial.js).
OB.lesson = {
  color: 0x6fe7ff, w: 6800, h: 1400, spawn: { x: 250, y: 1100 }, finish: 6400, drag: .03, steps: [700, 1060, 2760, 3400, 5830],
  solids: [[3400, 0, 6800, 60], [0, 650, 80, 1300], [6800, 650, 80, 1300],
    [1000, 1240, 2000, 80], [3710, 1240, 1980, 80], [6300, 1240, 1000, 80], // floor between the gaps
    [1000, 1175, 70, 50], [1850, 1175, 300, 50], [3400, 1107, 300, 186], [4550, 1175, 300, 50], [5280, 800, 900, 50]],
  pits: [[2000, 2720, 1600], [4700, 5800, 4300]], // [from, to, where you come back]
  signs: [[1000, 1040, 'JUMP'], [2360, 880, 'BOOST'], [3400, 860, 'BOOST UP'], [5250, 690, 'HOOK'], [6560, 900, 'FINISH']]
};
OB.within = ([x, y, w, h], p) => Math.abs(p.x - x) < w / 2 && Math.abs(p.y - y) < h / 2;
// Race maps: a start, a run of sections, then the finish. Floor top is y = 1200.
// Add a map with a name, a color and a list of sections.
OB.tracks = (() => {
  // gaps: where the floor is missing, [from, to]. Slick (pink) walls can't be hooked. Anchors to swing from sit at
  // y = 620 to 800, so the rope (430) reaches them from the floor.
  const parts = {
    // mostly swinging
    canyon: { gaps: [[200, 1300]], solids: [[400, 740, 140, 40], [750, 640, 140, 40], [1100, 740, 140, 40], [585, 1140, 50, 520, 0, 1], [915, 1140, 50, 520, 0, 1]] },
    monkey: { gaps: [[150, 1400]], solids: [[330, 750, 120, 40], [620, 680, 120, 40], [910, 750, 120, 40], [1200, 680, 120, 40], [475, 1160, 50, 480, 0, 1], [765, 1130, 50, 540, 0, 1], [1055, 1160, 50, 480, 0, 1]] },
    islands: { gaps: [[150, 450], [600, 900], [1050, 1350]], solids: [[300, 740, 130, 40], [750, 690, 130, 40], [1200, 740, 130, 40], [525, 1060, 90, 280], [975, 1030, 90, 340]] },
    climb: { solids: [[560, 1060, 160, 36], [540, 660, 140, 40], [800, 960, 70, 480], [790, 490, 140, 40], [1090, 620, 140, 40]] },
    zigzag: { solids: [[300, 390, 60, 720], [540, 700, 130, 40], [750, 1030, 60, 340], [780, 560, 130, 40], [1010, 700, 130, 40], [1200, 390, 60, 720]] },
    needle: { gaps: [[930, 1330]], solids: [[560, 700, 140, 40], [750, 1070, 60, 260], [750, 280, 60, 500], [1080, 720, 140, 40]] },
    // on the ground, with something to swing from as a faster line
    hurdles: { solids: [[250, 1165, 40, 70], [650, 1150, 40, 100], [1050, 1135, 40, 130], [450, 760, 130, 40], [850, 760, 130, 40]] },
    kicker: { solids: [[300, 1165, 330, 30, -18], [800, 1100, 50, 200, 0, 1], [1150, 1080, 200, 36], [800, 700, 150, 40]] },
    blocks: { solids: [[300, 1165, 200, 70], [700, 1130, 260, 140], [1150, 1165, 200, 70], [500, 720, 150, 36], [1100, 720, 150, 36]] },
    pillars: { solids: [[250, 1150, 90, 100], [520, 1130, 90, 140], [800, 1130, 90, 140], [1080, 1150, 90, 100], [660, 740, 150, 40]] },
    tunnel: { solids: [[400, 1080, 300, 40], [700, 1170, 40, 60], [1000, 1080, 300, 40], [700, 760, 150, 40]] },
    bumps: { solids: [[300, 1185, 240, 30, -15], [650, 1185, 240, 30, 15], [1050, 1185, 240, 30, -15], [650, 760, 150, 40]] }
  };
  const maps = [
    ['Skyline', 0x6fe7ff, 'canyon pillars islands climb blocks canyon islands hurdles'],
    ['The Weave', 0xb18cff, 'zigzag canyon zigzag tunnel monkey zigzag islands zigzag'],
    ['Ramp Run', 0x6dffb0, 'bumps monkey canyon kicker islands climb bumps monkey'],
    ['Deep Tunnels', 0xffd36b, 'tunnel needle monkey needle canyon tunnel islands zigzag'],
    ['Tower Climb', 0x7fa8ff, 'climb islands climb kicker needle climb canyon climb']
  ];
  return maps.map(([name, color, list]) => {
    const order = list.split(' '), start = 600, size = 1500, finish = start + order.length * size + 200, w = finish + 400;
    const solids = [[w / 2, 0, w, 60], [0, 650, 80, 1300], [w, 650, 80, 1300]], pits = [];
    // [from, to, where you come back after falling in: the solid ground before the section's first pit]
    order.forEach((part, i) => parts[part].gaps?.forEach(([a, b], _, all) => pits.push([start + i * size + a, start + i * size + b, start + i * size + all[0][0] - 110])));
    [...pits, [w, w]].reduce((from, [a, b]) => { solids.push([(from + a) / 2, 1240, a - from, 80]); return b; }, 0); // floor between the pits
    order.forEach((part, i) => parts[part].solids.forEach(([x, ...rest]) => solids.push([start + i * size + x, ...rest])));
    // drag: on the ground, speed above a normal run fades by this share each step, so swinging beats boosting along the floor
    return { name, color, w, h: 1400, spawn: { x: 250, y: 1100 }, finish, solids, pits, drag: .03 };
  });
})();
