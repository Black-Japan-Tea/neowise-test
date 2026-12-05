import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classify } from "./mock-ai.mjs";

const MODEL_TIMEOUT_MS = 300;
const ALLOWED_TOPICS = new Set(["delivery", "pricing", "other"]);

const page = await readFile(new URL("./index.html", import.meta.url));
const clientModule = await readFile(new URL("./triage-client.mjs", import.meta.url));
const viewModule = await readFile(new URL("./triage-view.mjs", import.meta.url));

function sendJson(response, status, body) {
  if (response.writableEnded || response.destroyed) return;
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function parseModelReply(raw) {
  if (typeof raw !== "string") return null;

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) return null;

  const { topic, draft } = parsed;
  if (!ALLOWED_TOPICS.has(topic)) return null;
  if (typeof draft !== "string") return null;

  const normalizedDraft = draft.trim();
  if (normalizedDraft === "") return null;

  return { topic, draft: normalizedDraft };
}

async function callModel(text) {
  const controller = new AbortController();
  let timer;

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("model_timeout"));
    }, MODEL_TIMEOUT_MS);
  });

  try {
    // Гонка страхует случай, когда поставщик модели игнорирует AbortSignal.
    return await Promise.race([
      classify(text, { signal: controller.signal }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function handleTriage(request, response) {
  let body;

  try {
    body = await readJsonBody(request);
  } catch {
    return sendJson(response, 400, { status: "invalid_input" });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    typeof body.text !== "string" ||
    body.text.trim() === ""
  ) {
    return sendJson(response, 400, { status: "invalid_input" });
  }

  try {
    const raw = await callModel(body.text.trim());
    const result = parseModelReply(raw);

    if (result === null) {
      return sendJson(response, 200, { status: "manual_review", topic: null, draft: null });
    }

    return sendJson(response, 200, { status: "ready", ...result });
  } catch {
    // Сбой модели — штатный сценарий для страницы: она покажет ручной разбор.
    return sendJson(response, 200, { status: "manual_review", topic: null, draft: null });
  }
}

async function handleRequest(request, response) {
  let pathname;

  try {
    pathname = new URL(request.url, "http://127.0.0.1").pathname;
  } catch {
    return sendJson(response, 404, { status: "not_found" });
  }

  if (request.method === "GET" && pathname === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(page);
    return;
  }

  if (request.method === "GET" && pathname === "/triage-client.mjs") {
    response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    response.end(clientModule);
    return;
  }

  if (request.method === "GET" && pathname === "/triage-view.mjs") {
    response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    response.end(viewModule);
    return;
  }

  if (request.method === "POST" && pathname === "/api/triage") {
    await handleTriage(request, response);
    return;
  }

  sendJson(response, 404, { status: "not_found" });
}

export function createApp() {
  return createServer(async (request, response) => {
    try {
      await handleRequest(request, response);
    } catch (error) {
      console.error("Непредвиденная ошибка запроса:", error);
      sendJson(response, 500, { status: "server_error" });
    }
  });
}

const isEntryPoint =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, "127.0.0.1", () => {
    console.log(`Сервер запущен: http://127.0.0.1:${port}`);
  });
}
