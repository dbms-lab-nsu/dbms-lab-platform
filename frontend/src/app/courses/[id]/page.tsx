"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Container from "@/components/ui/Container";
import { useAuth } from "@/context/AuthContext";
import { readToken } from "@/lib/auth-storage";
import { api, CourseDto, CourseStructureDto, CourseProgressDto, EnrollmentResponse, LessonProgressStatus, ApiError } from "@/lib/api";
import styles from "./page.module.css";

export default function CoursePage() {
  const params = useParams();
  const courseId = params.id as string;
  const { status } = useAuth();

  const [course, setCourse] = useState<CourseDto | null>(null);
  const [structure, setStructure] = useState<CourseStructureDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<number | null>(null);

  const [enrollment, setEnrollment] = useState<EnrollmentResponse | null>(null);
  const [progress, setProgress] = useState<CourseProgressDto | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  const [updatingLessonId, setUpdatingLessonId] = useState<string | null>(null);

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
    if (status !== "authenticated") return;

    const rawToken = readToken();
    if (!rawToken) return;
    const token: string = rawToken;

    let cancelled = false;

    async function loadEnrollmentAndProgress() {
      try {
        const progressData = await api.getCourseProgress(courseId, token);
        if (!cancelled) {
          setEnrollment({ courseId, enrolledAt: new Date().toISOString() });
          setProgress(progressData);
        }
      } catch (err) {
        const apiErr = err as ApiError;
        if (apiErr.kind === "http" && apiErr.status === 403) {
          if (!cancelled) {
            setEnrollment(null);
            setProgress(null);
          }
        }
      }
    }

    loadEnrollmentAndProgress();
    return () => {
      cancelled = true;
    };
  }, [courseId, status]);

  async function handleEnroll() {
    const rawToken = readToken();
    if (!rawToken) return;
    const token: string = rawToken;

    setEnrolling(true);
    setEnrollError(null);

    try {
      const enrollmentData = await api.enrollInCourse(courseId, token);
      setEnrollment(enrollmentData);

      const progressData = await api.getCourseProgress(courseId, token);
      setProgress(progressData);
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.kind === "network") {
        setEnrollError("Не удалось подключиться к серверу");
      } else {
        setEnrollError(apiErr.message || "Не удалось записаться на курс");
      }
    } finally {
      setEnrolling(false);
    }
  }

  async function handleUpdateLessonStatus(
    lessonId: string,
    newStatus: LessonProgressStatus,
  ) {
    const rawToken = readToken();
    if (!rawToken) return;
    const token: string = rawToken;

    setUpdatingLessonId(lessonId);

    try {
      await api.updateLessonProgress(lessonId, newStatus, token);

      const progressData = await api.getCourseProgress(courseId, token);
      setProgress(progressData);
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.kind === "network") {
        alert("Не удалось подключиться к серверу");
      } else {
        alert(apiErr.message || "Не удалось обновить статус урока");
      }
    } finally {
      setUpdatingLessonId(null);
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
  const isEnrolled = enrollment !== null;

  return (
    <Container>
      <div className={styles.page}>
        <Link href="/courses" className={styles.backLink}>
          ← Назад к каталогу
        </Link>

        <div className={styles.header}>
          <h1 className={styles.title}>{course.title}</h1>
          <p className={styles.description}>{course.description}</p>

          {isAuthenticated && !isEnrolled && (
            <div className={styles.enrollSection}>
              <button
                onClick={handleEnroll}
                disabled={enrolling}
                className={styles.enrollBtn}
              >
                {enrolling ? "Запись..." : "Начать обучение"}
              </button>
              {enrollError && (
                <p className={styles.enrollError}>{enrollError}</p>
              )}
            </div>
          )}

          {isEnrolled && progress && (
            <div className={styles.progressSection}>
              <div className={styles.progressBar}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${progress.progressPercent}%` }}
                />
              </div>
              <p className={styles.progressText}>
                Прогресс: {progress.completedLessons} из {progress.totalLessons} уроков
                ({progress.progressPercent}%)
              </p>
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

        <div className={styles.content}>
          {structure.modules.length === 0 && (
            <div className={styles.state}>
              <p>В курсе пока нет модулей</p>
            </div>
          )}

          {structure.modules.map((module) => (
            <div key={module.id} className={styles.module}>
              <h2 className={styles.moduleTitle}>{module.title}</h2>
              {module.description && (
                <p className={styles.moduleDescription}>{module.description}</p>
              )}

              {module.topics.length > 0 && (
                <div className={styles.topics}>
                  {module.topics.map((topic) => (
                    <div key={topic.id} className={styles.topic}>
                      <h3 className={styles.topicTitle}>{topic.title}</h3>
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
                                  style={{ textDecoration: "underline", textUnderlineOffset: 3 }}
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
                                    onClick={() =>
                                      handleUpdateLessonStatus(lesson.id, "Completed")
                                    }
                                    disabled={updatingLessonId === lesson.id}
                                    className={styles.statusBtn}
                                  >
                                    {updatingLessonId === lesson.id
                                      ? "..."
                                      : "Завершить"}
                                  </button>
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
