import Phaser from "phaser";
import type { WorldView } from "../../../shared/types";
import { CTS, makeAllTextures } from "../art/textures";
import { BODY, DISPLAY, FONT, PIXEL, STENCIL, setupCamera, state } from "../state";

const ANIMS: [string, string[], number][] = [
  ["hero-walk", ["hero-1", "hero-2"], 10],
  ["bug-walk", ["bug-0", "bug-1"], 6],
  ["bull-walk", ["bull-0", "bull-1"], 6],
  ["clash-spin", ["clash-0", "clash-1"], 8],
  ["coin-spin", ["coin-0", "coin-1"], 5],
  ["drone-fly", ["drone-0", "drone-1"], 14],
  ["fitting-flap", ["fitting-0", "fitting-1"], 6],
  ["gull-flap", ["gull-0", "gull-1"], 5],
];

export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  /**
   * focusTaskId: reopen that world's map on that stage. site: go to the job-site overview instead.
   * shop: back to the gear shop (after buying, so the hero is redrawn in the new gear).
   * view: a fresh view the caller already has (skips the reload).
   */
  async create(data: { focusTaskId?: string; site?: boolean; shop?: boolean; view?: WorldView }) {
    setupCamera(this);
    this.cameras.main.setBackgroundColor(CTS.navy);
    const msg = this.add.text(240, 135, "LOADING...", FONT).setOrigin(0.5);

    try {
      await Promise.all([PIXEL, DISPLAY, STENCIL, BODY].map((f) => document.fonts.load(`16px ${f}`)));
    } catch {
      // Fallback fonts are fine.
    }

    let view: WorldView;
    try {
      view = data?.view ?? await state.backend.world();
    } catch (err) {
      if (!this.sys.game?.renderer || this.game !== state.game) return;
      msg.setText(`COULD NOT LOAD\n\n${(err as Error).message}\n\nENTER to retry`)
        .setAlign("center")
        .setWordWrapWidth(440);
      this.input.keyboard!.once("keydown-ENTER", () => this.scene.restart({}));
      return;
    }

    // The game may have been destroyed or replaced while we awaited (navigation, hot reload, React remount).
    if (!this.sys.game?.renderer || this.game !== state.game) return;
    state.view = view;

    // Nothing else may be drawing while the textures are swapped out underneath it.
    this.scene.manager.getScenes(true).forEach((s) => s !== this && s.scene.stop());

    // Textures depend on earned power-ups, so rebuild them (and the anims pointing at them).
    ANIMS.forEach(([key]) => this.anims.exists(key) && this.anims.remove(key));
    const earned = new Set(view.powerUps.filter((p) => p.earned).map((p) => p.icon));
    makeAllTextures(this, earned, view.locker.wearing);
    ANIMS.forEach(([key, frames, frameRate]) =>
      this.anims.create({ key, frames: frames.map((f) => ({ key: f })), frameRate, repeat: -1 }),
    );

    if (!state.titled) {
      state.titled = true;
      this.scene.start("Title");
    } else if (data?.shop) {
      this.scene.start("Shop");
    } else if (data?.focusTaskId && !data.site) {
      this.scene.start("WorldMap", { focusTaskId: data.focusTaskId });
    } else {
      this.scene.start("SiteMap", { worldIdx: state.worldIdx });
    }
  }
}
