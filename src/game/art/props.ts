// Stage props, in-stage power-ups and the per-world enemies. Original pixel art in the CTS palette.
import type Phaser from "phaser";
import { CTS, canvas, pixels } from "./textures";

export function makeStageProps(scene: Phaser.Scene) {
  makePowerUps(scene);
  makeWorldEnemies(scene);
  makeSiteProps(scene);
}

// ---------- power-ups that pop out of crates ----------

function makePowerUps(scene: Phaser.Scene) {
  // Hard hat: takes one hit for you.
  pixels(scene, "pu-hardhat", [
    "....OOOO....",
    "..OOOOOOOO..",
    ".OOOWWOOOOO.",
    ".OOOWWOOOOO.",
    "OOOOOOOOOOOO",
    "DDDDDDDDDDDD",
    "............",
  ], { O: CTS.orange, W: CTS.white, D: CTS.orangeDark });
  // Nail gun: X fires nails.
  pixels(scene, "pu-nailgun", [
    "............",
    ".OOOOOOOOK..",
    ".OOOOOOOOKKK",
    ".OGGGOOOOK..",
    "..KKOO......",
    "...KOO......",
    "...KOO......",
    "...KKK......",
  ], { O: CTS.orange, G: "#5E6B78", K: "#1B1B1B" });
  // Site coffee: run faster, bulls-eye proof for a few seconds.
  pixels(scene, "pu-coffee", [
    "..S..S....",
    "...S..S...",
    "..S..S....",
    "WWWWWWWW..",
    "WOOOOOOWWW",
    "WOOOOOOW.W",
    "WWWWWWWWWW",
    ".WWWWWW...",
    "..WWWW....",
  ], { W: CTS.white, O: CTS.orange, S: "#C9D3DC" });
  // Spring boots: jump higher for a while.
  pixels(scene, "pu-spring", [
    "...BBBB...",
    "...BBBB...",
    "...BBBBBB.",
    "..BBBBBBBB",
    "..KKKKKKKK",
    "...G.G.G..",
    "..G.G.G...",
    "...G.G.G..",
    "..KKKKKK..",
  ], { B: "#4A2C17", K: "#1B1B1B", G: "#C9D3DC" });
  // The nail gun as the hero holds it.
  pixels(scene, "gun-held", ["OOOOOOK", "OGGOOKK", ".KO....", ".KO...."], { O: CTS.orange, G: "#5E6B78", K: "#1B1B1B" });
  // A fired nail.
  pixels(scene, "nail", ["KGGGGG", "KGGGGG"], { K: "#5E6B78", G: "#DDE3E8" });
  // Coil drawn under the hero's boots while spring boots are on.
  pixels(scene, "springfx", ["G.G.G.G.", ".G.G.G.G", "KKKKKKKK"], { G: "#C9D3DC", K: "#1B1B1B" });
  // The little arrow that hints at an enterable pipe.
  pixels(scene, "arrow-down", ["OOOOOOO", ".OOOOO.", "..OOO..", "...O..."], { O: CTS.orange });
}

// ---------- one new enemy per world ----------

function makeWorldEnemies(scene: Phaser.Scene) {
  // W1 Survey drone that drifted off its flight plan.
  const drone = (rotor: string[]) => [
    ...rotor,
    "......KK........",
    "...KKKKKKKKKK...",
    "..KGGGGGGGGGGK..",
    "..KGWWGGGGRRGK..",
    "..KGGGGGGGGGGK..",
    "...KKKKKKKKKK...",
    "....K......K....",
  ];
  pixels(scene, "drone-0", drone(["KKKKK......KKKKK", "......K..K......", "......KKKK......"]), { K: "#1B1B1B", G: "#C9D3DC", W: "#39C5FF", R: "#FF2A2A" });
  pixels(scene, "drone-1", drone(["..KKKKK..KKKKK..", "......K..K......", "......KKKK......"]), { K: "#1B1B1B", G: "#C9D3DC", W: "#39C5FF", R: "#FF2A2A" });

  // W2 Loose fitting: a duct elbow that flaps away on sheet-metal wings.
  const fitting = (up: boolean) => [
    up ? "W..........W...." : "................",
    up ? "WW........WW...." : "................",
    ".WW.GGGGG.WW....",
    "..WGGGGGGGW.....",
    "...GGKGGKGG.....",
    "...GGGGGGGGGGG..",
    "...GGGGGGGGGGGG.",
    "....GGGGGGGGGGG.",
    up ? "............GG.." : "..WW........GG..",
    up ? "................" : ".WW..........W..",
    up ? "................" : "WW...........WW.",
  ];
  pixels(scene, "fitting-0", fitting(true), { G: "#9FB4C7", W: "#DDE3E8", K: "#0D1D2C" });
  pixels(scene, "fitting-1", fitting(false), { G: "#9FB4C7", W: "#DDE3E8", K: "#0D1D2C" });

  // W3 Leak: a drip from a bad joint overhead.
  pixels(scene, "drip", ["..B..", ".BBB.", "BBWBB", "BBBBB", ".BBB."], { B: "#4FA3E0", W: "#D6ECFF" });
  pixels(scene, "leak", [
    "KKKKKKKKKKKKKKKK",
    "CCCCCCCCCCCCCCCC",
    "CCCCCCCCCCCCCCCC",
    "KKKKKKKOOKKKKKKK",
    ".......OO.......",
    ".......BB.......",
  ], { K: "#7A4419", C: "#C87533", O: CTS.orange, B: "#4FA3E0" });

  // W4 Rooftop gull that swoops at whoever's on the steel.
  const gull = (wingsUp: boolean) => wingsUp ? [
    "WW..........WW..",
    ".WW........WW...",
    "..WW..WW..WW....",
    "...WWWWWWWW.....",
    "...WWWWWWWWWOO..",
    "....GGWWWWKW.O..",
    "......GG........",
  ] : [
    "................",
    "................",
    "......WW........",
    "...WWWWWWWW.....",
    ".WWWWWWWWWWWOO..",
    "WW..GGWWWWKW.O..",
    "W.....GG.....W..",
  ];
  pixels(scene, "gull-0", gull(true), { W: CTS.white, G: "#A1A1A1", K: "#1B1B1B", O: "#F2B705" });
  pixels(scene, "gull-1", gull(false), { W: CTS.white, G: "#A1A1A1", K: "#1B1B1B", O: "#F2B705" });
}

// ---------- job-site props ----------

function makeSiteProps(scene: Phaser.Scene) {
  // Spring pad (compressed / sprung).
  pixels(scene, "spring-0", [
    "................",
    "................",
    "................",
    "................",
    "................",
    "OOOOOOOOOOOOOOOO",
    "DDDDDDDDDDDDDDDD",
    "..G.G.G.G.G.G...",
    "...G.G.G.G.G.G..",
    "KKKKKKKKKKKKKKKK",
  ], { O: CTS.orange, D: CTS.orangeDark, G: "#C9D3DC", K: "#1B1B1B" });
  pixels(scene, "spring-1", [
    "OOOOOOOOOOOOOOOO",
    "DDDDDDDDDDDDDDDD",
    "..G.........G...",
    "...G.......G....",
    "..G.........G...",
    "...G.......G....",
    "..G.........G...",
    "...G.......G....",
    "..G.........G...",
    "KKKKKKKKKKKKKKKK",
  ], { O: CTS.orange, D: CTS.orangeDark, G: "#C9D3DC", K: "#1B1B1B" });

  // Conveyor belt surface, two frames for the moving chevrons.
  for (let f = 0; f < 2; f++) {
    const { tex, ctx } = canvas(scene, `conveyor-${f}`, 16, 16);
    ctx.fillStyle = "#33404C"; ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "#1B1B1B"; ctx.fillRect(0, 0, 16, 5);
    ctx.fillStyle = "#F2B705";
    for (let x = -8 + f * 4; x < 16; x += 8) { ctx.fillRect(x + 2, 1, 2, 1); ctx.fillRect(x + 3, 2, 2, 1); ctx.fillRect(x + 2, 3, 2, 1); }
    ctx.fillStyle = "#5E6B78"; [3, 12].forEach((x) => { ctx.beginPath(); ctx.arc(x, 10, 3, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = "#8E9AA6"; [3, 12].forEach((x) => ctx.fillRect(x - 1, 9, 2, 2));
    tex.refresh();
  }

  // Scaffold plank that gives way.
  {
    const { tex, ctx } = canvas(scene, "plank", 16, 6);
    ctx.fillStyle = "#8A5A2B"; ctx.fillRect(0, 0, 16, 6);
    ctx.fillStyle = "#B07A45"; ctx.fillRect(0, 0, 16, 2);
    ctx.fillStyle = "#5C3A1A"; ctx.fillRect(0, 5, 16, 1); ctx.fillRect(5, 2, 1, 3); ctx.fillRect(11, 1, 1, 3);
    ctx.fillStyle = CTS.orange; ctx.fillRect(0, 2, 2, 2); ctx.fillRect(14, 2, 2, 2);
    tex.refresh();
  }

  // Beam hanging from a crane hook (moves sideways).
  {
    const { tex, ctx } = canvas(scene, "mover-beam", 32, 8);
    ctx.fillStyle = CTS.orangeDark; ctx.fillRect(0, 0, 32, 8);
    ctx.fillStyle = CTS.orange; ctx.fillRect(0, 0, 32, 2); ctx.fillRect(0, 6, 32, 2);
    ctx.fillStyle = CTS.orangeLight; ctx.fillRect(0, 0, 32, 1);
    ctx.fillStyle = CTS.navy; [3, 28].forEach((x) => { ctx.fillRect(x, 1, 1, 1); ctx.fillRect(x, 6, 1, 1); });
    tex.refresh();
  }
  // Scissor lift deck (moves up and down).
  {
    const { tex, ctx } = canvas(scene, "lift", 32, 8);
    ctx.fillStyle = "#1B1B1B"; ctx.fillRect(0, 2, 32, 6);
    ctx.fillStyle = "#F2B705"; ctx.fillRect(1, 3, 30, 4);
    ctx.fillStyle = "#C99700"; ctx.fillRect(1, 6, 30, 1);
    ctx.fillStyle = "#F2B705"; ctx.fillRect(0, 0, 2, 3); ctx.fillRect(30, 0, 2, 3); ctx.fillRect(0, 0, 32, 1);
    tex.refresh();
  }
  // Pipe section floating on a hanger rod (plumbing world's moving platform).
  {
    const { tex, ctx } = canvas(scene, "mover-pipe", 32, 8);
    ctx.fillStyle = "#7A4419"; ctx.fillRect(0, 0, 32, 8);
    ctx.fillStyle = "#C87533"; ctx.fillRect(0, 1, 32, 6);
    ctx.fillStyle = "#E39A5B"; ctx.fillRect(0, 2, 32, 1);
    ctx.fillStyle = "#7A4419"; ctx.fillRect(0, 0, 3, 8); ctx.fillRect(29, 0, 3, 8);
    tex.refresh();
  }
  // Groundwater filling a trench (animated surface).
  for (let f = 0; f < 2; f++) {
    const { tex, ctx } = canvas(scene, `water-${f}`, 16, 8);
    ctx.fillStyle = "rgba(39,105,160,0.85)"; ctx.fillRect(0, 2, 16, 6);
    ctx.fillStyle = "rgba(160,210,245,0.9)";
    for (let x = 0; x < 16; x++) if ((x + f * 2) % 8 < 4) ctx.fillRect(x, 1 + ((x + f * 2) % 8 < 2 ? 0 : 1), 1, 1);
    tex.refresh();
  }
}
