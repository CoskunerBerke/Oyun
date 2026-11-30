'use strict';

// 0 KB indirmeli, saf Web Audio API yumuşak dokunsal sesler
let audioCtx = null;
let muted = false;

try {
  muted = localStorage.getItem('ikimiz_muted') === '1';
} catch (_) {}

function getCtx() {
  if (muted) return null;
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, duration, type = 'sine', gainVal = 0.06, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + delay + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.02);
  } catch (_) {}
}

function playTap() {
  tone(420, 0.07, 'triangle', 0.045);
}

function playMatch() {
  tone(523.25, 0.14, 'sine', 0.06, 0);
  tone(659.25, 0.16, 'sine', 0.06, 0.09);
  tone(783.99, 0.22, 'sine', 0.065, 0.18);
}

function playHit() {
  tone(220, 0.12, 'sawtooth', 0.045, 0);
  tone(150, 0.16, 'triangle', 0.05, 0.06);
}

function playSplash() {
  tone(340, 0.09, 'sine', 0.035, 0);
  tone(260, 0.11, 'sine', 0.03, 0.05);
}

function playNotify() {
  tone(587.33, 0.11, 'sine', 0.045, 0);
  tone(880, 0.14, 'sine', 0.04, 0.08);
}

function isMuted() {
  return muted;
}

function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem('ikimiz_muted', muted ? '1' : '0');
  } catch (_) {}
  if (!muted) playTap();
  return muted;
}

function unlockAudio() {
  if (muted || typeof window === 'undefined') return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try {
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  } catch (_) {}
}

module.exports = {
  playTap,
  playMatch,
  playHit,
  playSplash,
  playNotify,
  isMuted,
  toggleMute,
  unlockAudio
};
