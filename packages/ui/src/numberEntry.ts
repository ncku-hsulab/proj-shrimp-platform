// Number fields stay usable with a Chinese input method switched on. The keys
// pressed still name the digits, so "12" typed as ㄅㄉ is entered as 12, and
// anything that isn't a number leaves the reading as it was.
export function cleanNumber(text: string) {
  return text
    .normalize("NFKC")
    .replace(/[。．]/g, ".")
    .replace(/[−–—]/g, "-")
    .replace(/[^\d.-]/g, "");
}
export function keyDigit(code: string, shift = false) {
  if (shift) return "";
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1];
  return digit ?? (code === "Period" || code === "NumpadDecimal" ? "." : "");
}
export function composed(base: string, replace: boolean, text: string, keys: string) {
  const typed = cleanNumber(text) || keys;
  if (!typed) return base;
  const next = (replace ? "" : base) + typed;
  return next !== "." && Number.isFinite(Number(next)) ? next : base;
}

const numeric = (target: EventTarget | null) =>
  target instanceof HTMLInputElement && target.type === "number" && !target.readOnly
    ? target
    : null;

export function guardNumberFields(root: Document) {
  let entry: { field: HTMLInputElement; base: string; replace: boolean; keys: string } | undefined;
  // Digits can arrive before compositionstart, with the key that opens it.
  let opening = "";
  // The prototype's setter lets React notice the change like ordinary typing.
  const write = (field: HTMLInputElement, value: string) =>
    Reflect.set(HTMLInputElement.prototype, "value", value, field);
  const stop = new AbortController();
  const options = { capture: true, signal: stop.signal };
  root.addEventListener(
    "keydown",
    (event) => {
      if (!numeric(event.target)) return;
      const composing = event.isComposing || event.keyCode === 229;
      const digit = composing ? keyDigit(event.code, event.shiftKey) : "";
      if (!entry) opening = digit;
      else if (event.code === "Backspace") entry.keys = entry.keys.slice(0, -1);
      else entry.keys += digit;
    },
    options,
  );
  root.addEventListener(
    "compositionstart",
    (event) => {
      const field = numeric(event.target);
      if (!field) return;
      const picked = root.getSelection()?.toString() ?? "";
      entry = {
        field,
        base: field.value,
        replace: !!field.value && picked === field.value,
        keys: opening,
      };
      opening = "";
    },
    options,
  );
  root.addEventListener(
    "input",
    (event) => {
      if (entry?.field === event.target) event.stopPropagation();
    },
    options,
  );
  root.addEventListener(
    "compositionend",
    (event) => {
      const draft = entry;
      if (!draft || draft.field !== event.target) return;
      // Browsers may still deliver one input event after this one.
      setTimeout(() => {
        entry = undefined;
        const next = composed(draft.base, draft.replace, event.data, draft.keys);
        write(draft.field, "");
        write(draft.field, next);
        draft.field.dispatchEvent(new Event("input", { bubbles: true }));
      });
    },
    options,
  );
  root.addEventListener(
    "beforeinput",
    (event) => {
      if (!numeric(event.target) || event.isComposing || !event.data) return;
      if (event.inputType === "insertCompositionText") return;
      const text = cleanNumber(event.data);
      if (text === event.data) return;
      event.preventDefault();
      // Keeps the caret, selection and undo history of the field.
      if (text) root.execCommand("insertText", false, text);
    },
    options,
  );
  return () => stop.abort();
}
