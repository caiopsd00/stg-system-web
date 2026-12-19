import test from "node:test";
import assert from "node:assert/strict";
import { appendPage, offlinePage, recordQuery, withPending } from "../src/brlift/record-list.ts";

const filters = (patch = {}) => ({ q: "", from: "", to: "", clientId: "", technicianId: "", status: "", ...patch });
const record = (id, fields = {}) => ({ id, kind: "inspections", number: id, clientId: "c1", technicianId: "t1", version: 1, status: "draft", updatedAt: `2026-12-0${id}T12:00:00Z`, payload: {}, ...fields });
const page = (items, extra = {}) => ({ items, nextCursor: "next", totals: { draft: 10, finalized: 5 }, ...extra });

test("consulta leva só os filtros preenchidos e a posição da próxima página", () => {
  assert.equal(recordQuery(filters({ q: "bomba 2", status: "draft" }), 50, "a_b"), "limit=50&q=bomba+2&status=draft&cursor=a_b");
  assert.equal(recordQuery(filters({ q: " " }), 50), "limit=50");
});

test("a próxima página entra no fim, sem repetir registros e sem mudar os totais", () => {
  const joined = appendPage(page([record("3"), record("2")]), page([record("2"), record("1")], { nextCursor: null, totals: undefined }));
  assert.deepEqual(joined.items.map((item) => item.id), ["3", "2", "1"]);
  assert.equal(joined.nextCursor, null);
  assert.deepEqual(joined.totals, { draft: 10, finalized: 5 });
});

test("versões ainda não enviadas substituem as do servidor e acertam os totais", () => {
  const pending = [
    record("2", { status: "finalized", updatedAt: "2026-12-09T12:00:00Z" }),
    record("5", { version: 0 }),
    record("4"), // published, on a page not loaded yet
  ];
  const all = withPending(page([record("3"), record("2")]), pending, filters());
  assert.deepEqual(all.items.map((item) => item.id), ["2", "5", "4", "3"]);
  assert.deepEqual(all.totals, { draft: 10, finalized: 6 });
  const drafts = withPending(page([record("3"), record("2")]), pending.slice(0, 1), filters({ status: "draft" }));
  assert.deepEqual(drafts.items.map((item) => item.id), ["3"]);
  assert.deepEqual(drafts.totals, { draft: 9, finalized: 5 });
});

test("sem conexão, busca e filtros valem sobre os registros já carregados", () => {
  const seen = [record("1", { payload: { notes: "Vazamento hidráulico" } }), record("2", { status: "finalized" }), record("3", { clientId: "c2" })];
  const ids = (patch) => offlinePage(seen, filters(patch)).items.map((item) => item.id);
  assert.deepEqual(ids(), ["3", "2", "1"]);
  assert.deepEqual(ids({ q: "hidraulico" }), ["1"]);
  assert.deepEqual(ids({ clientId: "c1", from: "2026-12-02" }), ["2"]);
  assert.deepEqual(offlinePage(seen, filters()).totals, { draft: 2, finalized: 1 });
  assert.equal(offlinePage(seen, filters()).nextCursor, null);
});
