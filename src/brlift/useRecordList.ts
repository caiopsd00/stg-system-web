import { useEffect, useRef, useState } from "react";
import type { Entry, Kind } from "../contracts/domain";
import { onVersionSaved, pendingVersions, request } from "./api";
import {
  appendPage,
  emptyPage,
  offlinePage,
  recordQuery,
  withPending,
  type RecordFilterValues,
  type RecordPage,
} from "./record-list";
import { emptyFilters } from "./RecordFilters";

const PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

/** The management list: pages from the server, kept usable offline. */
export function useRecordList(
  kind: Kind,
  filters: RecordFilterValues,
  user: unknown,
  onError: (message: string) => void,
) {
  const [list, setList] = useState(emptyPage),
    [loadingMore, setLoadingMore] = useState(false);
  const listRequestVersion = useRef(0);
  const pages = useRef<
    Partial<Record<Kind, { key: string; page: RecordPage }>>
  >({});
  // Everything loaded in this session, to keep the list usable offline.
  const seenRecords = useRef<Partial<Record<Kind, Map<string, Entry>>>>({});
  const listedKind = useRef<Kind | null>(null);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  useEffect(
    () =>
      onVersionSaved((saved) => {
        const seen = seenRecords.current[saved.kind];
        if (seen?.has(saved.id)) seen.set(saved.id, saved);
        setList((page) => ({
          ...page,
          items: page.items.map((item) =>
            item.id === saved.id ? saved : item,
          ),
        }));
      }),
    [],
  );
  // Reloading keeps as many rows as were on screen; `more` adds the next page.
  async function reload(more = false) {
    const version = ++listRequestVersion.current;
    const filters = filtersRef.current;
    const key = JSON.stringify(filters);
    const cached = pages.current[kind];
    const current = cached?.key === key ? cached.page : undefined;
    const seen = (seenRecords.current[kind] ??= new Map());
    try {
      const limit = more
        ? PAGE_SIZE
        : Math.min(
            MAX_PAGE_SIZE,
            Math.max(PAGE_SIZE, current?.items.length || 0),
          );
      let page = await request<RecordPage>(
        `/${kind}?${recordQuery(filters, limit, more ? current?.nextCursor : null)}`,
      );
      if (version !== listRequestVersion.current) return;
      if (more && current) page = appendPage(current, page);
      else if (key === JSON.stringify(emptyFilters())) seen.clear();
      for (const item of page.items) seen.set(item.id, item);
      pages.current[kind] = { key, page };
      showPage(page);
    } catch (cause) {
      if (version !== listRequestVersion.current) return;
      const disconnected =
        cause instanceof TypeError ||
        (typeof navigator !== "undefined" && !navigator.onLine);
      if (more || !disconnected || (!seen.size && !pendingVersions().length))
        throw cause;
      showPage(offlinePage(seen.values(), filters));
    }
  }
  function showPage(page: RecordPage) {
    setList(
      withPending(
        page,
        pendingVersions().filter((item) => item.kind === kind),
        filtersRef.current,
      ),
    );
  }
  async function showMore() {
    setLoadingMore(true);
    try {
      await reload(true);
    } catch (cause) {
      onError((cause as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }
  const replace = (id: string, next?: Entry) =>
    setList((page) => ({
      ...page,
      items: [
        ...(next ? [next] : []),
        ...page.items.filter((item) => item.id !== id),
      ],
    }));
  function clear() {
    listRequestVersion.current++;
    pages.current = {};
    seenRecords.current = {};
    listedKind.current = null;
    setList(emptyPage());
  }
  useEffect(() => {
    if (!user) return;
    const changedKind = listedKind.current !== kind;
    listedKind.current = kind;
    if (changedKind) {
      const cached = pages.current[kind];
      showPage(
        cached?.key === JSON.stringify(filters) ? cached.page : emptyPage(),
      );
    }
    // Wait for a pause in typing before searching on the server.
    const timer = setTimeout(
      () => void reload().catch((e) => onError(e.message)),
      changedKind ? 0 : 300,
    );
    return () => clearTimeout(timer);
  }, [user, kind, filters]);
  return { list, loadingMore, reload, showMore, replace, clear };
}
