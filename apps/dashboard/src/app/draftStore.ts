// Unsent work survives a reload or a phone discarding the page. It is stored on
// this device for the signed-in account only, removed on sign-out and after a
// day. Queries, credentials and attached files are never written here.
const prefix = "shrimp.drafts/";
const lifetime = 24 * 60 * 60_000;
const persistent = /^(editorDrafts$|brood:drafts$|individualDrafts\/|rounds\/)/;

type Slots = Record<string, unknown>;
type Stored = Record<string, { at: number; value: unknown }>;

export const isPersistent = (key: string) => persistent.test(key);

export class DraftStore {
  constructor(
    private readonly owner: string,
    private readonly storage: Storage | undefined = deviceStorage(),
    private readonly now: () => number = Date.now,
  ) {}
  private name(key: string) {
    return prefix + encodeURIComponent(this.owner) + "/" + key;
  }
  private read(key: string): Stored {
    try {
      const stored: unknown = JSON.parse(this.storage?.getItem(this.name(key)) ?? "{}");
      if (!stored || typeof stored !== "object") return {};
      return Object.fromEntries(
        Object.entries(stored as Stored).filter(
          ([, slot]) => slot?.value && this.now() - slot.at < lifetime,
        ),
      );
    } catch {
      return {};
    }
  }
  load(key: string): Slots | undefined {
    const slots = Object.entries(this.read(key));
    return slots.length
      ? Object.fromEntries(slots.map(([slot, { value }]) => [slot, value]))
      : undefined;
  }
  // Only slots changed here are written. Another tab may hold other ponds.
  save(key: string, before: Slots = {}, after: Slots = {}) {
    const stored = this.read(key);
    for (const slot of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (before[slot] === after[slot]) continue;
      if (after[slot]) stored[slot] = { at: this.now(), value: after[slot] };
      else delete stored[slot];
    }
    try {
      if (Object.keys(stored).length)
        this.storage?.setItem(this.name(key), JSON.stringify(stored, withoutFiles));
      else this.storage?.removeItem(this.name(key));
    } catch {
      /* Storage may be full or blocked. The in-memory draft still works. */
    }
  }
}

function withoutFiles(_key: string, value: unknown) {
  return typeof Blob !== "undefined" && value instanceof Blob ? undefined : value;
}
function deviceStorage() {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

// Signing out leaves nothing behind, including an earlier account's drafts.
export function clearDrafts(storage = deviceStorage()) {
  try {
    const names = Array.from({ length: storage?.length ?? 0 }, (_, i) => storage?.key(i) ?? "");
    for (const name of names) if (name.startsWith(prefix)) storage?.removeItem(name);
  } catch {
    /* No storage permission. */
  }
}
