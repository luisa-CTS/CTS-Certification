// All game art is original pixel art generated at runtime on canvases (no external assets),
// in the CTS palette: navy #0D1D2C, orange #FF582B, concrete white and steel grays.
import Phaser from "phaser";
import { DEFAULT_WEAR, gearById, type GearSlot } from "../../../shared/gear";
import { makeStageProps } from "./props";

export const CTS = {
  navy: "#0D1D2C",
  navy2: "#16304A",
  navy3: "#24476B",
  orange: "#FF582B",
  orangeDark: "#B83A17",
  orangeLight: "#FFB59E",
  white: "#F4F4F4",
  gray: "#A1A1A1",
  steel: "#5E6B78",
};
export const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;

export interface Theme {
  sky: string;
  skyLow: string;
  ground: string;
  groundTop: string;
  block: string;
  mortar: string;
  pipe: string;
  pipeDark: string;
  deco: string;
  decoFar: string;
}

export const THEMES: Record<string, Theme> = {
  // Groundbreaking: early-morning job site, gravel pad, tower cranes.
  site: { sky: "#9CC3DE", skyLow: "#D3E4EF", ground: "#6B4E3A", groundTop: "#A1A1A1", block: "#B9BEC3", mortar: "#7C848C", pipe: "#F4F4F4", pipeDark: "#8E979F", deco: "#5F87A6", decoFar: "#7FA4BF" },
  // Mechanical room: navy, galvanized ducts, steel grating.
  mech: { sky: "#0D1D2C", skyLow: "#16304A", ground: "#3A4A5A", groundTop: "#8E9AA6", block: "#5E6B78", mortar: "#33404C", pipe: "#9FB4C7", pipeDark: "#5E7387", deco: "#1D3A57", decoFar: "#132A40" },
  // Plumbing underground: dark soil, copper and orange pipe runs.
  plumb: { sky: "#07121C", skyLow: "#0D1D2C", ground: "#3B2F25", groundTop: "#5C4A3A", block: "#4A525A", mortar: "#272D33", pipe: "#C87533", pipeDark: "#7A4419", deco: "#152535", decoFar: "#0F1C29" },
  // Topping out: sunset in CTS orange, steel frame going up.
  tower: { sky: "#FF7A50", skyLow: "#FFC2A8", ground: "#7C848C", groundTop: "#F4F4F4", block: "#A1A1A1", mortar: "#6B737B", pipe: "#0D1D2C", pipeDark: "#000000", deco: "#0D1D2C", decoFar: "#B8573A" },
  // Bull pen (boss stages).
  castle: { sky: "#120A08", skyLow: "#2A140C", ground: "#3B2F2F", groundTop: "#FF582B", block: "#4A3A36", mortar: "#231A18", pipe: "#FF582B", pipeDark: "#B83A17", deco: "#2A1A14", decoFar: "#1E120E" },
};

type Palette = Record<string, string>;

export function canvas(scene: Phaser.Scene, key: string, w: number, h: number) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w, h)!;
  return { tex, ctx: tex.getContext() };
}

export function pixels(scene: Phaser.Scene, key: string, rows: string[], palette: Palette) {
  const w = Math.max(...rows.map((r) => r.length));
  const { tex, ctx } = canvas(scene, key, w, rows.length);
  paint(ctx, rows, palette, 0, 0);
  tex.refresh();
}

function paint(ctx: CanvasRenderingContext2D, rows: string[], palette: Palette, ox: number, oy: number) {
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const c = palette[ch];
    if (!c) return;
    ctx.fillStyle = c;
    ctx.fillRect(ox + x, oy + y, 1, 1);
  }));
}

// Tiny 3x5 font for stencils on crates and flags.
const GLYPHS: Record<string, string[]> = {
  R: ["XX.", "X.X", "XX.", "X.X", "X.X"],
  F: ["XXX", "X..", "XX.", "X..", "X.."],
  I: ["XXX", ".X.", ".X.", ".X.", "XXX"],
  c: ["...", ".XX", "X..", "X..", ".XX"],
  t: [".X.", "XXX", ".X.", ".X.", "..X"],
  s: ["...", ".XX", ".X.", "..X", "XX."],
};

function stencil(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
  ctx.fillStyle = color;
  [...text].forEach((ch, i) => GLYPHS[ch]?.forEach((row, ry) => [...row].forEach((p, rx) => {
    if (p === "X") ctx.fillRect(x + i * 4 + rx, y + ry, 1, 1);
  })));
}

// ---------- hero: CTS crew member (white hard hat, orange hi-vis vest) ----------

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
const HERO_BODY_JUMP = [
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

/**
 * The hero, dressed in the gear the player wears (shared/gear.ts) plus small badges for earned power-up icons
 * (belt, radio, tape, stamp). Default gear keeps the classic look: white hat, orange vest, brown boots.
 * `prefix` lets the gear shop render a preview without touching the live frames.
 */
export function makeHero(scene: Phaser.Scene, earned: Set<string>, wearing: Record<GearSlot, string> = DEFAULT_WEAR, prefix = "hero") {
  const gear = Object.assign({}, ...Object.values(wearing).map((id) => gearById(id)?.colors ?? {})) as Palette;
  const plain = (slot: GearSlot) => wearing[slot] === DEFAULT_WEAR[slot];
  const pal: Palette = {
    Y: plain("hat") && earned.has("hat") ? "#FFD700" : gear.Y ?? CTS.white,
    H: gear.H ?? CTS.orange,
    S: "#F2C29B",
    E: gear.E ?? (earned.has("goggles") ? "#39C5FF" : "#1B1B1B"),
    O: gear.O ?? CTS.orange,
    W: plain("vest") && earned.has("vest") ? "#FFF06A" : gear.W ?? CTS.orange,
    B: CTS.navy3,
    P: "#2B3F55",
    L: earned.has("belt") ? "#8B5A2B" : "#2B3F55",
    b: gear.b ?? "#4A2C17",
    K: "#1B1B1B",
    T: gear.T ?? "#FFE14D",
    t: gear.t ?? "#7FE0FF",
    R: CTS.orange,
    M: gear.M ?? CTS.orange,
    D: gear.D ?? "#7FB3FF",
    d: gear.d ?? "#3F6FA8",
  };
  const frames: Record<string, string[]> = {
    [`${prefix}-0`]: [...HERO_TOP, ...HERO_BODY, ...LEGS.idle],
    [`${prefix}-1`]: [...HERO_TOP, ...HERO_BODY, ...LEGS.walk1],
    [`${prefix}-2`]: [...HERO_TOP, ...HERO_BODY, ...LEGS.walk2],
    [`${prefix}-3`]: [...HERO_TOP, ...HERO_BODY_JUMP, ...LEGS.walk1],
  };
  for (const [key, rows] of Object.entries(frames)) {
    const r = rows.map((row) => [...row]);
    if (earned.has("radio")) { r[7][10] = "K"; r[6][10] = "K"; r[5][10] = "K"; }
    if (earned.has("tape")) { r[10][2] = "T"; r[10][3] = "T"; }
    if (earned.has("stamp")) { r[1][4] = "R"; r[1][6] = "R"; }
    if (wearing.extra === "extra-muffs") { r[3][4] = "M"; r[4][4] = "M"; }
    if (wearing.extra === "extra-roll") { r[6][1] = "D"; r[7][1] = "D"; r[8][1] = "D"; r[9][1] = "d"; }
    if (wearing.extra === "extra-tablet") { r[7][10] = "t"; r[8][10] = "T"; r[7][11] = "T"; r[8][11] = "T"; }
    pixels(scene, key, r.map((row) => row.join("")), pal);
  }
}

// ---------- enemies ----------

// "Rework" bug: what you get when a model goes out uncoordinated.
const BUG_TOP = [
  "................",
  "................",
  "................",
  "....K......K....",
  ".....K....K.....",
  "....PPPPPPPP....",
  "...PPPPPPPPPP...",
  "..PPWKPPPPWKPP..",
  "..PPWKPPPPWKPP..",
  "..PPPPPPPPPPPP..",
  "..PPPPKKKKPPPP..",
  "...PPPPPPPPPP...",
  "....PPPPPPPP....",
];
const BUG_LEGS = [
  ["...KK......KK...", "..KK........KK..", "................"],
  ["....KK....KK....", "....K......K....", "................"],
];

// The Bull. Faces left like the other enemies.
const BULL = [
  "W....W..................",
  ".W..W...................",
  ".WWWW...................",
  "KKKKKK..................",
  "KRKKKKKKKKKKKKKKKKKK....",
  "KKKKKKKKKKKKKKKKKKKKKK..",
  "PPKKKKKKKKKKKKKKKKKKKKK.",
  "PPPKKKKKKKKKKKKKKKKKKKKT",
  "PGPKKKKKKKKKKKKKKKKKKK.T",
  ".PPKKKKKKKKKKKKKKKKKKK..",
  "...KKKKKKKKKKKKKKKKKK...",
  "...KKDDKKKKKKKKKKDDKK...",
];
const BULL_LEGS = [
  ["...KK.KK.......KK.KK....", "...KK.KK.......KK.KK....", "...KK.KK.......KK.KK....", "...HH.HH.......HH.HH...."],
  ["..KK...KK.....KK...KK...", "..KK...KK.....KK...KK...", ".KK.....KK...KK.....KK..", ".HH.....HH...HH.....HH.."],
];

function makeEnemies(scene: Phaser.Scene) {
  const pal = { K: "#1B1B1B", P: "#C0392B", W: "#FFFFFF" };
  BUG_LEGS.forEach((legs, i) => pixels(scene, `bug-${i}`, [...BUG_TOP, ...legs], pal));

  const bullPal = { K: "#7A4528", D: "#4A2A17", W: CTS.white, R: "#FF2A2A", P: "#C98C6B", G: "#FFD700", H: "#111111", T: "#24150C" };
  BULL_LEGS.forEach((legs, i) => pixels(scene, `bull-${i}`, [...BULL, ...legs], bullPal));

  // "Clash": two pipes crossing where they shouldn't, sparking red.
  for (let i = 0; i < 2; i++) {
    const { tex, ctx } = canvas(scene, `clash-${i}`, 16, 16);
    ctx.fillStyle = "#E74C3C";
    const spikes = 8;
    ctx.beginPath();
    for (let s = 0; s < spikes * 2; s++) {
      const a = (s / (spikes * 2)) * Math.PI * 2 + i * 0.4;
      const r = s % 2 === 0 ? 8 : 5;
      ctx.lineTo(8 + Math.cos(a) * r, 8 + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#FF8A7A";
    ctx.fillRect(5, 5, 6, 6);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(5, 6, 2, 2);
    ctx.fillRect(9, 6, 2, 2);
    ctx.fillStyle = "#1B1B1B";
    ctx.fillRect(6, 7, 1, 1);
    ctx.fillRect(10, 7, 1, 1);
    tex.refresh();
  }
}

// ---------- items / blocks ----------

const QMARK = [".KKKK.", "KK..KK", "....KK", "...KK.", "..KK..", "..KK..", "......", "..KK.."];

function crate(ctx: CanvasRenderingContext2D, fill: string, edge: string, plank: string) {
  ctx.fillStyle = edge; ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = fill; ctx.fillRect(1, 1, 14, 14);
  ctx.fillStyle = plank;
  ctx.fillRect(1, 5, 14, 1); ctx.fillRect(1, 10, 14, 1);
  ctx.fillStyle = edge;
  [[2, 2], [13, 2], [2, 13], [13, 13]].forEach(([x, y]) => ctx.fillRect(x, y, 1, 1));
}

function makeItems(scene: Phaser.Scene) {
  // Orange CTS crate with a "?" stencil.
  {
    const { tex, ctx } = canvas(scene, "qblock", 16, 16);
    crate(ctx, CTS.orange, CTS.orangeDark, "#E84D22");
    ctx.fillStyle = CTS.orangeLight; ctx.fillRect(1, 1, 14, 1); ctx.fillRect(1, 1, 1, 14);
    QMARK.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch !== "K") return;
      ctx.fillStyle = CTS.orangeDark; ctx.fillRect(5 + x + 1, 4 + y + 1, 1, 1);
      ctx.fillStyle = CTS.navy; ctx.fillRect(5 + x, 4 + y, 1, 1);
    }));
    tex.refresh();
  }
  // Opened crate (subtask done): navy with an orange check.
  {
    const { tex, ctx } = canvas(scene, "qblock-used", 16, 16);
    crate(ctx, CTS.navy2, "#050C13", CTS.navy);
    ctx.fillStyle = CTS.orange;
    [[4, 8], [5, 9], [6, 10], [7, 9], [8, 8], [9, 7], [10, 6], [11, 5]].forEach(([x, y]) => ctx.fillRect(x, y, 1, 2));
    tex.refresh();
  }
  // Pending subtask: gray crate stamped "RFI".
  {
    const { tex, ctx } = canvas(scene, "qblock-pending", 16, 16);
    crate(ctx, "#7D8790", "#3A4148", "#6B747C");
    ctx.fillStyle = "#7D8790"; ctx.fillRect(2, 5, 12, 6);
    stencil(ctx, "RFI", 2, 6, CTS.navy);
    tex.refresh();
  }
  // Bolts (the currency): orange hex nut, plus an edge-on frame for the spin.
  pixels(scene, "coin-0", [
    "...OOOO...",
    "..OOOOOO..",
    ".OOWOOOOO.",
    "OOOO..OOOO",
    "OOO....OOO",
    "OOO....OOO",
    "OOOO..OOOD",
    ".OOOOOOOD.",
    "..OOOOOD..",
    "...DDDD...",
  ], { O: CTS.orange, W: CTS.orangeLight, D: CTS.orangeDark });
  pixels(scene, "coin-1", [
    "....OO....",
    "...OOOO...",
    "...OWOO...",
    "...OOOO...",
    "...OOOO...",
    "...OOOO...",
    "...OOOD...",
    "...OOOD...",
    "...OODD...",
    "....DD....",
  ], { O: CTS.orange, W: CTS.orangeLight, D: CTS.orangeDark });
  // CTS flag
  {
    const { tex, ctx } = canvas(scene, "flag", 16, 11);
    ctx.fillStyle = CTS.orange; ctx.fillRect(0, 0, 16, 11);
    ctx.fillStyle = CTS.orangeDark; ctx.fillRect(0, 10, 16, 1);
    stencil(ctx, "cts", 2, 3, CTS.white);
    tex.refresh();
  }
  // Traffic cone (decoration)
  pixels(scene, "cone", [
    "...OO...",
    "...OO...",
    "..WWWW..",
    "..OOOO..",
    ".OOOOOO.",
    ".WWWWWW.",
    "OOOOOOOO",
    "KKKKKKKK",
  ], { O: CTS.orange, W: CTS.white, K: "#222222" });

  // Map nodes are Revit-style grid bubbles.
  const bubble = (key: string, fill: string, ring: string, dashed = false) => {
    const { tex, ctx } = canvas(scene, key, 18, 18);
    ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(9, 9, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(9, 9, 7.5, 0, Math.PI * 2); ctx.fill();
    if (dashed) {
      ctx.fillStyle = fill;
      for (let a = 0; a < 12; a += 2) {
        const ang = (a / 12) * Math.PI * 2;
        ctx.fillRect(9 + Math.cos(ang) * 8 - 1, 9 + Math.sin(ang) * 8 - 1, 2, 2);
      }
    }
    tex.refresh();
  };
  bubble("node-locked", CTS.navy, "#4F6478", true);
  bubble("node-open", CTS.white, CTS.orange);
  bubble("node-clear", CTS.orange, CTS.white);

  pixels(scene, "lock", ["..KKK..", ".K...K.", ".K...K.", "KKKKKKK", "KGGKGGK", "KGGGGGK", "KKKKKKK"], { K: "#0A1520", G: CTS.gray });
  pixels(scene, "bullhead", [
    "W..........W",
    ".W........W.",
    ".WWKKKKKKWW.",
    "...KRKKRK...",
    "...KKKKKK...",
    "....KKKK....",
    "....PPPP....",
    "....PGGP....",
    ".....PP.....",
  ], { W: CTS.white, K: "#3B2416", R: "#FF2A2A", P: "#C98C6B", G: "#FFD700" });
}

// ---------- power-up icons (8x8) ----------

const ICONS: Record<string, { rows: string[]; pal: Palette }> = {
  hat: { rows: ["..YYYY..", ".YYYYYY.", ".YYWYYY.", "YYYYYYYY", "YYYYYYYY", "........", "........", "........"], pal: { Y: "#FFD700", W: "#FFF8C4" } },
  belt: { rows: ["........", "........", "BBBBBBBB", "BGBBBBGB", "BBBBBBBB", ".T....K.", ".T....K.", "........"], pal: { B: "#8B5A2B", G: "#FFD700", T: "#BDC3C7", K: "#1B1B1B" } },
  radio: { rows: [".....K..", ".....K..", "..KKKKK.", "..KGGGK.", "..KKKKK.", "..KOKOK.", "..KKKKK.", "..KKKKK."], pal: { K: "#1B1B1B", G: "#2ECC71", O: CTS.orange } },
  tape: { rows: ["........", ".YYYYY..", "YYYYYYY.", "YYKKKYY.", "YYKKKYYY", "YYYYYYYY", ".YYYYY..", "........"], pal: { Y: "#FFE14D", K: "#1B1B1B" } },
  vest: { rows: [".OO..OO.", "OOO..OOO", "OWWWWWWO", "OOO..OOO", "OWWWWWWO", "OOO..OOO", "OOO..OOO", "........"], pal: { O: CTS.orange, W: "#FFF06A" } },
  goggles: { rows: ["........", "KKKKKKKK", "KBBKKBBK", "KBWKKBWK", "KBBKKBBK", ".KK..KK.", "........", "........"], pal: { K: "#1B1B1B", B: "#39C5FF", W: "#FFFFFF" } },
  stamp: { rows: ["...KK...", "...KK...", "..KKKK..", "..KKKK..", ".OOOOOO.", "OOOOOOOO", "OOOOOOOO", "........"], pal: { K: "#5D4037", O: CTS.orange } },
};

function makeIcons(scene: Phaser.Scene) {
  for (const [name, { rows, pal }] of Object.entries(ICONS)) pixels(scene, `icon-${name}`, rows, pal);
}

// ---------- themed tiles ----------

export function makeThemeTiles(scene: Phaser.Scene, name: string) {
  const t = THEMES[name];
  {
    const { tex, ctx } = canvas(scene, `${name}-ground`, 16, 16);
    ctx.fillStyle = t.ground; ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    [[3, 4], [10, 2], [6, 11], [13, 9], [1, 14]].forEach(([x, y]) => ctx.fillRect(x, y, 2, 1));
    tex.refresh();
  }
  {
    const { tex, ctx } = canvas(scene, `${name}-top`, 16, 16);
    ctx.fillStyle = t.ground; ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = t.groundTop; ctx.fillRect(0, 0, 16, 4);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    [[1, 1], [6, 2], [11, 1], [14, 3]].forEach(([x, y]) => ctx.fillRect(x, y, 1, 1));
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    [[5, 9], [12, 12], [2, 13]].forEach(([x, y]) => ctx.fillRect(x, y, 2, 1));
    tex.refresh();
  }
  {
    // CMU block
    const { tex, ctx } = canvas(scene, `${name}-brick`, 16, 16);
    ctx.fillStyle = t.block; ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "rgba(255,255,255,0.15)"; ctx.fillRect(0, 0, 16, 1);
    ctx.fillStyle = t.mortar;
    ctx.fillRect(0, 7, 16, 1); ctx.fillRect(0, 15, 16, 1);
    ctx.fillRect(7, 0, 1, 7); ctx.fillRect(3, 8, 1, 7); ctx.fillRect(11, 8, 1, 7);
    tex.refresh();
  }
  {
    const { tex, ctx } = canvas(scene, `${name}-pipe-top`, 32, 16);
    ctx.fillStyle = t.pipeDark; ctx.fillRect(0, 0, 32, 16);
    ctx.fillStyle = t.pipe; ctx.fillRect(1, 1, 30, 14);
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(4, 1, 3, 14);
    ctx.fillStyle = t.pipeDark; ctx.fillRect(1, 12, 30, 1);
    // Flange bolts
    ctx.fillStyle = t.pipeDark;
    [5, 12, 19, 26].forEach((x) => ctx.fillRect(x, 3, 2, 2));
    tex.refresh();
  }
  {
    const { tex, ctx } = canvas(scene, `${name}-pipe`, 32, 16);
    ctx.fillStyle = t.pipeDark; ctx.fillRect(2, 0, 28, 16);
    ctx.fillStyle = t.pipe; ctx.fillRect(3, 0, 26, 16);
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(6, 0, 3, 16);
    tex.refresh();
  }
  {
    // Orange steel I-beam
    const { tex, ctx } = canvas(scene, `${name}-beam`, 16, 16);
    ctx.fillStyle = CTS.orangeDark; ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = CTS.orange; ctx.fillRect(0, 0, 16, 4); ctx.fillRect(0, 12, 16, 4);
    ctx.fillStyle = CTS.orangeLight; ctx.fillRect(0, 0, 16, 1);
    ctx.fillStyle = "#7A2610"; ctx.fillRect(6, 4, 4, 8);
    ctx.fillStyle = CTS.navy; [2, 13].forEach((x) => { ctx.fillRect(x, 1, 1, 1); ctx.fillRect(x, 14, 1, 1); });
    tex.refresh();
  }
}

// ---------- boss attacks ----------

function makeBossAttacks(scene: Phaser.Scene) {
  // A flying RFI: white sheet, folded corner, red header and text lines.
  pixels(scene, "rfi-paper", [
    "WWWWWWWWF.",
    "WRRRRRRWFF",
    "WWWWWWWWWW",
    "WKKKKKWWWW",
    "WWWWWWWWWW",
    "WKKKKKKKWW",
    "WWWWWWWWWW",
    "SSSSSSSSSS",
  ], { W: "#FFFFFF", F: "#C9D3DC", R: "#E74C3C", K: "#7D8790", S: "#A1A1A1" });
  // Pipe spool: a reel of copper pipe between two orange flanges.
  {
    const { tex, ctx } = canvas(scene, "spool", 16, 16);
    ctx.fillStyle = CTS.orangeDark; ctx.beginPath(); ctx.arc(8, 8, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = CTS.orange; ctx.beginPath(); ctx.arc(8, 8, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#C87533"; ctx.beginPath(); ctx.arc(8, 8, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#E39A5B"; [[5, 5], [9, 4], [11, 8], [6, 10], [9, 11]].forEach(([x, y]) => ctx.fillRect(x, y, 2, 1));
    ctx.fillStyle = CTS.navy; ctx.beginPath(); ctx.arc(8, 8, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = CTS.orangeLight; ctx.fillRect(7, 1, 2, 2);
    tex.refresh();
  }
  // Floor vent (grate) and its steam column.
  pixels(scene, "vent", [
    "KKKKKKKKKKKKKKKK",
    "KGKGKGKGKGKGKGKK",
    "KGKGKGKGKGKGKGKK",
    "KKKKKKKKKKKKKKKK",
  ], { K: "#33404C", G: "#8E9AA6" });
  {
    const { tex, ctx } = canvas(scene, "steam", 14, 56);
    for (let y = 0; y < 56; y++) {
      const a = 0.25 + 0.6 * (y / 56);
      const wob = Math.round(Math.sin(y / 4) * 1.5);
      ctx.fillStyle = `rgba(235,242,248,${a.toFixed(2)})`;
      ctx.fillRect(3 + wob, y, 8, 1);
      ctx.fillStyle = `rgba(255,255,255,${(a * 0.8).toFixed(2)})`;
      ctx.fillRect(5 + wob, y, 3, 1);
    }
    tex.refresh();
  }
  // Falling I-beam and the shadow that warns where it lands.
  {
    const { tex, ctx } = canvas(scene, "beam-fall", 40, 8);
    ctx.fillStyle = CTS.orangeDark; ctx.fillRect(0, 0, 40, 8);
    ctx.fillStyle = CTS.orange; ctx.fillRect(0, 0, 40, 2); ctx.fillRect(0, 6, 40, 2);
    ctx.fillStyle = CTS.orangeLight; ctx.fillRect(0, 0, 40, 1);
    ctx.fillStyle = CTS.navy; [3, 36].forEach((x) => { ctx.fillRect(x, 1, 1, 1); ctx.fillRect(x, 6, 1, 1); });
    tex.refresh();
  }
  {
    const { tex, ctx } = canvas(scene, "beam-shadow", 40, 4);
    ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.beginPath(); ctx.ellipse(20, 2, 20, 2, 0, 0, Math.PI * 2); ctx.fill();
    tex.refresh();
  }
}

export function makeAllTextures(scene: Phaser.Scene, earnedIcons: Set<string>, wearing: Record<GearSlot, string> = DEFAULT_WEAR) {
  makeHero(scene, earnedIcons, wearing);
  makeEnemies(scene);
  makeItems(scene);
  makeIcons(scene);
  makeBossAttacks(scene);
  Object.keys(THEMES).forEach((n) => makeThemeTiles(scene, n));
  makeStageProps(scene);
}

// ---------- background drawing helpers (Graphics, not textures) ----------

/** Tower crane silhouette. */
export function drawCrane(g: Phaser.GameObjects.Graphics, x: number, baseY: number, h: number, color: number, flip = false) {
  const top = baseY - h;
  const dir = flip ? -1 : 1;
  g.fillStyle(color, 1);
  g.fillRect(x - 3, top, 6, h);
  g.fillStyle(0x000000, 0.25);
  for (let i = 0, y = top + 4; y < baseY - 8; i++, y += 8) g.fillRect(x - 2 + (i % 2) * 3, y, 1, 8);
  g.fillStyle(color, 1);
  g.fillRect(x - 3 - (flip ? 90 : 26), top - 4, 116, 4);
  g.fillRect(flip ? x + 14 : x - 26, top - 2, 12, 8);
  g.fillRect(x - 1, top - 14, 2, 10);
  g.lineStyle(1, color, 1).lineBetween(x, top - 14, x + dir * 80, top - 4).lineBetween(x, top - 14, x - dir * 24, top - 4);
  const hookX = x + dir * 54;
  g.lineBetween(hookX, top, hookX, top + 40);
  g.fillRect(hookX - 3, top + 40, 6, 3);
}

/** Blueprint grid like a Revit sheet. */
export function drawBlueprint(g: Phaser.GameObjects.Graphics, w: number, h: number) {
  g.lineStyle(1, 0x7fb3ff, 0.06);
  for (let x = 0; x <= w; x += 16) g.lineBetween(x, 0, x, h);
  for (let y = 0; y <= h; y += 16) g.lineBetween(0, y, w, y);
  g.lineStyle(1, 0x7fb3ff, 0.13);
  for (let x = 0; x <= w; x += 80) g.lineBetween(x, 0, x, h);
  for (let y = 0; y <= h; y += 80) g.lineBetween(0, y, w, y);
}
