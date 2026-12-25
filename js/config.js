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
// color is used for the speed trail.
OB.SKINS = [
  { id: 'glass', name: 'Glass', img: 'img/glass.png', color: 0xaee4ff },
  // animated: img is a sheet of 128px frames, 8 per row; icon is the moving preview on the Orbs screen
  { id: 'vortex', name: 'Vortex', img: 'img/vortex.webp', icon: 'img/vortex-icon.webp', frames: 32, ms: 60, color: 0x3fc4ff },
  { id: 'night', name: 'Night', img: 'img/night.webp', icon: 'img/night-icon.webp', frames: 30, ms: 30, color: 0x3fa6a6 }
];
OB.MAP_ROLL = 3500; // ms the Race map roll takes before the countdown (not ROLL: that is the rolling friction above)
