// Procedural level layout. Pure and seeded by the task id, so a task always yields the same stage.
// Each world mixes in its own job-site pieces: springs and giving-way planks on the site, conveyors and swinging
// beams in the mechanical room, leaks and flooded trenches underground, lifts and wind on the steel.

export const TILE = 16;
export const GROUND_ROW = 15; // top of the ground in tile rows (y = 240px)

export type PowerKind = "hardhat" | "nailgun" | "coffee" | "spring";
export type EnemyKind = "bug" | "clash" | "drone" | "fitting" | "gull";

export interface Mover {
  /** Centre of the platform in px at its start position. */
  x: number;
  y: number;
  axis: "x" | "y";
  /** How far it travels from the start, in px (positive: right / up). */
  range: number;
  kind: "beam" | "lift" | "pipe";
}

export interface LevelSpec {
  width: number;
  ground: boolean[];
  bricks: { x: number; y: number }[];
  beams: { x: number; y: number }[];
  pipes: { x: number; h: number; secret?: boolean }[];
  blocks: { x: number; y: number; index: number; item?: PowerKind }[];
  coins: { x: number; y: number }[];
  enemies: { x: number; y: number; kind: EnemyKind }[];
  movers: Mover[];
  springs: { x: number }[];
  conveyors: { x: number; len: number; dir: 1 | -1 }[];
  planks: { x: number; y: number }[];
  leaks: { x: number }[];
  /** Invisible crates that only show up when hit from below. */
  hidden: { x: number; y: number }[];
  /** An enterable pipe leading to a bonus room, and the pipe you come back out of. */
  secret: { pipeX: number; exitX: number } | null;
  /** Gaps are flooded trenches (plumbing world). */
  water: boolean;
  /** Gusts push you around (topping-out world). */
  wind: boolean;
  checkpoints: number[];
  flagX: number;
  boss: { x: number; arenaStart: number; arenaEnd: number } | null;
}

export function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Chunk =
  | "coins" | "gap" | "pipes" | "stairs" | "platforms" | "blocks" | "enemies"
  | "itembox" | "springs" | "crumble" | "movingBeam" | "lift" | "conveyor" | "leaks" | "flyers" | "secret";

/** The job-site pieces each world draws its stretches from. */
const FILLERS: Record<number, Chunk[]> = {
  1: ["gap", "pipes", "stairs", "platforms", "enemies", "coins", "springs", "crumble", "flyers"],
  2: ["gap", "pipes", "stairs", "enemies", "coins", "conveyor", "movingBeam", "flyers", "springs", "conveyor"],
  3: ["gap", "pipes", "stairs", "enemies", "coins", "leaks", "movingBeam", "crumble", "leaks"],
  4: ["gap", "pipes", "enemies", "movingBeam", "lift", "crumble", "flyers", "springs", "flyers", "movingBeam"],
};

/** Power-ups the crates of each world can hold. */
const ITEMS: Record<number, PowerKind[]> = {
  1: ["hardhat", "spring", "hardhat"],
  2: ["hardhat", "nailgun", "coffee"],
  3: ["nailgun", "spring", "coffee", "hardhat"],
  4: ["hardhat", "nailgun", "coffee", "spring"],
};

const FLYER: Record<number, EnemyKind> = { 1: "drone", 2: "fitting", 3: "drone", 4: "gull" };

export function generateLevel(seedKey: string, world: number, blockCount: number, castle: boolean): LevelSpec {
  const rng = mulberry32(hashString(seedKey));
  const pick = <T,>(arr: T[]) => arr[Math.floor(rng() * arr.length)];
  const w = Math.min(4, Math.max(1, world));

  const spec: LevelSpec = {
    width: 0, ground: [], bricks: [], beams: [], pipes: [], blocks: [], coins: [], enemies: [],
    movers: [], springs: [], conveyors: [], planks: [], leaks: [], hidden: [], secret: null,
    water: w === 3, wind: w === 4 && !castle,
    checkpoints: [], flagX: 0, boss: null,
  };
  const ensure = (x: number) => { while (spec.ground.length <= x) spec.ground.push(true); };
  const gap = (from: number, len: number) => { ensure(from + len); for (let i = 0; i < len; i++) spec.ground[from + i] = false; };
  const walker = (): EnemyKind => {
    if (w === 3) return rng() < 0.7 ? "clash" : "bug";
    if (w === 4) return rng() < 0.5 ? "clash" : "bug";
    return "bug";
  };
  const wall = (col: number, h: number) => { for (let r = 0; r < h; r++) spec.bricks.push({ x: col, y: 14 - r }); };

  let nextBlock = 0;
  const qblock = (x: number, y: number) => {
    const index = nextBlock < blockCount ? nextBlock++ : -1;
    spec.blocks.push({ x, y, index });
  };
  let items = 0;
  const itemCrate = (x: number, y: number) => {
    // A boss stage's first crate always holds a hard hat: one free hit for the fight.
    const item = castle && items === 0 ? "hardhat" : pick(ITEMS[w]);
    items++;
    spec.blocks.push({ x, y, index: -1, item });
  };

  const builders: Record<Chunk, (x: number) => number> = {
    coins: (x) => {
      for (let i = 0; i < 6; i++) spec.coins.push({ x: x + 2 + i, y: i === 0 || i === 5 ? 13 : 12 });
      return 10;
    },
    gap: (x) => {
      const g = Math.min(3, 2 + (rng() < 0.3 + w * 0.1 ? 1 : 0));
      gap(x + 3, g);
      for (let i = 0; i < g; i++) spec.coins.push({ x: x + 3 + i, y: 11 });
      return 3 + g + 4;
    },
    pipes: (x) => {
      spec.pipes.push({ x: x + 2, h: 2 });
      spec.enemies.push({ x: x + 6, y: 14, kind: walker() });
      spec.pipes.push({ x: x + 9, h: rng() < 0.5 ? 2 : 3 });
      return 13;
    },
    stairs: (x) => {
      [1, 2, 3].forEach((h, i) => { for (let r = 0; r < h; r++) spec.bricks.push({ x: x + 2 + i, y: 14 - r }); });
      [3, 2, 1].forEach((h, i) => { for (let r = 0; r < h; r++) spec.bricks.push({ x: x + 7 + i, y: 14 - r }); });
      spec.coins.push({ x: x + 5, y: 10 }, { x: x + 6, y: 10 });
      return 12;
    },
    platforms: (x) => {
      gap(x + 3, 6);
      for (let i = 0; i < 4; i++) {
        spec.beams.push({ x: x + 4 + i, y: 12 });
        spec.coins.push({ x: x + 4 + i, y: 10 });
      }
      return 12;
    },
    blocks: (x) => {
      for (let i = 0; i < 5; i++) {
        const col = x + 2 + i;
        if (i === 1 || i === 3) qblock(col, 11);
        else spec.bricks.push({ x: col, y: 11 });
      }
      spec.enemies.push({ x: x + 8, y: 14, kind: walker() });
      return 11;
    },
    enemies: (x) => {
      spec.enemies.push({ x: x + 4, y: 14, kind: walker() });
      if (w >= 2) spec.enemies.push({ x: x + 7, y: 14, kind: walker() });
      spec.coins.push({ x: x + 5, y: 12 }, { x: x + 6, y: 12 });
      return 10;
    },
    itembox: (x) => {
      spec.bricks.push({ x: x + 3, y: 11 }, { x: x + 5, y: 11 });
      itemCrate(x + 4, 11);
      return 9;
    },
    springs: (x) => {
      // A wall too tall to jump: the spring pad gets you over, past a run of bolts up high.
      spec.springs.push({ x: x + 3 });
      wall(x + 6, 5);
      wall(x + 7, 5);
      for (let i = 0; i < 5; i++) spec.coins.push({ x: x + 4 + i, y: 6 + Math.abs(2 - i) });
      return 12;
    },
    crumble: (x) => {
      // Scaffold planks over a gap: they give way a moment after you step on them.
      gap(x + 3, 5);
      for (let i = 0; i < 5; i++) {
        spec.planks.push({ x: x + 3 + i, y: 12 });
        if (i % 2 === 0) spec.coins.push({ x: x + 3 + i, y: 10 });
      }
      return 11;
    },
    movingBeam: (x) => {
      // A beam on a crane hook (or a pipe on its hanger, underground) ferries you over a wide gap.
      gap(x + 3, 6);
      spec.movers.push({ x: (x + 4) * TILE + TILE, y: 12 * TILE + 4, axis: "x", range: 3 * TILE, kind: w === 3 ? "pipe" : "beam" });
      for (let i = 0; i < 5; i++) spec.coins.push({ x: x + 4 + i, y: 10 });
      return 12;
    },
    lift: (x) => {
      // A wall of block too tall to climb: the scissor lift takes you up.
      wall(x + 7, 6);
      wall(x + 8, 6);
      spec.movers.push({ x: (x + 5) * TILE + TILE, y: GROUND_ROW * TILE - 4, axis: "y", range: 100, kind: "lift" });
      spec.coins.push({ x: x + 7, y: 7 }, { x: x + 8, y: 7 }, { x: x + 10, y: 13 }, { x: x + 11, y: 13 });
      return 13;
    },
    conveyor: (x) => {
      const dir: 1 | -1 = rng() < 0.6 ? -1 : 1;
      spec.conveyors.push({ x: x + 2, len: 7, dir });
      spec.enemies.push({ x: x + 7, y: 14, kind: walker() });
      for (let i = 0; i < 4; i++) spec.coins.push({ x: x + 3 + i, y: 12 });
      return 11;
    },
    leaks: (x) => {
      // Bad joints overhead: drips fall on a rhythm. Time your run.
      spec.leaks.push({ x: x + 3 }, { x: x + 7 });
      for (let i = 0; i < 6; i++) spec.coins.push({ x: x + 2 + i, y: 13 });
      return 11;
    },
    flyers: (x) => {
      spec.enemies.push({ x: x + 5, y: 10, kind: FLYER[w] });
      if (w >= 2) spec.enemies.push({ x: x + 9, y: 9, kind: FLYER[w] });
      spec.coins.push({ x: x + 4, y: 13 }, { x: x + 5, y: 13 }, { x: x + 6, y: 13 });
      return 11;
    },
    secret: (x) => {
      // Looks like any other pipe. Stand on it and press DOWN.
      spec.pipes.push({ x: x + 2, h: 2, secret: true });
      spec.pipes.push({ x: x + 10, h: 2 });
      spec.secret = { pipeX: x + 2, exitX: x + 10 };
      spec.coins.push({ x: x + 6, y: 12 }, { x: x + 7, y: 12 });
      return 14;
    },
  };

  // Enough block chunks for every subtask (2 per chunk), at least one bonus block chunk.
  const blockChunks = Math.max(1, Math.ceil(blockCount / 2));
  const total = Math.max(6 + w, blockChunks + 4);
  const chunks: Chunk[] = Array(blockChunks).fill("blocks");
  chunks.push("itembox");
  if (total > 9) chunks.push("itembox");
  if (!castle && rng() < 0.75) chunks.push("secret");
  while (chunks.length < total) chunks.push(pick(FILLERS[w]));
  for (let i = chunks.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [chunks[i], chunks[j]] = [chunks[j], chunks[i]];
  }
  chunks.unshift("coins");

  let x = 8; // safe start
  spec.checkpoints.push(3);
  chunks.forEach((c, i) => {
    spec.checkpoints.push(x);
    // One crate in every stage hides where nothing shows: right after the opening bolts.
    if (i === 0) spec.hidden.push({ x: x + 8, y: 11 });
    x += builders[c](x);
    ensure(x);
  });

  if (castle) {
    spec.checkpoints.push(x + 1);
    // A wider, flat arena so there's room to dodge each boss's attacks.
    const arenaStart = x;
    const arenaEnd = x + 26;
    spec.boss = { x: x + 18, arenaStart, arenaEnd };
    x = arenaEnd;
  }

  x += 12;
  ensure(x);
  spec.flagX = x - 7;
  spec.width = x;
  spec.ground = spec.ground.slice(0, x);
  return spec;
}
