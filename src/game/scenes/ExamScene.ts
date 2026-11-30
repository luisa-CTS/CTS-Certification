// The CTS Certification final exam: after the last castle's boss, the candidate answers the exam questions.
// Scoring, attempts and the certificate all happen on the server; the client never sees the answers.
import Phaser from "phaser";
import type { ExamResult, ExamStatus, Stage } from "../../../shared/types";
import { CTS, drawBlueprint, hex } from "../art/textures";
import { playMusic } from "../audio/music";
import { audio, sfx } from "../audio/sfx";
import { FONT, STENCIL, body, setupCamera, state, title, truncate } from "../state";

interface Question { q: string; options: string[] }

export class ExamScene extends Phaser.Scene {
  private stage!: Stage;
  private attemptId = "";
  private questions: Question[] = [];
  private answers: number[] = [];
  private qi = 0;
  private choice = 0;
  private phase: "loading" | "question" | "confirm" | "submitting" | "done" = "loading";
  private layer!: Phaser.GameObjects.Container;
  private optionTexts: Phaser.GameObjects.Text[] = [];
  private optionBoxes: Phaser.GameObjects.Rectangle[] = [];

  constructor() {
    super("Exam");
  }

  async create(data: { stage: Stage }) {
    this.stage = data.stage;
    this.answers = [];
    this.qi = 0;
    this.phase = "loading";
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
    kb.on("keydown-BACKSPACE", () => this.previous());
    kb.on("keydown-LEFT", () => this.previous());
    kb.on("keydown-C", () => this.phase === "done" && state.view?.exam?.certificateId && state.backend.openCertificate?.());
    kb.on("keydown-ESC", () => (this.phase === "done" || this.phase === "loading") && this.backToMap());

    const loading = this.add.text(240, 130, "PULLING THE EXAM PACKAGE...", FONT).setOrigin(0.5);
    try {
      const r = await state.backend.startExam!();
      if (!this.sys.game?.renderer) return;
      loading.destroy();
      if (r.attempt) {
        this.attemptId = r.attempt.id;
        this.questions = r.attempt.questions;
        this.phase = "question";
        this.renderQuestion();
      } else {
        this.showStatus(r.status, r.reason ?? "");
      }
    } catch (err) {
      if (!this.sys.game?.renderer) return;
      loading.setText(`ERROR: ${(err as Error).message}\n\nENTER to go back to the map`).setAlign("center").setWordWrapWidth(440);
      this.phase = "done";
      this.input.keyboard!.once("keydown-ENTER", () => this.backToMap());
    }
  }

  private header(sub: string) {
    this.layer.add(this.add.rectangle(0, 0, 480, 34, hex(CTS.navy), 0.95).setOrigin(0));
    this.layer.add(this.add.rectangle(0, 34, 480, 2, hex(CTS.orange)).setOrigin(0));
    this.layer.add(this.add.text(12, 4, sub, title(22, CTS.orange)));
    this.layer.add(this.add.text(468, 8, "CTS CERTIFICATION", body(9, CTS.gray)).setOrigin(1, 0));
  }

  private renderQuestion() {
    this.layer.removeAll(true);
    const q = this.questions[this.qi];
    this.choice = this.answers[this.qi] ?? 0;
    this.header(`FINAL EXAM  ${this.qi + 1}/${this.questions.length}`);
    // Progress bar under the header.
    this.layer.add(this.add.rectangle(0, 36, 480, 3, hex(CTS.navy3)).setOrigin(0));
    this.layer.add(this.add.rectangle(0, 36, Math.round((480 * this.qi) / this.questions.length), 3, hex(CTS.orangeLight)).setOrigin(0));
    this.layer.add(this.add.text(20, 46, q.q, { ...body(13), wordWrap: { width: 440 }, lineSpacing: 3 }));
    this.optionBoxes = [];
    this.optionTexts = q.options.map((opt, i) => {
      const y = 108 + i * 34;
      const box = this.add.rectangle(20, y - 6, 440, 30, hex(CTS.navy2), 1).setOrigin(0).setStrokeStyle(1, hex(CTS.navy3));
      box.setInteractive({ useHandCursor: true })
        .on("pointerover", () => { this.choice = i; this.paintOptions(); })
        .on("pointerdown", () => { this.choice = i; this.confirm(); });
      const t = this.add.text(32, y - 2, `${"ABCDEF"[i]}    ${opt}`, { ...body(11), wordWrap: { width: 416 }, lineSpacing: 1 });
      this.layer.add([box, t]);
      this.optionBoxes.push(box);
      return t;
    });
    const back = this.qi > 0 ? "   ·   BACKSPACE PREVIOUS" : "";
    this.layer.add(this.add.text(240, 258, `ARROWS CHOOSE   ·   ENTER ANSWER${back}`, body(9, CTS.gray)).setOrigin(0.5, 0));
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
    if (this.phase !== "question" || !this.optionTexts.length) return;
    this.choice = (this.choice + d + this.optionTexts.length) % this.optionTexts.length;
    sfx.move();
    this.paintOptions();
  }

  private previous() {
    if (this.phase === "confirm") {
      this.phase = "question";
      this.qi = this.questions.length - 1;
      return this.renderQuestion();
    }
    if (this.phase !== "question" || this.qi === 0) return;
    sfx.move();
    this.qi--;
    this.renderQuestion();
  }

  private confirm() {
    if (this.phase === "confirm") return void this.submit();
    if (this.phase !== "question") return;
    this.answers[this.qi] = this.choice;
    sfx.select();
    this.qi++;
    if (this.qi < this.questions.length) return this.renderQuestion();
    this.phase = "confirm";
    this.layer.removeAll(true);
    this.optionTexts = [];
    this.header("READY TO SUBMIT?");
    this.layer.add(this.add.text(240, 110, `${this.questions.length} OF ${this.questions.length} ANSWERED`, title(26)).setOrigin(0.5));
    this.layer.add(this.add.text(240, 146, "Once submitted, this attempt counts.", body(12, CTS.orangeLight)).setOrigin(0.5));
    this.layer.add(this.add.text(240, 232, "ENTER  SUBMIT THE EXAM      ·      BACKSPACE  REVIEW ANSWERS", body(10, CTS.gray)).setOrigin(0.5));
  }

  private async submit() {
    this.phase = "submitting";
    this.layer.removeAll(true);
    const loading = this.add.text(240, 130, "SENDING TO THE ENGINEER OF RECORD...", FONT).setOrigin(0.5);
    try {
      const r = await state.backend.submitExam!(this.attemptId, this.answers);
      if (!this.sys.game?.renderer) return;
      loading.destroy();
      if (state.view) state.view.exam = r.status;
      this.showResult(r);
    } catch (err) {
      if (!this.sys.game?.renderer) return;
      loading.setText(`ERROR: ${(err as Error).message}\n\nENTER to go back to the map`).setAlign("center").setWordWrapWidth(440);
      this.phase = "done";
      this.input.keyboard!.once("keydown-ENTER", () => this.backToMap());
    }
  }

  private showResult(r: ExamResult) {
    this.phase = "done";
    this.header(r.passed ? "CERTIFIED" : "NOT THIS TIME");
    (r.passed ? sfx.correct : sfx.wrong)();
    this.add.text(30, 52, `${r.pct}%`, title(64, r.passed ? "#2ECC71" : CTS.orange));
    this.add.text(30, 118, `${r.correct}/${r.total} correct   ·   pass mark ${r.status.passPct}%`, body(12));

    const lines: string[] = [];
    if (r.passed) {
      lines.push(`CERTIFICATE ${r.certificateId}`, "", "C  DOWNLOAD YOUR CERTIFICATE (PDF)", "YOU ARE NOW IN THE CTS TALENT POOL.");
    } else {
      const left = r.status.maxAttempts - r.status.attemptsUsed;
      lines.push(left > 0 ? `${left} ATTEMPT${left === 1 ? "" : "S"} LEFT` : "NO ATTEMPTS LEFT. CONTACT CTS FOR ANOTHER TRY.");
      if (left > 0 && r.status.nextAttemptAt) lines.push(`NEXT ATTEMPT OPENS ${fmt(r.status.nextAttemptAt)}`);
      lines.push("", "REVIEW THE MODULES ON THE MAP, THEN COME BACK.");
    }
    this.add.text(30, 140, lines.join("\n"), { ...body(11, CTS.orangeLight), lineSpacing: 3, wordWrap: { width: 290 } });
    this.stamp(r.passed ? "CERTIFIED" : "REVISE & RESUBMIT", r.passed ? "#2ECC71" : "#E74C3C");
    this.footer(r.passed);
  }

  /** No attempt handed out: already passed, still locked, cooling down or out of attempts. */
  private showStatus(s: ExamStatus, reason: string) {
    this.phase = "done";
    this.header(s.passed ? "CERTIFIED" : "FINAL EXAM");
    if (s.passed) {
      this.add.text(30, 60, `BEST SCORE ${s.bestPct ?? "--"}%`, title(32, "#2ECC71"));
      this.add.text(30, 104, `CERTIFICATE ${s.certificateId}\n\nC  DOWNLOAD YOUR CERTIFICATE (PDF)`, { ...body(11, CTS.orangeLight), lineSpacing: 3 });
      this.stamp("CERTIFIED", "#2ECC71");
    } else {
      // Cooldown in the candidate's own time zone; other reasons come from the server as they are.
      const why = s.nextAttemptAt && s.unlocked && s.attemptsUsed < s.maxAttempts
        ? `NEXT ATTEMPT OPENS ${fmt(s.nextAttemptAt)}. REVIEW THE MODULES IN THE MEANTIME.`
        : reason.toUpperCase();
      this.add.text(30, 60, truncate(why, 200), { ...body(13), wordWrap: { width: 420 }, lineSpacing: 4 });
      this.add.text(30, 130, `Attempts ${s.attemptsUsed}/${s.maxAttempts}   ·   best ${s.bestPct ?? "--"}%   ·   pass mark ${s.passPct}%`, body(10, CTS.gray));
      sfx.denied();
    }
    this.footer(s.passed);
  }

  private stamp(text: string, color: string) {
    const s = this.add.container(380, 196).setAngle(-10).setScale(3).setAlpha(0);
    const sw = Math.max(120, text.length * 9);
    s.add([
      this.add.rectangle(0, 0, sw, 46).setStrokeStyle(3, hex(color)),
      this.add.text(0, -5, text, { fontFamily: STENCIL, fontSize: "20px", color }).setOrigin(0.5),
      this.add.text(0, 14, "CTS · NO BULL, JUST BUILD", body(7, color)).setOrigin(0.5),
    ]);
    this.tweens.add({
      targets: s, scale: 1, alpha: 0.95, delay: 300, duration: 220, ease: "Quad.In",
      onComplete: () => { this.cameras.main.shake(120, 0.008); sfx.bump(); },
    });
  }

  private footer(certified: boolean) {
    this.add.text(240, 252, certified ? "C  CERTIFICATE      ENTER  BACK TO THE MAP" : "ENTER  BACK TO THE MAP", FONT).setOrigin(0.5);
    this.time.delayedCall(500, () => {
      this.input.keyboard!.once("keydown-ENTER", () => this.backToMap());
    });
  }

  private backToMap() {
    this.scene.start("Boot", { focusTaskId: this.stage.taskId });
  }
}

const fmt = (ms: number) =>
  new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).toUpperCase();
