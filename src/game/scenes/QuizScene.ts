// End-of-stage quiz, framed as a submittal review: the result comes back stamped like a shop drawing.
import Phaser from "phaser";
import type { Stage } from "../../../shared/types";
import { CTS, drawBlueprint, hex } from "../art/textures";
import { playMusic } from "../audio/music";
import { audio, sfx } from "../audio/sfx";
import { FONT, STENCIL, body, setupCamera, state, title, truncate } from "../state";

interface Question { q: string; options: string[] }

const STAMPS = {
  approved: { text: "APPROVED", color: "#2ECC71" },
  noted: { text: "APPROVED AS NOTED", color: CTS.orange },
  revise: { text: "REVISE & RESUBMIT", color: "#E74C3C" },
};

export class QuizScene extends Phaser.Scene {
  private stage!: Stage;
  private collected = 0;
  private questions: Question[] = [];
  private answers: number[] = [];
  private qi = 0;
  private choice = 0;
  private optionTexts: Phaser.GameObjects.Text[] = [];
  private optionBoxes: Phaser.GameObjects.Rectangle[] = [];
  private layer!: Phaser.GameObjects.Container;
  private busy = false;

  constructor() {
    super("Quiz");
  }

  async create(data: { stage: Stage; collected: number }) {
    this.stage = data.stage;
    this.collected = data.collected;
    this.answers = [];
    this.qi = 0;
    this.busy = false;
    setupCamera(this);
    this.cameras.main.setBackgroundColor(CTS.navy);
    this.cameras.main.fadeIn(250, 13, 29, 44);
    drawBlueprint(this.add.graphics(), 480, 270);
    this.layer = this.add.container(0, 0);
    playMusic("map");

    const kb = this.input.keyboard!;
    kb.on("keydown", () => audio());
    kb.on("keydown-UP", () => this.moveChoice(-1));
    kb.on("keydown-W", () => this.moveChoice(-1));
    kb.on("keydown-DOWN", () => this.moveChoice(1));
    kb.on("keydown-S", () => this.moveChoice(1));
    kb.on("keydown-ENTER", () => this.confirm());
    kb.on("keydown-SPACE", () => this.confirm());

    const loading = this.add.text(240, 130, "PULLING THE SUBMITTAL...", FONT).setOrigin(0.5);
    try {
      this.questions = (await state.backend.quiz(this.stage.taskId)).questions;
    } catch {
      this.questions = [];
    }
    if (!this.sys.game?.renderer) return;
    loading.destroy();
    if (this.questions.length) this.renderQuestion();
    else void this.submit();
  }

  private header(sub: string) {
    this.layer.add(this.add.rectangle(0, 0, 480, 34, hex(CTS.navy), 0.95).setOrigin(0));
    this.layer.add(this.add.rectangle(0, 34, 480, 2, hex(CTS.orange)).setOrigin(0));
    this.layer.add(this.add.text(12, 4, sub, title(22, CTS.orange)));
    this.layer.add(this.add.text(468, 8, truncate(this.stage.name, 48), body(9, CTS.gray)).setOrigin(1, 0));
  }

  private renderQuestion() {
    this.layer.removeAll(true);
    const q = this.questions[this.qi];
    this.choice = 0;
    this.header(`SUBMITTAL REVIEW  ${this.qi + 1}/${this.questions.length}`);
    this.layer.add(this.add.text(20, 48, q.q, { ...body(13), wordWrap: { width: 440 }, lineSpacing: 3 }));
    this.optionBoxes = [];
    this.optionTexts = q.options.map((opt, i) => {
      const y = 112 + i * 34;
      const box = this.add.rectangle(20, y - 6, 440, 28, hex(CTS.navy2), 1).setOrigin(0).setStrokeStyle(1, hex(CTS.navy3));
      box.setInteractive({ useHandCursor: true })
        .on("pointerover", () => { this.choice = i; this.paintOptions(); })
        .on("pointerdown", () => { this.choice = i; this.confirm(); });
      const t = this.add.text(32, y - 2, `${"ABCD"[i]}    ${opt}`, { ...body(11), wordWrap: { width: 416 }, lineSpacing: 1 });
      this.layer.add([box, t]);
      this.optionBoxes.push(box);
      return t;
    });
    this.layer.add(this.add.text(240, 258, "ARROWS CHOOSE   ·   ENTER SUBMIT", body(9, CTS.gray)).setOrigin(0.5, 0));
    this.paintOptions();
  }

  private paintOptions() {
    this.optionTexts.forEach((t, i) => {
      const on = i === this.choice;
      t.setColor(on ? CTS.navy : CTS.white);
      this.optionBoxes[i].setFillStyle(hex(on ? CTS.orange : CTS.navy2)).setStrokeStyle(1, hex(on ? CTS.orangeLight : CTS.navy3));
    });
  }

  private moveChoice(d: number) {
    if (!this.optionTexts.length || this.busy) return;
    this.choice = (this.choice + d + this.optionTexts.length) % this.optionTexts.length;
    sfx.move();
    this.paintOptions();
  }

  private confirm() {
    if (this.busy || this.qi >= this.questions.length) return;
    this.answers.push(this.choice);
    sfx.select();
    this.qi++;
    if (this.qi < this.questions.length) this.renderQuestion();
    else void this.submit();
  }

  private async submit() {
    this.busy = true;
    this.layer.removeAll(true);
    this.optionTexts = [];
    const loading = this.add.text(240, 130, "SUBMITTING...", FONT).setOrigin(0.5);
    try {
      const r = await state.backend.complete(this.stage.taskId, this.collected, this.answers);
      loading.destroy();
      this.showResult(r.coins, r.quizCorrect, r.quizTotal, r.correctAnswers);
    } catch (err) {
      loading.setText(`ERROR: ${(err as Error).message}\n\nENTER to go back to the map`).setAlign("center").setWordWrapWidth(440);
      this.input.keyboard!.once("keydown-ENTER", () => this.backToMap());
    }
  }

  private showResult(coins: number, correct: number, total: number, correctAnswers: number[]) {
    const stamp = !total || correct === total ? STAMPS.approved : correct > 0 ? STAMPS.noted : STAMPS.revise;
    (stamp === STAMPS.approved ? sfx.correct : stamp === STAMPS.noted ? sfx.coin : sfx.wrong)();

    this.header(this.stage.isCastle ? "BOSS DOWN" : "STAGE BUILT");
    this.add.image(28, 56, "coin-0").setScale(1.6);
    this.add.text(42, 47, `${coins}`, title(26, CTS.orange));
    this.add.text(42, 72, "BOLTS EARNED", body(8, CTS.gray));
    if (total) this.add.text(150, 52, `QUIZ ${correct}/${total} CORRECT`, title(20));

    this.questions.forEach((q, i) => {
      const ok = this.answers[i] === correctAnswers[i];
      const y = 100 + i * 34;
      this.add.text(20, y, ok ? "OK" : "X", { ...FONT, color: ok ? "#2ECC71" : "#E74C3C" });
      this.add.text(44, y - 1, truncate(q.q, 56), body(10));
      if (!ok) this.add.text(44, y + 12, `Correct: ${truncate(q.options[correctAnswers[i]] ?? "", 56)}`, body(10, CTS.orangeLight));
    });

    // The stamp slams down.
    const s = this.add.container(370, 150).setAngle(-12).setScale(3).setAlpha(0);
    const sw = Math.max(120, stamp.text.length * 9);
    const frame = this.add.rectangle(0, 0, sw, 46).setStrokeStyle(3, hex(stamp.color));
    const txt = this.add.text(0, -5, stamp.text, { fontFamily: STENCIL, fontSize: "20px", color: stamp.color }).setOrigin(0.5);
    const cts = this.add.text(0, 14, "CTS · NO BULL, JUST BUILD", body(7, stamp.color)).setOrigin(0.5);
    s.add([frame, txt, cts]);
    this.tweens.add({
      targets: s, scale: 1, alpha: 0.95, delay: 300, duration: 220, ease: "Quad.In",
      onComplete: () => { this.cameras.main.shake(120, 0.008); sfx.bump(); },
    });

    this.add.text(240, 252, "ENTER  BACK TO THE MAP", FONT).setOrigin(0.5);
    this.time.delayedCall(500, () => {
      this.busy = false;
      this.input.keyboard!.once("keydown-ENTER", () => this.backToMap());
      this.input.once("pointerdown", () => this.backToMap());
    });
  }

  private backToMap() {
    // After a boss, show the job site so the player sees the next world open up.
    this.scene.start("Boot", { focusTaskId: this.stage.taskId, site: this.stage.isCastle });
  }
}
