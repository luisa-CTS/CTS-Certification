// The job site: a top-down overview of the whole onboarding. Four work areas (one per world) sit along a haul
// road; the player walks between them, sees their save (progress, bosses, bolts, power-ups) and opens a world or
// jumps straight to what's next. Everything here is vector art drawn with Graphics, so it's crisp at full HD.
import Phaser from "phaser";
import { EXAM_STAGE_ID, type Stage, type World } from "../../../shared/types";
import { CTS, hex } from "../art/textures";
import { playMusic } from "../audio/music";
import { audio, sfx, toggleMute } from "../audio/sfx";
import { BOSSES, body, forgetSeen, loadSeen, nextUp, saveSeen, setupCamera, stageLabel, state, title, truncate } from "../state";
import { button, clock, confirmBox, flash, modal } from "../ui";

type G = Phaser.GameObjects.Graphics;

const DIRT = 0x9a7b58;
const DIRT_DARK = 0x7d6145;
const DIRT_LIGHT = 0xb0916b;
const ROAD = 0xcfc2a5;
const ROAD_EDGE = 0x8c7656;
const CONCRETE = 0xcfd3d7;
const STEEL = 0x5e6b78;
const YELLOW = 0xf2b705;
const GREEN = 0x2ecc71;

/** The road's stops: the field office, then one work area per world. */
const START = { x: 40, y: 184 };
const NODES = [
  { x: 120, y: 166 },
  { x: 208, y: 106 },
  { x: 302, y: 170 },
  { x: 404, y: 108 },
];
/** Where each area's illustration is centred (above its stop). */
const ART = [
  { x: 112, y: 124 },
  { x: 206, y: 66 },
  { x: 300, y: 130 },
  { x: 404, y: 66 },
];

export class SiteMapScene extends Phaser.Scene {
  private sel = 0;
  private hero!: Phaser.GameObjects.Sprite;
  private ring!: Phaser.GameObjects.Graphics;
  private moving = false;
  private panel!: Phaser.GameObjects.Container;
  private savedLine!: Phaser.GameObjects.Text;
  private banners: { text: string; sub: string; sound: () => void }[] = [];

  constructor() {
    super("SiteMap");
  }

  create(data: { worldIdx?: number }) {
    const view = state.view!;
    setupCamera(this);
    this.moving = false;
    this.banners = [];
    this.sel = Phaser.Math.Clamp(data?.worldIdx ?? state.worldIdx ?? nextUp(view).worldIdx, 0, view.worlds.length - 1);

    this.cameras.main.setBackgroundColor(CTS.navy);
    this.cameras.main.fadeIn(250, 13, 29, 44);

    const g = this.add.graphics();
    this.drawGround(g);
    this.drawRoad(g);
    this.drawDecor(g);
    this.drawOffice(g, START.x, START.y - 22);
    this.drawGearCrib(g, 40, 128);
    view.worlds.forEach((w, i) => this.drawArea(i, w));
    this.addTruck();

    this.ring = this.add.graphics().setDepth(4);
    this.tweens.add({ targets: this.ring, alpha: { from: 1, to: 0.35 }, duration: 600, yoyo: true, repeat: -1 });
    const n = NODES[this.sel];
    this.hero = this.add.sprite(n.x, n.y - 12, "hero-0").setDepth(6);
    this.drawRing();

    this.drawHud();
    this.panel = this.add.container(0, 0).setDepth(10);
    this.renderPanel();
    this.queueBanners();
    this.showNextBanner();

    const kb = this.input.keyboard!;
    const on = (k: string, fn: () => void) => kb.on(`keydown-${k}`, () => !modal.open && fn());
    kb.on("keydown", () => audio());
    on("RIGHT", () => this.walk(1));
    on("D", () => this.walk(1));
    on("UP", () => this.walk(1));
    on("LEFT", () => this.walk(-1));
    on("A", () => this.walk(-1));
    on("DOWN", () => this.walk(-1));
    on("ENTER", () => this.openWorld());
    on("SPACE", () => this.openWorld());
    on("C", () => this.continue());
    on("M", () => toggleMute());
    on("S", () => void this.save());
    on("X", () => this.askReset());
    on("G", () => this.openShop());
    on("R", () => this.scene.start("Boot", { site: true }));

    // Clicking an area walks there; clicking the selected one opens it.
    NODES.forEach((p, i) => {
      if (!view.worlds[i]) return;
      this.add.zone(ART[i].x, (ART[i].y + p.y) / 2, 84, p.y - ART[i].y + 40).setInteractive({ useHandCursor: true })
        .on("pointerdown", () => !modal.open && (i === this.sel ? this.openWorld() : this.walkTo(i)));
    });

    playMusic("map");
  }

  // ---------- ground, road, decor ----------

  private drawGround(g: G) {
    g.fillStyle(DIRT, 1).fillRect(0, 30, 480, 178);
    // Soil variation and tyre-churned patches.
    const rng = new Phaser.Math.RandomDataGenerator(["cts-site"]);
    for (let i = 0; i < 70; i++) {
      g.fillStyle(rng.pick([DIRT_DARK, DIRT_LIGHT]), 0.35).fillEllipse(rng.between(0, 480), rng.between(34, 206), rng.between(6, 22), rng.between(3, 9));
    }
    // Survey grid, like the grids on a Revit sheet.
    g.lineStyle(1, 0xffffff, 0.08);
    for (let x = 40; x < 480; x += 80) g.lineBetween(x, 34, x, 206);
    for (let y = 70; y < 206; y += 60) g.lineBetween(0, y, 480, y);
    // Perimeter fence with posts.
    g.lineStyle(1.2, 0xe8ecef, 0.9).strokeRect(5, 35, 470, 168);
    g.fillStyle(0xe8ecef, 1);
    for (let x = 5; x <= 475; x += 18) { g.fillRect(x - 1, 34, 2, 2); g.fillRect(x - 1, 202, 2, 2); }
    for (let y = 35; y <= 203; y += 18) { g.fillRect(4, y - 1, 2, 2); g.fillRect(474, y - 1, 2, 2); }
    // Gate opening at the bottom-left, under the field office.
    g.fillStyle(DIRT, 1).fillRect(20, 200, 40, 6);
    g.fillStyle(hex(CTS.orange), 1).fillRect(19, 199, 3, 6).fillRect(58, 199, 3, 6);
  }

  private roadPoints() {
    return [START, ...NODES.slice(0, state.view!.worlds.length)];
  }

  private drawRoad(g: G) {
    const pts = this.roadPoints();
    const stroke = (w: number, color: number) => {
      g.lineStyle(w, color, 1);
      for (let i = 0; i < pts.length - 1; i++) g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
      g.fillStyle(color, 1);
      pts.forEach((p) => g.fillCircle(p.x, p.y, w / 2));
    };
    stroke(16, ROAD_EDGE);
    stroke(13, ROAD);
    // Tyre tracks.
    g.lineStyle(1, ROAD_EDGE, 0.45);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
      for (const off of [-3.5, 3.5]) {
        for (let t = 0; t < len; t += 6) {
          const t2 = Math.min(len, t + 3.5);
          g.lineBetween(a.x + ((b.x - a.x) * t) / len + nx * off, a.y + ((b.y - a.y) * t) / len + ny * off,
            a.x + ((b.x - a.x) * t2) / len + nx * off, a.y + ((b.y - a.y) * t2) / len + ny * off);
        }
      }
    }
  }

  private drawDecor(g: G) {
    // Trees outside the fence line (top-down canopies).
    const tree = (x: number, y: number, r: number) => {
      g.fillStyle(0x2f4f2c, 1).fillCircle(x + 1, y + 1, r);
      g.fillStyle(0x4e7d4a, 1).fillCircle(x, y, r);
      g.fillStyle(0x6a9a5f, 0.8).fillCircle(x - r / 3, y - r / 3, r / 2);
    };
    [[470, 196, 7], [470, 150, 5], [12, 120, 6], [12, 60, 5], [250, 200, 5]].forEach(([x, y, r]) => tree(x, y, r));
    // Material laydown: pipe bundle, beam stack, porta-john, cones.
    g.fillStyle(0x8a5a2b, 1).fillRect(150, 186, 26, 3).fillRect(150, 191, 26, 3);
    g.fillStyle(0xc87533, 1);
    for (let i = 0; i < 5; i++) g.fillCircle(146, 186 + i * 2.2, 1.2);
    g.fillStyle(hex(CTS.orangeDark), 1).fillRect(250, 50, 30, 3).fillRect(250, 55, 30, 3).fillRect(250, 60, 30, 3);
    g.fillStyle(0x2c6fbb, 1).fillRoundedRect(84, 188, 8, 9, 1.5);
    g.fillStyle(0xffffff, 0.6).fillRect(86, 190, 4, 1);
    [[250, 150], [262, 147], [352, 140], [160, 128]].forEach(([x, y]) => this.add.image(x, y, "cone").setScale(0.75));
  }

  private drawOffice(g: G, x: number, y: number) {
    g.fillStyle(0x000000, 0.25).fillRoundedRect(x - 18, y - 6, 38, 17, 2);
    g.fillStyle(0xeef1f3, 1).fillRoundedRect(x - 20, y - 8, 38, 17, 2);
    g.fillStyle(hex(CTS.navy), 1).fillRect(x - 20, y - 8, 38, 4);
    g.fillStyle(0x7fb3ff, 1);
    [-14, -6, 8].forEach((dx) => g.fillRect(x + dx, y - 1, 5, 4));
    g.fillStyle(hex(CTS.orange), 1).fillRect(x + 1, y - 1, 4, 8);
    this.add.text(x - 1, y - 6, "CTS FIELD OFFICE", body(4.5, CTS.white)).setOrigin(0.5, 0.5);
  }

  /** The tool crib: a shipping container where bolts buy gear. Click it (or press G). */
  private drawGearCrib(g: G, x: number, y: number) {
    g.fillStyle(0x000000, 0.25).fillRect(x - 15, y - 7, 33, 17);
    g.fillStyle(hex(CTS.orange), 1).fillRect(x - 17, y - 9, 33, 17);
    g.lineStyle(0.6, hex(CTS.orangeDark), 1);
    for (let dx = -14; dx < 16; dx += 3) g.lineBetween(x + dx, y - 8, x + dx, y + 7);
    g.fillStyle(hex(CTS.navy), 1).fillRect(x - 12, y - 4, 23, 7);
    this.add.text(x - 0.5, y - 0.5, "GEAR", title(8, CTS.white)).setOrigin(0.5);
    const z = this.add.zone(x - 0.5, y - 0.5, 36, 20).setInteractive({ useHandCursor: true });
    z.on("pointerdown", () => !modal.open && this.openShop());
    const tag = this.add.text(x - 0.5, y + 12, "SHOP · G", body(5.5, CTS.white)).setOrigin(0.5);
    this.tweens.add({ targets: tag, alpha: { from: 1, to: 0.45 }, duration: 700, yoyo: true, repeat: -1 });
  }

  // ---------- the four work areas ----------

  private drawArea(i: number, w: World) {
    const g = this.add.graphics();
    const a = ART[i];
    if (i === 0) this.drawExcavation(g, a.x, a.y);
    else if (i === 1) this.drawMechRoom(g, a.x, a.y);
    else if (i === 2) this.drawTrench(g, a.x, a.y);
    else this.drawFrame(g, a.x, a.y);

    if (w.locked) {
      const ov = this.add.graphics();
      ov.fillStyle(hex(CTS.navy), 0.55).fillRoundedRect(a.x - 40, a.y - 26, 80, 52, 4);
      this.add.image(a.x, a.y - 2, "lock").setScale(2.2);
      this.add.text(a.x, a.y + 14, "STUDY ONLY", title(9, "#FFC531")).setOrigin(0.5);
    }

    // The stop on the road: a numbered marker with a ring showing how much is built.
    const n = NODES[i];
    const m = this.add.graphics().setDepth(3);
    const pct = w.modulesTotal ? w.modulesBuilt / w.modulesTotal : 0;
    m.fillStyle(0x000000, 0.3).fillCircle(n.x + 1, n.y + 1.5, 9);
    m.fillStyle(w.locked ? 0x8796a5 : 0xffffff, 1).fillCircle(n.x, n.y, 9);
    m.lineStyle(2.5, hex(CTS.navy2), 1).strokeCircle(n.x, n.y, 9);
    if (pct > 0) {
      m.lineStyle(2.5, pct >= 1 ? GREEN : hex(CTS.orange), 1);
      m.beginPath().arc(n.x, n.y, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct).strokePath();
    }
    this.add.text(n.x, n.y + 0.5, String(w.id), title(13, CTS.navy)).setOrigin(0.5).setDepth(3);

    // Name plate under the stop.
    const plateW = 78;
    const pg = this.add.graphics().setDepth(3);
    pg.fillStyle(hex(CTS.navy), 0.95).fillRoundedRect(n.x - plateW / 2, n.y + 12, plateW, 18, 2);
    pg.fillStyle(w.locked ? 0xffc531 : hex(CTS.orange), 1).fillRect(n.x - plateW / 2, n.y + 12, 3, 18);
    this.add.text(n.x - plateW / 2 + 6, n.y + 13, w.name.toUpperCase(), title(10)).setDepth(3);
    this.add.text(n.x - plateW / 2 + 6, n.y + 22, `Built ${w.modulesBuilt}/${w.modulesTotal}`, body(6, CTS.gray)).setDepth(3);
    this.add.text(n.x + plateW / 2 - 4, n.y + 22, `${Math.round(pct * 100)}%`, body(6, pct >= 1 ? "#2ECC71" : CTS.orangeLight))
      .setOrigin(1, 0).setDepth(3);

    // The bull badge: beaten, ready to fight, or still closed.
    const bossX = n.x + 15, bossY = n.y - 10;
    const castle = w.stages.find((s) => s.isCastle);
    const head = this.add.image(bossX, bossY, "bullhead").setScale(1.3).setDepth(3);
    if (castle?.cleared) {
      const c = this.add.graphics().setDepth(4);
      c.fillStyle(GREEN, 1).fillCircle(bossX + 7, bossY + 5, 4);
      c.lineStyle(1.3, 0xffffff, 1).beginPath().moveTo(bossX + 5, bossY + 5).lineTo(bossX + 6.6, bossY + 6.6).lineTo(bossX + 9.2, bossY + 3.4).strokePath();
    } else if (castle?.unlocked) {
      this.tweens.add({ targets: head, scale: { from: 1.3, to: 1.6 }, duration: 450, yoyo: true, repeat: -1 });
    } else {
      head.setAlpha(0.35);
    }
  }

  private drawExcavation(g: G, x: number, y: number) {
    // Stepped excavation: benches going down.
    [[64, 34, DIRT_DARK], [50, 25, 0x6a523a], [36, 16, 0x574330]].forEach(([w, h, c]) =>
      g.fillStyle(c, 1).fillRoundedRect(x - w / 2 - 6, y - h / 2, w, h, 4));
    g.lineStyle(1, 0x3e2f22, 0.5).strokeRoundedRect(x - 38, y - 17, 64, 34, 4);
    // Spoil pile.
    g.fillStyle(0xa58560, 1).fillCircle(x + 30, y - 8, 7).fillCircle(x + 34, y - 2, 6).fillCircle(x + 27, y - 1, 5);
    g.fillStyle(0xc1a37c, 0.8).fillCircle(x + 28, y - 10, 3);
    // Excavator on the bench edge: tracks, body, cab, boom reaching into the pit.
    g.fillStyle(0x2a2a2a, 1).fillRect(x + 14, y + 9, 16, 4).fillRect(x + 14, y + 18, 16, 4);
    g.fillStyle(YELLOW, 1).fillRoundedRect(x + 15, y + 11, 14, 10, 2);
    g.fillStyle(0x1b1b1b, 1).fillRect(x + 16, y + 12, 5, 5);
    g.fillStyle(0x7fb3ff, 0.9).fillRect(x + 17, y + 13, 3, 3);
    g.lineStyle(3, YELLOW, 1).lineBetween(x + 16, y + 15, x + 4, y + 8).lineBetween(x + 4, y + 8, x - 6, y + 4);
    g.fillStyle(0x3a3a3a, 1).fillRect(x - 10, y + 1, 6, 6);
  }

  private drawMechRoom(g: G, x: number, y: number) {
    g.fillStyle(0x000000, 0.2).fillRoundedRect(x - 33, y - 19, 68, 42, 2);
    g.fillStyle(CONCRETE, 1).fillRoundedRect(x - 35, y - 21, 68, 42, 2);
    g.lineStyle(0.6, 0x9aa3ab, 0.8).lineBetween(x - 1, y - 21, x - 1, y + 21).lineBetween(x - 35, y, x + 33, y);
    // Air handler with fans.
    g.fillStyle(0x8e9aa6, 1).fillRoundedRect(x - 31, y - 17, 26, 14, 1.5);
    g.fillStyle(0x56616c, 1).fillCircle(x - 24, y - 10, 4.5).fillCircle(x - 12, y - 10, 4.5);
    g.lineStyle(0.8, 0xc9d3dc, 1).strokeCircle(x - 24, y - 10, 4.5).strokeCircle(x - 12, y - 10, 4.5);
    // Ductwork run with joints.
    g.fillStyle(0xb8c7d4, 1).fillRect(x - 5, y - 13, 34, 6).fillRect(x + 23, y - 13, 6, 26);
    g.lineStyle(0.7, 0x7f8c99, 1);
    for (let dx = 0; dx < 34; dx += 6) g.lineBetween(x - 5 + dx, y - 13, x - 5 + dx, y - 7);
    // Chiller and an orange pipe loop.
    g.fillStyle(0x6f7c88, 1).fillRoundedRect(x - 31, y + 3, 22, 14, 1.5);
    g.fillStyle(0x3d4852, 1).fillCircle(x - 25, y + 10, 4).fillCircle(x - 15, y + 10, 4);
    g.lineStyle(1.6, hex(CTS.orange), 1).lineBetween(x - 9, y + 6, x + 18, y + 6).lineBetween(x - 9, y + 14, x + 18, y + 14)
      .lineBetween(x + 18, y + 6, x + 18, y + 14);
  }

  private drawTrench(g: G, x: number, y: number) {
    // Spoil along the trench and the trench itself with shoring.
    g.fillStyle(0xa58560, 1).fillRoundedRect(x - 40, y - 15, 80, 6, 3);
    g.fillStyle(0x3e3024, 1).fillRect(x - 38, y - 8, 76, 14);
    g.fillStyle(0x6b5640, 1);
    for (let dx = -34; dx < 38; dx += 12) g.fillRect(x + dx, y - 8, 2, 14);
    // Copper and PVC pipe runs in the trench.
    g.lineStyle(2.2, 0xc87533, 1).lineBetween(x - 38, y - 3, x + 38, y - 3);
    g.lineStyle(2.2, 0xe9ecef, 1).lineBetween(x - 38, y + 2, x + 38, y + 2);
    // Manhole and a stack of pipe ends.
    g.fillStyle(0x7d8790, 1).fillCircle(x + 30, y + 16, 5);
    g.lineStyle(0.8, 0x4a525a, 1).strokeCircle(x + 30, y + 16, 5).strokeCircle(x + 30, y + 16, 3);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4 - r; c++) {
      g.fillStyle(0xc87533, 1).fillCircle(x - 32 + c * 4.5 + r * 2.2, y + 18 - r * 3.8, 2.1);
      g.fillStyle(0x5a2e10, 1).fillCircle(x - 32 + c * 4.5 + r * 2.2, y + 18 - r * 3.8, 1);
    }
  }

  private drawFrame(g: G, x: number, y: number) {
    // Steel frame seen from above: deck, beams, columns.
    g.fillStyle(0x000000, 0.2).fillRect(x - 29, y - 19, 58, 42);
    g.fillStyle(0xdcdfe2, 1).fillRect(x - 31, y - 21, 58, 42);
    g.lineStyle(1.6, hex(CTS.orange), 1);
    for (let dx = 0; dx <= 58; dx += 14.5) g.lineBetween(x - 31 + dx, y - 21, x - 31 + dx, y + 21);
    for (let dy = 0; dy <= 42; dy += 14) g.lineBetween(x - 31, y - 21 + dy, x + 27, y - 21 + dy);
    g.fillStyle(hex(CTS.navy), 1);
    for (let dx = 0; dx <= 58; dx += 14.5) for (let dy = 0; dy <= 42; dy += 14) g.fillRect(x - 32.5 + dx, y - 22.5 + dy, 3, 3);
    // Tower crane: mast and a slowly slewing jib.
    const mx = x + 34, my = y - 18;
    g.fillStyle(YELLOW, 1).fillRect(mx - 3, my - 3, 6, 6);
    const jib = this.add.graphics({ x: mx, y: my }).setDepth(2);
    jib.fillStyle(YELLOW, 1).fillRect(-12, -1.5, 66, 3);
    jib.fillStyle(0x7d8790, 1).fillRect(-14, -3, 6, 6);
    jib.fillStyle(hex(CTS.navy), 1).fillRect(36, -2.5, 3, 5);
    jib.lineStyle(0.6, 0x5a4a00, 1);
    for (let t = -10; t < 54; t += 4) jib.lineBetween(t, -1.5, t + 2, 1.5);
    jib.setRotation(2.4);
    this.tweens.add({ targets: jib, rotation: 3.6, duration: 7000, yoyo: true, repeat: -1, ease: "Sine.InOut" });
  }

  /** A dump truck that drives up and down the haul road. */
  private addTruck() {
    if (!this.textures.exists("site-truck")) {
      const tex = this.textures.createCanvas("site-truck", 12, 7)!;
      const ctx = tex.getContext();
      ctx.fillStyle = "#1B1B1B"; ctx.fillRect(1, 0, 3, 1); ctx.fillRect(8, 0, 3, 1); ctx.fillRect(1, 6, 3, 1); ctx.fillRect(8, 6, 3, 1);
      ctx.fillStyle = "#F2B705"; ctx.fillRect(0, 1, 8, 5);
      ctx.fillStyle = "#C99700"; ctx.fillRect(1, 2, 6, 3);
      ctx.fillStyle = "#FF582B"; ctx.fillRect(8, 1, 4, 5);
      ctx.fillStyle = "#7FB3FF"; ctx.fillRect(10, 2, 1, 3);
      tex.refresh();
    }
    const pts = this.roadPoints();
    const path = new Phaser.Curves.Path(pts[0].x, pts[0].y);
    pts.slice(1).forEach((p) => path.lineTo(p.x, p.y));
    const truck = this.add.follower(path, pts[0].x, pts[0].y, "site-truck").setDepth(2);
    truck.startFollow({ duration: 16000, yoyo: true, repeat: -1, rotateToPath: true, positionOnPath: true });
  }

  // ---------- HUD and the save panel ----------

  private drawHud() {
    const view = state.view!;
    this.add.rectangle(0, 0, 480, 30, hex(CTS.navy), 0.97).setOrigin(0).setDepth(10);
    this.add.rectangle(0, 30, 480, 2, hex(CTS.orange)).setOrigin(0).setDepth(10);
    this.add.rectangle(6, 5, 26, 20, hex(CTS.orange)).setOrigin(0).setDepth(10);
    this.add.text(19, 15, "cts", { fontFamily: "Questrial, sans-serif", fontSize: "12px", color: CTS.white }).setOrigin(0.5).setDepth(10);
    this.add.text(38, 3, "THE JOB SITE", title(18)).setDepth(10);
    const saved = view.locker.savedAt ? `saved ${clock(view.locker.savedAt)}` : "autosaves as you play";
    this.savedLine = this.add.text(38, 20, `${truncate(view.player.name, 20)} · ${saved}`, body(8, CTS.gray)).setDepth(10);
    button(this, 226, 9, "S  SAVE", { tone: "orange", onClick: () => void this.save() });
    button(this, 277, 9, "X  RESET", { onClick: () => this.askReset() });
    button(this, 333, 9, "G  GEAR", { onClick: () => this.openShop() });
    const bosses = view.worlds.filter((w) => w.bossCleared).length;
    this.add.text(474, 2, `BUILT ${view.exam.modulesCleared}/${view.exam.modulesTotal}`, title(16)).setOrigin(1, 0).setDepth(10);
    this.add.text(474, 19, `Bosses ${bosses}/${view.worlds.length}`, body(8, CTS.gray)).setOrigin(1, 0).setDepth(10);
  }

  private renderPanel() {
    const view = state.view!;
    const w = view.worlds[this.sel];
    const p = this.panel;
    p.removeAll(true);
    const y0 = 208;
    p.add(this.add.rectangle(0, y0, 480, 62, 0x050c13, 0.97).setOrigin(0));
    const g = this.add.graphics();
    g.lineStyle(1, hex(CTS.gray), 0.6).strokeRect(3, y0 + 3, 474, 56);
    g.lineBetween(3, y0 + 45, 477, y0 + 45).lineBetween(52, y0 + 3, 52, y0 + 45).lineBetween(330, y0 + 3, 330, y0 + 45);
    p.add(g);

    p.add(this.add.text(8, y0 + 5, "WORLD", body(7, CTS.gray)));
    p.add(this.add.text(27, y0 + 27, String(w.id), title(26, CTS.orange)).setOrigin(0.5));

    p.add(this.add.text(57, y0 + 4, w.name.toUpperCase(), title(15)));
    p.add(this.add.text(57, y0 + 20, `Studied ${w.modulesStudied}/${w.modulesTotal}   ·   Built ${w.modulesBuilt}/${w.modulesTotal}`, body(9, "#C9D3DC")));
    const isLast = this.sel === view.worlds.length - 1;
    const bossName = (BOSSES[w.id] ?? BOSSES[1]).name;
    let boss: string;
    let color = CTS.white;
    if (isLast) {
      const e = view.exam;
      if (e.passed) { boss = `CERTIFIED · ${e.certificateId}`; color = "#2ECC71"; }
      else if (w.locked) { boss = `Final: ${bossName} + exam · locked`; color = "#FFC531"; }
      else if (e.unlocked) { boss = `Final: ${bossName} + exam · READY (${e.attemptsUsed}/${e.maxAttempts} tries)`; color = CTS.orangeLight; }
      else boss = `Final: ${bossName} + exam · build every stage first`;
    } else if (w.bossCleared) { boss = `Boss: ${bossName} · BEATEN`; color = "#2ECC71"; }
    else if (w.locked) { boss = `Boss: ${bossName} · world locked`; color = "#FFC531"; }
    else if (w.bossReady) { boss = `Boss: ${bossName} · READY TO FIGHT`; color = CTS.orangeLight; }
    else boss = `Boss: ${bossName} · build every stage to open it`;
    p.add(this.add.text(57, y0 + 32, boss, body(9, color)));

    // The save: bolts and power-ups.
    p.add(this.add.text(336, y0 + 4, "YOUR SAVE", body(7, CTS.gray)));
    p.add(this.add.image(342, y0 + 19, "coin-0"));
    p.add(this.add.text(352, y0 + 13, `${view.locker.bolts} bolts`, body(10, CTS.orange)));
    p.add(this.add.text(474, y0 + 15, "spend them: G", body(7, CTS.gray)).setOrigin(1, 0));
    view.powerUps.forEach((pu, i) => p.add(this.add.image(342 + i * 13, y0 + 36, `icon-${pu.icon}`).setScale(1.2).setAlpha(pu.earned ? 1 : 0.2)));

    const next = this.nextStage();
    const cont = next ? `C  CONTINUE: ${truncate(next.stage.name, 34)}` : "";
    p.add(this.add.text(8, y0 + 48, `←/→ WALK   ENTER OPEN WORLD   ${cont}   S SAVE   X RESET   G GEAR`, body(8, CTS.gray)));
  }

  private drawRing() {
    const n = NODES[this.sel];
    this.ring.clear().lineStyle(2, hex(CTS.orange), 1).strokeCircle(n.x, n.y, 13);
  }

  // ---------- movement and actions ----------

  private walk(dir: number) {
    this.walkTo(this.sel + dir);
  }

  private walkTo(target: number) {
    const view = state.view!;
    if (this.moving || target < 0 || target >= view.worlds.length || target === this.sel) {
      if (target < 0 || target >= view.worlds.length) sfx.denied();
      return;
    }
    this.moving = true;
    const dir = target > this.sel ? 1 : -1;
    const hops: number[] = [];
    for (let i = this.sel + dir; dir > 0 ? i <= target : i >= target; i += dir) hops.push(i);
    this.hero.play("hero-walk");
    const step = () => {
      const i = hops.shift();
      if (i === undefined) {
        this.moving = false;
        this.hero.stop().setTexture("hero-0");
        return;
      }
      const n = NODES[i];
      sfx.move();
      this.hero.setFlipX(n.x < this.hero.x);
      this.tweens.add({
        targets: this.hero, x: n.x, y: n.y - 12, duration: 380, ease: "Sine.InOut",
        onComplete: () => { this.sel = i; state.worldIdx = i; this.drawRing(); this.renderPanel(); step(); },
      });
    };
    step();
  }

  /** SAVE: progress is stored as you play; this confirms it and stamps the time. */
  private async save() {
    if (this.moving || modal.open) return;
    try {
      const view = await state.backend.save();
      if (!this.sys.game?.renderer || this.game !== state.game) return;
      state.view = view;
      sfx.coin();
      flash(this, "GAME SAVED");
      this.savedLine.setText(`${truncate(view.player.name, 20)} · saved ${clock(view.locker.savedAt ?? Date.now())}`);
    } catch (e) {
      sfx.denied();
      flash(this, `COULD NOT SAVE: ${(e as Error).message}`.toUpperCase(), "#FF9C8A");
    }
  }

  /** RESET from the job site starts everything over (with a confirm). */
  private askReset() {
    if (this.moving) return;
    confirmBox(this, {
      heading: "START EVERYTHING OVER?",
      lines: [
        "Every stage and boss goes back to not built, and every module back to not studied. Worlds 2-4 lock again.",
        "You keep your bolts, your gear, your hand-ins, your exam attempts and your certificate.",
      ],
      confirm: "RESET EVERYTHING",
      danger: true,
      onConfirm: async () => {
        const view = await state.backend.reset();
        if (!this.sys.game?.renderer || this.game !== state.game) return;
        state.view = view;
        forgetSeen(view);
        state.sel = [0, 0, 0, 0];
        this.scene.restart({ worldIdx: 0 });
      },
    });
  }

  private openShop() {
    if (this.moving || modal.open) return;
    this.moving = true; // leaving: no more input here
    sfx.select();
    this.cameras.main.fadeOut(180, 13, 29, 44);
    this.time.delayedCall(190, () => this.scene.start("Shop"));
  }

  private openWorld() {
    if (this.moving) return;
    this.moving = true;
    sfx.select();
    state.worldIdx = this.sel;
    this.cameras.main.fadeOut(200, 13, 29, 44);
    this.time.delayedCall(210, () => this.scene.start("WorldMap", { worldIdx: this.sel }));
  }

  private nextStage(): { worldIdx: number; index: number; stage: Stage } | null {
    const view = state.view!;
    const n = nextUp(view);
    if (!n.taskId) return null;
    const index = view.worlds[n.worldIdx].stages.findIndex((s) => s.taskId === n.taskId);
    if (index < 0) return null;
    return { worldIdx: n.worldIdx, index, stage: view.worlds[n.worldIdx].stages[index] };
  }

  /** Straight to the next thing to do: study it, play it, or fight the boss. */
  private continue() {
    if (this.moving) return;
    const next = this.nextStage();
    if (!next) return sfx.denied();
    const view = state.view!;
    const world = view.worlds[next.worldIdx];
    state.worldIdx = next.worldIdx;
    state.sel[next.worldIdx] = next.index;
    state.placed = true;
    const label = stageLabel(next.stage, next.index);
    this.moving = true;
    sfx.select();
    this.cameras.main.fadeOut(200, 13, 29, 44);
    const playable = next.stage.unlocked && !world.locked && !(next.stage.taskId === EXAM_STAGE_ID && view.exam.passed);
    this.time.delayedCall(210, () => this.scene.start(playable ? "Stage" : "CheckIn", { stage: next.stage, label }));
  }

  // ---------- banners ----------

  private queueBanners() {
    const view = state.view!;
    const open = view.worlds.filter((w) => !w.locked).map((w) => w.id);
    const seen = loadSeen(view.player.id);
    if (!seen) {
      this.banners.push({ text: "WELCOME TO THE JOB SITE", sub: "WALK TO A WORLD AND PRESS ENTER · C CONTINUES WHERE YOU LEFT", sound: sfx.unlock });
      saveSeen(view.player.id, {
        unlocked: view.worlds.flatMap((w) => w.stages).filter((s) => s.unlocked).map((s) => s.taskId),
        powerUps: view.powerUps.filter((p) => p.earned).map((p) => p.category),
        worlds: open,
      });
      return;
    }
    const fresh = open.filter((id) => seen.worlds && !seen.worlds.includes(id));
    fresh.forEach((id) => this.banners.push({ text: `WORLD ${id} IS OPEN`, sub: "THE BOSS IS DOWN. NEW STAGES TO BUILD", sound: sfx.powerup }));
    if (fresh.length || !seen.worlds) saveSeen(view.player.id, { ...seen, worlds: open });
  }

  private showNextBanner() {
    const b = this.banners.shift();
    if (!b) return;
    const box = this.add.rectangle(240, 100, 360, 46, hex(CTS.navy), 0.97).setStrokeStyle(2, hex(CTS.orange)).setDepth(20);
    const stripe = this.add.rectangle(60, 100, 6, 46, hex(CTS.orange)).setDepth(21);
    const txt = this.add.text(244, 93, b.text, title(22)).setOrigin(0.5).setDepth(21);
    const sub = this.add.text(244, 113, b.sub, body(8, CTS.orange)).setOrigin(0.5).setDepth(21);
    b.sound();
    const parts = [box, stripe, txt, sub];
    this.tweens.add({
      targets: parts, scaleY: { from: 0, to: 1 }, duration: 220, ease: "Back.Out",
      onComplete: () => this.time.delayedCall(2200, () => {
        parts.forEach((p) => p.destroy());
        this.showNextBanner();
      }),
    });
  }
}
