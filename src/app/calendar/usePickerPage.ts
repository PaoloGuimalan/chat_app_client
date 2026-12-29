import { useEffect, useState } from "react";
import { eventError } from "./calendarApi";

interface PageResult<T> { results: T[]; next: string | null }

export function usePickerPage<T>(
  load: (query: string, page: number, signal: AbortSignal) => Promise<PageResult<T>>,
  query: string,
  enabled = true,
  context?: string | number,
) {
  const [page, setPage] = useState(1);
  const key = context === undefined ? query : JSON.stringify([context, query]);
  const [state, setState] = useState({ key, results: [] as T[], next: false, loading: enabled, error: "" });
  const actualPage = state.key === key ? page : 1;
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    if (state.key !== key) setPage(1);
    setState((prev) => ({
      key, results: actualPage === 1 ? [] : prev.results, next: false, loading: true, error: "",
    }));
    const timer = window.setTimeout(() => {
      void load(query, actualPage, controller.signal).then((data) => {
        if (!controller.signal.aborted) setState((prev) => ({
          key, results: actualPage === 1 ? data.results : [...prev.results, ...data.results],
          next: Boolean(data.next), loading: false, error: "",
        }));
      }).catch((error) => {
        if (!controller.signal.aborted) setState((prev) => ({
          ...prev, loading: false, error: eventError(error, "Couldn’t load results."),
        }));
      });
    }, query && actualPage === 1 ? 230 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
    // The displayed request key is used to reset pagination when a filter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, key, actualPage, enabled, load, attempt]);

  return {
    ...state,
    results: enabled && state.key === key ? state.results : [],
    loading: enabled && (state.key !== key || state.loading),
    error: enabled && state.key === key ? state.error : "",
    next: enabled && state.key === key && state.next,
    more: () => setPage((value) => value + 1),
    retry: () => setAttempt((value) => value + 1),
  };
}
