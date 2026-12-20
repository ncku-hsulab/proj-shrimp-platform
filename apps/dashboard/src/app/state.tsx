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

// Stored only for this signed-in workspace. Drafts never land in URL or storage.
class Memory {
  private values = new Map<string, unknown>();
  private listeners = new Map<string, Set<() => void>>();
  get<T>(key: string, initial: T | (() => T)): T {
    if (!this.values.has(key))
      this.values.set(key, typeof initial === "function" ? (initial as () => T)() : initial);
    return this.values.get(key) as T;
  }
  update<T>(key: string, next: SetStateAction<T>) {
    const value =
      typeof next === "function" ? (next as (prior: T) => T)(this.values.get(key) as T) : next;
    if (Object.is(value, this.values.get(key))) return;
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
export function WorkspaceState({ children }: { children: ReactNode }) {
  const [memory] = useState(() => new Memory());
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
