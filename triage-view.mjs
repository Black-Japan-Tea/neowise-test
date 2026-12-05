const TOPIC_LABELS = {
  delivery: "Доставка",
  pricing: "Цены и стоимость",
  other: "Прочее",
};

export function createTriageView({
  result,
  topic,
  draft,
  status,
  statusTitle,
  statusText,
  submitButton,
  message,
}) {
  function clearResult() {
    result.hidden = true;
    topic.textContent = "";
    draft.textContent = "";
  }

  function showStatus(title, text, kind) {
    statusTitle.textContent = title;
    statusText.textContent = text;
    status.dataset.kind = kind;
    status.hidden = false;
  }

  function hideStatus() {
    status.hidden = true;
    statusTitle.textContent = "";
    statusText.textContent = "";
  }

  const handlers = {
    onLoading() {
      clearResult();
      showStatus("Разбираю заявку…", "Проверяю текст и готовлю черновик ответа.", "info");
      submitButton.textContent = "Разбираю…";
    },
    onReady(payload) {
      hideStatus();
      topic.textContent = TOPIC_LABELS[payload.topic] ?? "Прочее";
      draft.textContent = payload.draft;
      result.hidden = false;
    },
    onManualReview() {
      clearResult();
      showStatus(
        "Нужен ручной разбор",
        "Не удалось определить тему и подготовить ответ. Разберите заявку вручную или попробуйте ещё раз.",
        "warning",
      );
    },
    onInvalidInput() {
      clearResult();
      showStatus("Проверьте заявку", "Введите текст заявки.", "error");
      message.focus();
    },
    onError() {
      clearResult();
      showStatus(
        "Не удалось получить ответ",
        "Проверьте соединение с сервером и попробуйте ещё раз.",
        "error",
      );
    },
    onSettled() {
      submitButton.textContent = "Разобрать заявку";
    },
  };

  return { handlers };
}
