import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.mjs";

let server;
let baseUrl;

before(async () => {
  server = createApp();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeAllConnections?.();
  });
});

async function requestTriage(body) {
  const response = await fetch(`${baseUrl}/api/triage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

  return { response, payload: await response.json() };
}

test("пустой ввод отклоняется с invalid_input", async () => {
  const bodies = [
    { text: "" },
    { text: "   " },
    {},
    { text: 42 },
    { text: null },
    "",
    "не json",
  ];

  for (const body of bodies) {
    const { response, payload } = await requestTriage(body);
    const label = JSON.stringify(body);
    assert.equal(response.status, 400, `body: ${label}`);
    assert.deepEqual(payload, { status: "invalid_input" }, `body: ${label}`);
  }
});

test("корректная заявка возвращает тему и непустой черновик", async () => {
  const { response, payload } = await requestTriage({ text: "Когда доставят заказ?" });

  assert.equal(response.status, 200);
  assert.equal(payload.status, "ready");
  assert.equal(payload.topic, "delivery");
  assert.ok(payload.draft.trim().length > 0);
});

test("разрешённые темы pricing и other проходят", async () => {
  for (const [text, topic] of [
    ["Какая стоимость?", "pricing"],
    ["Другой вопрос", "other"],
  ]) {
    const { response, payload } = await requestTriage({ text });
    assert.equal(response.status, 200);
    assert.equal(payload.status, "ready");
    assert.equal(payload.topic, topic);
    assert.ok(payload.draft.trim().length > 0);
  }
});

test("таймаут модели ограничен 300 мс и ведёт в manual_review", async () => {
  const started = Date.now();
  const { response, payload } = await requestTriage({ text: "[timeout]" });
  const elapsed = Date.now() - started;

  assert.equal(response.status, 200);
  assert.deepEqual(payload, { status: "manual_review", topic: null, draft: null });
  assert.ok(elapsed < 1000, `ответ занял ${elapsed} мс`);
});

for (const marker of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`сбой модели ${marker} ведёт в manual_review`, async () => {
    const { response, payload } = await requestTriage({ text: marker });

    assert.equal(response.status, 200);
    assert.deepEqual(payload, { status: "manual_review", topic: null, draft: null });
  });
}
