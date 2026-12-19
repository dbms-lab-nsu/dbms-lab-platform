"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { readToken } from "@/lib/auth-storage";
import { useContent } from "./useContent";
import styles from "./content.module.css";

async function loadProgress(id: string, token: string, signal: AbortSignal) {
  try {
    return await api.getCourseLessonProgress(id, token, signal);
  } catch (error) {
    if (
      typeof error === "object" && error !== null &&
      "kind" in error && error.kind === "http" &&
      "status" in error && error.status === 403
    ) {
      return null;
    }
    throw error;
  }
}

export default function LessonProgress({ courseId, lessonId }: {
  courseId: string;
  lessonId: string;
}) {
  const { state, retry } = useContent(courseId, loadProgress);
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState("");

  async function completeLesson() {
    const token = readToken();
    if (!token) {
      setError("Сессия истекла. Войдите снова.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await api.updateLessonProgress(lessonId, "Completed", token);
      setCompleted(true);
    } catch {
      setError("Не удалось сохранить прогресс. Попробуйте ещё раз.");
    } finally {
      setSaving(false);
    }
  }

  if (state.kind === "loading") {
    return <p role="status">Загрузка прогресса…</p>;
  }
  if (state.kind === "error") {
    return (
      <div className={styles.progress}>
        <p role="alert">Не удалось загрузить прогресс.</p>
        <button type="button" onClick={retry}>Повторить</button>
      </div>
    );
  }
  if (state.data === null) {
    return (
      <div className={styles.progress}>
        <Link href={`/courses/${courseId}`}>Запишитесь на курс для сохранения прогресса</Link>
      </div>
    );
  }

  const lesson = state.data.find((item) => item.lessonId === lessonId);
  if (!lesson) return null;

  return (
    <div className={styles.progress}>
      {completed || lesson.status === "Completed" ? (
        <p role="status">Урок завершён</p>
      ) : (
        <button type="button" disabled={saving} onClick={completeLesson}>
          {saving ? "Сохранение…" : "Завершить урок"}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
