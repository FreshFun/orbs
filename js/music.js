// The Global song. It repeats between two points that sound the same, so there is no gap or jump.
// The file has half a second of extra music at each end, because MP3 adds a little silence that must stay outside the loop.
(() => {
  const FILE = 'audio/global.mp3', START = .5, LENGTH = 3413334 / 48000; // seconds
  let volume = 50; // the music slider, 0 (off) to 100; 50 plays at OB.MUSIC
  try { const v = localStorage.getItem('volume'); if (v !== null && v !== '' && v >= 0 && v <= 100) volume = +v; } catch {}
  let song, playing, at = 0; // at: where the song stopped, so it carries on from there
  const load = async ctx => {
    const res = await fetch(FILE); if (!res.ok) throw new Error('no song');
    const data = await res.arrayBuffer();
    return new Promise((done, fail) => ctx.decodeAudioData(data, done, fail));
  };
  // Start or stop the music to match what is going on. Safe to call at any time.
  const sync = async () => {
    const fx = window.__orb?.scene.fx, ctx = fx?.audio, want = () => OB.net.mode === 'global' && !fx.muted && volume > 0 && !document.hidden;
    if (!ctx || want() === !!playing) return;
    if (playing) {
      const { source, gain, from } = playing, t = ctx.currentTime; playing = null;
      at = (t - from) % LENGTH;
      gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(0, t, .12); source.stop(t + .8);
      return;
    }
    let buffer;
    try { buffer = await (song ||= load(ctx)); } catch { song = null; return; } // no music this time; try again later
    if (playing || !want()) return; // things changed while it was loading
    const source = ctx.createBufferSource(), gain = ctx.createGain(), t = ctx.currentTime;
    source.buffer = buffer; source.loop = true; source.loopStart = START; source.loopEnd = START + LENGTH;
    gain.gain.setValueAtTime(0, t); gain.gain.setTargetAtTime(OB.MUSIC * volume / 50, t, .08);
    source.connect(gain).connect(ctx.destination); source.start(t, START + at);
    playing = { source, gain, from: t - at };
  };
  const setVolume = v => {
    volume = v; try { localStorage.setItem('volume', v); } catch {}
    if (playing && v > 0) playing.gain.gain.setTargetAtTime(OB.MUSIC * v / 50, playing.source.context.currentTime, .03);
    return sync();
  };
  document.addEventListener('visibilitychange', sync);
  OB.music = { sync, load, START, LENGTH, setVolume, get volume() { return volume; }, get playing() { return playing; } };
})();
