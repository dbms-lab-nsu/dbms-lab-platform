"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import Container from "@/components/ui/Container";
import { useAuth } from "@/context/AuthContext";
import styles from "./content.module.css";

export default function ContentAccess({ children }: { children: ReactNode }) {
  const { status, user, refreshMe } = useAuth();
  const [retrying, setRetrying] = useState(false);

  async function retry() {
    setRetrying(true);
    try { await refreshMe(); } finally { setRetrying(false); }
  }

  return (
    <Container>
      <div className={styles.page}>
        {status === "loading" ? <p role="status">Проверка авторизации…</p> :
          status === "error" ? (
            <div className={styles.message}>
              <p role="alert">Не удалось проверить авторизацию.</p>
              <button onClick={retry} disabled={retrying} type="button">
                {retrying ? "Проверка…" : "Повторить"}
              </button>
            </div>
          ) : status === "authenticated" && user ? (
            <div key={user.id}>{children}</div>
          ) : (
            <div className={styles.message}>
              <p role="alert">Для просмотра материала необходимо войти.</p>
              <Link href="/login">Войти</Link>
              <Link href="/courses">К каталогу курсов</Link>
            </div>
          )}
      </div>
    </Container>
  );
}
