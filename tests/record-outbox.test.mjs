import test from "node:test";
import assert from "node:assert/strict";
import { createRecordOutbox } from "../src/brlift/record-outbox.ts";

function setup(submit) {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
    key: (index) => [...data.keys()][index],
    get length() { return data.size; },
  };
  let scope = "production:person";
  let sequence = 0;
  const options = { storage: () => storage, scope: () => scope, id: () => String(++sequence), submit };
  return { queue: createRecordOutbox(options), reload: () => createRecordOutbox(options), scope: (next) => { scope = next; }, storage };
}
const record = (fields = {}) => ({ id: "r1", kind: "reports", number: "55", version: 0, status: "draft", payload: { notes: "antigas" }, ...fields });
const versionConflict = () => Object.assign(Error("Conflito: existe uma edição mais recente no servidor. Seus dados locais foram preservados."), { status: 409 });

test("guarda offline e repete a mesma mutação após confirmar por outra requisição", async () => {
  const attempts = [];
  const { queue, reload } = setup(async (entry, id) => {
    attempts.push({ entry, id });
    if (attempts.length === 1) throw Error("não chegou a resposta");
    return { ...entry, version: entry.version + 1 };
  });
  const previous = record();
  assert.deepEqual(await queue.save(previous), {});
  assert.deepEqual(reload().pending(), [previous]);
  const next = record({ payload: { notes: "novas" } });
  const { item } = await reload().save(next);
  assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(attempts[2].entry.version, 1);
  assert.equal(item.payload.notes, "novas");
  assert.deepEqual(queue.pending(), []);
});

test("conflito de versão mantém a cópia na fila e a reenvia na próxima tentativa", async () => {
  const withCode = Object.assign(Error("Outro texto"), { status: 409, code: "RECORD_VERSION_CONFLICT" });
  for (const error of [withCode, versionConflict()]) {
    const attempts = [];
    const { queue, reload } = setup(async (entry, id) => {
      attempts.push(id);
      if (attempts.length === 1) throw error;
      return { ...entry, version: 6 };
    });
    const entry = record({ version: 5 });
    const result = await queue.save(entry);
    assert.match(result.reason, /versão mais recente/);
    assert.deepEqual(reload().pending(), [entry]);
    await reload().flush();
    assert.deepEqual(attempts, ["1", "1"]);
    assert.deepEqual(queue.pending(), []);
  }
});

test("O.S. duplicada não é apresentada como conflito de edição", async () => {
  const { queue } = setup(async () => {
    throw Object.assign(Error("Número, documento ou código já cadastrado."), { status: 409 });
  });
  const entry = record();
  const result = await queue.save(entry);
  assert.match(result.reason, /já cadastrado/);
  assert.deepEqual(queue.pending(), [entry]);
});

test("mantém a intenção da mutação sem confundir salvar versão com finalizar", async () => {
  const attempts = [];
  const { queue, reload } = setup(async (entry, id, intent) => {
    attempts.push({ id, intent, version: entry.version });
    if (attempts.length === 1) throw Error("resposta perdida");
    return { ...entry, version: entry.version + 1 };
  });
  const entry = record({ status: "finalized" });
  await queue.save(entry);
  await reload().save(entry, "finalize");
  assert.deepEqual(attempts.map(({ intent }) => intent), ["save", "save", "finalize"]);
  assert.deepEqual(attempts[1], attempts[0]);
  assert.equal(attempts[2].version, 1);
});

test("sair do formulário guarda primeiro e envia o rascunho mesmo sem número", async () => {
  const attempts = [];
  const { queue } = setup(async (entry, _id, intent) => {
    attempts.push({ entry, intent });
    return { ...entry, version: 1 };
  });
  const entry = record({ number: "" });
  const task = queue.stage(entry);
  assert.deepEqual(queue.pending(), [entry]);
  assert.equal((await task).item.version, 1);
  assert.deepEqual(attempts, [{ entry, intent: "draft" }]);
  assert.equal(queue.pending().length, 0);
});

test("um erro numa ficha não impede o envio das demais", async () => {
  let online = false;
  const { queue } = setup(async (entry) => {
    if (!online) throw Error("offline");
    if (entry.id === "r1") throw versionConflict();
    return { ...entry, version: 1 };
  });
  await queue.save(record());
  await queue.save(record({ id: "r2", kind: "inspections" }));
  online = true;
  await queue.flush();
  assert.deepEqual(queue.pending().map(({ id }) => id), ["r1"]);
});

test("retoma uma cópia que uma versão anterior da página deixou aguardando revisão", async () => {
  const attempts = [];
  const { queue, storage } = setup(async (entry) => {
    attempts.push(entry);
    return { ...entry, version: 7 };
  });
  const entry = record({ version: 2 });
  const blocked = "Existe uma versão mais recente. A sua continua salva neste navegador.";
  storage.setItem("brlift:saves:production:person:reports:r1", JSON.stringify({ desired: { entry, mutationId: "old" }, blocked }));
  await queue.flush();
  assert.deepEqual(attempts, [entry]);
  assert.deepEqual(queue.pending(), []);
});
