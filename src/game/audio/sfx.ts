// Original 8-bit sound effects synthesized with WebAudio.

let ctx: AudioContext | null = null;
let master: GainNode;
let muted = false;
try { muted = localStorage.getItem("muted") === "1"; } catch { /* storage unavailable */ }

export function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.25;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return { ctx, master };
}

export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem("muted", muted ? "1" : "0"); } catch { /* ignore */ }
  if (ctx) master.gain.value = muted ? 0 : 0.25;
  return muted;
}

function tone(f0: number, f1: number, dur: number, type: OscillatorType = "square", vol = 0.4, delay = 0) {
  const { ctx, master } = audio();
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol = 0.3, delay = 0) {
  const { ctx, master } = audio();
  const t = ctx.currentTime + delay;
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  src.buffer = buf;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(g).connect(master);
  src.start(t);
}

const arp = (notes: number[], step: number, type: OscillatorType = "square", vol = 0.35) =>
  notes.forEach((f, i) => tone(f, f, step * 1.4, type, vol, i * step));

export const sfx = {
  jump: () => tone(280, 720, 0.16, "square", 0.25),
  coin: () => { tone(988, 988, 0.07, "square", 0.3); tone(1319, 1319, 0.28, "square", 0.3, 0.07); },
  bump: () => tone(160, 90, 0.1, "triangle", 0.5),
  stomp: () => { tone(400, 120, 0.12, "square", 0.3); noise(0.08, 0.2); },
  hurt: () => tone(500, 110, 0.4, "sawtooth", 0.25),
  fall: () => tone(600, 80, 0.7, "triangle", 0.4),
  select: () => tone(660, 660, 0.05, "square", 0.2),
  move: () => tone(440, 520, 0.05, "triangle", 0.25),
  denied: () => { tone(220, 220, 0.08, "square", 0.25); tone(180, 180, 0.12, "square", 0.25, 0.09); },
  correct: () => arp([784, 988, 1175, 1568], 0.06),
  wrong: () => { tone(330, 330, 0.12, "square", 0.25); tone(247, 247, 0.25, "square", 0.25, 0.12); },
  powerup: () => arp([523, 659, 784, 1047, 784, 1047, 1319, 1568], 0.06),
  unlock: () => arp([392, 523, 659, 784], 0.08, "triangle", 0.45),
  bossHit: () => { tone(200, 60, 0.25, "sawtooth", 0.35); noise(0.15, 0.3); },
  flag: () => arp([392, 523, 659, 784, 1047, 1319, 1568, 1319, 1568, 2093], 0.08),
};
