import test from "node:test";
import assert from "node:assert/strict";
import { createTriageView } from "../triage-view.mjs";

function makeElement() {
  return { textContent: "", hidden: true, dataset: {} };
}

function setup() {
  const elements = {
    result: makeElement(),
    topic: makeElement(),
    draft: makeElement(),
    status: makeElement(),
    statusTitle: makeElement(),
    statusText: makeElement(),
    submitButton: makeElement(),
    message: { focus() {} },
  };

  return { elements, view: createTriageView(elements) };
}

test("сбой после успешного разбора очищает поле черновика", () => {
  const { elements, view } = setup();

  view.handlers.onReady({
    status: "ready",
    topic: "delivery",
    draft: "Спасибо за обращение.",
  });

  assert.equal(elements.draft.textContent, "Спасибо за обращение.");
  assert.equal(elements.topic.textContent, "Доставка");
  assert.equal(elements.result.hidden, false);

  view.handlers.onManualReview();

  assert.equal(elements.draft.textContent, "");
  assert.equal(elements.topic.textContent, "");
  assert.equal(elements.result.hidden, true);
  assert.equal(elements.status.hidden, false);
  assert.equal(elements.statusTitle.textContent, "Нужен ручной разбор");
  assert.match(elements.statusText.textContent, /вручную/);
});
