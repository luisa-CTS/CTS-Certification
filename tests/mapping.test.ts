import { describe, expect, it } from "vitest";
import {
  buildWorlds, coinValue, isCastle, journeyDay, powerUps, stageReward, tasksFor, worldFor,
} from "../server/mapping";
import type { OTask, TemplateTask } from "../shared/types";

function task(over: Partial<OTask> & { name: string }): OTask {
  return {
    id: over.name, description: "", done: false, review: null, priority: null, category: null,
    day: null, parentId: null, orderindex: 0, dateClosed: null, url: "https://app.clickup.com/t/x", ...over,
  };
}

describe("tasksFor", () => {
  const template: TemplateTask[] = ["a", "b", "c", "d"].map((id, i) => ({
    id, name: id, description: "", priority: null, parentId: null, orderindex: i, category: null, day: null, url: "",
  }));

  it("marks pending and approved check-ins as done, rejected and missing as not done", () => {
    const tasks = tasksFor(template, {
      cleared: {},
      checkins: {
        a: { at: 1, status: "pending" },
        b: { at: 2, status: "approved" },
        c: { at: 3, status: "rejected" },
      },
    });
    expect(tasks.map((t) => [t.id, t.done, t.review])).toEqual([
      ["a", true, "pending"], ["b", true, "approved"], ["c", false, "rejected"], ["d", false, null],
    ]);
    expect(tasks[1].dateClosed).toBe(2);
    expect(tasks[2].dateClosed).toBeNull();
  });
});

describe("worldFor", () => {
  it("uses the week prefix first", () => {
    expect(worldFor(task({ name: "W3.6 Run the Clash Test", day: 1 }))).toEqual({ world: 3, source: "prefix" });
  });
  it("falls back to onboarding day, then category, then keyword", () => {
    expect(worldFor(task({ name: "Builders Story", day: 7 }))).toEqual({ world: 2, source: "day" });
    expect(worldFor(task({ name: "Builders Story", category: "Manager Review" }))).toEqual({ world: 4, source: "category" });
    expect(worldFor(task({ name: "Plumbing Basics" }))).toEqual({ world: 3, source: "keyword" });
    expect(worldFor(task({ name: "Builders Story" }))).toEqual({ world: 1, source: "default" });
  });
});

describe("castles and coins", () => {
  it("detects deliveries as castles", () => {
    expect(isCastle("W2.10 Week 2 Delivery: One Plan Sheet")).toBe(true);
    expect(isCastle("W4.10 30-Day Gate Review")).toBe(true);
    expect(isCastle("W4.9 Export and Submit")).toBe(false);
  });
  it("multiplies by priority and adds castle bonus", () => {
    expect(coinValue(task({ name: "a" }), false)).toBe(10);
    expect(coinValue(task({ name: "a", priority: "high" }), false)).toBe(20);
    expect(coinValue(task({ name: "a", priority: "urgent" }), true)).toBe(80);
  });
});

describe("buildWorlds", () => {
  const tasks = [
    task({ name: "W4.10 30-Day Gate Review", priority: "urgent" }),
    task({ name: "W4.2 Create the Package View Templates", done: true }),
    task({ name: "W4.1 Scope Information Planning" }),
    task({ name: "Plumbing Basics", done: true }),
    task({ name: "Subtask 1: Introduction to Plumbing in AEC", parentId: "Plumbing Basics", done: true }),
    task({ name: "Subtask 2: Basic Plumbing Concepts", parentId: "Plumbing Basics" }),
    task({ name: "Deep child", parentId: "Subtask 2: Basic Plumbing Concepts" }),
  ];
  const worlds = buildWorlds(tasks, { cleared: { "Plumbing Basics": { coins: 30, quizCorrect: 1, quizTotal: 2, at: 0 } }, checkins: {} }, new Set());

  it("orders W-stages numerically with the castle last", () => {
    expect(worlds[3].stages.map((s) => s.name)).toEqual([
      "W4.1 Scope Information Planning", "W4.2 Create the Package View Templates", "W4.10 30-Day Gate Review",
    ]);
  });
  it("turns all descendants into blocks of the root stage", () => {
    const plumbing = worlds[2].stages[0];
    expect(plumbing.blocks.map((b) => b.name)).toEqual([
      "Subtask 1: Introduction to Plumbing in AEC", "Subtask 2: Basic Plumbing Concepts", "Deep child",
    ]);
    expect(plumbing).toMatchObject({ unlocked: true, cleared: true });
  });
  it("locks stages whose task is not done", () => {
    expect(worlds[3].stages[0].unlocked).toBe(false);
  });
});

describe("powerUps", () => {
  it("earns a power-up only when every task in the category is done", () => {
    const ups = powerUps([
      task({ name: "a", category: "Communication", done: true }),
      task({ name: "b", category: "Communication", done: false }),
      task({ name: "c", category: "Tools & Systems", done: true }),
    ]);
    expect(ups.find((p) => p.category === "Communication")).toMatchObject({ earned: false, done: 1, total: 2 });
    expect(ups.find((p) => p.category === "Tools & Systems")?.earned).toBe(true);
    expect(ups.find((p) => p.category === "Manager Review")?.earned).toBe(false);
  });
});

describe("stageReward / journeyDay", () => {
  it("caps collected coins so the client cannot inflate the score", () => {
    const [stage] = buildWorlds([task({ name: "x", done: true })], { cleared: {}, checkins: {} }, new Set())[0].stages;
    expect(stageReward(stage, 9999, 2)).toBe(10 + 80 + 10);
    expect(stageReward(stage, -5, 0)).toBe(10);
  });
  it("counts the journey day from the start date, capped at 30", () => {
    const start = "2026-10-01";
    expect(journeyDay(start, new Date("2026-10-01T12:00:00").getTime())).toBe(1);
    expect(journeyDay(start, new Date("2026-10-05T12:00:00").getTime())).toBe(5);
    expect(journeyDay(start, new Date("2027-01-01T12:00:00").getTime())).toBe(30);
  });
});
