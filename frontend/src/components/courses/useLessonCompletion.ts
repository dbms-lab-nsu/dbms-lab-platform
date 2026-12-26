"use client";

import { useEffect, useState } from "react";
import { api, type ApiError, type LessonProgressStatus } from "@/lib/api";
import { readToken } from "@/lib/auth-storage";

type ProgressView =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; statuses: Record<string, LessonProgressStatus> };

type ScopedProgress = { scope: string; value: ProgressView };

export function useLessonCompletion(
  courseId: string,
  scope: string,
  enrolled: boolean,
  onSaved: () => void,
) {
  const [snapshot, setSnapshot] = useState<ScopedProgress>({
    scope: "",
    value: { kind: "loading" },
  });
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<{ lessonId: string; message: string } | null>(null);

  const state: ProgressView = snapshot.scope === scope
    ? snapshot.value
    : { kind: "loading" };

  useEffect(() => {
    if (!enrolled) return;

    const controller = new AbortController();
    async function loadStatuses() {
      setSnapshot({ scope, value: { kind: "loading" } });
      try {
        const token = readToken();
        if (!token) throw { kind: "http", status: 401 } as ApiError;
        const items = await api.getCourseLessonProgress(courseId, token, controller.signal);
        if (controller.signal.aborted) return;
        const statuses: Record<string, LessonProgressStatus> = {};
        for (const item of items) statuses[item.lessonId] = item.status;
        setSnapshot({ scope, value: { kind: "ready", statuses } });
      } catch {
        if (!controller.signal.aborted) setSnapshot({ scope, value: { kind: "error" } });
      }
    }

    void loadStatuses();
    return () => controller.abort();
  }, [courseId, scope, enrolled, retryAttempt]);

  const isCompleted = (id: string) =>
    state.kind === "ready" && state.statuses[id] === "Completed";

  async function complete(lessonId: string) {
    if (!enrolled || state.kind !== "ready" || isCompleted(lessonId) || savingId !== null) return;
    const token = readToken();
    if (!token) {
      setSaveError({ lessonId, message: "Сессия истекла. Войдите снова." });
      return;
    }

    setSavingId(lessonId);
    setSaveError(null);
    try {
      const saved = await api.updateLessonProgress(lessonId, "Completed", token);
      setSnapshot(previous => {
        if (previous.scope !== scope || previous.value.kind !== "ready") return previous;
        return {
          scope,
          value: {
            kind: "ready",
            statuses: { ...previous.value.statuses, [lessonId]: saved.status },
          },
        };
      });
      onSaved();
    } catch {
      setSaveError({ lessonId, message: "Не удалось сохранить статус урока. Попробуйте ещё раз." });
    } finally {
      setSavingId(null);
    }
  }

  return {
    state,
    savingId,
    saveError,
    isCompleted,
    complete,
    retry: () => setRetryAttempt((attempt) => attempt + 1),
  };
}
