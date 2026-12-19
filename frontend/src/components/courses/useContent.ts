"use client";

import { useEffect, useState } from "react";
import { readToken } from "@/lib/auth-storage";
import { contentError } from "@/lib/content";

type State<T> =
  | { kind: "loading" }
  | { kind: "ready"; data: T }
  | { kind: "error"; message: string };

export function useContent<T>(
  id: string,
  loader: (id: string, token: string, signal: AbortSignal) => Promise<T>,
) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ id: string; attempt: number; state: State<T> }>();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const token = readToken();
        if (!token) throw { kind: "http", status: 401 };
        const data = await loader(id, token, controller.signal);
        if (!controller.signal.aborted) {
          setResult({ id, attempt, state: { kind: "ready", data } });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ id, attempt, state: { kind: "error", message: contentError(error) } });
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [id, loader, attempt]);

  const state: State<T> = result?.id === id && result.attempt === attempt
    ? result.state : { kind: "loading" };
  return { state, retry: () => setAttempt((value) => value + 1) };
}
