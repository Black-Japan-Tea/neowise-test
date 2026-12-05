const defaultFetch = (...args) => globalThis.fetch(...args);

export function createTriageRunner({ fetchImpl = defaultFetch } = {}) {
  let latestId = 0;
  let activeController = null;

  async function run(text, handlers = {}) {
    const id = ++latestId;
    activeController?.abort();
    activeController = null;

    if (typeof text !== "string" || text.trim() === "") {
      try {
        handlers.onInvalidInput?.();
      } finally {
        handlers.onSettled?.();
      }
      return;
    }

    const controller = new AbortController();
    activeController = controller;
    handlers.onLoading?.();

    try {
      const response = await fetchImpl("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });
      const payload = await response.json();

      // Проверка id обязательна: отмена могла не успеть, а ответ уже пришёл.
      if (id !== latestId) return;

      if (response.status === 400) {
        handlers.onInvalidInput?.();
        return;
      }

      if (!response.ok) {
        handlers.onError?.();
        return;
      }

      if (payload?.status === "ready") {
        handlers.onReady?.(payload);
      } else if (payload?.status === "manual_review") {
        handlers.onManualReview?.(payload);
      } else {
        handlers.onError?.();
      }
    } catch (error) {
      if (id !== latestId) return;
      if (error?.name === "AbortError") return;
      handlers.onError?.();
    } finally {
      if (activeController === controller) activeController = null;
      if (id === latestId) handlers.onSettled?.();
    }
  }

  return { run };
}
