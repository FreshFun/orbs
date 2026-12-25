// Menu feel: hover tick, press animation, then the button's action.
(() => {
  let ctx;
  const fx = () => window.__orb?.scene.fx;
  const tone = (from, to, dur, vol) => {
    if (!ctx || ctx.state !== 'running' || fx()?.muted) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur);
  };
  // Browsers only allow sound after a click or key press.
  const unlock = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); if (fx()) fx().audio ||= ctx; };
  addEventListener('pointerdown', unlock, true); addEventListener('keydown', unlock, true); addEventListener('touchend', unlock, true);
  for (const b of document.querySelectorAll('.skew')) {
    const action = b.onclick;
    b.onpointerenter = () => tone(700, 1050, .09, .04);
    b.onclick = () => {
      if (b.classList.contains('pressed')) return;
      unlock(); tone(440, 880, .18, .09);
      b.classList.add('pressed');
      setTimeout(() => { b.classList.remove('pressed'); action?.(); }, 260);
    };
  }
})();
