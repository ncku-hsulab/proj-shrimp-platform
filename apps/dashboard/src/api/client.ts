import createClient from "openapi-fetch";
import type { paths, operations } from "./generated";
import type { Entry, Pond, ErrorModel, RoundItem, Photo, WorkStart, WorkUpdate } from "./types";
import { dispatch, type Command } from "./commands.generated";

export type EventFilter = NonNullable<operations["get-api-v1-events"]["parameters"]["query"]>;
export type Site = Pond["site"];
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const names: Record<string, string> = {
  count: "尾數",
  meanWeightG: "均重",
  ph: "pH",
  quantity: "數量",
  unit: "單位",
  title: "主旨",
  detail: "內容",
  kind: "類別",
  at: "發生時間",
  lot: "批號",
  due: "期限",
  equipment: "設備清單",
  temperature: "水溫",
  name: "批次名稱",
  reportDate: "報告日",
  version: "資料版本",
  sampleCount: "樣本數",
  totalWeightG: "總重",
  reason: "原因",
  code: "料號",
  received: "實收",
  note: "備註",
  fertilityPct: "受精率",
};
function message(status: number, error?: ErrorModel) {
  if (status === 401) return "請輸入有效的存取金鑰";
  if (status === 403) return "此帳號沒有執行這項作業的權限";
  if (status === 413) return "資料過大，請分開登記";
  if (status >= 500) return "服務暫時無法完成作業，請稍後重試";
  const first = error?.errors?.[0];
  if (first?.location) {
    const key = first.location.split(".").at(-1) ?? "";
    return `請核對${names[key] ?? key}的格式與範圍`;
  }
  return error?.detail ?? "請確認欄位與目前池況";
}
async function receive<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
  signal: AbortSignal,
) {
  let result;
  try {
    result = await call;
    signal.throwIfAborted();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    signal.throwIfAborted();
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "無法連線，請檢查網路後重試。尚未確認寫入結果。");
  }
  if (result.data === undefined || !result.response.ok) {
    throw new ApiError(
      result.response.status,
      message(result.response.status, result.error as ErrorModel | undefined),
    );
  }
  return result.data;
}

export function createApi({
  baseUrl = "",
  fetch = globalThis.fetch,
}: { baseUrl?: string; fetch?: typeof globalThis.fetch } = {}) {
  const client = createClient<paths>({ baseUrl, fetch });
  let token = "";
  let scope = new AbortController();
  let unauthorized: ((checkingSession: boolean) => void) | undefined;

  // The scope outlives an individual page but never crosses a login boundary.
  function setToken(value: string) {
    const previous = scope;
    scope = new AbortController();
    token = value.trim();
    previous.abort();
  }
  function unwrap<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>) {
    return receive(call, scope.signal);
  }
  client.use({
    onRequest({ request }) {
      if (token) request.headers.set("Authorization", "Bearer " + token);
      const signal = AbortSignal.any([request.signal, scope.signal]);
      signal.throwIfAborted();
      return new Request(request, { signal });
    },
    onResponse({ request, response, schemaPath }) {
      // An expired response from a previous login must never log out a new user.
      request.signal.throwIfAborted();
      if (response.status === 401) {
        setToken("");
        unauthorized?.(schemaPath === "/api/v1/session");
        throw new ApiError(401, message(401));
      }
    },
  });
  return {
    setToken,
    signal: () => scope.signal,
    onUnauthorized(handler: (checkingSession: boolean) => void) {
      unauthorized = handler;
    },
    session: (signal?: AbortSignal) => unwrap(client.GET("/api/v1/session", { signal })),
    month: (site: Site, month: string, signal?: AbortSignal) =>
      unwrap(
        client.GET("/api/v1/month/{site}", {
          params: { path: { site }, query: { month } },
          signal,
        }),
      ),
    logbook: (site: Site, month: string, signal?: AbortSignal) =>
      unwrap(
        client.GET("/api/v1/logbook/{site}", {
          params: { path: { site }, query: { month } },
          signal,
        }),
      ),
    startWork: (body: WorkStart) => unwrap(client.POST("/api/v1/work", { body })),
    updateWork: (id: string, body: WorkUpdate) =>
      unwrap(client.POST("/api/v1/work/{id}", { params: { path: { id } }, body })),
    board: (signal?: AbortSignal) => unwrap(client.GET("/api/v1/board", { signal })),
    trace: (id: string, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/batches/{id}", { params: { path: { id } }, signal })),
    brood: (signal?: AbortSignal) => unwrap(client.GET("/api/v1/brood", { signal })),
    events: (query: EventFilter, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/events", { params: { query }, signal })),
    pond: (
      site: Site,
      pond: string,
      query: { cycle?: string; month?: string } = {},
      signal?: AbortSignal,
    ) =>
      unwrap(
        client.GET("/api/v1/ponds/{site}/{pond}", {
          params: { path: { site, pond }, query },
          signal,
        }),
      ),
    history: (site: Site, at: string, signal?: AbortSignal) =>
      unwrap(
        client.GET("/api/v1/history/{site}", { params: { path: { site }, query: { at } }, signal }),
      ),
    roundReferences: (site: Site, date: string, signal?: AbortSignal) =>
      unwrap(
        client.GET("/api/v1/rounds/{site}", {
          params: { path: { site }, query: { date } },
          signal,
        }),
      ),
    rounds: (items: RoundItem[]) => unwrap(client.POST("/api/v1/rounds", { body: { items } })),
    photos: (id: string, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/events/{id}/photos", { params: { path: { id } }, signal })),
    photo: (id: string, signal?: AbortSignal) =>
      unwrap(
        client.GET("/api/v1/photos/{id}", { params: { path: { id } }, signal, parseAs: "blob" }),
      ),
    addPhoto: (id: string, view: Photo["view"], caption: string, file: File) =>
      unwrap(
        client.POST("/api/v1/events/{id}/photos", {
          params: { path: { id }, query: { view, caption: caption || undefined } },
          headers: { "Content-Type": file.type },
          body: file,
          bodySerializer: (body) => body,
        }),
      ),
    record: (entry: Entry, command: Command) => unwrap(dispatch(client, entry, command)),
  };
}
export type Api = ReturnType<typeof createApi>;
