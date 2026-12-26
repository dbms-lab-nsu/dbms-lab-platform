"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import Container from "@/components/ui/Container";
import { useAuth } from "@/context/AuthContext";
import { readToken } from "@/lib/auth-storage";
import { request, type ApiError } from "@/lib/api";
import styles from "./page.module.css";

type Test = {
  id: string;
  title: string;
  description: string;
  questions: Array<{
    id: string;
    text: string;
    answerOptions: Array<{ id: string; text: string }>;
  }>;
};
type Result = {
  id: string;
  scorePercent: number;
  correctAnswers: number;
  totalQuestions: number;
  isPassed: boolean;
  answers: Array<{ questionId: string; isCorrect: boolean }>;
};

function errorText(reason: unknown): string {
  const err = reason as ApiError;
  if (!err || typeof err !== "object") return "Не удалось выполнить запрос.";
  if (err.kind === "network") return "Сервер недоступен. Повторите попытку.";
  if (err.status === 401) return "Сессия истекла. Войдите повторно.";
  if (err.status === 403) return "Нет доступа. Для отправки ответов требуется запись на курс.";
  if (err.status === 404) return "Тест не найден.";
  return err.message || "Ошибка при работе с тестом.";
}

function TestBody() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const courseId = params.get("courseId");
  const backHref = courseId && /^[a-f0-9-]{36}$/i.test(courseId)
    ? `/courses/${courseId}` : "/my-courses";
  const { status } = useAuth();
  const [test, setTest] = useState<Test | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (status === "loading") return;
    const controller = new AbortController();
    const token = status === "authenticated" ? readToken() : null;
    if (!token) {
      queueMicrotask(() => { if (!controller.signal.aborted) setLoading(false); });
      return () => controller.abort();
    }
    request<Test>(`/api/tests/${encodeURIComponent(id)}`, { token, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setTest(data); setError(""); } })
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, status]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!test || busy || result || test.questions.some(q => !answers[q.id])) return;
    const token = readToken();
    if (!token) { setSubmitError("Войдите в аккаунт."); return; }
    setBusy(true);
    setSubmitError("");
    try {
      const saved = await request<Result>(`/api/tests/${encodeURIComponent(id)}/attempts`, {
        method: "POST",
        token,
        body: JSON.stringify({ answers: test.questions.map(q => ({
          questionId: q.id, answerOptionId: answers[q.id],
        })) }),
      });
      setResult(saved);
    } catch (reason) {
      setSubmitError(errorText(reason));
    } finally { setBusy(false); }
  }

  if (status === "loading" || loading) return <Container><p role="status">Загрузка теста…</p></Container>;
  if (status !== "authenticated") return <Container><div className={styles.page}>
    <h1>Для прохождения теста необходимо войти</h1>
    <Link href="/login">Войти</Link>
  </div></Container>;
  if (error || !test) return <Container><div className={styles.page}>
    <p role="alert">{error || "Не удалось загрузить тест."}</p>
    <Link href={backHref}>Вернуться к курсу</Link>
  </div></Container>;

  const complete = test.questions.length > 0 && test.questions.every(q => Boolean(answers[q.id]));
  return <Container><div className={styles.page}>
    <Link href={backHref}>← Вернуться к курсу</Link>
    <h1>{test.title}</h1>
    <p>{test.description}</p>
    {test.questions.length === 0 ? <p>Пока нет вопросов.</p> : <form onSubmit={submit} className={styles.form}>
      {test.questions.map((q, index) => {
        const answerResult = result?.answers.find(a => a.questionId === q.id);
        return <fieldset key={q.id} className={styles.question} disabled={busy || result !== null}>
          <legend>{index + 1}. {q.text}</legend>
          {q.answerOptions.map(opt => <label key={opt.id} className={styles.option}>
            <input type="radio" name={`q-${q.id}`} checked={answers[q.id] === opt.id}
              onChange={() => setAnswers(current => ({ ...current, [q.id]: opt.id }))}/>
            {opt.text}
          </label>)}
          {answerResult && <p role="status">
            {answerResult.isCorrect ? "Ответ верный" : "Ответ неверный"}
          </p>}
        </fieldset>;
      })}
      {submitError && <p role="alert">{submitError}</p>}
      {!result ? <button className={styles.button} type="submit" disabled={!complete || busy}>
        {busy ? "Проверяем…" : "Отправить ответы"}
      </button> : <section aria-live="polite" className={styles.result}>
        <h2>{result.isPassed ? "Тест пройден" : "Тест не пройден"}</h2>
        <p>Результат: {result.scorePercent}%; правильных ответов: {result.correctAnswers} из {result.totalQuestions}.</p>
        <button type="button" className={styles.button} onClick={() => {
          setAnswers({}); setResult(null); setSubmitError("");
        }}>Пройти ещё раз</button>
        <Link href={backHref}>Вернуться к курсу</Link>
      </section>}
    </form>}
  </div></Container>;
}

export default function TestPage() {
  return <Suspense fallback={<p role="status">Загрузка…</p>}><TestBody /></Suspense>;
}
