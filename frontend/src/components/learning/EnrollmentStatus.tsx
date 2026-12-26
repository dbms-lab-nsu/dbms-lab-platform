"use client";

import { useContent } from "@/components/courses/useContent";
import { loadLearningNavigation, statusLabel } from "./navigation";

export default function EnrollmentStatus({ courseId }: { courseId: string }) {
  const { state } = useContent(courseId, loadLearningNavigation);
  if (state.kind === "loading") return <p role="status">Проверяем статус обучения…</p>;
  if (state.kind === "error") return <p>Статус прохождения: недоступен</p>;
  return <p>Статус прохождения: {statusLabel(state.data.progress.status)}</p>;
}
