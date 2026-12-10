import Link from "next/link";
import Container from "@/components/ui/Container";
import styles from "./page.module.css";

export default function Home() {
  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <div className={styles.intro}>
          <h1>DBMS Lab</h1>
          <p>
            Образовательная платформа для изучения внутреннего устройства PostgreSQL. Здесь вы найдете курсы, лабораторные работы и тесты.
          </p>
          <div className={styles.ctas}>
            <Link href="/courses" className={styles.primary}>
              Перейти к каталогу курсов
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}