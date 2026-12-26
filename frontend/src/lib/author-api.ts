import { request, type ApiError } from "@/lib/api";

export interface AuthorCourse {
  id: string;
  authorId: string;
  title: string;
  description: string;
  status: "Draft" | "Published" | "Archived";
}
export interface SectionResult {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
}
export interface EditorLesson {
  id: string;
  title: string;
  content: string;
  sortOrder: number;
  isPublished: boolean;
}
export interface AuthorTestAnswerInput { text: string; isCorrect: boolean; }
export interface AuthorTestQuestionInput { text: string; answerOptions: AuthorTestAnswerInput[]; }
export interface AuthorTestInput {
  title: string;
  description: string;
  lessonId: string | null;
  questions: AuthorTestQuestionInput[];
}
export interface AuthorTest {
  id: string;
  topicId: string;
  lessonId: string | null;
  title: string;
  description: string;
  sortOrder: number;
  questions: Array<{
    id: string;
    text: string;
    sortOrder: number;
    answerOptions: Array<{ id: string; text: string; isCorrect: boolean; sortOrder: number }>;
  }>;
}
export interface EditorTopic {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
  lessons: EditorLesson[];
}
export interface EditorModule {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
  topics: EditorTopic[];
}
export interface EditorOutline {
  id: string;
  title: string;
  description: string;
  status: AuthorCourse["status"];
  modules: EditorModule[];
}

type Section = { title: string; description: string };
type Lesson = { title: string; content: string };
const json = (body: object) => JSON.stringify(body);
const write = <T>(path: string, method: "POST" | "PUT" | "PATCH" | "DELETE", token: string, body?: object) =>
  request<T>(path, { method, token, ...(body ? { body: json(body) } : {}) });

export function authorError(err: unknown): string {
  if (!err || typeof err !== "object") return "Не удалось выполнить операцию";
  const e = err as ApiError | Error;
  if ("kind" in e) return e.kind === "network" ? "Сервер недоступен" : e.message;
  return e instanceof Error ? e.message : "Не удалось выполнить операцию";
}

export const authorApi = {
  courses: (token: string) => request<AuthorCourse[]>("/api/author/courses", { token }),
  outline: (id: string, token: string) => request<EditorOutline>(`/api/author/courses/${id}/editor`, { token }),
  createCourse: (body: Section, token: string) => write<AuthorCourse>("/api/courses", "POST", token, body),
  updateCourse: (id: string, body: Section, token: string) => write<AuthorCourse>(`/api/courses/${id}`, "PATCH", token, body),
  publish: (id: string, token: string) => write<AuthorCourse>(`/api/courses/${id}/publish`, "POST", token),
  archive: (id: string, token: string) => write<AuthorCourse>(`/api/courses/${id}/archive`, "POST", token),
  addModule: (id: string, body: Section, token: string) => write<SectionResult>(`/api/author/courses/${id}/modules`, "POST", token, body),
  editModule: (id: string, body: Section, token: string) => write<SectionResult>(`/api/author/modules/${id}`, "PUT", token, body),
  deleteModule: (id: string, token: string) => write<void>(`/api/author/modules/${id}`, "DELETE", token),
  addTopic: (id: string, body: Section, token: string) => write<SectionResult>(`/api/author/modules/${id}/topics`, "POST", token, body),
  editTopic: (id: string, body: Section, token: string) => write<SectionResult>(`/api/author/topics/${id}`, "PUT", token, body),
  deleteTopic: (id: string, token: string) => write<void>(`/api/author/topics/${id}`, "DELETE", token),
  addLesson: (id: string, body: Lesson, token: string) => write<EditorLesson>(`/api/author/topics/${id}/lessons`, "POST", token, body),
  editLesson: (id: string, body: Lesson, token: string) => write<EditorLesson>(`/api/author/lessons/${id}`, "PUT", token, body),
  deleteLesson: (id: string, token: string) => write<void>(`/api/author/lessons/${id}`, "DELETE", token),
  topicTests: (id: string, token: string) => request<AuthorTest[]>(`/api/author/topics/${id}/tests`, { token }),
  createTest: (id: string, body: AuthorTestInput, token: string) => write<AuthorTest>(`/api/author/topics/${id}/tests`, "POST", token, body),
  updateTest: (id: string, body: AuthorTestInput, token: string) => write<AuthorTest>(`/api/author/tests/${id}`, "PUT", token, body),
  deleteTest: (id: string, token: string) => write<void>(`/api/author/tests/${id}`, "DELETE", token),
};
