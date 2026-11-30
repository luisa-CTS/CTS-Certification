import Phaser from "phaser";
import { EXAM_STAGE_ID, type Stage } from "../../../shared/types";
import { CTS, THEMES, drawCrane, hex } from "../art/textures";
import { playMusic, stopMusic } from "../audio/music";
import { audio, sfx, toggleMute } from "../audio/sfx";
import { generateLevel, GROUND_ROW, TILE, mulberry32, hashString, type EnemyKind, type LevelSpec, type PowerKind } from "../stageGen";
import { StageExtras } from "../stageExtras";
import { BossBrain } from "../bosses";
import { BOSSES, FONT, STENCIL, body, setupCamera, state, title, trackX, truncate, worldTheme } from "../state";

type Body = Phaser.Physics.Arcade.Body;
type ArcadeSprite = Phaser.Physics.Arcade.Sprite;
type ArcadeImage = Phaser.Physics.Arcade.Image;

const RUN = 115;
const JUMP = -335;
const JUMP_CUT = -140;
const ENEMY_SPEED = 38;
const FLYERS: EnemyKind[] = ["drone", "fitting", "gull"];

const cx = (col: number) => col * TILE + TILE / 2;
const cy = (row: number) => row * TILE + TILE / 2;

/** What each crate power-up does, as told to the player the first time they grab it. */
const POWER_TIPS: Record<PowerKind, { name: string; tip: string }> = {
  hardhat: { name: "HARD HAT", tip: "TAKES ONE HIT FOR YOU" },
  nailgun: { name: "NAIL GUN", tip: "X TO FIRE · 12 NAILS" },
  coffee: { name: "SITE COFFEE", tip: "FAST AND UNSTOPPABLE FOR 7 SECONDS" },
  spring: { name: "SPRING BOOTS", tip: "JUMP HIGHER FOR 15 SECONDS" },
};
const tipsShown = new Set<PowerKind>();

export class StageScene extends Phaser.Scene {
  private stage!: Stage;
  private label = "";
  private spec!: LevelSpec;
  private worldW = 480;
  private theme!: string;
  private hero!: ArcadeSprite;
  private solids!: Phaser.Physics.Arcade.StaticGroup;
  private qblocks!: Phaser.Physics.Arcade.StaticGroup;
  private coinsGroup!: Phaser.Physics.Arcade.StaticGroup;
  private enemies!: Phaser.Physics.Arcade.Group;
  private items!: Phaser.Physics.Arcade.Group;
  private nails!: Phaser.Physics.Arcade.Group;
  private extras!: StageExtras;
  private boss: ArcadeSprite | null = null;
  private bossHp = 0;
  private bossGate: ArcadeImage | null = null;
  private bossInvuln = 0;
  private bossIntro = false;
  private bossMaxHp = 3;
  private brain: BossBrain | null = null;
  private hpBar: Phaser.GameObjects.Graphics | null = null;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private collected = 0;
  private invuln = 0;
  private coyote = 0;
  private finishing = false;
  private startTime = 0;
  private hud!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private maxX = 0;
  private introParts: Phaser.GameObjects.GameObject[] = [];
  // Power-ups from crates.
  private helmet = false;
  private nailsLeft = 0;
  private rush = 0;
  private springT = 0;
  private fireCd = 0;
  private launched = false;
  private aura!: Phaser.GameObjects.Sprite;
  private gun!: Phaser.GameObjects.Image;
  private coil!: Phaser.GameObjects.Image;

  constructor() {
    super("Stage");
  }

  create(data: { stage: Stage; label?: string }) {
    this.stage = data.stage;
    this.label = data.label ?? `${data.stage.world}`;
    this.collected = 0;
    this.invuln = 0;
    this.coyote = 0;
    this.finishing = false;
    this.boss = null;
    this.bossGate = null;
    this.bossIntro = false;
    this.brain = null;
    this.hpBar = null;
    this.maxX = 0;
    this.helmet = false;
    this.nailsLeft = 0;
    this.rush = 0;
    this.springT = 0;
    this.fireCd = 0;
    this.launched = false;
    this.theme = this.stage.isCastle ? "castle" : worldTheme(this.stage.world);
    this.spec = generateLevel(this.stage.taskId, this.stage.world, this.stage.blocks.length, this.stage.isCastle);

    const W = this.spec.width * TILE;
    setupCamera(this);
    this.cameras.main.setBackgroundColor(THEMES[this.theme].sky);
    this.worldW = W;
    this.cameras.main.fadeIn(250, 13, 29, 44);
    this.physics.world.setBounds(0, 0, W, 400);
    this.physics.world.setBoundsCollision(true, true, false, false);

    this.drawBackground(W);
    this.buildLevel();
    this.spawnHero();
    this.spawnEnemies();
    this.buildExtras();
    if (this.spec.boss) this.spawnBoss();
    this.buildFlag();
    this.buildHud();

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = this.input.keyboard!.addKeys("W,A,S,D,SPACE,Z,X,F,ESC,M") as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.keyboard!.on("keydown", () => audio());
    this.keys.M.on("down", () => toggleMute());
    this.keys.ESC.on("down", () => { stopMusic(); this.scene.start("WorldMap", { focusTaskId: this.stage.taskId }); });

    this.startTime = -1; // scene clock isn't current until the first update
    playMusic(this.theme);
    this.introCard();
  }

  // ---------- building ----------

  private drawBackground(W: number) {
    const t = THEMES[this.theme];
    const rng = mulberry32(hashString(this.stage.taskId + "bg"));
    const far = this.add.graphics().setScrollFactor(0.2);
    const near = this.add.graphics().setScrollFactor(0.45);
    const span = W * 0.5 + 480 * 2;
    far.fillStyle(hex(t.skyLow), 1).fillRect(0, 140, span, 130);

    if (this.theme === "site" || this.theme === "tower") {
      // Skyline + tower cranes. On the tower world the near layer is an open steel frame.
      for (let x = 0; x < span; x += 28) {
        const h = 40 + rng() * 70;
        far.fillStyle(hex(t.decoFar), 1).fillRect(x, 240 - h, 22, h);
      }
      for (let x = 120; x < span; x += 300) drawCrane(near, x, 240, 120 + rng() * 50, hex(t.deco), rng() < 0.5);
      if (this.theme === "tower") {
        near.lineStyle(3, hex(t.deco), 1);
        for (let x = 40; x < span; x += 220) {
          for (let lvl = 0; lvl < 5; lvl++) near.lineBetween(x, 240 - lvl * 24, x + 120, 240 - lvl * 24);
          for (let c = 0; c <= 120; c += 40) near.lineBetween(x + c, 240, x + c, 240 - 96);
        }
      }
    } else if (this.theme === "mech") {
      // Big ducts and fans.
      for (let x = 0; x < span; x += 90) {
        far.fillStyle(hex(t.decoFar), 1).fillRect(x, 60 + rng() * 40, 70, 22);
        far.fillStyle(hex(t.decoFar), 1).fillCircle(x + 30, 190, 18 + rng() * 10);
      }
      for (let x = 0; x < span; x += 160) {
        near.fillStyle(hex(t.deco), 1).fillRect(x, 120 + rng() * 40, 140, 16);
        near.fillStyle(hex(t.deco), 1).fillRect(x + 60, 136, 14, 104);
      }
    } else if (this.theme === "plumb") {
      // Pipe runs crossing the dark soil, some in CTS orange.
      for (let y = 40; y < 230; y += 26) {
        far.fillStyle(hex(rng() < 0.3 ? CTS.orangeDark : t.decoFar), 1).fillRect(0, y, span, 6);
      }
      for (let x = 0; x < span; x += 70) near.fillStyle(hex(t.deco), 1).fillRect(x, 80, 10, 160);
    } else {
      // Bull pen: caution band and dark rafters.
      far.fillStyle(hex(t.decoFar), 1).fillRect(0, 0, span, 50);
      for (let x = 0; x < span; x += 24) {
        near.fillStyle(hex(CTS.orange), 0.5).fillTriangle(x, 50, x + 12, 50, x + 6, 58);
      }
      for (let x = 0; x < span; x += 120) near.fillStyle(hex(t.deco), 1).fillRect(x, 50, 12, 190);
    }
  }

  private buildLevel() {
    const s = this.spec;
    this.solids = this.physics.add.staticGroup();
    this.qblocks = this.physics.add.staticGroup();
    const belts = StageExtras.conveyorColumns(s);

    s.ground.forEach((solid, col) => {
      if (!solid) return;
      if (!belts.has(col)) this.solids.create(cx(col), cy(GROUND_ROW), `${this.theme}-top`);
      this.solids.create(cx(col), cy(GROUND_ROW + 1), `${this.theme}-ground`);
    });
    s.bricks.forEach((b) => this.solids.create(cx(b.x), cy(b.y), `${this.theme}-brick`));
    s.beams.forEach((b) => this.solids.create(cx(b.x), cy(b.y), `${this.theme}-beam`));
    s.pipes.forEach((p) => {
      const left = p.x * TILE + TILE;
      this.solids.create(left, cy(GROUND_ROW - p.h), `${this.theme}-pipe-top`);
      for (let r = GROUND_ROW - p.h + 1; r < GROUND_ROW; r++) this.solids.create(left, cy(r), `${this.theme}-pipe`);
    });
    s.blocks.forEach((b) => this.addCrate(cx(b.x), cy(b.y), b.item ?? null, 0, b.index));

    // Traffic cones as decoration on open ground.
    const rng = mulberry32(hashString(this.stage.taskId + "cones"));
    s.ground.forEach((solid, col) => {
      if (solid && col > 6 && !belts.has(col) && rng() < 0.06) this.add.image(cx(col), GROUND_ROW * TILE - 4, "cone");
    });

    this.coinsGroup = this.physics.add.staticGroup();
    s.coins.forEach((c) => this.addCoin(cx(c.x), cy(c.y)));
    this.items = this.physics.add.group({ allowGravity: false });
    this.nails = this.physics.add.group({ allowGravity: false });
  }

  private addCrate(px: number, py: number, item: PowerKind | null, depth = 0, index = -1) {
    const img = this.qblocks.create(px, py, "qblock") as ArcadeImage;
    img.setDepth(depth).setData({ index, used: false, baseY: py, item });
    return img;
  }

  private addCoin(px: number, py: number, depth = 0) {
    (this.coinsGroup.create(px, py, "coin-0") as ArcadeSprite).setDepth(depth).play("coin-spin");
  }

  private spawnHero() {
    this.hero = this.physics.add.sprite(cx(3), cy(GROUND_ROW - 1), "hero-0");
    this.hero.setSize(8, 14).setOffset(2, 2).setCollideWorldBounds(true).setDepth(5);
    this.physics.add.collider(this.hero, this.solids);
    this.physics.add.collider(this.hero, this.qblocks, (_h, b) => this.onBlockHit(b as ArcadeImage));
    this.physics.add.overlap(this.hero, this.coinsGroup, (_h, c) => this.collectCoin(c as ArcadeSprite));
    this.physics.add.overlap(this.hero, this.items, (_h, i) => this.collectItem(i as ArcadeImage));
    this.physics.add.collider(this.nails, this.solids, (n) => n.destroy());
    this.physics.add.collider(this.nails, this.qblocks, (n) => n.destroy());
    trackX(this.cameras.main, this.hero.x, this.worldW);

    // Power-up looks: a glow behind the hero, the nail gun in hand, coils under the boots.
    this.aura = this.add.sprite(this.hero.x, this.hero.y, "hero-0").setDepth(4).setVisible(false);
    this.gun = this.add.image(0, 0, "gun-held").setDepth(6).setVisible(false);
    this.coil = this.add.image(0, 0, "springfx").setDepth(6).setVisible(false);
  }

  private spawnEnemies() {
    this.enemies = this.physics.add.group();
    this.spec.enemies.forEach((e) => {
      const flyer = FLYERS.includes(e.kind);
      const key = { bug: "bug-0", clash: "clash-0", drone: "drone-0", fitting: "fitting-0", gull: "gull-0" }[e.kind];
      const sprite = this.enemies.create(cx(e.x), cy(e.y), key) as ArcadeSprite;
      sprite.play({ bug: "bug-walk", clash: "clash-spin", drone: "drone-fly", fitting: "fitting-flap", gull: "gull-flap" }[e.kind]);
      sprite.setData({ kind: e.kind, home: { x: sprite.x, y: sprite.y }, dir: -1, phase: e.x * 0.7, st: "cruise", until: 0, hopAt: 0 });
      if (flyer) {
        (sprite.body as Body).setAllowGravity(false);
        sprite.setSize(12, 8).setOffset(2, 2);
      } else {
        sprite.setSize(12, 10).setOffset(2, 6);
      }
      sprite.setVelocityX(-ENEMY_SPEED);
    });
    this.physics.add.collider(this.enemies, this.solids);
    this.physics.add.collider(this.enemies, this.qblocks);
    this.physics.add.overlap(this.hero, this.enemies, (_h, e) => this.onEnemy(e as ArcadeSprite));
    this.physics.add.overlap(this.nails, this.enemies, (n, e) => {
      const enemy = e as ArcadeSprite;
      if (!enemy.active || !(enemy.body as Body).enable) return;
      n.destroy();
      this.knockOut(enemy, "+1");
    });
  }

  private buildExtras() {
    this.extras = new StageExtras({
      scene: this, hero: this.hero, solids: this.solids, spec: this.spec, theme: this.theme, taskId: this.stage.taskId,
      worldW: this.worldW,
      hurt: (x) => this.hurt(x),
      addBolts: (n, x, y, label) => {
        this.collected += n;
        this.toast(label ?? `+${n}`, CTS.orangeLight, x, y, 1600);
      },
      launch: (vy) => {
        this.hero.setVelocityY(vy * (this.springT > 0 ? 1.1 : 1));
        this.launched = true;
      },
      addCoin: (px, py, depth) => this.addCoin(px, py, depth),
      addCrate: (px, py, item, depth) => this.addCrate(px, py, item, depth),
      rushing: () => this.rush > 0,
      busy: () => this.finishing,
    });
    this.extras.build();
  }

  private spawnBoss() {
    const b = this.spec.boss!;
    const info = BOSSES[this.stage.world] ?? BOSSES[1];
    const big = this.stage.world === 4;
    this.boss = this.physics.add.sprite(cx(b.x), cy(GROUND_ROW - 2), "bull-0").setScale(big ? 2 : 1.6).setTint(info.tint);
    this.boss.play("bull-walk");
    this.boss.setSize(20, 14).setOffset(2, 2);
    this.boss.setVelocityX(-60);
    this.bossHp = this.bossMaxHp = info.hp;
    this.physics.add.collider(this.boss, this.solids);
    this.physics.add.overlap(this.hero, this.boss, () => this.onBoss());
    // Nails bounce off a bull's hide: it has to be stomped.
    this.physics.add.overlap(this.nails, this.boss, (n) => {
      this.toast("CLINK", CTS.gray, (n as ArcadeImage).x, (n as ArcadeImage).y - 8, 500);
      n.destroy();
    });

    // This world's own attacks.
    this.brain = new BossBrain(this, this.stage.world, this.boss, this.hero,
      { left: b.arenaStart * TILE, right: b.arenaEnd * TILE, groundY: GROUND_ROW * TILE }, info.hp);
    this.physics.add.collider(this.brain.hazards, this.solids);
    const hit = (obj: unknown) => {
      const h = obj as ArcadeSprite;
      if (!h.active || this.finishing) return;
      this.hurt(h.x);
      if (h.getData("kind") === "paper") h.destroy();
    };
    this.physics.add.overlap(this.hero, this.brain.hazards, (_h, o) => hit(o));
    this.physics.add.overlap(this.hero, this.brain.zones, (_h, o) => hit(o));

    // Invisible gate holds the player in the arena until the bull is down.
    this.bossGate = this.physics.add.staticImage(cx(b.arenaEnd), 120, "qblock").setVisible(false);
    this.bossGate.setDisplaySize(16, 260).refreshBody();
    this.physics.add.collider(this.hero, this.bossGate);
  }

  private buildFlag() {
    const x = cx(this.spec.flagX);
    const top = cy(GROUND_ROW - 10);
    const g = this.add.graphics();
    g.fillStyle(hex(CTS.white), 1).fillRect(x - 1, top, 2, GROUND_ROW * TILE - top);
    g.fillStyle(hex(CTS.orange), 1).fillCircle(x, top, 3);
    g.fillStyle(hex(CTS.navy), 1).fillRect(x - 5, GROUND_ROW * TILE - 4, 10, 4);
    const flag = this.add.image(x - 9, top + 8, "flag");
    const zone = this.add.zone(x, (top + GROUND_ROW * TILE) / 2, 6, GROUND_ROW * TILE - top);
    this.physics.add.existing(zone, true);
    this.physics.add.overlap(this.hero, zone, () => this.finish(flag));
  }

  private buildHud() {
    this.add.rectangle(0, 0, 480, 16, hex(CTS.navy), 0.85).setOrigin(0).setScrollFactor(0).setDepth(10);
    this.add.rectangle(0, 16, 480, 1, hex(CTS.orange)).setOrigin(0).setScrollFactor(0).setDepth(10);
    this.add.text(6, 1, this.label, title(14, CTS.orange)).setScrollFactor(0).setDepth(11);
    this.add.image(40, 8, "coin-0").setScrollFactor(0).setDepth(11);
    this.hud = this.add.text(50, 2, "", body(10)).setScrollFactor(0).setDepth(11);
    this.add.text(474, 2, "ESC  back to map", body(10, CTS.gray)).setOrigin(1, 0).setScrollFactor(0).setDepth(11);
    // What the hero has on: hard hat, nails left, coffee and spring timers.
    this.status = this.add.text(6, 20, "", { ...body(9, CTS.white), stroke: CTS.navy, strokeThickness: 3 }).setScrollFactor(0).setDepth(11);
  }

  private introCard() {
    const band = this.add.rectangle(0, 100, 480, 52, hex(CTS.navy), 0.94).setOrigin(0, 0.5).setScrollFactor(0).setDepth(30);
    const stripe = this.add.rectangle(0, 100, 8, 52, hex(CTS.orange)).setOrigin(0, 0.5).setScrollFactor(0).setDepth(31);
    const num = this.add.text(22, 100, this.label, title(36, CTS.orange)).setOrigin(0, 0.5).setScrollFactor(0).setDepth(31);
    const name = this.add.text(num.x + num.width + 12, 100, truncate(this.stage.name.toUpperCase(), 40), title(20))
      .setOrigin(0, 0.5).setScrollFactor(0).setDepth(31);
    const parts = [band, stripe, num, name];
    this.introParts = parts;
    parts.forEach((p) => p.setAlpha(0));
    this.tweens.add({ targets: parts, alpha: 1, duration: 200 });
    this.tweens.add({ targets: parts, alpha: 0, delay: 1700, duration: 400, onComplete: () => parts.forEach((p) => p.destroy()) });
  }

  // ---------- gameplay ----------

  update(_t: number, dtMs: number) {
    const dt = dtMs / 1000;
    const body = this.hero.body as Body;
    const camX = this.extras.cameraX();
    if (camX !== null) this.cameras.main.scrollX = camX;
    else trackX(this.cameras.main, this.hero.x, this.worldW, this.extras.snap ? 1 : 0.12);
    this.extras.snap = false;
    if (this.startTime < 0) this.startTime = this.time.now;
    const elapsed = Math.floor((this.time.now - this.startTime) / 1000);
    const done = this.stage.blocks.filter((b) => b.done).length;
    const crates = this.stage.blocks.length ? `   CRATES ${done}/${this.stage.blocks.length}` : "";
    this.hud.setText(`${this.collected}   TIME ${elapsed}s${crates}`);

    this.updateEnemies();
    this.updateBoss(dt);
    const down = this.cursors.down.isDown || this.keys.S.isDown;
    this.extras.update(dt, down);
    this.updatePowerUps(dt);
    if (this.finishing || this.extras.warpingNow()) return;

    if (!this.extras.inRoom) this.maxX = Math.max(this.maxX, this.hero.x);
    this.invuln = Math.max(0, this.invuln - dt);
    const onFloor = body.blocked.down || body.touching.down;
    this.coyote = onFloor ? 0.09 : Math.max(0, this.coyote - dt);
    if (body.velocity.y >= 0) this.launched = false;

    const left = this.cursors.left.isDown || this.keys.A.isDown;
    const right = this.cursors.right.isDown || this.keys.D.isDown;
    const jumpHeld = this.cursors.up.isDown || this.keys.W.isDown || this.keys.SPACE.isDown || this.keys.Z.isDown;
    const jumpPressed = [this.cursors.up, this.keys.W, this.keys.SPACE, this.keys.Z].some((k) => Phaser.Input.Keyboard.JustDown(k));
    const run = RUN * (this.rush > 0 ? 1.4 : 1);

    if (left === right) this.hero.setVelocityX(body.velocity.x * 0.75);
    else this.hero.setVelocityX(left ? -run : run).setFlipX(left);

    if (jumpPressed && this.coyote > 0) {
      this.hero.setVelocityY(JUMP * (this.springT > 0 ? 1.22 : 1));
      this.coyote = 0;
      sfx.jump();
    }
    if (!jumpHeld && !this.launched && body.velocity.y < JUMP_CUT) this.hero.setVelocityY(JUMP_CUT);

    if ([this.keys.X, this.keys.F].some((k) => Phaser.Input.Keyboard.JustDown(k))) this.fireNail();

    if (onFloor && Math.abs(body.velocity.x) > 20) {
      this.hero.play("hero-walk", true);
    } else {
      this.hero.anims.stop();
      this.hero.setTexture(onFloor ? "hero-0" : "hero-3");
    }

    this.hero.setAlpha(this.invuln > 0 && Math.floor(this.invuln * 12) % 2 === 0 ? 0.3 : 1);

    if (this.hero.y > this.extras.fallLimit()) this.respawn();
    if (this.spec.boss && !this.bossIntro && this.hero.x > this.spec.boss.arenaStart * TILE) {
      this.bossIntro = true;
      playMusic("castle");
      this.bossCard();
    }
  }

  private bossCard() {
    const name = (BOSSES[this.stage.world] ?? BOSSES[1]).name;
    this.introParts.forEach((p) => p.destroy());
    const t = this.add.text(240, 70, name, { fontFamily: STENCIL, fontSize: "34px", color: CTS.orange, stroke: CTS.navy, strokeThickness: 6 })
      .setOrigin(0.5).setScrollFactor(0).setDepth(30).setScale(2).setAlpha(0);
    const sub = this.add.text(240, 98, (BOSSES[this.stage.world] ?? BOSSES[1]).attack, { ...body(11), stroke: CTS.navy, strokeThickness: 4 })
      .setOrigin(0.5).setScrollFactor(0).setDepth(30).setAlpha(0);
    this.drawHpBar();
    this.cameras.main.shake(250, 0.006);
    this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 300, ease: "Back.Out" });
    this.tweens.add({ targets: sub, alpha: 1, delay: 300, duration: 200 });
    this.tweens.add({ targets: [t, sub], alpha: 0, delay: 2200, duration: 400, onComplete: () => { t.destroy(); sub.destroy(); } });
  }

  /** Each world's enemies move their own way: walkers, hoppers, drones, flapping fittings, swooping gulls. */
  private updateEnemies() {
    const t = this.time.now / 1000;
    this.enemies.getChildren().forEach((obj) => {
      const e = obj as ArcadeSprite;
      const b = e.body as Body;
      if (!b || !b.enable) return;
      const kind = e.getData("kind") as EnemyKind;
      const home = e.getData("home") as { x: number; y: number };
      if (kind === "bug" || kind === "clash") {
        if (b.blocked.left) e.setVelocityX(ENEMY_SPEED);
        else if (b.blocked.right) e.setVelocityX(-ENEMY_SPEED);
        if (kind === "clash" && b.blocked.down && t > e.getData("hopAt")) {
          e.setVelocityY(-210);
          e.setData("hopAt", t + 1 + ((home.x * 13) % 10) / 8);
        }
      } else if (kind === "drone" || kind === "fitting") {
        const reach = kind === "drone" ? 44 : 60;
        let dir = e.getData("dir") as number;
        if (e.x < home.x - reach || b.blocked.left) dir = 1;
        else if (e.x > home.x + reach || b.blocked.right) dir = -1;
        e.setData("dir", dir);
        const bob = kind === "drone" ? 10 : 30;
        e.setVelocity(dir * (kind === "drone" ? 30 : 26), Math.cos(t * (kind === "drone" ? 3 : 2.6) + e.getData("phase")) * bob);
      } else if (kind === "gull") {
        this.updateGull(e, b, home, t);
      }
      e.setFlipX(b.velocity.x > 0);
      if (e.y > 320) e.destroy();
    });
  }

  private updateGull(e: ArcadeSprite, b: Body, home: { x: number; y: number }, t: number) {
    const st = e.getData("st") as string;
    if (st === "cruise") {
      let dir = e.getData("dir") as number;
      if (e.x < home.x - 80) dir = 1;
      else if (e.x > home.x + 80) dir = -1;
      e.setData("dir", dir);
      e.setVelocity(dir * 40, (home.y - e.y) * 2);
      const dx = this.hero.x - e.x, dy = this.hero.y - e.y;
      if (Math.abs(dx) < 70 && dy > 20 && t > (e.getData("until") as number)) {
        const len = Math.hypot(dx, dy);
        e.setVelocity((dx / len) * 150, (dy / len) * 150);
        e.setData({ st: "dive", until: t + 0.75 });
      }
    } else if (st === "dive") {
      if (t > (e.getData("until") as number) || b.blocked.down) e.setData("st", "climb");
    } else {
      e.setVelocity((e.getData("dir") as number) * 30, -90);
      if (e.y <= home.y) e.setData({ st: "cruise", until: t + 1.6 });
    }
  }

  private updateBoss(dt: number) {
    if (!this.boss || !this.boss.active) return;
    const b = this.boss.body as Body;
    const arena = this.spec.boss!;
    this.bossInvuln = Math.max(0, this.bossInvuln - dt);
    this.boss.setAlpha(this.bossInvuln > 0 && Math.floor(this.bossInvuln * 12) % 2 === 0 ? 0.4 : 1);
    // The bull charges faster as it gets angrier.
    const speed = this.brain ? this.brain.chargeSpeed(this.bossHp) : 60 + (3 - this.bossHp) * 30;
    const dir = Math.sign(b.velocity.x) || -1;
    if (this.boss.x < cx(arena.arenaStart + 2) || b.blocked.left) this.boss.setVelocityX(speed);
    else if (this.boss.x > cx(arena.arenaEnd - 2) || b.blocked.right) this.boss.setVelocityX(-speed);
    else this.boss.setVelocityX(dir * speed);
    this.boss.setFlipX(b.velocity.x > 0);
    if (!this.bossIntro) return;
    if (b.blocked.down && Math.random() < (this.brain?.jumpChance() ?? 0.012)) this.boss.setVelocityY(-260);
    this.brain?.update(dt);
  }

  /** Boss health, as a bar under the HUD while the fight is on. */
  private drawHpBar() {
    if (!this.boss) return;
    this.hpBar ??= this.add.graphics().setScrollFactor(0).setDepth(12);
    const g = this.hpBar.clear();
    const w = 160, x = 240 - w / 2, y = 21;
    g.fillStyle(hex(CTS.navy), 0.9).fillRoundedRect(x - 2, y - 2, w + 4, 9, 2);
    g.fillStyle(0x3a1410, 1).fillRect(x, y, w, 5);
    g.fillStyle(hex(CTS.orange), 1).fillRect(x, y, (w * Math.max(0, this.bossHp)) / this.bossMaxHp, 5);
    g.lineStyle(1, 0x000000, 0.6);
    for (let i = 1; i < this.bossMaxHp; i++) g.lineBetween(x + (w * i) / this.bossMaxHp, y, x + (w * i) / this.bossMaxHp, y + 5);
  }

  private stompsFrom(target: ArcadeSprite) {
    const hb = this.hero.body as Body;
    const tb = target.body as Body;
    return hb.velocity.y > 0 && hb.bottom <= tb.top + 8;
  }

  private onEnemy(e: ArcadeSprite) {
    if (!e.active || !(e.body as Body).enable || this.finishing) return;
    if (this.rush > 0) return this.knockOut(e, "+1");
    if (this.stompsFrom(e)) {
      sfx.stomp();
      this.hero.setVelocityY(-220);
      (e.body as Body).enable = false;
      e.anims.stop();
      this.collected += 1;
      this.tweens.add({ targets: e, scaleY: 0.2, y: e.y + 6, alpha: 0, duration: 250, onComplete: () => e.destroy() });
      return;
    }
    this.hurt(e.x);
  }

  /** Knocked out by a nail or a coffee rush: it flips and falls off the screen. */
  private knockOut(e: ArcadeSprite, label: string) {
    sfx.stomp();
    (e.body as Body).enable = false;
    e.anims.stop();
    e.setFlipY(true);
    this.collected += 1;
    this.toast(label, CTS.orangeLight, e.x, e.y - 12, 600);
    this.tweens.add({ targets: e, y: e.y - 14, duration: 160, ease: "Quad.Out", yoyo: false,
      onComplete: () => this.tweens.add({ targets: e, y: e.y + 220, duration: 700, ease: "Quad.In", onComplete: () => e.destroy() }) });
  }

  private onBoss() {
    if (!this.boss || !this.boss.active || this.finishing) return;
    if (this.stompsFrom(this.boss) && this.bossInvuln <= 0) {
      this.bossHp--;
      this.bossInvuln = 1;
      sfx.bossHit();
      this.cameras.main.shake(150, 0.006);
      this.hero.setVelocityY(-300);
      this.drawHpBar();
      this.brain?.onHit(this.bossHp);
      if (this.bossHp <= 0) this.defeatBoss();
      return;
    }
    if (this.bossInvuln <= 0) this.hurt(this.boss.x);
  }

  private defeatBoss() {
    const boss = this.boss!;
    this.brain?.stop();
    this.hpBar?.destroy();
    this.hpBar = null;
    (boss.body as Body).enable = false;
    boss.anims.stop();
    this.tweens.add({ targets: boss, angle: 540, y: 340, duration: 1200, ease: "Quad.In", onComplete: () => boss.destroy() });
    this.bossGate?.destroy();
    this.bossGate = null;
    this.collected += 20;
    sfx.powerup();
    playMusic(worldTheme(this.stage.world));

    const a = this.add.text(240, 66, "NO BULL.", { fontFamily: STENCIL, fontSize: "40px", color: CTS.white, stroke: CTS.navy, strokeThickness: 6 })
      .setOrigin(0.5).setScrollFactor(0).setDepth(30).setAlpha(0);
    const b = this.add.text(240, 104, "JUST BUILD.", { fontFamily: STENCIL, fontSize: "40px", color: CTS.orange, stroke: CTS.navy, strokeThickness: 6 })
      .setOrigin(0.5).setScrollFactor(0).setDepth(30).setAlpha(0);
    const c = this.add.text(240, 132, "+20 BOLTS", { ...FONT, color: CTS.white, stroke: CTS.navy, strokeThickness: 3 })
      .setOrigin(0.5).setScrollFactor(0).setDepth(30).setAlpha(0);
    this.tweens.add({ targets: [a, b, c], alpha: 1, duration: 250, delay: this.tweens.stagger(220, {}) });
    this.tweens.add({ targets: [a, b, c], alpha: 0, delay: 2600, duration: 400, onComplete: () => [a, b, c].forEach((t) => t.destroy()) });
  }

  private hurt(fromX: number) {
    if (this.invuln > 0 || this.rush > 0) return;
    sfx.hurt();
    this.invuln = 1.5;
    this.hero.setVelocity(this.hero.x < fromX ? -160 : 160, -200);
    if (this.helmet) {
      // The hard hat takes the hit instead of your bolts.
      this.helmet = false;
      this.toast("HARD HAT LOST", CTS.orangeLight, this.hero.x, this.hero.y - 16, 900);
      const hat = this.add.image(this.hero.x, this.hero.y - 8, "pu-hardhat").setDepth(6);
      this.tweens.add({ targets: hat, y: hat.y - 20, x: hat.x + (this.hero.x < fromX ? -16 : 16), angle: 200, alpha: 0, duration: 600, onComplete: () => hat.destroy() });
      return;
    }
    this.collected = Math.max(0, this.collected - 3);
    this.toast("-3", "#FF6B5B", this.hero.x, this.hero.y - 16, 700);
  }

  private respawn() {
    sfx.fall();
    if (this.spec.water) {
      const s = this.add.image(this.hero.x, GROUND_ROW * TILE + 6, "drip").setScale(3, 1).setDepth(6);
      this.tweens.add({ targets: s, scaleX: 5, alpha: 0, duration: 300, onComplete: () => s.destroy() });
    }
    this.collected = Math.max(0, this.collected - 5);
    const cols = this.spec.checkpoints.filter((c) => c * TILE <= this.maxX && this.spec.ground[c]);
    const col = cols.length ? cols[cols.length - 1] : 3;
    this.hero.setPosition(cx(col), cy(GROUND_ROW - 2)).setVelocity(0, 0);
    this.invuln = 1.5;
    this.toast("-5", "#FF6B5B", this.hero.x, this.hero.y - 16, 700);
  }

  private collectCoin(c: ArcadeSprite) {
    if (!c.active) return;
    c.destroy();
    this.collected += 1;
    sfx.coin();
  }

  private onBlockHit(block: ArcadeImage) {
    const hb = this.hero.body as Body;
    const bb = block.body as Phaser.Physics.Arcade.StaticBody;
    const fromBelow = (hb.touching.up || hb.blocked.up) && hb.top >= bb.bottom - 4;
    if (!fromBelow || block.getData("used")) return;
    block.setData("used", true);
    this.tweens.add({ targets: block, y: block.getData("baseY") - 5, duration: 70, yoyo: true });

    const item = block.getData("item") as PowerKind | null;
    if (item) {
      block.setTexture("qblock-used");
      this.popItem(block, item);
      return;
    }
    const index = block.getData("index") as number;
    if (index < 0) {
      block.setTexture("qblock-used");
      this.popCoin(block);
      this.collected += 1;
      return;
    }
    const sub = this.stage.blocks[index];
    if (sub?.done) {
      block.setTexture("qblock-used");
      this.popCoin(block);
      this.collected += 2;
      this.toast(`DONE: ${truncate(sub.name, 30)}`, CTS.orangeLight, block.x, block.y - 22, 1800);
    } else {
      block.setTexture("qblock-pending");
      sfx.denied();
      this.toast(`RFI: ${truncate(sub?.name ?? "", 30)}`, "#7FB3FF", block.x, block.y - 22, 1800);
    }
  }

  private popCoin(block: ArcadeImage) {
    sfx.coin();
    const coin = this.add.sprite(block.x, block.y - 12, "coin-0").play("coin-spin");
    this.tweens.add({ targets: coin, y: coin.y - 24, alpha: 0, duration: 450, onComplete: () => coin.destroy() });
  }

  // ---------- power-ups ----------

  /** The item rises out of the crate and waits on top of it. */
  private popItem(block: ArcadeImage, kind: PowerKind) {
    sfx.unlock();
    const it = this.items.create(block.x, block.y, `pu-${kind}`) as ArcadeImage;
    it.setDepth(Math.max(1, block.depth)).setData({ kind, ready: false });
    (it.body as Body).setAllowGravity(false);
    this.tweens.add({
      targets: it, y: block.y - 14, duration: 350, ease: "Quad.Out",
      onComplete: () => {
        it.setData("ready", true);
        this.tweens.add({ targets: it, y: block.y - 17, duration: 500, yoyo: true, repeat: -1, ease: "Sine.InOut" });
      },
    });
  }

  private collectItem(it: ArcadeImage) {
    if (!it.active || !it.getData("ready")) return;
    const kind = it.getData("kind") as PowerKind;
    it.destroy();
    sfx.powerup();
    this.collected += 2;
    if (kind === "hardhat") this.helmet = true;
    else if (kind === "nailgun") this.nailsLeft = 12;
    else if (kind === "coffee") this.rush = 7;
    else this.springT = 15;
    const t = POWER_TIPS[kind];
    this.toast(t.name, CTS.orangeLight, this.hero.x, this.hero.y - 20, 1200);
    if (!tipsShown.has(kind)) {
      tipsShown.add(kind);
      this.banner(`${t.name} · ${t.tip}`);
    }
  }

  private banner(text: string) {
    const tx = this.add.text(240, 44, text, title(12, CTS.white)).setOrigin(0.5).setScrollFactor(0).setDepth(26);
    const bg = this.add.rectangle(240, 44, Math.max(160, tx.width + 24), 18, hex(CTS.navy), 0.95)
      .setStrokeStyle(1, hex(CTS.orange)).setScrollFactor(0).setDepth(25);
    this.tweens.add({ targets: [bg, tx], alpha: 0, delay: 2600, duration: 400, onComplete: () => { bg.destroy(); tx.destroy(); } });
  }

  private fireNail() {
    if (this.nailsLeft <= 0 || this.fireCd > 0) return;
    this.fireCd = 0.22;
    this.nailsLeft--;
    const dir = this.hero.flipX ? -1 : 1;
    const n = this.nails.create(this.hero.x + dir * 9, this.hero.y + 1, "nail") as ArcadeImage;
    n.setFlipX(dir < 0).setDepth(6);
    (n.body as Body).setAllowGravity(false);
    n.setVelocityX(dir * 290);
    this.time.delayedCall(700, () => n.active && n.destroy());
    sfx.move();
    if (this.nailsLeft === 0) this.toast("OUT OF NAILS", CTS.gray, this.hero.x, this.hero.y - 18, 900);
  }

  private updatePowerUps(dt: number) {
    this.fireCd = Math.max(0, this.fireCd - dt);
    const hadRush = this.rush > 0;
    this.rush = Math.max(0, this.rush - dt);
    this.springT = Math.max(0, this.springT - dt);
    if (hadRush && this.rush === 0) this.invuln = Math.max(this.invuln, 0.8);

    const h = this.hero;
    const glow = this.rush > 0 || this.helmet;
    this.aura.setVisible(glow && h.visible && h.alpha > 0.5);
    if (glow) {
      const color = this.rush > 0 ? Phaser.Display.Color.HSVToRGB((this.time.now / 600) % 1, 0.7, 1).color : 0xffc531;
      this.aura.setTexture(h.texture.key).setPosition(h.x, h.y).setFlipX(h.flipX).setScale(1.25)
        .setTintFill(color).setAlpha(this.rush > 0 ? 0.65 : 0.4);
    }
    this.gun.setVisible(this.nailsLeft > 0 && h.alpha > 0.5);
    if (this.nailsLeft > 0) this.gun.setPosition(h.x + (h.flipX ? -5 : 5), h.y + 2).setFlipX(h.flipX);
    this.coil.setVisible(this.springT > 0 && h.alpha > 0.5);
    if (this.springT > 0) this.coil.setPosition(h.x, h.y + 9);

    const parts: string[] = [];
    if (this.helmet) parts.push("HARD HAT");
    if (this.nailsLeft > 0) parts.push(`NAILS ${this.nailsLeft}  (X)`);
    if (this.rush > 0) parts.push(`COFFEE ${Math.ceil(this.rush)}s`);
    if (this.springT > 0) parts.push(`SPRING BOOTS ${Math.ceil(this.springT)}s`);
    this.status.setText(parts.join("   ·   "));
  }

  private toast(text: string, color: string, x: number, y: number, ms: number) {
    const t = this.add.text(x, y, text, { ...FONT, color, stroke: CTS.navy, strokeThickness: 3 }).setOrigin(0.5).setDepth(15);
    this.tweens.add({ targets: t, y: y - 12, alpha: 0, delay: ms * 0.6, duration: ms * 0.4, onComplete: () => t.destroy() });
  }

  private finish(flag: Phaser.GameObjects.Image) {
    if (this.finishing || this.bossGate) return;
    this.finishing = true;
    stopMusic();
    sfx.flag();
    const body = this.hero.body as Body;
    body.setAllowGravity(false);
    this.hero.setVelocity(0, 0).setTexture("hero-3").anims.stop();
    const groundY = cy(GROUND_ROW - 1);
    this.tweens.add({ targets: flag, y: groundY - 4, duration: 900 });
    this.tweens.add({
      targets: this.hero, y: groundY, duration: 900,
      onComplete: () => {
        body.setAllowGravity(true);
        this.hero.play("hero-walk").setFlipX(false).setVelocityX(70);
        const t = this.add.text(240, 100, "STAGE BUILT!", { fontFamily: STENCIL, fontSize: "40px", color: CTS.orange, stroke: CTS.navy, strokeThickness: 6 })
          .setOrigin(0.5).setScrollFactor(0).setDepth(30).setScale(0.3);
        this.tweens.add({ targets: t, scale: 1, duration: 300, ease: "Back.Out" });
        this.time.delayedCall(1600, () => {
          this.cameras.main.fadeOut(250, 13, 29, 44);
          // The certification's final castle ends in the exam instead of a stage quiz.
          const next = this.stage.taskId === EXAM_STAGE_ID ? "Exam" : "Quiz";
          this.time.delayedCall(260, () => this.scene.start(next, { stage: this.stage, collected: this.collected }));
        });
      },
    });
  }
}
