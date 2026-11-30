// Where the game gets its data: the signed-in player's onboarding (candidate or CTS staff).
import type { ExamResult, ExamStart, Stage, WorldView } from "../../shared/types";
import { certApi, type CompleteResult } from "../api";

export interface GameBackend {
  world(): Promise<WorldView>;
  checkins(set: Record<string, boolean>): Promise<WorldView>;
  quiz(taskId: string): Promise<{ questions: { q: string; options: string[] }[] }>;
  complete(taskId: string, collected: number, answers: number[]): Promise<CompleteResult>;
  /** Opens the module reading; resolves true when the player confirms they read it. */
  study(stage: Stage): Promise<boolean>;
  startExam(): Promise<ExamStart>;
  submitExam(attemptId: string, answers: number[]): Promise<ExamResult>;
  /** Opens the certificate PDF in a new tab. */
  openCertificate(): void;
  save(): Promise<WorldView>;
  /** Starts one world over, or everything when no world is given. */
  reset(world?: number): Promise<WorldView>;
  buyGear(item: string): Promise<WorldView>;
  wearGear(item: string): Promise<WorldView>;
}

export function certBackend(hooks: { study: (stage: Stage) => Promise<boolean>; onCertified?: () => void }): GameBackend {
  return {
    world: certApi.world,
    checkins: certApi.checkins,
    quiz: certApi.quiz,
    complete: certApi.complete,
    study: hooks.study,
    startExam: certApi.startExam,
    submitExam: async (attemptId, answers) => {
      const r = await certApi.submitExam(attemptId, answers);
      if (r.passed) hooks.onCertified?.();
      return r;
    },
    openCertificate: () => window.open("/api/cert/certificate.pdf", "_blank", "noopener"),
    save: certApi.save,
    reset: certApi.reset,
    buyGear: certApi.buyGear,
    wearGear: certApi.wearGear,
  };
}
