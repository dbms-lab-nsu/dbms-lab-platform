"use client";

import Link from "next/link";
import { api } from "@/lib/api";
import { sortCourse } from "@/lib/content";
import { useContent } from "./useContent";
import styles from "./content.module.css";

export default function CourseStructureView({ courseId, lessonId }: {
  courseId: string;
  lessonId?: string;
}) {
  const { state, retry } = useContent(courseId, api.getCourseStructure);
  if (state.kind === "loading") return <p role="status">Загрузка структуры курса…</p>;
  if (state.kind === "error") return (
    <div className={styles.message}>
      <p role="alert">Не удалось загрузить структуру курса. {state.message}</p>
      <button type="button" onClick={retry}>Повторить</button>
    </div>
  );

  const course = sortCourse(state.data);
  const lessons = course.modules.flatMap((module) => module.topics)
    .flatMap((topic) => topic.items).filter((lesson) => lesson.isAccessible);
  const index = lessons.findIndex((lesson) => lesson.id === lessonId);
  const previous = index > 0 ? lessons[index - 1] : undefined;
  const next = index >= 0 ? lessons[index + 1] : undefined;

  return (
    <div className={styles.structure}>
      {lessonId ? <h2>{course.title}</h2> : <h1>{course.title}</h1>}
      {!lessonId && <p className={styles.material}>{course.description}</p>}
      <nav aria-label="Структура курса">
        <ul>
          {course.modules.map((module) => (
            <li key={module.id}>
              <h3>{module.title}</h3>
              <ul>{module.topics.map((topic) => (
                <li key={topic.id}>
                  <h4>{topic.title}</h4>
                  <ul>{topic.items.filter((item) => item.isAccessible).map((item) => (
                    <li key={item.id}>
                      <Link href={`/lessons/${item.id}`}
                        aria-current={item.id === lessonId ? "page" : undefined}>
                        {item.title}
                      </Link>
                    </li>
                  ))}</ul>
                </li>
              ))}</ul>
            </li>
          ))}
        </ul>
        {lessons.length === 0 && <p>В курсе пока нет доступных уроков.</p>}
      </nav>
      {lessonId && index < 0 && <p role="status">Текущий урок отсутствует в доступной структуре курса.</p>}
      {lessonId && (previous || next) && (
        <nav className={styles.transitions} aria-label="Переходы между уроками">
          {previous && <Link href={`/lessons/${previous.id}`}>← Предыдущий урок: {previous.title}</Link>}
          {next && <Link href={`/lessons/${next.id}`}>Следующий урок: {next.title} →</Link>}
        </nav>
      )}
    </div>
  );
}
