"use client";

import { use } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import ContentAccess from "@/components/courses/ContentAccess";
import CourseStructureView from "@/components/courses/CourseStructureView";
import LessonMaterial from "@/components/courses/LessonMaterial";
import LessonProgress from "@/components/courses/LessonProgress";
import { useContent } from "@/components/courses/useContent";
import styles from "@/components/courses/content.module.css";

function LessonView({ id }: { id: string }) {
  const { state, retry } = useContent(id, api.lesson);
  if (state.kind === "loading") return <p role="status">Загрузка урока…</p>;
  if (state.kind === "error") return (
    <div className={styles.message}>
      <p role="alert">{state.message}</p>
      <button type="button" onClick={retry}>Повторить</button>
      <Link href="/courses">К каталогу курсов</Link>
    </div>
  );
  const lesson = state.data;
  return (
    <>
      <Link href={`/courses/${lesson.courseId}`}>← Вернуться к курсу</Link>
      <div className={styles.layout}>
        <article className={styles.panel}>
          <h1>{lesson.title}</h1>
          <LessonMaterial content={lesson.content} />
          <LessonProgress courseId={lesson.courseId} lessonId={lesson.id} />
        </article>
        <aside className={styles.panel}>
          <CourseStructureView courseId={lesson.courseId} lessonId={lesson.id} />
        </aside>
      </div>
    </>
  );
}

export default function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ContentAccess><LessonView key={id} id={id} /></ContentAccess>;
}
