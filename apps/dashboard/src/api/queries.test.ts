import { describe, it, expect, vi } from "vitest";
import { createServices, refreshChange } from "./queries";
import { createApi } from "./client";
import type { Entry } from "./types";

const entry: Entry = {
  version: 2,
  id: "request",
  site: "annan",
  pond: "LR1",
  at: "2026-12-01T16:00:00+08:00",
};

function mockService() {
  const calls: Request[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    calls.push(req);
    return Response.json({ revision: calls.length, items: [] });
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
