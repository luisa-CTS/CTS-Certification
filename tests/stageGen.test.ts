import { describe, expect, it } from "vitest";
import { generateLevel } from "../src/game/stageGen";

describe("generateLevel", () => {
  it("is deterministic per task id", () => {
    expect(generateLevel("86bc178km", 3, 4, false)).toEqual(generateLevel("86bc178km", 3, 4, false));
    expect(generateLevel("86bc178km", 3, 4, false)).not.toEqual(generateLevel("86bc178kt", 3, 4, false));
  });

  it("places one question block per subtask", () => {
    const spec = generateLevel("abc", 2, 7, false);
    const indexes = spec.blocks.map((b) => b.index).filter((i) => i >= 0).sort((a, b) => a - b);
    expect(indexes).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("keeps the start and the flag on solid ground and gaps jumpable", () => {
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      const spec = generateLevel(seed, 4, 3, true);
      expect(spec.ground.slice(0, 8).every(Boolean)).toBe(true);
      expect(spec.ground.slice(spec.flagX - 3, spec.width).every(Boolean)).toBe(true);
      let run = 0;
      for (const g of spec.ground) {
        run = g ? 0 : run + 1;
        expect(run).toBeLessThanOrEqual(6);
      }
      expect(spec.boss).not.toBeNull();
      expect(spec.ground.slice(spec.boss!.arenaStart, spec.boss!.arenaEnd).every(Boolean)).toBe(true);
    }
  });

  it("gives every world its own pieces, enemies and power-up crates", () => {
    const seeds = Array.from({ length: 40 }, (_, i) => `task-${i}`);
    const levels = (world: number) => seeds.map((s) => generateLevel(s, world, 4, false));
    const kinds = (world: number) => new Set(levels(world).flatMap((l) => l.enemies.map((e) => e.kind)));

    expect(kinds(1)).toContain("drone");
    expect(kinds(2)).toContain("fitting");
    expect(kinds(3)).toContain("clash");
    expect(kinds(4)).toContain("gull");
    expect(levels(1).some((l) => l.springs.length && l.planks.length)).toBe(true);
    expect(levels(2).some((l) => l.conveyors.length)).toBe(true);
    expect(levels(3).every((l) => l.water) && levels(3).some((l) => l.leaks.length)).toBe(true);
    expect(levels(4).every((l) => l.wind) && levels(4).some((l) => l.movers.some((m) => m.kind === "lift"))).toBe(true);

    for (const l of [...levels(1), ...levels(3)]) {
      // At least one power-up crate and exactly one hidden crate per stage.
      expect(l.blocks.some((b) => b.item)).toBe(true);
      expect(l.hidden).toHaveLength(1);
      // A secret pipe always has a pipe to come back out of.
      if (l.secret) {
        expect(l.pipes.find((p) => p.x === l.secret!.pipeX)?.secret).toBe(true);
        expect(l.pipes.some((p) => p.x === l.secret!.exitX)).toBe(true);
      }
    }
    expect(levels(2).filter((l) => l.secret).length).toBeGreaterThan(20);
  });

  it("hands out a hard hat before every boss and keeps the wind out of the Big Bull's arena", () => {
    for (const seed of ["a", "b", "c", "d"]) {
      const spec = generateLevel(seed, 4, 0, true);
      expect(spec.blocks.find((b) => b.item)?.item).toBe("hardhat");
      expect(spec.wind).toBe(false);
      expect(spec.secret).toBeNull();
    }
  });
});
