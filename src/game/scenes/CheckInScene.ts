// Study screen: a module's summary, with ENTER opening the full reading (a page overlay). Confirming the reading
// opens the module's stage. Boss and exam stages show what it takes to open them instead.
import Phaser from "phaser";
import { EXAM_STAGE_ID, type Stage } from "../../../shared/types";
import { CTS, drawBlueprint, hex } from "../art/textures";
import { audio, sfx } from "../audio/sfx";
import { BOSSES, body, setupCamera, state, title, truncate } from "../state";

export class CheckInScene extends Phaser.Scene {
  private stage!: Stage;
  private label = "";
  private busy = false;

  constructor() {
    super("CheckIn");
  }

  create(data: { stage: Stage; label: string }) {
    this.stage = data.stage;
    this.label = data.label;
    this.busy = false;
    setupCamera(this);

    const s = this.stage;
    const view = state.view!;
    const world = view.worlds.find((w) => w.id === s.world)!;
    const isExam = s.taskId === EXAM_STAGE_ID;
    const isBoss = s.isCastle && !isExam;

    this.cameras.main.setBackgroundColor(CTS.navy);
    this.cameras.main.fadeIn(200, 13, 29, 44);
    drawBlueprint(this.add.graphics(), 480, 270);
    this.add.rectangle(0, 0, 480, 34, hex(CTS.navy), 0.95).setOrigin(0);
    this.add.rectangle(0, 34, 480, 2, hex(CTS.orange)).setOrigin(0);
    const head = isExam ? "FINAL EXAM" : isBoss ? "BOSS" : "STUDY";
    this.add.text(12, 4, `${head}  ${this.label}`, title(22, CTS.orange));
    this.add.text(468, 8, s.isCastle ? "BOSS STAGE" : s.unlocked ? "STUDIED" : "", body(9, CTS.gray)).setOrigin(1, 0);
    this.add.text(14, 42, truncate(s.name.toUpperCase(), 52), title(16));
    this.add.rectangle(10, 62, 460, 110, 0x050c13, 0.7).setOrigin(0).setStrokeStyle(1, hex(CTS.navy3));
    this.add.text(16, 66, truncate((s.description || "This module is a short one: read the title, then go build it.").replace(/\s+\n/g, "\n"), 700), {
      ...body(10, "#C9D3DC"), wordWrap: { width: 448 }, lineSpacing: 1, maxLines: 8,
    });

    const prevBoss = BOSSES[s.world - 1]?.name ?? "the previous boss";
    let line: string;
    let hint = "ENTER  OPEN THE FULL MODULE   ·   ESC  BACK TO THE MAP";
    if (s.isCastle) {
      hint = "ESC  BACK TO THE MAP";
      const built = `${world.modulesBuilt}/${world.modulesTotal}`;
      if (world.locked) line = `LOCKED. BEAT ${prevBoss} TO OPEN THIS WORLD.`;
      else if (s.cleared) line = isExam ? "PASSED. YOUR CERTIFICATE IS READY." : "BEATEN. THE NEXT WORLD IS OPEN.";
      else if (!s.unlocked) line = `LOCKED. BUILD EVERY STAGE OF THIS WORLD FIRST (${built}).`;
      else line = isExam ? "OPEN. BEAT THE BIG BULL, THEN TAKE THE EXAM." : "OPEN. ENTER ON THE MAP TO FIGHT.";
    } else if (world.locked) {
      line = `YOU CAN STUDY THIS NOW. TO PLAY IT, BEAT ${prevBoss} FIRST.`;
    } else {
      line = s.unlocked
        ? s.cleared ? "STUDIED AND BUILT. ENTER TO READ IT AGAIN." : "STUDIED. THE STAGE IS OPEN: GO BUILD IT."
        : "READ THE MODULE, CONFIRM, AND ITS STAGE OPENS.";
      if (s.blocks.length) line += `  ${s.blocks.length} TOPICS`;
    }
    this.add.text(14, 182, line, { ...body(12, CTS.orangeLight), wordWrap: { width: 450 } });
    const msg = this.add.text(240, 236, "", body(9, "#FF8A7A")).setOrigin(0.5);
    this.add.text(14, 252, hint, body(9, CTS.gray));

    const kb = this.input.keyboard!;
    kb.on("keydown", () => audio());
    kb.on("keydown-ESC", () => !this.busy && this.back());
    if (!s.isCastle) {
      kb.on("keydown-ENTER", () => void this.study(msg));
      this.input.on("pointerdown", () => void this.study(msg));
    }
  }

  private async study(msg: Phaser.GameObjects.Text) {
    if (this.busy) return;
    this.busy = true;
    sfx.select();
    // The reading opens as a page overlay; keep the game from reacting to keys typed there.
    const kb = this.input.keyboard!;
    kb.enabled = false;
    kb.disableGlobalCapture();
    let read = false;
    try {
      read = await state.backend.study(this.stage);
    } finally {
      if (this.sys.game?.renderer) {
        kb.enabled = true;
        kb.enableGlobalCapture();
        kb.resetKeys();
      }
    }
    if (!this.sys.game?.renderer) return;
    if (!read) {
      this.busy = false;
      return;
    }
    if (this.stage.unlocked) return this.back();
    try {
      const set = Object.fromEntries([this.stage.taskId, ...this.stage.blocks.map((b) => b.taskId)].map((id) => [id, true]));
      state.view = await state.backend.checkins(set);
      sfx.unlock();
      this.scene.start("Boot", { focusTaskId: this.stage.taskId });
    } catch (err) {
      this.busy = false;
      sfx.wrong();
      msg.setText(`ERROR: ${(err as Error).message}`);
    }
  }

  private back() {
    this.scene.start("WorldMap", { focusTaskId: this.stage.taskId });
  }
}
