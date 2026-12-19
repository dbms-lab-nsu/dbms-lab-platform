"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Container from "@/components/ui/Container";
import { useAuth } from "@/context/AuthContext";
import { readToken } from "@/lib/auth-storage";
import { authorApi, authorError, type AuthorCourse } from "@/lib/author-api";
import styles from "./author.module.css";

export default function AuthorHome() {
  const { status, user } = useAuth();
  const router = useRouter();
  const canEdit = status === "authenticated" && !!user?.roles.includes("Author");
  const [courses, setCourses] = useState<AuthorCourse[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!canEdit) return;
    const token = readToken();
    if (!token) return;
    let cancelled = false;
    authorApi.courses(token)
      .then(items => { if (!cancelled) setCourses(items); })
      .catch(e => { if (!cancelled) setError(authorError(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [canEdit]);

  async function createCourse(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = readToken();
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      const course = await authorApi.createCourse({ title, description }, token);
      router.push(`/author/courses/${course.id}`);
    } catch (e) {
      setError(authorError(e));
    } finally { setBusy(false); }
  }

  if (status === "loading") return <Container><p>Проверка сессии…</p></Container>;
  if (status !== "authenticated") return <Container><p><Link href="/login">Войдите</Link>, чтобы работать с курсами.</p></Container>;
  if (!canEdit) return <Container><p>Для создания курсов нужна роль Author. Её назначает администратор.</p></Container>;

  return (
    <Container>
      <div className={styles.page}>
        <h1 className={styles.title}>Курсы автора</h1>
        <p className={styles.description}>Создайте черновик, добавьте модули, темы и уроки, затем опубликуйте курс.</p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <section className={styles.panel}>
          <h2>Новый курс</h2>
          <form onSubmit={createCourse} className={styles.form}>
            <label className={styles.label}>Название
              <input className={styles.field} value={title} onChange={e => setTitle(e.target.value)} maxLength={200} required />
            </label>
            <label className={styles.label}>Описание
              <textarea className={`${styles.field} ${styles.area}`} value={description} onChange={e => setDescription(e.target.value)} required />
            </label>
            <div className={styles.actions}><button className={styles.button} disabled={busy}>{busy ? "Создание…" : "Создать черновик"}</button></div>
          </form>
        </section>
        <section className={styles.panel}>
          <h2>Мои авторские курсы</h2>
          {loading ? <p>Загрузка…</p> : courses.length === 0 ? <p>Курсов пока нет.</p> : (
            <ul className={styles.list}>
              {courses.map(course => <li key={course.id} className={styles.listItem}>
                <div className={styles.row}><strong>{course.title}</strong><span>{course.status}</span></div>
                <p className={styles.description}>{course.description}</p>
                <Link className={styles.link} href={`/author/courses/${course.id}`}>Открыть редактор</Link>
              </li>)}
            </ul>
          )}
        </section>
      </div>
    </Container>
  );
}
