import { reportTeam, type Entry } from "../contracts/domain.ts";
import { matchesRecordSearch, recordSearchText, recordUpdatedDay } from "../contracts/record-search.ts";

export type RecordFilterValues = { q: string; from: string; to: string; clientId: string; technicianId: string; status: string };
type Totals = { draft: number; finalized: number };
export type RecordPage = { items: Entry[]; nextCursor: string | null; totals: Totals; offline?: boolean };

export const emptyPage = (): RecordPage => ({ items: [], nextCursor: null, totals: { draft: 0, finalized: 0 } });
const newestFirst = (items: Entry[]) => items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

export function recordQuery(filters: RecordFilterValues, limit: number, cursor?: string | null) {
  const query = new URLSearchParams({ limit: String(limit) });
  for (const [key, value] of Object.entries(filters)) if (value.trim()) query.set(key, value);
  if (cursor) query.set("cursor", cursor);
  return query.toString();
}

// The same rules the API applies, for what exists only in this browser.
export function matchesFilters(item: Entry, filters: RecordFilterValues) {
  const day = recordUpdatedDay(item.updatedAt);
  return (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to) &&
    (!filters.clientId || item.clientId === filters.clientId) &&
    (!filters.technicianId || (item.kind === "reports"
      ? reportTeam(item).some((person) => person.technicianId === filters.technicianId)
      : item.technicianId === filters.technicianId)) &&
    (!filters.status || item.status === filters.status) &&
    matchesRecordSearch(recordSearchText([item.number, item.clientName, item.technicianName, item.payload]), filters.q);
}

export function appendPage(page: RecordPage, next: RecordPage): RecordPage {
  const shown = new Set(page.items.map((item) => item.id));
  return { ...page, items: [...page.items, ...next.items.filter((item) => !shown.has(item.id))], nextCursor: next.nextCursor };
}

// Versions still waiting to be sent replace the server's copy in the list.
export function withPending(page: RecordPage, pending: Entry[], filters: RecordFilterValues): RecordPage {
  const byId = new Map(page.items.map((item) => [item.id, item]));
  const totals = { ...page.totals };
  for (const item of pending) {
    const known = byId.get(item.id);
    if (known) totals[known.status]--;
    byId.delete(item.id);
    if (!matchesFilters(item, filters)) continue;
    byId.set(item.id, item);
    // A published record from a page not loaded yet is already in the totals.
    if (known || !item.version) totals[item.status]++;
  }
  return { ...page, items: newestFirst([...byId.values()]), totals };
}

export function offlinePage(seen: Iterable<Entry>, filters: RecordFilterValues): RecordPage {
  const items = newestFirst([...seen].filter((item) => matchesFilters(item, filters)));
  const draft = items.filter((item) => item.status === "draft").length;
  return { items, nextCursor: null, totals: { draft, finalized: items.length - draft }, offline: true };
}
