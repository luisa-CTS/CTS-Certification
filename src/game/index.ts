import Phaser from "phaser";
import { stopMusic } from "./audio/music";
import type { GameBackend } from "./backend";
import { BootScene } from "./scenes/BootScene";
import { CheckInScene } from "./scenes/CheckInScene";
import { ExamScene } from "./scenes/ExamScene";
import { QuizScene } from "./scenes/QuizScene";
import { ShopScene } from "./scenes/ShopScene";
import { SiteMapScene } from "./scenes/SiteMapScene";
import { StageScene } from "./scenes/StageScene";
import { TitleScene } from "./scenes/TitleScene";
import { WorldMapScene } from "./scenes/WorldMapScene";
import { SCALE, VIEW_H, VIEW_W, state } from "./state";

export { certBackend, type GameBackend } from "./backend";

export function startGame(parent: HTMLElement, backend: GameBackend): () => void {
  state.backend = backend;
  state.worldIdx = 0;
  state.sel = [0, 0, 0, 0];
  state.view = null;
  state.placed = false;
  state.titled = false;
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: VIEW_W * SCALE,
    height: VIEW_H * SCALE,
    // Pixel-art textures stay nearest-neighbour (antialias: false), while vector shapes drawn with Graphics
    // (the job-site map, effects) get smooth edges from the WebGL context's multisampling (antialiasGL).
    pixelArt: false,
    antialias: false,
    antialiasGL: true,
    roundPixels: true,
    backgroundColor: "#0D1D2C",
    physics: { default: "arcade", arcade: { gravity: { x: 0, y: 900 }, debug: false } },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [BootScene, TitleScene, SiteMapScene, WorldMapScene, StageScene, QuizScene, CheckInScene, ExamScene, ShopScene],
  });
  state.game = game;
  if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game;
  return () => {
    if (state.game === game) state.game = null;
    stopMusic();
    game.destroy(true);
  };
}
