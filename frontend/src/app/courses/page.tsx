"use client";

import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import Container from "@/components/ui/Container";
import { api, CourseDto, ApiError } from "@/lib/api";
import styles from "./page.module.css";

const PAGE_SIZE = 20;

function CoursesList() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const rawPage = searchParams.get("page");

  const parsedPage = rawPage === null
    ? 1
    : Number(rawPage);
  
  const pageParam =
    Number.isInteger(parsedPage) &&
    parsedPage >= 1 &&
    parsedPage <= 2147483647
      ? parsedPage
      : 1;

  const [courses, setCourses] = useState<CourseDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadCourses() {
      setLoading(true);
      setError(null);
      try {
        const data = await api.getCourses(pageParam, PAGE_SIZE);
        if (!cancelled) {
          setCourses(data.items);
          setTotalCount(data.totalCount);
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

    loadCourses();
    return () => {
      cancelled = true;
    };
  }, [pageParam]);

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  function handlePageChange(newPage: number) {
    router.push(`/courses?page=${newPage}`);
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Каталог курсов</h1>

      {loading && (
        <div className={styles.state}>
          <p>Загрузка курсов...</p>
        </div>
      )}

      {error && (
        <div className={styles.state}>
          <p className={styles.errorText}>{error}</p>
        </div>
      )}

      {!loading && !error && courses.length === 0 && (
        <div className={styles.state}>
          {totalCount === 0 ? (
            <p>Курсы пока не опубликованы</p>
          ) : (
            <>
              <p>На странице {pageParam} нет курсов.</p>
      
              <Link
                href="/courses?page=1"
                className={styles.firstPageLink}
              >
                Вернуться к первой странице
              </Link>
            </>
          )}
        </div>
      )}

      {!loading && !error && courses.length > 0 && (
        <>
          <div className={styles.grid}>
            {courses.map((course) => (
              <Link
                key={course.id}
                href={`/courses/${course.id}`}
                className={styles.card}
              >
                <h2 className={styles.cardTitle}>{course.title}</h2>
                <p className={styles.cardDescription}>{course.description}</p>
                <span className={styles.cardLink}>Подробнее →</span>
              </Link>
            ))}
          </div>

          {totalPages > 1 && (
            <div className={styles.pagination}>
              <button
                onClick={() => handlePageChange(pageParam - 1)}
                disabled={pageParam <= 1}
                className={styles.paginationBtn}
              >
                Назад
              </button>
              <span className={styles.paginationInfo}>
                Страница {pageParam} из {totalPages}
              </span>
              <button
                onClick={() => handlePageChange(pageParam + 1)}
                disabled={pageParam >= totalPages}
                className={styles.paginationBtn}
              >
                Вперед
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function CoursesPage() {
  return (
    <Container>
      <Suspense
        fallback={
          <div className={styles.state}>
            <p>Загрузка курсов...</p>
          </div>
        }
      >
        <CoursesList />
      </Suspense>
    </Container>
  );
}
