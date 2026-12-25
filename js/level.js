// Solids: [centerX, centerY, width, height, degrees, slick]. Slick surfaces reject the hook.
OB.level = (() => {
  const s = [
    [600,1240,1200,80],[2150,1240,1300,80],[3325,1240,550,80],
    [0,650,80,1300],[3600,650,80,1300],[1800,0,3600,60],
    [650,1165,330,30,-18],[1780,1165,330,30,18],
    [1000,1000,220,36],[1350,850,200,36],[1750,720,260,36],[650,780,220,36],
    [1350,520,150,36],[2200,560,150,36],[2920,760,180,36],[500,420,200,36],
    [2450,1080,70,240],[3000,480,50,300,0,1]
  ];
  // quarter pipe for carrying speed round a corner
  for (let i = 0; i < 12; i++) {
    const a = (i + .5) * 7.5, t = a * Math.PI / 180;
    s.push([3260 + 320 * Math.cos(t), 900 + 320 * Math.sin(t), 52, 40, a + 90]);
  }
  return { w: 3600, h: 1400, spawn: { x: 250, y: 1100 }, solids: s };
})();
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
