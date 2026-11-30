import Phaser from "phaser";
import type { Stage, WorldView } from "../../shared/types";
import type { GameBackend } from "./backend";

export const state = {
  /** The live game. A game being torn down (page change, React remount) must not touch shared state. */
  game: null as Phaser.Game | null,
  backend: null as unknown as GameBackend,
  view: null as WorldView | null,
  worldIdx: 0,
  sel: [0, 0, 0, 0],
  /** Map selection was already placed once this session. */
  placed: false,
  /** Title screen already shown this session. */
  titled: false,
};

export const WORLD_THEMES = ["site", "mech", "plumb", "tower"];
export const worldTheme = (worldId: number) => WORLD_THEMES[worldId - 1] ?? "site";

/** Drawing-sheet number shown in each world's title block. */
export const SHEETS = ["G-001", "M-101", "P-101", "A-401"];

export const BOSSES: Record<number, { name: string; tint: number; attack: string; hp: number }> = {
  1: { name: "THE PAPERWORK BULL", tint: 0xffffff, attack: "DODGE THE FLYING RFIs · STOMP IT 3 TIMES", hp: 3 },
  2: { name: "THE SPOOL BULL", tint: 0xa9c7e6, attack: "JUMP THE ROLLING SPOOLS · STOMP IT 4 TIMES", hp: 4 },
  3: { name: "THE CLASH BULL", tint: 0xff9c8a, attack: "MIND THE STEAM VENTS · STOMP IT 4 TIMES", hp: 4 },
  4: { name: "THE BIG BULL", tint: 0xffd27a, attack: "THREE ROUNDS · WATCH FOR FALLING BEAMS", hp: 6 },
};

/** What "Continue" should open: the first thing left to do, in world order. */
export function nextUp(view: WorldView): { worldIdx: number; taskId: string | null } {
  for (let wi = 0; wi < view.worlds.length; wi++) {
    const w = view.worlds[wi];
    if (w.locked) return { worldIdx: Math.max(0, wi - 1), taskId: view.worlds[wi - 1]?.stages.find((s) => s.isCastle)?.taskId ?? null };
    const todo = w.stages.find((s) => !s.isCastle && !s.cleared && s.unlocked) ?? w.stages.find((s) => !s.isCastle && !s.unlocked);
    if (todo) return { worldIdx: wi, taskId: todo.taskId };
    const castle = w.stages.find((s) => s.isCastle && !s.cleared);
    if (castle) return { worldIdx: wi, taskId: castle.taskId };
  }
  const last = view.worlds.length - 1;
  return { worldIdx: last, taskId: view.worlds[last]?.stages.at(-1)?.taskId ?? null };
}

/** Scenes are laid out on a 480×270 grid but rendered at SCALE× (1920×1080) so text and art stay sharp. */
export const SCALE = 4;
export const VIEW_W = 480;
export const VIEW_H = 270;

/**
 * Call first in every scene's create(): zooms the camera so the 480×270 layout fills the full-HD canvas,
 * and rasterizes every text object at full resolution with smooth filtering (pixel art stays nearest-neighbour).
 */
export function setupCamera(scene: Phaser.Scene) {
  scene.cameras.main.setZoom(SCALE).setOrigin(0, 0);
  const crisp = (go: Phaser.GameObjects.GameObject) => {
    if (go instanceof Phaser.GameObjects.Text) {
      go.setResolution(SCALE);
      go.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
  };
  scene.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, crisp);
  scene.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, crisp);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, crisp));
}

/**
 * Horizontal camera follow for zoomed scenes. Phaser's startFollow/setBounds assume a centred camera origin,
 * so with setOrigin(0) they scroll to the wrong place; scrollX here is simply the left edge of the view.
 */
export function trackX(cam: Phaser.Cameras.Scene2D.Camera, x: number, worldW: number, lerp = 1) {
  const target = Phaser.Math.Clamp(x - VIEW_W / 2, 0, Math.max(0, worldW - VIEW_W));
  cam.scrollX = Math.abs(target - cam.scrollX) < 0.05 ? target : cam.scrollX + (target - cam.scrollX) * lerp;
  cam.scrollY = 0;
}

export const PIXEL = '"Press Start 2P", monospace';
export const BODY = 'Questrial, "Century Gothic", system-ui, sans-serif';

/** Readable style for anything longer than a label: names, descriptions, questions, options. */
export const body = (size = 10, color = "#F4F4F4"): Phaser.Types.GameObjects.Text.TextStyle => ({
  fontFamily: BODY,
  fontSize: `${size}px`,
  color,
});
export const DISPLAY = '"Bebas Neue", Impact, sans-serif';
export const STENCIL = '"Road Rage", "Bebas Neue", Impact, sans-serif';

export const FONT: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: PIXEL,
  fontSize: "8px",
  color: "#F4F4F4",
};

export const title = (size: number, color = "#F4F4F4"): Phaser.Types.GameObjects.Text.TextStyle => ({
  fontFamily: DISPLAY,
  fontSize: `${size}px`,
  color,
});

export const stageLabel = (s: Stage, i: number) => `${s.world}-${i + 1}`;

export const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export interface Seen {
  unlocked: string[];
  powerUps: string[];
  /** World ids the player has seen open. */
  worlds?: number[];
}

/** Per-player memory of what they have already seen (for "new!" banners). */
export function loadSeen(playerId: string): Seen | null {
  try {
    const raw = localStorage.getItem(`seen:cert:${playerId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSeen(playerId: string, seen: Seen) {
  try { localStorage.setItem(`seen:cert:${playerId}`, JSON.stringify(seen)); } catch { /* ignore */ }
}

/** After a reset: remember only what's open now, so worlds that open again get their banner again. */
export function forgetSeen(view: WorldView) {
  saveSeen(view.player.id, {
    unlocked: view.worlds.flatMap((w) => w.stages).filter((s) => s.unlocked).map((s) => s.taskId),
    powerUps: view.powerUps.filter((p) => p.earned).map((p) => p.category),
    worlds: view.worlds.filter((w) => !w.locked).map((w) => w.id),
  });
}
