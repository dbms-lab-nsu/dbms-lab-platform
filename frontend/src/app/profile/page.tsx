"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Container from "@/components/ui/Container";
import { useAuth } from "@/context/AuthContext";
import { readToken } from "@/lib/auth-storage";
import { api, request, type EnrollmentListResponse, type UserResponse } from "@/lib/api";
import { loadLearningNavigation, statusLabel, type ProgressSummary } from "@/components/learning/navigation";
import { authorError } from "@/lib/author-api";
import styles from "./page.module.css";

type LearningItem = { course: EnrollmentListResponse; progress: ProgressSummary | null };

export default function ProfilePage() {
  const { status, user, refreshMe } = useAuth();
  if (status === "loading") return <Container><p>Проверка сессии…</p></Container>;
  if (status !== "authenticated" || !user) return <Container><div className={styles.page}>
    <h1>Личный кабинет</h1><p><Link className={styles.link} href="/login">Войдите</Link>, чтобы увидеть профиль.</p>
  </div></Container>;
  return <AuthenticatedProfile key={user.id} user={user} refreshMe={refreshMe} />;
}

function AuthenticatedProfile({ user, refreshMe }: { user: UserResponse; refreshMe: () => Promise<void> }) {
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [items, setItems] = useState<LearningItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const token = readToken();
    if (!token) return;
    let cancelled = false;
    const controller = new AbortController();
    api.getMyEnrollments(token)
      .then(async courses => Promise.all(courses.map(async course => {
        try {
          const navigation = await loadLearningNavigation(course.courseId, token, controller.signal);
          return { course, progress: navigation.progress };
        } catch {
          return { course, progress: null };
        }
      })))
      .then(data => { if (!cancelled) setItems(data); })
      .catch(e => { if (!cancelled) setError(authorError(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; controller.abort(); };
  }, []);

  async function saveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = readToken();
    if (!token) { setError("Сессия истекла. Войдите снова."); return; }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await request("/api/users/me", {
        method: "PATCH",
        token,
        body: JSON.stringify({ firstName, lastName }),
      });
      await refreshMe();
      setNotice("Данные профиля сохранены");
    } catch (e) {
      setError(authorError(e));
    } finally { setSaving(false); }
  }

  const totalCompleted = items.reduce((sum, item) => sum + (item.progress?.completed ?? 0), 0);
  const totalElements = items.reduce((sum, item) => sum + (item.progress?.total ?? 0), 0);

  return (
    <Container>
      <div className={styles.page}>
        <h1>Личный кабинет</h1>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <section className={styles.card}>
          <h2>Профиль</h2>
          <p><strong>Email:</strong> {user.email}</p>
          <p><strong>Роли:</strong> {user.roles.join(", ")}</p>
          <form onSubmit={saveProfile} className={styles.form}>
            <label className={styles.label}>Имя
              <input className={styles.input} maxLength={100} required value={firstName} onChange={e => setFirstName(e.target.value)} />
            </label>
            <label className={styles.label}>Фамилия
              <input className={styles.input} maxLength={100} required value={lastName} onChange={e => setLastName(e.target.value)} />
            </label>
            <button className={styles.button} disabled={saving}>{saving ? "Сохранение…" : "Сохранить профиль"}</button>
          </form>
        </section>
        <section className={styles.card}>
          <h2>Моё обучение</h2>
          {loading ? <p>Загрузка прогресса…</p> : <>
            <p>Курсов: <strong>{items.length}</strong>. Завершено учебных элементов: <strong>{totalCompleted}</strong> из <strong>{totalElements}</strong>.</p>
            {items.some(x => x.progress === null) && <p className={styles.note}>Прогресс некоторых курсов недоступен.</p>}
            {items.length === 0 ? <p>Пока нет записей на курсы.</p> : <ul className={styles.list}>
              {items.map(({ course, progress }) => <li key={course.courseId}>
                <span>{course.courseTitle}: {progress ? `${progress.percent}% (${statusLabel(progress.status)})` : "нет данных"}</span>
              </li>)}
            </ul>}
          </>}
          <Link className={styles.link} href="/my-courses">Перейти к моим курсам</Link>
        </section>
        {user.roles.includes("Author") && <section className={styles.card}>
          <h2>Авторские курсы</h2>
          <p>Создавайте курсы и добавляйте модули, темы и уроки.</p>
          <Link className={styles.link} href="/author">Открыть редактор автора</Link>
        </section>}
      </div>
    </Container>
  );
}