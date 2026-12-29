// All tuning. Speeds are pixels per 1/60 s physics step.
window.OB = {
  R: 22, G: 0.278, MAX: 25,
  RUN: 11, ACCEL: 0.42, AIR: 0.22, TURN: 1.8, ROLL: 0.972,
  JUMP: 9.6, JUMP_CUT: 0.5, COYOTE: 7, BUFFER: 7,
  ROPE: 430, SWING: 0.17, REEL: 4,
  BOOST_COST: 34, BOOST_ADD: 8, BOOST_MIN: 15,
  IMPACT: 8, REBOUND: 0.38
};
// Skins: put a square transparent PNG in img/ and add a line here. The first one is the default.
// color is used for the speed trail; 'rainbow' cycles through every color in time with the RGB orb (30 frames x 80 ms).
// glow puts a soft light of that color behind the orb and makes its trail glow: 1 is full strength, less is softer.
// special adds the big effects in js/fx.js: a twisting trail with stars, and a portal on each boost.
// special 'royal' is the co-owner's: lightning, crowns and its own hook. top: a second picture that stays upright while the ball rolls behind it.
// Locks: `admin: true` is for the owner only. `only: 'co'` is for that role and nobody else, not even the owner; others don't see it on their Orbs screen. `need` unlocks the skin once the player's saved stat reaches n:
// t = seconds played, w = races won, hooks = times hooked onto a wall, jumps = times jumped, peak = highest rating ever reached,
// words = words said in Global chat, discord = 1 once they've opened the Discord invite (`link`) from the Orbs screen,
// days = days played in a row, streak = races won in a row, secret = 1 once they've been to the secret spot (OB.level.secret),
// air = time spent flying through the air, in 1/60 s, sky = 1 once their best time trial on Skyline is under OB.SKY seconds,
// sky10 = 1 once it is OB.SKY_TOP seconds or less, weave and tower = 1 once their best on The Weave / Tower Climb is under
// OB.WEAVE / OB.TOWER seconds, chess = games of chess won,
// orbs = how many other orbs they've unlocked (Glass doesn't count, everyone has it).
// An orb stays unlocked once earned, even if a streak ends or its rule here changes later. Only the mod menu can take one away
// (`lost`), and then it stays locked until a mod gives it back.
OB.SKY = 15; OB.SKY_TOP = 10; OB.WEAVE = 25; OB.TOWER = 14;
OB.SKINS = [
  { id: 'glass', name: 'Glass', img: 'img/glass.png', color: 0xaee4ff },
  // animated: img is a sheet of 128px frames, 8 per row; icon is the moving preview on the Orbs screen
  { id: 'vortex', name: 'Vortex', img: 'img/vortex.webp', icon: 'img/vortex-icon.webp', frames: 32, ms: 60, color: 0x3fc4ff, glow: .6, need: { stat: 'peak', n: 1450, from: 1000, unit: '', text: 'Reach Platinum rank' } },
  { id: 'night', name: 'Night', img: 'img/night.webp', icon: 'img/night-icon.webp', frames: 30, ms: 30, color: 0x3fa6a6, need: { stat: 'hooks', n: 50, unit: ' hooks', text: 'Hook onto walls 50 times' } },
  { id: 'copper', name: 'Copper', img: 'img/copper.png', color: 0xd9924a, need: { stat: 't', n: 600, per: 60, unit: ' min', text: 'Play for 10 minutes' } },
  { id: 'godspeed', name: 'Godspeed', img: 'img/godspeed.png', color: 0xffd76b, need: { stat: 'peak', n: 1300, from: 1000, unit: '', text: 'Reach Gold rank' } },
  { id: 'azure', name: 'Azure', img: 'img/azure.png', color: 0x3f8cff, need: { stat: 'days', n: 5, unit: ' days', text: 'Play 5 days in a row' } },
  { id: 'razor', name: 'Razor', img: 'img/razor.png', color: 0xff2a2a, need: { stat: 'streak', n: 5, unit: ' wins', text: 'Win 5 races in a row' } },
  { id: 'chromium', name: 'Chromium', img: 'img/chromium.png', color: 0x4aa8ff, need: { stat: 'discord', n: 1, link: 'https://discord.gg/myUCfRwBTB', text: 'Tap to join our Discord' } },
  { id: 'energy', name: 'Energy', img: 'img/energy.png', color: 0xffee55, need: { stat: 'words', n: 100, unit: ' words', text: 'Say 100 words in Global chat' } },
  { id: 'mystic', name: 'Mystic', img: 'img/mystic.png', color: 0xc85cff, need: { stat: 'secret', n: 1, text: 'Find the secret spot in Global' } },
  { id: 'rgb', name: 'RGB', img: 'img/rgb.webp', icon: 'img/rgb-icon.webp', frames: 30, ms: 80, color: 'rainbow', need: { stat: 'jumps', n: 10000, unit: ' jumps', text: 'Jump 10,000 times' } },
  { id: 'hybrid', name: 'Hybrid', img: 'img/hybrid.webp', icon: 'img/hybrid-icon.webp', frames: 125, ms: 50, color: 0xa07bff, need: { stat: 'w', n: 50, unit: ' wins', text: 'Win 50 races' } },
  { id: 'tao', name: 'Tao Mandalas', img: 'img/tao.png', color: 0xffd23f, glow: 1, need: { stat: 'streak', n: 10, unit: ' wins', text: 'Win 10 races in a row' } },
  { id: 'prismatic', name: 'Prismatic', img: 'img/prismatic.webp', icon: 'img/prismatic-icon.webp', frames: 28, ms: 40, color: 0xffb3c7, need: { stat: 'orbs', n: 8, unit: ' orbs', text: 'Unlock 8 other orbs' } },
  { id: 'nebula', name: 'Nebula', img: 'img/nebula.webp', icon: 'img/nebula-icon.webp', frames: 25, ms: 100, color: 0xf53dff, need: { stat: 'air', n: 36000, per: 3600, unit: ' min', text: 'Spend 10 minutes in the air' } },
  { id: 'bloodlust', name: 'Bloodlust', img: 'img/bloodlust.png', color: 0xff3347, need: { stat: 'sky', n: 1, text: `Finish Skyline in under ${OB.SKY} seconds in Time trials` } },
  { id: 'disc', name: 'Disc', img: 'img/disc.png', color: 0x1fc4ec, need: { stat: 'weave', n: 1, text: `Finish The Weave in under ${OB.WEAVE} seconds in Time trials` } },
  { id: 'goldstar', name: 'Gold Star', img: 'img/goldstar.png', color: 0xffc21f, need: { stat: 'tower', n: 1, text: `Finish Tower Climb in under ${OB.TOWER} seconds in Time trials` } },
  { id: 'chroma', name: 'Chroma', img: 'img/chroma.webp', icon: 'img/chroma-icon.webp', frames: 30, ms: 50, color: 'rainbow', need: { stat: 'chess', n: 3, unit: ' wins', text: 'Win 3 games of chess in Global' } },
  { id: 'dimensional', name: 'Dimensional', img: 'img/dimensional.webp', icon: 'img/dimensional-icon.webp', frames: 96, ms: 33, color: 0xa45cff, glow: 1, special: true, need: { stat: 'sky10', n: 1, text: `Finish Skyline in ${OB.SKY_TOP} seconds or less in Time trials` } },
  { id: 'coorb', name: 'Co-Owner', img: 'img/coorb.webp', top: 'img/coorb-top.webp', icon: 'img/coorb-icon.webp', color: 0x2f9bff, glow: 1, special: 'royal', only: 'co' }
];
// used by the server to decide, and by the menu to show it
OB.unlocked = (skin, me) => skin.only ? me?.owner === skin.only : !!me?.owner || (!me?.lost?.includes(skin.id) && !skin.admin && (!!me?.got?.includes(skin.id) || !skin.need || (me?.[skin.need.stat] || 0) >= skin.need.n));
// Ranks, lowest first. Everyone starts at 1000 rating; `from` is the rating a rank starts at.
OB.RANKS = [
  { name: 'Bronze', from: 0 }, { name: 'Silver', from: 1150 }, { name: 'Gold', from: 1300 }, { name: 'Platinum', from: 1450 },
  { name: 'Diamond', from: 1600 }, { name: 'Opal', from: 1750 }, { name: 'Grandmaster', from: 1900 }
];
OB.rankOf = r => Math.max(0, OB.RANKS.filter(k => r >= k.from).length - 1); // index into OB.RANKS
// role: true for the owner, 'co' for the co-owner, false for everyone else
OB.nameColor = role => role === 'co' ? '#ff4b4b' : role ? '#1f9dff' : '#ffffff'; // names are white, the owner's is Electric Blue, the co-owner's is red
OB.roleClass = role => role === 'co' ? 'co' : role ? 'boss' : '';
// the controls a recorded time trial run remembers, so others can watch what was pressed. Saved runs count on this order: only add at the end
OB.WATCHED = ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space', 'ShiftLeft', 'KeyE', 'Mouse'];
OB.MUSIC = .3; // how loud the Global song is with the music slider in the middle, 0 to .5
OB.MAP_ROLL = 3500; // ms the Race map roll takes before the countdown (not ROLL: that is the rolling friction above)
