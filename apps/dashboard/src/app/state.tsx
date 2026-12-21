import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  useCallback,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { DraftStore, isPersistent } from "./draftStore";

// Kept for this signed-in workspace and never in the URL. Only unsent work is
// also written to the device, see draftStore.
class Memory {
  constructor(private readonly drafts?: DraftStore) {}
  private values = new Map<string, unknown>();
  private listeners = new Map<string, Set<() => void>>();
  get<T>(key: string, initial: T | (() => T)): T {
    if (!this.values.has(key) && this.drafts && isPersistent(key)) {
      const saved = this.drafts.load(key);
      if (saved) this.values.set(key, saved);
    }
    if (!this.values.has(key))
      this.values.set(key, typeof initial === "function" ? (initial as () => T)() : initial);
    return this.values.get(key) as T;
  }
  update<T>(key: string, next: SetStateAction<T>) {
    const value =
      typeof next === "function" ? (next as (prior: T) => T)(this.values.get(key) as T) : next;
    if (Object.is(value, this.values.get(key))) return;
    if (this.drafts && isPersistent(key))
      this.drafts.save(
        key,
        this.values.get(key) as Record<string, unknown> | undefined,
        value as Record<string, unknown>,
      );
    this.values.set(key, value);
    for (const cb of this.listeners.get(key) ?? []) cb();
  }
  subscribe(key: string, fn: () => void) {
    let listeners = this.listeners.get(key);
    if (!listeners) {
      listeners = new Set();
      this.listeners.set(key, listeners);
    }
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
      if (!listeners.size) this.listeners.delete(key);
    };
  }
}
const Context = createContext<Memory | null>(null);
export function WorkspaceState({ owner, children }: { owner?: string; children: ReactNode }) {
  const [memory] = useState(() => new Memory(owner ? new DraftStore(owner) : undefined));
  return <Context.Provider value={memory}>{children}</Context.Provider>;
}
export function useWorkspaceState<T>(
  key: string,
  initial: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const memory = useContext(Context);
  if (!memory) throw new Error("Missing workspace");
  const get = () => memory.get(key, initial);
  const subscribe = useCallback((fn: () => void) => memory.subscribe(key, fn), [memory, key]);
  const value = useSyncExternalStore(subscribe, get, get);
  const set = useCallback((next: SetStateAction<T>) => memory.update(key, next), [memory, key]);
  return [value, set];
}

// Scroll anchors have no render-time consumers. Keep their last values without
// subscribing the map component to every scroll event.
export function useWorkspaceRef<T>(key: string, initial: T) {
  const memory = useContext(Context);
  if (!memory) throw new Error("Missing workspace");
  return memory.get(key, () => ({ current: initial }));
}

// Cross-page links update the destination location, even before its route mounts.
export function useWorkspaceWriter() {
  const memory = useContext(Context);
  if (!memory) throw new Error("Missing workspace");
  return useCallback(<T,>(key: string, value: T) => memory.update<T>(key, value), [memory]);
}
