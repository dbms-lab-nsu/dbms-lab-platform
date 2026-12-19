"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Container from "@/components/ui/Container";
import { useAuth } from "@/context/AuthContext";
import { readToken } from "@/lib/auth-storage";
import { api, type ApiError, type LessonDto } from "@/lib/api";
import styles from "./page.module.css";

type AdjacentLesson = { id: string; title: string };
type LessonNavigation = {
  courseTitle: string;
  previous: AdjacentLesson | null;
  next: AdjacentLesson | null;
};

function errorMessage(error: unknown): string {
  const err = error as ApiError;
  if (err.kind === "network") return "Не удалось подключиться к серверу.";
  if (err.status === 401) return "Для просмотра урока необходимо войти в аккаунт.";
  if (err.status === 403) return "У вас нет доступа к этому уроку.";
  if (err.status === 404) return "Урок не найден.";
  return err.message || "Не удалось загрузить урок.";
}

type AuthStatus = "loading" | "guest" | "authenticated" | "error";

/** Remount the reader when the lesson or auth state changes to avoid stale content. */
export default function LessonPage() {
  const lessonId = useParams().id as string;
  const { status } = useAuth();
  return <LessonViewer key={`${lessonId}:${status}`} lessonId={lessonId} status={status} />;
}

/** The API sends lesson content as plain text, never as trusted HTML. */
function LessonViewer({ lessonId, status }: { lessonId: string; status: AuthStatus }) {
  const [lesson, setLesson] = useState<LessonDto | null>(null);
  const [navigation, setNavigation] = useState<LessonNavigation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "loading") return;

    let cancelled = false;

    const token = status === "authenticated" || status === "error"
      ? readToken()
      : null;
    if (!token) return;
    const accessToken = token;

    async function load() {
      try {
        const data = await api.getLesson(lessonId, accessToken);
        if (cancelled) return;
        setLesson(data);

        // Navigation is optional: don't hide a readable lesson if its outline fails.
        try {
          const structure = await api.getCourseStructure(data.courseId, accessToken);
          if (cancelled) return;
          const lessons = structure.modules.flatMap(module =>
            module.topics.flatMap(topic =>
              topic.items.filter(item => item.isAccessible).map(item => ({
                id: item.id,
                title: item.title,
              })),
            ),
          );
          const position = lessons.findIndex(item => item.id === lessonId);
          setNavigation({
            courseTitle: structure.title,
            previous: position > 0 ? lessons[position - 1] : null,
            next: position >= 0 && position + 1 < lessons.length
              ? lessons[position + 1]
              : null,
          });
        } catch {
          // Direct access to the lesson still works when outline lookup fails.
        }
      } catch (reason) {
        if (!cancelled) setError(errorMessage(reason));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => { cancelled = true; };
  }, [lessonId, status]);

  const hasToken = status === "authenticated" || status === "error"
    ? Boolean(readToken())
    : false;

  if (status === "loading") {
    return <Container><div className={styles.state}>Загрузка урока...</div></Container>;
  }
  if (!hasToken) {
    return (
      <Container><div className={styles.state}>
        <p>Чтобы прочитать урок, необходимо войти в аккаунт.</p>
        <Link href="/login" className={styles.link}>Войти</Link>
      </div></Container>
    );
  }
  if (loading) {
    return <Container><div className={styles.state}>Загрузка урока...</div></Container>;
  }
  if (error || !lesson) {
    return (
      <Container><div className={styles.state} role="alert">
        <p>{error ?? "Урок не найден."}</p>
        <Link href="/courses" className={styles.link}>Каталог курсов</Link>
      </div></Container>
    );
  }

  return (
    <Container>
      <article className={styles.page}>
        <Link href={`/courses/${lesson.courseId}`} className={styles.back}>
          ← {navigation?.courseTitle ?? "Вернуться к курсу"}
        </Link>
        <h1 className={styles.title}>{lesson.title}</h1>
        <div className={styles.content}>{lesson.content}</div>
        <nav className={styles.navigation} aria-label="Навигация по урокам">
          {navigation?.previous ? (
            <Link href={`/lessons/${navigation.previous.id}`} className={styles.navItem}>
              <span className={styles.navHint}>← Предыдущий урок</span>
              <span>{navigation.previous.title}</span>
            </Link>
          ) : <span />}
          {navigation?.next ? (
            <Link href={`/lessons/${navigation.next.id}`} className={styles.navItem}>
              <span className={styles.navHint}>Следующий урок →</span>
              <span>{navigation.next.title}</span>
            </Link>
          ) : <span />}
        </nav>
        <Link href={`/courses/${lesson.courseId}`} className={styles.link}>
          Вернуться к структуре курса
        </Link>
      </article>
    </Container>
  );
}
