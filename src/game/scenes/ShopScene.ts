// The gear shop: spend bolts on hard hats, vests, boots and extras. Looks only, never gameplay.
// ←/→ change slot, ↑/↓ pick an item (the preview tries it on), ENTER buys or wears it, ESC back to the job site.
import Phaser from "phaser";
import { GEAR, GEAR_SLOTS, type GearItem, type GearSlot } from "../../../shared/gear";
import { CTS, drawBlueprint, hex, makeHero } from "../art/textures";
import { audio, sfx } from "../audio/sfx";
import { body, setupCamera, state, title } from "../state";
import { button, flash, modal } from "../ui";

export class ShopScene extends Phaser.Scene {
  private slot = 0;
  private row = 0;
  private busy = false;
  private preview!: Phaser.GameObjects.Image;
  private list!: Phaser.GameObjects.Container;
  private tabs!: Phaser.GameObjects.Container;
  private info!: Phaser.GameObjects.Container;

  constructor() {
    super("Shop");
  }

  create() {
    setupCamera(this);
    this.busy = false;
    modal.open = false;
    const view = state.view!;
    this.cameras.main.setBackgroundColor(CTS.navy);
    this.cameras.main.fadeIn(200, 13, 29, 44);
    drawBlueprint(this.add.graphics(), 480, 270);

    // Top bar.
    this.add.rectangle(0, 0, 480, 30, hex(CTS.navy), 0.97).setOrigin(0);
    this.add.rectangle(0, 30, 480, 2, hex(CTS.orange)).setOrigin(0);
    this.add.text(12, 3, "GEAR SHOP", title(20, CTS.orange));
    this.add.text(12, 20, "Spend your bolts on looks. Gear never changes the game, only how you show up on site.", body(7, CTS.gray));
    this.add.image(400, 12, "coin-0");
    this.add.text(410, 4, `${view.locker.bolts}`, title(18, CTS.orange));
    this.add.text(474, 20, "bolts to spend", body(7, CTS.gray)).setOrigin(1, 0);

    // Fitting room: the hero, big, on a pallet.
    const g = this.add.graphics();
    g.fillStyle(0x050c13, 0.85).fillRoundedRect(10, 40, 150, 186, 4);
    g.lineStyle(1, hex(CTS.navy3), 1).strokeRoundedRect(10, 40, 150, 186, 4);
    g.fillStyle(0x8a5a2b, 1).fillRect(40, 178, 90, 6);
    g.fillStyle(0x5c3a1a, 1).fillRect(44, 184, 8, 5).fillRect(81, 184, 8, 5).fillRect(118, 184, 8, 5);
    this.preview = this.add.image(85, 120, "hero-0").setScale(7);
    this.info = this.add.container(0, 0);
    this.tabs = this.add.container(0, 0);
    this.list = this.add.container(0, 0);

    // Start on what the player wears in the first slot.
    this.row = Math.max(0, this.items().findIndex((i) => i.id === view.locker.wearing[this.slotId()]));
    this.render();

    this.add.text(170, 256, "←/→ SLOT   ↑/↓ ITEM   ENTER BUY OR WEAR   ESC BACK TO THE JOB SITE", body(8, CTS.gray));
    button(this, 10, 236, "BACK TO THE JOB SITE", { onClick: () => this.leave() });

    const kb = this.input.keyboard!;
    const on = (k: string, fn: () => void) => kb.on(`keydown-${k}`, () => !this.busy && !modal.open && fn());
    kb.on("keydown", () => audio());
    on("LEFT", () => this.moveSlot(-1));
    on("A", () => this.moveSlot(-1));
    on("RIGHT", () => this.moveSlot(1));
    on("D", () => this.moveSlot(1));
    on("UP", () => this.moveRow(-1));
    on("W", () => this.moveRow(-1));
    on("DOWN", () => this.moveRow(1));
    on("S", () => this.moveRow(1));
    on("ENTER", () => void this.act());
    on("SPACE", () => void this.act());
    on("ESC", () => this.leave());
  }

  private slotId(): GearSlot {
    return GEAR_SLOTS[this.slot].slot;
  }

  private items(): GearItem[] {
    return GEAR.filter((g) => g.slot === this.slotId());
  }

  private selected(): GearItem {
    return this.items()[this.row];
  }

  private owns(item: GearItem) {
    return item.price === 0 || state.view!.locker.owned.includes(item.id);
  }

  private render() {
    const view = state.view!;
    const locker = view.locker;

    // Try the selected item on.
    const trying = { ...locker.wearing, [this.slotId()]: this.selected().id };
    const earned = new Set(view.powerUps.filter((p) => p.earned).map((p) => p.icon));
    makeHero(this, earned, trying, "preview");
    this.preview.setTexture("preview-0");

    this.tabs.removeAll(true);
    GEAR_SLOTS.forEach((s, i) => {
      const x = 172 + i * 76;
      const on = i === this.slot;
      const bg = this.add.rectangle(x, 40, 72, 16, on ? hex(CTS.orange) : hex(CTS.navy2), 1).setOrigin(0).setStrokeStyle(1, hex(CTS.gray), on ? 0 : 0.5)
        .setInteractive({ useHandCursor: true }).on("pointerdown", () => { if (!this.busy) this.pickSlot(i); });
      this.tabs.add([bg, this.add.text(x + 36, 48, s.name, title(11, on ? CTS.navy : CTS.white)).setOrigin(0.5)]);
    });

    this.list.removeAll(true);
    this.items().forEach((item, i) => {
      const y = 62 + i * 24;
      const on = i === this.row;
      const wearing = locker.wearing[item.slot] === item.id;
      const owned = this.owns(item);
      const bg = this.add.rectangle(172, y, 300, 21, on ? hex(CTS.navy3) : 0x050c13, on ? 1 : 0.8).setOrigin(0)
        .setStrokeStyle(1, on ? hex(CTS.orange) : hex(CTS.navy3), 1)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", () => {
          if (this.busy) return;
          if (this.row === i) void this.act();
          else { this.row = i; sfx.move(); this.render(); }
        });
      const swatch = this.add.graphics();
      const colors = Object.values(item.colors);
      colors.slice(0, 3).forEach((c, k) => swatch.fillStyle(hex(c), 1).fillRect(180 + k * 7, y + 6, 6, 9));
      if (!colors.length) swatch.lineStyle(1, hex(CTS.gray), 0.8).strokeRect(180, y + 6, 6, 9);
      const name = this.add.text(206, y + 4, item.name, body(10, CTS.white));
      const status = wearing ? "WEARING" : owned ? "OWNED" : `${item.price}`;
      const color = wearing ? "#2ECC71" : owned ? CTS.gray : locker.bolts >= item.price ? CTS.orange : "#7D8790";
      const right = this.add.text(462, y + 3, status, title(13, color)).setOrigin(1, 0);
      this.list.add([bg, swatch, name, right]);
      if (!owned) this.list.add(this.add.image(462 - right.width - 8, y + 10, "coin-0").setScale(0.8));
    });

    this.info.removeAll(true);
    const it = this.selected();
    const owned = this.owns(it);
    const wearing = locker.wearing[it.slot] === it.id;
    this.info.add(this.add.text(85, 196, it.name.toUpperCase(), title(12, CTS.white)).setOrigin(0.5));
    let line: string;
    let color = CTS.gray;
    if (wearing) { line = "YOU'RE WEARING IT"; color = "#2ECC71"; }
    else if (owned) line = "ENTER TO WEAR IT";
    else if (locker.bolts >= it.price) { line = `ENTER TO BUY · ${it.price} BOLTS`; color = CTS.orange; }
    else { line = `${it.price - locker.bolts} MORE BOLTS NEEDED`; color = "#FF9C8A"; }
    this.info.add(this.add.text(85, 210, line, body(8, color)).setOrigin(0.5));
  }

  private pickSlot(i: number) {
    this.slot = i;
    const worn = state.view!.locker.wearing[this.slotId()];
    this.row = Math.max(0, this.items().findIndex((x) => x.id === worn));
    sfx.move();
    this.render();
  }

  private moveSlot(dir: number) {
    this.pickSlot((this.slot + dir + GEAR_SLOTS.length) % GEAR_SLOTS.length);
  }

  private moveRow(dir: number) {
    const n = this.items().length;
    this.row = (this.row + dir + n) % n;
    sfx.move();
    this.render();
  }

  private async act() {
    const it = this.selected();
    const locker = state.view!.locker;
    if (locker.wearing[it.slot] === it.id) return sfx.denied();
    const owned = this.owns(it);
    if (!owned && locker.bolts < it.price) {
      sfx.denied();
      flash(this, `${it.price - locker.bolts} MORE BOLTS NEEDED`, "#FF9C8A");
      return;
    }
    this.busy = true;
    try {
      const view = owned ? await state.backend.wearGear(it.id) : await state.backend.buyGear(it.id);
      if (!this.sys.game?.renderer || this.game !== state.game) return;
      state.view = view;
      sfx.powerup();
      // Redraw the hero everywhere in the new gear.
      this.scene.start("Boot", { shop: true, view });
    } catch (e) {
      this.busy = false;
      sfx.denied();
      flash(this, (e as Error).message.toUpperCase(), "#FF9C8A");
    }
  }

  private leave() {
    sfx.select();
    this.cameras.main.fadeOut(180, 13, 29, 44);
    this.time.delayedCall(190, () => this.scene.start("SiteMap", { worldIdx: state.worldIdx }));
  }
}
