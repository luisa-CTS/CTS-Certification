import type {
  CandidateMe, Deliverable, ExamResult, ExamStart, LibraryEntry, LibraryEntrySummary, Me, ModuleContent, PersonView,
  Quiz, TalentView, VerifyResult, WorldView,
} from "../shared/types";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((body as { error?: string }).error ?? `HTTP ${res.status}`, res.status);
  return body as T;
}

export interface CompleteResult {
  coins: number;
  quizCorrect: number;
  quizTotal: number;
  correctAnswers: number[];
}

export interface AuthConfig {
  googleClientId: string;
  devLogin: boolean;
  domain: string;
  /** Free demo hosting: data resets on restart. */
  demo?: boolean;
}

export const api = {
  authConfig: () => req<AuthConfig>("/api/auth/config"),
  googleLogin: (credential: string) =>
    req<{ ok: true }>("/api/auth/google", { method: "POST", body: JSON.stringify({ credential }) }),
  devLogin: (email: string) =>
    req<{ ok: true }>("/api/auth/dev", { method: "POST", body: JSON.stringify({ email }) }),
  logout: () => req<{ ok: true }>("/api/auth/logout", { method: "POST" }),
  me: () => req<Me>("/api/me"),

  quizzes: () => req<Quiz[]>("/api/quizzes"),
  generateQuizzes: () =>
    req<{ generated: number; noContent: number; failed: string[] }>("/api/quizzes/generate", { method: "POST" }),
  updateQuiz: (key: string, patch: Partial<Quiz>) =>
    req<Quiz>(`/api/quizzes/${encodeURIComponent(key)}`, { method: "PUT", body: JSON.stringify(patch) }),
  generateExamBank: () =>
    req<{ generated: number; noContent: number; failed: string[] }>("/api/quizzes/generate-exam", { method: "POST" }),

  talent: () => req<TalentView>("/api/talent"),
  person: (id: string) => req<PersonView>(`/api/talent/${encodeURIComponent(id)}`),
  resetExam: (id: string) => req<{ ok: true }>(`/api/talent/${encodeURIComponent(id)}/reset-exam`, { method: "POST" }),
  resetPin: (id: string) => req<{ pin: string }>(`/api/talent/${encodeURIComponent(id)}/reset-pin`, { method: "POST" }),
  removeCandidate: (id: string) => req<{ ok: true }>(`/api/talent/${encodeURIComponent(id)}`, { method: "DELETE" }),
};

export interface CertInfo {
  title: string;
  /** Where candidates write with questions or data requests (config/certification.json). */
  contactEmail: string | null;
  exam: { questions: number; passPct: number; maxAttempts: number; cooldownHours: number };
  modules: number;
  worlds: { id: number; name: string; modules: string[] }[];
}

export interface Registration {
  name: string;
  email: string;
  phone: string;
  country: string;
  linkedin: string;
  pin: string;
  consent: boolean;
  website: string;
}

/** Public certification API (candidate session cookie, separate from the staff one). */
export const certApi = {
  info: () => req<CertInfo>("/api/cert/info"),
  me: () => req<CandidateMe>("/api/cert/me"),
  register: (r: Registration) => req<CandidateMe>("/api/cert/register", { method: "POST", body: JSON.stringify(r) }),
  login: (email: string, pin: string) =>
    req<CandidateMe>("/api/cert/login", { method: "POST", body: JSON.stringify({ email, pin }) }),
  logout: () => req<{ ok: true }>("/api/cert/logout", { method: "POST" }),
  uploadCv: (file: File) =>
    req<CandidateMe>("/api/cert/cv", { method: "POST", body: file, headers: { "Content-Type": "application/pdf" } }),
  verify: (id: string) => req<VerifyResult>(`/api/cert/verify/${encodeURIComponent(id)}`),
  module: (taskId: string) => req<ModuleContent>(`/api/cert/module/${encodeURIComponent(taskId)}`),

  world: () => req<WorldView>("/api/cert/world"),
  checkins: (set: Record<string, boolean>) =>
    req<WorldView>("/api/cert/checkins", { method: "POST", body: JSON.stringify({ set }) }),
  quiz: (taskId: string) => req<{ questions: { q: string; options: string[] }[] }>(`/api/cert/stage/${encodeURIComponent(taskId)}/quiz`),
  complete: (taskId: string, collected: number, answers: number[]) =>
    req<CompleteResult>(`/api/cert/stage/${encodeURIComponent(taskId)}/complete`, {
      method: "POST",
      body: JSON.stringify({ collected, answers }),
    }),
  handInText: (taskId: string, text: string) =>
    req<Deliverable>(`/api/cert/deliverable/${encodeURIComponent(taskId)}`, { method: "POST", body: JSON.stringify({ text }) }),
  handInFile: (taskId: string, file: File, text = "") =>
    req<Deliverable>(
      `/api/cert/deliverable/${encodeURIComponent(taskId)}/file?name=${encodeURIComponent(file.name)}&text=${encodeURIComponent(text)}`,
      { method: "POST", body: file, headers: { "Content-Type": file.type || "application/octet-stream" } },
    ),
  save: () => req<WorldView>("/api/cert/save", { method: "POST" }),
  /** world: start that world over; omitted: start everything over. */
  reset: (world?: number) => req<WorldView>("/api/cert/reset", { method: "POST", body: JSON.stringify({ world: world ?? null }) }),
  buyGear: (item: string) => req<WorldView>("/api/cert/gear/buy", { method: "POST", body: JSON.stringify({ item }) }),
  wearGear: (item: string) => req<WorldView>("/api/cert/gear/wear", { method: "POST", body: JSON.stringify({ item }) }),
  library: () => req<LibraryEntrySummary[]>("/api/cert/library"),
  libraryPage: (slug: string) => req<LibraryEntry>(`/api/cert/library/${encodeURIComponent(slug)}`),
  startExam: () => req<ExamStart>("/api/cert/exam/start", { method: "POST" }),
  submitExam: (attemptId: string, answers: number[]) =>
    req<ExamResult>("/api/cert/exam/submit", { method: "POST", body: JSON.stringify({ attemptId, answers }) }),
};
