// Generates draft quizzes from ClickUp task descriptions with Claude. Drafts stay "pending"
// until the manager approves them in the review screen.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { config, quizKey } from "./mapping";
import { getQuizzes, saveQuiz } from "./store";
import type { Quiz, TemplateTask } from "../shared/types";
import { cert, examKey } from "./cert/content";

const QuizSchema = z.object({
  questions: z
    .array(
      z.object({
        q: z.string(),
        options: z.array(z.string()),
        answer: z.number().int(),
      }),
    ),
});

const MIN_DESCRIPTION_CHARS = 80;

const SYSTEM = `You write short onboarding quizzes for new BIM modelers at CTS, an MEP/plumbing \
fabrication modeling company. You receive one onboarding task (title + description). Write 2 or 3 \
multiple-choice questions that check the new hire actually absorbed the task's content. Each question \
has exactly 4 options and one correct answer; "answer" is the 0-based index of the correct option. \
Only ask about facts stated in the description. Keep the questions and options short and in English, \
like the task content.`;

const EXAM_SYSTEM = `You write final-exam questions for the public CTS Certification, taken by BIM modelers who \
want to join CTS, an MEP/plumbing fabrication modeling company. You receive one training module (title + \
description). Write {count} multiple-choice questions that test understanding of the module, not trivia. Make them \
a bit harder than a recap quiz: prefer "which is correct / what should you do" over "what is the name of". Each \
question has exactly 4 plausible options and one correct answer; "answer" is the 0-based index of the correct \
option. Vary which position holds the correct answer. Only ask about facts stated in the description. Keep the \
questions and options short and in English, and never mention internal links or file names.`;

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

interface QuizOptions {
  /** "exam" writes the exam-only bank under key exam:<task>. */
  kind?: "stage" | "exam";
  count?: number;
}

export async function generateQuiz(task: TemplateTask, opts: QuizOptions = {}): Promise<Quiz> {
  const exam = opts.kind === "exam";
  const count = opts.count ?? 3;
  const key = exam ? examKey(task.name) : quizKey(task.name);
  const base = { key, taskName: exam ? `[EXAM] ${task.name}` : task.name, generatedAt: Date.now() };

  // The cleaned markdown is what players read (reviewer-only sections already removed), so quizzes ask about that.
  const text = task.markdown?.trim() ? task.markdown : task.description;
  if (text.length < MIN_DESCRIPTION_CHARS) {
    const quiz: Quiz = { ...base, status: "no_content", questions: [] };
    saveQuiz(quiz);
    return quiz;
  }

  const response = await getClient().messages.parse({
    model: config.quizModel,
    max_tokens: 16000,
    output_config: { effort: "low", format: zodOutputFormat(QuizSchema) },
    system: exam ? EXAM_SYSTEM.replace("{count}", String(count)) : SYSTEM,
    messages: [
      {
        role: "user",
        content: `<task_title>${task.name}</task_title>\n<task_description>\n${text.slice(0, 20000)}\n</task_description>`,
      },
    ],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error(`Quiz generation failed for "${task.name}" (stop_reason=${response.stop_reason})`);
  }

  const questions = response.parsed_output.questions
    .filter((q) => q.options.length === 4 && q.answer >= 0 && q.answer < 4)
    .slice(0, exam ? count : 3);
  const quiz: Quiz = { ...base, status: "pending", questions };
  saveQuiz(quiz);
  return quiz;
}

/** Drafts the exam-only bank for every certification module that doesn't have one yet. */
export async function generateMissingExamBank(modules: TemplateTask[]) {
  const existing = getQuizzes();
  const targets = modules.filter((t) => !existing[examKey(t.name)]);
  const results = { generated: 0, noContent: 0, failed: [] as string[] };
  for (const t of targets) {
    try {
      const quiz = await generateQuiz(t, { kind: "exam", count: cert.exam.examQuestionsPerModule });
      if (quiz.status === "no_content") results.noContent++;
      else results.generated++;
    } catch (err) {
      results.failed.push(`${t.name}: ${(err as Error).message}`);
    }
  }
  return results;
}

/** Generates drafts for every top-level task that doesn't have a quiz yet. */
export async function generateMissing(tasks: TemplateTask[]) {
  const existing = getQuizzes();
  const targets = tasks.filter((t) => !t.parentId && !existing[quizKey(t.name)]);
  const results = { generated: 0, noContent: 0, failed: [] as string[] };
  for (const t of targets) {
    try {
      const quiz = await generateQuiz(t);
      if (quiz.status === "no_content") results.noContent++;
      else results.generated++;
    } catch (err) {
      results.failed.push(`${t.name}: ${(err as Error).message}`);
    }
  }
  return results;
}
