"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Container from "@/components/ui/Container";
import { useAuth } from "@/context/AuthContext";
import { readToken } from "@/lib/auth-storage";
import { api, CourseDto, CourseStructureDto, ApiError } from "@/lib/api";
import { CourseNavigationSnapshot } from "@/components/learning/NavigationWidgets";
import { useLessonCompletion } from "@/components/courses/useLessonCompletion";
import styles from "./page.module.css";

type EnrollmentView =
  | { kind: "checking" }
  | { kind: "not-enrolled" }
  | { kind: "error"; message: string }
  | { kind: "enrolled"; progressError: string | null };

function enrollmentError(error: unknown): string {
  const apiError = error as ApiError | null;
  if (apiError?.kind === "network") return "Нет соединения с сервером.";
  if (apiError?.kind === "http") return `Ошибка сервера (${apiError.status}).`;
  return "Неизвестная ошибка.";
}

export default function CoursePage() {
  const params = useParams();
  const courseId = params.id as string;
  const { status, user } = useAuth();
  const activeUserId = user?.id;
  const enrollmentScope = `${courseId}:${activeUserId ?? "guest"}`;

  const [course, setCourse] = useState<CourseDto | null>(null);
  const [structure, setStructure] = useState<CourseStructureDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<number | null>(null);

  const [enrollmentSnapshot, setEnrollmentSnapshot] = useState<{
    scope: string;
    value: EnrollmentView;
  }>({ scope: "", value: { kind: "checking" } });
  const [enrollmentAttempt, setEnrollmentAttempt] = useState(0);
  const [navigationVersion, setNavigationVersion] = useState(0);
  const [enrolling, setEnrolling] = useState(false);
  const enrollmentView: EnrollmentView =
    enrollmentSnapshot.scope === enrollmentScope
      ? enrollmentSnapshot.value
      : { kind: "checking" };

  const lessonCompletion = useLessonCompletion(
    courseId,
    enrollmentScope,
    enrollmentView.kind === "enrolled",
    () => setNavigationVersion((version) => version + 1),
  );

  useEffect(() => {
    if (status === "loading") {
      return;
    }

    let cancelled = false;

    const token =
      status === "authenticated" || status === "error"
        ? readToken()
        : null;

    async function loadCourse() {
      setLoading(true);
      setError(null);
      setErrorCode(null);
      setCourse(null);
      setStructure(null);

      try {
        const [courseData, structureData] = await Promise.all([
          api.getCourse(courseId, token),
          api.getCourseStructure(courseId, token),
        ]);

        if (!cancelled) {
          setCourse(courseData);
          setStructure(structureData);
        }
      } catch (err) {
        if (!cancelled) {
          const apiErr = err as ApiError;

          if (apiErr.kind === "network") {
            setError("Не удалось подключиться к серверу");
          } else {
            setErrorCode(apiErr.status);

            if (apiErr.status === 404) {
              setError("Курс не найден");
            } else if (apiErr.status === 403) {
              setError("У вас нет доступа к этому курсу");
            } else {
              setError(apiErr.message || "Ошибка загрузки курса");
            }
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadCourse();

    return () => {
      cancelled = true;
    };
  }, [courseId, status]);

  useEffect(() => {
    if (status !== "authenticated" || !activeUserId) return;

    let cancelled = false;
    const commit = (value: EnrollmentView) => {
      if (!cancelled) setEnrollmentSnapshot({ scope: enrollmentScope, value });
    };

    async function loadEnrollmentAndProgress() {
      commit({ kind: "checking" });
      const token = readToken();
      if (!token) {
        commit({ kind: "error", message: "Сессия истекла. Войдите снова." });
        return;
      }

      // Confirm the actual enrollment separately from progress. A failing
      // progress endpoint cannot turn an enrolled student into a guest.
      try {
        const enrollments = await api.getMyEnrollments(token);
        if (cancelled) return;
        if (!enrollments.some((item) => item.courseId === courseId)) {
          commit({ kind: "not-enrolled" });
          return;
        }
      } catch (error) {
        commit({ kind: "error", message: enrollmentError(error) });
        return;
      }

      commit({ kind: "enrolled", progressError: null });
      try {
        // This endpoint reports lesson progress; the composite percentage
        // is rendered separately by CourseNavigationSnapshot.
        await api.getCourseProgress(courseId, token);
      } catch (error) {
        commit({ kind: "enrolled", progressError: enrollmentError(error) });
      }
    }

    void loadEnrollmentAndProgress();
    return () => { cancelled = true; };
  }, [courseId, status, activeUserId, enrollmentScope, enrollmentAttempt]);

  async function handleEnroll() {
    if (enrollmentView.kind !== "not-enrolled") return;
    const token = readToken();
    if (!token) {
      setEnrollmentSnapshot({ scope: enrollmentScope,
        value: { kind: "error", message: "Сессия истекла. Войдите снова." } });
      return;
    }

    setEnrolling(true);
    try {
      await api.enrollInCourse(courseId, token);
      setEnrollmentSnapshot({ scope: enrollmentScope,
        value: { kind: "enrolled", progressError: null } });
      setEnrollmentAttempt((attempt) => attempt + 1);
    } catch (error) {
      // The PUT may have reached the server even when the response failed.
      // Recheck the enrollment instead of offering another write immediately.
      setEnrollmentSnapshot({ scope: enrollmentScope,
        value: { kind: "error", message: `Не удалось подтвердить запись. ${enrollmentError(error)}` } });
    } finally {
      setEnrolling(false);
    }
  }

  if (loading) {
    return (
      <Container>
        <div className={styles.state}>
          <p>Загрузка курса...</p>
        </div>
      </Container>
    );
  }

  if (error) {
    return (
      <Container>
        <div className={styles.state}>
          <p className={styles.errorText}>{error}</p>
          {errorCode === 404 && (
            <Link href="/courses" className={styles.backLink}>
              Вернуться в каталог
            </Link>
          )}
        </div>
      </Container>
    );
  }

  if (!course || !structure) {
    return null;
  }

  const isAuthenticated = status === "authenticated";
  const isEnrolled = enrollmentView.kind === "enrolled";

  return (
    <Container>
      <div className={styles.page}>
        <Link href="/courses" className={styles.backLink}>
          ← Назад к каталогу
        </Link>

        <div className={styles.header}>
          <h1 className={styles.title}>{course.title}</h1>
          <p className={styles.description}>{course.description}</p>

          {isAuthenticated && enrollmentView.kind === "checking" && (
            <p role="status" className={styles.progressText}>Проверяем запись на курс…</p>
          )}

          {isAuthenticated && enrollmentView.kind === "error" && (
            <div className={styles.enrollSection}>
              <p role="alert" className={styles.enrollError}>
                Не удалось проверить запись на курс. {enrollmentView.message}
              </p>
              <button type="button" className={styles.statusBtn}
                onClick={() => setEnrollmentAttempt((attempt) => attempt + 1)}>
                Повторить проверку
              </button>
            </div>
          )}

          {isAuthenticated && enrollmentView.kind === "not-enrolled" && (
            <div className={styles.enrollSection}>
              <button type="button"
                onClick={handleEnroll}
                disabled={enrolling}
                className={styles.enrollBtn}>
                {enrolling ? "Запись..." : "Начать обучение"}
              </button>
            </div>
          )}

          {isAuthenticated && enrollmentView.kind === "enrolled" && enrollmentView.progressError && (
            <div className={styles.enrollSection}>
              <p role="alert" className={styles.enrollError}>
                Запись на курс сохранена, но не удалось загрузить прогресс. {enrollmentView.progressError}
              </p>
              <button type="button" className={styles.statusBtn}
                onClick={() => setEnrollmentAttempt((attempt) => attempt + 1)}>
                Повторить загрузку
              </button>
            </div>
          )}

          {!isAuthenticated && (
            <div className={styles.loginPrompt}>
              <p>
                <Link href="/login">Войдите</Link>, чтобы записаться на курс и отслеживать прогресс
              </p>
            </div>
          )}
        </div>

        {isEnrolled && <div style={{ marginBottom: 32 }}>
          <CourseNavigationSnapshot key={`${courseId}-${navigationVersion}`} courseId={courseId} />
        </div>}

        {isEnrolled && lessonCompletion.state.kind === "error" && (
          <div className={styles.lessonStatusError}>
            <p role="alert">Не удалось загрузить статусы уроков.</p>
            <button type="button" className={styles.statusBtn} onClick={lessonCompletion.retry}>
              Повторить загрузку статусов
            </button>
          </div>
        )}

        <div className={styles.content}>
          {structure.modules.length === 0 && (
            <div className={styles.state}>
              <p>В курсе пока нет модулей</p>
            </div>
          )}

          {structure.modules.map((module) => (
            <div key={module.id} className={styles.module}>
              <h2 className={styles.moduleTitle}>
                <Link href={`/courses/${courseId}/modules/${module.id}`}>{module.title}</Link>
              </h2>
              {module.description && (
                <p className={styles.moduleDescription}>{module.description}</p>
              )}

              {module.topics.length > 0 && (
                <div className={styles.topics}>
                  {module.topics.map((topic) => (
                    <div key={topic.id} className={styles.topic}>
                      <h3 className={styles.topicTitle}>
                        <Link href={`/courses/${courseId}/topics/${topic.id}?moduleId=${module.id}`}>
                          {topic.title}
                        </Link>
                      </h3>
                      {topic.description && (
                        <p className={styles.topicDescription}>
                          {topic.description}
                        </p>
                      )}

                      {topic.items.length > 0 && (
                        <ul className={styles.lessons}>
                          {topic.items.map((lesson) => (
                            <li
                              key={lesson.id}
                              className={`${styles.lesson} ${
                                !lesson.isAccessible ? styles.lessonLocked : ""
                              }`}
                            >
                              {lesson.isAccessible ? (
                                <Link
                                  href={`/lessons/${lesson.id}`}
                                  className={styles.lessonTitle}
                                >
                                  {lesson.title}
                                </Link>
                              ) : (
                                <span className={styles.lessonTitle}>
                                  {lesson.title}
                                </span>
                              )}
                              {!lesson.isAccessible && (
                                <span className={styles.lockBadge}>
                                  Недоступно
                                </span>
                              )}
                              {lesson.isAccessible && isEnrolled && (
                                <div className={styles.lessonActions}>
                                  <button
                                    type="button"
                                    onClick={() => void lessonCompletion.complete(lesson.id)}
                                    disabled={lessonCompletion.state.kind !== "ready" ||
                                      lessonCompletion.savingId !== null ||
                                      lessonCompletion.isCompleted(lesson.id)}
                                    className={`${styles.statusBtn} ${
                                      lessonCompletion.isCompleted(lesson.id) ? styles.statusCompleted : ""
                                    }`}
                                  >
                                    {lessonCompletion.savingId === lesson.id
                                      ? "Сохранение…"
                                      : lessonCompletion.isCompleted(lesson.id)
                                        ? "✓ Завершено"
                                        : lessonCompletion.state.kind !== "ready"
                                          ? "Проверка…"
                                          : "Завершить"}
                                  </button>
                                  {lessonCompletion.saveError?.lessonId === lesson.id && (
                                    <p role="alert" className={styles.lessonSaveError}>
                                      {lessonCompletion.saveError.message}
                                    </p>
                                  )}
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </Container>
  );
}
