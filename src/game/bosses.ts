// Each world's boss fights differently. The bull always charges and can be stomped; on top of that:
//   W1 The Paperwork Bull throws RFIs in an arc.
//   W2 The Spool Bull rolls pipe spools along the floor (jump them).
//   W3 The Clash Bull sets off floor vents (a blinking grate means steam is coming) and jumps more.
//   W4 The Big Bull fights in three rounds: charge, then falling beams (a shadow marks the spot), then everything.
// Every attack is telegraphed or slow enough to read, so the fight is about timing, not luck.
import Phaser from "phaser";
import { CTS, hex } from "./art/textures";
import { sfx } from "./audio/sfx";
import { STENCIL, body } from "./state";

type Sprite = Phaser.Physics.Arcade.Sprite;
type Body = Phaser.Physics.Arcade.Body;

export interface Arena {
  left: number;
  right: number;
  /** y of the top of the ground. */
  groundY: number;
}

export class BossBrain {
  /** Things that hurt and collide with the level (papers, spools, beams). */
  readonly hazards: Phaser.Physics.Arcade.Group;
  /** Things that hurt but ignore the level (steam columns). */
  readonly zones: Phaser.Physics.Arcade.Group;
  private cooldown = 1.6;
  private vents: Phaser.GameObjects.Image[] = [];
  private round = 1;
  private stopped = false;

  constructor(
    private scene: Phaser.Scene,
    private world: number,
    private boss: Sprite,
    private hero: Sprite,
    private arena: Arena,
    private maxHp: number,
  ) {
    this.hazards = scene.physics.add.group();
    this.zones = scene.physics.add.group({ allowGravity: false, immovable: true });
    if (world === 3) {
      const span = arena.right - arena.left;
      for (let i = 1; i <= 4; i++) {
        this.vents.push(scene.add.image(arena.left + (span * i) / 5, arena.groundY - 2, "vent").setDepth(4));
      }
    }
  }

  /** Charge speed: angrier with every hit, and the Big Bull is faster in later rounds. */
  chargeSpeed(hp: number) {
    const base = this.world === 4 ? 70 : this.world === 2 ? 55 : 60;
    return base + (this.maxHp - hp) * (this.world === 4 ? 18 : 28);
  }

  /** Per-frame chance of a hop when on the ground. */
  jumpChance() {
    return this.world === 3 ? 0.03 : this.world === 4 && this.round === 3 ? 0.02 : 0.01;
  }

  onHit(hp: number) {
    if (this.world !== 4) return;
    const round = hp > this.maxHp * (2 / 3) ? 1 : hp > this.maxHp / 3 ? 2 : 3;
    if (round !== this.round) {
      this.round = round;
      this.callout(round === 2 ? "ROUND 2 · FALLING BEAMS" : "ROUND 3 · EVERYTHING AT ONCE");
      this.cooldown = 1.4;
    }
  }

  update(dt: number) {
    if (this.stopped || !this.boss.active) return;
    this.tidy();
    this.cooldown -= dt;
    if (this.cooldown > 0) return;
    switch (this.world) {
      case 1:
        this.throwPaper();
        this.cooldown = Phaser.Math.FloatBetween(1.5, 2.3);
        break;
      case 2:
        this.rollSpool();
        this.cooldown = Phaser.Math.FloatBetween(2.0, 2.8);
        break;
      case 3:
        this.fireVents(this.vents.length > 2 && Math.random() < 0.5 ? 2 : 1);
        this.cooldown = 2.6;
        break;
      default:
        if (this.round === 1) { this.cooldown = 99; return; }
        this.dropBeam();
        if (this.round === 3 && Math.random() < 0.5) this.scene.time.delayedCall(500, () => this.throwPaper());
        this.cooldown = this.round === 3 ? 1.5 : 1.9;
    }
  }

  stop() {
    this.stopped = true;
    this.hazards.clear(true, true);
    this.zones.clear(true, true);
    this.vents.forEach((v) => v.setTint(0x666666));
  }

  // ---------- attacks ----------

  private throwPaper() {
    if (this.stopped || !this.boss.active) return;
    const p = this.hazards.create(this.boss.x, this.boss.y - 14, "rfi-paper") as Sprite;
    const dx = Phaser.Math.Clamp((this.hero.x - this.boss.x) * 0.9, -210, 210);
    p.setVelocity(dx, -270).setAngularVelocity(dx > 0 ? 360 : -360).setDepth(6);
    p.setData("kind", "paper");
    sfx.jump();
  }

  private rollSpool() {
    const dir = this.hero.x < this.boss.x ? -1 : 1;
    const s = this.hazards.create(this.boss.x + dir * 14, this.arena.groundY - 9, "spool") as Sprite;
    s.setCircle(7, 1, 1).setDepth(6);
    s.setData("kind", "spool").setData("dir", dir);
    s.setVelocityX(dir * 135);
    sfx.bump();
  }

  private fireVents(count: number) {
    const picks = Phaser.Utils.Array.Shuffle([...this.vents])
      // Never right under the player's feet with no warning: the blink gives them time to move.
      .slice(0, count);
    for (const v of picks) {
      v.setTint(hex(CTS.orange));
      this.scene.tweens.add({ targets: v, alpha: 0.4, duration: 120, yoyo: true, repeat: 3 });
      this.scene.time.delayedCall(850, () => {
        if (this.stopped) return;
        v.clearTint();
        const steam = this.zones.create(v.x, this.arena.groundY - 30, "steam") as Sprite;
        steam.setDepth(5).setAlpha(0.95);
        (steam.body as Body).setSize(8, 52).setOffset(3, 4);
        steam.setData("kind", "steam");
        this.scene.tweens.add({ targets: steam, scaleX: { from: 0.6, to: 1.1 }, duration: 160 });
        this.scene.time.delayedCall(1150, () => steam.destroy());
      });
    }
  }

  private dropBeam() {
    const x = Phaser.Math.Clamp(this.hero.x + Phaser.Math.Between(-10, 10), this.arena.left + 24, this.arena.right - 24);
    const shadow = this.scene.add.image(x, this.arena.groundY - 1, "beam-shadow").setDepth(4).setAlpha(0.2);
    this.scene.tweens.add({ targets: shadow, alpha: 0.9, scaleX: { from: 0.5, to: 1 }, duration: 850 });
    // The shadow stays until the beam lands (or the fight ends), so the spot is always marked.
    this.scene.time.delayedCall(3000, () => shadow.destroy());
    this.scene.time.delayedCall(900, () => {
      if (this.stopped) return shadow.destroy();
      const cam = this.scene.cameras.main;
      const b = this.hazards.create(x, cam.scrollY + 24, "beam-fall") as Sprite;
      b.setDepth(6).setVelocityY(120).setData("kind", "beam").setData("shadow", shadow);
      (b.body as Body).setSize(36, 6).setOffset(2, 1);
    });
  }

  /** Removes spent hazards: landed papers and beams, spools that left the arena. */
  private tidy() {
    this.hazards.getChildren().forEach((obj) => {
      const h = obj as Sprite;
      const b = h.body as Body | null;
      if (!b) return;
      const kind = h.getData("kind");
      if ((kind === "paper" || kind === "beam") && b.blocked.down) {
        if (kind === "beam") {
          (h.getData("shadow") as Phaser.GameObjects.Image | undefined)?.destroy();
          this.scene.cameras.main.shake(140, 0.008);
          sfx.bump();
          this.dust(h.x, this.arena.groundY);
        }
        h.destroy();
        return;
      }
      if (kind === "spool") {
        const dir = h.getData("dir") as number;
        h.setVelocityX(dir * 135);
        h.rotation += dir * 0.12;
        if (b.blocked.left || b.blocked.right || h.x < this.arena.left - 8 || h.x > this.arena.right + 8) h.destroy();
      }
      if (h.y > 320) h.destroy();
    });
  }

  private dust(x: number, y: number) {
    for (let i = 0; i < 6; i++) {
      const p = this.scene.add.rectangle(x + Phaser.Math.Between(-16, 16), y - 2, 3, 3, 0xcfc2a5).setDepth(6);
      this.scene.tweens.add({
        targets: p, y: y - Phaser.Math.Between(6, 16), x: p.x + Phaser.Math.Between(-10, 10), alpha: 0,
        duration: 420, onComplete: () => p.destroy(),
      });
    }
  }

  private callout(text: string) {
    const t = this.scene.add.text(240, 60, text, { fontFamily: STENCIL, fontSize: "26px", color: CTS.orange, stroke: CTS.navy, strokeThickness: 6 })
      .setOrigin(0.5).setScrollFactor(0).setDepth(30).setAlpha(0);
    const sub = this.scene.add.text(240, 82, "STAY OUT FROM UNDER THE SHADOWS", body(9, CTS.white)).setOrigin(0.5).setScrollFactor(0).setDepth(30).setAlpha(0);
    sfx.powerup();
    this.scene.tweens.add({ targets: [t, sub], alpha: 1, duration: 200 });
    this.scene.tweens.add({ targets: [t, sub], alpha: 0, delay: 1800, duration: 400, onComplete: () => { t.destroy(); sub.destroy(); } });
  }
}
