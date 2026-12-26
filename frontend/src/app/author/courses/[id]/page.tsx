"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Container from "@/components/ui/Container";
import { useAuth } from "@/context/AuthContext";
import { readToken } from "@/lib/auth-storage";
import { authorApi, authorError, type EditorOutline } from "@/lib/author-api";
import AuthorTopicTests from "@/components/author/AuthorTopicTests";
import styles from "../../author.module.css";

type EditFormProps = {
  title?: string;
  body?: string;
  bodyLabel: string;
  saveLabel: string;
  busy: boolean;
  onSave: (title: string, body: string) => Promise<void>;
  onDelete?: () => Promise<void>;
};

function EditForm({ title = "", body = "", bodyLabel, saveLabel, busy, onSave, onDelete }: EditFormProps) {
  const [nextTitle, setNextTitle] = useState(title);
  const [nextBody, setNextBody] = useState(body);
  return (
    <form className={styles.form} onSubmit={e => { e.preventDefault(); void onSave(nextTitle, nextBody); }}>
      <label className={styles.label}>Название
        <input className={styles.field} required maxLength={200} value={nextTitle} onChange={e => setNextTitle(e.target.value)} />
      </label>
      <label className={styles.label}>{bodyLabel}
        <textarea className={`${styles.field} ${styles.area}`} required value={nextBody} onChange={e => setNextBody(e.target.value)} />
      </label>
      <div className={styles.actions}>
        <button className={styles.button} disabled={busy}>{busy ? "Сохранение…" : saveLabel}</button>
        {onDelete && <button className={`${styles.button} ${styles.danger}`} type="button" disabled={busy}
          onClick={() => { if (window.confirm("Удалить элемент вместе с дочерним содержимым?")) void onDelete(); }}>Удалить</button>}
      </div>
    </form>
  );
}

export default function AuthorCourseEditor() {
  const { status, user } = useAuth();
  const canEdit = status === "authenticated" && !!user?.roles.includes("Author");
  const courseId = useParams().id as string;
  const [course, setCourse] = useState<EditorOutline | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const token = readToken();
    if (!token) return;
    const fresh = await authorApi.outline(courseId, token);
    setCourse(fresh);
  }, [courseId]);

  useEffect(() => {
    if (!canEdit) return;
    let cancelled = false;
    const token = readToken();
    if (!token) return;
    authorApi.outline(courseId, token)
      .then(data => { if (!cancelled) setCourse(data); })
      .catch(e => { if (!cancelled) setError(authorError(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [canEdit, courseId]);

  async function mutate(action: (token: string) => Promise<unknown>, message = "Изменения сохранены") {
    const token = readToken();
    if (!token) { setError("Сессия истекла. Войдите снова."); return; }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action(token);
      await load();
      setNotice(message);
    } catch (e) {
      setError(authorError(e));
    } finally { setBusy(false); }
  }

  if (status === "loading") return <Container><p>Проверка сессии…</p></Container>;
  if (status !== "authenticated") return <Container><p><Link href="/login">Войдите</Link>, чтобы редактировать курс.</p></Container>;
  if (!canEdit) return <Container><p>Нужна роль Author.</p></Container>;

  const draft = course?.status === "Draft";
  return (
    <Container>
      <div className={styles.page}>
        <Link href="/author" className={styles.link}>← Все мои курсы</Link>
        <h1 className={styles.title}>{course?.title ?? "Редактор курса"}</h1>
        {loading && <p>Загрузка…</p>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {course && <>
          <div className={styles.row}>
            <span>Статус: <strong>{course.status}</strong></span>
            <div className={styles.actions}>
              {draft && <button className={styles.button} disabled={busy}
                onClick={() => void mutate(token => authorApi.publish(courseId, token), "Курс опубликован")}>Опубликовать</button>}
              {course.status !== "Archived" && <button className={`${styles.button} ${styles.danger}`} disabled={busy}
                onClick={() => { if (window.confirm("Архивировать курс?")) void mutate(token => authorApi.archive(courseId, token), "Курс архивирован"); }}>Архивировать</button>}
            </div>
          </div>
          <section className={styles.panel}>
            <h2>Карточка курса</h2>
            {course.status === "Archived" ? <p>{course.description}</p> : <EditForm key={`course-${course.id}`}
              title={course.title} body={course.description} bodyLabel="Описание" saveLabel="Сохранить курс" busy={busy}
              onSave={(title, description) => mutate(token => authorApi.updateCourse(courseId, { title, description }, token))} />}
          </section>
          {course.modules.map(module => <section key={module.id} className={styles.panel}>
            <h2>Модуль {module.sortOrder}</h2>
            {draft ? <EditForm key={module.id} title={module.title} body={module.description} bodyLabel="Описание" saveLabel="Сохранить модуль" busy={busy}
              onSave={(title, description) => mutate(token => authorApi.editModule(module.id, { title, description }, token))}
              onDelete={() => mutate(token => authorApi.deleteModule(module.id, token))} /> : <h3>{module.title}</h3>}
            <div className={styles.nested}>
              {module.topics.map(topic => <section key={topic.id} className={styles.panel}>
                <h3>Тема {topic.sortOrder}</h3>
                {draft ? <EditForm key={topic.id} title={topic.title} body={topic.description} bodyLabel="Описание" saveLabel="Сохранить тему" busy={busy}
                  onSave={(title, description) => mutate(token => authorApi.editTopic(topic.id, { title, description }, token))}
                  onDelete={() => mutate(token => authorApi.deleteTopic(topic.id, token))} /> : <h4>{topic.title}</h4>}
                <div className={styles.nested}>
                  {topic.lessons.map(lesson => <section key={lesson.id} className={styles.panel}>
                    <h4>Урок {lesson.sortOrder}</h4>
                    {draft ? <EditForm key={lesson.id} title={lesson.title} body={lesson.content} bodyLabel="Текст урока" saveLabel="Сохранить урок" busy={busy}
                      onSave={(title, content) => mutate(token => authorApi.editLesson(lesson.id, { title, content }, token))}
                      onDelete={() => mutate(token => authorApi.deleteLesson(lesson.id, token))} /> : <><strong>{lesson.title}</strong><p>{lesson.content}</p></>}
                  </section>)}
                  {draft && <section className={styles.panel}><h4>Добавить урок</h4>
                    <EditForm key={`add-lesson-${topic.id}-${topic.lessons.length}`} bodyLabel="Текст урока" saveLabel="Добавить урок" busy={busy}
                      onSave={(title, content) => mutate(token => authorApi.addLesson(topic.id, { title, content }, token))} />
                  </section>}
                  <AuthorTopicTests topicId={topic.id} lessons={topic.lessons} editable={draft} />
                </div>
              </section>)}
              {draft && <section className={styles.panel}><h3>Добавить тему</h3>
                <EditForm key={`add-topic-${module.id}-${module.topics.length}`} bodyLabel="Описание" saveLabel="Добавить тему" busy={busy}
                  onSave={(title, description) => mutate(token => authorApi.addTopic(module.id, { title, description }, token))} />
              </section>}
            </div>
          </section>)}
          {draft && <section className={styles.panel}><h2>Добавить модуль</h2>
            <EditForm key={`add-module-${course.id}-${course.modules.length}`} bodyLabel="Описание" saveLabel="Добавить модуль" busy={busy}
              onSave={(title, description) => mutate(token => authorApi.addModule(courseId, { title, description }, token))} />
          </section>}
          <p className={styles.hint}>Модули, темы, уроки и тесты редактируются в черновике. После публикации их структура доступна только для чтения. Лабораторные работы пока не поддерживаются.</p>
        </>}
      </div>
    </Container>
  );
}
