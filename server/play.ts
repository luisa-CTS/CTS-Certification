// Stage quiz + stage completion, shared by the crew game and the certification game.
import { stageReward } from "./mapping";
import { getQuizzes } from "./store";
import type { StageResult, World } from "../shared/types";

const findStage = (worlds: World[], taskId: string) => worlds.flatMap((w) => w.stages).find((s) => s.taskId === taskId);

/** Approved quiz questions for a stage, without the answers. */
export function stageQuiz(worlds: World[], taskId: string) {
  const stage = findStage(worlds, taskId);
  const quiz = stage?.quizKey ? getQuizzes()[stage.quizKey] : undefined;
  if (!quiz || quiz.status !== "approved") return { questions: [] };
  return { questions: quiz.questions.map(({ q, options }) => ({ q, options })) };
}

export class PlayError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Scores a finished stage on the server (so the client can't inflate it) and saves the best run. */
export function completeStage(
  worlds: World[],
  taskId: string,
  body: { collected?: number; answers?: number[] },
  save: (taskId: string, result: StageResult) => StageResult,
  lockedMessage: string,
) {
  const stage = findStage(worlds, taskId);
  if (!stage) throw new PlayError("Stage not found.", 404);
  if (worlds.find((w) => w.stages.includes(stage))?.locked) {
    throw new PlayError("Beat the previous world's boss to play this world.", 403);
  }
  if (!stage.unlocked) throw new PlayError(stage.isCastle ? "Build every stage of this world first." : lockedMessage, 403);
  const answers = Array.isArray(body.answers) ? body.answers : [];
  const quiz = stage.quizKey ? getQuizzes()[stage.quizKey] : undefined;
  const questions = quiz?.status === "approved" ? quiz.questions : [];
  const quizCorrect = questions.filter((q, i) => answers[i] === q.answer).length;
  const coins = stageReward(stage, Number(body.collected) || 0, quizCorrect);
  const saved = save(stage.taskId, { coins, quizCorrect, quizTotal: questions.length, at: Date.now() });
  return {
    coins: saved.coins,
    quizCorrect,
    quizTotal: questions.length,
    correctAnswers: questions.map((q) => q.answer),
  };
}
