// Synthesized Web Audio sound effects (no external audio files needed — 100% offline)

let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(value: boolean) {
  muted = value;
}

export function isMuted(): boolean {
  return muted;
}

function getCtx(): AudioContext | null {
  if (muted) return null;
  if (!ctx && typeof window !== 'undefined') {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      ctx = new AudioCtx();
    }
  }
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

export function unlockAudio() {
  const c = getCtx();
  if (!c) return;
  if (c.state === 'suspended') {
    void c.resume().catch(() => {});
  }
}

function tone(
  freqStart: number,
  freqEnd: number,
  duration: number,
  type: OscillatorType = 'triangle',
  volume = 0.14,
  delay = 0
) {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playPickup() {
  tone(320, 460, 0.075, 'sine', 0.11);
}

export function playSlideTick() {
  tone(190, 150, 0.04, 'triangle', 0.06);
}

export function playBlast() {
  tone(360, 680, 0.12, 'triangle', 0.16);
  tone(520, 920, 0.15, 'sine', 0.12, 0.04);
  tone(780, 1180, 0.16, 'sine', 0.08, 0.08);
}

export function playIceCrack() {
  tone(980, 1650, 0.08, 'square', 0.05);
  tone(1320, 820, 0.14, 'triangle', 0.09, 0.03);
}

export function playKeyUnlock() {
  tone(587, 587, 0.1, 'triangle', 0.12, 0);
  tone(784, 784, 0.11, 'triangle', 0.13, 0.08);
  tone(1046, 1175, 0.2, 'sine', 0.14, 0.16);
}

export function playBlocked() {
  tone(180, 115, 0.12, 'sawtooth', 0.06);
}

export function playUndo() {
  tone(420, 290, 0.1, 'sine', 0.09);
}

export function playHint() {
  tone(660, 880, 0.14, 'sine', 0.1, 0);
  tone(880, 1100, 0.18, 'sine', 0.1, 0.1);
}

export function playWin() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    tone(n, n * 1.02, 0.24, 'triangle', 0.14, idx * 0.085);
    tone(n * 2, n * 2, 0.22, 'sine', 0.05, idx * 0.085);
  });
}
