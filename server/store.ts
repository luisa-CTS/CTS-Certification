// Quiz storage (stage quizzes and the exam-only bank). Player data lives in server/cert/store.ts.
import type { Quiz } from "../shared/types";
import { dataFile, readJson as read, writeJson as write } from "./json";

const QUIZZES = dataFile("quizzes.json");

export class StoreError extends Error {}

export function getQuizzes(): Record<string, Quiz> {
  return read<Record<string, Quiz>>(QUIZZES, {});
}

export function saveQuiz(quiz: Quiz) {
  const all = getQuizzes();
  all[quiz.key] = quiz;
  write(QUIZZES, all);
}

export function approvedQuizKeys(): Set<string> {
  return new Set(Object.values(getQuizzes()).filter((q) => q.status === "approved").map((q) => q.key));
}
