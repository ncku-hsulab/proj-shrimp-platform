import { QueryObserver } from "@tanstack/react-query";
import { describe, it, expect, vi } from "vitest";
import { createServices, refreshChange } from "./queries";
import { createApi } from "./client";
import { collectEvents } from "./export";
import type { Entry } from "./types";

const entry: Entry = {
  version: 2,
  id: "request",
  site: "annan",
  pond: "LR1",
  at: "2026-12-01T16:00:00+08:00",
};

function mockService(respond?: (req: Request) => Response | Promise<Response>) {
  const calls: Request[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    calls.push(req);
    if (respond) return respond(req);
    return Response.json({ revision: calls.length, ponds: [], shipments: [], items: [] });
  };
  const service = createServices(createApi({ baseUrl: "http://test.local", fetch }));
  return { ...service, calls };
}
describe("working session cache", () => {
  it("coalesces simultaneous requests and uses fresh data for 2 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { client, queries, calls } = mockService();
      const opts = queries.board();
      const [a, b] = await Promise.all([client.fetchQuery(opts), client.fetchQuery(opts)]);
      expect(a).toBe(b);
      const start = Date.now();
      vi.setSystemTime(start + 119_999);
      expect(await client.fetchQuery(opts)).toBe(a);
      expect(calls).toHaveLength(1);
      vi.setSystemTime(start + 120_001);
      const update = client.fetchQuery(opts);
      expect(client.getQueryData(opts.queryKey)).toBe(a);
      expect((await update).revision).toBe(2);
      expect(calls).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it("retains unrelated ponds and monthly summaries after a local measurement", async () => {
    const { client, queries } = mockService();
    const keys = [
      queries.board().queryKey,
      queries.pond("annan", "LR1").queryKey,
      queries.pond("annan", "LR1", { month: "2026-11" }).queryKey,
      queries.pond("annan", "LR2").queryKey,
      queries.pond("hualien", "6-1").queryKey,
      queries.month("hualien", "2026-12").queryKey,
      queries.month("annan", "2026-12").queryKey,
      queries.history("annan", entry.at).queryKey,
      queries.brood().queryKey,
    ];
    for (const key of keys) client.setQueryData<unknown>(key, {});
    await refreshChange(client, entry, {
      kind: "water",
      data: { kind: "routine", temperature: 26 },
    });
    expect(keys.map((k) => client.getQueryState(k)?.isInvalidated)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      true,
      true,
      false,
    ]);
    await refreshChange(client, entry, {
      kind: "move",
      data: {
        reason: "transfer",
        basis: "counted",
        count: 1,
        destinations: [{ pond: "LR2", count: 1, version: 0 }],
      },
    });
    expect(client.getQueryState(keys[3])?.isInvalidated).toBe(true);
    expect(client.getQueryState(keys[4])?.isInvalidated).toBe(false);
  });
  it("includes the selected site, cycle, month and filters in the request keys", async () => {
    const { client, queries, calls } = mockService();
    await client.fetchQuery(queries.pond("annan", "LR1", { cycle: "period-1", month: "2026-12" }));
    await client.fetchQuery(queries.pond("annan", "LR1", { month: "2026-12", cycle: "period-1" }));
    await client.fetchQuery(queries.pond("annan", "LR1", { month: "2026-12", cycle: "period-2" }));
    await client.fetchInfiniteQuery(queries.events({ site: "annan", search: "A+12" }));
    await client.fetchInfiniteQuery(queries.events({ site: "annan", search: "A+12", audit: true }));
    expect(calls).toHaveLength(4);
    expect(new URL(calls[3].url).searchParams.get("search")).toBe("A+12");
    expect(new URL(calls[3].url).searchParams.get("audit")).toBe("true");
  });
  it("removes account data, blobs and credentials on sign out", async () => {
    const { client, queries, calls, api, signOut } = mockService();
    api.setToken("temporary");
    await client.fetchQuery(queries.board());
    client.setQueryData(["image", "id"], new Blob());
    expect(calls[0].headers.get("Authorization")).toBe("Bearer temporary");
    signOut();
    expect(client.getQueryCache().getAll()).toHaveLength(0);
    await client.fetchQuery(queries.board());
    expect(calls[1].headers.has("Authorization")).toBe(false);
  });
  it("never retries a conflicting write and keeps a readable server error", async () => {
    let n = 0;
    const api = createApi({
      baseUrl: "http://test.local",
      fetch: async () => {
        n++;
        return Response.json({ detail: "池況已有更新" }, { status: 409 });
      },
    });
    await expect(
      api.record(entry, { kind: "water", data: { kind: "routine", ph: 0 } }),
    ).rejects.toMatchObject({ status: 409, message: "池況已有更新" });
    expect(n).toBe(1);
  });
});

describe("board synchronization", () => {
  async function setup() {
    const board = {
      revision: 1,
      ponds: [
        { site: "annan", code: "LR1", version: 1, holdings: [{ batchId: "leaving" }] },
        { site: "annan", code: "LR2", version: 1, holdings: [] },
        { site: "hualien", code: "LR1", version: 1, holdings: [] },
      ],
      shipments: [
        {
          id: "shipment",
          source: "annan",
          target: "hualien",
          batchId: "cargo",
          received: undefined as number | undefined,
        },
      ],
    };
    const service = mockService((req) =>
      Response.json(req.url.endsWith("/board") ? board : { recent: [board.revision] }),
    );
    const { client, queries } = service;
    await client.fetchQuery(queries.board());
    return {
      ...service,
      board,
      poll: () => client.refetchQueries({ queryKey: ["board"] }),
    };
  }

  it("updates an open pond once and only marks related inactive views stale", async () => {
    const { client, queries, calls, board, poll } = await setup();
    const affected = [
      queries.pond("annan", "LR1", { month: "2026-11" }).queryKey,
      queries.month("annan", "2026-12").queryKey,
      queries.history("annan", entry.at).queryKey,
      queries.events({}).queryKey,
      queries.events({ site: "annan", pond: "LR1" }).queryKey,
      queries.trace("leaving").queryKey,
      queries.trace("arriving").queryKey,
      queries.trace("former").queryKey,
    ];
    const untouched = [
      queries.pond("annan", "LR2").queryKey,
      queries.pond("hualien", "LR1").queryKey,
      queries.history("hualien", entry.at).queryKey,
      queries.month("hualien", "2026-12").queryKey,
      queries.events({ site: "hualien" }).queryKey,
      queries.events({ pond: "LR2" }).queryKey,
      queries.trace("other").queryKey,
      queries.logbook("annan", "2026-12").queryKey,
      queries.session().queryKey,
    ];
    for (const key of [...affected, ...untouched]) client.setQueryData<unknown>(key, { stays: [] });
    client.setQueryData<unknown>(queries.trace("former").queryKey, {
      stays: [{ site: "annan", pond: "LR1" }],
    });
    const detail = queries.pond("annan", "LR1");
    await client.fetchQuery(detail);
    const unsubscribe = new QueryObserver(client, detail).subscribe(() => {});
    try {
      await poll();
      expect(calls).toHaveLength(3);
      board.revision++;
      board.ponds[0].version++;
      board.ponds[0].holdings = [{ batchId: "arriving" }];
      await poll();
      await vi.waitFor(() =>
        expect(client.getQueryState(detail.queryKey)?.dataUpdateCount).toBe(2),
      );
      for (const key of affected) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
      for (const key of untouched) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
      await poll();
      await client.fetchQuery(detail);
      expect(calls.filter((r) => r.url.includes("/ponds/"))).toHaveLength(2);
    } finally {
      unsubscribe();
      client.clear();
    }
  });

  it("closes transit in both histories on zero receipt without evicting pond reads", async () => {
    const { client, queries, board, poll } = await setup();
    const keys = [
      queries.history("annan", entry.at).queryKey,
      queries.history("hualien", entry.at).queryKey,
      queries.events({ site: "hualien" }).queryKey,
      queries.events({}).queryKey,
      queries.events({ site: "annan" }).queryKey,
      queries.pond("hualien", "LR1").queryKey,
      queries.brood().queryKey,
    ];
    for (const key of keys) client.setQueryData<unknown>(key, {});
    board.revision++;
    board.shipments[0].received = 0;
    await poll();
    expect(keys.map((k) => client.getQueryState(k)?.isInvalidated)).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it.each(["board", "pond"] as const)(
    "shares local save reads when %s finishes last",
    async (last) => {
      const { api, client, queries, board, calls } = await setup();
      const detail = queries.pond("annan", "LR1");
      await client.fetchQuery(detail);
      const watchBoard = new QueryObserver(client, queries.board()).subscribe(() => {});
      const watchPond = new QueryObserver(client, detail).subscribe(() => {});
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const readBoard = api.board;
      const readPond = api.pond;
      if (last === "board") {
        api.board = async (...args) => {
          await gate;
          return readBoard(...args);
        };
      } else {
        api.pond = async (...args) => {
          await gate;
          return readPond(...args);
        };
      }
      try {
        board.revision++;
        board.ponds[0].version++;
        const save = refreshChange(client, entry, {
          kind: "water",
          data: { kind: "routine", temperature: 26 },
        });
        const first = last === "board" ? detail.queryKey : queries.board().queryKey;
        await vi.waitFor(() => expect(client.getQueryState(first)?.dataUpdateCount).toBe(2));
        release();
        await save;
        expect(calls.filter((r) => r.url.includes("/ponds/"))).toHaveLength(2);
        expect(client.getQueryState(detail.queryKey)?.isInvalidated).toBe(false);
      } finally {
        release();
        watchBoard();
        watchPond();
        client.clear();
      }
    },
  );

  it.each(["first load", "background update"])(
    "supersedes a slow %s that predates a new board",
    async (mode) => {
      const { api, client, queries, board, poll } = await setup();
      const detail = queries.pond("annan", "LR1");
      if (mode === "background update") await client.fetchQuery(detail);
      const read = api.pond;
      let release!: () => void;
      let captured!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const sent = new Promise<void>((resolve) => {
        captured = resolve;
      });
      const delayed = vi.spyOn(api, "pond").mockImplementationOnce(async (...args) => {
        const result = await read(...args);
        captured();
        await gate;
        return result;
      });
      const unsubscribe = new QueryObserver(client, detail).subscribe(() => {});
      if (mode === "background update")
        void client.invalidateQueries({ queryKey: detail.queryKey });
      try {
        await sent;
        const first = delayed.mock.calls[0][3]!;
        board.revision++;
        board.ponds[0].version++;
        await poll();
        expect(first.aborted).toBe(true);
        release();
        await vi.waitFor(() =>
          expect(client.getQueryData(detail.queryKey)).toEqual({ recent: [2] }),
        );
        expect(delayed).toHaveBeenCalledTimes(2);
      } finally {
        release();
        unsubscribe();
        client.clear();
      }
    },
  );

  it("discards an old poll even if it finishes after a second account signs in", async () => {
    const { api, client, queries, poll, signOut } = await setup();
    const detail = queries.pond("annan", "LR1");
    await client.fetchQuery(detail);
    const first = client.getQueryData(queries.board().queryKey)!;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    api.board = async () => {
      await gate;
      return { ...first, revision: 2, ponds: first.ponds.map((p) => ({ ...p, version: 2 })) };
    };
    const pending = poll();
    signOut();
    api.setToken("second");
    client.setQueryData<unknown>(detail.queryKey, { recent: ["second"] });
    release();
    await pending;
    expect(client.getQueryState(detail.queryKey)?.isInvalidated).toBe(false);
    expect(client.getQueryData(detail.queryKey)).toEqual({ recent: ["second"] });
    expect(client.getQueryData(queries.board().queryKey)).toBeUndefined();
  });
});

describe("session-scoped requests", () => {
  const baseUrl = "http://test.local";
  it("follows the export cursor without forgetting the site or period", async () => {
    const calls: URL[] = [];
    const api = createApi({
      baseUrl,
      fetch: async (input) => {
        const req = input as Request;
        calls.push(new URL(req.url));
        return Response.json({
          items: [{ id: "e" + calls.length }],
          next: calls.length === 1 ? "page2" : undefined,
        });
      },
    });
    const rows = await collectEvents(api, { site: "annan", pond: "LR1", from: "2026-12-02" });
    expect(rows.map((v) => v.id)).toEqual(["e1", "e2"]);
    expect(calls.map((v) => v.searchParams.get("before"))).toEqual([null, "page2"]);
    for (const url of calls) {
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        site: "annan",
        pond: "LR1",
        from: "2026-12-02",
        limit: "300",
      });
    }
  });

  it("stops an old export and ignores its late 401 after another login", async () => {
    let finish!: (res: Response) => void;
    let start!: (r: Request) => void;
    const sent = new Promise<Request>((resolve) => {
      start = resolve;
    });
    const oldPage = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const calls: Request[] = [];
    const { client, api, signOut } = createServices(
      createApi({
        baseUrl,
        fetch: async (input) => {
          const req = input as Request;
          calls.push(req);
          if (calls.length === 1) {
            start(req);
            return oldPage;
          }
          return Response.json({ items: [] });
        },
      }),
    );
    api.setToken("first");
    const pending = collectEvents(api, {});
    const req = await sent;
    expect(req.headers.get("Authorization")).toBe("Bearer first");
    signOut();
    expect(req.signal.aborted).toBe(true);
    api.setToken("second");
    client.setQueryData(["board"], { revision: 2 });
    finish(new Response("expired", { status: 401 }));
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(client.getQueryData(["board"])).toEqual({ revision: 2 });
    await api.events({});
    expect(calls).toHaveLength(2);
    expect(calls[1].headers.get("Authorization")).toBe("Bearer second");
  });

  it("drops an in-flight page even when the transport ignores cancellation", async () => {
    const { api, signOut } = createServices(
      createApi({
        baseUrl,
        fetch: vi.fn(async () => {
          signOut();
          return Response.json({ items: [{ id: "old" }], next: "never" });
        }),
      }),
    );
    const scope = api.signal();
    await expect(collectEvents(api, {})).rejects.toMatchObject({ name: "AbortError" });
    expect(scope.aborted).toBe(true);
  });

  it("aborts a caller's operation without expiring the active login", async () => {
    const stop = new AbortController();
    const fetch = vi.fn(async () => {
      stop.abort();
      return Response.json({ items: [], next: "unused" });
    });
    const { api } = createServices(createApi({ baseUrl, fetch }));
    const active = api.signal();
    await expect(collectEvents(api, {}, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(collectEvents(api, {}, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(active.aborted).toBe(false);
    expect(api.signal()).toBe(active);
  });

  it("expires on a 401 from a direct API call, including a blob request", async () => {
    const calls: Request[] = [];
    const { api, client } = createServices(
      createApi({
        baseUrl,
        fetch: async (input) => {
          calls.push(input as Request);
          return new Response("expired", { status: 401 });
        },
      }),
    );
    for (const call of [() => api.events({}), () => api.photo("id"), () => api.rounds([])]) {
      api.setToken("first");
      const active = api.signal();
      client.setQueryData(["session"], { name: "first" });
      client.setQueryData(["image", "id"], new Blob());
      client.setQueryData(["board"], {});
      await expect(call()).rejects.toMatchObject({ status: 401 });
      expect(active.aborted).toBe(true);
      expect(client.getQueryData(["session"])).toBeUndefined();
      expect(client.getQueryData(["board"])).toBeUndefined();
      expect(client.getQueryData(["image", "id"])).toBeUndefined();
      await expect(api.session()).rejects.toMatchObject({ status: 401 });
      expect(calls.at(-1)?.headers.has("Authorization")).toBe(false);
    }
    expect(calls).toHaveLength(6);
  });

  it("collapses concurrent unauthorized responses into one session check", async () => {
    const calls: string[] = [];
    const { api, client, queries } = createServices(
      createApi({
        baseUrl,
        fetch: async (input) => {
          calls.push(new URL((input as Request).url).pathname);
          return new Response("expired", { status: 401 });
        },
      }),
    );
    api.setToken("expiring");
    client.setQueryData(["session"], { name: "previous", role: "operator", demo: false });
    const watcher = new QueryObserver(client, queries.session());
    const unsubscribe = watcher.subscribe(() => {});
    try {
      const pending = await Promise.allSettled([api.events({}), api.board()]);
      expect(
        pending.filter((r) => r.status === "rejected" && r.reason.status === 401),
      ).toHaveLength(1);
      expect(
        pending.filter((r) => r.status === "rejected" && r.reason.name === "AbortError"),
      ).toHaveLength(1);
      await vi.waitFor(() =>
        expect(watcher.getCurrentResult().error).toMatchObject({ status: 401 }),
      );
      expect(watcher.getCurrentResult().data).toBeUndefined();
      expect(calls.filter((path) => path === "/api/v1/session")).toHaveLength(1);
    } finally {
      unsubscribe();
      client.clear();
    }
  });
  it("keeps the session and its other requests alive on a site permission denial", async () => {
    const { api, client } = createServices(
      createApi({ baseUrl, fetch: async () => new Response("forbidden", { status: 403 }) }),
    );
    api.setToken("operator");
    const active = api.signal();
    client.setQueryData(["board"], { revision: 7 });
    await expect(api.rounds([])).rejects.toMatchObject({ status: 403 });
    expect(active.aborted).toBe(false);
    expect(client.getQueryData(["board"])).toMatchObject({ revision: 7 });
  });
});
