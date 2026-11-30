// The hero sprite as pixel rows + palette, shared by the game (Phaser canvases) and the certificate PDF,
// so both draw the same CTS crew member: white hard hat, orange hi-vis vest, plus whatever gear and power-ups
// the player has. One letter = one pixel; letters missing from the palette are transparent.
import { DEFAULT_WEAR, gearById, type GearSlot } from "./gear";

export type Palette = Record<string, string>;
export type HeroFrame = "idle" | "walk1" | "walk2" | "jump" | "victory";

const HERO_TOP = [
  "....YYYY....",
  "...YYHYYY...",
  "...YYYYYYYYY",
  "....SSSS....",
  "....SSESE...",
  "....SSSSS...",
];
const HERO_BODY = [
  "...OOBBOO...",
  "..SOOBBOOS..",
  "..SOWBBWOS..",
  "...OOOOOO...",
  "...LLLLLL...",
];
// Arms up: used for jumps and for the victory pose on the certificate.
const HERO_BODY_ARMS_UP = [
  "S..OOBBOO..S",
  "S.OOOBBOOO.S",
  "..OOWBBWOO..",
  "...OOOOOO...",
  "...LLLLLL...",
];
const LEGS = {
  idle: ["...PPPPPP...", "...PP..PP...", "...PP..PP...", "..bbb..bbb..", "..bbb..bbb.."],
  walk1: ["...PPPPPP...", "...PP..PP...", "..PP....PP..", ".PP......PP.", "bbb......bbb"],
  walk2: ["...PPPPPP...", "....PPPP....", "....PPPP....", "....PPPP....", "...bbbbbb..."],
};

const FRAMES: Record<HeroFrame, string[]> = {
  idle: [...HERO_TOP, ...HERO_BODY, ...LEGS.idle],
  walk1: [...HERO_TOP, ...HERO_BODY, ...LEGS.walk1],
  walk2: [...HERO_TOP, ...HERO_BODY, ...LEGS.walk2],
  jump: [...HERO_TOP, ...HERO_BODY_ARMS_UP, ...LEGS.walk1],
  victory: [...HERO_TOP, ...HERO_BODY_ARMS_UP, ...LEGS.idle],
};

/** Colors for the hero, from the gear worn (shared/gear.ts) and the power-up icons earned. */
export function heroPalette(earned: Set<string>, wearing: Record<GearSlot, string> = DEFAULT_WEAR): Palette {
  const gear = Object.assign({}, ...Object.values(wearing).map((id) => gearById(id)?.colors ?? {})) as Palette;
  const plain = (slot: GearSlot) => wearing[slot] === DEFAULT_WEAR[slot];
  return {
    Y: plain("hat") && earned.has("hat") ? "#FFD700" : gear.Y ?? "#F4F4F4",
    H: gear.H ?? "#FF582B",
    S: "#F2C29B",
    E: gear.E ?? (earned.has("goggles") ? "#39C5FF" : "#1B1B1B"),
    O: gear.O ?? "#FF582B",
    W: plain("vest") && earned.has("vest") ? "#FFF06A" : gear.W ?? "#FF582B",
    B: "#24476B",
    P: "#2B3F55",
    L: earned.has("belt") ? "#8B5A2B" : "#2B3F55",
    b: gear.b ?? "#4A2C17",
    K: "#1B1B1B",
    T: gear.T ?? "#FFE14D",
    t: gear.t ?? "#7FE0FF",
    R: "#FF582B",
    M: gear.M ?? "#FF582B",
    D: gear.D ?? "#7FB3FF",
    d: gear.d ?? "#3F6FA8",
  };
}

/** One frame of the hero as pixel rows, with badges for earned power-ups (radio, tape, stamp) and the worn extra. */
export function heroRows(frame: HeroFrame, earned: Set<string>, wearing: Record<GearSlot, string> = DEFAULT_WEAR): string[] {
  const r = FRAMES[frame].map((row) => [...row]);
  if (earned.has("radio")) { r[7][10] = "K"; r[6][10] = "K"; r[5][10] = "K"; }
  if (earned.has("tape")) { r[10][2] = "T"; r[10][3] = "T"; }
  if (earned.has("stamp")) { r[1][4] = "R"; r[1][6] = "R"; }
  if (wearing.extra === "extra-muffs") { r[3][4] = "M"; r[4][4] = "M"; }
  if (wearing.extra === "extra-roll") { r[6][1] = "D"; r[7][1] = "D"; r[8][1] = "D"; r[9][1] = "d"; }
  if (wearing.extra === "extra-tablet") { r[7][10] = "t"; r[8][10] = "T"; r[7][11] = "T"; r[8][11] = "T"; }
  return r.map((row) => row.join(""));
}
