"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { readToken } from "@/lib/auth-storage";
import {
  authorApi, authorError,
  type AuthorTest, type AuthorTestInput, type AuthorTestQuestionInput, type EditorLesson,
} from "@/lib/author-api";
import styles from "@/app/author/author.module.css";
import testStyles from "./topic-tests.module.css";

type Props = { topicId: string; lessons: EditorLesson[]; editable: boolean };

type EditableQuestion = AuthorTestQuestionInput;

function blankQuestion(): EditableQuestion {
  return {
    text: "",
    answerOptions: [{ text: "", isCorrect: true }, { text: "", isCorrect: false }],
  };
}

function TestForm({ initial, lessons, busy, onSave, onCancel }: {
  initial?: AuthorTest;
  lessons: EditorLesson[];
  busy: boolean;
  onSave: (value: AuthorTestInput) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [lessonId, setLessonId] = useState(initial?.lessonId ?? "");
  const [questions, setQuestions] = useState<EditableQuestion[]>(() =>
    initial?.questions.map(q => ({
      text: q.text,
      answerOptions: q.answerOptions.map(o => ({ text: o.text, isCorrect: o.isCorrect })),
    })) ?? [blankQuestion()],
  );
  const [localError, setLocalError] = useState("");

  function updateQuestion(index: number, patch: (question: EditableQuestion) => EditableQuestion) {
    setQuestions(current => current.map((question, i) => i === index ? patch(question) : question));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError("");
    if (!title.trim() || questions.length === 0 || questions.some(q =>
      !q.text.trim() || q.answerOptions.length < 2 || q.answerOptions.some(a => !a.text.trim()) ||
      q.answerOptions.filter(a => a.isCorrect).length !== 1)) {
      setLocalError("Заполните название, вопросы и варианты. Для каждого вопроса отметьте один верный ответ.");
      return;
    }
    await onSave({
      title: title.trim(),
      description: description.trim(),
      lessonId: lessonId || null,
      questions: questions.map(q => ({
        text: q.text.trim(),
        answerOptions: q.answerOptions.map(a => ({ text: a.text.trim(), isCorrect: a.isCorrect })),
      })),
    });
  }

  return <form className={styles.form} onSubmit={event => void submit(event)}>
    <label className={styles.label}>Название теста
      <input className={styles.field} required maxLength={200} disabled={busy}
        value={title} onChange={event => setTitle(event.target.value)} />
    </label>
    <label className={styles.label}>Описание
      <textarea className={`${styles.field} ${styles.area}`} disabled={busy}
        value={description} onChange={event => setDescription(event.target.value)} />
    </label>
    <label className={styles.label}>Привязать к уроку (необязательно)
      <select className={styles.field} disabled={busy} value={lessonId}
        onChange={event => setLessonId(event.target.value)}>
        <option value="">К теме целиком</option>
        {lessons.map(lesson => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
      </select>
    </label>
    {questions.map((question, questionIndex) => <fieldset key={questionIndex}
      className={testStyles.question} disabled={busy}>
      <legend>Вопрос {questionIndex + 1}</legend>
      <label className={styles.label}>Текст вопроса
        <textarea className={styles.field} required maxLength={2000} value={question.text}
          onChange={event => updateQuestion(questionIndex, old => ({ ...old, text: event.target.value }))} />
      </label>
      <div className={testStyles.options}>
        {question.answerOptions.map((option, optionIndex) =>
          <div className={testStyles.option} key={optionIndex}>
            <label className={testStyles.correctLabel} title="Правильный вариант">
              <input type="radio" name={`correct-${questionIndex}`} checked={option.isCorrect}
                onChange={() => updateQuestion(questionIndex, old => ({
                  ...old,
                  answerOptions: old.answerOptions.map((answer, i) => ({ ...answer, isCorrect: i === optionIndex })),
                }))} />
              <span className={testStyles.srOnly}>Верный вариант {optionIndex + 1}</span>
            </label>
            <label className={styles.label}>
              <span>Вариант {optionIndex + 1}</span>
              <input className={styles.field} required maxLength={1000} value={option.text}
                onChange={event => updateQuestion(questionIndex, old => ({
                  ...old,
                  answerOptions: old.answerOptions.map((answer, i) =>
                    i === optionIndex ? { ...answer, text: event.target.value } : answer),
                }))} />
            </label>
            <button type="button" className={`${styles.button} ${styles.danger}`}
              disabled={question.answerOptions.length <= 2}
              onClick={() => updateQuestion(questionIndex, old => {
                const remaining = old.answerOptions.filter((_, i) => i !== optionIndex);
                if (!remaining.some(answer => answer.isCorrect)) remaining[0] = { ...remaining[0], isCorrect: true };
                return { ...old, answerOptions: remaining };
              })}>Убрать</button>
          </div>,
        )}
        <button type="button" className={`${styles.button} ${styles.secondary}`}
          disabled={question.answerOptions.length >= 8}
          onClick={() => updateQuestion(questionIndex, old => ({
            ...old, answerOptions: [...old.answerOptions, { text: "", isCorrect: false }],
          }))}>+ Вариант ответа</button>
      </div>
      <button type="button" className={`${styles.button} ${styles.danger}`}
        disabled={questions.length <= 1}
        onClick={() => setQuestions(current => current.filter((_, i) => i !== questionIndex))}>
        Удалить вопрос
      </button>
    </fieldset>)}
    <button type="button" className={`${styles.button} ${styles.secondary}`}
      disabled={busy || questions.length >= 50}
      onClick={() => setQuestions(current => [...current, blankQuestion()])}>+ Вопрос</button>
    {localError && <p role="alert" className={styles.error}>{localError}</p>}
    <div className={styles.actions}>
      <button className={styles.button} type="submit" disabled={busy}>
        {busy ? "Сохранение…" : initial ? "Сохранить тест" : "Создать тест"}
      </button>
      <button className={`${styles.button} ${styles.secondary}`} type="button" disabled={busy} onClick={onCancel}>
        Отмена
      </button>
    </div>
  </form>;
}

export default function AuthorTopicTests({ topicId, lessons, editable }: Props) {
  const [tests, setTests] = useState<AuthorTest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const token = readToken();
    if (!token) throw new Error("Сессия истекла. Войдите снова.");
    setTests(await authorApi.topicTests(topicId, token));
  }, [topicId]);

  useEffect(() => {
    let cancelled = false;
    const token = readToken();
    if (!token) {
      queueMicrotask(() => { if (!cancelled) { setError("Сессия истекла."); setLoading(false); } });
      return () => { cancelled = true; };
    }
    authorApi.topicTests(topicId, token)
      .then(data => { if (!cancelled) setTests(data); })
      .catch(reason => { if (!cancelled) setError(authorError(reason)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [topicId]);

  async function mutate(action: (token: string) => Promise<unknown>, message: string): Promise<boolean> {
    const token = readToken();
    if (!token) { setError("Сессия истекла. Войдите снова."); return false; }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action(token);
      await refresh();
      setNotice(message);
      return true;
    } catch (reason) {
      setError(authorError(reason));
      return false;
    } finally { setBusy(false); }
  }

  async function save(testId: string | null, input: AuthorTestInput) {
    const saved = await mutate(token => testId
      ? authorApi.updateTest(testId, input, token)
      : authorApi.createTest(topicId, input, token),
    testId ? "Тест обновлён." : "Тест создан.");
    if (saved) setEditing(null);
    return saved;
  }

  async function remove(testId: string) {
    if (!window.confirm("Удалить тест вместе с вопросами и вариантами ответов?")) return;
    await mutate(token => authorApi.deleteTest(testId, token), "Тест удалён.");
  }

  return <section className={styles.panel} aria-label="Тесты темы">
    <h4>Тесты темы</h4>
    {loading && <p role="status">Загрузка тестов…</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!loading && tests.length === 0 && <p className={styles.hint}>Тестов пока нет.</p>}
    {tests.map(test => <section key={test.id} className={testStyles.testItem}>
      <div className={styles.row}>
        <div>
          <strong>{test.title}</strong>
          <p className={styles.hint}>{test.questions.length} вопрос(ов) · {test.lessonId
            ? `Урок: ${lessons.find(lesson => lesson.id === test.lessonId)?.title ?? "не найден"}`
            : "Привязан к теме"}</p>
        </div>
        {editable && <div className={styles.actions}>
          <button type="button" className={`${styles.button} ${styles.secondary}`}
            onClick={() => setEditing(editing === test.id ? null : test.id)} disabled={busy}>Редактировать</button>
          <button type="button" className={`${styles.button} ${styles.danger}`}
            onClick={() => void remove(test.id)} disabled={busy}>Удалить</button>
        </div>}
      </div>
      {test.description && <p>{test.description}</p>}
      {editing === test.id && editable && <TestForm key={test.id} initial={test} lessons={lessons}
        busy={busy} onSave={input => save(test.id, input)} onCancel={() => setEditing(null)} />}
    </section>)}
    {editable && (editing === "new" ?
      <TestForm key={`new-${topicId}`} lessons={lessons} busy={busy}
        onSave={input => save(null, input)} onCancel={() => setEditing(null)} /> :
      <button type="button" className={`${styles.button} ${styles.secondary}`} disabled={busy}
        onClick={() => setEditing("new")}>+ Добавить тест</button>)}
  </section>;
}
