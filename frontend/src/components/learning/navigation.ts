import { request } from "@/lib/api";

export type LearningStatus = "NotStarted" | "InProgress" | "Completed";
export type ItemType = "lesson" | "test";

export interface ProgressSummary {
  completed: number;
  total: number;
  percent: number;
  status: LearningStatus;
}
export interface NavigationItem {
  id: string;
  title: string;
  type: ItemType;
  sortOrder: number;
  status: LearningStatus;
  lastActivityUtc: string | null;
}
export interface NavigationTopic {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
  progress: ProgressSummary;
  items: NavigationItem[];
}
export interface NavigationModule {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
  progress: ProgressSummary;
  topics: NavigationTopic[];
}
export interface NavigationCourse {
  id: string;
  title: string;
  description: string;
  progress: ProgressSummary;
  continueItem: NavigationItem | null;
  modules: NavigationModule[];
}

export function loadLearningNavigation(courseId: string, token: string, signal: AbortSignal) {
  return request<NavigationCourse>(
    `/api/me/courses/${encodeURIComponent(courseId)}/navigation`,
    { token, signal },
  );
}

export function itemHref(item: NavigationItem, courseId: string) {
  return item.type === "test"
    ? `/tests/${item.id}?courseId=${encodeURIComponent(courseId)}`
    : `/lessons/${item.id}`;
}

export function statusLabel(status: LearningStatus) {
  switch (status) {
    case "Completed": return "Завершено";
    case "InProgress": return "В процессе";
    default: return "Доступно";
  }
}
