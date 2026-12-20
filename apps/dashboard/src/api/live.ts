import type { Query, QueryClient } from "@tanstack/react-query";
import { ApiError, type Api, type WriteGroup } from "./client";
import type { Board } from "./types";

type Revisions = Record<WriteGroup | "board", number> & { day: string };
const groups = ["work", "paper", "photos", "materials"] as const;
const boardKey = ["board"] as const;

function parse(frame: string): Revisions | undefined {
  const lines = frame.split(/\r?\n/);
  if (!lines.some((line) => /^event:\s*revisions\s*$/.test(line))) return;
  const data = lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5))
    .join("\n");
  const value: Revisions = JSON.parse(data);
  if (
    !value ||
    typeof value.day !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.day) ||
    new Date(value.day).toISOString().slice(0, 10) !== value.day ||
    !(["board", ...groups] as const).every(
      (key) => Number.isSafeInteger(value[key]) && value[key] >= 0,
    )
  ) {
    throw new Error("同步版本格式錯誤");
  }
  return value;
}

// One HTTP chunk may contain several events, or just half a line. Keep
// partial UTF-8 sequences and CRLF delimiters until a full event arrives.
async function listen(
  stream: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  apply: (next: Revisions) => void,
) {
  const reader = stream.getReader();
  const stop = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", stop, { once: true });
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done || signal.aborted) return;
      buffer += decoder.decode(value, { stream: true });
      let match;
      while ((match = /\r?\n\r?\n/.exec(buffer))) {
        if (match.index > 8192) throw new Error("同步資料過長");
        const next = parse(buffer.slice(0, match.index));
        buffer = buffer.slice(match.index + match[0].length);
        if (next && !signal.aborted) apply(next);
      }
      if (buffer.length > 8192) throw new Error("同步資料過長");
    }
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
    reader.releaseLock();
  }
}

function groupOf(q: Query): WriteGroup | undefined {
  switch (q.queryKey[0]) {
    case "materials":
      return "materials";
    case "logbook":
      return "work";
    case "paper":
    case "papers":
      return "paper";
    case "photos":
      return "photos"; // Original image blobs are immutable.
  }
}

function transientError(q: Query) {
  const error = q.state.error;
  return (
    q.state.status === "error" &&
    q.state.fetchStatus === "idle" &&
    error instanceof ApiError &&
    (error.status === 0 || error.status >= 500)
  );
}

type WriteMark = {
  count: number;
  before: Map<Query, { updates: number; pending?: Promise<unknown> }>;
};

function synchronize(client: QueryClient, api: Api) {
  let latest: Revisions | undefined;
  const writes = new Map<WriteGroup, WriteMark>();
  const cache = client.getQueryCache();
  // The save UI already refreshes the affected list. Remember what it had
  // before that refresh, not a time window which could hide another writer.
  const stop = api.onWrite((group, count) => {
    if (!latest) return;
    const before: WriteMark["before"] = new Map();
    for (const q of cache.getAll())
      if (groupOf(q) === group)
        before.set(q, {
          updates: q.state.dataUpdateCount,
          pending: q.state.fetchStatus === "fetching" ? q.promise : undefined,
        });
    writes.set(group, { count: (writes.get(group)?.count ?? 0) + count, before });
  });

  async function updateBoard(next: Revisions, reset: boolean, signal: AbortSignal) {
    const query = cache.find({ queryKey: boardKey });
    if (!query) return;
    // A local submit or initial load may have already requested this exact
    // revision. Await it before deciding if another read is needed.
    if (query.state.fetchStatus === "fetching") await query.promise?.catch(() => {});
    if (signal.aborted || latest !== next) return;
    const current = client.getQueryData<Board>(boardKey);
    if (
      !current ||
      current.revision < next.board ||
      (reset && current.revision !== next.board) ||
      current.now?.slice(0, 10) < next.day ||
      transientError(query)
    )
      await client.invalidateQueries({ queryKey: boardKey }, { cancelRefetch: false });
  }

  function apply(next: Revisions, reconnect: boolean, signal: AbortSignal) {
    const previous = latest;
    latest = next;
    void updateBoard(next, !!previous && next.board < previous.board, signal);
    // If the first handshake failed, data may have been fetched while no
    // counter baseline existed. Reconcile those lists once on recovery.
    if (previous || reconnect) {
      const stale = new Set<Query>();
      for (const q of cache.getAll()) {
        const group = groupOf(q);
        if (!group) continue;
        const delta = previous ? next[group] - previous[group] : undefined;
        if (delta === 0 && !transientError(q)) continue;
        const local = writes.get(group);
        if (local && delta === local.count && q.state.status !== "error") {
          const before = local.before.get(q);
          if (
            !before ||
            (q.state.dataUpdateCount > before.updates &&
              (!before.pending || q.promise !== before.pending)) ||
            (q.state.fetchStatus === "fetching" && q.promise !== before.pending)
          )
            continue;
        }
        // A request started before a remote save might still serve its old snapshot.
        if (q.state.fetchStatus === "fetching") void q.cancel({ revert: true });
        stale.add(q);
      }
      if (stale.size)
        void client.invalidateQueries({ predicate: (q) => stale.has(q) }, { cancelRefetch: false });
    }
    writes.clear();
  }
  return { apply, stop };
}

interface Connection {
  login: AbortSignal;
  users: number;
  ready: boolean;
  close: () => void;
}
const connections = new WeakMap<QueryClient, Connection>();
export function isStreaming(client: QueryClient) {
  return connections.get(client)?.ready === true;
}

function connect(api: Api, client: QueryClient): Connection {
  const login = api.signal();
  const lifetime = new AbortController();
  const sync = synchronize(client, api);
  let active: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let fallback: ReturnType<typeof setInterval> | undefined;
  let attempt = 0;
  let reconnect = false;
  const connection: Connection = { login, users: 0, ready: false, close };
  function available() {
    return !lifetime.signal.aborted && !document.hidden && navigator.onLine !== false;
  }
  function clearFallback() {
    clearInterval(fallback);
    fallback = undefined;
  }
  function pause() {
    reconnect = true;
    clearTimeout(retry);
    clearFallback();
    connection.ready = false;
    active?.abort();
    active = undefined;
  }
  function close() {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    pause();
    sync.stop();
    login.removeEventListener("abort", close);
    window.removeEventListener("online", resume);
    window.removeEventListener("offline", pause);
    document.removeEventListener("visibilitychange", visibility);
    connections.delete(client);
  }
  function visibility() {
    if (document.hidden) pause();
    else resume();
  }
  function resume() {
    if (active || !available()) return;
    clearTimeout(retry);
    void open();
  }
  function disconnected() {
    reconnect = true;
    connection.ready = false;
    if (!available()) return;
    // Only fall back while a proxy or an older server cannot deliver events.
    // Board-derived details continue to use the regular per-pond diff.
    fallback ??= setInterval(() => {
      if (available())
        void client.invalidateQueries(
          {
            predicate: (q) => q.queryKey[0] === "board" || !!groupOf(q),
          },
          { cancelRefetch: false },
        );
    }, 30_000);
    retry = setTimeout(resume, Math.min(30_000, 1000 * 2 ** Math.min(attempt++, 5)));
  }
  async function open() {
    const controller = new AbortController();
    active = controller;
    // A buffered proxy can return 200 without delivering any bytes.
    let silence = setTimeout(() => controller.abort(), 10_000);
    try {
      const stream = await api.changes(controller.signal);
      await listen(stream, controller.signal, (next) => {
        clearTimeout(silence);
        silence = setTimeout(() => controller.abort(), 35_000);
        clearFallback();
        attempt = 0;
        connection.ready = true;
        sync.apply(next, reconnect, controller.signal);
        reconnect = false;
      });
    } catch {
      // A 401 already closed this login. Other failures use the same
      // reconnect path as EOF and missed heartbeats.
    } finally {
      clearTimeout(silence);
      controller.abort();
      if (active === controller) {
        active = undefined;
        disconnected();
      }
    }
  }
  login.addEventListener("abort", close, { once: true });
  window.addEventListener("offline", pause);
  window.addEventListener("online", resume);
  document.addEventListener("visibilitychange", visibility);
  // StrictMode may mount and immediately release an observer.
  queueMicrotask(resume);
  return connection;
}

export function watchChanges(api: Api, client: QueryClient) {
  let active = connections.get(client);
  if (!active || active.login !== api.signal()) {
    active?.close();
    active = connect(api, client);
    connections.set(client, active);
  }
  active.users++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--active.users === 0) active.close();
  };
}
