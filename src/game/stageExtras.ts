// The job-site pieces that make each world's stages play differently: moving beams and scissor lifts, spring
// pads, conveyor belts, scaffold planks that give way, leaking joints, flooded trenches, wind gusts, crates
// hidden in thin air, and a pipe down to a bonus room.
import Phaser from "phaser";
import { CTS, drawBlueprint } from "./art/textures";
import { sfx } from "./audio/sfx";
import { GROUND_ROW, TILE, mulberry32, hashString, type LevelSpec, type Mover, type PowerKind } from "./stageGen";
import { STENCIL, body as bodyStyle } from "./state";

type Body = Phaser.Physics.Arcade.Body;
type Sprite = Phaser.Physics.Arcade.Sprite;
type Img = Phaser.Physics.Arcade.Image;

const cx = (col: number) => col * TILE + TILE / 2;
const cy = (row: number) => row * TILE + TILE / 2;
const SPRING_V = -560;

/** What the stage scene lends the extras. */
export interface StageHost {
  scene: Phaser.Scene;
  hero: Sprite;
  solids: Phaser.Physics.Arcade.StaticGroup;
  spec: LevelSpec;
  theme: string;
  taskId: string;
  worldW: number;
  hurt(fromX: number): void;
  addBolts(n: number, x: number, y: number, label?: string): void;
  /** Launches the hero upward (a spring): the jump-cut must not shorten it. */
  launch(vy: number): void;
  addCoin(px: number, py: number, depth?: number): void;
  addCrate(px: number, py: number, item: PowerKind, depth?: number): void;
  /** Site coffee: nothing hurts. */
  rushing(): boolean;
  busy(): boolean;
}

export class StageExtras {
  private h: StageHost;
  private movers: { img: Img; m: Mover; dir: number }[] = [];
  private cables!: Phaser.GameObjects.Graphics;
  private conveyorTiles: { img: Img; dir: number }[] = [];
  private conveyorFrame = 0;
  private conveyorClock = 0;
  private drips!: Phaser.Physics.Arcade.Group;
  private leakClock = 0;
  private waterTiles: Phaser.GameObjects.Image[] = [];
  private waterClock = 0;
  private gustClock = 0;
  private gust = 0;
  private streaks: Phaser.GameObjects.Rectangle[] = [];
  private pipeHint: Phaser.GameObjects.Image | null = null;
  private exitHint: Phaser.GameObjects.Image | null = null;
  private roomX = 0;
  private roomBuilt = false;
  private warping = false;
  /** The hero is in the bonus room (the camera holds still on it). */
  inRoom = false;
  /** Set when the hero pops out of a pipe: the camera jumps instead of gliding over. */
  snap = false;

  constructor(host: StageHost) {
    this.h = host;
  }

  /** Columns whose top tile is a conveyor instead of plain ground. */
  static conveyorColumns(spec: LevelSpec): Set<number> {
    const cols = new Set<number>();
    spec.conveyors.forEach((c) => { for (let i = 0; i < c.len; i++) cols.add(c.x + i); });
    return cols;
  }

  build() {
    const { scene, spec } = this.h;
    this.cables = scene.add.graphics().setDepth(1);
    this.buildMovers();
    this.buildSprings();
    this.buildConveyors();
    this.buildPlanks();
    this.buildLeaks();
    if (spec.water) this.buildWater();
    if (spec.wind) this.buildWind();
    this.buildHidden();
    if (spec.secret) this.buildSecret();
  }

  /** How far below the screen a fall respawns (water catches you sooner). */
  fallLimit() {
    return this.h.spec.water ? 262 : 300;
  }

  /** Where the camera must sit while in the bonus room; null to follow the hero as usual. */
  cameraX(): number | null {
    return this.inRoom ? this.roomX : null;
  }

  // ---------- moving platforms ----------

  private buildMovers() {
    const { scene, hero } = this.h;
    const group = scene.physics.add.group({ allowGravity: false, immovable: true });
    this.h.spec.movers.forEach((m) => {
      const key = m.kind === "lift" ? "lift" : m.kind === "pipe" ? "mover-pipe" : "mover-beam";
      const img = group.create(m.x, m.y, key) as Img;
      img.setDepth(2);
      const b = img.body as Body;
      b.setAllowGravity(false).setImmovable(true);
      b.friction.set(1, 0); // riders move along with it sideways
      this.movers.push({ img, m, dir: 1 });
    });
    // One-way: land on them from above, jump through them from below.
    scene.physics.add.collider(hero, group, undefined, (_h, p) => {
      const hb = hero.body as Body;
      const pb = (p as Img).body as Body;
      return hb.velocity.y >= -1 && hb.bottom <= pb.top + 6;
    });
  }

  private updateMovers() {
    const g = this.cables.clear();
    for (const mv of this.movers) {
      const { img, m } = mv;
      const b = img.body as Body;
      if (m.axis === "x") {
        if (img.x >= m.x + m.range) mv.dir = -1;
        else if (img.x <= m.x) mv.dir = 1;
        b.setVelocity(mv.dir * 34, 0);
        // Crane cable down to the beam, or the hanger rod holding the pipe.
        g.lineStyle(1, m.kind === "pipe" ? 0x8e9aa6 : 0x1b1b1b, 1).lineBetween(img.x, 40, img.x, img.y - 4);
        if (m.kind === "beam") g.fillStyle(0xf2b705, 1).fillRect(img.x - 2, img.y - 8, 4, 4);
      } else {
        if (img.y <= m.y - m.range) mv.dir = 1;
        else if (img.y >= m.y) mv.dir = -1;
        b.setVelocity(0, mv.dir * 30);
        // Scissor arms from the deck down to the base.
        const top = img.y + 4, base = GROUND_ROW * TILE, half = 12;
        const steps = Math.max(1, Math.round((base - top) / 14));
        g.lineStyle(1.5, 0xc99700, 1);
        for (let i = 0; i < steps; i++) {
          const y0 = top + ((base - top) * i) / steps, y1 = top + ((base - top) * (i + 1)) / steps;
          g.lineBetween(img.x - half, y0, img.x + half, y1).lineBetween(img.x + half, y0, img.x - half, y1);
        }
        g.fillStyle(0x1b1b1b, 1).fillRect(img.x - 15, base - 4, 30, 4);
      }
    }
  }

  // ---------- spring pads ----------

  private buildSprings() {
    const { scene, hero, spec } = this.h;
    const group = scene.physics.add.staticGroup();
    spec.springs.forEach((s) => {
      const img = group.create(cx(s.x), GROUND_ROW * TILE - 5, "spring-1") as Img;
      img.setDepth(2);
    });
    scene.physics.add.overlap(hero, group, (_h, o) => {
      const sp = o as Img;
      const hb = hero.body as Body;
      if (hb.velocity.y < 0 || hb.bottom > sp.y + 2) return;
      this.h.launch(SPRING_V);
      sfx.jump();
      // Squash, then spring back.
      sp.setTexture("spring-0");
      scene.time.delayedCall(180, () => sp.active && sp.setTexture("spring-1"));
    });
  }

  // ---------- conveyor belts ----------

  private buildConveyors() {
    const { spec, solids } = this.h;
    spec.conveyors.forEach((c) => {
      for (let i = 0; i < c.len; i++) {
        if (!spec.ground[c.x + i]) continue;
        const img = solids.create(cx(c.x + i), cy(GROUND_ROW), "conveyor-0") as Img;
        img.setFlipX(c.dir < 0);
        this.conveyorTiles.push({ img, dir: c.dir });
      }
    });
  }

  private updateConveyors(dt: number) {
    if (!this.conveyorTiles.length) return;
    this.conveyorClock += dt;
    if (this.conveyorClock > 0.12) {
      this.conveyorClock = 0;
      this.conveyorFrame ^= 1;
      this.conveyorTiles.forEach((t) => t.img.setTexture(`conveyor-${this.conveyorFrame}`));
    }
    const { hero, spec } = this.h;
    const hb = hero.body as Body;
    if (!hb.blocked.down || Math.abs(hb.bottom - GROUND_ROW * TILE) > 2) return;
    const belt = spec.conveyors.find((c) => hero.x >= c.x * TILE && hero.x <= (c.x + c.len) * TILE);
    if (belt) hero.x += belt.dir * 42 * dt;
  }

  // ---------- planks that give way ----------

  private buildPlanks() {
    const { scene, hero, spec } = this.h;
    const group = scene.physics.add.staticGroup();
    spec.planks.forEach((p) => {
      const img = group.create(cx(p.x), p.y * TILE + 3, "plank") as Img;
      img.setDepth(2).setData({ home: { x: img.x, y: img.y }, falling: false });
    });
    scene.physics.add.collider(hero, group, (_h, o) => {
      const pl = o as Img;
      const hb = hero.body as Body;
      if (!(hb.blocked.down || hb.touching.down) || pl.getData("falling")) return;
      pl.setData("falling", true);
      const home = pl.getData("home") as { x: number; y: number };
      scene.tweens.add({ targets: pl, x: home.x + 1, duration: 50, yoyo: true, repeat: 3 });
      scene.time.delayedCall(420, () => {
        (pl.body as Phaser.Physics.Arcade.StaticBody).enable = false;
        scene.tweens.add({ targets: pl, y: home.y + 70, alpha: 0, angle: 20, duration: 600, ease: "Quad.In" });
      });
      scene.time.delayedCall(3600, () => {
        if (!pl.active) return;
        pl.setPosition(home.x, home.y).setAlpha(1).setAngle(0).setData("falling", false);
        (pl.body as Phaser.Physics.Arcade.StaticBody).enable = true;
        pl.refreshBody();
      });
    }, (_h, o) => {
      const hb = hero.body as Body;
      const pb = (o as Img).body as Phaser.Physics.Arcade.StaticBody;
      return hb.velocity.y >= -1 && hb.bottom <= pb.top + 6;
    });
  }

  // ---------- leaks ----------

  private buildLeaks() {
    const { scene, hero, spec, solids } = this.h;
    this.drips = scene.physics.add.group();
    if (!spec.leaks.length) return;
    const g = scene.add.graphics().setDepth(1);
    // A copper line overhead across each pair of leaks, with the bad joint marked.
    const xs = spec.leaks.map((l) => cx(l.x));
    const from = Math.min(...xs) - 3 * TILE, to = Math.max(...xs) + 3 * TILE;
    g.fillStyle(0x7a4419, 1).fillRect(from, 46, to - from, 8);
    g.fillStyle(0xc87533, 1).fillRect(from, 47, to - from, 6);
    g.fillStyle(0xe39a5b, 1).fillRect(from, 48, to - from, 1);
    for (let x = from + 20; x < to; x += 40) g.fillStyle(0x8e9aa6, 1).fillRect(x, 20, 1, 26);
    spec.leaks.forEach((l) => scene.add.image(cx(l.x), 52, "leak").setDepth(1));
    scene.physics.add.collider(this.drips, solids, (d) => this.splash(d as Sprite));
    scene.physics.add.overlap(hero, this.drips, (_h, d) => {
      const drip = d as Sprite;
      if (!drip.active || this.h.busy()) return;
      if (!this.h.rushing()) this.h.hurt(drip.x);
      this.splash(drip);
    });
  }

  private updateLeaks(dt: number) {
    const leaks = this.h.spec.leaks;
    if (!leaks.length) return;
    this.leakClock += dt;
    if (this.leakClock < 1.5) return;
    this.leakClock = 0;
    const { scene } = this.h;
    leaks.forEach((l, i) => {
      scene.time.delayedCall(i * 450, () => {
        // The drop swells at the joint before it lets go.
        const drip = this.drips.create(cx(l.x), 58, "drip") as Sprite;
        drip.setDepth(3).setScale(0.3);
        (drip.body as Body).setAllowGravity(false);
        scene.tweens.add({
          targets: drip, scale: 1, duration: 380,
          onComplete: () => drip.active && (drip.body as Body).setAllowGravity(true),
        });
      });
    });
  }

  private splash(d: Sprite) {
    if (!d.active) return;
    const { scene } = this.h;
    (d.body as Body).enable = false;
    scene.tweens.add({ targets: d, scaleX: 2.2, scaleY: 0.3, alpha: 0, duration: 180, onComplete: () => d.destroy() });
  }

  // ---------- flooded trenches ----------

  private buildWater() {
    const { scene, spec } = this.h;
    // In front of the hero, so a fall looks like going under.
    const g = scene.add.graphics().setDepth(6);
    spec.ground.forEach((solid, col) => {
      if (solid) return;
      g.fillStyle(0x27699f, 0.85).fillRect(col * TILE, GROUND_ROW * TILE + 10, TILE, 40);
      this.waterTiles.push(scene.add.image(cx(col), GROUND_ROW * TILE + 6, "water-0").setDepth(6));
    });
  }

  // ---------- wind on the steel ----------

  private buildWind() {
    const { scene } = this.h;
    this.gustClock = 3;
    for (let i = 0; i < 16; i++) {
      this.streaks.push(scene.add.rectangle(0, 0, 18 + (i % 4) * 6, 1, 0xffffff, 0.55).setScrollFactor(0).setDepth(9).setVisible(false));
    }
  }

  private updateWind(dt: number) {
    if (!this.streaks.length || this.inRoom) return;
    this.gustClock -= dt;
    if (this.gust <= 0 && this.gustClock <= 0) {
      this.gust = 2.4;
      this.gustClock = 6.5;
      const rng = mulberry32(hashString(this.h.taskId + Math.floor(this.h.scene.time.now)));
      this.streaks.forEach((s) => s.setPosition(480 + rng() * 480, 30 + rng() * 200).setVisible(true));
    }
    if (this.gust <= 0) return;
    this.gust -= dt;
    this.streaks.forEach((s) => {
      s.x -= 520 * dt;
      if (s.x < -30) s.x += 520;
    });
    if (this.gust <= 0) this.streaks.forEach((s) => s.setVisible(false));
    const { hero } = this.h;
    if (this.h.busy()) return;
    const hb = hero.body as Body;
    hero.x -= (hb.blocked.down ? 30 : 48) * dt;
  }

  // ---------- crates you can't see ----------

  private buildHidden() {
    const { scene, hero, spec } = this.h;
    const group = scene.physics.add.staticGroup();
    spec.hidden.forEach((p) => {
      const img = group.create(cx(p.x), cy(p.y), "qblock-used") as Img;
      img.setAlpha(0).setData("found", false);
    });
    scene.physics.add.collider(hero, group, (_h, o) => {
      const b = o as Img;
      if (b.getData("found")) return;
      b.setData("found", true).setAlpha(1);
      scene.tweens.add({ targets: b, y: b.y - 5, duration: 70, yoyo: true });
      sfx.powerup();
      this.h.addBolts(5, b.x, b.y - 18, "SECRET CRATE +5");
    }, (_h, o) => {
      const b = o as Img;
      if (b.getData("found")) return true;
      const hb = hero.body as Body;
      const bb = b.body as Phaser.Physics.Arcade.StaticBody;
      return hb.velocity.y < 0 && hb.top >= bb.bottom - 8 && Math.abs(hero.x - b.x) < 12;
    });
  }

  // ---------- the bonus room ----------

  private pipeTop(col: number) {
    const p = this.h.spec.pipes.find((x) => x.x === col);
    return { x: col * TILE + TILE, y: (GROUND_ROW - (p?.h ?? 2)) * TILE };
  }

  private buildSecret() {
    const { scene } = this.h;
    this.roomX = this.h.worldW + 2 * TILE;
    // The main stage ends at the flag: a wall keeps the bonus room out of reach.
    const stop = scene.add.zone(this.h.worldW + 4, 120, 8, 400);
    scene.physics.add.existing(stop, true);
    scene.physics.add.collider(this.h.hero, stop);
    scene.physics.world.setBounds(0, 0, this.roomX + 480, 400);
    this.pipeHint = scene.add.image(0, 0, "arrow-down").setDepth(6).setVisible(false);
  }

  private buildRoom() {
    if (this.roomBuilt) return;
    this.roomBuilt = true;
    const { scene, solids, theme } = this.h;
    const x0 = this.roomX;
    const bg = scene.add.graphics({ x: x0, y: 0 }).setDepth(1);
    bg.fillStyle(0x07121c, 1).fillRect(0, 0, 480, 270);
    drawBlueprint(bg, 480, 270);
    scene.add.text(x0 + 240, 64, "BONUS ROOM", { fontFamily: STENCIL, fontSize: "22px", color: CTS.orange, stroke: CTS.navy, strokeThickness: 4 })
      .setOrigin(0.5).setDepth(2);
    const tile = (col: number, row: number, key: string) => (solids.create(x0 + cx(col), cy(row), key) as Img).setDepth(2);
    for (let col = 0; col < 30; col++) {
      tile(col, GROUND_ROW, `${theme}-top`);
      tile(col, GROUND_ROW + 1, `${theme}-ground`);
      tile(col, 2, `${theme}-brick`);
    }
    for (let row = 3; row < GROUND_ROW; row++) { tile(0, row, `${theme}-brick`); tile(29, row, `${theme}-brick`); }

    // "CTS" spelled in bolts, plus a run along the floor.
    const glyphs: Record<string, string[]> = {
      C: ["XXX", "X..", "X..", "X..", "XXX"],
      T: ["XXX", ".X.", ".X.", ".X.", ".X."],
      S: ["XXX", "X..", "XXX", "..X", "XXX"],
    };
    ["C", "T", "S"].forEach((ch, i) => glyphs[ch].forEach((row, r) => [...row].forEach((p, c) => {
      if (p === "X") this.h.addCoin(x0 + cx(9 + i * 4 + c), cy(6 + r), 3);
    })));
    for (let col = 4; col < 24; col += 2) this.h.addCoin(x0 + cx(col), cy(13), 3);
    const rng = mulberry32(hashString(this.h.taskId + "room"));
    const items: PowerKind[] = ["hardhat", "nailgun", "coffee", "spring"];
    tile(4, 10, `${theme}-brick`);
    tile(6, 10, `${theme}-brick`);
    this.h.addCrate(x0 + cx(5), cy(10), items[Math.floor(rng() * items.length)], 2);

    // The way back: a pipe at the far end.
    const px = x0 + 25 * TILE + TILE;
    tile(25, GROUND_ROW - 2, `${theme}-pipe-top`).setX(px);
    tile(25, GROUND_ROW - 1, `${theme}-pipe`).setX(px);
    solids.refresh();
    this.exitHint = scene.add.image(px, (GROUND_ROW - 2) * TILE - 12, "arrow-down").setDepth(6);
    scene.add.text(px, (GROUND_ROW - 2) * TILE - 26, "DOWN: BACK", bodyStyle(7, CTS.orangeLight)).setOrigin(0.5).setDepth(6);
  }

  private standingOn(px: number, topY: number) {
    const hb = this.h.hero.body as Body;
    return hb.blocked.down && Math.abs(this.h.hero.x - px) < 10 && Math.abs(hb.bottom - topY) < 3;
  }

  /** Called every frame with whether DOWN is pressed. */
  private updateSecret(down: boolean) {
    const s = this.h.spec.secret;
    if (!s || this.warping || this.h.busy()) return;
    if (!this.inRoom) {
      const top = this.pipeTop(s.pipeX);
      const on = this.standingOn(top.x, top.y);
      this.pipeHint!.setVisible(on);
      if (on) this.bob(this.pipeHint!, top.x, top.y - 24);
      if (on && down) this.warp(true);
    } else {
      const px = this.roomX + 25 * TILE + TILE;
      if (this.exitHint) this.bob(this.exitHint, px, (GROUND_ROW - 2) * TILE - 12);
      if (down && this.standingOn(px, (GROUND_ROW - 2) * TILE)) this.warp(false);
    }
  }

  private warp(into: boolean) {
    const { scene, hero, spec } = this.h;
    this.warping = true;
    this.pipeHint?.setVisible(false);
    const hb = hero.body as Body;
    hb.setAllowGravity(false);
    hero.setVelocity(0, 0);
    sfx.fall();
    scene.tweens.add({ targets: hero, y: hero.y + 14, alpha: 0, duration: 420 });
    scene.time.delayedCall(430, () => {
      scene.cameras.main.fadeOut(160, 13, 29, 44);
      scene.time.delayedCall(170, () => {
        if (into) {
          this.buildRoom();
          this.inRoom = true;
          hero.setPosition(this.roomX + cx(3), cy(GROUND_ROW - 2));
          hero.setAlpha(1);
          hb.setAllowGravity(true);
          scene.cameras.main.scrollX = this.roomX;
        } else {
          this.inRoom = false;
          const top = this.pipeTop(spec.secret!.exitX);
          hero.setPosition(top.x, top.y - 9).setAlpha(1);
          hb.setAllowGravity(true);
          hero.setVelocityY(-260);
          this.snap = true;
        }
        scene.cameras.main.fadeIn(200, 13, 29, 44);
        sfx.powerup();
        this.warping = false;
      });
    });
  }

  /** True while the hero is going down a pipe (no controls). */
  warpingNow() {
    return this.warping;
  }

  private bob(img: Phaser.GameObjects.Image, x: number, y: number) {
    img.setPosition(x, y + Math.round(Math.sin(this.h.scene.time.now / 130) * 2));
  }

  update(dt: number, down: boolean) {
    this.updateMovers();
    this.updateConveyors(dt);
    this.updateLeaks(dt);
    this.updateWind(dt);
    this.updateSecret(down);
    if (this.waterTiles.length) {
      this.waterClock += dt;
      if (this.waterClock > 0.35) {
        this.waterClock = 0;
        const f = Math.round(this.h.scene.time.now / 350) % 2;
        this.waterTiles.forEach((t) => t.setTexture(`water-${f}`));
      }
    }
  }
}
