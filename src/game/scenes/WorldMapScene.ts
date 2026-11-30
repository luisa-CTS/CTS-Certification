// The overworld is drawn as a Revit sheet: blueprint grid, grid lines with bubbles, a level line,
// stages as grid bubbles connected by an orange pipe run, and a title block as the info panel.
import Phaser from "phaser";
import { EXAM_STAGE_ID, type Stage, type World } from "../../../shared/types";
import { CTS, drawBlueprint, drawCrane, hex } from "../art/textures";
import { playMusic } from "../audio/music";
import { audio, sfx, toggleMute } from "../audio/sfx";
import { BOSSES, FONT, SHEETS, body, forgetSeen, loadSeen, saveSeen, setupCamera, stageLabel, state, title, trackX, truncate } from "../state";
import { button, clock, confirmBox, flash, modal } from "../ui";

const SPACING = 56;
const nodePos = (i: number) => ({ x: 70 + i * SPACING, y: 132 + Math.round(Math.sin(i * 0.8) * 34) });

export class WorldMapScene extends Phaser.Scene {
  private world!: World;
  private hero!: Phaser.GameObjects.Sprite;
  private moving = false;
  private mapW = 480;
  private cells!: { name: Phaser.GameObjects.Text; status: Phaser.GameObjects.Text; reward: Phaser.GameObjects.Text; label: Phaser.GameObjects.Text };
  private banners: { text: string; sub: string; sound: () => void }[] = [];

  constructor() {
    super("WorldMap");
  }

  create(data: { focusTaskId?: string; worldIdx?: number }) {
    const view = state.view!;
    setupCamera(this);
    this.moving = false;
    this.banners = [];
    this.pickInitialSelection(data?.focusTaskId, data?.worldIdx);
    this.world = view.worlds[state.worldIdx];
    const stages = this.world.stages;
    const width = Math.max(480, nodePos(Math.max(0, stages.length - 1)).x + 90);

    this.cameras.main.setBackgroundColor(CTS.navy);
    this.mapW = width;
    this.cameras.main.fadeIn(250, 13, 29, 44);
    this.drawSheet(width, stages);
    this.drawPipeRun(stages);
    this.drawNodes(stages);

    const sel = Math.min(state.sel[state.worldIdx], Math.max(0, stages.length - 1));
    state.sel[state.worldIdx] = sel;
    const p = stages.length ? nodePos(sel) : { x: 70, y: 132 };
    this.hero = this.add.sprite(p.x, p.y - 16, "hero-0").setDepth(5);
    trackX(this.cameras.main, this.hero.x, this.mapW);

    this.drawHud();
    this.drawTitleBlock();
    this.updateInfo();
    this.queueNewsBanners();
    this.showNextBanner();

    const kb = this.input.keyboard!;
    const on = (k: string, fn: () => void) => kb.on(`keydown-${k}`, () => !modal.open && fn());
    kb.on("keydown", () => audio());
    on("RIGHT", () => this.move(1));
    on("D", () => this.move(1));
    on("DOWN", () => this.move(1));
    on("LEFT", () => this.move(-1));
    on("A", () => this.move(-1));
    on("UP", () => this.move(-1));
    on("ENTER", () => this.play());
    on("SPACE", () => this.play());
    on("K", () => this.checkIn());
    on("Q", () => this.switchWorld(-1));
    on("E", () => this.switchWorld(1));
    on("PAGE_UP", () => this.switchWorld(-1));
    on("PAGE_DOWN", () => this.switchWorld(1));
    on("S", () => void this.save());
    on("X", () => this.askReset());
    on("R", () => this.scene.start("Boot", { focusTaskId: this.current()?.taskId }));
    on("ESC", () => !this.moving && this.scene.start("SiteMap", { worldIdx: state.worldIdx }));
    on("M", () => toggleMute());

    playMusic("map");
  }

  private pickInitialSelection(focusTaskId?: string, worldIdx?: number) {
    const worlds = state.view!.worlds;
    if (worldIdx !== undefined && worlds[worldIdx]) {
      // Opened from the job site: that world, on its first stage still to do.
      state.placed = true;
      state.worldIdx = worldIdx;
      const stages = worlds[worldIdx].stages;
      const si = stages.findIndex((s) => !s.cleared);
      state.sel[worldIdx] = si >= 0 ? si : 0;
      return;
    }
    if (focusTaskId) {
      worlds.forEach((w, wi) => w.stages.forEach((s, si) => {
        if (s.taskId === focusTaskId) { state.worldIdx = wi; state.sel[wi] = si; }
      }));
      return;
    }
    if (state.placed) return;
    state.placed = true;
    // First load: jump to the first playable-but-unplayed stage, else the first locked one.
    for (const pred of [(s: Stage) => s.unlocked && !s.cleared, (s: Stage) => !s.unlocked]) {
      for (let wi = 0; wi < worlds.length; wi++) {
        const si = worlds[wi].stages.findIndex(pred);
        if (si >= 0) { state.worldIdx = wi; state.sel[wi] = si; return; }
      }
    }
  }

  update() {
    if (this.hero) trackX(this.cameras.main, this.hero.x, this.mapW, 0.15);
  }

  private current(): Stage | undefined {
    return this.world.stages[state.sel[state.worldIdx]];
  }

  // ---------- drawing ----------

  private drawSheet(width: number, stages: Stage[]) {
    const g = this.add.graphics();
    drawBlueprint(g, width, 270);

    // Building silhouettes of the world's theme sitting on the level line.
    const sil = this.add.graphics();
    const navy2 = hex(CTS.navy2);
    for (let i = 0, x = 170; x < width; i++, x += 260) drawCrane(sil, x, 196, 90 + ((i * 23) % 40), navy2, i % 2 === 1);

    // Revit grid lines with lettered bubbles every other stage.
    const grid = this.add.graphics();
    stages.forEach((_, i) => {
      if (i % 2) return;
      const x = nodePos(i).x;
      grid.lineStyle(1, 0x7fb3ff, 0.25);
      for (let y = 66; y < 200; y += 8) grid.lineBetween(x, y, x, y + 4);
      grid.lineStyle(1, 0x7fb3ff, 0.5).strokeCircle(x, 58, 7);
      this.add.text(x, 58, String.fromCharCode(65 + ((i / 2) % 26)), title(10, "#7FB3FF")).setOrigin(0.5);
    });

    // Level line with a level head, like an elevation view.
    const levelY = 196;
    grid.lineStyle(1, hex(CTS.orange), 0.8);
    for (let x = 0; x < width; x += 10) grid.lineBetween(x, levelY, x + 6, levelY);
    grid.fillStyle(hex(CTS.orange), 1).fillTriangle(14, levelY - 6, 20, levelY, 8, levelY);
    this.add.text(26, levelY - 15, `LEVEL ${this.world.id} - ${this.world.name.toUpperCase()}`, title(13, CTS.orange));
    this.add.text(26, levelY + 2, `EL. ${(this.world.id - 1) * 14}'-0"`, body(8, CTS.gray));
  }

  private drawPipeRun(stages: Stage[]) {
    const g = this.add.graphics();
    for (let i = 0; i < stages.length - 1; i++) {
      const a = nodePos(i), b = nodePos(i + 1);
      const open = stages[i].unlocked && stages[i + 1].unlocked;
      if (open) {
        g.lineStyle(5, hex(CTS.orangeDark), 1).lineBetween(a.x, a.y + 1, b.x, b.y + 1);
        g.lineStyle(4, hex(CTS.orange), 1).lineBetween(a.x, a.y, b.x, b.y);
        g.lineStyle(1, hex(CTS.orangeLight), 0.8).lineBetween(a.x, a.y - 1, b.x, b.y - 1);
      } else {
        // Future work is drawn dashed, like a "proposed" line type.
        g.lineStyle(2, 0x4f6478, 1);
        const steps = 10;
        for (let s = 0; s < steps; s += 2) {
          const t0 = s / steps, t1 = (s + 1) / steps;
          g.lineBetween(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0, a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1);
        }
      }
    }
  }

  private drawNodes(stages: Stage[]) {
    stages.forEach((s, i) => {
      const { x, y } = nodePos(i);
      if (s.isCastle) {
        this.add.image(x, y, s.cleared ? "node-clear" : s.unlocked ? "node-open" : "node-locked").setScale(1.4);
        this.add.image(x, y, "bullhead").setAlpha(s.unlocked ? 1 : 0.5);
      } else {
        this.add.image(x, y, s.cleared ? "node-clear" : s.unlocked ? "node-open" : "node-locked");
        this.add.text(x, y + 1, stageLabel(s, i), title(11, s.unlocked && !s.cleared ? CTS.navy : CTS.white))
          .setOrigin(0.5);
      }
      if (!s.unlocked) this.add.image(x + 9, y - 9, "lock").setDepth(3);
      if (s.cleared) this.add.image(x + 10, y - 13, "flag").setScale(0.7).setDepth(3);
      if (s.blocks.length) {
        const done = s.blocks.filter((b) => b.done).length;
        this.add.text(x, y + 16, `${done}/${s.blocks.length}`, body(9, CTS.orangeLight)).setOrigin(0.5, 0);
      }
    });
  }

  private drawHud() {
    const view = state.view!;
    const fixed = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T) =>
      o.setScrollFactor(0).setDepth(10);
    fixed(this.add.rectangle(0, 0, 480, 30, hex(CTS.navy), 0.92).setOrigin(0));
    fixed(this.add.rectangle(0, 30, 480, 2, hex(CTS.orange)).setOrigin(0));
    fixed(this.add.rectangle(6, 5, 26, 20, hex(CTS.orange)).setOrigin(0));
    fixed(this.add.text(19, 15, "cts", { fontFamily: "Questrial, sans-serif", fontSize: "12px", color: CTS.white }).setOrigin(0.5));
    fixed(this.add.text(38, 3, `WORLD ${this.world.id}  ${this.world.name.toUpperCase()}`, title(18)));
    fixed(this.add.text(38, 20, "Q / E  change world", body(8, CTS.gray)));
    fixed(this.add.image(324, 11, "coin-0"));
    fixed(this.add.text(333, 7, `${view.locker.bolts}`, { ...FONT, color: CTS.orange }));
    button(this, 300, 35, "S  SAVE", { tone: "orange", onClick: () => void this.save() });
    button(this, 351, 35, "X  RESET WORLD", { onClick: () => this.askReset() });
    const w = this.world;
    fixed(this.add.text(474, 2, `BUILT ${w.modulesBuilt}/${w.modulesTotal}`, title(16)).setOrigin(1, 0));
    fixed(this.add.text(474, 19, `Studied ${w.modulesStudied}/${w.modulesTotal}`, body(8, CTS.gray)).setOrigin(1, 0));
    if (w.locked) {
      // Hazard-tape band: this world can be studied but not played yet.
      const prev = BOSSES[w.id - 1]?.name ?? "THE PREVIOUS BOSS";
      const tape = fixed(this.add.graphics());
      tape.fillStyle(0xffc531, 1).fillRect(0, 48, 480, 12);
      tape.fillStyle(0x0d1d2c, 1);
      for (let x = -12; x < 480; x += 16) tape.fillPoints([{ x, y: 60 }, { x: x + 6, y: 60 }, { x: x + 14, y: 48 }, { x: x + 8, y: 48 }], true);
      fixed(this.add.rectangle(240, 54, 340, 12, 0xffc531, 1));
      fixed(this.add.text(240, 54, `WORLD LOCKED · STUDY ONLY · BEAT ${prev} TO PLAY`, title(11, CTS.navy)).setOrigin(0.5));
    }
    view.powerUps.forEach((p, i) => {
      fixed(this.add.image(12 + i * 11, 40, `icon-${p.icon}`).setAlpha(p.earned ? 1 : 0.18));
    });
  }

  /** Bottom panel styled as a drawing title block. */
  private drawTitleBlock() {
    const view = state.view!;
    const fixed = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T) =>
      o.setScrollFactor(0).setDepth(10);
    const y0 = 208;
    fixed(this.add.rectangle(0, y0, 480, 62, 0x050c13, 0.95).setOrigin(0));
    const g = fixed(this.add.graphics());
    g.lineStyle(1, hex(CTS.gray), 0.6).strokeRect(3, y0 + 3, 474, 56);
    g.lineBetween(3, y0 + 45, 477, y0 + 45);
    g.lineBetween(52, y0 + 3, 52, y0 + 45);
    g.lineBetween(392, y0 + 3, 392, y0 + 45);
    g.lineBetween(52, y0 + 24, 392, y0 + 24);

    fixed(this.add.text(8, y0 + 5, "STAGE", body(7, CTS.gray)));
    const label = fixed(this.add.text(27, y0 + 27, "", title(20, CTS.orange)).setOrigin(0.5));
    fixed(this.add.text(57, y0 + 4, "MODULE", body(7, CTS.gray)));
    const name = fixed(this.add.text(57, y0 + 11, "", body(11)));
    fixed(this.add.text(57, y0 + 25, "STATUS", body(7, CTS.gray)));
    const status = fixed(this.add.text(57, y0 + 32, "", body(10)));
    fixed(this.add.text(397, y0 + 4, "SHEET", body(7, CTS.gray)));
    fixed(this.add.text(397, y0 + 13, SHEETS[this.world.id - 1] ?? "", title(16)));
    fixed(this.add.text(397, y0 + 27, truncate(view.player.name, 16), body(7, CTS.gray)));
    const reward = fixed(this.add.text(397, y0 + 35, "", body(8, CTS.orange)));
    const help = "ARROWS MOVE   ENTER STUDY / PLAY   K READ   Q/E WORLD   S SAVE   X RESET WORLD   ESC JOB SITE";
    fixed(this.add.text(8, y0 + 47, help, body(8, CTS.gray)));
    this.cells = { name, status, reward, label };
  }

  private updateInfo() {
    const s = this.current();
    const { name, status, reward, label } = this.cells;
    if (!s) {
      name.setText("NO TASKS IN THIS WORLD");
      status.setText("");
      reward.setText("");
      label.setText("--");
      return;
    }
    const i = state.sel[state.worldIdx];
    label.setText(stageLabel(s, i));
    name.setText(truncate(`${s.isCastle ? "[BOSS] " : ""}${s.name}`, 46));
    const blocks = s.blocks.length ? `   CRATES ${s.blocks.filter((b) => b.done).length}/${s.blocks.length}` : "";
    reward.setText(`+${s.coinValue} BOLTS${s.hasQuiz ? " +QUIZ" : ""}`);
    const w = this.world;
    const exam = state.view!.exam;
    const built = `${w.modulesBuilt}/${w.modulesTotal}`;
    if (s.isCastle) {
      if (s.taskId === EXAM_STAGE_ID) reward.setText(`PASS ${exam.passPct}%`);
      if (w.locked) status.setColor("#FFC531").setText("LOCKED - BEAT THE PREVIOUS BOSS FIRST");
      else if (s.cleared) status.setColor(CTS.orangeLight).setText(s.taskId === EXAM_STAGE_ID ? "PASSED - CERTIFIED" : "BEATEN - NEXT WORLD OPEN");
      else if (!s.unlocked) status.setColor("#7FB3FF").setText(`LOCKED - BUILD EVERY STAGE FIRST (${built})`);
      else if (s.taskId === EXAM_STAGE_ID) status.setColor(CTS.white).setText(`READY - BEAT THE BULL, TAKE THE EXAM (${exam.attemptsUsed}/${exam.maxAttempts} TRIES)`);
      else status.setColor(CTS.white).setText("READY - ENTER TO FIGHT");
    } else if (!s.unlocked) status.setColor("#7FB3FF").setText(`TO STUDY - ENTER TO READ THE MODULE${blocks}`);
    else if (w.locked) status.setColor("#FFC531").setText(`STUDIED - PLAYABLE AFTER THE PREVIOUS BOSS${blocks}`);
    else if (s.cleared) status.setColor(CTS.orangeLight).setText(`BUILT - MODULE CLEARED${blocks}`);
    else status.setColor(CTS.white).setText(`STUDIED - ENTER TO PLAY${blocks}`);
  }

  // ---------- input ----------

  private move(dir: number) {
    if (this.moving || !this.world.stages.length) return;
    const next = state.sel[state.worldIdx] + dir;
    if (next < 0 || next >= this.world.stages.length) {
      this.switchWorld(dir);
      return;
    }
    state.sel[state.worldIdx] = next;
    const p = nodePos(next);
    this.moving = true;
    sfx.move();
    this.hero.play("hero-walk").setFlipX(dir < 0);
    this.tweens.add({
      targets: this.hero, x: p.x, y: p.y - 16, duration: 220,
      onComplete: () => { this.moving = false; this.hero.stop().setTexture("hero-0"); this.updateInfo(); },
    });
  }

  private switchWorld(dir: number) {
    const next = state.worldIdx + dir;
    if (next < 0 || next >= state.view!.worlds.length) return sfx.denied();
    state.worldIdx = next;
    state.sel[next] = dir > 0 ? 0 : Math.max(0, state.view!.worlds[next].stages.length - 1);
    sfx.select();
    this.scene.restart({});
  }

  private async save() {
    if (this.moving || modal.open) return;
    try {
      const view = await state.backend.save();
      if (!this.sys.game?.renderer || this.game !== state.game) return;
      state.view = view;
      sfx.coin();
      flash(this, `GAME SAVED · ${clock(view.locker.savedAt ?? Date.now())}`);
    } catch (e) {
      sfx.denied();
      flash(this, `COULD NOT SAVE: ${(e as Error).message}`.toUpperCase(), "#FF9C8A");
    }
  }

  /** RESET on a world's map starts just that world over (with a confirm). */
  private askReset() {
    if (this.moving) return;
    const w = this.world;
    const last = w.id === state.view!.worlds.length;
    confirmBox(this, {
      heading: `START WORLD ${w.id} OVER?`,
      lines: [
        `${w.name}: its stages${last ? "" : " and boss"} go back to not built, and its modules back to not studied.` +
          (last ? "" : " The worlds after it lock again until you beat this boss again."),
        "You keep your bolts, your gear, your hand-ins, your exam attempts and your certificate.",
      ],
      confirm: "RESET THIS WORLD",
      danger: true,
      onConfirm: async () => {
        const view = await state.backend.reset(w.id);
        if (!this.sys.game?.renderer || this.game !== state.game) return;
        state.view = view;
        forgetSeen(view);
        state.sel[state.worldIdx] = 0;
        this.scene.restart({ worldIdx: state.worldIdx });
      },
    });
  }

  private play() {
    const s = this.current();
    if (!s || this.moving) return;
    // Locked worlds can be studied, not played; closed bosses explain what opens them.
    if (!s.unlocked || this.world.locked) return this.checkIn();
    sfx.select();
    this.cameras.main.fadeOut(200, 13, 29, 44);
    this.time.delayedCall(210, () => this.scene.start("Stage", { stage: s, label: stageLabel(s, state.sel[state.worldIdx]) }));
  }

  private checkIn() {
    const s = this.current();
    if (!s || this.moving) return;
    sfx.select();
    this.scene.start("CheckIn", { stage: s, label: stageLabel(s, state.sel[state.worldIdx]) });
  }

  // ---------- banners ----------

  private queueNewsBanners() {
    const view = state.view!;
    const unlocked = view.worlds.flatMap((w) => w.stages).filter((s) => s.unlocked).map((s) => s.taskId);
    const earned = view.powerUps.filter((p) => p.earned);
    const open = view.worlds.filter((w) => !w.locked).map((w) => w.id);
    const seen = loadSeen(view.player.id);
    if (!seen) {
      this.banners.push({ text: "WELCOME TO THE CTS ONBOARDING", sub: "STUDY A MODULE, BUILD ITS STAGE, BEAT THE BOSS", sound: sfx.unlock });
    } else {
      open.filter((id) => seen.worlds && !seen.worlds.includes(id))
        .forEach((id) => this.banners.push({ text: `WORLD ${id} IS OPEN`, sub: "THE BOSS IS DOWN. NEW STAGES TO BUILD", sound: sfx.powerup }));
      const n = unlocked.filter((id) => !seen.unlocked.includes(id)).length;
      if (n) this.banners.push({ text: n === 1 ? "NEW STAGE UNLOCKED" : `${n} NEW STAGES UNLOCKED`, sub: "NICE WORK. NOW GO BUILD IT", sound: sfx.unlock });
      earned.filter((p) => !seen.powerUps.includes(p.category))
        .forEach((p) => this.banners.push({ text: `POWER-UP: ${p.name.toUpperCase()}`, sub: `${p.category.toUpperCase()} COMPLETE`, sound: sfx.powerup }));
    }
    saveSeen(view.player.id, { unlocked, powerUps: earned.map((p) => p.category), worlds: open });
  }

  private showNextBanner() {
    const b = this.banners.shift();
    if (!b) return;
    const box = this.add.rectangle(240, 104, 330, 46, hex(CTS.navy), 0.97).setStrokeStyle(2, hex(CTS.orange)).setScrollFactor(0).setDepth(20);
    const stripe = this.add.rectangle(75, 104, 6, 46, hex(CTS.orange)).setScrollFactor(0).setDepth(21);
    const txt = this.add.text(244, 97, b.text, title(22)).setOrigin(0.5).setScrollFactor(0).setDepth(21);
    const sub = this.add.text(244, 117, b.sub, body(9, CTS.orange)).setOrigin(0.5).setScrollFactor(0).setDepth(21);
    b.sound();
    const parts = [box, stripe, txt, sub];
    this.tweens.add({
      targets: parts, scaleY: { from: 0, to: 1 }, duration: 220, ease: "Back.Out",
      onComplete: () => this.time.delayedCall(1700, () => {
        parts.forEach((p) => p.destroy());
        this.showNextBanner();
      }),
    });
  }
}
