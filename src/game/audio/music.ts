// Tiny chiptune sequencer. Every song here is an original loop of 8th notes (MIDI numbers, null = rest).
import { audio } from "./sfx";

interface Song { bpm: number; lead: (number | null)[]; bass: (number | null)[] }

const _ = null;
const SONGS: Record<string, Song> = {
  map: {
    bpm: 132,
    lead: [72, _, 76, 79, 76, _, 72, 74, 76, 74, 72, _, 67, _, _, _, 69, _, 72, 76, 74, _, 72, 69, 67, 69, 72, _, _, _, _, _],
    bass: [48, _, 55, _, 48, _, 55, _, 53, _, 60, _, 53, _, 60, _, 50, _, 57, _, 50, _, 57, _, 55, _, 62, _, 55, _, 55, _],
  },
  site: {
    bpm: 150,
    lead: [76, 76, _, 76, _, 72, 76, _, 79, _, _, _, 67, _, _, _, 72, _, 69, _, 67, _, 72, 74, 76, _, 74, 72, 74, _, _, _],
    bass: [48, _, 48, 55, 48, _, 48, 55, 43, _, 43, 50, 43, _, 43, 50, 45, _, 45, 52, 45, _, 45, 52, 43, _, 43, 50, 43, _, 47, _],
  },
  mech: {
    bpm: 140,
    lead: [69, _, 72, _, 74, 72, 69, _, 67, _, 69, _, 64, _, _, _, 69, _, 72, _, 76, 74, 72, _, 74, _, 72, 69, 71, _, _, _],
    bass: [45, 45, _, 45, 52, _, 45, _, 43, 43, _, 43, 50, _, 43, _, 41, 41, _, 41, 48, _, 41, _, 40, 40, _, 40, 47, _, 44, _],
  },
  plumb: {
    bpm: 112,
    lead: [62, _, _, 65, _, _, 69, _, 67, _, 65, _, 62, _, _, _, 60, _, _, 62, _, _, 65, _, 64, _, 62, _, 61, _, _, _],
    bass: [38, _, 38, _, 45, _, 38, _, 36, _, 36, _, 43, _, 36, _, 34, _, 34, _, 41, _, 34, _, 33, _, 33, _, 40, _, 37, _],
  },
  tower: {
    bpm: 144,
    lead: [67, _, 72, _, 76, _, 79, 77, 76, _, 74, _, 72, _, _, _, 69, _, 74, _, 77, _, 81, 79, 77, _, 76, _, 74, _, 79, _],
    bass: [48, _, 55, _, 52, _, 55, _, 48, _, 55, _, 52, _, 55, _, 50, _, 57, _, 53, _, 57, _, 55, _, 59, _, 62, _, 59, _],
  },
  castle: {
    bpm: 160,
    lead: [69, 70, 69, _, 64, _, 69, 70, 69, _, 65, _, 69, 70, 69, _, 64, 65, 64, _, 61, _, 64, _, 62, _, 61, _, 57, _, _, _],
    bass: [33, _, 33, 45, 33, _, 33, 45, 34, _, 34, 46, 34, _, 34, 46, 33, _, 33, 45, 33, _, 33, 45, 32, _, 32, 44, 32, _, 40, _],
  },
};

const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

let timer: number | null = null;
let current: string | null = null;

function note(midi: number, t: number, dur: number, type: OscillatorType, vol: number) {
  const { ctx, master } = audio();
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq(midi), t);
  g.gain.setValueAtTime(vol, t);
  g.gain.setValueAtTime(vol, t + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function playMusic(name: string) {
  if (current === name && timer !== null) return;
  stopMusic();
  const song = SONGS[name] ?? SONGS.map;
  const { ctx } = audio();
  const step = 60 / song.bpm / 2;
  let i = 0;
  let next = ctx.currentTime + 0.05;
  current = name;
  timer = window.setInterval(() => {
    while (next < ctx.currentTime + 0.15) {
      const l = song.lead[i % song.lead.length];
      const b = song.bass[i % song.bass.length];
      if (l !== null) note(l, next, step * 0.9, "square", 0.07);
      if (b !== null) note(b, next, step * 0.95, "triangle", 0.14);
      next += step;
      i++;
    }
  }, 25);
}

export function stopMusic() {
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  current = null;
}
