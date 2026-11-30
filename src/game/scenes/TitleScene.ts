import Phaser from "phaser";
import { CTS, drawBlueprint, drawCrane, hex } from "../art/textures";
import { playMusic } from "../audio/music";
import { audio, sfx } from "../audio/sfx";
import { DISPLAY, FONT, STENCIL, setupCamera, state } from "../state";

export class TitleScene extends Phaser.Scene {
  constructor() {
    super("Title");
  }

  create() {
    const view = state.view!;
    setupCamera(this);
    this.cameras.main.setBackgroundColor(CTS.navy);
    const g = this.add.graphics();
    drawBlueprint(g, 480, 270);
    drawCrane(g, 400, 230, 150, hex(CTS.navy2));
    drawCrane(g, 70, 230, 110, hex(CTS.navy2), true);
    g.fillStyle(hex(CTS.navy2), 1).fillRect(0, 230, 480, 40);
    g.fillStyle(hex(CTS.orange), 1).fillRect(0, 230, 480, 3);

    const noBull = this.add.text(240, 66, "NO BULL", { fontFamily: STENCIL, fontSize: "54px", color: CTS.white }).setOrigin(0.5);
    const justBuild = this.add.text(240, 114, "JUST BUILD", { fontFamily: STENCIL, fontSize: "54px", color: CTS.orange }).setOrigin(0.5);
    this.add.text(justBuild.x + justBuild.width / 2 + 2, 92, "TM", { fontFamily: DISPLAY, fontSize: "10px", color: CTS.white });
    [noBull, justBuild].forEach((t, i) => {
      t.setScale(0.4).setAlpha(0);
      this.tweens.add({ targets: t, scale: 1, alpha: 1, delay: 150 + i * 250, duration: 350, ease: "Back.Out" });
    });

    this.add.text(240, 160, "CTS ONBOARDING  ·  CERTIFIED BIM MODELER", { fontFamily: DISPLAY, fontSize: "20px", color: CTS.white }).setOrigin(0.5);
    const first = view.player.name.split(" ")[0].toUpperCase();
    this.add.text(240, 184, `WELCOME TO THE CREW, ${first}`, { ...FONT, color: CTS.orangeLight }).setOrigin(0.5);

    const press = this.add.text(240, 250, "PRESS ENTER TO CLOCK IN", { ...FONT, color: CTS.white }).setOrigin(0.5);
    this.tweens.add({ targets: press, alpha: 0.2, duration: 600, yoyo: true, repeat: -1 });

    const hero = this.add.sprite(-20, 222, "hero-0").play("hero-walk");
    this.tweens.add({ targets: hero, x: 500, duration: 9000, repeat: -1 });

    const go = () => {
      audio();
      sfx.powerup();
      this.cameras.main.fadeOut(300, 13, 29, 44);
      this.time.delayedCall(320, () => this.scene.start("SiteMap", {}));
    };
    this.input.keyboard!.once("keydown-ENTER", go);
    this.input.keyboard!.once("keydown-SPACE", go);
    this.input.once("pointerdown", go);
    this.input.keyboard!.on("keydown", () => audio());
    playMusic("map");
  }
}
