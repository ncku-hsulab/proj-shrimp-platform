import { QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { createApi } from "./client";
import { isStreaming, watchChanges } from "./live";
import { createServices } from "./queries";

const baseUrl = "https://pond.test";
const initial = { board: 1, work: 3, paper: 4, photos: 2, materials: 0, day: "2028-03-31" };
const cleanup: (() => void)[] = [];
const advance = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
afterEach(() => {
  for (const fn of cleanup.splice(0).reverse()) fn();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function setup() {
  vi.useFakeTimers();
  const browser = new EventTarget();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const network = { onLine: true };
  vi.stubGlobal("window", browser);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", network);
  const calls: Request[] = [];
  const streams: ReadableStreamDefaultController<Uint8Array>[] = [];
  const status = {
    revision: 1,
    now: "2028-03-31T23:59:55+08:00",
    ponds: [{ site: "annan", code: "LR1", version: 1, holdings: [] }],
    shipments: [],
  };
  let problem: Response | undefined;
  const stopped = vi.fn();
  const service = createServices(
    createApi({
      baseUrl,
      fetch: async (input, init) => {
        const request = input instanceof Request ? input : new Request(input, init);
        calls.push(request);
        if (request.url.endsWith("/changes")) {
          if (problem) return problem.clone();
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              streams.push(controller);
            },
            cancel: stopped,
          });
          return new Response(stream, {
            headers: { "Content-Type": "text/event-stream; charset=utf-8" },
          });
        }
        if (request.url.endsWith("/board")) return Response.json(status);
        if (request.method === "POST") return Response.json({ id: "task", duplicate: false });
        return Response.json({ items: [], recent: status.revision });
      },
    }),
  );
  const { api, client, queries } = service;
  api.setToken("test-token");
  cleanup.push(() => {
    api.setToken("");
    client.clear();
  });
  await client.fetchQuery(queries.board());
  cleanup.push(new QueryObserver(client, queries.board()).subscribe(() => {}));
  function subscribe() {
    const release = watchChanges(api, client);
    cleanup.push(release);
    return release;
  }
  function raw(chunk: string) {
    streams.at(-1)!.enqueue(new TextEncoder().encode(chunk));
  }
  async function send(changes: Partial<typeof initial> = {}) {
    raw("event: revisions\ndata: " + JSON.stringify({ ...initial, ...changes }) + "\n\n");
    await advance();
  }
  return {
    ...service,
    browser,
    doc,
    network,
    status,
    calls,
    streams,
    stopped,
    subscribe,
    raw,
    send,
    problem: (next?: Response) => {
      problem = next;
    },
    requests: (path: string) => calls.filter((r) => new URL(r.url).pathname === "/api/v1/" + path),
  };
}

it("記憶體回收後，取消查詢及即時連線仍會送達原請求", async () => {
  const pending = deferred<Response>();
  const started = deferred<Request>();
  let stream!: Request;
  const api = createApi({
    baseUrl,
    fetch: async (input) => {
      if (!(input instanceof Request)) throw new Error("expected a request");
      if (input.url.endsWith("/changes")) {
        stream = input;
        return new Response(": ready", { headers: { "Content-Type": "text/event-stream" } });
      }
      started.resolve(input);
      return pending.promise;
    },
  });
  const stop = new AbortController();
  const body = await api.changes(stop.signal);
  const result = api.board(stop.signal);
  const read = await started.promise;
  // Cross a task boundary to release weakly referenced intermediate signals.
  await new Promise<void>((done) => setImmediate(done));
  globalThis.gc!();
  stop.abort();
  pending.resolve(Response.json({}));
  await body.cancel();
  expect(stream.signal.aborted).toBe(true);
  expect(read.signal.aborted).toBe(true);
  await expect(result).rejects.toMatchObject({ name: "AbortError" });
  expect(api.signal().aborted).toBe(false);
});

it("同帳號共用一條有授權的連線，分段、多筆和心跳不重讀新鮮資料", async () => {
  const { api, client, queries, subscribe, requests, stopped, raw, send } = await setup();
  const one = subscribe(),
    two = subscribe();
  await advance();
  const [request] = requests("changes");
  expect(requests("changes")).toHaveLength(1);
  expect(request.url).toBe(baseUrl + "/api/v1/changes");
  expect(request.headers.get("Authorization")).toBe("Bearer test-token");
  expect(request.headers.get("Accept")).toBe("text/event-stream");
  expect(request.cache).toBe("no-store");
  raw(": connected\r\n\r\nevent: revi");
  raw("sions\r\ndata: " + JSON.stringify(initial) + "\r\n\r");
  raw("\nevent: revisions\ndata: " + JSON.stringify(initial) + "\n\n");
  await advance();
  expect(isStreaming(client)).toBe(true);
  for (let i = 0; i < 10; i++) {
    await advance(15_000);
    await send();
  }
  await client.fetchQuery(queries.board());
  expect(requests("board")).toHaveLength(1);
  one();
  expect(request.signal.aborted).toBe(false);
  two();
  expect(request.signal.aborted).toBe(true);
  expect(stopped).toHaveBeenCalledOnce();
  expect(api.signal().aborted).toBe(false);
});

it("回應慢於推播的本機儲存只讀一次，遠端新版本再更新，等候期間保留舊值", async () => {
  const { status, api, subscribe, send, client, queries, requests } = await setup();
  subscribe();
  await advance();
  await send();
  const key = queries.board().queryKey;
  const original = api.board;
  const waiting = deferred<void>();
  vi.spyOn(api, "board").mockImplementationOnce(async (signal) => {
    const data = await original(signal);
    await waiting.promise;
    return data;
  });
  status.revision = 2;
  const save = client.invalidateQueries({ queryKey: key });
  await advance();
  await send({ board: 2 });
  expect(client.getQueryData(key)?.revision).toBe(1);
  waiting.resolve();
  await save;
  await advance();
  expect(requests("board")).toHaveLength(2);
  status.revision = 3;
  status.ponds[0].version++;
  await send({ board: 3 });
  await send({ board: 3 });
  expect(client.getQueryData(key)?.revision).toBe(3);
  expect(requests("board")).toHaveLength(3);
});

it("工作、紙單和照片的版本獨立，保留原圖與其他資源，合併本機寫入後的重讀", async () => {
  const { api, client, queries, requests, subscribe, send } = await setup();
  const work = queries.logbook("annan", "2028-03");
  await client.fetchQuery(work);
  cleanup.push(new QueryObserver(client, work).subscribe(() => {}));
  const keys = [
    ["papers", "annan"],
    ["paper", "i"],
    ["photos", "e"],
    ["image", "photo-id"],
    ["pond", "annan", "LR1"],
  ];
  for (const key of keys) client.setQueryData(key, {});
  const stale = () => keys.map((key) => client.getQueryState(key)?.isInvalidated);
  subscribe();
  await advance();
  await send();
  await api.startWork({
    id: "task",
    title: "交接班",
    at: "2028-03-31T08:00:00+08:00",
    kind: "handover",
    site: "annan",
    detail: "合成",
    done: false,
  });
  await client.invalidateQueries({ queryKey: work.queryKey });
  await send({ work: 4 });
  expect(requests("logbook/annan")).toHaveLength(2);
  expect(stale()).toEqual([false, false, false, false, false]);
  await send({ work: 5, paper: 5 });
  expect(requests("logbook/annan")).toHaveLength(3);
  expect(stale()).toEqual([true, true, false, false, false]);
  await send({ work: 5, paper: 5, photos: 3 });
  expect(stale()).toEqual([true, true, true, false, false]);
  expect(requests("board")).toHaveLength(1);
});

it("隱藏或離線時不保留串流與輪詢，回來核對跨月天數，只讓相關月份失效", async () => {
  const { status, client, doc, network, browser, requests, subscribe, send } = await setup();
  const months = ["2028-02", "2028-03", "2028-04"].map((s) => ["month", "annan", s]);
  for (const key of months) client.setQueryData(key, {});
  subscribe();
  await advance();
  await send();
  doc.hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  await advance(120_000);
  expect(requests("changes")[0].signal.aborted).toBe(true);
  expect(requests("changes")).toHaveLength(1);
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  await advance();
  await send();
  expect(requests("board")).toHaveLength(1);
  network.onLine = false;
  browser.dispatchEvent(new Event("offline"));
  await advance(120_000);
  expect(requests("changes")).toHaveLength(2);
  expect(requests("board")).toHaveLength(1);
  network.onLine = true;
  browser.dispatchEvent(new Event("online"));
  status.now = "2028-04-01T00:00:01+08:00";
  await advance();
  await send({ day: "2028-04-01" });
  expect(requests("changes")).toHaveLength(3);
  expect(requests("board")).toHaveLength(2);
  expect(months.map((k) => client.getQueryState(k)?.isInvalidated)).toEqual([false, true, true]);
});

it("沒有資料的代理連線會逾時，串流暫不可用才輪詢，恢復心跳後停止輪詢", async () => {
  const { problem, browser, client, requests, subscribe, send } = await setup();
  subscribe();
  await advance();
  problem(new Response("unsupported", { status: 404 }));
  await advance(10_001);
  expect(requests("changes")[0].signal.aborted).toBe(true);
  await advance(29_900);
  expect(requests("board")).toHaveLength(1);
  await advance(200);
  expect(requests("board")).toHaveLength(2);
  problem();
  browser.dispatchEvent(new Event("online"));
  await advance();
  await send();
  expect(isStreaming(client)).toBe(true);
  for (let i = 0; i < 4; i++) {
    await advance(15_000);
    await send();
  }
  expect(requests("board")).toHaveLength(2);
  await advance(35_001);
  expect(isStreaming(client)).toBe(false);
});

it("401 只清除發出請求的登入範圍，較早登入的延遲拒絕不會登出新帳號", async () => {
  const old = deferred<Response>();
  const api = createApi({
    baseUrl,
    fetch: vi
      .fn()
      .mockImplementationOnce(() => old.promise)
      .mockResolvedValueOnce(new Response(null, { status: 401 })),
  });
  const expire = vi.fn();
  api.onUnauthorized(expire);
  api.setToken("first");
  const late = api.changes(new AbortController().signal);
  api.setToken("second");
  const current = api.signal();
  old.resolve(new Response(null, { status: 401 }));
  await expect(late).rejects.toMatchObject({ name: "AbortError" });
  expect(expire).not.toHaveBeenCalled();
  expect(current.aborted).toBe(false);
  await expect(api.changes(new AbortController().signal)).rejects.toMatchObject({ status: 401 });
  expect(current.aborted).toBe(true);
  expect(expire).toHaveBeenCalledExactlyOnceWith(false);
});

it("未能取得第一個版本就斷線，恢復後補核對先前已取得的清單", async () => {
  const { raw, client, queries, subscribe, requests, send } = await setup();
  const work = queries.logbook("annan", "2028-03");
  await client.fetchQuery(work);
  cleanup.push(new QueryObserver(client, work).subscribe(() => {}));
  subscribe();
  await advance();
  raw('event: revisions\ndata: {"day":"2028-02-31"}\n\n');
  await advance(1001);
  expect(requests("changes")).toHaveLength(2);
  await send();
  await send();
  expect(requests("logbook/annan")).toHaveLength(2);
  expect(requests("board")).toHaveLength(1);
});

it("更換帳號會中斷舊訂閱，即使舊元件晚一步卸載也不會停止新帳號", async () => {
  const { api, subscribe, stopped, requests, send } = await setup();
  const previous = subscribe();
  await advance();
  await send();
  api.setToken("second");
  const current = subscribe();
  await advance();
  await send();
  const [old, active] = requests("changes");
  expect(old.signal.aborted).toBe(true);
  expect(active.headers.get("Authorization")).toBe("Bearer second");
  previous();
  expect(active.signal.aborted).toBe(false);
  current();
  await advance(120_000);
  expect(stopped).toHaveBeenCalledTimes(2);
  expect(requests("changes")).toHaveLength(2);
});
