/* Tiny zero-dependency Web Audio API sound & haptic feedback helper.
 * Respects user mute toggle stored in sessionStorage (cleared on tab close). No audio files downloaded.
 */
(function (global) {
  'use strict';

  const KEY = 'vandana_sound_muted_v1';
  let ctx = null;
  let muted = false;
  try { muted = sessionStorage.getItem(KEY) === '1'; } catch { /* ignore */ }

  function ensureCtx() {
    if (muted) return null;
    if (!ctx && (window.AudioContext || window.webkitAudioContext)) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = 'sine', gainVal = 0.06, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function vibrate(pattern) {
    try {
      if (!muted && navigator.vibrate) navigator.vibrate(pattern);
    } catch { /* ignore */ }
  }

  global.VandanaFX = {
    isMuted: () => muted,
    toggleMute() {
      muted = !muted;
      try { sessionStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* ignore */ }
      if (!muted) tone(520, 0.08, 'triangle', 0.05);
      return muted;
    },
    tap() { tone(480, 0.045, 'triangle', 0.04); vibrate(8); },
    join() { tone(440, 0.08, 'sine', 0.05); tone(660, 0.12, 'sine', 0.05, 0.06); vibrate(14); },
    start() { tone(523, 0.09, 'triangle', 0.05); tone(659, 0.09, 'triangle', 0.05, 0.08); tone(784, 0.16, 'triangle', 0.06, 0.16); vibrate([12, 30, 18]); },
    win() { tone(523, 0.12, 'triangle', 0.06); tone(659, 0.12, 'triangle', 0.06, 0.1); tone(784, 0.12, 'triangle', 0.06, 0.2); tone(1046, 0.28, 'sine', 0.07, 0.3); vibrate([20, 40, 35]); },
    err() { tone(220, 0.12, 'sawtooth', 0.04); vibrate(25); },
  };
})(window);
