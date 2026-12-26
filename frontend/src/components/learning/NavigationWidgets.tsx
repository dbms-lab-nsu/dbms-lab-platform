"use client";

import Link from "next/link";
import { useContent } from "@/components/courses/useContent";
import {
  itemHref, loadLearningNavigation, statusLabel,
  type NavigationCourse, type NavigationItem, type ProgressSummary,
} from "./navigation";
import styles from "./navigation.module.css";

export function Status({ status }: { status: ProgressSummary["status"] }) {
  return <span className={styles.badge}>{statusLabel(status)}</span>;
}

export function Progress({ progress }: { progress: ProgressSummary }) {
  return <div className={styles.progress}>
    <div className={styles.sectionHead}>
      <span>Прогресс: {progress.completed} из {progress.total} ({progress.percent}%)</span>
      <Status status={progress.status} />
    </div>
    <progress className={styles.progressBar} value={progress.percent} max={100}
      aria-label="Прогресс прохождения" />
  </div>;
}

export function LearningItemLink({ item, courseId }: { item: NavigationItem; courseId: string }) {
  return <li className={styles.item}>
    <Link href={itemHref(item, courseId)}>{item.title}</Link>
    <div className={styles.meta}>
      <span>{item.type === "test" ? "Тест" : "Урок"}</span>
      <Status status={item.status} />
    </div>
  </li>;
}

export function ContinueLink({ item, courseId }: { item: NavigationItem | null; courseId: string }) {
  return item ? <Link className={styles.continue} href={itemHref(item, courseId)}>
    Продолжить: {item.title}
  </Link> : <p role="status">Все доступные учебные элементы завершены.</p>;
}

export function LoadingNavigation({ children }: { children: string }) {
  return <p role="status">{children}</p>;
}

export function CourseNavigationSnapshot({ courseId }: { courseId: string }) {
  const { state, retry } = useContent(courseId, loadLearningNavigation);
  if (state.kind === "loading") return <LoadingNavigation>Загрузка учебной навигации…</LoadingNavigation>;
  if (state.kind === "error") return <div className={styles.message}>
    <p role="alert">Не удалось загрузить прогресс: {state.message}</p>
    <button type="button" onClick={retry}>Повторить</button>
  </div>;
  const nav = state.data;
  return <section className={styles.panel} aria-label="Навигация по курсу">
    <h2 className={styles.sectionTitle}>Обучение по курсу</h2>
    <Progress progress={nav.progress} />
    {nav.progress.total > 0
      ? <ContinueLink item={nav.continueItem} courseId={courseId} />
      : <p>В курсе пока нет учебных материалов.</p>}
    <ul className={styles.itemList}>
      {nav.modules.map(module => <li key={module.id} className={styles.item}>
        <Link href={`/courses/${courseId}/modules/${module.id}`}>{module.title}</Link>
        <span className={styles.meta}>{module.progress.percent}% <Status status={module.progress.status}/></span>
      </li>)}
    </ul>
    <p className={styles.note}>
      Общий прогресс учитывает опубликованные уроки и тесты. Лабораторные работы
      пока не поддерживаются сервером и в расчёт не включаются.
    </p>
  </section>;
}

export function SectionNavigation({ courseId, moduleId, topicId }: {
  courseId: string;
  moduleId: string;
  topicId?: string;
}) {
  const { state, retry } = useContent(courseId, loadLearningNavigation);
  if (state.kind === "loading") return <div className={styles.page}><LoadingNavigation>Загрузка…</LoadingNavigation></div>;
  if (state.kind === "error") return <div className={styles.page}><div className={styles.message}>
    <p role="alert">{state.message}</p>
    <Link className={styles.link} href={`/courses/${courseId}`}>Вернуться к курсу</Link>
    <button type="button" onClick={retry}>Повторить</button>
  </div></div>;

  const nav: NavigationCourse = state.data;
  const courseModule = topicId
    ? nav.modules.find(m => m.topics.some(t => t.id === topicId))
    : nav.modules.find(m => m.id === moduleId);
  if (!courseModule) return <p role="alert">Модуль не найден.</p>;
  const topic = topicId ? courseModule.topics.find(t => t.id === topicId) : undefined;
  if (topicId && !topic) return <p role="alert">Тема не найдена.</p>;
  const selectedItems = topic ? topic.items : courseModule.topics.flatMap(t => t.items);
  const lastInProgress = selectedItems.filter(i => i.status === "InProgress")
    .sort((a, b) => Date.parse(b.lastActivityUtc ?? "") - Date.parse(a.lastActivityUtc ?? ""))[0];
  const next = lastInProgress ?? selectedItems.find(i => i.status === "NotStarted") ?? null;

  return <div className={styles.page}>
    <nav className={styles.breadcrumbs} aria-label="Навигационная цепочка">
      <Link href="/my-courses">Мои курсы</Link><span>/</span>
      <Link href={`/courses/${courseId}`}>{nav.title}</Link><span>/</span>
      {topic ? <><Link href={`/courses/${courseId}/modules/${courseModule.id}`}>{courseModule.title}</Link><span>/</span>
        <span aria-current="page">{topic.title}</span></>
        : <span aria-current="page">{courseModule.title}</span>}
    </nav>
    <header className={styles.header}>
      <h1 className={styles.title}>{topic ? topic.title : courseModule.title}</h1>
      <p className={styles.description}>{topic ? topic.description : courseModule.description}</p>
    </header>
    <section className={styles.panel} aria-label="Прогресс раздела">
      <Progress progress={topic ? topic.progress : courseModule.progress} />
      {selectedItems.length > 0 ? <ContinueLink item={next} courseId={courseId} /> : <p>В разделе пока нет материалов.</p>}
    </section>
    {topic ? <section className={styles.panel}>
      <h2 className={styles.sectionTitle}>Материалы темы</h2>
      {topic.items.length ? <ul className={styles.itemList}>
        {topic.items.map(item => <LearningItemLink key={item.id} item={item} courseId={courseId}/>)}
      </ul> : <p>В теме пока нет доступных материалов.</p>}
    </section> : <section className={styles.panel}>
      <h2 className={styles.sectionTitle}>Темы модуля</h2>
      {courseModule.topics.length ? courseModule.topics.map(t => <section key={t.id} className={styles.panel}>
        <div className={styles.sectionHead}>
          <h3><Link className={styles.link} href={`/courses/${courseId}/topics/${t.id}?moduleId=${courseModule.id}`}>{t.title}</Link></h3>
          <Status status={t.progress.status}/>
        </div>
        <p className={styles.description}>{t.description}</p>
        <Progress progress={t.progress}/>
        {t.items.length > 0 && <ul className={styles.itemList}>
          {t.items.map(item => <LearningItemLink key={item.id} item={item} courseId={courseId}/>)}
        </ul>}
      </section>) : <p>В модуле пока нет тем.</p>}
    </section>}
    <p className={styles.note}>Внутри темы уроки и тесты расположены на одном уровне. Лабораторные работы станут доступны после реализации серверной поддержки.</p>
  </div>;
}
