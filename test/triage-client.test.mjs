import test from "node:test";
import assert from "node:assert/strict";
import { createTriageRunner } from "../triage-client.mjs";

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("пустой ввод не отправляется на сервер", async () => {
  let called = false;
  const events = [];
  const runner = createTriageRunner({
    fetchImpl: async () => {
      called = true;
      return jsonResponse({ status: "ready", topic: "other", draft: "x" });
    },
  });

  await runner.run("   ", {
    onInvalidInput: () => events.push("invalid"),
    onSettled: () => events.push("settled"),
  });

  assert.equal(called, false);
  assert.deepEqual(events, ["invalid", "settled"]);
});

test("запоздавший ответ не перезаписывает свежий результат", async () => {
  const pending = [];
  const fetchImpl = (_url, options) =>
    new Promise((resolve) => {
      pending.push({ resolve, signal: options.signal });
    });

  const runner = createTriageRunner({ fetchImpl });
  const updates = [];
  const handlers = {
    onLoading: () => updates.push("loading"),
    onReady: (payload) => updates.push(`ready:${payload.draft}`),
    onManualReview: () => updates.push("manual_review"),
    onError: () => updates.push("error"),
  };

  const first = runner.run("первая", handlers);
  const second = runner.run("вторая", handlers);

  assert.equal(pending.length, 2);
  assert.equal(pending[0].signal.aborted, true);

  pending[1].resolve(jsonResponse({ status: "ready", topic: "other", draft: "свежий" }));
  await second;

  // Первый запрос отвечает позже, хотя отмена не остановила его.
  pending[0].resolve(jsonResponse({ status: "ready", topic: "other", draft: "старый" }));
  await first;

  assert.deepEqual(updates, ["loading", "loading", "ready:свежий"]);
});
