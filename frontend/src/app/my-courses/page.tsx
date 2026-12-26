"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Container from "@/components/ui/Container";
import { useAuth } from "@/context/AuthContext";
import { readToken } from "@/lib/auth-storage";
import { api, type EnrollmentListResponse, type ApiError } from "@/lib/api";
import { loadLearningNavigation, statusLabel, type ProgressSummary } from "@/components/learning/navigation";
import styles from "./page.module.css";

interface EnrollmentWithProgress {
  enrollment: EnrollmentListResponse;
  progress: ProgressSummary | null;
}

export default function MyCoursesPage() {
  const { status } = useAuth();

  const [enrollments, setEnrollments] = useState<EnrollmentWithProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== "authenticated") {
      return;
    }

    const rawToken = readToken();
    if (!rawToken) {
      return;
    }
    const token: string = rawToken;

    let cancelled = false;
    const controller = new AbortController();

    async function loadEnrollments() {
      setLoading(true);
      setError(null);

      try {
        const enrollmentsData = await api.getMyEnrollments(token);

        const enrollmentsWithProgress = await Promise.all(
          enrollmentsData.map(async (enrollment) => {
            try {
              const navigation = await loadLearningNavigation(
                enrollment.courseId,
                token,
                controller.signal,
              );
              return { enrollment, progress: navigation.progress };
            } catch {
              return { enrollment, progress: null };
            }
          }),
        );

        if (!cancelled) {
          setEnrollments(enrollmentsWithProgress);
        }
      } catch (err) {
        if (!cancelled) {
          const apiErr = err as ApiError;
          if (apiErr.kind === "network") {
            setError("Не удалось подключиться к серверу");
          } else {
            setError(apiErr.message || "Ошибка загрузки курсов");
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadEnrollments();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [status]);

  if (status !== "authenticated") {
    return (
      <Container>
        <div className={styles.state}>
          <p>
            <Link href="/login">Войдите</Link>, чтобы просмотреть свои курсы
          </p>
        </div>
      </Container>
    );
  }

  if (loading) {
    return (
      <Container>
        <div className={styles.state}>
          <p>Загрузка курсов...</p>
        </div>
      </Container>
    );
  }

  if (error) {
    return (
      <Container>
        <div className={styles.state}>
          <p className={styles.errorText}>{error}</p>
        </div>
      </Container>
    );
  }

  if (enrollments.length === 0) {
    return (
      <Container>
        <div className={styles.page}>
          <h1 className={styles.title}>Мои курсы</h1>
          <div className={styles.state}>
            <p>Вы пока не записались ни на один курс</p>
            <Link href="/courses" className={styles.browseLink}>
              Перейти в каталог курсов
            </Link>
          </div>
        </div>
      </Container>
    );
  }

  return (
    <Container>
      <div className={styles.page}>
        <h1 className={styles.title}>Мои курсы</h1>

        <div className={styles.grid}>
          {enrollments.map(({ enrollment, progress }) => (
            <Link
              key={enrollment.courseId}
              href={`/courses/${enrollment.courseId}`}
              className={styles.card}
            >
              <h2 className={styles.cardTitle}>{enrollment.courseTitle}</h2>
              <p className={styles.cardDate}>
                Записан: {new Date(enrollment.enrolledAt).toLocaleDateString("ru-RU")}
              </p>
              {progress ? (
                <div className={styles.progressSection}>
                  <div className={styles.progressBar}>
                    <div
                      className={styles.progressFill}
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                  <p className={styles.progressText}>
                    Учебных элементов: {progress.completed} из {progress.total} ({progress.percent}%)
                    — {statusLabel(progress.status)}
                  </p>
                </div>
              ) : <p className={styles.progressText}>Прогресс недоступен</p>}
            </Link>
          ))}
        </div>
      </div>
    </Container>
  );
}