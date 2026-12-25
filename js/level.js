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
    tint: x => x < 640 || x > w - 640 ? 0x6fe7ff : x < 2950 ? 0x6dffb0 : x < 4250 ? 0x6fe7ff : x < 5650 ? 0xffd36b : 0xb18cff, // outline color by area
    fakes: [[6350, 420, 520, 300]], // drawn like a solid block, but only the hidden walls above are really there
    secret: [6350, 420, 390, 175]
  };
})();
OB.within = ([x, y, w, h], p) => Math.abs(p.x - x) < w / 2 && Math.abs(p.y - y) < h / 2;
// Race maps: a start, a run of obstacle sections, then the finish. Floor top is y = 1200, no pits.
// Add a map with a name, a color and a list of sections.
OB.tracks = (() => {
  const parts = {
    hurdles: [[250,1165,40,70],[650,1150,40,100],[1050,1135,40,130]],
    steps: [[200,1080,220,36],[500,960,220,36],[800,840,220,36],[1050,1035,60,330]],
    weave: [[300,575,60,1090],[650,1150,40,100],[1000,575,60,1090],[1300,1150,40,100]],
    kicker: [[300,1165,330,30,-18],[800,1100,50,200,0,1],[1150,1080,200,36],[800,600,150,36]],
    blocks: [[300,1165,200,70],[700,1130,260,140],[1150,1165,200,70],[500,720,150,36],[1100,720,150,36]],
    pillars: [[250,1150,90,100],[520,1130,90,140],[800,1130,90,140],[1080,1150,90,100]],
    tunnel: [[400,1080,300,40],[700,1170,40,60],[1000,1080,300,40]],
    bumps: [[300,1185,240,30,-15],[650,1185,240,30,15],[1050,1185,240,30,-15]]
  };
  const maps = [
    ['Skyline', 0x6fe7ff, 'hurdles steps pillars kicker blocks pillars steps hurdles'],
    ['The Weave', 0xb18cff, 'weave hurdles weave tunnel bumps weave blocks weave'],
    ['Ramp Run', 0x6dffb0, 'bumps kicker hurdles bumps blocks kicker bumps pillars'],
    ['Deep Tunnels', 0xffd36b, 'tunnel weave tunnel hurdles tunnel pillars tunnel bumps'],
    ['Tower Climb', 0x7fa8ff, 'steps pillars steps kicker steps blocks steps hurdles']
  ];
  return maps.map(([name, color, list]) => {
    const order = list.split(' '), start = 600, size = 1500, finish = start + order.length * size + 200, w = finish + 400;
    const solids = [[w / 2, 1240, w, 80], [w / 2, 0, w, 60], [0, 650, 80, 1300], [w, 650, 80, 1300]];
    order.forEach((part, i) => parts[part].forEach(([x, ...rest]) => solids.push([start + i * size + x, ...rest])));
    return { name, color, w, h: 1400, spawn: { x: 250, y: 1100 }, finish, solids };
  });
})();
