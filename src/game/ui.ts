// Small in-canvas UI shared by the map scenes: buttons, a confirm box and a status toast.
import Phaser from "phaser";
import { CTS, hex } from "./art/textures";
import { sfx } from "./audio/sfx";
import { body, title } from "./state";

/** While a modal is up, the scene's own keys must do nothing. */
export const modal = { open: false };

export function button(
  scene: Phaser.Scene, x: number, y: number, label: string,
  opts: { w?: number; h?: number; onClick: () => void; tone?: "orange" | "ghost" | "danger"; depth?: number },
) {
  const w = opts.w ?? Math.max(36, label.length * 5 + 12);
  const h = opts.h ?? 13;
  const tone = opts.tone ?? "ghost";
  const fill = tone === "orange" ? hex(CTS.orange) : tone === "danger" ? 0x8a1f12 : hex(CTS.navy2);
  const line = tone === "ghost" ? hex(CTS.gray) : tone === "danger" ? 0xff6b5b : hex(CTS.orangeLight);
  const bg = scene.add.rectangle(0, 0, w, h, fill, 1).setStrokeStyle(1, line, 0.9);
  const tx = scene.add.text(0, 0.5, label, title(10, CTS.white)).setOrigin(0.5);
  const c = scene.add.container(x + w / 2, y + h / 2, [bg, tx]).setScrollFactor(0).setDepth(opts.depth ?? 12).setSize(w, h);
  c.setInteractive({ useHandCursor: true })
    .on("pointerover", () => bg.setFillStyle(fill, 0.75))
    .on("pointerout", () => bg.setFillStyle(fill, 1))
    .on("pointerdown", () => { if (!modal.open || (opts.depth ?? 12) >= 40) opts.onClick(); });
  return c;
}

/**
 * A yes/no box. ENTER / Y confirms, ESC / N cancels. `onConfirm` may be async: the box shows "WORKING…"
 * until it settles, then closes (or shows the error).
 */
export function confirmBox(scene: Phaser.Scene, opts: {
  heading: string; lines: string[]; confirm: string; danger?: boolean; onConfirm: () => Promise<void> | void;
}) {
  if (modal.open) return;
  modal.open = true;
  sfx.select();
  const parts: Phaser.GameObjects.GameObject[] = [];
  const add = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T, depth = 41) => {
    o.setScrollFactor(0).setDepth(depth);
    parts.push(o);
    return o;
  };
  // Sized to the text: heading, the lines, then the buttons.
  const accent = opts.danger ? 0xff6b5b : hex(CTS.orange);
  add(scene.add.rectangle(0, 0, 480, 270, 0x000000, 0.55).setOrigin(0).setInteractive(), 40);
  const box = add(scene.add.rectangle(75, 0, 330, 10, hex(CTS.navy), 1).setOrigin(0).setStrokeStyle(2, accent));
  const stripe = add(scene.add.rectangle(75, 0, 6, 10, accent).setOrigin(0));
  const head = add(scene.add.text(88, 0, opts.heading, title(20, CTS.white)), 42);
  const text = add(scene.add.text(88, 0, opts.lines.join("\n"), { ...body(9, "#C9D3DC"), wordWrap: { width: 300 }, lineSpacing: 2 }), 42);
  const h = 10 + head.height + 4 + text.height + 10 + 13 + 12;
  const top = Math.round(135 - h / 2);
  box.setY(top).setSize(330, h);
  stripe.setY(top).setSize(6, h);
  head.setY(top + 8);
  text.setY(top + 10 + head.height + 4);
  const btnY = top + h - 13 - 12;
  let busy = false;
  const close = () => {
    parts.forEach((p) => p.destroy());
    kb?.off("keydown", onKey);
    // Let the key that closed the box finish before the scene's own handlers listen again.
    scene.time.delayedCall(60, () => { modal.open = false; });
  };
  const ok = async () => {
    if (busy) return;
    busy = true;
    text.setText("WORKING…");
    try {
      await opts.onConfirm();
      close();
    } catch (e) {
      busy = false;
      sfx.denied();
      text.setText((e as Error).message || "Something went wrong. Try again.");
    }
  };
  const cancel = () => { if (!busy) { sfx.move(); close(); } };
  add(button(scene, 88, btnY, opts.confirm, { tone: opts.danger ? "danger" : "orange", depth: 42, onClick: () => void ok() }) as never, 42);
  add(button(scene, 88 + Math.max(36, opts.confirm.length * 5 + 12) + 8, btnY, "CANCEL", { depth: 42, onClick: cancel }) as never, 42);
  const kb = scene.input.keyboard;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key.toLowerCase() === "y") void ok();
    else if (e.key === "Escape" || e.key.toLowerCase() === "n") cancel();
  };
  kb?.on("keydown", onKey);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { kb?.off("keydown", onKey); modal.open = false; });
}

/** A short message under the top bar ("GAME SAVED"). */
export function flash(scene: Phaser.Scene, text: string, color = CTS.orangeLight) {
  const t = scene.add.text(240, 40, text, { ...title(14, color), stroke: CTS.navy, strokeThickness: 4 })
    .setOrigin(0.5).setScrollFactor(0).setDepth(30).setAlpha(0);
  scene.tweens.add({ targets: t, alpha: 1, y: 44, duration: 180 });
  scene.tweens.add({ targets: t, alpha: 0, delay: 1600, duration: 400, onComplete: () => t.destroy() });
}

export const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
