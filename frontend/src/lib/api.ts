import type { Lesson } from "./content";

const API_PREFIX = "";

export type ApiError =
  | { kind: "network" } | { kind: "http"; status: number; message: string; fieldErrors?: string[] };

export interface RegisterPayload {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: string;
  expiresAtUtc: string;
}

export interface UserResponse {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
}

export interface CourseDto {
  id: string;
  title: string;
  description: string;
  type: string;
  requiresAuthentication: boolean;
}

export interface CourseCatalogDto {
  items: CourseDto[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface LessonSummaryDto {
  id: string;
  title: string;
  sortOrder: number;
  type: string;
  requiresAuthentication: boolean;
  isAccessible: boolean;
}

export interface TopicDto {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
  items: LessonSummaryDto[];
  type: string;
  requiresAuthentication: boolean;
}

export interface ModuleDto {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
  topics: TopicDto[];
  type: string;
  requiresAuthentication: boolean;
}

export interface CourseStructureDto {
  id: string;
  title: string;
  description: string;
  modules: ModuleDto[];
  type: string;
  requiresAuthentication: boolean;
}

export type LessonProgressStatus = "NotStarted" | "InProgress" | "Completed";

export interface EnrollmentResponse {
  courseId: string;
  enrolledAt: string;
}

export interface EnrollmentListResponse {
  courseId: string;
  courseTitle: string;
  enrolledAt: string;
}

export interface CourseProgressDto {
  courseId: string;
  completedLessons: number;
  totalLessons: number;
  progressPercent: number;
}

export interface LessonProgressResponse {
  lessonId: string;
  status: LessonProgressStatus;
  updatedAt: string;
}

type UnauthorizedHandler = () => void;

let onUnauthorized: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  onUnauthorized = handler;
}

async function parseError(res: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    const text = await res.text();
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }

  const b = (body ?? {}) as Record<string, unknown>;
  let message = `Ошибка сервера (${res.status})`;
  if (typeof b.message === "string") message = b.message;
  else if (typeof b.error === "string") message = b.error;
  else if (typeof b.title === "string") message = b.title;

  let fieldErrors: string[] | undefined;
  if (Array.isArray(b.errors)) {
    fieldErrors = b.errors.filter((e): e is string => typeof e === "string");
  }

  return { kind: "http", status: res.status, message, fieldErrors };
}

export async function request<T>(
  path: string,
  init: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const { token, headers, ...rest } = init;
  const finalHeaders = new Headers(headers);
  finalHeaders.set("Content-Type", "application/json");
  if (token) finalHeaders.set("Authorization", `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(`${API_PREFIX}${path}`, {
      ...rest,
      headers: finalHeaders,
      cache: "no-store",
    });
  } catch {
    const networkError: ApiError = { kind: "network" };
    throw networkError;
  }

  if (res.status === 401) {
    onUnauthorized?.();
  }

  if (!res.ok) {
    throw await parseError(res);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  register: (body: RegisterPayload) =>
    request<{ id: string; message: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string }) =>
    request<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  me: (token: string) => request<UserResponse>("/api/auth/me", { token }),
  getCourses: (page: number, pageSize: number) =>
    request<CourseCatalogDto>(`/api/courses?page=${page}&pageSize=${pageSize}`),
  getCourse: (id: string, token?: string | null) =>
    request<CourseDto>(`/api/courses/${id}`, {
      token,
    }),
  getCourseStructure: (
    id: string,
    token?: string | null,
    signal?: AbortSignal,
  ) =>
    request<CourseStructureDto>(`/api/courses/${encodeURIComponent(id)}/structure`, {
      token,
      signal,
    }),
  enrollInCourse: (courseId: string, token: string) =>
    request<EnrollmentResponse>(`/api/me/enrollments/${courseId}`, {
      method: "PUT",
      token,
    }),
  getMyEnrollments: (token: string) =>
    request<EnrollmentListResponse[]>("/api/me/enrollments", { token }),
  getCourseProgress: (courseId: string, token: string) =>
    request<CourseProgressDto>(`/api/me/courses/${courseId}/progress`, { token }),
  updateLessonProgress: (
    lessonId: string,
    status: LessonProgressStatus,
    token: string,
  ) =>
    request<LessonProgressResponse>(`/api/me/lessons/${lessonId}/progress`, {
      method: "PUT",
      token,
      body: JSON.stringify({ status }),
    }),

  lesson: (id: string, token: string, signal: AbortSignal) =>
    request<Lesson>(`/api/lessons/${encodeURIComponent(id)}`, { token, signal }),

  getCourseLessonProgress: (id: string, token: string, signal: AbortSignal) =>
    request<Pick<LessonProgressResponse, "lessonId" | "status">[]>(
      `/api/me/courses/${encodeURIComponent(id)}/lessons/progress`, { token, signal },
    ),
};
