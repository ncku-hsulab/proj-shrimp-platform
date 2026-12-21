import createClient from "openapi-fetch";
import type { paths, operations } from "./generated";
import type {
  Entry,
  Pond,
  ErrorModel,
  RoundItem,
  Photo,
  MaterialChange,
  Phrases,
  ProfileChange,
  WorkStart,
  WorkUpdate,
  PaperIssue,
  PaperSubmit,
} from "./types";
import { dispatch, type Command } from "./commands.generated";

export type ArchiveFilter = NonNullable<
  operations["get-api-v1-archive-by-site"]["parameters"]["query"]
>;
export type EventFilter = NonNullable<operations["get-api-v1-events"]["parameters"]["query"]>;
export type Site = Pond["site"];
export type WriteGroup = "work" | "paper" | "photos" | "materials";
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const names: Record<string, string> = {
  feedCode: "料號",
  offeredG: "實投量",
  weightG: "個體體重",
  femaleCount: "母蝦隻數",
  maleCount: "公蝦隻數",
  deaths: "死亡數",
  molts: "脫殼數",
  oxygen: "溶氧",
  salinity: "鹽度",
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
  let token = "";
  let scope = new AbortController();
  let unauthorized: ((checkingSession: boolean) => void) | undefined;
  const writes = new Set<(group: WriteGroup, count: number) => void>();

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
  // Compose the original signals before Request creates its dependent signal.
  // Cloning a temporary Request here can lose its abort link during GC.
  class SessionRequest extends Request {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      const signal = caller ? AbortSignal.any([caller, scope.signal]) : scope.signal;
      signal.throwIfAborted();
      super(input, { ...init, signal });
      if (token) this.headers.set("Authorization", "Bearer " + token);
    }
  }
  const client = createClient<paths>({ baseUrl, fetch, Request: SessionRequest });
  function verify(request: Request, response: Response, checkingSession = false) {
    // An expired response from a previous login must never log out a new user.
    request.signal.throwIfAborted();
    if (response.status === 401) {
      setToken("");
      unauthorized?.(checkingSession);
      throw new ApiError(401, message(401));
    }
  }
  async function saved<T>(group: WriteGroup, result: Promise<T>, count = 1) {
    const login = scope.signal;
    const data = await result;
    login.throwIfAborted();
    if (!(data && typeof data === "object" && "duplicate" in data && data.duplicate)) {
      for (const note of writes) note(group, count);
    }
    return data;
  }
  client.use({
    onResponse({ request, response, schemaPath }) {
      verify(request, response, schemaPath === "/api/v1/session");
    },
  });
  return {
    setToken,
    signal: () => scope.signal,
    onUnauthorized(handler: (checkingSession: boolean) => void) {
      unauthorized = handler;
    },
    onWrite(note: (group: WriteGroup, count: number) => void) {
      writes.add(note);
      return () => writes.delete(note);
    },
    async changes(signal: AbortSignal) {
      // Native EventSource cannot set the authorization header. Never put
      // credentials in the URL, browser history or proxy logs.
      const request = new SessionRequest(baseUrl.replace(/\/$/, "") + "/api/v1/changes", {
        signal,
        headers: { Accept: "text/event-stream" },
        cache: "no-store",
        redirect: "error",
      });
      const response = await fetch(request);
      try {
        verify(request, response);
        if (
          !response.ok ||
          !response.body ||
          response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
            "text/event-stream"
        )
          throw new ApiError(response.status, "即時同步暫時無法使用");
        return response.body;
      } catch (error) {
        void response.body?.cancel().catch(() => {});
        throw error;
      }
    },
    session: (signal?: AbortSignal) => unwrap(client.GET("/api/v1/session", { signal })),
    papers: (site: Site, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/paper", { params: { query: { site } }, signal })),
    paper: (id: string, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/paper/{id}", { params: { path: { id } }, signal })),
    issuePaper: (body: PaperIssue) =>
      saved("paper", unwrap(client.POST("/api/v1/paper", { body }))),
    submitPaper: (id: string, body: PaperSubmit) =>
      saved(
        "paper",
        unwrap(client.POST("/api/v1/paper/{id}/submit", { params: { path: { id } }, body })),
        body.rows.length,
      ),
    analysis: (site: Site, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/analysis/{site}", { params: { path: { site } }, signal })),
    diary: (site: Site, month: string, pond: string, signal?: AbortSignal) =>
      unwrap(
        client.GET("/api/v1/diary/{site}", {
          params: { path: { site }, query: { month, pond: pond || undefined } },
          signal,
        }),
      ),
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
    phrases: (site: Site, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/phrases/{site}", { params: { path: { site } }, signal })),
    savePhrases: (body: Phrases) => unwrap(client.POST("/api/v1/phrases", { body })),
    materials: (site: Site, id?: string, signal?: AbortSignal) =>
      unwrap(
        client.GET("/api/v1/materials/{site}", {
          params: { path: { site }, query: { id } },
          signal,
        }),
      ),
    saveMaterial: (body: MaterialChange) =>
      saved("materials", unwrap(client.POST("/api/v1/materials", { body }))),
    startWork: (body: WorkStart) => saved("work", unwrap(client.POST("/api/v1/work", { body }))),
    updateWork: (id: string, body: WorkUpdate) =>
      saved("work", unwrap(client.POST("/api/v1/work/{id}", { params: { path: { id } }, body }))),
    board: (signal?: AbortSignal) => unwrap(client.GET("/api/v1/board", { signal })),
    saveProfile: (id: string, body: ProfileChange) =>
      unwrap(client.POST("/api/v1/batches/{id}/profile", { params: { path: { id } }, body })),
    trace: (id: string, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/batches/{id}", { params: { path: { id } }, signal })),
    brood: (signal?: AbortSignal) => unwrap(client.GET("/api/v1/brood", { signal })),
    timeline: (site: Site, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/timeline/{site}", { params: { path: { site } }, signal })),
    reconstructed: (site: Site, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/reconstructed/{site}", { params: { path: { site } }, signal })),
    archive: (site: Site, query: ArchiveFilter, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/archive/{site}", { params: { path: { site }, query }, signal })),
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
    reports: (id: string, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/events/{id}/reports", { params: { path: { id } }, signal })),
    report: (id: string) =>
      unwrap(client.GET("/api/v1/lab-reports/{id}", { params: { path: { id } }, parseAs: "blob" })),
    attachReport: (id: string, file: File) =>
      saved(
        "photos",
        unwrap(
          client.POST("/api/v1/events/{id}/reports", {
            params: { path: { id }, header: { "X-Report-Name": encodeURIComponent(file.name) } },
            headers: { "Content-Type": "application/pdf" },
            body: file,
            bodySerializer: (body) => body,
          }),
        ),
      ),
    photos: (id: string, signal?: AbortSignal) =>
      unwrap(client.GET("/api/v1/events/{id}/photos", { params: { path: { id } }, signal })),
    photo: (id: string, signal?: AbortSignal) =>
      unwrap(
        client.GET("/api/v1/photos/{id}", { params: { path: { id } }, signal, parseAs: "blob" }),
      ),
    addPhoto: (id: string, view: Photo["view"], caption: string, file: File) =>
      saved(
        "photos",
        unwrap(
          client.POST("/api/v1/events/{id}/photos", {
            params: { path: { id }, query: { view, caption: caption || undefined } },
            headers: { "Content-Type": file.type },
            body: file,
            bodySerializer: (body) => body,
          }),
        ),
      ),
    record: (entry: Entry, command: Command) => unwrap(dispatch(client, entry, command)),
  };
}
export type Api = ReturnType<typeof createApi>;
